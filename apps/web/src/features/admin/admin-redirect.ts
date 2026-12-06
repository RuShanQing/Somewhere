/**
 * 管理台登录回跳：只接受 /admin 下的站内路径，登录页自身不作为回跳目标；
 * 绝不把管理员送回 C 端页面（管理员不参与前台社交）。
 * 放在 admin feature 内懒加载，不进入 C 端入口 bundle。
 */
export const DEFAULT_ADMIN_PATH = '/admin/moderation';

export function safeAdminRedirectTarget(value: unknown): string {
  if (typeof value !== 'string' || value.length > 512) {
    return DEFAULT_ADMIN_PATH;
  }
  const isAdminPath =
    value === '/admin' || value.startsWith('/admin/') || value.startsWith('/admin?');
  if (!isAdminPath || value === '/admin/login' || value.startsWith('/admin/login?')) {
    return DEFAULT_ADMIN_PATH;
  }
  return value;
}