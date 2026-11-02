/**
 * 公开故事举报的纯领域规则。
 *
 * 本阶段只允许 STORY；不读取或保存任何私人内容。
 * 本文件不依赖 NestJS / Prisma / 数据库。
 */

export const MAX_REPORT_DETAILS_LENGTH = 500;

export const REPORT_TARGET_TYPES = ['STORY'] as const;
export const REPORT_REASONS = [
  'PRIVACY',
  'CONTACT_INFO',
  'HARASSMENT',
  'ILLEGAL',
  'OTHER',
] as const;
export const REPORT_STATUSES = ['OPEN', 'DISMISSED', 'ACTIONED'] as const;
export const REPORT_RESOLUTIONS = ['DISMISS', 'REMOVE_STORY'] as const;

export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];
export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export type ReportResolution = (typeof REPORT_RESOLUTIONS)[number];

export type ReportDetailsValidation =
  | { ok: true; value: string | null }
  | { ok: false; reason: 'blank' | 'length' };

/**
 * 补充说明可省略；一旦提供，去首尾空白后必须非空且不超过 500 个 Unicode 字符。
 */
export function validateReportDetails(raw: string | undefined): ReportDetailsValidation {
  if (raw === undefined) {
    return { ok: true, value: null };
  }
  const value = raw.trim();
  if (value.length === 0) {
    return { ok: false, reason: 'blank' };
  }
  if (Array.from(value).length > MAX_REPORT_DETAILS_LENGTH) {
    return { ok: false, reason: 'length' };
  }
  return { ok: true, value };
}

/** 同一举报人对同一目标最多一个 OPEN 举报；处理时清空此键。 */
export function reportOpenKey(
  reporterId: string,
  targetType: ReportTargetType,
  targetId: string,
): string {
  return `${reporterId}:${targetType}:${targetId}`;
}

export type ReportCreateBlockReason =
  | 'STORY_NOT_PUBLIC'
  | 'SELF'
  | 'ALREADY_OPEN'
  | 'LIMIT_REACHED';

export interface ReportCreateContext {
  storyPublic: boolean;
  isSelf: boolean;
  hasOpen: boolean;
  overLimit: boolean;
}

/** 顺序即优先级：目标可见性 → 自举报 → 重复 → 限额。 */
export function reportCreateBlockReason(
  context: ReportCreateContext,
): ReportCreateBlockReason | null {
  if (!context.storyPublic) {
    return 'STORY_NOT_PUBLIC';
  }
  if (context.isSelf) {
    return 'SELF';
  }
  if (context.hasOpen) {
    return 'ALREADY_OPEN';
  }
  if (context.overLimit) {
    return 'LIMIT_REACHED';
  }
  return null;
}

export type ReportDecisionOutcome = 'APPLY' | 'CONFLICT';

/** 只有 OPEN 举报可以裁决；已处理举报返回冲突。 */
export function reportDecisionOutcome(status: ReportStatus): ReportDecisionOutcome {
  return status === 'OPEN' ? 'APPLY' : 'CONFLICT';
}

export interface ReportResolutionDecision {
  status: Extract<ReportStatus, 'DISMISSED' | 'ACTIONED'>;
  resolution: ReportResolution;
}

/** 举报裁决只允许两种结果，且状态与处理动作必须成对。 */
export function reportResolutionFor(
  action: Extract<ReportResolution, 'DISMISS' | 'REMOVE_STORY'>,
): ReportResolutionDecision {
  return action === 'DISMISS'
    ? { status: 'DISMISSED', resolution: 'DISMISS' }
    : { status: 'ACTIONED', resolution: 'REMOVE_STORY' };
}

/** 举报原因与故事审核原因共享固定值；显式映射避免跨模块直接依赖 DTO。 */
export function toStoryReviewReason(reason: ReportReason): ReportReason {
  return reason;
}
