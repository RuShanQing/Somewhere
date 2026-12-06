import { describe, expect, it } from 'vitest';
import { signSessionJwt, verifySessionJwt, type SessionJwtPayload } from '../../src/modules/auth/domain/jwt';

const USER_SECRET = 'user-domain-secret-for-unit-tests';
const ADMIN_SECRET = 'admin-domain-secret-for-unit-tests';

function payload(overrides: Partial<SessionJwtPayload> = {}): SessionJwtPayload {
  return {
    sub: '0b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f',
    jti: '1b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f',
    iat: 1_000_000,
    exp: 2_000_000,
    ...overrides,
  };
}

describe('HS256 会话 JWT', () => {
  it('签名后可用同一 Secret 验回原始载荷', () => {
    const token = signSessionJwt(payload(), USER_SECRET);
    expect(verifySessionJwt(token, USER_SECRET, 1_500_000)).toEqual(payload());
  });

  it('跨认证域 Secret 验签失败（四重隔离的令牌维度）', () => {
    const userToken = signSessionJwt(payload(), USER_SECRET);
    const adminToken = signSessionJwt(payload(), ADMIN_SECRET);
    expect(verifySessionJwt(userToken, ADMIN_SECRET, 1_500_000)).toBeNull();
    expect(verifySessionJwt(adminToken, USER_SECRET, 1_500_000)).toBeNull();
  });

  it('过期令牌拒绝；exp 恰好等于当前秒也拒绝', () => {
    const token = signSessionJwt(payload({ exp: 2_000_000 }), USER_SECRET);
    expect(verifySessionJwt(token, USER_SECRET, 2_000_000)).toBeNull();
    expect(verifySessionJwt(token, USER_SECRET, 2_000_001)).toBeNull();
  });

  it('篡改载荷后验签失败', () => {
    const token = signSessionJwt(payload(), USER_SECRET);
    const [header, body, sig] = token.split('.');
    const tampered = JSON.parse(Buffer.from(body ?? '', 'base64url').toString('utf8'));
    tampered.sub = '2b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f';
    const forgedBody = Buffer.from(JSON.stringify(tampered), 'utf8').toString('base64url');
    expect(verifySessionJwt(`${header}.${forgedBody}.${sig}`, USER_SECRET, 1_500_000)).toBeNull();
  });

  it('拒绝非 HS256 头（算法混淆）与结构非法输入', () => {
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' }), 'utf8').toString(
      'base64url',
    );
    const body = Buffer.from(JSON.stringify(payload()), 'utf8').toString('base64url');
    expect(verifySessionJwt(`${noneHeader}.${body}.`, USER_SECRET, 1_500_000)).toBeNull();
    expect(verifySessionJwt('', USER_SECRET)).toBeNull();
    expect(verifySessionJwt('not-a-jwt', USER_SECRET)).toBeNull();
    expect(verifySessionJwt('a.b', USER_SECRET)).toBeNull();
    expect(verifySessionJwt('a.b.c.d', USER_SECRET)).toBeNull();
  });

  it('缺少 sub / jti 或时间字段非整数时拒绝', () => {
    const token = signSessionJwt(payload(), USER_SECRET);
    const [header, , sig] = token.split('.');
    for (const bad of [
      { ...payload(), sub: '' },
      { ...payload(), jti: '' },
      { ...payload(), exp: 1.5 },
      { sub: payload().sub, iat: 1, exp: 2 },
    ]) {
      const body = Buffer.from(JSON.stringify(bad), 'utf8').toString('base64url');
      // 重新签名保证只测载荷校验，而不是签名校验
      const forged = signSessionJwt(bad as SessionJwtPayload, USER_SECRET);
      expect(verifySessionJwt(forged, USER_SECRET, 1)).toBeNull();
      expect(verifySessionJwt(`${header}.${body}.${sig}`, USER_SECRET, 1)).toBeNull();
    }
  });
});