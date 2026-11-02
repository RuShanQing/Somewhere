/**
 * 页头未读红点的显示规则。
 * 0 不显示；超过 99 折叠为 99+，避免数字撑破导航。
 */
export function formatUnreadBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) {
    return '';
  }
  return count > 99 ? '99+' : String(Math.trunc(count));
}
