import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { EncounterPreference, ReceptionMode } from '@prisma/client';
import { AccountService } from '../auth/account.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { TaxonomyReader } from '../taxonomy/taxonomy-reader.service';
import { AppError } from '../../common/errors/app-error';
import { JsonLogger } from '../../common/logging/json-logger';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import type { AuthenticatedUser } from '../../common/http/request.types';
import type { AgeBandValue, GenderValue } from '../../common/identity/encounter-options';
import {
  isValidNickname,
  normalizeNickname,
} from '../../common/identity/nickname';
import { CityService } from './city.service';
import { validateAvatarComposition, type AvatarComposition } from './domain/avatar';
import {
  buildEffectiveAllowedCodes,
  validateAgeBandRange,
  validateBio,
  validateExcludedCityIds,
  validateExcludedTopics,
  validateGenderRange,
  validateLanguages,
  validateTopics,
} from './domain/encounter-fields';
import { isReceptionMode } from './domain/reception';
import type { ProfileView } from './profile.types';
import {
  ProfileRepository,
  type PreferenceChanges,
  type ProfileWithCity,
} from './repositories/profile.repository';

export interface EncounterPreferencesInput {
  participate?: boolean;
  excludedCityIds?: string[];
  excludedTopicTags?: string[];
  genderRange?: string[];
  ageBandRange?: string[];
}

export interface UpdateProfileInput {
  nickname?: string;
  cityId?: string | null;
  receptionMode?: ReceptionMode;
  avatar?: AvatarComposition | null;
  bio?: string | null;
  languages?: string[];
  topicTags?: string[];
  gender?: GenderValue | null;
  ageBand?: AgeBandValue | null;
  encounterPreferences?: EncounterPreferencesInput;
}

@Injectable()
export class ProfileService implements OnModuleDestroy {
  private readonly logger = new JsonLogger();
  private readonly pendingEmbeddings = new Set<Promise<void>>();

  constructor(
    private readonly profiles: ProfileRepository,
    private readonly cities: CityService,
    private readonly accounts: AccountService,
    private readonly embeddings: EmbeddingService,
    private readonly taxonomy: TaxonomyReader,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** 测试与停机用：等待全部在途名片向量刷新完成。 */
  async waitForPendingEmbeddings(): Promise<void> {
    while (this.pendingEmbeddings.size > 0) {
      await Promise.all(Array.from(this.pendingEmbeddings));
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.waitForPendingEmbeddings();
  }

  async getForUser(user: AuthenticatedUser): Promise<ProfileView> {
    const [profile, preferences] = await Promise.all([
      this.profiles.findByUserId(user.id),
      this.profiles.findPreferences(user.id),
    ]);
    return this.buildView(user.id, user.nickname, profile, preferences);
  }

  async updateForUser(
    user: AuthenticatedUser,
    input: UpdateProfileInput,
  ): Promise<ProfileView> {
    const hasNickname = input.nickname !== undefined;
    const hasCity = input.cityId !== undefined;
    const hasReceptionMode = input.receptionMode !== undefined;
    const hasAvatar = input.avatar !== undefined;
    const hasBio = input.bio !== undefined;
    const hasLanguages = input.languages !== undefined;
    const hasTopics = input.topicTags !== undefined;
    const hasGender = input.gender !== undefined;
    const hasAgeBand = input.ageBand !== undefined;
    const prefs = input.encounterPreferences;
    const hasPreferences = prefs !== undefined;

    if (
      !hasNickname && !hasCity && !hasReceptionMode && !hasAvatar && !hasBio &&
      !hasLanguages && !hasTopics && !hasGender && !hasAgeBand && !hasPreferences
    ) {
      throw AppError.validation(['body:empty']);
    }

    let nickname = user.nickname;
    if (hasNickname) {
      nickname = normalizeNickname(input.nickname ?? '');
      if (!isValidNickname(nickname)) {
        throw AppError.validation(['nickname:length']);
      }
    }

    if (hasReceptionMode && !isReceptionMode(input.receptionMode)) {
      throw AppError.validation(['receptionMode:invalid']);
    }

    if (hasAvatar && input.avatar !== null) {
      const result = validateAvatarComposition(input.avatar);
      if (!result.ok) {
        throw AppError.validation(result.errors);
      }
    }

    const errors: string[] = [];
    let bio: string | null | undefined;
    if (hasBio) {
      const result = validateBio(input.bio);
      if (!result.ok) {
        errors.push(...result.errors);
      } else {
        bio = result.value;
      }
    }
    const needsTaxonomy = hasLanguages || hasTopics || prefs?.excludedTopicTags !== undefined;

    let preferenceChanges: PreferenceChanges | undefined;
    if (hasPreferences && prefs) {
      const changes: PreferenceChanges = {};
      if (prefs.participate !== undefined) {
        changes.participate = prefs.participate;
      }
      if (prefs.excludedCityIds !== undefined) {
        const result = validateExcludedCityIds(prefs.excludedCityIds);
        if (!result.ok) {
          errors.push(...result.errors);
        } else {
          changes.excludedCityIds = result.value;
        }
      }
      if (prefs.genderRange !== undefined) {
        const result = validateGenderRange(prefs.genderRange);
        if (!result.ok) {
          errors.push(...result.errors);
        } else {
          changes.genderRange = result.value;
        }
      }
      if (prefs.ageBandRange !== undefined) {
        const result = validateAgeBandRange(prefs.ageBandRange);
        if (!result.ok) {
          errors.push(...result.errors);
        } else {
          changes.ageBandRange = result.value;
        }
      }
      preferenceChanges = changes;
    }

    if (errors.length > 0) {
      throw AppError.validation(errors);
    }

    // 先验证城市，避免昵称已更新但城市非法的半成功状态
    if (hasCity && input.cityId !== null) {
      const city = await this.cities.findById(input.cityId as string);
      if (!city) {
        throw AppError.validation(['cityId:notFound']);
      }
    }

    // U-07 / A-07：名片字段、词表校验与偏好配额同事务落库（users FOR UPDATE + 词表 FOR SHARE 串行化）。
    const hasProfileFields =
      hasCity ||
      hasReceptionMode ||
      hasAvatar ||
      hasBio ||
      hasLanguages ||
      hasTopics ||
      hasGender ||
      hasAgeBand;
    const { profile, preferences } =
      hasProfileFields || (hasPreferences && preferenceChanges)
        ? await this.profiles.updateProfileWithPreferences(
            user.id,
            async ({ tx, existingProfile, existingPreferences }) => {
              let languages: string[] | undefined;
              let topicTags: string[] | undefined;
              let resolvedPreferences = preferenceChanges;

              if (needsTaxonomy) {
                const taxonomySnapshot = await this.taxonomy.getValidationSnapshot(tx);
                const txErrors: string[] = [];

                if (hasLanguages) {
                  const allowedLanguages = buildEffectiveAllowedCodes(
                    taxonomySnapshot.activeLanguages,
                    taxonomySnapshot.knownLanguages,
                    existingProfile?.languages ?? [],
                  );
                  const result = validateLanguages(input.languages, allowedLanguages);
                  if (!result.ok) {
                    txErrors.push(...result.errors);
                  } else {
                    languages = result.value;
                  }
                }
                if (hasTopics) {
                  const allowedTopics = buildEffectiveAllowedCodes(
                    taxonomySnapshot.activeTopics,
                    taxonomySnapshot.knownTopics,
                    existingProfile?.topicTags ?? [],
                  );
                  const result = validateTopics(input.topicTags, allowedTopics);
                  if (!result.ok) {
                    txErrors.push(...result.errors);
                  } else {
                    topicTags = result.value;
                  }
                }
                if (prefs?.excludedTopicTags !== undefined) {
                  const allowedExcludedTopics = buildEffectiveAllowedCodes(
                    taxonomySnapshot.activeTopics,
                    taxonomySnapshot.knownTopics,
                    existingPreferences?.excludedTopicTags ?? [],
                  );
                  const result = validateExcludedTopics(prefs.excludedTopicTags, allowedExcludedTopics);
                  if (!result.ok) {
                    txErrors.push(...result.errors);
                  } else {
                    resolvedPreferences = {
                      ...(resolvedPreferences ?? {}),
                      excludedTopicTags: result.value,
                    };
                  }
                }

                if (txErrors.length > 0) {
                  throw AppError.validation(txErrors);
                }
              }

              return {
                ...(hasProfileFields
                  ? {
                      profile: {
                        cityId: input.cityId,
                        receptionMode: input.receptionMode,
                        avatar: input.avatar,
                        bio,
                        languages,
                        topicTags,
                        gender: input.gender,
                        ageBand: input.ageBand,
                      },
                    }
                  : {}),
                ...(hasPreferences && resolvedPreferences
                  ? { preferences: resolvedPreferences }
                  : {}),
              };
            },
            {
              maxChangesPerDay: this.config.encounterPreferenceMaxChangesPerDay,
              today: new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`),
            },
          )
        : {
            profile: await this.profiles.findByUserId(user.id),
            preferences: await this.profiles.findPreferences(user.id),
          };

    if (hasNickname) {
      await this.accounts.updateNickname(user.id, nickname);
    }

    // ADR 0016 §2.3：仅 participate=true 才向量化；关闭参与绝不调用 EmbeddingService，
    // 残留向量异步清 NULL（带字段一致性条件，防止误清并发变更后的新快照）。
    if (profile) {
      const participating = preferences?.participate === true;
      if (participating && (hasBio || hasLanguages || hasTopics || hasPreferences)) {
        this.scheduleEmbeddingRefresh(user.id, profile);
      } else if (!participating && profile.embeddingTextHash !== null) {
        this.scheduleEmbeddingClear(user.id, profile);
      }
    }

    return this.buildView(user.id, nickname, profile, preferences);
  }

  /**
   * U-07 名片向量异步刷新：仅 bio/topicTags/languages 公开匹配文本；
   * 哈希未变跳过，空文本清 NULL；失败只记日志，不阻塞资料保存。
   */
  private scheduleEmbeddingRefresh(userId: string, profile: ProfileWithCity): void {
    const input = {
      bio: profile.bio,
      topicTags: profile.topicTags,
      languages: profile.languages,
    };
    const textHash = this.embeddings.profileTextHash(input);
    if (textHash === (profile.embeddingTextHash ?? null)) {
      return;
    }
    this.trackEmbeddingTask(async () => {
      if (textHash === null) {
        await this.profiles.updateEmbedding(userId, null, null, input);
        return;
      }
      const embedding = await this.embeddings.embedPublicProfile(input);
      if (!embedding) {
        return;
      }
      await this.profiles.updateEmbedding(
        userId,
        this.embeddings.formatVectorLiteral(embedding.vector),
        embedding.textHash,
        input,
      );
    }, userId);
  }

  /** 关闭参与时清残留向量；不调用 EmbeddingService，字段已变化则放弃清理。 */
  private scheduleEmbeddingClear(userId: string, profile: ProfileWithCity): void {
    const expected = {
      bio: profile.bio,
      topicTags: profile.topicTags,
      languages: profile.languages,
    };
    this.trackEmbeddingTask(async () => {
      await this.profiles.updateEmbedding(userId, null, null, expected);
    }, userId);
  }

  private trackEmbeddingTask(run: () => Promise<void>, userId: string): void {
    const task = (async () => {
      try {
        await run();
      } catch (error) {
        this.logger.record({
          level: 'error',
          msg: 'profile_embedding_refresh_failed',
          userId,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    })();
    this.pendingEmbeddings.add(task);
    void task.finally(() => {
      this.pendingEmbeddings.delete(task);
    });
  }

  private async buildView(
    userId: string,
    nickname: string,
    profile: ProfileWithCity | null,
    preferences: EncounterPreference | null,
  ): Promise<ProfileView> {
    const deprecatedTaxonomy = await this.taxonomy.findInactiveByCodes({
      topicCodes: [...(profile?.topicTags ?? []), ...(preferences?.excludedTopicTags ?? [])],
      languageCodes: profile?.languages ?? [],
    });
    return {
      userId,
      nickname,
      city: profile?.city ? { id: profile.city.id, name: profile.city.name, countryCode: profile.city.countryCode } : null,
      receptionMode: profile?.receptionMode ?? 'OPEN',
      avatar: (profile?.avatar as AvatarComposition | null) ?? null,
      bio: profile?.bio ?? null,
      languages: profile?.languages ?? [],
      topicTags: profile?.topicTags ?? [],
      gender: (profile?.gender as GenderValue | null) ?? null,
      ageBand: (profile?.ageBand as AgeBandValue | null) ?? null,
      encounterPreferences: {
        participate: preferences?.participate ?? false,
        excludedCityIds: preferences?.excludedCityIds ?? [],
        excludedTopicTags: preferences?.excludedTopicTags ?? [],
        genderRange: preferences?.genderRange ?? [],
        ageBandRange: preferences?.ageBandRange ?? [],
      },
      deprecatedTaxonomy,
    };
  }
}