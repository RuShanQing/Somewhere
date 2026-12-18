/** 年度书册阶段：领域纯策略，不依赖 NestJS、Prisma 或系统时钟；now 由调用方注入。 */
export const ANNUAL_VOLUME_STAGES = ['OPEN', 'GRACE', 'LOCKED'] as const;
export type AnnualVolumeStage = (typeof ANNUAL_VOLUME_STAGES)[number];

/**
 * U-16 生命周期呈现态：由阶段 + 合册记录 + 书房关闭事实动态推导，不落库。
 * FROZEN_UNSEALED = 整理期届满未双签；CLOSED_UNSEALED = 结束 / 封锁降级归档。
 */
export const ANNUAL_VOLUME_LIFECYCLE_STATES = [
  'OPEN',
  'GRACE',
  'SEALED',
  'FROZEN_UNSEALED',
  'CLOSED_UNSEALED',
] as const;
export type AnnualVolumeLifecycleState = (typeof ANNUAL_VOLUME_LIFECYCLE_STATES)[number];

/** U-18 合法可导出终态：仅已合册封存、期满只读冻结、已终止只读归档（含单向封锁降级）允许导出。 */
export const EXPORTABLE_VOLUME_LIFECYCLE_STATES = [
  'SEALED',
  'FROZEN_UNSEALED',
  'CLOSED_UNSEALED',
] as const;
export type ExportableVolumeLifecycleState = (typeof EXPORTABLE_VOLUME_LIFECYCLE_STATES)[number];

export function canExportAnnualVolume(
  lifecycleState: AnnualVolumeLifecycleState,
): lifecycleState is ExportableVolumeLifecycleState {
  return (
    lifecycleState === 'SEALED' ||
    lifecycleState === 'FROZEN_UNSEALED' ||
    lifecycleState === 'CLOSED_UNSEALED'
  );
}

export const CALENDAR_QUARTERS = [1, 2, 3, 4] as const;
export type CalendarQuarter = (typeof CALENDAR_QUARTERS)[number];

/** O-06：开放期 / 整理期允许的封面纸面预设，与 Web `binding.ts` 保持同一词表。 */
export const ANNUAL_VOLUME_COVER_PRESETS = ['ivory', 'lavender', 'sage', 'parchment'] as const;
export type AnnualVolumeCoverPreset = (typeof ANNUAL_VOLUME_COVER_PRESETS)[number];

export const VOLUME_COVER_TITLE_MAX = 60;
export const VOLUME_COVER_EPIGRAPH_MAX = 160;
export const VOLUME_COVER_EPIGRAPH_MAX_LINES = 3;
export const VOLUME_CHAPTER_TITLE_MAX = 40;

export type BindingTextResult =
  | { ok: true; value: string | null }
  | { ok: false; code: 'blank' | 'tooLong' | 'controlChar' | 'tooManyLines' };

export interface VolumeStageInput {
  year: number;
  now: Date;
  /** 整理期天数来自服务端配置；O-10 精确窗口与 IANA 时区协议仍 OPEN，不在此硬编码。 */
  graceDays: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 书册年份只由服务端时钟决定，客户端不能自报年份。 */
export function volumeYear(now: Date): number {
  return now.getUTCFullYear();
}

/** 整理期截止瞬时（UTC 日历边界 + 可配置天数）；O-10 批准前不引入 IANA 时区协议。 */
export function graceEndAt(year: number, graceDays: number): Date {
  return new Date(Date.UTC(year + 1, 0, 1) + graceDays * DAY_MS);
}

/**
 * 当年为 OPEN；次年起的整理期为 GRACE，之后 LOCKED。
 * 这里暂按 UTC 日历边界 + 可配置天数计算：O-10 批准前不把某个 IANA 时区
 * 或固定截止日写成产品规则，也不落库派生状态（GET 不修改状态）。
 */
export function annualVolumeStage(input: VolumeStageInput): AnnualVolumeStage {
  if (volumeYear(input.now) <= input.year) {
    return 'OPEN';
  }
  return input.now.getTime() < graceEndAt(input.year, input.graceDays).getTime()
    ? 'GRACE'
    : 'LOCKED';
}

/** 生命周期呈现态：SEALED 优先，其次书房关闭（结束 / 封锁降级），再按时间阶段推导。 */
export function annualVolumeLifecycleState(input: {
  stage: AnnualVolumeStage;
  sealedAt: Date | null;
  spaceClosed: boolean;
}): AnnualVolumeLifecycleState {
  if (input.sealedAt !== null) {
    return 'SEALED';
  }
  if (input.spaceClosed) {
    return 'CLOSED_UNSEALED';
  }
  return input.stage === 'LOCKED' ? 'FROZEN_UNSEALED' : input.stage;
}

/**
 * 未合册终态的附页截止点：截止点之后才解锁的隐藏附页随书册一起失效。
 * FROZEN_UNSEALED 以整理期截止为界；CLOSED_UNSEALED 取整理期截止 / 结束 / 封锁中最早者——
 * 期满后再结束或封锁绝不把截止点向后推，已失效的附页不会复活。
 * OPEN / GRACE / SEALED 不额外收窄（返回 null），仍按 unlockAt 动态判定。
 */
export function unsealedSurpriseCutoffAt(input: {
  lifecycleState: AnnualVolumeLifecycleState;
  year: number;
  graceDays: number;
  endedAt: Date | null;
  blockedAt: Date | null;
}): Date | null {
  if (input.lifecycleState === 'FROZEN_UNSEALED') {
    return graceEndAt(input.year, input.graceDays);
  }
  if (input.lifecycleState === 'CLOSED_UNSEALED') {
    const candidates = [graceEndAt(input.year, input.graceDays), input.endedAt, input.blockedAt].filter(
      (value): value is Date => value !== null,
    );
    return new Date(Math.min(...candidates.map((value) => value.getTime())));
  }
  if (input.lifecycleState === 'SEALED') {
    const closedCandidates = [input.endedAt, input.blockedAt].filter(
      (value): value is Date => value !== null,
    );
    if (closedCandidates.length > 0) {
      return new Date(Math.min(...closedCandidates.map((value) => value.getTime())));
    }
  }
  return null;
}

/** 写关闭原因；SEALED 优先于 LOCKED，便于前端显示「已合册」而不是只显示「已冻结」。 */
export type VolumeWriteClosedReason = 'LOCKED' | 'SEALED';

/**
 * MEM2-09：年册级写关闸。LOCKED 是时间派生，SEALED 是独立记录；
 * 两者都必须拒绝普通内容写入，读取不受影响。
 */
export function volumeWriteClosed(input: {
  stage: AnnualVolumeStage;
  sealedAt: Date | null;
}): VolumeWriteClosedReason | null {
  if (input.sealedAt !== null) {
    return 'SEALED';
  }
  return input.stage === 'LOCKED' ? 'LOCKED' : null;
}

/**
 * 合册确认资格：只有 ACTIVE 书房、已有两位成员、未被封锁、阶段为 GRACE
 * 且尚未合册时才可确认。OPEN 不允许提前冻结整年（D2=B）；
 * U-16：LOCKED 未合册即 FROZEN_UNSEALED，期满不再接受任何确认。
 */
export function canConfirmVolumeSeal(input: {
  stage: AnnualVolumeStage;
  sealedAt: Date | null;
  spaceState: 'PENDING_PARTNER' | 'ACTIVE' | 'PAUSED' | 'ENDED';
  hasCounterpart: boolean;
  blocked?: boolean;
}): boolean {
  if (
    input.sealedAt !== null ||
    input.spaceState !== 'ACTIVE' ||
    !input.hasCounterpart ||
    input.blocked === true
  ) {
    return false;
  }
  return input.stage === 'GRACE';
}

/** 四个日历季度章节的固定默认标题，稳定 ID 由落库的 UUID 提供。 */
export function quarterTitle(quarter: number): string {
  switch (quarter) {
    case 1:
      return '一月至三月';
    case 2:
      return '四月至六月';
    case 3:
      return '七月至九月';
    case 4:
      return '十月至十二月';
    default:
      return `第 ${quarter} 季`;
  }
}

export function defaultVolumeTitle(year: number): string {
  return `${year} 年 · 我们的书`;
}

export function resolveVolumeTitle(year: number, customTitle: string | null | undefined): string {
  return customTitle ?? defaultVolumeTitle(year);
}

export function resolveChapterTitle(
  quarter: number,
  customTitle: string | null | undefined,
): string {
  return customTitle ?? quarterTitle(quarter);
}

function hasControlChar(value: string, allowNewline: boolean): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (allowNewline && code === 0x0a) {
      continue;
    }
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/** 单行标题（书名 / 章名）：null 恢复默认；非空字符串去首尾空白，拒绝空白与控制字符。 */
export function normalizeSingleLineTitle(
  raw: string | null,
  maxLength: number,
): BindingTextResult {
  if (raw === null) {
    return { ok: true, value: null };
  }
  if (hasControlChar(raw, false)) {
    return { ok: false, code: 'controlChar' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, code: 'blank' };
  }
  if (Array.from(trimmed).length > maxLength) {
    return { ok: false, code: 'tooLong' };
  }
  return { ok: true, value: trimmed };
}

/** 封面题词 / 扉页献词：null 或纯空白清空；允许最多 3 行、160 字，统一换行为 `\n`。 */
export function normalizeVolumeEpigraph(raw: string | null): BindingTextResult {
  if (raw === null) {
    return { ok: true, value: null };
  }
  const unified = raw.replace(/\r\n?/g, '\n');
  if (hasControlChar(unified, true)) {
    return { ok: false, code: 'controlChar' };
  }
  const trimmed = unified.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  if (trimmed.split('\n').length > VOLUME_COVER_EPIGRAPH_MAX_LINES) {
    return { ok: false, code: 'tooManyLines' };
  }
  if (Array.from(trimmed).length > VOLUME_COVER_EPIGRAPH_MAX) {
    return { ok: false, code: 'tooLong' };
  }
  return { ok: true, value: trimmed };
}
