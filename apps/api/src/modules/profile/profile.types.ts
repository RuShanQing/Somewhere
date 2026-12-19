import type { ReceptionMode } from '@prisma/client';
import type { AgeBandValue, GenderValue } from '../../common/identity/encounter-options';
import type { AvatarComposition } from './domain/avatar';

export interface CitySummary {
  id: string;
  name: string;
  countryCode: string;
}

export interface EncounterPreferencesView {
  participate: boolean;
  excludedCityIds: string[];
  excludedTopicTags: string[];
  genderRange: string[];
  ageBandRange: string[];
}

export interface DeprecatedTaxonomyItem {
  code: string;
  label: string;
}

export interface DeprecatedTaxonomy {
  topics: DeprecatedTaxonomyItem[];
  languages: DeprecatedTaxonomyItem[];
}

export interface ProfileView {
  userId: string;
  nickname: string;
  city: CitySummary | null;
  receptionMode: ReceptionMode;
  avatar: AvatarComposition | null;
  bio: string | null;
  languages: string[];
  topicTags: string[];
  gender: GenderValue | null;
  ageBand: AgeBandValue | null;
  encounterPreferences: EncounterPreferencesView;
  deprecatedTaxonomy: DeprecatedTaxonomy;
}
