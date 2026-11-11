import { delayUntilNextHalfHour } from './literature-schedule';

export interface SchedulerTimers {
  now(): Date;
  setTimer(callback: () => void, delayMs: number): unknown;
  clearTimer(handle: unknown): void;
}

const REAL_TIMERS: SchedulerTimers = {
  now: () => new Date(),
  setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimer: (handle) => {
    if (typeof handle === 'object' && handle !== null) {
      clearTimeout(handle as NodeJS.Timeout);
    }
  },
};

/**
 * 单实例半点半调度器：
 * - start() 立即补扫一次；
 * - 扫描结束后安排下一个 UTC 00/30 边界；
 * - `running` 保证同一进程不会重叠执行；
 * - stop() 清理定时器，休眠/退出期间不会虚报成功。
 */
export class LiteratureScanScheduler {
  private running = false;
  private stopped = false;
  private started = false;
  private handle: unknown = null;

  constructor(
    private readonly scan: () => Promise<void>,
    private readonly timers: SchedulerTimers = REAL_TIMERS,
  ) {}

  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;
    this.stopped = false;
    await this.tick();
  }

  /** 测试与一次性运行入口：不重新安排定时器；已有扫描时直接跳过。 */
  async runOnce(): Promise<void> {
    if (this.running || this.stopped) {
      return;
    }
    this.running = true;
    try {
      await this.scan();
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
    await this.runOnce();
    this.scheduleNext();
  }

  private scheduleNext(): void {
    if (this.stopped) {
      return;
    }
    const now = this.timers.now();
    this.handle = this.timers.setTimer(() => {
      void this.tick();
    }, delayUntilNextHalfHour(now));
  }
}
