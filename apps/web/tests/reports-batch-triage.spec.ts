import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type ReportGroup, type ReportList } from '@somewhere/api-client';

const apiMocks = vi.hoisted(() => ({
  moderationReports: vi.fn(),
  decideReport: vi.fn(),
  batchDecideReports: vi.fn(),
  reportEvidence: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import ReportsView from '../src/features/moderation/views/ReportsView.vue';

function storyGroup(overrides: Partial<ReportGroup> = {}): ReportGroup {
  return {
    targetType: 'STORY',
    targetId: 'story-1',
    openCount: 3,
    totalCount: 3,
    reasonCounts: [
      { reason: 'HARASSMENT', count: 2 },
      { reason: 'PRIVACY', count: 1 },
    ],
    earliestCreatedAt: '2026-12-01T08:00:00.000Z',
    latestCreatedAt: '2026-12-01T10:00:00.000Z',
    target: {
      type: 'STORY',
      story: {
        id: 'story-1',
        title: '雾里的车站',
        body: '这是一段需要复核的故事正文。',
        topicTags: ['夜色'],
      },
      postcard: null,
    },
    reports: [
      {
        id: 'rep-1',
        status: 'OPEN',
        reason: 'HARASSMENT',
        details: '第一条说明',
        createdAt: '2026-12-01T08:00:00.000Z',
        reporter: { id: 'u1', nickname: '旅人一' },
        postcard: null,
      },
      {
        id: 'rep-2',
        status: 'OPEN',
        reason: 'PRIVACY',
        details: '第二条说明',
        createdAt: '2026-12-01T09:00:00.000Z',
        reporter: { id: 'u2', nickname: '旅人二' },
        postcard: null,
      },
      {
        id: 'rep-3',
        status: 'OPEN',
        reason: 'HARASSMENT',
        details: null,
        createdAt: '2026-12-01T10:00:00.000Z',
        reporter: { id: 'u3', nickname: '旅人三' },
        postcard: null,
      },
    ],
    ...overrides,
  };
}

function postcardGroup(): ReportGroup {
  return {
    targetType: 'POSTCARD',
    targetId: 'pc-1',
    openCount: 2,
    totalCount: 2,
    reasonCounts: [{ reason: 'HARASSMENT', count: 2 }],
    earliestCreatedAt: '2026-12-02T08:00:00.000Z',
    latestCreatedAt: '2026-12-02T09:00:00.000Z',
    target: {
      type: 'POSTCARD',
      story: null,
      postcard: {
        id: 'pc-1',
        status: 'DELIVERED',
        evidenceAvailable: true,
        evidenceExpiresAt: '2027-01-01T00:00:00.000Z',
        evidenceViewed: false,
      },
    },
    reports: [
      {
        id: 'rep-pc-1',
        status: 'OPEN',
        reason: 'HARASSMENT',
        details: null,
        createdAt: '2026-12-02T08:00:00.000Z',
        reporter: { id: 'u4', nickname: '收件人' },
        postcard: {
          id: 'pc-1',
          status: 'DELIVERED',
          evidenceAvailable: true,
          evidenceExpiresAt: '2027-01-01T00:00:00.000Z',
          evidenceViewed: false,
        },
      },
      {
        id: 'rep-pc-2',
        status: 'OPEN',
        reason: 'HARASSMENT',
        details: '证据已过期示例',
        createdAt: '2026-12-02T09:00:00.000Z',
        reporter: { id: 'u5', nickname: '历史举报人' },
        postcard: {
          id: 'pc-1',
          status: 'DELIVERED',
          evidenceAvailable: false,
          evidenceExpiresAt: '2026-12-01T00:00:00.000Z',
          evidenceViewed: false,
        },
      },
    ],
  };
}

const mountedWrappers: VueWrapper[] = [];

function mountReportsView() {
  const wrapper = mount(ReportsView, {
    attachTo: document.body,
    global: {
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
      },
    },
  });
  mountedWrappers.push(wrapper);
  return wrapper;
}

afterEach(() => {
  while (mountedWrappers.length > 0) {
    mountedWrappers.pop()?.unmount();
  }
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const flatResult: ReportList = {
    items: [],
    grouped: false,
    limit: 20,
    offset: 0,
  };
  apiMocks.moderationReports.mockResolvedValue(flatResult);
});

describe('ReportsView 同目标聚合分诊与批量裁决', () => {
  it('切换按目标聚合视图时携带 grouped=true 并渲染折叠徽章与关联明细', async () => {
    const groupedResult: ReportList = {
      items: [],
      grouped: true,
      groups: [storyGroup()],
      limit: 20,
      offset: 0,
    };
    apiMocks.moderationReports
      .mockResolvedValueOnce({ items: [], grouped: false, limit: 20, offset: 0 })
      .mockResolvedValueOnce(groupedResult);

    const wrapper = mountReportsView();
    await flushPromises();

    await wrapper.get('[data-testid="reports-mode-grouped"]').trigger('click');
    await flushPromises();

    expect(apiMocks.moderationReports).toHaveBeenLastCalledWith({
      status: 'OPEN',
      limit: 20,
      offset: 0,
      grouped: true,
    });
    expect(wrapper.get('[data-testid="report-group-badge"]').text()).toContain('3 条待处理');
    expect(wrapper.findAll('[data-testid="report-group-member"]')).toHaveLength(3);
    expect(wrapper.text()).toContain('骚扰或攻击 × 2');
    expect(wrapper.text()).toContain('第一条说明');
  });

  it('批量下架与批量驳回调用 batchDecideReports 并携带真实 resolvedCount 提示', async () => {
    const groupedResult: ReportList = {
      items: [],
      grouped: true,
      groups: [storyGroup()],
      limit: 20,
      offset: 0,
    };
    apiMocks.moderationReports
      .mockResolvedValueOnce({ items: [], grouped: false, limit: 20, offset: 0 })
      .mockResolvedValue(groupedResult);
    apiMocks.batchDecideReports.mockResolvedValue({
      targetType: 'STORY',
      targetId: 'story-1',
      status: 'ACTIONED',
      resolution: 'REMOVE_STORY',
      resolvedCount: 3,
      resolvedReportIds: ['rep-1', 'rep-2', 'rep-3'],
      resolvedAt: '2026-12-01T11:00:00.000Z',
    });

    const wrapper = mountReportsView();
    await flushPromises();
    await wrapper.get('[data-testid="reports-mode-grouped"]').trigger('click');
    await flushPromises();

    await wrapper.get('[data-testid="batch-remove-btn"]').trigger('click');
    await flushPromises();
    expect(apiMocks.batchDecideReports).toHaveBeenCalledWith({
      targetType: 'STORY',
      targetId: 'story-1',
      action: 'REMOVE_STORY',
    });
    expect(wrapper.text()).toContain('已下架故事并同步完结 3 条举报。');

    apiMocks.batchDecideReports.mockResolvedValueOnce({
      targetType: 'STORY',
      targetId: 'story-1',
      status: 'DISMISSED',
      resolution: 'DISMISS',
      resolvedCount: 3,
      resolvedReportIds: ['rep-1', 'rep-2', 'rep-3'],
      resolvedAt: '2026-12-01T11:05:00.000Z',
    });
    await wrapper.get('[data-testid="batch-dismiss-btn"]').trigger('click');
    await flushPromises();
    expect(apiMocks.batchDecideReports).toHaveBeenLastCalledWith({
      targetType: 'STORY',
      targetId: 'story-1',
      action: 'DISMISS',
    });
    expect(wrapper.text()).toContain('已批量驳回 3 条举报。');
  });

  it('私人明信片聚合组内仍强制按单条举报 ID 查阅证据并区分 30 天过期状态', async () => {
    const groupedResult: ReportList = {
      items: [],
      grouped: true,
      groups: [postcardGroup()],
      limit: 20,
      offset: 0,
    };
    apiMocks.moderationReports
      .mockResolvedValueOnce({ items: [], grouped: false, limit: 20, offset: 0 })
      .mockResolvedValueOnce(groupedResult);
    apiMocks.reportEvidence.mockResolvedValue({
      reportId: 'rep-pc-1',
      targetId: 'pc-1',
      targetStatus: 'DELIVERED',
      excerpt: '这是一段冻结前 300 字证据。',
      metadata: {
        sentAt: '2026-12-01T00:00:00.000Z',
        deliveredAt: '2026-12-01T12:00:00.000Z',
        fromPassage: false,
        reporterBlockedSender: false,
      },
      createdAt: '2026-12-02T08:00:00.000Z',
      expiresAt: '2027-01-01T00:00:00.000Z',
      firstViewedAt: '2026-12-02T10:00:00.000Z',
      viewCount: 1,
    });

    const wrapper = mountReportsView();
    await flushPromises();
    await wrapper.get('[data-testid="reports-mode-grouped"]').trigger('click');
    await flushPromises();

    const members = wrapper.findAll('[data-testid="report-group-member"]');
    expect(members).toHaveLength(2);
    const activeBtn = members[0]!.get('button');
    const expiredBtn = members[1]!.get('button');
    expect(expiredBtn.attributes('disabled')).toBeDefined();
    expect(expiredBtn.text()).toContain('证据已超过保留期限');

    await activeBtn.trigger('click');
    await flushPromises();
    expect(apiMocks.reportEvidence).toHaveBeenCalledWith('rep-pc-1');
    expect(wrapper.text()).toContain('这是一段冻结前 300 字证据。');
  });

  it('取消确认不发请求、支持切回逐条模式、批量受限与错误提示隔离', async () => {
    const groupedResult: ReportList = {
      items: [],
      grouped: true,
      groups: [postcardGroup()],
      limit: 20,
      offset: 0,
    };
    apiMocks.moderationReports
      .mockResolvedValueOnce({ items: [], grouped: false, limit: 20, offset: 0 })
      .mockResolvedValueOnce(groupedResult)
      .mockResolvedValueOnce({ items: [], grouped: false, limit: 20, offset: 0 })
      .mockResolvedValueOnce(groupedResult);

    const wrapper = mountReportsView();
    await flushPromises();

    // 切换聚合再切回逐条
    await wrapper.get('[data-testid="reports-mode-grouped"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="reports-mode-grouped"]').attributes('aria-pressed')).toBe('true');

    vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    await wrapper.get('[data-testid="batch-restrict-btn"]').trigger('click');
    await flushPromises();
    expect(apiMocks.batchDecideReports).not.toHaveBeenCalled();

    // 批量受限失败时展示提示且保留列表
    apiMocks.batchDecideReports.mockRejectedValueOnce(
      new ApiError('POSTCARD_STATE_CONFLICT', 409, '状态冲突'),
    );
    await wrapper.get('[data-testid="batch-restrict-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('这封信已不在可处置状态');
    expect(wrapper.findAll('[data-testid="report-group-member"]')).toHaveLength(2);

    // 切回逐条模式
    await wrapper.get('[data-testid="reports-mode-flat"]').trigger('click');
    await flushPromises();
    expect(apiMocks.moderationReports).toHaveBeenCalledWith({
      status: 'OPEN',
      limit: 20,
      offset: 0,
    });

    // 再切回聚合执行批量受限成功
    apiMocks.batchDecideReports.mockResolvedValueOnce({
      targetType: 'POSTCARD',
      targetId: 'pc-1',
      status: 'ACTIONED',
      resolution: 'RESTRICT_POSTCARD',
      resolvedCount: 2,
      resolvedReportIds: ['rep-pc-1', 'rep-pc-2'],
      resolvedAt: '2026-12-02T11:00:00.000Z',
    });
    apiMocks.moderationReports.mockResolvedValueOnce({
      items: [],
      grouped: true,
      groups: [],
      limit: 20,
      offset: 0,
    });
    await wrapper.get('[data-testid="reports-mode-grouped"]').trigger('click');
    await flushPromises();
    await wrapper.get('[data-testid="batch-restrict-btn"]').trigger('click');
    await flushPromises();
    expect(apiMocks.batchDecideReports).toHaveBeenLastCalledWith({
      targetType: 'POSTCARD',
      targetId: 'pc-1',
      action: 'RESTRICT_POSTCARD',
    });
    expect(wrapper.text()).toContain('已把这封信置为受限并同步完结 2 条举报');
  });

  it('加载更多失败保留已读列表；刷新后过期证据不再展示缓存摘录；410 错误正常提示', async () => {
    const twentyGroups = Array.from({ length: 20 }, (_, i) =>
      storyGroup({ targetId: `story-${i}` }),
    );
    const expiredPcGroup = postcardGroup();
    expiredPcGroup.reports[0] = {
      ...expiredPcGroup.reports[0]!,
      postcard: {
        ...expiredPcGroup.reports[0]!.postcard!,
        evidenceAvailable: false,
      },
    };
    apiMocks.moderationReports
      .mockResolvedValueOnce({ items: [], grouped: false, limit: 20, offset: 0 })
      .mockResolvedValueOnce({ items: [], grouped: true, groups: twentyGroups, limit: 20, offset: 0 })
      .mockRejectedValueOnce(new ApiError('INTERNAL', 500, '网络抖动'))
      .mockResolvedValueOnce({ items: [], grouped: true, groups: [postcardGroup()], limit: 20, offset: 0 })
      .mockResolvedValueOnce({ items: [], grouped: true, groups: [expiredPcGroup], limit: 20, offset: 0 });

    const wrapper = mountReportsView();
    await flushPromises();
    await wrapper.get('[data-testid="reports-mode-grouped"]').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[data-testid="report-group-item"]')).toHaveLength(20);

    // 加载更多失败不卸载列表
    const loadMoreBtn = wrapper.findAll('button').find((b) => b.text().includes('加载更多'));
    expect(loadMoreBtn).toBeDefined();
    await loadMoreBtn!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[data-testid="report-group-item"]')).toHaveLength(20);
    expect(wrapper.find('[data-testid="reports-load-more-error"]').exists()).toBe(true);

    // 切换状态过滤刷新到明信片组，触发 410 错误与缓存清理验证
    await wrapper.get('#report-status-filter').setValue('ALL');
    await flushPromises();
    apiMocks.reportEvidence.mockRejectedValueOnce(new ApiError('EVIDENCE_EXPIRED', 410, '证据已过期'));
    await wrapper.findAll('[data-testid="report-group-member"]')[0]!.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('证据已过期');

    // 先读出摘录，再切 filter 刷新为已过期 -> 摘录必须从 UI 消失
    apiMocks.reportEvidence.mockResolvedValueOnce({
      reportId: 'rep-pc-1',
      targetId: 'pc-1',
      targetStatus: 'DELIVERED',
      excerpt: '不应残留的旧摘录',
      metadata: {
        sentAt: '2026-12-01T00:00:00.000Z',
        deliveredAt: '2026-12-01T12:00:00.000Z',
        fromPassage: false,
        reporterBlockedSender: false,
      },
      createdAt: '2026-12-02T08:00:00.000Z',
      expiresAt: '2027-01-01T00:00:00.000Z',
      firstViewedAt: '2026-12-02T10:00:00.000Z',
      viewCount: 1,
    });
    await wrapper.findAll('[data-testid="report-group-member"]')[0]!.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('不应残留的旧摘录');

    await wrapper.get('#report-status-filter').setValue('OPEN');
    await flushPromises();
    expect(wrapper.text()).not.toContain('不应残留的旧摘录');
    expect(wrapper.text()).toContain('证据已超过保留期限');
  });
});
