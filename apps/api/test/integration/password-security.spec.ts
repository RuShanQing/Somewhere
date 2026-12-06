import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { MAIL_SERVICE } from '../../src/modules/auth/mail/mail.service';
import type { InMemoryMailService } from '../../src/modules/auth/mail/in-memory-mail.service';
import {
  closeTestApp,
  findSessionCookie,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface SessionUserBody {
  id: string;
  nickname: string;
  emailVerified: boolean;
  cityId: string | null;
}

interface ApiErrorBody {
  code: string;
  message: string;
  requestId: string;
  details?: string[];
}

interface MessageBody {
  message: string;
}

const OLD_PASSWORD = 'fictional-passphrase-1';
const NEW_PASSWORD = 'a-new-fictional-passphrase-2';

function extractToken(mailText: string, path: string): string {
  const match = mailText.match(new RegExp(`${path}\\?token=([A-Za-z0-9_-]+)`));
  expect(match, `邮件正文应包含 ${path} 链接`).not.toBeNull();
  return match![1]!;
}

describe('ROLES-P0-04 · 自助密码安全与邮箱归属核验（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let mail: InMemoryMailService;

  beforeAll(async () => {
    app = await startTestApp();
    mail = app.get<InMemoryMailService>(MAIL_SERVICE);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
    mail.clear();
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());
  const prisma = (): PrismaService => app.get(PrismaService);

  async function registerUser(overrides: Parameters<typeof registerPayload>[0] = {}) {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload(overrides))
      .expect(201);
    return { body: response.body as SessionUserBody, cookie: sessionCookiePair(response) };
  }

  it('AC-01 修改密码：原密码错误返回 422，当前会话不受影响，密码未变', async () => {
    const { cookie } = await registerUser();

    const rejected = await server()
      .post('/api/v1/auth/password/change')
      .set('Cookie', cookie)
      .send({ currentPassword: 'wrong-fictional-passphrase', newPassword: NEW_PASSWORD })
      .expect(422);
    const body = rejected.body as ApiErrorBody;
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(body.details?.join(',')).toContain('currentPassword');
    expect(JSON.stringify(body)).not.toContain('wrong-fictional-passphrase');
    expect(findSessionCookie(rejected)).toBeUndefined();

    await server().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
    await server()
      .post('/api/v1/auth/login')
      .send({ email: 'traveler@example.test', password: OLD_PASSWORD })
      .expect(200);
  });

  it('AC-01 修改密码成功：旧密码无法登录、其他会话全部失效、当前会话轮换', async () => {
    const registration = await registerUser();
    const firstCookie = registration.cookie;
    // 第二次登录产生第二个会话（第一个已被顶替），修改密码时两个旧会话都必须失效
    const login = await server()
      .post('/api/v1/auth/login')
      .send({ email: 'traveler@example.test', password: OLD_PASSWORD })
      .expect(200);
    const secondCookie = sessionCookiePair(login);

    const changed = await server()
      .post('/api/v1/auth/password/change')
      .set('Cookie', secondCookie)
      .send({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD })
      .expect(200);
    const changedBody = changed.body as SessionUserBody;
    expect(changedBody.id).toBe(registration.body.id);
    expect(changedBody).not.toHaveProperty('email');
    expect(changedBody).not.toHaveProperty('password');
    expect(changed.text).not.toContain(NEW_PASSWORD);
    expect(changed.text).not.toContain('traveler@example.test');

    const rotatedCookie = sessionCookiePair(changed);
    expect(rotatedCookie).not.toBe(secondCookie);
    expect(rotatedCookie).not.toBe(firstCookie);

    // 旧 Cookie 全部失效，只有轮换后的当前会话可用
    await server().get('/api/v1/auth/me').set('Cookie', firstCookie).expect(401);
    await server().get('/api/v1/auth/me').set('Cookie', secondCookie).expect(401);
    await server().get('/api/v1/auth/me').set('Cookie', rotatedCookie).expect(200);

    const sessions = await prisma().session.findMany();
    expect(sessions.filter((session) => session.revokedAt === null)).toHaveLength(1);

    // 旧密码无法登录，新密码可以
    await server()
      .post('/api/v1/auth/login')
      .send({ email: 'traveler@example.test', password: OLD_PASSWORD })
      .expect(401);
    await server()
      .post('/api/v1/auth/login')
      .send({ email: 'traveler@example.test', password: NEW_PASSWORD })
      .expect(200);

    // 密码仍是 Argon2id 哈希，不落明文
    const user = await prisma().user.findFirstOrThrow();
    expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(user.passwordHash).not.toContain(NEW_PASSWORD);

    // 顶替活动会话写入账号安全通知
    const notifications = await prisma().notification.findMany({
      where: { kind: 'ACCOUNT_SECURITY' },
    });
    expect(notifications.length).toBeGreaterThan(0);
  });

  it('AC-01 新密码不满足 12–256 位返回 422，未登录 / 管理台凭证一律 401', async () => {
    const { cookie } = await registerUser();

    const short = await server()
      .post('/api/v1/auth/password/change')
      .set('Cookie', cookie)
      .send({ currentPassword: OLD_PASSWORD, newPassword: 'short-pass' })
      .expect(422);
    expect((short.body as ApiErrorBody).details?.join(',')).toContain('newPassword');
    expect(JSON.stringify(short.body)).not.toContain('short-pass');

    await server()
      .post('/api/v1/auth/password/change')
      .send({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD })
      .expect(401);

    const { cookie: adminCookie } = await seedAdminSession(app);
    const adminAttempt = await server()
      .post('/api/v1/auth/password/change')
      .set('Cookie', adminCookie)
      .send({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD })
      .expect(401);
    expect((adminAttempt.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
  });

  it('AC-02 忘记密码：已注册与未注册邮箱返回一致 202，只有已注册邮箱收到邮件', async () => {
    await registerUser();

    const registered = await server()
      .post('/api/v1/auth/password/forgot')
      .send({ email: '  TRAVELER@Example.TEST ' })
      .expect(202);
    const unknown = await server()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'nobody@example.test' })
      .expect(202);

    const registeredBody = registered.body as MessageBody;
    const unknownBody = unknown.body as MessageBody;
    expect(registeredBody.message).toBeTruthy();
    expect(unknownBody.message).toBe(registeredBody.message);
    expect(registered.text).not.toContain('traveler@example.test');
    expect(unknown.text).not.toContain('nobody@example.test');

    expect(mail.messages).toHaveLength(1);
    const sent = mail.messages[0]!;
    expect(sent.to).toBe('traveler@example.test');
    const token = extractToken(sent.text, '/auth/reset-password');
    // 响应体绝不泄露明文令牌
    expect(registered.text).not.toContain(token);

    // 服务端只保存 SHA-256 哈希，短有效期
    const rows = await prisma().accountToken.findMany();
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.purpose).toBe('RESET_PASSWORD');
    expect(row.tokenHash).toBe(createHash('sha256').update(token, 'utf8').digest('hex'));
    expect(row.tokenHash).not.toBe(token);
    expect(row.consumedAt).toBeNull();
    const ttlMs = row.expiresAt.getTime() - row.createdAt.getTime();
    expect(ttlMs).toBeGreaterThan(0);
    expect(ttlMs).toBeLessThanOrEqual(30 * 60 * 1000);
  });

  it('AC-02 重置密码：成功吊销全部会话、旧密码失效，令牌不可二次消费', async () => {
    const { cookie } = await registerUser();
    await server()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'traveler@example.test' })
      .expect(202);
    const token = extractToken(mail.messages[0]!.text, '/auth/reset-password');

    const reset = await server()
      .post('/api/v1/auth/password/reset')
      .send({ token, newPassword: NEW_PASSWORD })
      .expect(200);
    expect((reset.body as MessageBody).message).toBeTruthy();
    expect(reset.text).not.toContain(token);

    // 该用户全部活动会话被吊销
    await server().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    const active = await prisma().session.count({ where: { revokedAt: null } });
    expect(active).toBe(0);

    await server()
      .post('/api/v1/auth/login')
      .send({ email: 'traveler@example.test', password: OLD_PASSWORD })
      .expect(401);
    await server()
      .post('/api/v1/auth/login')
      .send({ email: 'traveler@example.test', password: NEW_PASSWORD })
      .expect(200);

    const consumed = await prisma().accountToken.findFirstOrThrow();
    expect(consumed.consumedAt).toBeInstanceOf(Date);

    // 已消费令牌拒绝二次使用
    const replay = await server()
      .post('/api/v1/auth/password/reset')
      .send({ token, newPassword: 'another-fictional-passphrase-3' })
      .expect(400);
    expect((replay.body as ApiErrorBody).code).toBe('ACCOUNT_TOKEN_INVALID');
  });

  it('AC-02 过期与伪造令牌返回一致的 400，新密码过短返回 422', async () => {
    await registerUser();
    await server()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'traveler@example.test' })
      .expect(202);
    const token = extractToken(mail.messages[0]!.text, '/auth/reset-password');

    const short = await server()
      .post('/api/v1/auth/password/reset')
      .send({ token, newPassword: 'short-pass' })
      .expect(422);
    expect((short.body as ApiErrorBody).details?.join(',')).toContain('newPassword');

    await prisma().accountToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expired = await server()
      .post('/api/v1/auth/password/reset')
      .send({ token, newPassword: NEW_PASSWORD })
      .expect(400);
    const forged = await server()
      .post('/api/v1/auth/password/reset')
      .send({ token: 'forged-token-value', newPassword: NEW_PASSWORD })
      .expect(400);
    const expiredBody = expired.body as ApiErrorBody;
    const forgedBody = forged.body as ApiErrorBody;
    expect(expiredBody.code).toBe('ACCOUNT_TOKEN_INVALID');
    expect(forgedBody.code).toBe(expiredBody.code);
    expect(forgedBody.message).toBe(expiredBody.message);

    // 过期令牌未被消费也不能再改密码
    await server()
      .post('/api/v1/auth/login')
      .send({ email: 'traveler@example.test', password: OLD_PASSWORD })
      .expect(200);
  });

  it('邮箱核验：发送需 C 端会话，确认后 emailVerifiedAt 回写且令牌单次消费', async () => {
    const { cookie, body } = await registerUser();

    await server().post('/api/v1/auth/email/verification/send').expect(401);
    const { cookie: adminCookie } = await seedAdminSession(app);
    await server()
      .post('/api/v1/auth/email/verification/send')
      .set('Cookie', adminCookie)
      .expect(401);

    const sent = await server()
      .post('/api/v1/auth/email/verification/send')
      .set('Cookie', cookie)
      .expect(202);
    expect((sent.body as MessageBody).message).toBeTruthy();
    expect(mail.messages).toHaveLength(1);
    expect(mail.messages[0]!.to).toBe('traveler@example.test');
    const token = extractToken(mail.messages[0]!.text, '/auth/verify-email');
    expect(sent.text).not.toContain(token);

    const rows = await prisma().accountToken.findMany({ where: { purpose: 'VERIFY_EMAIL' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toBe(createHash('sha256').update(token, 'utf8').digest('hex'));

    const confirmed = await server()
      .post('/api/v1/auth/email/verification/confirm')
      .send({ token })
      .expect(200);
    expect((confirmed.body as { emailVerified: boolean }).emailVerified).toBe(true);
    expect(confirmed.text).not.toContain(token);

    const me = await server().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
    expect((me.body as SessionUserBody).emailVerified).toBe(true);
    const user = await prisma().user.findFirstOrThrow();
    expect(user.id).toBe(body.id);
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);

    const replay = await server()
      .post('/api/v1/auth/email/verification/confirm')
      .send({ token })
      .expect(400);
    expect((replay.body as ApiErrorBody).code).toBe('ACCOUNT_TOKEN_INVALID');
  });

  it('邮箱已验证后重发不再签发新令牌；过期核验令牌返回 400', async () => {
    const { cookie } = await registerUser();
    await server()
      .post('/api/v1/auth/email/verification/send')
      .set('Cookie', cookie)
      .expect(202);
    const token = extractToken(mail.messages[0]!.text, '/auth/verify-email');
    await server()
      .post('/api/v1/auth/email/verification/confirm')
      .send({ token })
      .expect(200);

    mail.clear();
    const resend = await server()
      .post('/api/v1/auth/email/verification/send')
      .set('Cookie', cookie)
      .expect(202);
    expect((resend.body as MessageBody).message).toBeTruthy();
    expect(mail.messages).toHaveLength(0);
    expect(await prisma().accountToken.count({ where: { purpose: 'VERIFY_EMAIL' } })).toBe(1);

    // 过期核验令牌：另造一条过期行验证拒绝
    const user = await prisma().user.findFirstOrThrow();
    const expiredHash = createHash('sha256').update('expired-verify-token', 'utf8').digest('hex');
    await prisma().accountToken.create({
      data: {
        userId: user.id,
        purpose: 'VERIFY_EMAIL',
        tokenHash: expiredHash,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expired = await server()
      .post('/api/v1/auth/email/verification/confirm')
      .send({ token: 'expired-verify-token' })
      .expect(400);
    expect((expired.body as ApiErrorBody).code).toBe('ACCOUNT_TOKEN_INVALID');
  });

  it('忘记密码按邮箱限流：超过上限返回 429 RATE_LIMITED', async () => {
    const previous = process.env.AUTH_PASSWORD_FORGOT_MAX_PER_IDENTITY;
    process.env.AUTH_PASSWORD_FORGOT_MAX_PER_IDENTITY = '1';
    const limitedApp = await startTestApp();
    try {
      await resetDatabase(limitedApp);
      const limitedServer = request(limitedApp.getHttpServer());
      await limitedServer
        .post('/api/v1/auth/password/forgot')
        .send({ email: 'traveler@example.test' })
        .expect(202);
      const blocked = await limitedServer
        .post('/api/v1/auth/password/forgot')
        .send({ email: 'traveler@example.test' })
        .expect(429);
      expect((blocked.body as ApiErrorBody).code).toBe('RATE_LIMITED');
    } finally {
      await closeTestApp(limitedApp);
      process.env.AUTH_PASSWORD_FORGOT_MAX_PER_IDENTITY = previous;
    }
  });
});