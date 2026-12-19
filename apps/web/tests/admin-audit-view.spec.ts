import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@somewhere/api-client';

const apiMocks = vi.hoisted(() => ({
  adminAuditAccounts: vi.fn(),
  adminAuditRestrictions: vi.fn(),
  adminAuditStoryReviews: vi.fn(),
  adminAuditEvidenceAccess: vi.fn(),
  adminAuditLiterature: vi.fn(),
  adminAuditTaxonomy: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import AdminAuditView from '../src/features/admin/views/AdminAuditView.vue';

const ACCOUNT_ITEM = {
  id: 'a1',
  actorAdminId: '11111111-1111-4111-8111-111111111111',
  actorDisplayName: '值夜人',
  targetAdminId: '22222222-2222-4222-8222-222222222222',
  action: 'CREATE',
  fromRole: null,
  toRole: 'CONTENT_MODERATOR',
  fromActive: null,
  toActive: true,
  source: 'API',
  createdAt: '2026-12-09T08:00:00.000Z',
};

const EVIDENCE_ITEM = {
  id: 'e1',
  reportId: '33333333-3333-4333-8333-333333333333',
  actorAdminId: '11111111-1111-4111-8111-111111111111',
  actorDisplayName: '值夜人',
  action: 'VIEW',
  createdAt: '2026-12-09T08:00:00.000Z',
};

function emptyList() {
  return { items: [], nextCursor: null };
}

async function mountView() {
  const wrapper = mount(AdminAuditView, { attachTo: document.body });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.adminAuditAccounts.mockResolvedValue(emptyList());
  apiMocks.adminAuditRestrictions.mockResolvedValue(emptyList());
  apiMocks.adminAuditStoryReviews.mockResolvedValue(emptyList());
  apiMocks.adminAuditEvidenceAccess.mockResolvedValue(emptyList());
  apiMocks.adminAuditLiterature.mockResolvedValue(emptyList());
  apiMocks.adminAuditTaxonomy.mockResolvedValue({ items: [], nextCursor: null, available: false });
});

describe('管理台审计检索中心（ROLES-P0-12）', () => {
  it('六类选项卡键盘可达：ArrowRight 切换类别并重新检索', async () => {
    const wrapper = await mountView();
    const tabs = wrapper.findAll('[role="tab"]');
    expect(tabs).toHaveLength(6);
    expect(wrapper.find('[role="tablist"]').exists()).toBe(true);
    expect(tabs[0]!.attributes('aria-selected')).toBe('true');
    expect(tabs[1]!.attributes('aria-selected')).toBe('false');
    expect(tabs[0]!.attributes('tabindex')).toBe('0');
    expect(tabs[1]!.attributes('tabindex')).toBe('-1');

    await wrapper.find('[role="tablist"]').trigger('keydown', { key: 'ArrowRight' });
    await flushPromises();
    expect(apiMocks.adminAuditRestrictions).toHaveBeenCalledTimes(1);
    expect(wrapper.findAll('[role="tab"]')[1]!.attributes('aria-selected')).toBe('true');

    await wrapper.find('[role="tablist"]').trigger('keydown', { key: 'End' });
    await flushPromises();
    expect(apiMocks.adminAuditTaxonomy).toHaveBeenCalledTimes(1);
    expect(wrapper.findAll('[role="tab"]')[5]!.attributes('aria-selected')).toBe('true');
    wrapper.unmount();
  });

  it('检索栏把时间窗 / 操作人 / 动作 / 目标透传给接口', async () => {
    const wrapper = await mountView();
    await wrapper.find('#audit-from').setValue('2026-12-01T08:00');
    await wrapper.find('#audit-to').setValue('2026-12-09T20:00');
    await wrapper.find('#audit-actor').setValue(ACCOUNT_ITEM.actorAdminId);
    await wrapper.find('#audit-action').setValue('ROLE_CHANGE');
    await wrapper.find('#audit-target').setValue(ACCOUNT_ITEM.targetAdminId);
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(apiMocks.adminAuditAccounts).toHaveBeenCalledTimes(2);
    const params = apiMocks.adminAuditAccounts.mock.calls[1]![0] as Record<string, unknown>;
    expect(params.from).toBe(new Date('2026-12-01T08:00').toISOString());
    expect(params.to).toBe(new Date('2026-12-09T20:00').toISOString());
    expect(params.actorAdminId).toBe(ACCOUNT_ITEM.actorAdminId);
    expect(params.action).toBe('ROLE_CHANGE');
    expect(params.targetId).toBe(ACCOUNT_ITEM.targetAdminId);
    expect(params.limit).toBe(20);
    wrapper.unmount();
  });

  it('游标加载更多：追加下一页且不重复请求第一页', async () => {
    apiMocks.adminAuditAccounts
      .mockResolvedValueOnce({ items: [ACCOUNT_ITEM], nextCursor: 'c1' })
      .mockResolvedValueOnce({
        items: [{ ...ACCOUNT_ITEM, id: 'a2', targetAdminId: 'second-target' }],
        nextCursor: null,
      });
    const wrapper = await mountView();
    expect(wrapper.text()).toContain(ACCOUNT_ITEM.targetAdminId);
    const more = wrapper
      .findAll('button')
      .find((button) => button.text() === '加载更多');
    expect(more).toBeTruthy();
    await more!.trigger('click');
    await flushPromises();

    expect(apiMocks.adminAuditAccounts).toHaveBeenCalledTimes(2);
    const params = apiMocks.adminAuditAccounts.mock.calls[1]![0] as Record<string, string>;
    expect(params.cursor).toBe('c1');
    expect(wrapper.text()).toContain(ACCOUNT_ITEM.targetAdminId);
    expect(wrapper.text()).toContain('second-target');
    expect(
      wrapper.findAll('button').some((button) => button.text() === '加载更多'),
    ).toBe(false);
    wrapper.unmount();
  });

  it('taxonomy 选项卡显示只读空降级说明', async () => {
    const wrapper = await mountView();
    await wrapper.findAll('[role="tab"]')[5]!.trigger('click');
    await flushPromises();
    expect(apiMocks.adminAuditTaxonomy).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('词表审计尚未开放');
    expect(wrapper.findAll('.admin-queue-item')).toHaveLength(0);
    wrapper.unmount();
  });

  it('loadToken 防竞态：迟到的旧响应不覆盖新检索结果', async () => {
    let resolveStale: (value: unknown) => void = () => {};
    let resolveFresh: (value: unknown) => void = () => {};
    apiMocks.adminAuditAccounts
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStale = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFresh = resolve;
          }),
      );

    const wrapper = mount(AdminAuditView, { attachTo: document.body });
    await flushPromises();
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    resolveFresh({
      items: [{ ...ACCOUNT_ITEM, id: 'fresh', targetAdminId: 'fresh-target' }],
      nextCursor: null,
    });
    await flushPromises();
    resolveStale({
      items: [{ ...ACCOUNT_ITEM, id: 'stale', targetAdminId: 'stale-target' }],
      nextCursor: null,
    });
    await flushPromises();

    expect(wrapper.text()).toContain('fresh-target');
    expect(wrapper.text()).not.toContain('stale-target');
    wrapper.unmount();
  });

  it('loading 期间检索栏保持挂载且输入焦点不丢失', async () => {
    let resolvePending: (value: unknown) => void = () => {};
    apiMocks.adminAuditAccounts.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
    );
    const wrapper = mount(AdminAuditView, { attachTo: document.body });
    await flushPromises();

    const actorInput = wrapper.find('#audit-actor');
    (actorInput.element as HTMLInputElement).focus();
    expect(document.activeElement).toBe(actorInput.element);

    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('正在读取审计日志');
    expect(wrapper.find('#audit-actor').exists()).toBe(true);
    expect(document.activeElement).toBe(wrapper.find('#audit-actor').element);

    resolvePending(emptyList());
    await flushPromises();
    wrapper.unmount();
  });

  it('evidence-access 脱敏展示：只出现举报编号，不出现 postcardId / reporterId / email', async () => {
    apiMocks.adminAuditEvidenceAccess.mockResolvedValue({
      items: [EVIDENCE_ITEM],
      nextCursor: null,
    });
    const wrapper = await mountView();
    await wrapper.findAll('[role="tab"]')[3]!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain(EVIDENCE_ITEM.reportId);
    expect(wrapper.text()).toContain('查阅');
    expect(wrapper.text()).toContain('值夜人');
    expect(wrapper.text()).not.toContain('postcardId');
    expect(wrapper.text()).not.toContain('reporterId');
    expect(wrapper.text()).not.toContain('email');
    wrapper.unmount();
  });

  it('422 等错误映射为友好文案，不回显原始异常细节', async () => {
    apiMocks.adminAuditAccounts.mockRejectedValue(
      new ApiError('VALIDATION_ERROR', 422, 'internal detail'),
    );
    const wrapper = await mountView();
    expect(wrapper.find('[role="alert"]').text()).toContain('提交的内容不被接受');
    expect(wrapper.text()).not.toContain('internal detail');
    wrapper.unmount();
  });

  it('切换选项卡清空目标输入；切离 literature 时清空非 UUID 操作人，UUID 保留', async () => {
    const wrapper = await mountView();
    await wrapper.find('#audit-target').setValue('some-target');
    await wrapper.findAll('[role="tab"]')[4]!.trigger('click');
    await flushPromises();
    expect((wrapper.find('#audit-target').element as HTMLInputElement).value).toBe('');

    await wrapper.find('#audit-actor').setValue('legacy-curator');
    await wrapper.findAll('[role="tab"]')[0]!.trigger('click');
    await flushPromises();
    expect((wrapper.find('#audit-actor').element as HTMLInputElement).value).toBe('');

    await wrapper.find('#audit-actor').setValue(ACCOUNT_ITEM.actorAdminId);
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click');
    await flushPromises();
    expect((wrapper.find('#audit-actor').element as HTMLInputElement).value).toBe(
      ACCOUNT_ITEM.actorAdminId,
    );
    wrapper.unmount();
  });

  it('未提交筛选时点加载更多沿用已提交参数快照', async () => {
    apiMocks.adminAuditAccounts
      .mockResolvedValueOnce(emptyList())
      .mockResolvedValueOnce({ items: [ACCOUNT_ITEM], nextCursor: 'c1' })
      .mockResolvedValueOnce(emptyList());
    const wrapper = await mountView();
    await wrapper.find('#audit-actor').setValue(ACCOUNT_ITEM.actorAdminId);
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    await wrapper.find('#audit-actor').setValue('99999999-9999-4999-8999-999999999999');
    await wrapper.find('#audit-target').setValue('uncommitted-target');
    const more = wrapper.findAll('button').find((button) => button.text() === '加载更多');
    await more!.trigger('click');
    await flushPromises();

    const lastParams = apiMocks.adminAuditAccounts.mock.calls.at(-1)![0] as Record<
      string,
      unknown
    >;
    expect(lastParams.cursor).toBe('c1');
    expect(lastParams.actorAdminId).toBe(ACCOUNT_ITEM.actorAdminId);
    expect(lastParams.targetId).toBeUndefined();
    wrapper.unmount();
  });

  it('分页错误在重新检索与切换选项卡后清除', async () => {
    apiMocks.adminAuditAccounts
      .mockResolvedValueOnce({ items: [ACCOUNT_ITEM], nextCursor: 'c1' })
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 500, 'boom'))
      .mockResolvedValueOnce({ items: [ACCOUNT_ITEM], nextCursor: 'c2' })
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 500, 'boom'));
    const wrapper = await mountView();
    const moreButton = () =>
      wrapper.findAll('button').find((button) => button.text() === '加载更多');

    await moreButton()!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[role="alert"]').length).toBeGreaterThan(0);

    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(0);

    await moreButton()!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[role="alert"]').length).toBeGreaterThan(0);

    await wrapper.findAll('[role="tab"]')[1]!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(0);
    wrapper.unmount();
  });

  it('from > to 前置报错且不发起请求', async () => {
    const wrapper = await mountView();
    apiMocks.adminAuditAccounts.mockClear();
    await wrapper.find('#audit-from').setValue('2026-12-09T20:00');
    await wrapper.find('#audit-to').setValue('2026-12-01T08:00');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.adminAuditAccounts).not.toHaveBeenCalled();
    expect(wrapper.find('[role="alert"]').text()).toContain('开始时间不能晚于结束时间');
    wrapper.unmount();
  });

  it('动作标签按类别映射：taxonomy 的 CREATE 显示新增词条而非创建账号', async () => {
    const wrapper = await mountView();
    await wrapper.findAll('[role="tab"]')[5]!.trigger('click');
    await flushPromises();
    const options = wrapper
      .find('#audit-action')
      .findAll('option')
      .map((option) => option.text());
    expect(options).toContain('新增词条');
    expect(options).not.toContain('创建账号');
    wrapper.unmount();
  });

  it('taxonomy available: true 且返回真实审计项时展示目标与快照变化摘要', async () => {
    apiMocks.adminAuditTaxonomy.mockResolvedValue({
      items: [
        {
          id: 'tx-audit-1',
          taxonomyId: '11111111-1111-4111-8111-111111111111',
          kind: 'TOPIC',
          code: '胶片',
          label: '胶片与暗房',
          actorAdminId: ACCOUNT_ITEM.actorAdminId,
          actorDisplayName: '词表治理员',
          action: 'UPDATE',
          before: { kind: 'TOPIC', code: '胶片', label: '胶片', isActive: true, sortOrder: 28 },
          after: { kind: 'TOPIC', code: '胶片', label: '胶片与暗房', isActive: true, sortOrder: 9 },
          createdAt: '2026-12-19T08:00:00.000Z',
        },
      ],
      nextCursor: null,
      available: true,
    });
    const wrapper = await mountView();
    await wrapper.findAll('[role="tab"]')[5]!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('词表审计尚未开放');
    expect(wrapper.text()).toContain('话题 胶片与暗房');
    expect(wrapper.text()).toContain('标签 胶片 → 胶片与暗房');
    expect(wrapper.text()).toContain('排序 28 → 9');
    wrapper.unmount();
  });

  it('taxonomy available: true 且无数据时展示空态', async () => {
    apiMocks.adminAuditTaxonomy.mockResolvedValue({ items: [], nextCursor: null, available: true });
    const wrapper = await mountView();
    await wrapper.findAll('[role="tab"]')[5]!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('词表审计尚未开放');
    expect(wrapper.text()).toContain('没有审计记录');
    wrapper.unmount();
  });

  it('限制单展示中文原因与有效期；已解除无原因时不留悬空冒号', async () => {
    apiMocks.adminAuditRestrictions.mockResolvedValue({
      items: [
        {
          id: 'r1',
          userId: 'u1',
          type: 'POSTING_RESTRICTED',
          reasonCode: 'SPAM',
          startsAt: '2026-12-09T08:00:00.000Z',
          expiresAt: null,
          liftedAt: '2026-12-09T09:00:00.000Z',
          liftedReason: null,
          actorAdminId: ACCOUNT_ITEM.actorAdminId,
          actorDisplayName: '值夜人',
          liftedByAdminId: ACCOUNT_ITEM.targetAdminId,
          liftedByDisplayName: '复核人',
          createdAt: '2026-12-09T08:00:00.000Z',
        },
      ],
      nextCursor: null,
    });
    const wrapper = await mountView();
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('垃圾信息');
    expect(wrapper.text()).toContain('长期有效');
    expect(wrapper.text()).toContain('已由 复核人 解除');
    expect(wrapper.text()).not.toContain('解除：');
    wrapper.unmount();
  });

  it('角色变更用中文角色展示', async () => {
    apiMocks.adminAuditAccounts.mockResolvedValue({
      items: [
        {
          ...ACCOUNT_ITEM,
          id: 'a2',
          action: 'ROLE_CHANGE',
          fromRole: 'CONTENT_MODERATOR',
          toRole: 'SUPER_ADMIN',
          fromActive: null,
          toActive: null,
        },
      ],
      nextCursor: null,
    });
    const wrapper = await mountView();
    expect(wrapper.text()).toContain('内容审核员 → 超级管理员');
    wrapper.unmount();
  });
});