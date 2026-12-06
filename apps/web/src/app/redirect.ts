export const DEFAULT_AUTHENTICATED_PATH = '/post-office';
export const LOGIN_PATH = '/auth/login';

const SAFE_PATH_PATTERN = /^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%/?#[\]]*$/;

/**
 * 只接受站内绝对路径，防止 `redirect` 参数被用成开放跳转。
 * 认证页面自身不作为回跳目标，避免登录后的循环。
 */
export function safeRedirectTarget(value: unknown): string {
  if (typeof value !== 'string' || value.length > 512) {
    return DEFAULT_AUTHENTICATED_PATH;
  }
  if (!SAFE_PATH_PATTERN.test(value) || value.startsWith('//') || value.startsWith('/\\')) {
    return DEFAULT_AUTHENTICATED_PATH;
  }
  if (value === '/auth' || value.startsWith('/auth/')) {
    return DEFAULT_AUTHENTICATED_PATH;
  }
  return value;
}

export type AuthIntent = 'invite' | 'report';

/** 受限操作意图白名单：只允许回到原故事继续邀请或举报。 */
export function safeAuthIntent(value: unknown): AuthIntent | null {
  return value === 'invite' || value === 'report' ? value : null;
}

/** 认证页之间透传的安全参数；redirect 被拒绝时连 intent 一起丢弃。 */
export function safeAuthQuery(
  redirect: unknown,
  intent?: unknown,
): { redirect?: string; intent?: AuthIntent } {
  const target = safeRedirectTarget(redirect);
  if (target === DEFAULT_AUTHENTICATED_PATH) {
    return {};
  }
  const safeIntent = safeAuthIntent(intent);
  return { redirect: target, ...(safeIntent !== null ? { intent: safeIntent } : {}) };
}

/** 认证/引导完成后的回跳目标：只有合法非默认目标才携带意图参数。 */
export function resolvePostAuthTarget(redirect: unknown, intent?: unknown): string {
  const target = safeRedirectTarget(redirect);
  const safeIntent = safeAuthIntent(intent);
  if (safeIntent === null || target === DEFAULT_AUTHENTICATED_PATH) {
    return target;
  }
  const hashIndex = target.indexOf('#');
  const hash = hashIndex === -1 ? '' : target.slice(hashIndex);
  const base = hashIndex === -1 ? target : target.slice(0, hashIndex);
  const queryIndex = base.indexOf('?');
  const path = queryIndex === -1 ? base : base.slice(0, queryIndex);
  const params = new URLSearchParams(queryIndex === -1 ? '' : base.slice(queryIndex + 1));
  if (!params.has('intent')) {
    params.set('intent', safeIntent);
  }
  return `${path}?${params.toString()}${hash}`;
}

