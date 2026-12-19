import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/shared/api/client';

const apiMocks = vi.hoisted(() => ({
  profileMe: vi.fn(),
  cities: vi.fn(),
  taxonomy: vi.fn(),
  blockedUsers: vi.fn(),
  me: vi.fn(),
  login: vi.fn(),
  changePassword: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  confirmEmailVerification: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import LoginView from '../src/features/auth/views/LoginView.vue';
import ForgotPasswordView from '../src/features/auth/views/ForgotPasswordView.vue';
import ResetPasswordView from '../src/features/auth/views/ResetPasswordView.vue';
import VerifyEmailView from '../src/features/auth/views/VerifyEmailView.vue';
import SettingsView from '../src/features/settings/views/SettingsView.vue';

function makeProfile() {
  return {
    userId: 'user-1',
    nickname: '旅人',
    bio: null,
    city: null,
    receptionMode: 'OPEN' as const,
    avatar: null,
    languages: [],
    topicTags: [],
    gender: null,
    ageBand: null,
    encounterPreferences: {
      participate: false,
      excludedCityIds: [],
      excludedTopicTags: [],
      genderRange: [],
      ageBandRange: [],
    },
  };
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/settings/avatar', name: 'avatar-customizer', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
      { path: '/auth/register', name: 'register', component: { template: '<div />' } },
      { path: '/auth/forgot-password', name: 'forgot-password', component: { template: '<div />' } },
      { path: '/auth/reset-password', name: 'reset-password', component: { template: '<div />' } },
      { path: '/auth/verify-email', name: 'verify-email', component: { template: '<div />' } },
      { path: '/discover', name: 'discover', component: { template: '<div />' } },
    ],
  });
}

function mountView(component: unknown, router: ReturnType<typeof makeRouter>) {
  return mount(component as never, { global: { plugins: [router, createPinia()] } });
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.profileMe.mockResolvedValue(makeProfile());
  apiMocks.cities.mockResolvedValue([]);
  apiMocks.taxonomy.mockResolvedValue({ topics: [], languages: [] });
  apiMocks.blockedUsers.mockResolvedValue({ items: [] });
  apiMocks.me.mockResolvedValue({
    id: 'user-1',
    email: 'traveler@example.test',
    nickname: '旅人',
    emailVerified: false,
    cityId: null,
  });
  apiMocks.changePassword.mockResolvedValue({
    id: 'user-1',
    nickname: '旅人',
    emailVerified: false,
    cityId: null,
  });
  apiMocks.forgotPassword.mockResolvedValue({
    message: '如果这个邮箱已注册，我们已寄出一封重置邮件，请在有效期内使用其中的链接。',
  });
  apiMocks.resetPassword.mockResolvedValue({ message: '密码已更新，请使用新密码重新登录。' });
  apiMocks.sendEmailVerification.mockResolvedValue({
    message: '验证邮件已寄出，请在有效期内点击邮件中的链接完成验证。',
  });
  apiMocks.confirmEmailVerification.mockResolvedValue({ emailVerified: true });
});

describe('ROLES-P0-04 设置页密码安全与邮箱核验', () => {
  it('设置页展示修改密码与邮箱验证区块，未验证邮箱显示状态与发送入口', async () => {
    const router = makeRouter();
    await router.push('/settings');
    await router.isReady();
    const wrapper = mountView(SettingsView, router);
    await flushPromises();

    expect(wrapper.find('#settings-password-form').exists()).toBe(true);
    expect(wrapper.find('#settings-current-password').exists()).toBe(true);
    expect(wrapper.find('#settings-new-password').exists()).toBe(true);
    const emailSection = wrapper.get('#settings-email-verification');
    expect(emailSection.text()).toContain('traveler@example.test');
    expect(emailSection.text()).toContain('未验证');
    expect(wrapper.find('#settings-send-verification').exists()).toBe(true);
  });

  it('修改密码提交成功后清空表单并提示其他会话已退出', async () => {
    const router = makeRouter();
    await router.push('/settings');
    await router.isReady();
    const wrapper = mountView(SettingsView, router);
    await flushPromises();

    await wrapper.get('#settings-current-password').setValue('fictional-passphrase-1');
    await wrapper.get('#settings-new-password').setValue('a-new-fictional-passphrase-2');
    await wrapper.get('#settings-confirm-password').setValue('a-new-fictional-passphrase-2');
    await wrapper.get('#settings-password-form').trigger('submit');
    await flushPromises();

    expect(apiMocks.changePassword).toHaveBeenCalledWith({
      currentPassword: 'fictional-passphrase-1',
      newPassword: 'a-new-fictional-passphrase-2',
    });
    expect(wrapper.text()).toContain('其他设备');
    expect((wrapper.get('#settings-current-password').element as HTMLInputElement).value).toBe('');
    expect((wrapper.get('#settings-new-password').element as HTMLInputElement).value).toBe('');
  });

  it('新密码过短或两次不一致时不发起请求，原密码错误显示服务端提示', async () => {
    const router = makeRouter();
    await router.push('/settings');
    await router.isReady();
    const wrapper = mountView(SettingsView, router);
    await flushPromises();

    await wrapper.get('#settings-current-password').setValue('fictional-passphrase-1');
    await wrapper.get('#settings-new-password').setValue('short-pass');
    await wrapper.get('#settings-confirm-password').setValue('short-pass');
    await wrapper.get('#settings-password-form').trigger('submit');
    await flushPromises();
    expect(apiMocks.changePassword).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('12');

    await wrapper.get('#settings-new-password').setValue('a-new-fictional-passphrase-2');
    await wrapper.get('#settings-confirm-password').setValue('different-fictional-passphrase');
    await wrapper.get('#settings-password-form').trigger('submit');
    await flushPromises();
    expect(apiMocks.changePassword).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('一致');

    apiMocks.changePassword.mockRejectedValueOnce(
      new ApiError('VALIDATION_ERROR', 422, '提交的内容不符合要求', 'req-1', ['currentPassword:incorrect']),
    );
    await wrapper.get('#settings-confirm-password').setValue('a-new-fictional-passphrase-2');
    await wrapper.get('#settings-password-form').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('当前密码不正确');
  });

  it('点击发送验证邮件调用接口并展示中性提示；已验证邮箱不再显示发送按钮', async () => {
    const router = makeRouter();
    await router.push('/settings');
    await router.isReady();
    const wrapper = mountView(SettingsView, router);
    await flushPromises();

    await wrapper.get('#settings-send-verification').trigger('click');
    await flushPromises();
    expect(apiMocks.sendEmailVerification).toHaveBeenCalledTimes(1);
    expect(wrapper.get('#settings-email-verification').text()).toContain('验证邮件已寄出');

    apiMocks.me.mockResolvedValue({
      id: 'user-1',
      email: 'traveler@example.test',
      nickname: '旅人',
      emailVerified: true,
      cityId: null,
    });
    const verifiedWrapper = mountView(SettingsView, router);
    await flushPromises();
    expect(verifiedWrapper.get('#settings-email-verification').text()).toContain('已验证');
    expect(verifiedWrapper.find('#settings-send-verification').exists()).toBe(false);
  });
});

describe('ROLES-P0-04 忘记密码 / 重置 / 验证路由与视图', () => {
  it('登录页提供忘记密码入口', async () => {
    const router = makeRouter();
    await router.push('/auth/login');
    await router.isReady();
    const wrapper = mountView(LoginView, router);
    const link = wrapper.get('a[href="/auth/forgot-password"]');
    expect(link.text()).toContain('忘记密码');
  });

  it('忘记密码页提交后展示与邮箱存在性无关的中性提示', async () => {
    const router = makeRouter();
    await router.push('/auth/forgot-password');
    await router.isReady();
    const wrapper = mountView(ForgotPasswordView, router);

    await wrapper.get('#forgot-email').setValue('anyone@example.test');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(apiMocks.forgotPassword).toHaveBeenCalledWith({ email: 'anyone@example.test' });
    expect(wrapper.text()).toContain('如果这个邮箱已注册');
    expect(wrapper.find('a[href="/auth/login"]').exists()).toBe(true);
  });

  it('重置页从查询参数取令牌，成功后引导重新登录；缺令牌时给出申请入口', async () => {
    const router = makeRouter();
    await router.push('/auth/reset-password?token=reset-token-abc');
    await router.isReady();
    const wrapper = mountView(ResetPasswordView, router);

    await wrapper.get('#reset-new-password').setValue('a-new-fictional-passphrase-2');
    await wrapper.get('#reset-confirm-password').setValue('a-new-fictional-passphrase-2');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(apiMocks.resetPassword).toHaveBeenCalledWith({
      token: 'reset-token-abc',
      newPassword: 'a-new-fictional-passphrase-2',
    });
    expect(wrapper.text()).toContain('重新登录');
    expect(wrapper.find('a[href="/auth/login"]').exists()).toBe(true);

    const noTokenRouter = makeRouter();
    await noTokenRouter.push('/auth/reset-password');
    await noTokenRouter.isReady();
    const noToken = mountView(ResetPasswordView, noTokenRouter);
    expect(noToken.find('form').exists()).toBe(false);
    expect(noToken.find('a[href="/auth/forgot-password"]').exists()).toBe(true);
  });

  it('重置页对无效令牌展示一致的中性错误', async () => {
    apiMocks.resetPassword.mockRejectedValueOnce(
      new ApiError('ACCOUNT_TOKEN_INVALID', 400, '链接无效或已过期，请重新申请', 'req-2'),
    );
    const router = makeRouter();
    await router.push('/auth/reset-password?token=expired-token');
    await router.isReady();
    const wrapper = mountView(ResetPasswordView, router);
    await wrapper.get('#reset-new-password').setValue('a-new-fictional-passphrase-2');
    await wrapper.get('#reset-confirm-password').setValue('a-new-fictional-passphrase-2');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('链接无效或已过期');
  });

  it('验证页点击确认后单次消费令牌并展示结果；缺令牌时提示从设置页重发', async () => {
    const router = makeRouter();
    await router.push('/auth/verify-email?token=verify-token-abc');
    await router.isReady();
    const wrapper = mountView(VerifyEmailView, router);

    expect(apiMocks.confirmEmailVerification).not.toHaveBeenCalled();
    await wrapper.get('#verify-email-confirm').trigger('click');
    await flushPromises();
    expect(apiMocks.confirmEmailVerification).toHaveBeenCalledWith({ token: 'verify-token-abc' });
    expect(wrapper.text()).toContain('已完成验证');

    const noTokenRouter = makeRouter();
    await noTokenRouter.push('/auth/verify-email');
    await noTokenRouter.isReady();
    const noToken = mountView(VerifyEmailView, noTokenRouter);
    expect(noToken.find('#verify-email-confirm').exists()).toBe(false);
    expect(noToken.text()).toContain('设置');
  });
});