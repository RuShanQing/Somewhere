/**
 * 共途状态机：纯函数，不依赖 NestJS / Prisma / 数据库。
 *
 * 三个维度必须分开判断：
 * - progressStatus：这段共同经历走到哪一步；
 * - consentState：这个人自己是否允许新的共途通信；
 * - 记忆可见性：由 MemoryModule 单独判断，本文件不涉及。
 */

export type PassageKind = 'ONE_OFF' | 'ONGOING';
export type PassageProgressStatus = 'ACTIVE' | 'COMPLETED' | 'ENDED';
export type PassageConsentState = 'ALLOW' | 'PAUSED' | 'CLOSED';
export type PassageAction = 'PAUSE' | 'RESUME' | 'COMPLETE' | 'END';
export type PassageActionOutcome = 'APPLY' | 'NOOP' | 'CONFLICT';
export type PersonalArchiveAction = 'ARCHIVE' | 'UNARCHIVE';
export type PersonalArchiveOutcome = 'APPLY' | 'NOOP';

export interface PassageActionContext {
  progressStatus: PassageProgressStatus;
  ownConsentState: PassageConsentState;
}

export interface PassageActionDecision {
  outcome: PassageActionOutcome;
  progressStatus: PassageProgressStatus;
  consentState: PassageConsentState;
  setsPausedAt: boolean;
  clearPausedAt: boolean;
}

function decision(
  outcome: PassageActionOutcome,
  context: PassageActionContext,
  overrides: Partial<Pick<PassageActionDecision, 'progressStatus' | 'consentState' | 'setsPausedAt' | 'clearPausedAt'>> = {},
): PassageActionDecision {
  return {
    outcome,
    progressStatus: context.progressStatus,
    consentState: context.ownConsentState,
    setsPausedAt: false,
    clearPausedAt: false,
    ...overrides,
  };
}

export function decidePassageAction(
  action: PassageAction,
  context: PassageActionContext,
): PassageActionDecision {
  switch (action) {
    case 'PAUSE': {
      if (context.progressStatus !== 'ACTIVE') {
        return decision('CONFLICT', context);
      }
      if (context.ownConsentState === 'CLOSED') {
        return decision('CONFLICT', context);
      }
      if (context.ownConsentState === 'PAUSED') {
        return decision('NOOP', context);
      }
      return decision('APPLY', context, {
        consentState: 'PAUSED',
        setsPausedAt: true,
      });
    }

    case 'RESUME': {
      if (context.progressStatus !== 'ACTIVE') {
        return decision('CONFLICT', context);
      }
      if (context.ownConsentState === 'CLOSED') {
        return decision('CONFLICT', context);
      }
      if (context.ownConsentState === 'ALLOW') {
        return decision('NOOP', context);
      }
      return decision('APPLY', context, {
        consentState: 'ALLOW',
        clearPausedAt: true,
      });
    }

    case 'COMPLETE': {
      if (context.progressStatus === 'ENDED') {
        return decision('CONFLICT', context);
      }
      if (context.progressStatus === 'COMPLETED') {
        return decision('NOOP', context);
      }
      return decision('APPLY', context, { progressStatus: 'COMPLETED' });
    }

    case 'END': {
      if (context.progressStatus === 'COMPLETED') {
        return decision('CONFLICT', context);
      }
      if (context.progressStatus === 'ENDED') {
        return decision('NOOP', context);
      }
      return decision('APPLY', context, { progressStatus: 'ENDED' });
    }
  }
}

/** 个人收纳是参与者级视图整理，独立于经历进度，双方互不影响。 */
export function decidePersonalArchive(
  action: PersonalArchiveAction,
  currentArchivedAt: Date | null,
): PersonalArchiveOutcome {
  if (action === 'ARCHIVE') {
    return currentArchivedAt === null ? 'APPLY' : 'NOOP';
  }
  return currentArchivedAt !== null ? 'APPLY' : 'NOOP';
}
