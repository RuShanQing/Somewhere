/**
 * 公开资格的唯一谓词。
 *
 * 公开与否只看 literary_public_grants：未撤销且未过期。
 * 审批、同步与期刊选择都不能替代这条谓词。
 */
export interface ActivePublicGrantFilter {
  revokedAt: null;
  OR: Array<{ expiresAt: null } | { expiresAt: { gt: Date } }>;
}

export function activePublicGrantFilter(now: Date): ActivePublicGrantFilter {
  return {
    revokedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}

export function isGrantActive(
  grant: { revokedAt: Date | null; expiresAt: Date | null },
  now: Date,
): boolean {
  if (grant.revokedAt !== null) {
    return false;
  }
  return grant.expiresAt === null || grant.expiresAt.getTime() > now.getTime();
}

/** 正文禁止包含 HTML 标签的正则源码；与 Postgres `$queryRaw` 的 `!~` 兜底保持同源。 */
export const LITERATURE_HTML_TAG_REGEX_SOURCE = '<[A-Za-z!/][^>]*>';

const HTML_TAG_PATTERN = new RegExp(LITERATURE_HTML_TAG_REGEX_SOURCE);

/**
 * 正文在批准时已拒绝 HTML；这里再做一次读取侧兜底，
 * 防止绕过审批工具直接写库的脏数据被公开分发。
 */
export function isSafeMarkdownBody(body: string): boolean {
  if (body.includes('\u0000')) {
    return false;
  }
  return !HTML_TAG_PATTERN.test(body);
}
