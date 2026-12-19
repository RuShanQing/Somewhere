import { delayUntilNextUtcHour } from '../domain/operational-metrics';

export interface MetricsSchedulerTimers {
  now(): Date;
  setTimer(callback: () => void, delayMs: number): unknown;
  clearTimer(handle: unknown): void;
}

const REAL_TIMERS: MetricsSchedulerTimers = {
  now: () => new Date(),
  setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimer: (handle) => {
    if (typeof handle === 'object' && handle !== null) {
      clearTimeout(handle as NodeJS.Timeout);
    }
  },
};

/**
 * 单实例 UTC 整点聚合调度器（对齐 LiteratureScanScheduler 契约）：
 * - start() 立即补跑一次，结束后排程下一个 UTC 整点；
 * - running 锁保证同一进程内不会重叠聚合；
 * - stop() 清理定时器。
 */
export class AdminMetricsScheduler {
  private running = false;
  private stopped = false;
  private started = false;
  private handle: unknown = null;

  constructor(
    private readonly run: () => Promise<void>,
    private readonly timers: MetricsSchedulerTimers = REAL_TIMERS,
    private readonly onError?: (error: unknown) => void,
  ) {}

  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;
    this.stopped = false;
    await this.tick();
  }

  async runOnce(): Promise<void> {
    if (this.running || this.stopped) {
      return;
    }
    this.running = true;
    try {
      await this.run();
    } finally {
      this.running = false;
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.handle !== null) {
      this.timers.clearTimer(this.handle);
      this.handle = null;
    }
  }

  private async tick(): Promise<void> {
    try {
      await this.runOnce();
    } finally {
      this.scheduleNext();
    }
  }

  private scheduleNext(): void {
    if (this.stopped) {
      return;
    }
    this.handle = this.timers.setTimer(() => {
      void this.tick().catch((error: unknown) => {
        // 调度器兜底：调用方未传 onError 时保留未抛出契约（避免 timer 触发未捕获异常）。
        this.onError?.(error);
      });
    }, delayUntilNextUtcHour(this.timers.now()));
  }
}
