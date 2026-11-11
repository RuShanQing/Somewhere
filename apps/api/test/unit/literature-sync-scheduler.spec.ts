import { describe, expect, it } from 'vitest';
import {
  delayUntilNextHalfHour,
  nextHalfHourScanAt,
} from '../../src/modules/literature/sync/literature-schedule';
import { LiteratureScanScheduler } from '../../src/modules/literature/sync/literature-scan-scheduler';

describe('UTC 半点调度', () => {
  it('严格返回下一个 UTC 00/30 边界', () => {
    expect(nextHalfHourScanAt(new Date('2026-11-11T00:29:00.000Z')).toISOString()).toBe(
      '2026-11-11T00:30:00.000Z',
    );
    expect(nextHalfHourScanAt(new Date('2026-11-11T00:30:00.000Z')).toISOString()).toBe(
      '2026-11-11T01:00:00.000Z',
    );
    expect(nextHalfHourScanAt(new Date('2026-11-11T23:45:00.000Z')).toISOString()).toBe(
      '2026-11-12T00:00:00.000Z',
    );
    expect(delayUntilNextHalfHour(new Date('2026-11-11T00:29:00.000Z'))).toBe(60_000);
  });

  it('启动立即扫描，并在结束后安排下一个边界', async () => {
    let scans = 0;
    let scheduledDelay: number | null = null;
    const scheduler = new LiteratureScanScheduler(
      async () => {
        scans += 1;
      },
      {
        now: () => new Date('2026-11-11T00:10:00.000Z'),
        setTimer: (_callback, delay) => {
          scheduledDelay = delay;
          return 1;
        },
        clearTimer: () => undefined,
      },
    );

    await scheduler.start();
    expect(scans).toBe(1);
    expect(scheduledDelay).toBe(20 * 60 * 1000);
    scheduler.stop();
  });

  it('扫描未结束时不会重叠执行', async () => {
    let scans = 0;
    let release: () => void = () => undefined;
    const scheduler = new LiteratureScanScheduler(
      async () => {
        scans += 1;
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      },
      {
        now: () => new Date('2026-11-11T00:00:00.000Z'),
        setTimer: () => 1,
        clearTimer: () => undefined,
      },
    );

    const first = scheduler.start();
    await Promise.resolve();
    await scheduler.runOnce();
    expect(scans).toBe(1);

    release();
    await first;
    scheduler.stop();
  });

  it('stop 后清理定时器且不再扫描', async () => {
    let cleared = 0;
    let scans = 0;
    const scheduler = new LiteratureScanScheduler(
      async () => {
        scans += 1;
      },
      {
        now: () => new Date('2026-11-11T00:00:00.000Z'),
        setTimer: () => 42,
        clearTimer: () => {
          cleared += 1;
        },
      },
    );

    await scheduler.start();
    scheduler.stop();
    await scheduler.runOnce();

    expect(cleared).toBe(1);
    expect(scans).toBe(1);
  });
});
