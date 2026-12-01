import { Injectable } from '@nestjs/common';
import type { EncounterPreference, ReceptionMode } from '@prisma/client';
import { AccountService } from '../auth/account.service';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import type { AgeBandValue, GenderValue } from '../../common/identity/encounter-options';
import {
  isValidNickname,
  normalizeNickname,
} from '../../common/identity/nickname';
import { CityService } from './city.service';
import { validateAvatarComposition, type AvatarComposition } from './domain/avatar';
import {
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
export class ProfileService {
  constructor(
    private readonly profiles: ProfileRepository,
    private readonly cities: CityService,
    private readonly accounts: AccountService,
  ) {}

  async getForUser(user: AuthenticatedUser): Promise<ProfileView> {
    const [profile, preferences] = await Promise.all([
      this.profiles.findByUserId(user.id),
      this.profiles.findPreferences(user.id),
    ]);
    return this.toView(user.id, user.nickname, profile, preferences);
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
    let languages: string[] | undefined;
    let topicTags: string[] | undefined;
    if (hasLanguages) {
      const result = validateLanguages(input.languages);
      if (!result.ok) {
        errors.push(...result.errors);
      } else {
        languages = result.value;
      }
    }
    if (hasTopics) {
      const result = validateTopics(input.topicTags);
      if (!result.ok) {
        errors.push(...result.errors);
      } else {
        topicTags = result.value;
      }
    }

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
      if (prefs.excludedTopicTags !== undefined) {
        const result = validateExcludedTopics(prefs.excludedTopicTags);
        if (!result.ok) {
          errors.push(...result.errors);
        } else {
          changes.excludedTopicTags = result.value;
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

    if (hasNickname) {
      await this.accounts.updateNickname(user.id, nickname);
    }

    const hasProfileFields =
      hasCity ||
      hasReceptionMode ||
      hasAvatar ||
      hasBio ||
      hasLanguages ||
      hasTopics ||
      hasGender ||
      hasAgeBand;
    const profile = hasProfileFields
      ? await this.profiles.upsert(user.id, {
          cityId: input.cityId,
          receptionMode: input.receptionMode,
          avatar: input.avatar,
          bio,
          languages,
          topicTags,
          gender: input.gender,
          ageBand: input.ageBand,
        })
      : await this.profiles.findByUserId(user.id);

    const preferences =
      hasPreferences && preferenceChanges
        ? await this.profiles.upsertPreferences(user.id, preferenceChanges)
        : await this.profiles.findPreferences(user.id);

    return this.toView(user.id, nickname, profile, preferences);
  }

  private toView(
    userId: string,
    nickname: string,
    profile: ProfileWithCity | null,
    preferences: EncounterPreference | null,
  ): ProfileView {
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
    };
  }
}