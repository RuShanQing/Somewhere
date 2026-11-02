import { ApiError } from '../../shared/api/client';

/** 后台错误文案只解释状态，不回显目标用户是否存在之外的细节。 */
export function toFriendlyAdminMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return '登录状态已失效，请重新登录。';
    }
    if (error.status === 403) {
      return '当前账号没有权限执行这个操作。';
    }
    if (error.status === 404) {
      return '没有找到这个用户。';
    }
    if (error.status === 409) {
      return '不能降级最后一名管理员。';
    }
    if (error.status === 422) {
      return '提交的角色不被接受。';
    }
  }
  return '操作没有完成，请稍后再试。';
}

export function roleLabel(role: string): string {
  switch (role) {
    case 'ADMIN':
      return '管理员';
    case 'MODERATOR':
      return '审核员';
    default:
      return '普通用户';
  }
}

export function roleChangeSourceLabel(source: string): string {
  return source === 'SCRIPT' ? '系统脚本' : '后台操作';
}
