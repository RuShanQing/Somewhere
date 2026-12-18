/**
 * 举报的纯领域规则。
 *
 * 公开故事举报只读取已审核公开的内容；
 * 私人明信片举报只允许收件人对已送达的信件发起，并把证据冻结成最小快照。
 * 本文件不依赖 NestJS / Prisma / 数据库。
 */

export const MAX_REPORT_DETAILS_LENGTH = 500;
/** 证据只保留正文前 300 个 Unicode 字符。 */
export const EVIDENCE_EXCERPT_MAX_LENGTH = 300;
/** 证据 30 天后自动不可读，元数据保留。 */
export const EVIDENCE_TTL_DAYS = 30;
/** 聚合分诊视图单目标默认最多展开的举报成员条数。 */
export const MAX_GROUP_MEMBER_REPORTS = 50;

export const REPORT_TARGET_TYPES = ['STORY', 'POSTCARD'] as const;
export const REPORT_REASONS = [
  'PRIVACY',
  'CONTACT_INFO',
  'HARASSMENT',
  'ILLEGAL',
  'OTHER',
] as const;
export const REPORT_STATUSES = ['OPEN', 'DISMISSED', 'ACTIONED'] as const;
export const REPORT_RESOLUTIONS = ['DISMISS', 'REMOVE_STORY', 'RESTRICT_POSTCARD'] as const;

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
  | 'TARGET_NOT_VISIBLE'
  | 'SELF'
  | 'ALREADY_OPEN'
  | 'LIMIT_REACHED';

export interface ReportCreateContext {
  targetVisible: boolean;
  isSelf: boolean;
  hasOpen: boolean;
  overLimit: boolean;
}

/** 顺序即优先级：目标可见性 → 自举报 → 重复 → 限额。 */
export function reportCreateBlockReason(
  context: ReportCreateContext,
): ReportCreateBlockReason | null {
  if (!context.targetVisible) {
    return 'TARGET_NOT_VISIBLE';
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

/** 每种目标只接受自己的裁决动作，避免把故事动作用到明信片上。 */
export function reportActionAllowed(
  targetType: ReportTargetType,
  action: ReportResolution,
): boolean {
  if (targetType === 'STORY') {
    return action === 'DISMISS' || action === 'REMOVE_STORY';
  }
  return action === 'DISMISS' || action === 'RESTRICT_POSTCARD';
}

export interface ReportResolutionDecision {
  status: Extract<ReportStatus, 'DISMISSED' | 'ACTIONED'>;
  resolution: ReportResolution;
}

/** 举报裁决的动作与最终状态必须成对。 */
export function reportResolutionFor(action: ReportResolution): ReportResolutionDecision {
  if (action === 'DISMISS') {
    return { status: 'DISMISSED', resolution: 'DISMISS' };
  }
  if (action === 'REMOVE_STORY') {
    return { status: 'ACTIONED', resolution: 'REMOVE_STORY' };
  }
  return { status: 'ACTIONED', resolution: 'RESTRICT_POSTCARD' };
}

/** 举报原因与故事审核原因共享固定值；显式映射避免跨模块直接依赖 DTO。 */
export function toStoryReviewReason(reason: ReportReason): ReportReason {
  return reason;
}

/** 证据只保留前 300 个 Unicode 字符，避免把整封信复制进审核库。 */
export function evidenceExcerpt(body: string): string {
  return Array.from(body).slice(0, EVIDENCE_EXCERPT_MAX_LENGTH).join('');
}

export function evidenceExpiresAt(
  createdAt: Date,
  days = EVIDENCE_TTL_DAYS,
): Date {
  return new Date(createdAt.getTime() + days * 24 * 60 * 60 * 1000);
}

export function isEvidenceExpired(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() <= now.getTime();
}

export interface PostcardEvidenceSource {
  sentAt: Date;
  deliveredAt: Date | null;
  passageId: string | null;
  reporterBlockedSender: boolean;
}

/** 白名单元数据：只有判定所需的时间与关系标记，不含身份、邮箱或城市。 */
export interface PostcardEvidenceMetadata {
  readonly [key: string]: string | boolean | null;
  sentAt: string;
  deliveredAt: string | null;
  fromPassage: boolean;
  reporterBlockedSender: boolean;
}

export function postcardEvidenceMetadata(
  source: PostcardEvidenceSource,
): PostcardEvidenceMetadata {
  return {
    sentAt: source.sentAt.toISOString(),
    deliveredAt: source.deliveredAt?.toISOString() ?? null,
    fromPassage: source.passageId !== null,
    reporterBlockedSender: source.reporterBlockedSender,
  };
}

/** 读出时再次白名单化，避免未来写入多余字段时被原样透出。 */
export function parsePostcardEvidenceMetadata(raw: unknown): PostcardEvidenceMetadata {
  const value = (raw ?? {}) as Record<string, unknown>;
  return {
    sentAt: typeof value.sentAt === 'string' ? value.sentAt : '',
    deliveredAt: typeof value.deliveredAt === 'string' ? value.deliveredAt : null,
    fromPassage: value.fromPassage === true,
    reporterBlockedSender: value.reporterBlockedSender === true,
  };
}

/** 证据只有在未过期时才可读；过期后保留行与审计，但不再返回正文片段。 */
export function evidenceReadable(
  evidence: { expiresAt: Date } | null,
  now: Date,
): evidence is { expiresAt: Date } {
  return evidence !== null && !isEvidenceExpired(evidence.expiresAt, now);
}

/** 聚合分诊按目标分组键。 */
export function reportGroupKey(targetType: ReportTargetType, targetId: string): string {
  return `${targetType}:${targetId}`;
}

/**
 * 批量下架故事写入 StoryReviewAction 时选择主原因码：
 * 优先取未决举报中出现次数最多的 reason；票数相同时取最早举报时间，再按 id 字典序稳定破平。
 */
export function selectBatchStoryReviewReason(
  reports: ReadonlyArray<{ id: string; reason: ReportReason; createdAt: Date }>,
): ReportReason {
  if (reports.length === 0) {
    return 'OTHER';
  }
  const stats = new Map<
    ReportReason,
    { count: number; earliestAt: number; earliestId: string }
  >();
  for (const report of reports) {
    const at = report.createdAt.getTime();
    const existing = stats.get(report.reason);
    if (!existing) {
      stats.set(report.reason, { count: 1, earliestAt: at, earliestId: report.id });
    } else {
      existing.count += 1;
      if (
        at < existing.earliestAt ||
        (at === existing.earliestAt && report.id < existing.earliestId)
      ) {
        existing.earliestAt = at;
        existing.earliestId = report.id;
      }
    }
  }

  let bestReason: ReportReason = 'OTHER';
  let best: { count: number; earliestAt: number; earliestId: string } | null = null;
  for (const [reason, stat] of stats.entries()) {
    if (
      !best ||
      stat.count > best.count ||
      (stat.count === best.count &&
        (stat.earliestAt < best.earliestAt ||
          (stat.earliestAt === best.earliestAt && stat.earliestId < best.earliestId)))
    ) {
      bestReason = reason;
      best = stat;
    }
  }
  return bestReason;
}

/** 原因分布按数量降序排列，相同时按固定原因枚举顺序稳定排序。 */
export function sortReportReasonCounts(
  rows: ReadonlyArray<{ reason: ReportReason; count: number }>,
): Array<{ reason: ReportReason; count: number }> {
  return [...rows].sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return REPORT_REASONS.indexOf(a.reason) - REPORT_REASONS.indexOf(b.reason);
  });
}
