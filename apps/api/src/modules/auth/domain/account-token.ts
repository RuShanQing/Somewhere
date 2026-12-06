import { createHash, randomBytes } from 'node:crypto';

/** 令牌明文只出现在邮件链接中；服务端与响应体只允许出现 SHA-256 哈希。 */
export function generateAccountToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashAccountToken(token) };
}

export function hashAccountToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}