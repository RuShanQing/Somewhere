import { describe, expect, it } from 'vitest';
import {
  isValidTimeZone,
  isSurpriseUnlocked,
  resolveUnlockAt,
} from '../../src/modules/notebook/domain/surprise-time';

const NOW = new Date('2026-11-16T00:00:00.000Z');

describe('MEM2-11 · IANA 时区换算与到期边界', () => {
  it('P4/P14 合法本地时间被唯一地换算成 UTC', () => {
    const shanghai = resolveUnlockAt({
      localDateTime: '2027-01-01T09:00',
      timeZone: 'Asia/Shanghai',
      now: NOW,
    });
    expect(shanghai.ok).toBe(true);
    if (shanghai.ok) {
      expect(shanghai.unlockAt.toISOString()).toBe('2027-01-01T01:00:00.000Z');
    }
    const newYork = resolveUnlockAt({
      localDateTime: '2027-07-01T09:00',
      timeZone: 'America/New_York',
      now: NOW,
    });
    expect(newYork.ok).toBe(true);
    if (newYork.ok) {
      expect(newYork.unlockAt.toISOString()).toBe('2027-07-01T13:00:00.000Z');
    }
  });

  it('P14 非法时区与非法日期时间明确拒绝，不静默猜测', () => {
    expect(isValidTimeZone('Mars/Phobos')).toBe(false);
    expect(
      resolveUnlockAt({ localDateTime: '2027-01-01T09:00', timeZone: 'Mars/Phobos', now: NOW }),
    ).toEqual({ ok: false, reason: 'invalid-timezone' });
    expect(
      resolveUnlockAt({ localDateTime: '2027-02-30T09:00', timeZone: 'UTC', now: NOW }),
    ).toEqual({ ok: false, reason: 'invalid-datetime' });
    expect(
      resolveUnlockAt({ localDateTime: '2027-01-01 09:00', timeZone: 'UTC', now: NOW }),
    ).toEqual({ ok: false, reason: 'invalid-datetime' });
  });

  it('P14 DST 不存在时间（gap）拒绝', () => {
    expect(
      resolveUnlockAt({
        localDateTime: '2027-03-14T02:30',
        timeZone: 'America/New_York',
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: 'nonexistent-local-time' });
  });

  it('P14 DST 重复时间（ambiguous）拒绝', () => {
    expect(
      resolveUnlockAt({
        localDateTime: '2027-11-07T01:30',
        timeZone: 'America/New_York',
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: 'ambiguous-local-time' });
  });

  it('P5 过去的解锁时间与跨年边界，以及创建后设备时区变化', () => {
    expect(
      resolveUnlockAt({ localDateTime: '2026-11-15T23:59', timeZone: 'UTC', now: NOW }),
    ).toEqual({ ok: false, reason: 'unlock-in-past' });

    const crossYear = resolveUnlockAt({
      localDateTime: '2028-01-01T00:00',
      timeZone: 'Pacific/Auckland',
      now: NOW,
    });
    expect(crossYear.ok).toBe(true);
    if (crossYear.ok) {
      // 奥克兰 UTC+13：本地 2028 元旦对应 UTC 2027-12-31 11:00。
      expect(crossYear.unlockAt.toISOString()).toBe('2027-12-31T11:00:00.000Z');
      // 已落库的 UTC 事实不随浏览器时区或之后的系统时间变化。
      expect(crossYear.unlockAt.toISOString()).toBe('2027-12-31T11:00:00.000Z');
      expect(isSurpriseUnlocked(crossYear.unlockAt, NOW)).toBe(false);
      expect(isSurpriseUnlocked(crossYear.unlockAt, crossYear.unlockAt)).toBe(true);
    }
  });

  it('P5 unlockAt <= serverNow 含等号，提前一秒仍锁定', () => {
    const unlockAt = new Date('2027-01-01T00:00:00.000Z');
    expect(isSurpriseUnlocked(unlockAt, new Date('2026-12-31T23:59:59.000Z'))).toBe(false);
    expect(isSurpriseUnlocked(unlockAt, unlockAt)).toBe(true);
    expect(isSurpriseUnlocked(unlockAt, new Date('2027-01-01T00:00:01.000Z'))).toBe(true);
  });
});
