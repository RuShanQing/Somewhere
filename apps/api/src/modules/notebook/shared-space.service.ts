import { Inject, Injectable, Logger } from '@nestjs/common';
import type { SharedSpace, SharedSpaceInvitation } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { PassageReader } from '../passage/passage-reader.service';
import { PenpalReader } from '../penpal/penpal-reader.service';
import { ProfileReader } from '../profile/profile-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import {
  acceptBlockReason,
  effectiveInvitationState,
  effectiveSharedSpaceState,
  spaceEndable,
  type SharedSpaceRole,
} from './domain/shared-space';
import type { CreateSharedSpaceDto } from './dto/shared-space.dto';
import type {
  SharedSpaceCandidateDto,
  SharedSpaceCandidateListDto,
  SharedSpaceDto,
  SharedSpaceInvitationDto,
  SharedSpaceInvitationListDto,
  SharedSpaceListDto,
} from './dto/shared-space-response.dto';
import { SharedSpaceRepository } from './repositories/shared-space.repository';
import { SharedSpaceAccess, type SpaceAccessResult } from './shared-space-access.service';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class SharedSpaceService {
  private readonly logger = new Logger(SharedSpaceService.name);

  constructor(
    private readonly spaces: SharedSpaceRepository,
    private readonly profiles: ProfileReader,
    private readonly blocks: BlockPolicy,
    private readonly penpals: PenpalReader,
    private readonly passages: PassageReader,
    private readonly accessReader: SharedSpaceAccess,
    private readonly notificationWriter: NotificationWriter,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
  ) {}

  async list(user: AuthenticatedUser): Promise<SharedSpaceListDto> {
    const now = new Date();
    const rows = await this.spaces.listSpacesForUser(user.id);
    const invitations = await this.spaces.listInvitationsForSpaces(rows.map((row) => row.id));
    const latest = new Map<string, SharedSpaceInvitation>();
    for (const invitation of invitations) {
      if (!latest.has(invitation.spaceId)) {
        latest.set(invitation.spaceId, invitation);
      }
    }

    const items: SharedSpaceDto[] = [];
    for (const space of rows) {
      const access = await this.access(user.id, space);
      if (!access) {
        continue;
      }
      const invitation = latest.get(space.id);
      items.push(
        this.toSpaceDto(
          space,
          access.role,
          access.memberships.length,
          invitation ?? null,
          now,
          access.blockedAt,
        ),
      );
    }
    return { items };
  }

  async get(user: AuthenticatedUser, id: string): Promise<SharedSpaceDto> {
    const now = new Date();
    const space = await this.spaces.findSpaceById(id);
    if (!space) {
      throw AppError.resourceNotAccessible();
    }
    const access = await this.access(user.id, space);
    if (!access) {
      throw AppError.resourceNotAccessible();
    }
    const invitations = await this.spaces.listInvitationsForSpaces([space.id]);
    return this.toSpaceDto(
      space,
      access.role,
      access.memberships.length,
      invitations[0] ?? null,
      now,
      access.blockedAt,
    );
  }

  /**
   * U-16 定向候选：互为信友或已完成共途的对象，排除本人、任一方向封锁
   * 与已有开放书房 / 待回应邀请的对象。只返回公开名片字段，不泄露封锁事实。
   */
  async listCandidates(user: AuthenticatedUser): Promise<SharedSpaceCandidateListDto> {
    const [penpalIds, completedIds, blockedIds, openPairIds] = await Promise.all([
      this.penpals.listActiveCounterpartIds(user.id),
      this.passages.listCompletedCounterpartIds(user.id),
      this.blocks.listRelatedBlockedIds(user.id),
      this.spaces.listOpenPairCounterpartIds(user.id, new Date()),
    ]);
    const penpalSet = new Set(penpalIds);
    const completedSet = new Set(completedIds);
    const candidateIds = Array.from(new Set([...penpalIds, ...completedIds])).filter(
      (id) => id !== user.id && !blockedIds.has(id) && !openPairIds.has(id),
    );
    if (candidateIds.length === 0) {
      return { items: [] };
    }
    const [profiles, avatars] = await Promise.all([
      this.profiles.findMailProfiles(candidateIds),
      this.profiles.findResolvedAvatars(candidateIds),
    ]);
    const relationRank: Record<string, number> = { BOTH: 0, PENPAL: 1, COMPLETED_PASSAGE: 2 };
    const items: SharedSpaceCandidateDto[] = profiles.map((profile) => {
      const isPenpal = penpalSet.has(profile.userId);
      const isCompleted = completedSet.has(profile.userId);
      return {
        userId: profile.userId,
        nickname: profile.nickname,
        city: profile.city
          ? {
              id: profile.city.id,
              name: profile.city.name,
              countryCode: profile.city.countryCode,
            }
          : null,
        avatar: avatars.get(profile.userId)!,
        relation: isPenpal && isCompleted ? 'BOTH' : isPenpal ? 'PENPAL' : 'COMPLETED_PASSAGE',
      };
    });
    items.sort(
      (left, right) =>
        (relationRank[left.relation] ?? 3) - (relationRank[right.relation] ?? 3) ||
        left.nickname.localeCompare(right.nickname, 'zh-CN') ||
        left.userId.localeCompare(right.userId),
    );
    return { items };
  }

  async create(user: AuthenticatedUser, input: CreateSharedSpaceDto): Promise<SharedSpaceDto> {
    const now = new Date();
    const partnerId = input.partnerId;
    if (partnerId === user.id) {
      throw AppError.validation(['partnerId:self']);
    }
    const profiles = await this.profiles.findMailProfiles([partnerId]);
    if (profiles.length === 0) {
      throw AppError.resourceNotAccessible();
    }
    if (await this.blocks.isBlockedEitherDirection(user.id, partnerId)) {
      throw AppError.contactBlocked();
    }
    if (await this.spaces.findOpenPair(user.id, partnerId, now)) {
      throw AppError.sharedSpaceConflict('你们之间已经有一间等待回应或正在书写的书房');
    }
    const since = new Date(now.getTime() - DAY_MS);
    const recent = await this.spaces.countInvitationsCreatedSince(user.id, since);
    if (recent >= this.config.notebookInvitationMaxPerDay) {
      throw AppError.rateLimited();
    }

    const expiresAt = new Date(now.getTime() + this.config.notebookInvitationTtlDays * DAY_MS);
    const result = await this.spaces.createPending({
      ownerId: user.id,
      inviteeId: partnerId,
      now,
      expiresAt,
    });
    try {
      await this.notificationWriter.createSharedSpaceInvited({
        userId: partnerId,
        spaceId: result.space.id,
        invitationId: result.invitation.id,
      });
    } catch (error) {
      this.logger.error(
        `shared_space_invited_notification_failed spaceId=${result.space.id} invitationId=${result.invitation.id}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
    return this.toSpaceDto(result.space, 'OWNER', 1, result.invitation, now);
  }

  async listInvitations(user: AuthenticatedUser): Promise<SharedSpaceInvitationListDto> {
    const now = new Date();
    const rows = await this.spaces.listInvitationsForUser(user.id);
    return {
      incoming: rows.incoming.map((row) => this.toInvitationDto(row, now)),
      outgoing: rows.outgoing.map((row) => this.toInvitationDto(row, now)),
    };
  }

  async accept(user: AuthenticatedUser, id: string): Promise<SharedSpaceDto> {
    const now = new Date();
    const invitation = await this.spaces.findInvitationById(id);
    if (!invitation || invitation.inviteeId !== user.id) {
      throw AppError.resourceNotAccessible();
    }
    if (await this.blocks.isBlockedEitherDirection(user.id, invitation.inviterId)) {
      throw AppError.contactBlocked();
    }
    const space = await this.spaces.findSpaceById(invitation.spaceId);
    if (!space) {
      throw AppError.resourceNotAccessible();
    }
    const memberships = await this.spaces.listMemberships(space.id);
    const reason = acceptBlockReason({
      viewerId: user.id,
      inviteeId: invitation.inviteeId,
      invitation: { state: invitation.state, expiresAt: invitation.expiresAt, now },
      memberCount: memberships.length,
    });
    if (reason === 'not-invitee') {
      throw AppError.resourceNotAccessible();
    }
    if (reason === 'space-full') {
      throw AppError.sharedSpaceConflict('这间书房已经有两位成员');
    }
    if (reason === 'expired' || reason === 'cancelled') {
      throw AppError.sharedSpaceConflict('这封邀请已经不能再被接受');
    }

    const result = await this.spaces.acceptInvitation({
      invitationId: id,
      viewerId: user.id,
      now,
    });
    return this.toSpaceDto(
      result.space,
      'PARTNER',
      result.memberships.length,
      result.invitation,
      now,
    );
  }

  async cancel(user: AuthenticatedUser, id: string): Promise<SharedSpaceInvitationDto> {
    const row = await this.spaces.cancelInvitation({
      invitationId: id,
      viewerId: user.id,
      now: new Date(),
    });
    return this.toInvitationDto(row, new Date());
  }

  /**
   * MEM2-10 结束书房：任一方即可结束双方共同书写，不需要另一方批准。
   *
   * - 已结束时幂等返回 200，保留原 `endedAt`；
   * - 待邀请态不能结束（还没有共同书写），由撤回邀请处理；
   * - 结束后一切内容写入 409，读取按原 ACL 继续；
   * - 不生成任何合册时间或确认票；
   * - U-16：遇封锁时按已结束只读幂等呈现，不落库 endedAt（解除封锁后恢复原状态）。
   */
  async end(user: AuthenticatedUser, id: string): Promise<SharedSpaceDto> {
    // 结束时间与合册时间必须来自同一服务端时钟，否则 endedAt / sealedAt 无法排序比较。
    const now = this.clock.now();
    const space = await this.spaces.findSpaceById(id);
    if (!space) {
      throw AppError.resourceNotAccessible();
    }
    const access = await this.access(user.id, space);
    if (!access) {
      throw AppError.resourceNotAccessible();
    }
    if (access.blocked && space.state !== 'PENDING_PARTNER') {
      const invitations = await this.spaces.listInvitationsForSpaces([space.id]);
      return this.toSpaceDto(
        space,
        access.role,
        access.memberships.length,
        invitations[0] ?? null,
        now,
        access.blockedAt,
      );
    }
    if (space.state !== 'ENDED' && !spaceEndable(space.state)) {
      throw AppError.sharedSpaceConflict('这间书房还没有成立，请先撤回邀请');
    }
    const ended = await this.spaces.endSpace({ spaceId: id, viewerId: user.id, now });
    const invitations = await this.spaces.listInvitationsForSpaces([ended.id]);
    return this.toSpaceDto(
      ended,
      access.role,
      access.memberships.length,
      invitations[0] ?? null,
      now,
    );
  }

  /** 书房与年册共用同一对象级 ACL：成员资格 + 封锁优先，每次读取重新判定。 */
  private access(viewerId: string, space: SharedSpace): Promise<SpaceAccessResult | null> {
    return this.accessReader.read(space.id, viewerId);
  }

  private toInvitationDto(
    row: SharedSpaceInvitation,
    now: Date,
  ): SharedSpaceInvitationDto {
    return {
      id: row.id,
      spaceId: row.spaceId,
      state: effectiveInvitationState({
        state: row.state,
        expiresAt: row.expiresAt,
        now,
      }),
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      respondedAt: row.respondedAt?.toISOString() ?? null,
    };
  }

  private toSpaceDto(
    row: SharedSpace,
    role: SharedSpaceRole,
    memberCount: number,
    invitation: SharedSpaceInvitation | null,
    now: Date,
    blockedAt: Date | null = null,
  ): SharedSpaceDto {
    const blocked = blockedAt !== null;
    return {
      id: row.id,
      // 封锁对既有成员统一按已结束只读呈现；绝不携带 blocked 布尔或封锁方向。
      state: effectiveSharedSpaceState(row.state, blocked),
      role,
      memberCount,
      partnerId: row.partnerId,
      invitation: invitation ? this.toInvitationDto(invitation, now) : null,
      createdAt: row.createdAt.toISOString(),
      acceptedAt: row.acceptedAt?.toISOString() ?? null,
      // 抗探测：封锁降级与主动结束呈现完全一致（含 endedAt 时间戳），
      // 但不落库——解除封锁且未真实结束时恢复原状态。
      endedAt:
        row.endedAt?.toISOString() ??
        (blocked && row.state !== 'PENDING_PARTNER' ? blockedAt.toISOString() : null),
    };
  }
}
