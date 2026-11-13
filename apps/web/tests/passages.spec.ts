import { describe, expect, it } from 'vitest';
import type { PassageList, PassageSummary } from '../src/shared/api/client';
import {
  canExpandActive,
  cardStatusHint,
  cityLabels,
  consentLabel,
  groupPassages,
  kindLabel,
  needsStatusFilter,
  progressLabel,
  visibleActive,
} from '../src/features/passages/passage-groups';
import { usePassages } from '../src/features/passages/composables/usePassages';

function passage(overrides: Partial<PassageSummary> = {}): PassageSummary {
  return {
    id: 'passage-1',
    topic: '海边的冬天',
    kind: 'ONE_OFF',
    progressStatus: 'ACTIVE',
    createdAt: '2026-10-29T00:00:00.000Z',
    updatedAt: '2026-10-29T00:00:00.000Z',
    completedAt: null,
    archivedAt: null,
    me: { consentState: 'ALLOW', pausedAt: null },
    counterpart: {
      id: 'user-2',
      nickname: '虚构旅人',
      city: { id: 'city-1', name: '虚构城市', countryCode: 'CN' },
      consentState: 'ALLOW',
      avatar: null,
    },
    permissions: { canSend: true },
    ...overrides,
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((innerResolve) => {
    resolve = innerResolve;
  });
  return { promise, resolve };
}

describe('共途首页分组与排序', () => {
  it('正在进行只含 ACTIVE；已完成与已归档进入走过的路，且已完成在前', () => {
    const groups = groupPassages([
      passage({ id: 'archived', progressStatus: 'ARCHIVED' }),
      passage({ id: 'completed', progressStatus: 'COMPLETED' }),
      passage({ id: 'active', progressStatus: 'ACTIVE' }),
    ]);

    expect(groups.active.map((item: PassageSummary) => item.id)).toEqual(['active']);
    expect(groups.history.map((item: PassageSummary) => item.id)).toEqual(['completed', 'archived']);
  });

  it('可执行的进行中共途排在前面，组内按更新时间倒序', () => {
    const groups = groupPassages([
      passage({ id: 'older-actionable', updatedAt: '2026-10-01T00:00:00.000Z' }),
      passage({
        id: 'newer-but-waiting',
        updatedAt: '2026-10-20T00:00:00.000Z',
        permissions: { canSend: false },
      }),
      passage({
        id: 'paused-by-me',
        updatedAt: '2026-10-05T00:00:00.000Z',
        me: { consentState: 'PAUSED', pausedAt: '2026-10-05T00:00:00.000Z' },
        permissions: { canSend: false },
      }),
    ]);

    expect(groups.active.map((item: PassageSummary) => item.id)).toEqual([
      'paused-by-me',
      'older-actionable',
      'newer-but-waiting',
    ]);
  });

  it('4–9 段折叠为三张，10 段起完整展示并出现筛选', () => {
    const three = [1, 2, 3].map((n) => passage({ id: `p${n}` }));
    expect(canExpandActive(three, false)).toBe(false);
    expect(visibleActive(three, false)).toHaveLength(3);

    const five = [1, 2, 3, 4, 5].map((n) => passage({ id: `p${n}` }));
    expect(canExpandActive(five, false)).toBe(true);
    expect(visibleActive(five, false)).toHaveLength(3);
    expect(visibleActive(five, true)).toHaveLength(5);
    expect(canExpandActive(five, true)).toBe(false);

    const ten = Array.from({ length: 10 }, (_, index) => passage({ id: `p${index}` }));
    expect(needsStatusFilter(9)).toBe(false);
    expect(needsStatusFilter(10)).toBe(true);
    expect(visibleActive(ten, false)).toHaveLength(10);
    expect(canExpandActive(ten, false)).toBe(false);
  });

  it('双方城市最多两项，缺失不补占位，同城不重复', () => {
    expect(cityLabels(passage(), '另一座城')).toEqual(['另一座城', '虚构城市']);
    expect(cityLabels(passage(), '虚构城市')).toEqual(['虚构城市']);
    expect(cityLabels(passage({ counterpart: { ...passage().counterpart, city: null } }), null)).toEqual(
      [],
    );
  });

  it('卡片状态与类型文案只陈述事实，不催促也不替对方表态', () => {
    expect(kindLabel('ONE_OFF')).toBe('一次交换');
    expect(kindLabel('ONGOING')).toBe('继续交换');
    expect(kindLabel('SEASONAL')).toBe('季节性分享');

    expect(cardStatusHint(passage())).toBe('可以继续写信');
    // 本人停泊时服务端一定给出 canSend=false；夹具保持同一事实，不制造互相矛盾的状态。
    expect(
      cardStatusHint(
        passage({ me: { consentState: 'PAUSED', pausedAt: null }, permissions: { canSend: false } }),
      ),
    ).toBe('你已暂时停泊');
    expect(
      cardStatusHint(
        passage({
          permissions: { canSend: false },
          counterpart: { ...passage().counterpart, consentState: 'PAUSED' },
        }),
      ),
    ).toBe('对方暂时停泊');
    expect(cardStatusHint(passage({ permissions: { canSend: false } }))).toBe(
      '这段共途的通信已停止',
    );
  });

  it('进度与意愿标签不合并成布尔值', () => {
    expect(progressLabel('ACTIVE')).toBe('进行中');
    expect(progressLabel('COMPLETED')).toBe('已完成');
    expect(progressLabel('ARCHIVED')).toBe('已归档');
    expect(consentLabel('ALLOW')).toBe('可以继续');
    expect(consentLabel('PAUSED')).toBe('已停泊');
    expect(consentLabel('CLOSED')).toBe('已关闭');
  });


});

describe('usePassages', () => {
  it('读取本人共途并保留服务端顺序', async () => {
    const feed = usePassages({
      fetchPassages: async () => ({
        items: [passage({ id: 'a' }), passage({ id: 'b', progressStatus: 'ARCHIVED' })],
      }),
    });

    await feed.load();

    expect(feed.items.value.map((item: PassageSummary) => item.id)).toEqual(['a', 'b']);
    expect(feed.isLoading.value).toBe(false);
    expect(feed.loadError.value).toBeNull();
  });

  it('失败时清空列表并给出友好提示', async () => {
    const feed = usePassages({
      fetchPassages: async () => {
        throw new Error('boom');
      },
    });

    await feed.load();

    expect(feed.items.value).toEqual([]);
    expect(feed.isLoading.value).toBe(false);
    expect(feed.loadError.value).toBe('网络暂时不可用，请稍后再试。');
  });

  it('丢弃过期响应，避免旧列表覆盖新列表', async () => {
    const first = deferred<PassageList>();
    const second = deferred<PassageList>();
    let call = 0;

    const feed = usePassages({
      fetchPassages: () => {
        call += 1;
        return call === 1 ? first.promise : second.promise;
      },
    });

    const firstLoad = feed.load();
    const secondLoad = feed.load();

    second.resolve({ items: [passage({ id: 'new' })] });
    await secondLoad;
    first.resolve({ items: [passage({ id: 'old' })] });
    await firstLoad;

    expect(feed.items.value.map((item: PassageSummary) => item.id)).toEqual(['new']);
    expect(feed.isLoading.value).toBe(false);
  });
});
