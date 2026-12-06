import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@somewhere/api-client';

const apiMocks = vi.hoisted(() => ({
  adminUsers: vi.fn(),
  adminUserRestrictions: vi.fn(),
  issueAdminRestriction: vi.fn(),
  liftAdminRestriction: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import AdminUsersView from '../src/features/admin/views/AdminUsersView.vue';

const USER = {
  id: '11111111-1111-4111-8111-111111111111',
  nickname: '海边写信的人',
  createdAt: '2026-12-01T08:00:00.000Z',
};

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    userId: USER.id,
    type: 'POSTING_RESTRICTED',
    reasonCode: 'SPAM',
    startsAt: '2026-12-02T08:00:00.000Z',
    expiresAt: null,
    liftedAt: null,
    liftedReason: null,
    actorAdminId: '33333333-3333-4333-8333-333333333333',
    actorAdminName: '值夜人',
    liftedByAdminId: null,
    liftedByAdminName: null,
    createdAt: '2026-12-02T08:00:00.000Z',
    ...overrides,
  };
}

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/admin/moderation', name: 'moderation', component: { template: '<div />' } },
    ],
  });
}

async function mountView() {
  const router = makeRouter();
  await router.push('/');
  await router.isReady();
  const wrapper = mount(AdminUsersView, {
    global: { plugins: [router] },
    attachTo: document.body,
  });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.adminUsers.mockResolvedValue({ items: [USER], nextCursor: null });
  apiMocks.adminUserRestrictions.mockResolvedValue({ active: [], history: [] });
  apiMocks.issueAdminRestriction.mockResolvedValue(order());
  apiMocks.liftAdminRestriction.mockResolvedValue(order({ liftedAt: '2026-12-03T08:00:00.000Z' }));
});

describe('管理台用户治理抽屉', () => {
  it('列表脱敏渲染并提供治理入口；打开抽屉读取有效与历史限制单', async () => {
    const lifted = order({
      id: '44444444-4444-4444-8444-444444444444',
      type: 'INVITE_RESTRICTED',
      liftedAt: '2026-12-03T08:00:00.000Z',
      liftedReason: '复核后确认误判',
      liftedByAdminId: '33333333-3333-4333-8333-333333333333',
      liftedByAdminName: '值夜人',
    });
    apiMocks.adminUserRestrictions.mockResolvedValue({
      active: [order()],
      history: [order(), lifted],
    });
    const wrapper = await mountView();

    expect(wrapper.text()).toContain(USER.nickname);
    expect(wrapper.text()).not.toContain('email');

    const trigger = wrapper.find(`button[aria-label="治理用户 ${USER.nickname}"]`);
    expect(trigger.exists()).toBe(true);
    await trigger.trigger('click');
    await flushPromises();

    expect(apiMocks.adminUserRestrictions).toHaveBeenCalledWith(USER.id);
    const dialog = wrapper.find('[role="dialog"]');
    expect(dialog.exists()).toBe(true);
    expect(dialog.attributes('aria-modal')).toBe('true');
    expect(dialog.text()).toContain('限制发布');
    expect(dialog.text()).toContain('已解除');
    expect(dialog.text()).toContain('复核后确认误判');
    // 历史区只读：已解除记录没有解除表单
    expect(dialog.findAll('form.lift-form')).toHaveLength(1);
    wrapper.unmount();
  });

  it('Escape 关闭抽屉并把焦点还给触发按钮', async () => {
    const wrapper = await mountView();
    const trigger = wrapper.find(`button[aria-label="治理用户 ${USER.nickname}"]`);
    await trigger.trigger('click');
    await flushPromises();

    const dialog = wrapper.find('[role="dialog"]');
    expect(dialog.exists()).toBe(true);
    expect(document.activeElement).toBe(dialog.element);

    await dialog.trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement).toBe(trigger.element);
    wrapper.unmount();
  });

  it('签发限制单：类型 / 原因码 / 失效时间转 ISO 提交，成功后重新读取', async () => {
    const wrapper = await mountView();
    await wrapper.find(`button[aria-label="治理用户 ${USER.nickname}"]`).trigger('click');
    await flushPromises();

    await wrapper.find('#issue-restriction-type').setValue('LOGIN_SUSPENDED');
    await wrapper.find('#issue-restriction-reason').setValue('HARASSMENT');
    await wrapper.find('#issue-restriction-expires').setValue('2026-12-11T08:00');
    const issueForm = wrapper.find('[aria-label="签发新限制单"] form');
    await issueForm.trigger('submit');
    await flushPromises();

    expect(apiMocks.issueAdminRestriction).toHaveBeenCalledTimes(1);
    const [userId, input] = apiMocks.issueAdminRestriction.mock.calls[0] as [
      string,
      { type: string; reasonCode: string; expiresAt: string | null },
    ];
    expect(userId).toBe(USER.id);
    expect(input.type).toBe('LOGIN_SUSPENDED');
    expect(input.reasonCode).toBe('HARASSMENT');
    expect(new Date(input.expiresAt ?? '').toISOString()).toBe(input.expiresAt);
    expect(apiMocks.adminUserRestrictions).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[role="dialog"]').text()).toContain('限制单已签发');
    wrapper.unmount();
  });

  it('留空失效时间 = 长期有效（expiresAt 传 null）', async () => {
    const wrapper = await mountView();
    await wrapper.find(`button[aria-label="治理用户 ${USER.nickname}"]`).trigger('click');
    await flushPromises();

    await wrapper.find('[aria-label="签发新限制单"] form').trigger('submit');
    await flushPromises();
    const [, input] = apiMocks.issueAdminRestriction.mock.calls[0] as [
      string,
      { expiresAt: string | null },
    ];
    expect(input.expiresAt).toBeNull();
    wrapper.unmount();
  });

  it('解除必须填写原因；提交后调用解除接口并重新读取', async () => {
    apiMocks.adminUserRestrictions.mockResolvedValue({ active: [order()], history: [order()] });
    const wrapper = await mountView();
    await wrapper.find(`button[aria-label="治理用户 ${USER.nickname}"]`).trigger('click');
    await flushPromises();

    const liftForm = wrapper.find('form.lift-form');
    await liftForm.trigger('submit');
    await flushPromises();
    expect(apiMocks.liftAdminRestriction).not.toHaveBeenCalled();
    expect(wrapper.find('[role="dialog"]').text()).toContain('解除必须填写原因');

    await liftForm.find('input').setValue('复核后确认误判');
    await liftForm.trigger('submit');
    await flushPromises();
    expect(apiMocks.liftAdminRestriction).toHaveBeenCalledWith(order().id, {
      liftedReason: '复核后确认误判',
    });
    expect(wrapper.find('[role="dialog"]').text()).toContain('限制单已解除');
    wrapper.unmount();
  });

  it('签发冲突映射为友好文案，不暴露内部细节', async () => {
    apiMocks.issueAdminRestriction.mockRejectedValue(
      new ApiError('RESTRICTION_STATE_CONFLICT', 409, 'internal detail'),
    );
    const wrapper = await mountView();
    await wrapper.find(`button[aria-label="治理用户 ${USER.nickname}"]`).trigger('click');
    await flushPromises();

    await wrapper.find('[aria-label="签发新限制单"] form').trigger('submit');
    await flushPromises();
    const dialog = wrapper.find('[role="dialog"]');
    expect(dialog.text()).toContain('这张限制单的状态已经变化');
    expect(dialog.text()).not.toContain('internal detail');
    wrapper.unmount();
  });
});