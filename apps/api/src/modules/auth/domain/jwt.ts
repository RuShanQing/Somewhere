import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * 最小 HS256 JWT（RFC 7519）实现：只支持本仓库需要的 sub / jti / iat / exp。
 * 前后台使用不同 Secret 签名，跨域令牌在本域验签必然失败（ADR 0015）。
 * 不引入第三方依赖；拒绝任何非 HS256 的 alg，防算法混淆。
 */
export interface SessionJwtPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'utf8').toString(
  'base64url',
);

function signature(data: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(data).digest();
}

export function signSessionJwt(payload: SessionJwtPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const data = `${HEADER}.${body}`;
  return `${data}.${signature(data, secret).toString('base64url')}`;
}

/** 验签失败、结构非法或已过期一律返回 null，不向调用方暴露失败原因。 */
export function verifySessionJwt(
  token: string,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): SessionJwtPayload | null {
  if (typeof token !== 'string' || token.length === 0 || token.length > 4096) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== HEADER) {
    return null;
  }
  const expected = signature(`${parts[0]}.${parts[1]}`, secret);
  let presented: Buffer;
  try {
    presented = Buffer.from(parts[2] ?? '', 'base64url');
  } catch {
    return null;
  }
  if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) {
    return null;
  }
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(parts[1] ?? '', 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const candidate = payload as Record<string, unknown>;
  if (
    typeof candidate.sub !== 'string' ||
    candidate.sub.length === 0 ||
    typeof candidate.jti !== 'string' ||
    candidate.jti.length === 0 ||
    typeof candidate.iat !== 'number' ||
    typeof candidate.exp !== 'number' ||
    !Number.isInteger(candidate.iat) ||
    !Number.isInteger(candidate.exp)
  ) {
    return null;
  }
  if (candidate.exp <= nowSeconds) {
    return null;
  }
  return {
    sub: candidate.sub,
    jti: candidate.jti,
    iat: candidate.iat,
    exp: candidate.exp,
  };
}