import { describe, expect, it } from 'vitest';
import {
  PLATFORM_ROLES,
  grantedRoles,
  hasRequiredRole,
} from '../../src/common/http/role-permissions';

describe('平台角色与权限蕴含', () => {
  it('角色固定为 USER/MODERATOR/ADMIN，GUEST 不落库', () => {
    expect(PLATFORM_ROLES).toEqual(['USER', 'MODERATOR', 'ADMIN']);
    expect(PLATFORM_ROLES).not.toContain('GUEST');
  });

  it('grantedRoles 按层级展开且包含自身', () => {
    expect(grantedRoles('USER')).toEqual(['USER']);
    expect(grantedRoles('MODERATOR')).toEqual(['USER', 'MODERATOR']);
    expect(grantedRoles('ADMIN')).toEqual(['USER', 'MODERATOR', 'ADMIN']);
    for (const role of PLATFORM_ROLES) {
      expect(grantedRoles(role)).toContain(role);
    }
  });

  it('低角色不能越级获得高角色能力', () => {
    expect(grantedRoles('USER')).not.toContain('MODERATOR');
    expect(grantedRoles('USER')).not.toContain('ADMIN');
    expect(grantedRoles('MODERATOR')).not.toContain('ADMIN');
  });

  it('hasRequiredRole 命中任一要求即通过', () => {
    expect(hasRequiredRole('USER', ['MODERATOR'])).toBe(false);
    expect(hasRequiredRole('USER', ['MODERATOR', 'ADMIN'])).toBe(false);
    expect(hasRequiredRole('MODERATOR', ['MODERATOR'])).toBe(true);
    expect(hasRequiredRole('MODERATOR', ['ADMIN'])).toBe(false);
    expect(hasRequiredRole('ADMIN', ['MODERATOR'])).toBe(true);
    expect(hasRequiredRole('ADMIN', ['ADMIN'])).toBe(true);
  });

  it('无角色要求时放行；无用户时拒绝', () => {
    expect(hasRequiredRole('USER', [])).toBe(true);
    expect(hasRequiredRole(null, ['MODERATOR'])).toBe(false);
    expect(hasRequiredRole(undefined, ['USER'])).toBe(false);
  });
});
