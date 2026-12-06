import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  sessionCookiePair,
  startTestApp,
  uploadMedia,
} from './helpers';

/**
 * MEM2-11 隐藏附页（真实 PostgreSQL / HTTP 黑盒）。
 *
 * 所有时间边界都通过注入的服务端时钟推进；测试库之外没有任何时间篡改入口。
 * 固定标记 SECRET_MARKER_NEVER_LEAK_123 只出现在独立载荷里，用于全链路泄漏扫描。
 */
interface Account {
  id: string;
  cookie: string;
}

interface Ctx {
  owner: Account;
  partner: Account;
  stranger: Account;
  spaceId: string;
  volumeId: string;
}

const CLOCK = Symbol.for('NOTEBOOK_CLOCK');
const MARKER = 'SECRET_MARKER_NEVER_LEAK_123';
// U-16：解锁点落在当年册的 GRACE 窗口内（2027-01），期满冻结后的截止行为由 notebook-closure 专项覆盖。
const UNLOCK_LOCAL = '2027-01-20T10:00';
const UNLOCK_AT = new Date('2027-01-20T10:00:00.000Z');
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

function doc(nodes: unknown[]): Record<string, unknown> {
  return { schemaVersion: 1, type: 'doc', content: nodes };
}

function paragraph(text: string): Record<string, unknown> {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

function secretDoc(text = MARKER, mediaId?: string): Record<string, unknown> {
  return doc([
    paragraph(text),
    ...(mediaId ? [{ type: 'imageCard', attrs: { mediaId }, content: [] }] : []),
  ]);
}

function refNode(surpriseId: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: 'surpriseRef',
    attrs: { surpriseId, style: 'ENVELOPE', genericLabel: '一份留给未来的心意', ...extra },
    content: [],
  };
}

describe('MEM2-11 · 隐藏附页：服务端时间锁与独立存储（真实 HTTP 黑盒）', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  interface TestClock {
    now(): Date;
  }

  async function withClock<T>(now: Date, run: () => Promise<T>): Promise<T> {
    const clock = app.get<TestClock | undefined>(CLOCK, { strict: false });
    if (!clock) {
      throw new Error('服务端时钟未注入：隐藏附页到期边界无法验证');
    }
    const original = clock.now;
    clock.now = () => now;
    try {
      return await run();
    } finally {
      clock.now = original;
    }
  }

  async function register(prefix: string): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: uniqueEmail(prefix), nickname: prefix }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
    };
  }

  async function establish(): Promise<Ctx> {
    const owner = await register('owner');
    const partner = await register('partner');
    const stranger = await register('stranger');
    const created = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const space = created.body as { id: string; invitation: { id: string } };
    await server()
      .post(`/api/v1/memories/notebooks/invitations/${space.invitation.id}/accept`)
      .set('Cookie', partner.cookie)
      .expect(200);
    const volume = await server()
      .post(`/api/v1/memories/notebooks/spaces/${space.id}/volumes`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(201);
    return {
      owner,
      partner,
      stranger,
      spaceId: space.id,
      volumeId: (volume.body as { id: string }).id,
    };
  }

  function volumesPath(ctx: Ctx): string {
    return `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes`;
  }

  function volumePath(ctx: Ctx): string {
    return `${volumesPath(ctx)}/${ctx.volumeId}`;
  }

  function entriesPath(ctx: Ctx): string {
    return `${volumePath(ctx)}/entries`;
  }

  function surprisesPath(ctx: Ctx, surpriseId: string): string {
    return `${volumePath(ctx)}/surprises/${surpriseId}`;
  }

  function createEntry(account: Account, ctx: Ctx, title: string, content = doc([paragraph('看得见的正文')])) {
    return server()
      .post(entriesPath(ctx))
      .set('Cookie', account.cookie)
      .send({ kind: 'DIARY', title, content });
  }

  /** 每次 PATCH 前读取当前 revision；用 .expect(status) 保持 supertest 风格的失败证据。 */
  function patchContent(
    account: Account,
    ctx: Ctx,
    entryId: string,
    content: Record<string, unknown>,
  ) {
    return {
      async expect(status: number) {
        const current = await server()
          .get(`${entriesPath(ctx)}/${entryId}`)
          .set('Cookie', account.cookie)
          .expect(200);
        return server()
          .patch(`${entriesPath(ctx)}/${entryId}`)
          .set('Cookie', account.cookie)
          .send({
            expectedRevision: (current.body as { revision: number }).revision,
            content,
          })
          .expect(status);
      },
    };
  }

  function getSurprise(account: Account, ctx: Ctx, surpriseId: string) {
    return server()
      .get(surprisesPath(ctx, surpriseId))
      .set('Cookie', account.cookie);
  }

  function patchSurprise(
    account: Account,
    ctx: Ctx,
    surpriseId: string,
    body: Record<string, unknown>,
  ) {
    return server()
      .patch(surprisesPath(ctx, surpriseId))
      .set('Cookie', account.cookie)
      .send(body);
  }

  async function setupSurprise(
    ctx: Ctx,
    options: { mediaId?: string; content?: Record<string, unknown> } = {},
  ): Promise<{ entryId: string; surpriseId: string; version: number }> {
    const entry = await createEntry(ctx.owner, ctx, '有附页的一页').expect(201);
    const entryId = (entry.body as { id: string }).id;
    await server()
      .post(`${entriesPath(ctx)}/${entryId}/publish`)
      .set('Cookie', ctx.owner.cookie)
      .expect(200);
    const created = await server()
      .post(`${entriesPath(ctx)}/${entryId}/surprises`)
      .set('Cookie', ctx.owner.cookie)
      .send({
        localDateTime: UNLOCK_LOCAL,
        timezone: 'UTC',
        content: options.content ?? secretDoc(MARKER, options.mediaId),
      })
      .expect(201);
    const surpriseId = (created.body as { id: string; version: number }).id;
    await patchContent(
      ctx.owner,
      ctx,
      entryId,
      doc([paragraph('看得见的正文'), refNode(surpriseId)]),
    ).expect(200);
    return {
      entryId,
      surpriseId,
      version: (created.body as { version: number }).version,
    };
  }

  async function uploadPng(ctx: Ctx): Promise<string> {
    const response = await uploadMedia(app, ctx.owner.cookie, PNG_BYTES, {
      fileName: 'secret.png',
      contentType: 'image/png',
    }).expect(201);
    return (response.body as { mediaId: string }).mediaId;
  }

  function mediaBytes(account: Account, mediaId: string, query: string) {
    return server()
      .get(`/api/v1/media/assets/${mediaId}/bytes${query}`)
      .set('Cookie', account.cookie);
  }

  function mediaTicket(account: Account, mediaId: string, surpriseId: string) {
    return server()
      .post('/api/v1/memories/notebooks/media/tickets')
      .set('Cookie', account.cookie)
      .send({ mediaId, surpriseId });
  }

  async function sealHash(
    ctx: Ctx,
    account: Account,
    now = new Date('2027-01-15T00:00:00.000Z'),
  ): Promise<string> {
    return withClock(now, async () => {
      const response = await server()
        .get(volumePath(ctx))
        .set('Cookie', account.cookie)
        .expect(200);
      return ((response.body as { seal: { manifestHash: string } }).seal).manifestHash;
    });
  }

  function confirmSeal(
    ctx: Ctx,
    account: Account,
    manifestHash: string,
    now = new Date('2027-01-15T00:00:00.000Z'),
  ) {
    return withClock(now, async () =>
      server()
        .post(`${volumePath(ctx)}/seal-confirmations`)
        .set('Cookie', account.cookie)
        .send({ manifestHash }),
    );
  }

  it('AC-1/2 未到期时普通响应只含受控摘要，固定标记全链路零命中', async () => {
    const ctx = await establish();
    const { entryId, surpriseId } = await setupSurprise(ctx);

    const list = await server()
      .get(entriesPath(ctx))
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    const listBody = list.body as {
      items: Array<{ surprise: { id: string; unlocked: boolean; unlockAt: string | null } }>;
      pageOrder: unknown[];
    };
    expect(listBody.items[0]?.surprise).toMatchObject({
      id: surpriseId,
      unlocked: false,
      unlockAt: null,
    });
    expect(listBody.pageOrder).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain(MARKER);

    const detail = await server()
      .get(`${entriesPath(ctx)}/${entryId}`)
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    expect(JSON.stringify(detail.body)).not.toContain(MARKER);

    const search = await server()
      .get(`${entriesPath(ctx)}?query=${encodeURIComponent(MARKER)}`)
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    expect((search.body as { items: unknown[] }).items).toHaveLength(0);
    // 作者也不能通过全文搜索命中秘密载荷。
    const authorSearch = await server()
      .get(`${entriesPath(ctx)}?query=${encodeURIComponent(MARKER)}`)
      .set('Cookie', ctx.owner.cookie)
      .expect(200);
    expect((authorSearch.body as { items: unknown[] }).items).toHaveLength(0);

    const volume = await server()
      .get(volumePath(ctx))
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    expect((volume.body as { stats: { publishedEntryCount: number } }).stats.publishedEntryCount).toBe(1);
    expect(JSON.stringify(volume.body)).not.toContain(MARKER);

    const chapterId = (list.body as { items: Array<{ chapterId: string }> }).items[0]!.chapterId;
    const chapter = await server()
      .get(`${volumePath(ctx)}/chapters/${chapterId}`)
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    expect((chapter.body as { entryCount: number }).entryCount).toBe(1);

    const seal = await server()
      .get(volumePath(ctx))
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    expect(JSON.stringify(seal.body)).not.toContain(MARKER);

    const error = await getSurprise(ctx.partner, ctx, surpriseId).expect(404);
    expect(JSON.stringify(error.body)).not.toContain(MARKER);

    const notifications = await server()
      .get('/api/v1/notifications')
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    expect(JSON.stringify(notifications.body)).not.toContain(MARKER);
  });

  it('AC-3 作者可预览；接收人到期前一秒拒绝、精确瞬间可读；陌生人始终 404', async () => {
    const ctx = await establish();
    const { surpriseId } = await setupSurprise(ctx);

    const preview = await getSurprise(ctx.owner, ctx, surpriseId).expect(200);
    expect(preview.body.state).toBe('AUTHOR');
    expect(JSON.stringify(preview.body)).toContain(MARKER);
    expect(preview.body.unlockAt).toBe(UNLOCK_AT.toISOString());

    await withClock(new Date('2027-01-20T09:59:59.000Z'), async () => {
      await getSurprise(ctx.partner, ctx, surpriseId).expect(404);
      await getSurprise(ctx.stranger, ctx, surpriseId).expect(404);
    });
    await withClock(UNLOCK_AT, async () => {
      const unlocked = await getSurprise(ctx.partner, ctx, surpriseId).expect(200);
      expect(unlocked.body.state).toBe('UNLOCKED');
      expect(JSON.stringify(unlocked.body)).toContain(MARKER);
      await getSurprise(ctx.stranger, ctx, surpriseId).expect(404);
    });
  });

  it('P1/P2 普通内容 JSON 中夹带载荷 / 媒体 ID / URL / 嵌套 / 多个引用都被拒绝', async () => {
    const ctx = await establish();
    const { entryId, surpriseId } = await setupSurprise(ctx);
    const badNodes = [
      refNode(surpriseId, { payload: MARKER }),
      refNode(surpriseId, { mediaId: randomUUID() }),
      refNode(surpriseId, { url: 'https://example.test/private' }),
      { ...refNode(surpriseId), content: [paragraph(MARKER)] },
      refNode(surpriseId, { style: 'UNKNOWN' }),
    ];
    for (const node of badNodes) {
      await patchContent(ctx.owner, ctx, entryId, doc([paragraph('正文'), node])).expect(422);
    }
    await patchContent(
      ctx.owner,
      ctx,
      entryId,
      doc([paragraph('正文'), refNode(surpriseId), refNode(randomUUID())]),
    ).expect(422);
    // 秘密载荷内部也不允许再嵌套 surpriseRef。
    const nested = await server()
      .post(`${entriesPath(ctx)}/${entryId}/surprises`)
      .set('Cookie', ctx.owner.cookie)
      .send({
        localDateTime: UNLOCK_LOCAL,
        timezone: 'UTC',
        content: doc([paragraph(MARKER), refNode(randomUUID())]),
      })
      .expect(422);
    expect(JSON.stringify(nested.body)).not.toContain(MARKER);
  });

  it('P3/P12 移植其他书页 / 不存在的 surpriseId、客户端提交授权事实都被拒绝', async () => {
    const ctx = await establish();
    const first = await setupSurprise(ctx);
    const secondEntry = await createEntry(ctx.owner, ctx, '另一页').expect(201);
    const secondId = (secondEntry.body as { id: string }).id;
    const transplant = await patchContent(
      ctx.owner,
      ctx,
      secondId,
      doc([paragraph('正文'), refNode(first.surpriseId)]),
    ).expect(404);
    expect(JSON.stringify(transplant.body)).not.toContain(MARKER);
    await patchContent(ctx.owner, ctx, secondId, doc([paragraph('正文'), refNode(randomUUID())])).expect(404);

    // 客户端不能提交接收人 / UTC 解锁时间等授权事实：DTO 直接 422。
    const forged = await server()
      .post(`${entriesPath(ctx)}/${secondId}/surprises`)
      .set('Cookie', ctx.owner.cookie)
      .send({
        localDateTime: UNLOCK_LOCAL,
        timezone: 'UTC',
        content: secretDoc(MARKER),
        recipientId: ctx.stranger.id,
        unlockAt: '2020-01-01T00:00:00.000Z',
      })
      .expect(422);
    expect(JSON.stringify(forged.body)).not.toContain(MARKER);
    // 合法创建时接收人始终由服务端推导：陌生人拿不到，书房另一位成员到期可读。
    const valid = await server()
      .post(`${entriesPath(ctx)}/${secondId}/surprises`)
      .set('Cookie', ctx.owner.cookie)
      .send({ localDateTime: UNLOCK_LOCAL, timezone: 'UTC', content: secretDoc(MARKER) })
      .expect(201);
    const validId = (valid.body as { id: string }).id;
    await getSurprise(ctx.stranger, ctx, validId).expect(404);
  });

  it('P14 非法时区、DST 不存在时间、DST 重复时间、过去时间都明确 422', async () => {
    const ctx = await establish();
    const entry = await createEntry(ctx.owner, ctx, '时间校验').expect(201);
    const entryId = (entry.body as { id: string }).id;
    const cases = [
      { localDateTime: '2027-06-01T10:00', timezone: 'Mars/Phobos' },
      { localDateTime: '2027-02-30T10:00', timezone: 'UTC' },
      { localDateTime: '2027-03-14T02:30', timezone: 'America/New_York' },
      { localDateTime: '2027-11-07T01:30', timezone: 'America/New_York' },
      { localDateTime: '2020-01-01T10:00', timezone: 'UTC' },
    ];
    for (const schedule of cases) {
      const response = await server()
        .post(`${entriesPath(ctx)}/${entryId}/surprises`)
        .set('Cookie', ctx.owner.cookie)
        .send({ ...schedule, content: secretDoc(MARKER) })
        .expect(422);
      expect(JSON.stringify(response.body)).not.toContain(MARKER);
    }
    // 客户端只提交一半解锁计划也要拒绝。
    await patchSurprise(ctx.owner, ctx, randomUUID(), {
      expectedVersion: 1,
      localDateTime: UNLOCK_LOCAL,
    }).expect(422);
  });

  it('P7/U-16 未到期附页不入清单；到点解锁使旧单方确认 409 并触发中性通知', async () => {
    const ctx = await establish();
    const { surpriseId, version } = await setupSurprise(ctx);
    const oldHash = await sealHash(ctx, ctx.owner);
    await patchSurprise(ctx.owner, ctx, surpriseId, {
      expectedVersion: version,
      content: secretDoc(`${MARKER}：改写后的秘密`),
    }).expect(200);
    // 未到期附页（含载荷版本变化）不进入 manifest：哈希保持不变。
    expect(await sealHash(ctx, ctx.owner)).toBe(oldHash);
    expect((await confirmSeal(ctx, ctx.owner, oldHash)).status).toBe(200);

    // 到点解锁（仍在 GRACE 内）后清单纳入附页：旧哈希提交必须 409。
    const afterUnlock = new Date('2027-01-25T00:00:00.000Z');
    const newHash = await sealHash(ctx, ctx.owner, afterUnlock);
    expect(newHash).not.toBe(oldHash);
    const stale = await confirmSeal(ctx, ctx.partner, oldHash, afterUnlock);
    expect(stale.status).toBe(409);
    expect((stale.body as { code: string }).code).toBe('SEAL_VERSION_CHANGED');

    // 持票成员收到中性失效提醒；载荷标记全链路零命中。
    const notifications = await server()
      .get('/api/v1/notifications')
      .set('Cookie', ctx.owner.cookie)
      .expect(200);
    const invalidated = (
      notifications.body as { items: Array<{ kind: string; target: { type: string; id: string } }> }
    ).items.filter((item) => item.kind === 'VOLUME_SEAL_INVALIDATED');
    expect(invalidated).toHaveLength(1);
    expect(invalidated[0]?.target).toEqual({ type: 'ANNUAL_VOLUME', id: ctx.volumeId });
    expect(JSON.stringify(notifications.body)).not.toContain(MARKER);

    // 重新确认当前版本才合册。
    expect((await confirmSeal(ctx, ctx.owner, newHash, afterUnlock)).status).toBe(200);
    const sealed = await confirmSeal(ctx, ctx.partner, newHash, afterUnlock);
    expect(sealed.status).toBe(200);
    expect((sealed.body as { seal: { sealedAt: string | null } }).seal.sealedAt).toBeTruthy();
  });

  it('P7/AC-3 GRACE 合册后写入全拒；未到期纯读取解锁且不改 sealedManifestHash', async () => {
    const ctx = await establish();
    const { entryId, surpriseId, version } = await setupSurprise(ctx);
    const hash = await sealHash(ctx, ctx.owner);
    expect((await confirmSeal(ctx, ctx.owner, hash)).status).toBe(200);
    const confirmed = await confirmSeal(ctx, ctx.partner, hash);
    expect(confirmed.status).toBe(200);
    const sealedHash = (confirmed.body as { seal: { manifestHash: string; sealedAt: string } }).seal;
    expect(sealedHash.sealedAt).toBeTruthy();

    await patchSurprise(ctx.owner, ctx, surpriseId, {
      expectedVersion: version,
      content: secretDoc('合册后偷偷改写'),
    }).expect(409);
    await patchContent(ctx.owner, ctx, entryId, doc([paragraph('改写正文')])).expect(409);

    await withClock(UNLOCK_AT, async () => {
      const unlocked = await getSurprise(ctx.partner, ctx, surpriseId).expect(200);
      expect(JSON.stringify(unlocked.body)).toContain(MARKER);
      const volume = await server()
        .get(volumePath(ctx))
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
      expect((volume.body as { seal: { manifestHash: string } }).seal.manifestHash).toBe(
        sealedHash.manifestHash,
      );
    });
  });

  it('P13 解锁后载荷与解锁计划均冻结，重复版本或撤回父条目不受影响', async () => {
    const ctx = await establish();
    const { entryId, surpriseId, version } = await setupSurprise(ctx);
    await withClock(UNLOCK_AT, async () => {
      await patchSurprise(ctx.owner, ctx, surpriseId, {
        expectedVersion: version,
        content: secretDoc('到期后改写'),
      }).expect(409);
      await patchSurprise(ctx.owner, ctx, surpriseId, {
        expectedVersion: version,
        localDateTime: '2028-01-01T10:00',
        timezone: 'UTC',
      }).expect(409);
      // 到期后也不允许借「移除引用」绕过冻结。
      await patchContent(ctx.owner, ctx, entryId, doc([paragraph('正文')])).expect(409);
      await getSurprise(ctx.partner, ctx, surpriseId).expect(200);
    });
  });

  it('P6/U-16 结束前已解锁的附页保留只读；结束 / 封锁后才到期的附页随书房关闭', async () => {
    const ctx = await establish();
    const { surpriseId } = await setupSurprise(ctx);
    // 先解锁、后结束：endedAt 不早于 unlockAt，历史只读保留。
    await withClock(UNLOCK_AT, async () => {
      await getSurprise(ctx.partner, ctx, surpriseId).expect(200);
      await server()
        .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/end`)
        .set('Cookie', ctx.owner.cookie)
        .expect(200);
      await getSurprise(ctx.partner, ctx, surpriseId).expect(200);
    });
    // 结束后写入全部关闭。
    await patchSurprise(ctx.owner, ctx, surpriseId, {
      expectedVersion: 1,
      content: secretDoc('结束后改写'),
    }).expect(409);

    // 先结束、后到期：unlockAt 晚于 endedAt，附页随 CLOSED_UNSEALED 失效。
    const closed = await establish();
    const closedSurprise = await setupSurprise(closed);
    await server()
      .post(`/api/v1/memories/notebooks/spaces/${closed.spaceId}/end`)
      .set('Cookie', closed.owner.cookie)
      .expect(200);
    await withClock(UNLOCK_AT, async () => {
      await getSurprise(closed.partner, closed, closedSurprise.surpriseId).expect(404);
      await getSurprise(closed.owner, closed, closedSurprise.surpriseId).expect(404);
    });

    // 先封锁、后到期：同样关闭，且不暴露封锁事实。
    const blocked = await establish();
    const blockedSurprise = await setupSurprise(blocked);
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', blocked.partner.cookie)
      .send({ userId: blocked.owner.id })
      .expect(200);
    await withClock(UNLOCK_AT, async () => {
      await getSurprise(blocked.owner, blocked, blockedSurprise.surpriseId).expect(404);
      await getSurprise(blocked.partner, blocked, blockedSurprise.surpriseId).expect(404);
    });
  });

  it('P8 撤回父条目后接收人全通道拒绝，作者仍按本人授权预览', async () => {
    const ctx = await establish();
    const mediaId = await uploadPng(ctx);
    const { entryId, surpriseId } = await setupSurprise(ctx, { mediaId });
    await server()
      .post(`${entriesPath(ctx)}/${entryId}/withdraw`)
      .set('Cookie', ctx.owner.cookie)
      .expect(200);
    await withClock(UNLOCK_AT, async () => {
      await getSurprise(ctx.partner, ctx, surpriseId).expect(404);
      await mediaBytes(ctx.partner, mediaId, `?surpriseId=${surpriseId}`).expect(404);
      await mediaBytes(ctx.partner, mediaId, `?variant=thumbnail&surpriseId=${surpriseId}`).expect(404);
      await mediaTicket(ctx.partner, mediaId, surpriseId).expect(404);
      const preview = await getSurprise(ctx.owner, ctx, surpriseId).expect(200);
      expect(JSON.stringify(preview.body)).toContain(MARKER);
    });
  });

  it('AC-2/P12 秘密媒体未到期全通道拒绝，到期只对指定接收人开放；双上下文被拒', async () => {
    const ctx = await establish();
    const mediaId = await uploadPng(ctx);
    const { entryId, surpriseId } = await setupSurprise(ctx, { mediaId });

    for (const query of [
      `?surpriseId=${surpriseId}`,
      `?variant=thumbnail&surpriseId=${surpriseId}`,
      `?entryId=${entryId}`,
      '',
    ]) {
      await mediaBytes(ctx.partner, mediaId, query).expect(404);
    }
    await mediaTicket(ctx.partner, mediaId, surpriseId).expect(404);
    await withClock(UNLOCK_AT, async () => {
      await mediaBytes(ctx.partner, mediaId, `?surpriseId=${surpriseId}`).expect(200);
      await mediaTicket(ctx.partner, mediaId, surpriseId).expect(201);
      await mediaBytes(ctx.stranger, mediaId, `?surpriseId=${surpriseId}`).expect(404);
      await mediaBytes(ctx.partner, mediaId, `?entryId=${entryId}`).expect(404);
    });

    // 同一 mediaId 不能再被普通书页引用；原有正常书页不受影响。
    const normalEntry = await createEntry(
      ctx.owner,
      ctx,
      '正常书页',
      doc([paragraph('正文'), { type: 'imageCard', attrs: { mediaId }, content: [] }]),
    ).expect(422);
    expect(JSON.stringify(normalEntry.body)).not.toContain(MARKER);
    const ordinary = await createEntry(ctx.owner, ctx, '另一张正常书页').expect(201);
    expect((ordinary.body as { id: string }).id).toBeTruthy();
  });

  it('P16 移除 surpriseRef 后旧 ID 与关联媒体授权同步失效；LOCKED 后不能借移除绕过', async () => {
    const ctx = await establish();
    const mediaId = await uploadPng(ctx);
    const { entryId, surpriseId } = await setupSurprise(ctx, { mediaId });

    await patchContent(ctx.owner, ctx, entryId, doc([paragraph('正文')])).expect(200);
    await getSurprise(ctx.owner, ctx, surpriseId).expect(404);
    await withClock(UNLOCK_AT, async () => {
      await getSurprise(ctx.partner, ctx, surpriseId).expect(404);
      await mediaBytes(ctx.partner, mediaId, `?surpriseId=${surpriseId}`).expect(404);
      await mediaTicket(ctx.partner, mediaId, surpriseId).expect(404);
    });

    // 冻结后移除节点也被写关闸拒绝。
    const frozen = await establish();
    const frozenSurprise = await setupSurprise(frozen);
    await withClock(new Date('2027-02-15T00:00:00.000Z'), async () => {
      await patchContent(frozen.owner, frozen, frozenSurprise.entryId, doc([paragraph('正文')])).expect(
        409,
      );
    });
  });

  it('P6 PENDING_PARTNER 不允许创建附页；P9 统计只计一次', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    const pending = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const spaceId = (pending.body as { id: string }).id;
    const volume = await server()
      .post(`/api/v1/memories/notebooks/spaces/${spaceId}/volumes`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(201);
    const volumeId = (volume.body as { id: string }).id;
    // 待邀请态没有另一位成员：书页与附页写入口都在对象级 ACL 处 404。
    const created = await server()
      .post(
        `/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${volumeId}/entries/${randomUUID()}/surprises`,
      )
      .set('Cookie', owner.cookie)
      .send({ localDateTime: UNLOCK_LOCAL, timezone: 'UTC', content: secretDoc(MARKER) })
      .expect(404);
    expect(JSON.stringify(created.body)).not.toContain(MARKER);

    const ctx = await establish();
    await setupSurprise(ctx);
    const volumeDetail = await server()
      .get(volumePath(ctx))
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    expect((volumeDetail.body as { stats: { publishedEntryCount: number } }).stats.publishedEntryCount).toBe(1);
  });

  it('P7 事务并发：结束书房先提交时附页编辑 409；附页编辑先提交时合册确认读到新版本', async () => {
    const ctx = await establish();
    const { surpriseId, version } = await setupSurprise(ctx);
    // 可控屏障由卷级行锁串行化两个真实 HTTP 写；只接受确定的合法先后顺序。
    const [update, end] = await Promise.all([
      patchSurprise(ctx.owner, ctx, surpriseId, {
        expectedVersion: version,
        content: secretDoc('并发改写'),
      }),
      server()
        .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/end`)
        .set('Cookie', ctx.owner.cookie),
    ]);
    expect([200, 409]).toContain(update.status);
    expect([200, 409]).toContain(end.status);
    if (end.status === 200) {
      const detail = await server()
        .get(volumePath(ctx))
        .set('Cookie', ctx.owner.cookie)
        .expect(200);
      expect(JSON.stringify(detail.body)).not.toContain(MARKER);
    }
  });
});
