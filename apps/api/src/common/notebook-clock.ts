/**
 * 服务端注入时钟 seam（跨模块共享，不依赖 NestJS / Prisma）。
 *
 * 年册阶段、隐藏附页到期与媒体票据都按同一个 now 判定；
 * 生产注入系统时钟，集成 / E2E 测试可替换 now()。测试专用时间推进只作用于隔离测试库，
 * 生产没有时间篡改入口。O-10 的年度阶段时区协议仍 OPEN，本文件不参与其规则。
 */
export interface NotebookClock {
  now(): Date;
}

export const NOTEBOOK_CLOCK = Symbol.for('NOTEBOOK_CLOCK');

export function systemClock(): NotebookClock {
  return { now: () => new Date() };
}
