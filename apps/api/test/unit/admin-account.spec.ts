import { describe, expect, it } from 'vitest';
import {
  decideAdminAccountChange,
  isDeactivation,
  isDowngrade,
  type AdminAccountChangeInput,
} from '../../src/modules/admin/domain/admin-account';

const ACTOR = '00000000-0000-4000-8000-000000000001';
const TARGET = '00000000-0000-4000-8000-000000000002';

function input(overrides: Partial<AdminAccountChangeInput> = {}): AdminAccountChangeInput {
  return {
    actorId: ACTOR,
    targetId: TARGET,
    targetExists: true,
    currentRole: 'CONTENT_MODERATOR',
    nextRole: 'CONTENT_MODERATOR',
    currentActive: true,
    nextActive: true,
    activeSuperAdminCount: 2,
    ...overrides,
  };
}

describe('管理员账号池变更判定（ROLE-06.2）', () => {
  it('目标不存在优先返回 TARGET_MISSING', () => {
    expect(decideAdminAccountChange(input({ targetExists: false }))).toEqual({
      kind: 'BLOCKED',
      reason: 'TARGET_MISSING',
    });
  });

  it('不能停用或降级自己，且自改判定先于幂等', () => {
    expect(
      decideAdminAccountChange(
        input({
          actorId: TARGET,
          targetId: TARGET,
          currentRole: 'SUPER_ADMIN',
          nextRole: 'CONTENT_MODERATOR',
        }),
      ),
    ).toEqual({ kind: 'BLOCKED', reason: 'SELF' });
    expect(
      decideAdminAccountChange(
        input({ actorId: TARGET, targetId: TARGET, nextActive: false }),
      ),
    ).toEqual({ kind: 'BLOCKED', reason: 'SELF' });
    // 对自己提交完全相同状态：不是危险自改，走幂等
    expect(decideAdminAccountChange(input({ actorId: TARGET, targetId: TARGET }))).toEqual({
      kind: 'NOOP',
    });
  });

  it('重复提交相同角色与状态是幂等 NOOP', () => {
    expect(decideAdminAccountChange(input())).toEqual({ kind: 'NOOP' });
    expect(
      decideAdminAccountChange(
        input({ currentRole: 'SUPER_ADMIN', nextRole: 'SUPER_ADMIN', currentActive: false, nextActive: false }),
      ),
    ).toEqual({ kind: 'NOOP' });
  });

  it('最后一名启用的 SUPER_ADMIN 不可降级或停用', () => {
    expect(
      decideAdminAccountChange(
        input({
          currentRole: 'SUPER_ADMIN',
          nextRole: 'CONTENT_MODERATOR',
          activeSuperAdminCount: 1,
        }),
      ),
    ).toEqual({ kind: 'BLOCKED', reason: 'LAST_SUPER_ADMIN' });
    expect(
      decideAdminAccountChange(
        input({ currentRole: 'SUPER_ADMIN', nextActive: false, activeSuperAdminCount: 1 }),
      ),
    ).toEqual({ kind: 'BLOCKED', reason: 'LAST_SUPER_ADMIN' });
  });

  it('已停用的 SUPER_ADMIN 不占保护名额；还有同伴时允许降级 / 停用', () => {
    expect(
      decideAdminAccountChange(
        input({
          currentRole: 'SUPER_ADMIN',
          currentActive: false,
          nextRole: 'CONTENT_MODERATOR',
          activeSuperAdminCount: 1,
        }),
      ),
    ).toEqual({ kind: 'APPLY' });
    expect(
      decideAdminAccountChange(
        input({ currentRole: 'SUPER_ADMIN', nextActive: false, activeSuperAdminCount: 2 }),
      ),
    ).toEqual({ kind: 'APPLY' });
  });

  it('升级与启用不受最后一名规则限制', () => {
    expect(
      decideAdminAccountChange(input({ nextRole: 'SUPER_ADMIN', activeSuperAdminCount: 1 })),
    ).toEqual({ kind: 'APPLY' });
    expect(
      decideAdminAccountChange(
        input({ currentRole: 'SUPER_ADMIN', currentActive: false, nextActive: true, activeSuperAdminCount: 0 }),
      ),
    ).toEqual({ kind: 'APPLY' });
  });

  it('isDowngrade / isDeactivation 只识别真实方向', () => {
    expect(isDowngrade('SUPER_ADMIN', 'CONTENT_MODERATOR')).toBe(true);
    expect(isDowngrade('CONTENT_MODERATOR', 'SUPER_ADMIN')).toBe(false);
    expect(isDowngrade('SUPER_ADMIN', 'SUPER_ADMIN')).toBe(false);
    expect(isDeactivation(true, false)).toBe(true);
    expect(isDeactivation(false, true)).toBe(false);
    expect(isDeactivation(true, true)).toBe(false);
  });
});