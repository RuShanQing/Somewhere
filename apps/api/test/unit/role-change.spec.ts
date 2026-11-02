import { describe, expect, it } from 'vitest';
import {
  decodeAdminCursor,
  decideRoleChange,
  encodeAdminCursor,
  parseAdminUserQuery,
} from '../../src/modules/auth/domain/role-change';

const ACTOR = '0b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f';
const TARGET = '1c7b4c2f-3ce5-4b6a-8b3d-3b4f5d6e7f80';

describe('管理员角色变更决策', () => {
  const base = {
    actorId: ACTOR,
    targetId: TARGET,
    targetExists: true,
    currentRole: 'USER' as const,
    nextRole: 'MODERATOR' as const,
    adminCount: 2,
  };

  it('目标不存在时拒绝', () => {
    expect(decideRoleChange({ ...base, targetExists: false })).toEqual({
      kind: 'BLOCKED',
      reason: 'TARGET_MISSING',
    });
  });

  it('自改优先于幂等判定', () => {
    expect(
      decideRoleChange({
        ...base,
        actorId: TARGET,
        targetId: TARGET,
        currentRole: 'ADMIN',
        nextRole: 'ADMIN',
      }),
    ).toEqual({ kind: 'BLOCKED', reason: 'SELF' });
  });

  it('同角色返回幂等', () => {
    expect(decideRoleChange({ ...base, currentRole: 'MODERATOR', nextRole: 'MODERATOR' })).toEqual({
      kind: 'NOOP',
    });
  });

  it('最后一名管理员不能被降级', () => {
    expect(
      decideRoleChange({ ...base, currentRole: 'ADMIN', nextRole: 'USER', adminCount: 1 }),
    ).toEqual({ kind: 'BLOCKED', reason: 'LAST_ADMIN' });
  });

  it('还有其他管理员时允许降级', () => {
    expect(
      decideRoleChange({ ...base, currentRole: 'ADMIN', nextRole: 'USER', adminCount: 2 }),
    ).toEqual({ kind: 'APPLY' });
  });

  it('允许把普通用户提升为 ADMIN', () => {
    expect(decideRoleChange({ ...base, currentRole: 'USER', nextRole: 'ADMIN' })).toEqual({
      kind: 'APPLY',
    });
  });
});

describe('管理员用户查找语义', () => {
  it('缺省或空白查询进入浏览模式', () => {
    expect(parseAdminUserQuery(undefined)).toEqual({ mode: 'BROWSE' });
    expect(parseAdminUserQuery('')).toEqual({ mode: 'BROWSE' });
    expect(parseAdminUserQuery('   ')).toEqual({ mode: 'BROWSE' });
  });

  it('合法 UUID 按 id 精确查找', () => {
    expect(parseAdminUserQuery(TARGET)).toEqual({ mode: 'ID', id: TARGET });
    expect(parseAdminUserQuery(`  ${TARGET}  `)).toEqual({ mode: 'ID', id: TARGET });
  });

  it('其他输入按昵称包含匹配，并去掉首尾空白', () => {
    expect(parseAdminUserQuery(' 海边 ')).toEqual({ mode: 'NICKNAME', value: '海边' });
    expect(parseAdminUserQuery('not-a-uuid')).toEqual({
      mode: 'NICKNAME',
      value: 'not-a-uuid',
    });
  });
});

describe('管理员列表游标', () => {
  it('编解码可往返', () => {
    const at = new Date('2026-11-02T08:30:00.000Z');
    const cursor = { at, id: TARGET };
    expect(decodeAdminCursor(encodeAdminCursor(cursor))).toEqual(cursor);
  });

  it('非法游标返回 null，由服务层转 422', () => {
    expect(decodeAdminCursor(undefined)).toBeNull();
    expect(decodeAdminCursor('')).toBeNull();
    expect(decodeAdminCursor('not-base64')).toBeNull();
    expect(
      decodeAdminCursor(Buffer.from(`not-a-date|${TARGET}`, 'utf8').toString('base64url')),
    ).toBeNull();
    expect(
      decodeAdminCursor(Buffer.from(`2026-11-02T08:30:00.000Z|not-uuid`, 'utf8').toString('base64url')),
    ).toBeNull();
  });
});
