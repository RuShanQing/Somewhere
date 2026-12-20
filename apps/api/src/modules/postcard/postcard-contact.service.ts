import { Inject, Injectable } from '@nestjs/common';
import type { Postcard } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AccountService } from '../auth/account.service';
import { PassageReader } from '../passage/passage-reader.service';
import { PenpalReader } from '../penpal/penpal-reader.service';
import type { MailProfile } from '../profile/profile-reader.service';
import { ProfileReader } from '../profile/profile-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { replyBlockReason, type ReplyBlockReason } from './domain/reply';
import type { PostcardStatusValue } from './domain/visibility';
import type { RecipientResponseDto } from './dto/postcard-response.dto';
import { postcardReplyError, toCitySummary } from './postcard-mapper';
import { PostcardRepository } from './repositories/postcard.repository';

@Injectable()
export class PostcardContactService {
  constructor(
    private readonly postcards: PostcardRepository,
    private readonly accounts: AccountService,
    private readonly profiles: ProfileReader,
    private readonly passages: PassageReader,
    private readonly penpals: PenpalReader,
    private readonly blocks: BlockPolicy,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async listRecipients(
    user: AuthenticatedUser,
    passageId?: string,
  ): Promise<RecipientResponseDto[]> {
    const blockedIds = await this.blocks.listRelatedBlockedIds(user.id);

    if (passageId) {
      const context = await this.passages.findSendContext(passageId, user.id);
      if (!context) {
        throw AppError.resourceNotAccessible();
      }
      if (!context.canSend || blockedIds.has(context.receiverId)) {
        return [];
      }
      const profile = (await this.profiles.findMailProfiles([context.receiverId]))[0];
      if (!profile || profile.receptionMode !== 'OPEN' || !profile.city) {
        return [];
      }
      return [
        {
          id: profile.userId,
          nickname: profile.nickname,
          city: toCitySummary(profile.city),
        },
      ];
    }

    const allowedIds = await this.allowedRecipientIds(user);
    if (allowedIds.size === 0) {
      return [];
    }
    const profiles = await this.profiles.findMailProfiles(Array.from(allowedIds));
    return profiles
      .filter(
        (profile) =>
          profile.userId !== user.id &&
          !blockedIds.has(profile.userId) &&
          profile.receptionMode === 'OPEN' &&
          profile.city !== null,
      )
      .map((profile) => ({
        id: profile.userId,
        nickname: profile.nickname,
        city: toCitySummary(profile.city as NonNullable<MailProfile['city']>),
      }))
      .sort((left, right) => left.nickname.localeCompare(right.nickname, 'zh-Hans-CN'));
  }

  /**
   * 回信资格：身份、送达、共途、封锁、共途许可与唯一性。
   * 前三项不通过时不访问数据库，避免为非收件人额外查询。
   */
  async evaluateReply(
    user: AuthenticatedUser,
    target: Postcard,
  ): Promise<ReplyBlockReason | null> {
    if (user.id === target.senderId) {
      return 'OWN_POSTCARD';
    }
    if (user.id !== target.receiverId) {
      return 'NOT_RECEIVER';
    }
    if (target.status !== 'DELIVERED') {
      return 'NOT_DELIVERED';
    }
    if (!target.passageId) {
      return 'NO_PASSAGE';
    }
    const [blocked, context, existingReply] = await Promise.all([
      this.blocks.isBlockedEitherDirection(user.id, target.senderId),
      this.passages.findSendContext(target.passageId, user.id),
      this.postcards.findReplyByTarget(target.id),
    ]);
    return replyBlockReason({
      viewerId: user.id,
      senderId: target.senderId,
      receiverId: target.receiverId,
      status: target.status as PostcardStatusValue,
      passageId: target.passageId,
      blocked,
      canSend: context?.canSend ?? false,
      alreadyReplied: existingReply !== null,
    });
  }

  /**
   * U-12/U-20 共途内封锁降级：本人主动封锁对方保留 403 CONTACT_BLOCKED；
   * 仅对方单向封锁本人时，返回与对方主动停泊完全一致的 409，不暴露封锁行为。
   * 非共途通信不走这里，仍返回 403。
   */
  async assertPassageContactAllowed(userId: string, receiverId: string): Promise<void> {
    if ((await this.blocks.listBlockedIds(userId)).has(receiverId)) {
      throw AppError.contactBlocked();
    }
    if (await this.blocks.isBlockedEitherDirection(userId, receiverId)) {
      throw AppError.passageStateConflict('这段共途当前不允许新的通信');
    }
  }

  async replyErrorFor(
    user: AuthenticatedUser,
    target: Postcard,
    reason: ReplyBlockReason,
  ): Promise<AppError> {
    if (
      reason === 'BLOCKED' &&
      target.passageId !== null &&
      !(await this.blocks.listBlockedIds(user.id)).has(target.senderId)
    ) {
      return AppError.passageStateConflict('这段共途当前不允许新的通信');
    }
    return postcardReplyError(reason);
  }

  /** 草稿阶段也限制在服务端收件人来源内，避免通过草稿接口枚举其他用户。 */
  async assertDraftRecipientAllowed(
    user: AuthenticatedUser,
    recipientId: string | null | undefined,
  ): Promise<void> {
    if (!recipientId) {
      return;
    }
    const allowed = await this.allowedRecipientIds(user);
    if (!allowed.has(recipientId)) {
      throw AppError.resourceNotAccessible();
    }
    await this.assertRecipientReachable(user.id, recipientId);
  }

  /**
   * U-04 抗探测：单向封锁与对方不接信（RESTING/CLOSED）命中任意一个，
   * 都返回完全一致的 409 RECIPIENT_UNAVAILABLE；草稿阶段不检查收件人城市。
   * 返回已取到的收件人资料，供发送路径复用，避免重复查询。
   */
  async assertRecipientReachable(userId: string, recipientId: string): Promise<MailProfile> {
    if (await this.blocks.isBlockedEitherDirection(userId, recipientId)) {
      throw AppError.recipientUnavailable();
    }
    const profile = (await this.profiles.findMailProfiles([recipientId]))[0];
    if (!profile || profile.receptionMode !== 'OPEN') {
      throw AppError.recipientUnavailable();
    }
    return profile;
  }

  async allowedRecipientIds(user: AuthenticatedUser): Promise<Set<string>> {
    const demoEmails = this.config.postcardDemoRecipientEmails;
    const [accounts, penpalIds] = await Promise.all([
      demoEmails.length > 0
        ? this.accounts.findPublicByEmails(demoEmails)
        : Promise.resolve([]),
      this.penpals.listActiveCounterpartIds(user.id),
    ]);
    return new Set([...accounts.map((account) => account.id), ...penpalIds]);
  }
}
