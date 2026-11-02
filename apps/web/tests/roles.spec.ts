import { describe, expect, it } from 'vitest';
import { canModerateRole, isAdminRole } from '../src/shared/authz/roles';

describe('前端角色判定', () => {
  it('只有 ADMIN 与 MODERATOR 可以进入审核台', () => {
    expect(canModerateRole('ADMIN')).toBe(true);
    expect(canModerateRole('MODERATOR')).toBe(true);
    expect(canModerateRole('USER')).toBe(false);
  });

  it('未登录或未知角色一律不可审核', () => {
    expect(canModerateRole(null)).toBe(false);
    expect(canModerateRole(undefined)).toBe(false);
    expect(canModerateRole('GUEST')).toBe(false);
    expect(canModerateRole('moderator')).toBe(false);
  });

  it('只有 ADMIN 可以进入用户与角色管理', () => {
    expect(isAdminRole('ADMIN')).toBe(true);
    expect(isAdminRole('MODERATOR')).toBe(false);
    expect(isAdminRole('USER')).toBe(false);
    expect(isAdminRole(null)).toBe(false);
    expect(isAdminRole(undefined)).toBe(false);
    expect(isAdminRole('admin')).toBe(false);
  });
});
