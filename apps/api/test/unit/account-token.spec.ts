import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generateAccountToken, hashAccountToken } from '../../src/modules/auth/domain/account-token';
import { InMemoryMailService } from '../../src/modules/auth/mail/in-memory-mail.service';

describe('ROLES-P0-04 账号令牌域', () => {
  it('生成的令牌是 URL 安全的 base64url，且服务端哈希为 SHA-256 hex', () => {
    const { token, tokenHash } = generateAccountToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash).toBe(createHash('sha256').update(token, 'utf8').digest('hex'));
    expect(tokenHash).not.toBe(token);
  });

  it('每次生成的令牌都不同', () => {
    const first = generateAccountToken();
    const second = generateAccountToken();
    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).not.toBe(second.tokenHash);
  });

  it('hashAccountToken 对同一输入稳定、对不同输入不同', () => {
    expect(hashAccountToken('abc')).toBe(hashAccountToken('abc'));
    expect(hashAccountToken('abc')).not.toBe(hashAccountToken('abd'));
  });
});

describe('ROLES-P0-04 可检查内存邮件替身', () => {
  it('发出的邮件可被检查，clear 后清空', async () => {
    const mail = new InMemoryMailService();
    await mail.send({ to: 'traveler@example.test', subject: '测试', text: '正文' });
    expect(mail.messages).toHaveLength(1);
    expect(mail.messages[0]).toMatchObject({ to: 'traveler@example.test', text: '正文' });
    mail.clear();
    expect(mail.messages).toHaveLength(0);
  });
});