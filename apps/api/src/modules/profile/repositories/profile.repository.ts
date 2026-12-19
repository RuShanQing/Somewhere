import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type AgeBand,
  type City,
  type EncounterPreference,
  type Gender,
  type Profile,
  type ReceptionMode,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { AppError } from '../../../common/errors/app-error';
import type { AgeBandValue, GenderValue } from '../../../common/identity/encounter-options';
import type { AvatarComposition } from '../domain/avatar';

export type ProfileWithCity = Profile & { city: City | null };

export interface ProfileChanges {
  cityId?: string | null;
  receptionMode?: ReceptionMode;
  avatar?: AvatarComposition | null;
  bio?: string | null;
  languages?: string[];
  topicTags?: string[];
  gender?: GenderValue | null;
  ageBand?: AgeBandValue | null;
}

export interface PreferenceChanges {
  participate?: boolean;
  excludedCityIds?: string[];
  excludedTopicTags?: string[];
  genderRange?: string[];
  ageBandRange?: string[];
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((value, index) => value === right[index]);
}

/** 与库中现值（无记录按默认值）逐项比较；顺序不同但集合相同视为未变化。 */
function preferenceChanged(current: EncounterPreference | null, changes: PreferenceChanges): boolean {
  if (changes.participate !== undefined && changes.participate !== (current?.participate ?? false)) {
    return true;
  }
  if (changes.excludedCityIds !== undefined && !sameSet(changes.excludedCityIds, current?.excludedCityIds ?? [])) {
    return true;
  }
  if (changes.excludedTopicTags !== undefined && !sameSet(changes.excludedTopicTags, current?.excludedTopicTags ?? [])) {
    return true;
  }
  if (changes.genderRange !== undefined && !sameSet(changes.genderRange, current?.genderRange ?? [])) {
    return true;
  }
  if (changes.ageBandRange !== undefined && !sameSet(changes.ageBandRange, current?.ageBandRange ?? [])) {
    return true;
  }
  return false;
}

/** 异步向量写回的调度时刻字段快照；字段已变化时丢弃过期任务。 */
export interface EmbeddingExpectedFields {
  bio: string | null;
  topicTags: string[];
  languages: string[];
}

type TxClient = Prisma.TransactionClient;

function upsertProfileTx(tx: TxClient, userId: string, changes: ProfileChanges): Promise<ProfileWithCity> {
  const update: Prisma.ProfileUpdateInput = {};
  if (changes.cityId !== undefined) {
    update.city =
      changes.cityId === null
        ? { disconnect: true }
        : { connect: { id: changes.cityId } };
  }
  if (changes.receptionMode !== undefined) {
    update.receptionMode = changes.receptionMode;
  }
  if (changes.avatar !== undefined) {
    update.avatar =
      changes.avatar === null
        ? Prisma.DbNull
        : (changes.avatar as unknown as Prisma.InputJsonValue);
  }
  if (changes.bio !== undefined) {
    update.bio = changes.bio;
  }
  if (changes.languages !== undefined) {
    update.languages = changes.languages;
  }
  if (changes.topicTags !== undefined) {
    update.topicTags = changes.topicTags;
  }
  if (changes.gender !== undefined) {
    update.gender = changes.gender;
  }
  if (changes.ageBand !== undefined) {
    update.ageBand = changes.ageBand;
  }

  const avatarCreate =
    changes.avatar === undefined
      ? {}
      : {
          avatar:
            changes.avatar === null
              ? Prisma.DbNull
              : (changes.avatar as unknown as Prisma.InputJsonValue),
        };

  return tx.profile.upsert({
    where: { userId },
    create: {
      userId,
      cityId: changes.cityId ?? null,
      ...(changes.receptionMode ? { receptionMode: changes.receptionMode } : {}),
      ...avatarCreate,
      ...(changes.bio !== undefined ? { bio: changes.bio } : {}),
      ...(changes.languages !== undefined ? { languages: changes.languages } : {}),
      ...(changes.topicTags !== undefined ? { topicTags: changes.topicTags } : {}),
      ...(changes.gender !== undefined ? { gender: changes.gender } : {}),
      ...(changes.ageBand !== undefined ? { ageBand: changes.ageBand } : {}),
    },
    update,
    include: { city: true },
  });
}

/**
 * U-07 防二分枚举探测：仅当规范化后的偏好值实际变化时消耗 UTC 自然日配额；
 * 超限在写库前抛 429，未超限则同事务累加计数（跨天重置为 1）。
 * 调用方须已持有 users 行锁以串行化同用户并发。
 */
async function applyPreferencesWithQuotaTx(
  tx: TxClient,
  userId: string,
  current: EncounterPreference | null,
  changes: PreferenceChanges,
  quota: { maxChangesPerDay: number; today: Date },
): Promise<EncounterPreference> {
  const create = {
    userId,
    participate: changes.participate ?? false,
    excludedCityIds: changes.excludedCityIds ?? [],
    excludedTopicTags: changes.excludedTopicTags ?? [],
    genderRange: (changes.genderRange ?? []) as Gender[],
    ageBandRange: (changes.ageBandRange ?? []) as AgeBand[],
  };
  if (!preferenceChanged(current, changes)) {
    return tx.encounterPreference.upsert({ where: { userId }, create, update: {} });
  }
  const sameDay =
    current !== null &&
    current.dailyChangeDate !== null &&
    current.dailyChangeDate.getTime() === quota.today.getTime();
  const usedToday = sameDay ? current.dailyChangeCount : 0;
  if (usedToday >= quota.maxChangesPerDay) {
    throw AppError.encounterPreferenceChangeLimitReached();
  }
  const update: Prisma.EncounterPreferenceUpdateInput = {
    dailyChangeDate: quota.today,
    dailyChangeCount: usedToday + 1,
  };
  if (changes.participate !== undefined) {
    update.participate = changes.participate;
  }
  if (changes.excludedCityIds !== undefined) {
    update.excludedCityIds = changes.excludedCityIds;
  }
  if (changes.excludedTopicTags !== undefined) {
    update.excludedTopicTags = changes.excludedTopicTags;
  }
  if (changes.genderRange !== undefined) {
    update.genderRange = changes.genderRange as Gender[];
  }
  if (changes.ageBandRange !== undefined) {
    update.ageBandRange = changes.ageBandRange as AgeBand[];
  }
  return tx.encounterPreference.upsert({
    where: { userId },
    create: { ...create, dailyChangeDate: quota.today, dailyChangeCount: 1 },
    update,
  });
}

@Injectable()
export class ProfileRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByUserId(userId: string): Promise<ProfileWithCity | null> {
    return this.prisma.profile.findUnique({
      where: { userId },
      include: { city: true },
    });
  }

  async findManyByUserIds(userIds: string[]): Promise<ProfileWithCity[]> {
    if (userIds.length === 0) {
      return [];
    }
    return this.prisma.profile.findMany({
      where: { userId: { in: userIds } },
      include: { city: true },
    });
  }

  async findPreferences(userId: string): Promise<EncounterPreference | null> {
    return this.prisma.encounterPreference.findUnique({ where: { userId } });
  }

  /**
   * U-07：名片字段与偏好配额同事务落库，避免偏好 429 时名片已半更新。
   * 事务开头锁定 users 行，串行化同用户并发配额检查与首次建行（TOCTOU）。
   */
  async updateProfileWithPreferences(
    userId: string,
    resolveBundle: (ctx: {
      tx: Prisma.TransactionClient;
      existingProfile: ProfileWithCity | null;
      existingPreferences: EncounterPreference | null;
    }) => Promise<{ profile?: ProfileChanges; preferences?: PreferenceChanges }>,
    quota: { maxChangesPerDay: number; today: Date },
  ): Promise<{ profile: ProfileWithCity | null; preferences: EncounterPreference | null }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`);
      const existingProfile = await tx.profile.findUnique({
        where: { userId },
        include: { city: true },
      });
      const existingPreferences = await tx.encounterPreference.findUnique({ where: { userId } });
      const bundle = await resolveBundle({ tx, existingProfile, existingPreferences });
      const profile = bundle.profile
        ? await upsertProfileTx(tx, userId, bundle.profile)
        : existingProfile;
      const preferences = bundle.preferences
        ? await applyPreferencesWithQuotaTx(tx, userId, existingPreferences, bundle.preferences, quota)
        : existingPreferences;
      return { profile, preferences };
    });
  }

  /**
   * 异步刷新名片向量（参数化 SQL ::vector）；null 表示清空向量与哈希。
   * WHERE 附带调度时刻的 bio/topicTags/languages 一致性条件，丢弃过期异步任务的乱序写回。
   */
  async updateEmbedding(
    userId: string,
    vectorLiteral: string | null,
    textHash: string | null,
    expected: EmbeddingExpectedFields,
  ): Promise<void> {
    if (vectorLiteral === null) {
      await this.prisma.$executeRaw`
        UPDATE "profiles" SET "profile_embedding" = NULL, "embedding_text_hash" = NULL
        WHERE "user_id" = ${userId}::uuid
          AND "bio" IS NOT DISTINCT FROM ${expected.bio}
          AND "topic_tags" = ${expected.topicTags}::text[]
          AND "languages" = ${expected.languages}::text[]`;
      return;
    }
    await this.prisma.$executeRaw`
      UPDATE "profiles" SET "profile_embedding" = ${vectorLiteral}::vector, "embedding_text_hash" = ${textHash}
      WHERE "user_id" = ${userId}::uuid
        AND "bio" IS NOT DISTINCT FROM ${expected.bio}
        AND "topic_tags" = ${expected.topicTags}::text[]
        AND "languages" = ${expected.languages}::text[]`;
  }

  /**
   * pgvector 余弦相似度（1 - <=>），仅计算双方向量均非空的记录并钳位到 [0, 1]；
   * 显式排除 NaN 距离（零向量等非法数据），避免 LEAST(1, NaN) 抬升为满分。
   * 供 EncounterModule 经 ProfileReader 只读消费；分值绝不进入对外 DTO。
   */
  async findProfileCosineSimilarities(
    viewerUserId: string,
    candidateUserIds: string[],
  ): Promise<Map<string, number>> {
    const ids = Array.from(new Set(candidateUserIds)).filter((id) => id !== viewerUserId);
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<Array<{ userId: string; similarity: number }>>(Prisma.sql`
      SELECT c."user_id" AS "userId",
             GREATEST(0, LEAST(1, 1 - (c."profile_embedding" <=> v."profile_embedding"))) AS "similarity"
      FROM "profiles" c
      JOIN "profiles" v ON v."user_id" = ${viewerUserId}::uuid
      WHERE c."user_id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        AND c."profile_embedding" IS NOT NULL
        AND v."profile_embedding" IS NOT NULL
        AND (c."profile_embedding" <=> v."profile_embedding") <> 'NaN'::float8`);
    return new Map(rows.map((row) => [row.userId, Number(row.similarity)]));
  }

  /** 名片向量的 pgvector 字面量；无记录或无向量返回 null。仅供服务端排序，绝不对外返回。 */
  async findProfileEmbeddingLiteral(userId: string): Promise<string | null> {
    const rows = await this.prisma.$queryRaw<Array<{ literal: string }>>`
      SELECT "profile_embedding"::text AS "literal"
      FROM "profiles"
      WHERE "user_id" = ${userId}::uuid AND "profile_embedding" IS NOT NULL`;
    return rows[0]?.literal ?? null;
  }

  /** A-06 离线聚合专用：按接信状态分组计数，绝不读取简介、性别、年龄段或向量。 */
  async countByReceptionMode(): Promise<{ open: number; resting: number; closed: number }> {
    const grouped = await this.prisma.profile.groupBy({
      by: ['receptionMode'],
      _count: { _all: true },
    });
    const counts = { open: 0, resting: 0, closed: 0 };
    for (const row of grouped) {
      if (row.receptionMode === 'OPEN') {
        counts.open = row._count._all;
      } else if (row.receptionMode === 'RESTING') {
        counts.resting = row._count._all;
      } else if (row.receptionMode === 'CLOSED') {
        counts.closed = row._count._all;
      }
    }
    return counts;
  }

  /** 参与相遇推荐的候选（participate=true），联查昵称、内部活跃时间与资料。供 EncounterModule 只读。 */
  async findParticipatingCandidates() {
    return this.prisma.encounterPreference.findMany({
      where: { participate: true },
      include: {
        user: { select: { nickname: true, lastActiveAt: true, profile: { include: { city: true } } } },
      },
    });
  }
}
