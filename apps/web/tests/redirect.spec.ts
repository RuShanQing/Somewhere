import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTHENTICATED_PATH,
  resolvePostAuthTarget,
  safeAuthIntent,
  safeAuthQuery,
  safeRedirectTarget,
} from '../src/app/redirect';

describe('登录后的回跳目标', () => {
  it('没有提供目标时回到邮局', () => {
    expect(safeRedirectTarget(undefined)).toBe(DEFAULT_AUTHENTICATED_PATH);
    expect(safeRedirectTarget(null)).toBe(DEFAULT_AUTHENTICATED_PATH);
  });

  it('接受站内绝对路径并保留查询串', () => {
    expect(safeRedirectTarget('/memories')).toBe('/memories');
    expect(safeRedirectTarget('/passages?tab=archived')).toBe('/passages?tab=archived');
  });

  it.each([
    'https://evil.example/phish',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '/auth/login',
    '/auth/register?redirect=/memories',
    'memories',
  ])('拒绝不安全或循环的目标 %j', (target) => {
    expect(safeRedirectTarget(target)).toBe(DEFAULT_AUTHENTICATED_PATH);
  });

  it('拒绝超长与包含控制字符的目标', () => {
    expect(safeRedirectTarget(`/${'a'.repeat(600)}`)).toBe(DEFAULT_AUTHENTICATED_PATH);
    expect(safeRedirectTarget('/memories\nLocation: https://evil.example')).toBe(DEFAULT_AUTHENTICATED_PATH);
  });
});

describe('操作意图白名单 safeAuthIntent', () => {
  it('只接受 invite 与 report', () => {
    expect(safeAuthIntent('invite')).toBe('invite');
    expect(safeAuthIntent('report')).toBe('report');
  });

  it.each([undefined, null, '', 'INVITE', 'Report', 'evil', 42, ['invite'], { intent: 'invite' }])(
    '拒绝非法意图 %j',
    (value) => {
      expect(safeAuthIntent(value)).toBeNull();
    },
  );
});

describe('认证页透传参数 safeAuthQuery', () => {
  it('合法非默认 redirect 保留 redirect 与校验后的 intent', () => {
    expect(safeAuthQuery('/discover/stories/s1', 'invite')).toEqual({
      redirect: '/discover/stories/s1',
      intent: 'invite',
    });
    expect(safeAuthQuery('/discover/stories/s1', 'evil')).toEqual({
      redirect: '/discover/stories/s1',
    });
    expect(safeAuthQuery('/memories')).toEqual({ redirect: '/memories' });
  });

  it('redirect 缺失、被拒绝或回退默认值时同时省略 redirect 与 intent', () => {
    expect(safeAuthQuery(undefined, 'invite')).toEqual({});
    expect(safeAuthQuery('https://evil.example/phish', 'report')).toEqual({});
    expect(safeAuthQuery('/auth/login', 'invite')).toEqual({});
    expect(safeAuthQuery(DEFAULT_AUTHENTICATED_PATH, 'invite')).toEqual({});
  });
});

describe('认证后回跳目标 resolvePostAuthTarget', () => {
  it('合法意图安全并入目标查询串', () => {
    expect(resolvePostAuthTarget('/discover/stories/s1', 'invite')).toBe(
      '/discover/stories/s1?intent=invite',
    );
    expect(resolvePostAuthTarget('/discover/stories/s1', 'report')).toBe(
      '/discover/stories/s1?intent=report',
    );
  });

  it('保留已有查询参数与 #hash', () => {
    expect(resolvePostAuthTarget('/discover/stories/s1?tab=meta', 'report')).toBe(
      '/discover/stories/s1?tab=meta&intent=report',
    );
    expect(resolvePostAuthTarget('/discover/stories/s1#top', 'invite')).toBe(
      '/discover/stories/s1?intent=invite#top',
    );
    expect(resolvePostAuthTarget('/discover/stories/s1?tab=meta#top', 'invite')).toBe(
      '/discover/stories/s1?tab=meta&intent=invite#top',
    );
  });

  it('目标已带 intent 时不重复拼接', () => {
    const target = resolvePostAuthTarget('/discover/stories/s1?intent=report', 'invite');
    expect(target).toBe('/discover/stories/s1?intent=report');
    expect(target.match(/intent=/g)).toHaveLength(1);
  });

  it('非法外部 redirect 的 intent 绝不挂到默认邮局路径上', () => {
    expect(resolvePostAuthTarget('https://evil.example/phish', 'invite')).toBe(
      DEFAULT_AUTHENTICATED_PATH,
    );
    expect(resolvePostAuthTarget(undefined, 'report')).toBe(DEFAULT_AUTHENTICATED_PATH);
    expect(resolvePostAuthTarget(DEFAULT_AUTHENTICATED_PATH, 'invite')).toBe(
      DEFAULT_AUTHENTICATED_PATH,
    );
  });

  it('非法 intent 被丢弃，目标原样返回', () => {
    expect(resolvePostAuthTarget('/discover/stories/s1', 'evil')).toBe('/discover/stories/s1');
    expect(resolvePostAuthTarget('/discover/stories/s1?tab=meta', null)).toBe(
      '/discover/stories/s1?tab=meta',
    );
  });
});
