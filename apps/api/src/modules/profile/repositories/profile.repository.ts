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

  async upsert(userId: string, changes: ProfileChanges): Promise<ProfileWithCity> {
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

    return this.prisma.profile.upsert({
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

  async findPreferences(userId: string): Promise<EncounterPreference | null> {
    return this.prisma.encounterPreference.findUnique({ where: { userId } });
  }

  async upsertPreferences(userId: string, changes: PreferenceChanges): Promise<EncounterPreference> {
    const update: Prisma.EncounterPreferenceUpdateInput = {};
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
    return this.prisma.encounterPreference.upsert({
      where: { userId },
      create: {
        userId,
        participate: changes.participate ?? false,
        excludedCityIds: changes.excludedCityIds ?? [],
        excludedTopicTags: changes.excludedTopicTags ?? [],
        genderRange: (changes.genderRange ?? []) as Gender[],
        ageBandRange: (changes.ageBandRange ?? []) as AgeBand[],
      },
      update,
    });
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
