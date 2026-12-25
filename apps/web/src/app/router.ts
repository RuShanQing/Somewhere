import { createRouter, createWebHistory, type RouteLocationNormalized, type RouteLocationRaw, type RouteRecordRaw } from 'vue-router';
import { useUserAuthStore } from '../shared/stores/user-auth';
import { isChunkLoadError, planChunkRetry } from './chunk-recovery';
import { NAV_ITEMS } from './navigation';
import { resolvePostAuthTarget } from './redirect';

declare module 'vue-router' {
  interface RouteMeta {
    title?: string;
    requiresAuth?: boolean;
    requiresAdmin?: boolean;
    guestOnly?: boolean;
    mainNav?: boolean;
    shell?: boolean;
    /** 管理台外壳：/admin/* 独立布局与独立认证域（admin_token）。 */
    adminShell?: boolean;
    /** 画册风官网全幅外壳（/ 与 /welcome）。 */
    landingShell?: boolean;
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'landing',
    component: () => import('../features/landing/views/LandingView.vue'),
    meta: { title: '慢一点，也能抵达', landingShell: true },
  },
  {
    path: '/welcome',
    name: 'welcome',
    component: () => import('../features/landing/views/LandingView.vue'),
    meta: { title: '慢一点，也能抵达', landingShell: true },
  },
  {
    path: '/post-office',
    name: 'post-office',
    component: () => import('../features/post-office/views/PostOfficeView.vue'),
    meta: { title: '邮局', requiresAuth: true, mainNav: true },
  },
  {
    path: '/post-office/compose/:id?',
    name: 'compose',
    component: () => import('../features/post-office/views/ComposeView.vue'),
    meta: { title: '写一张明信片', requiresAuth: true, mainNav: true },
  },
  {
    path: '/post-office/archive',
    name: 'archive',
    component: () => import('../features/post-office/views/ArchiveView.vue'),
    meta: { title: '通信档案', requiresAuth: true, mainNav: true },
  },
  {
    path: '/postcards/:id',
    name: 'postcard-detail',
    component: () => import('../features/post-office/views/PostcardDetailView.vue'),
    meta: { title: '明信片', requiresAuth: true, shell: true },
  },
  {
    path: '/discover',
    name: 'discover',
    component: () => import('../features/discover/views/DiscoverView.vue'),
    meta: { title: '发现', mainNav: true },
  },
  {
    path: '/discover/literature',
    name: 'literature',
    component: () => import('../features/literature/views/LiteratureHomeView.vue'),
    meta: { title: '世界来信', mainNav: true },
  },
  {
    path: '/discover/literature/archive',
    name: 'literature-archive',
    component: () => import('../features/literature/views/LiteratureArchiveView.vue'),
    meta: { title: '文学档案', mainNav: true },
  },
  {
    path: '/discover/literature/:workId',
    name: 'literature-detail',
    component: () => import('../features/literature/views/LiteratureDetailView.vue'),
    meta: { title: '世界来信', mainNav: true },
  },
  {
    path: '/discover/map',
    name: 'map',
    component: () => import('../features/discover/views/MapView.vue'),
    meta: { title: '世界记忆地图', mainNav: true },
  },
  {
    path: '/discover/map/:cityId',
    name: 'map-city',
    component: () => import('../features/discover/views/MapCityView.vue'),
    meta: { title: '城市记忆', mainNav: true },
  },
  {
    path: '/discover/encounters',
    name: 'encounters',
    component: () => import('../features/discover/views/EncountersView.vue'),
    meta: { title: '相遇', requiresAuth: true, mainNav: true },
  },
  {
    path: '/discover/stories/:id',
    name: 'story-detail',
    component: () => import('../features/discover/views/StoryDetailView.vue'),
    meta: { title: '城市故事', mainNav: true },
  },
  {
    path: '/discover/write/:id?',
    name: 'story-write',
    component: () => import('../features/discover/views/StoryWriteView.vue'),
    meta: { title: '写城市故事', requiresAuth: true, mainNav: true },
  },
  {
    path: '/discover/mine',
    name: 'my-stories',
    component: () => import('../features/discover/views/MyStoriesView.vue'),
    meta: { title: '我的故事', requiresAuth: true, mainNav: true },
  },
  {
    path: '/admin',
    component: () => import('./components/AdminShell.vue'),
    meta: { adminShell: true },
    children: [
      { path: '', redirect: { name: 'admin-login' } },
      {
        path: 'dashboard',
        name: 'admin-dashboard',
        component: () => import('../features/admin/views/AdminDashboardView.vue'),
        meta: { title: '运行看板', requiresAdmin: true },
      },
      {
        path: 'login',
        name: 'admin-login',
        component: () => import('../features/admin/views/AdminLoginView.vue'),
        meta: { title: '管理员登录' },
      },
      {
        path: 'accounts',
        name: 'admin-accounts',
        component: () => import('../features/admin/views/AdminAccountsView.vue'),
        meta: { title: '管理员账号', requiresAdmin: true },
      },
      {
        path: 'users',
        name: 'admin-users',
        component: () => import('../features/admin/views/AdminUsersView.vue'),
        meta: { title: '用户检索', requiresAdmin: true },
      },
      {
        path: 'audit',
        name: 'admin-audit',
        component: () => import('../features/admin/views/AdminAuditView.vue'),
        meta: { title: '审计中心', requiresAdmin: true },
      },
      {
        path: 'taxonomy',
        name: 'admin-taxonomy',
        component: () => import('../features/admin/views/AdminTaxonomyView.vue'),
        meta: { title: '词表配置', requiresAdmin: true },
      },
      {
        path: 'moderation/reports',
        name: 'moderation-reports',
        component: () => import('../features/moderation/views/ReportsView.vue'),
        meta: { title: '举报处理', requiresAdmin: true },
      },
      {
        path: 'moderation/literature',
        name: 'moderation-literature',
        component: () => import('../features/moderation/views/LiteratureModerationView.vue'),
        meta: { title: '世界来信', requiresAdmin: true },
      },
      {
        path: 'moderation',
        name: 'moderation',
        component: () => import('../features/moderation/views/ModerationView.vue'),
        meta: { title: '故事审核', requiresAdmin: true },
      },
    ],
  },
  {
    path: '/forbidden',
    name: 'forbidden',
    component: () => import('../shared/views/ForbiddenView.vue'),
    meta: { title: '没有权限', shell: true },
  },
  {
    path: '/passages',
    name: 'passages',
    component: () => import('../features/passages/views/PassagesView.vue'),
    meta: { title: '共途', requiresAuth: true, mainNav: true },
  },
  {
    path: '/passages/invite/:storyId',
    name: 'passage-invite',
    component: () => import('../features/passages/views/InviteView.vue'),
    meta: { title: '邀请共途', requiresAuth: true, mainNav: true },
  },
  {
    path: '/passages/:id/continue',
    name: 'passage-continue',
    component: () => import('../features/passages/views/ContinuePassageView.vue'),
    meta: { title: '开启下一程', requiresAuth: true, mainNav: true },
  },
  {
    path: '/passages/:id',
    name: 'passage-detail',
    component: () => import('../features/passages/views/PassageDetailView.vue'),
    meta: { title: '共途详情', requiresAuth: true, mainNav: true },
  },
  {
    path: '/penpals/:counterpartId/passage',
    name: 'penpal-start-passage',
    component: () => import('../features/penpals/views/StartPassageView.vue'),
    meta: { title: '发起新共途', requiresAuth: true, mainNav: true },
  },
  {
    path: '/penpals',
    name: 'penpals',
    component: () => import('../features/penpals/views/PenpalsView.vue'),
    meta: { title: '信友', requiresAuth: true, mainNav: true },
  },
  {
    path: '/memories',
    name: 'memories',
    component: () => import('../features/memories/views/MemoriesView.vue'),
    meta: { title: '纪念册', requiresAuth: true, mainNav: true },
  },
  {
    path: '/memories/notes',
    name: 'personal-notes',
    component: () => import('../features/memories/views/PersonalNotesView.vue'),
    meta: { title: '私人手记', requiresAuth: true, mainNav: true },
  },
  {
    path: '/memories/diaries',
    name: 'diaries',
    component: () => import('../features/memories/views/DiariesView.vue'),
    meta: { title: '双城日记', requiresAuth: true, mainNav: true },
  },
  {
    path: '/memories/diaries/:id',
    name: 'diary-detail',
    component: () => import('../features/memories/views/DiaryDetailView.vue'),
    meta: { title: '双城日记', requiresAuth: true, mainNav: true },
  },
  {
    path: '/memories/notebooks/:id',
    name: 'notebook-space',
    component: () => import('../features/memories/views/NotebookSpaceView.vue'),
    meta: { title: '共同手帐', requiresAuth: true, mainNav: true },
  },
  {
    path: '/notifications',
    name: 'notifications',
    component: () => import('../features/notifications/views/NotificationsView.vue'),
    meta: { title: '通知', requiresAuth: true, shell: true },
  },
  {
    path: '/onboarding',
    name: 'onboarding',
    component: () => import('../features/settings/views/OnboardingView.vue'),
    meta: { title: '建立你的名片', requiresAuth: true, shell: true },
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('../features/settings/views/SettingsView.vue'),
    meta: { title: '设置', requiresAuth: true, shell: true },
  },
  {
    path: '/settings/avatar',
    name: 'avatar-customizer',
    component: () => import('../features/settings/views/AvatarCustomizerView.vue'),
    meta: { title: '定制头像', requiresAuth: true, shell: true },
  },
  {
    path: '/auth/login',
    name: 'login',
    component: () => import('../features/auth/views/LoginView.vue'),
    meta: { title: '登录', guestOnly: true },
  },
  {
    path: '/auth/register',
    name: 'register',
    component: () => import('../features/auth/views/RegisterView.vue'),
    meta: { title: '注册', guestOnly: true },
  },
  {
    path: '/auth/forgot-password',
    name: 'forgot-password',
    component: () => import('../features/auth/views/ForgotPasswordView.vue'),
    meta: { title: '忘记密码' },
  },
  {
    path: '/auth/reset-password',
    name: 'reset-password',
    component: () => import('../features/auth/views/ResetPasswordView.vue'),
    meta: { title: '重置密码' },
  },
  {
    path: '/auth/verify-email',
    name: 'verify-email',
    component: () => import('../features/auth/views/VerifyEmailView.vue'),
    meta: { title: '验证邮箱' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('../shared/views/NotFoundView.vue'),
    meta: { title: '页面不存在' },
  },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  // 书册阅读器用 ?chapter= / ?entry= 作为唯一锚点；带锚点的导航不强制回顶。
  scrollBehavior: (to) => (to.query.entry || to.query.chapter ? false : { top: 0 }),
});

/**
 * 双认证域守卫：/admin/*（除登录页）只认管理员会话（admin_token），
 * 其余路由只认 C 端会话（user_token）；两个会话互不授予对方任何能力。
 * 导出以便用真实守卫逻辑做黑盒路由测试。
 */
export async function authGuard(
  to: RouteLocationNormalized,
): Promise<RouteLocationRaw | boolean> {
  if (to.meta.adminShell === true) {
    // 管理员会话 store 懒加载：C 端入口不携带管理台会话代码。
    const { useAdminAuthStore } = await import('../shared/stores/admin-auth');
    const adminAuth = useAdminAuthStore();
    await adminAuth.ensureLoaded();

    if (to.name === 'admin-login') {
      return adminAuth.isAuthenticated ? { name: 'moderation' } : true;
    }

    if (to.meta.requiresAdmin && !adminAuth.isAuthenticated) {
      return { name: 'admin-login', query: { redirect: to.fullPath } };
    }

    return true;
  }

  const auth = useUserAuthStore();
  await auth.ensureLoaded();

  if (to.name === 'landing' && auth.isAuthenticated) {
    return { name: 'post-office' };
  }

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return {
      name: 'login',
      query: to.fullPath === '/' ? {} : { redirect: to.fullPath },
    };
  }

  if (to.meta.guestOnly && auth.isAuthenticated) {
    return resolvePostAuthTarget(to.query.redirect, to.query.intent);
  }

  return true;
}

router.beforeEach(authGuard);

// 发版后旧页面点击懒加载路由会拿到 404 的旧 chunk：整页重载一次即可拿到新构建。
router.onError((error) => {
  if (!isChunkLoadError(error)) {
    return;
  }
  const plan = planChunkRetry(window.location.href);
  if (plan.shouldReload) {
    window.location.replace(plan.target);
  }
});

router.afterEach((to) => {
  const navTitle = NAV_ITEMS.find((item) => to.path.startsWith(item.to))?.label;
  const title = to.meta.title ?? navTitle;
  document.title = title ? `${title} · Somewhere` : 'Somewhere · 慢一点，也能抵达';
});
