import { describe, expect, it } from 'vitest';
import { isAdminRole, isSuperAdmin } from '../src/shared/authz/roles';

describe('管理台细分角色判定', () => {
  it('SUPER_ADMIN 与 CONTENT_MODERATOR 都是管理员，可进入审核台', () => {
    expect(isAdminRole('SUPER_ADMIN')).toBe(true);
    expect(isAdminRole('CONTENT_MODERATOR')).toBe(true);
  });

  it('旧的 USER/ADMIN 单表角色不再是管理员', () => {
    expect(isAdminRole('ADMIN')).toBe(false);
    expect(isAdminRole('USER')).toBe(false);
    expect(isAdminRole('MODERATOR')).toBe(false);
  });

  it('未登录或未知角色一律不是管理员', () => {
    expect(isAdminRole(null)).toBe(false);
    expect(isAdminRole(undefined)).toBe(false);
    expect(isAdminRole('GUEST')).toBe(false);
    expect(isAdminRole('super_admin')).toBe(false);
  });

  it('只有 SUPER_ADMIN 可以管理管理员账号', () => {
    expect(isSuperAdmin('SUPER_ADMIN')).toBe(true);
    expect(isSuperAdmin('CONTENT_MODERATOR')).toBe(false);
    expect(isSuperAdmin('ADMIN')).toBe(false);
    expect(isSuperAdmin(null)).toBe(false);
    expect(isSuperAdmin(undefined)).toBe(false);
  });
});