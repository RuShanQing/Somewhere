import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@somewhere/api-client';

const apiMocks = vi.hoisted(() => ({
  me: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
  adminMe: vi.fn(),
  adminLogin: vi.fn(),
  adminLogout: vi.fn(),
  adminAccounts: vi.fn(),
  createAdminAccount: vi.fn(),
  updateAdminAccount: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import { authGuard } from '../src/app/router';
import { safeAdminRedirectTarget } from '../src/features/admin/admin-redirect';
import { useUserAuthStore } from '../src/shared/stores/user-auth';
import { useAdminAuthStore } from '../src/shared/stores/admin-auth';
import AdminLoginView from '../src/features/admin/views/AdminLoginView.vue';
import AdminAccountsView from '../src/features/admin/views/AdminAccountsView.vue';

const ANONYMOUS = () => Promise.reject(new ApiError('AUTH_REQUIRED', 401, '未登录'));

const USER_SESSION = { id: 'user-1', nickname: '旅人', emailVerified: false };
const SUPER_ADMIN_SESSION = { id: 'admin-1', displayName: '值夜人', role: 'SUPER_ADMIN' as const };
const MODERATOR_SESSION = {
  id: 'admin-2',
  displayName: '巡夜人',
  role: 'CONTENT_MODERATOR' as const,
};

function makeRouter(): Router {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/post-office', name: 'post-office', meta: { requiresAuth: true }, component: { template: '<div />' } },
      { path: '/onboarding', name: 'onboarding', meta: { requiresAuth: true }, component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', meta: { guestOnly: true }, component: { template: '<div />' } },
      { path: '/discover', name: 'discover', component: { template: '<div />' } },
      { path: '/admin/login', name: 'admin-login', meta: { adminShell: true }, component: { template: '<div />' } },
      { path: '/admin/accounts', name: 'admin-accounts', meta: { requiresAdmin: true, adminShell: true }, component: { template: '<div />' } },
      { path: '/admin/users', name: 'admin-users', meta: { requiresAdmin: true, adminShell: true }, component: { template: '<div />' } },
      { path: '/admin/moderation', name: 'moderation', meta: { requiresAdmin: true, adminShell: true }, component: { template: '<div />' } },
      { path: '/admin/moderation/reports', name: 'moderation-reports', meta: { requiresAdmin: true, adminShell: true }, component: { template: '<div />' } },
    ],
  });
  router.beforeEach(authGuard);
  return router;
}

let pinia: Pinia;

beforeEach(() => {
  vi.clearAllMocks();
  pinia = createPinia();
  setActivePinia(pinia);
  apiMocks.me.mockImplementation(ANONYMOUS);
  apiMocks.adminMe.mockImplementation(ANONYMOUS);
  apiMocks.login.mockResolvedValue(USER_SESSION);
  apiMocks.adminLogin.mockResolvedValue(SUPER_ADMIN_SESSION);
  apiMocks.logout.mockResolvedValue(undefined);
  apiMocks.adminLogout.mockResolvedValue(undefined);
  apiMocks.adminAccounts.mockResolvedValue({ items: [] });
});

describe('双认证域 store 隔离', () => {
  it('管理员登录不影响 C 端会话，也不触发 /auth/me', async () => {
    const adminAuth = useAdminAuthStore();
    const userAuth = useUserAuthStore();

    await adminAuth.login({ email: 'admin@example.test', password: 'fictional-passphrase' });

    expect(adminAuth.isAuthenticated).toBe(true);
    expect(adminAuth.isSuperAdmin).toBe(true);
    expect(adminAuth.admin).toEqual(SUPER_ADMIN_SESSION);
    expect(userAuth.isAuthenticated).toBe(false);
    expect(apiMocks.me).not.toHaveBeenCalled();
  });

  it('C 端登录不产生任何管理员会话', async () => {
    const adminAuth = useAdminAuthStore();
    const userAuth = useUserAuthStore();

    await userAuth.login({ email: 'user@example.test', password: 'fictional-passphrase' });

    expect(userAuth.isAuthenticated).toBe(true);
    expect(adminAuth.isAuthenticated).toBe(false);
    expect(adminAuth.isSuperAdmin).toBe(false);
    expect(apiMocks.adminMe).not.toHaveBeenCalled();
  });

  it('管理员退出只清空管理台会话', async () => {
    const adminAuth = useAdminAuthStore();
    const userAuth = useUserAuthStore();
    await userAuth.login({ email: 'user@example.test', password: 'fictional-passphrase' });
    await adminAuth.login({ email: 'admin@example.test', password: 'fictional-passphrase' });

    await adminAuth.logout();

    expect(adminAuth.isAuthenticated).toBe(false);
    expect(adminAuth.status).toBe('anonymous');
    expect(userAuth.isAuthenticated).toBe(true);
    expect(apiMocks.logout).not.toHaveBeenCalled();
  });

  it('adminMe 返回的 email 不进入会话状态', async () => {
    apiMocks.adminMe.mockResolvedValue({ ...SUPER_ADMIN_SESSION, email: 'admin@example.test' });
    const adminAuth = useAdminAuthStore();

    await adminAuth.loadSession();

    expect(adminAuth.isAuthenticated).toBe(true);
    expect(adminAuth.admin).toEqual(SUPER_ADMIN_SESSION);
  });

  it('CONTENT_MODERATOR 是管理员但不是超级管理员', async () => {
    apiMocks.adminLogin.mockResolvedValue(MODERATOR_SESSION);
    const adminAuth = useAdminAuthStore();

    await adminAuth.login({ email: 'mod@example.test', password: 'fictional-passphrase' });

    expect(adminAuth.isAuthenticated).toBe(true);
    expect(adminAuth.isSuperAdmin).toBe(false);
  });
});

describe('双认证域路由守卫', () => {
  it('管理员会话不满足 C 端 requiresAuth：仍跳 C 端登录页', async () => {
    apiMocks.adminMe.mockResolvedValue({ ...SUPER_ADMIN_SESSION, email: 'admin@example.test' });
    const router = makeRouter();

    await router.push('/post-office');

    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe('/post-office');
  });

  it('C 端会话不满足 requiresAdmin：跳管理台登录页并保留回跳', async () => {
    apiMocks.me.mockResolvedValue({ ...USER_SESSION, email: 'user@example.test' });
    const router = makeRouter();

    await router.push('/admin/moderation');

    expect(router.currentRoute.value.name).toBe('admin-login');
    expect(router.currentRoute.value.query.redirect).toBe('/admin/moderation');
  });

  it('管理员会话可进后台，且不触发 C 端 /onboarding 或登录跳转', async () => {
    apiMocks.adminMe.mockResolvedValue({ ...SUPER_ADMIN_SESSION, email: 'admin@example.test' });
    const router = makeRouter();

    await router.push('/admin/users');

    expect(router.currentRoute.value.name).toBe('admin-users');
    expect(apiMocks.me).not.toHaveBeenCalled();
  });

  it('已登录管理员访问 /admin/login 时跳审核台', async () => {
    apiMocks.adminMe.mockResolvedValue({ ...SUPER_ADMIN_SESSION, email: 'admin@example.test' });
    const router = makeRouter();

    await router.push('/admin/login');

    expect(router.currentRoute.value.name).toBe('moderation');
  });

  it('C 端 guestOnly 只看 user store：管理员会话不触发回跳', async () => {
    apiMocks.adminMe.mockResolvedValue({ ...SUPER_ADMIN_SESSION, email: 'admin@example.test' });
    const router = makeRouter();

    await router.push('/auth/login');

    expect(router.currentRoute.value.name).toBe('login');
  });

  it('C 端已登录访问 guestOnly 仍回跳邮局', async () => {
    apiMocks.me.mockResolvedValue({ ...USER_SESSION, email: 'user@example.test' });
    const router = makeRouter();

    await router.push('/auth/login');

    expect(router.currentRoute.value.path).toBe('/post-office');
  });

  it('双匿名时后台一律跳管理台登录，C 端一律跳 C 端登录', async () => {
    const router = makeRouter();

    await router.push('/admin/accounts');
    expect(router.currentRoute.value.name).toBe('admin-login');

    await router.push('/post-office');
    expect(router.currentRoute.value.name).toBe('login');
  });
});

describe('管理台登录页', () => {
  it('登录成功后进入审核台，且不建立 C 端会话', async () => {
    const router = makeRouter();
    await router.push('/admin/login');
    await router.isReady();

    const wrapper = mount(AdminLoginView, { global: { plugins: [router, pinia] } });
    await wrapper.get('#admin-login-email').setValue('admin@example.test');
    await wrapper.get('#admin-login-password').setValue('fictional-passphrase');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(apiMocks.adminLogin).toHaveBeenCalledWith({
      email: 'admin@example.test',
      password: 'fictional-passphrase',
    });
    expect(router.currentRoute.value.name).toBe('moderation');
    expect(useUserAuthStore().isAuthenticated).toBe(false);
    expect(apiMocks.me).not.toHaveBeenCalled();
  });

  it('凭据错误显示统一中文文案，不泄露账号是否存在', async () => {
    apiMocks.adminLogin.mockRejectedValue(
      new ApiError('AUTH_INVALID_CREDENTIALS', 401, 'invalid'),
    );
    const router = makeRouter();
    await router.push('/admin/login');
    await router.isReady();

    const wrapper = mount(AdminLoginView, { global: { plugins: [router, pinia] } });
    await wrapper.get('#admin-login-email').setValue('admin@example.test');
    await wrapper.get('#admin-login-password').setValue('wrong-passphrase');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('邮箱或密码不正确。');
    expect(router.currentRoute.value.name).toBe('admin-login');
  });

  it('回跳目标只接受 /admin 下路径，拒绝 C 端与外部路径', () => {
    expect(safeAdminRedirectTarget('/admin/accounts')).toBe('/admin/accounts');
    expect(safeAdminRedirectTarget('/post-office')).toBe('/admin/moderation');
    expect(safeAdminRedirectTarget('/admin/login')).toBe('/admin/moderation');
    expect(safeAdminRedirectTarget('//evil.example')).toBe('/admin/moderation');
    expect(safeAdminRedirectTarget(null)).toBe('/admin/moderation');
  });
});

describe('管理员账号页权限', () => {
  async function mountWithSession(session: { id: string; displayName: string; role: 'SUPER_ADMIN' | 'CONTENT_MODERATOR' }) {
    apiMocks.adminLogin.mockResolvedValue(session);
    const adminAuth = useAdminAuthStore();
    await adminAuth.login({ email: 'admin@example.test', password: 'fictional-passphrase' });

    const router = makeRouter();
    await router.push('/admin/accounts');
    await router.isReady();
    return mount(AdminAccountsView, { global: { plugins: [router, pinia] } });
  }

  it('CONTENT_MODERATOR 访问显示 403 提示，且不发起账号列表请求', async () => {
    const wrapper = await mountWithSession(MODERATOR_SESSION);
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toContain('403');
    expect(apiMocks.adminAccounts).not.toHaveBeenCalled();
    expect(wrapper.find('#admin-account-email').exists()).toBe(false);
  });

  it('SUPER_ADMIN 可读取列表并看到创建表单', async () => {
    apiMocks.adminAccounts.mockResolvedValue({
      items: [{ ...SUPER_ADMIN_SESSION, isActive: true, createdAt: '2026-12-01T00:00:00.000Z' }],
    });
    const wrapper = await mountWithSession(SUPER_ADMIN_SESSION);
    await flushPromises();

    expect(apiMocks.adminAccounts).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('值夜人');
    expect(wrapper.text()).toContain('超级管理员');
    expect(wrapper.find('#admin-account-email').exists()).toBe(true);
  });

  it('并发降级冲突（ROLE_CHANGE_CONFLICT）显示专门文案并刷新列表', async () => {
    const row = {
      id: 'admin-9',
      displayName: '另一位超管',
      role: 'SUPER_ADMIN' as const,
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    apiMocks.adminAccounts.mockResolvedValue({ items: [row] });
    apiMocks.updateAdminAccount.mockRejectedValue(
      new ApiError('ROLE_CHANGE_CONFLICT', 409, 'conflict'),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const wrapper = await mountWithSession(SUPER_ADMIN_SESSION);
    await flushPromises();

    await wrapper.get('select[aria-label="修改 另一位超管 的角色"]').setValue('CONTENT_MODERATOR');
    await flushPromises();

    expect(apiMocks.updateAdminAccount).toHaveBeenCalledWith('admin-9', { role: 'CONTENT_MODERATOR' });
    expect(wrapper.get('[role="alert"]').text()).toBe('不能降级最后一名活跃的超级管理员。');
    expect(apiMocks.adminAccounts).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });
});