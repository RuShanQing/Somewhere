import { Injectable } from '@nestjs/common';
import type { EncounterPreference, ReceptionMode } from '@prisma/client';
import { AccountService } from '../auth/account.service';
import { defaultAvatarFor, type AvatarComposition } from './domain/avatar';
import type { CitySummary } from './profile.types';
import { ProfileRepository, type ProfileWithCity } from './repositories/profile.repository';

/** 投递距离计算所需的最小城市坐标；仅后端服务内部使用，绝不进入 HTTP DTO。 */
export interface DeliveryCityPoint {
  id: string;
  centroidLat: number;
  centroidLon: number;
}

/** 投递需要的最小资料：昵称、城市与接信状态；绝不包含邮箱。 */
export interface MailProfile {
  userId: string;
  nickname: string;
  cityId: string | null;
  city: CitySummary | null;
  receptionMode: ReceptionMode;
  avatar: AvatarComposition | null;
}

/** 相遇推荐候选视图（含偏好与内部活跃时间）；gender/ageBand/lastActiveAt 仅供服务端过滤与排序，绝不对外返回。 */
export interface EncounterCandidate {
  userId: string;
  nickname: string;
  cityId: string | null;
  city: CitySummary | null;
  receptionMode: ReceptionMode;
  bio: string | null;
  gender: string | null;
  ageBand: string | null;
  languages: string[];
  topicTags: string[];
  avatar: AvatarComposition | null;
  participate: boolean;
  excludedCityIds: string[];
  excludedTopicTags: string[];
  genderRange: string[];
  ageBandRange: string[];
  lastActiveAt: Date | null;
}

export interface ReceptionModeSummary {
  open: number;
  resting: number;
  closed: number;
}

/**
 * ProfileModule 对其他模块公开的只读入口。
 * PostcardModule 通过它判断收件人是否可接信以及双方城市，不直接访问 profiles/users 表。
 */
@Injectable()
export class ProfileReader {
  constructor(
    private readonly profiles: ProfileRepository,
    private readonly accounts: AccountService,
  ) {}

  async findMailProfile(userId: string): Promise<MailProfile | null> {
    const profiles = await this.findMailProfiles([userId]);
    return profiles[0] ?? null;
  }

  /**
   * 仅返回投递 ETA 计算所需的城市坐标快照（未设置城市则为 null）。
   * 坐标仅用于服务端距离计算，绝不序列化进外部响应。
   */
  async findDeliverySnapshots(userIds: string[]): Promise<Map<string, DeliveryCityPoint | null>> {
    const uniqueIds = Array.from(new Set(userIds));
    const result = new Map<string, DeliveryCityPoint | null>();
    for (const userId of uniqueIds) {
      result.set(userId, null);
    }
    if (uniqueIds.length === 0) {
      return result;
    }
    const profiles = await this.profiles.findManyByUserIds(uniqueIds);
    for (const profile of profiles) {
      result.set(
        profile.userId,
        profile.city
          ? {
              id: profile.city.id,
              centroidLat: profile.city.centroidLat,
              centroidLon: profile.city.centroidLon,
            }
          : null,
      );
    }
    return result;
  }

  async findMailProfiles(userIds: string[]): Promise<MailProfile[]> {
    const uniqueIds = Array.from(new Set(userIds));
    if (uniqueIds.length === 0) {
      return [];
    }

    const [accounts, profiles] = await Promise.all([
      this.accounts.findPublicByIds(uniqueIds),
      this.profiles.findManyByUserIds(uniqueIds),
    ]);
    const accountById = new Map(accounts.map((account) => [account.id, account]));
    const profileByUserId = new Map(profiles.map((profile) => [profile.userId, profile]));

    return uniqueIds.flatMap((userId) => {
      const account = accountById.get(userId);
      if (!account) {
        return [];
      }
      return [this.toMailProfile(userId, account.nickname, profileByUserId.get(userId) ?? null)];
    });
  }

  async findMailProfilesByEmails(emails: string[]): Promise<MailProfile[]> {
    const uniqueEmails = Array.from(new Set(emails.filter((email) => email.length > 0)));
    if (uniqueEmails.length === 0) {
      return [];
    }
    const accounts = await this.accounts.findPublicByEmails(uniqueEmails);
    return this.findMailProfiles(accounts.map((account) => account.id));
  }

  /**
   * 返回每个用户的有效头像组合：已定制用其组合，未定制用确定性默认。
   * 供故事作者等不暴露 userId 的公开场景服务端解析头像。
   */
  async findResolvedAvatars(userIds: string[]): Promise<Map<string, AvatarComposition>> {
    const uniqueIds = Array.from(new Set(userIds));
    const profiles = await this.profiles.findManyByUserIds(uniqueIds);
    const byUserId = new Map(profiles.map((profile) => [profile.userId, profile]));
    return new Map(
      uniqueIds.map((userId) => {
        const raw = byUserId.get(userId)?.avatar as AvatarComposition | null | undefined;
        return [userId, raw ?? defaultAvatarFor(userId)];
      }),
    );
  }

  private toMailProfile(
    userId: string,
    nickname: string,
    profile: ProfileWithCity | null,
  ): MailProfile {
    return {
      userId,
      nickname,
      cityId: profile?.cityId ?? null,
      city: profile?.city
        ? {
            id: profile.city.id,
            name: profile.city.name,
            countryCode: profile.city.countryCode,
          }
        : null,
      receptionMode: profile?.receptionMode ?? 'OPEN',
      avatar: (profile?.avatar as AvatarComposition | null) ?? null,
    };
  }

  /** 参与相遇推荐的候选（participate=true）。供 EncounterModule 只读。 */
  async listEncounterCandidates(): Promise<EncounterCandidate[]> {
    const rows = await this.profiles.findParticipatingCandidates();
    return rows.flatMap((row) => {
      const profile = row.user.profile;
      if (!profile) {
        return [];
      }
      return [this.toCandidate(row.userId, row.user.nickname, row.user.lastActiveAt, profile, row)];
    });
  }

  /**
   * viewer 与候选的名片向量余弦相似度（pgvector <=>，[0, 1]）。
   * 仅返回双方向量均非空的候选；无向量的候选由调用方降级 Jaccard。分值绝不对外返回。
   */
  async findSemanticSimilarities(
    viewerUserId: string,
    candidateUserIds: string[],
  ): Promise<Map<string, number>> {
    return this.profiles.findProfileCosineSimilarities(viewerUserId, candidateUserIds);
  }

  /**
   * 登录用户名片向量字面量（pgvector [x,y,...]）；无向量返回 null。
   * 供 StoryModule 个性化排序只读消费，避免跨模块直查 profiles 表；分值绝不对外返回。
   */
  async findProfileEmbeddingLiteral(userId: string): Promise<string | null> {
    return this.profiles.findProfileEmbeddingLiteral(userId);
  }

  /** A-06 离线聚合专用：按接信状态统计用户数，不含任何个人属性。 */
  async summarizeReceptionModes(): Promise<ReceptionModeSummary> {
    return this.profiles.countByReceptionMode();
  }

  /** 单个用户的相遇视图（含偏好默认值与内部活跃时间）；账号不存在返回 null。 */
  async findEncounterProfile(userId: string): Promise<EncounterCandidate | null> {
    const [accounts, lastActiveAt, profile, preferences] = await Promise.all([
      this.accounts.findPublicByIds([userId]),
      this.accounts.findLastActiveAt(userId),
      this.profiles.findByUserId(userId),
      this.profiles.findPreferences(userId),
    ]);
    const account = accounts[0];
    if (!account) {
      return null;
    }
    return this.toCandidate(userId, account.nickname, lastActiveAt, profile, preferences);
  }

  private toCandidate(
    userId: string,
    nickname: string,
    lastActiveAt: Date | null,
    profile: ProfileWithCity | null,
    preferences: EncounterPreference | null,
  ): EncounterCandidate {
    return {
      userId,
      nickname,
      cityId: profile?.cityId ?? null,
      city: profile?.city
        ? { id: profile.city.id, name: profile.city.name, countryCode: profile.city.countryCode }
        : null,
      receptionMode: profile?.receptionMode ?? 'OPEN',
      bio: profile?.bio ?? null,
      gender: profile?.gender ?? null,
      ageBand: profile?.ageBand ?? null,
      languages: profile?.languages ?? [],
      topicTags: profile?.topicTags ?? [],
      avatar: (profile?.avatar as AvatarComposition | null) ?? null,
      participate: preferences?.participate ?? false,
      excludedCityIds: preferences?.excludedCityIds ?? [],
      excludedTopicTags: preferences?.excludedTopicTags ?? [],
      genderRange: preferences?.genderRange ?? [],
      ageBandRange: preferences?.ageBandRange ?? [],
      lastActiveAt,
    };
  }
}
