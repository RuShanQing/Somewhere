import type { PassageKind, PassageProgressStatus, Prisma } from '@prisma/client';

/** 共途、两名参与者与上一程的窄信息；只在本模块内部与 Repository 之间传递。 */
export const PASSAGE_RECORD_INCLUDE = {
  participants: true,
  previousPassage: { select: { id: true, topic: true } },
} satisfies Prisma.PassageInclude;

export type PassageRecord = Prisma.PassageGetPayload<{
  include: typeof PASSAGE_RECORD_INCLUDE;
}>;

export interface PassageLineageNodeRecord {
  id: string;
  topic: string;
  kind: PassageKind;
  progressStatus: PassageProgressStatus;
  completedAt: Date | null;
  createdAt: Date;
  previousPassageId: string | null;
  participantIds: string[];
}
