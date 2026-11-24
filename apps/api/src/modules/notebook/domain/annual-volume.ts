/** 年度书册阶段：领域纯策略，不依赖 NestJS、Prisma 或系统时钟；now 由调用方注入。 */
export const ANNUAL_VOLUME_STAGES = ['OPEN', 'GRACE', 'LOCKED'] as const;
export type AnnualVolumeStage = (typeof ANNUAL_VOLUME_STAGES)[number];

export const CALENDAR_QUARTERS = [1, 2, 3, 4] as const;
export type CalendarQuarter = (typeof CALENDAR_QUARTERS)[number];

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

/**
 * 当年为 OPEN；次年起的整理期为 GRACE，之后 LOCKED。
 * 这里暂按 UTC 日历边界 + 可配置天数计算：O-10 批准前不把某个 IANA 时区
 * 或固定截止日写成产品规则，也不落库派生状态（GET 不修改状态）。
 */
export function annualVolumeStage(input: VolumeStageInput): AnnualVolumeStage {
  if (volumeYear(input.now) <= input.year) {
    return 'OPEN';
  }
  const graceEndMs = Date.UTC(input.year + 1, 0, 1) + input.graceDays * DAY_MS;
  return input.now.getTime() < graceEndMs ? 'GRACE' : 'LOCKED';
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
 * 合册确认资格：只有 ACTIVE 书房、已有两位成员、阶段为 GRACE 或 LOCKED、
 * 且尚未合册时才可确认。OPEN 不允许提前冻结整年（D2=B）。
 */
export function canConfirmVolumeSeal(input: {
  stage: AnnualVolumeStage;
  sealedAt: Date | null;
  spaceState: 'PENDING_PARTNER' | 'ACTIVE' | 'PAUSED' | 'ENDED';
  hasCounterpart: boolean;
}): boolean {
  if (input.sealedAt !== null || input.spaceState !== 'ACTIVE' || !input.hasCounterpart) {
    return false;
  }
  return input.stage === 'GRACE' || input.stage === 'LOCKED';
}

/** 四个日历季度章节的固定标题，稳定 ID 由落库的 UUID 提供。 */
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
