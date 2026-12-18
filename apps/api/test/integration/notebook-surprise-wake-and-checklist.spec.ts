import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NotificationService } from '../../src/modules/notification/notification.service';
import { NotebookSurpriseReader } from '../../src/modules/notebook/notebook-surprise-reader.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  sessionCookiePair,
  startTestApp,
  uploadMedia,
} from './helpers';

/**
 * ROLES-P1-05 (U-17) · 隐藏附页到期中性唤醒与合册确认核对清单（真实 PostgreSQL / HTTP 黑盒）。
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

interface ManifestSummaryBody {
  publishedEntryCount: number;
  postcardReferenceCount: number;
  unlockedSurpriseCount: number;
  quarters: Array<{
    quarter: number;
    chapterId: string;
    title: string;
    publishedEntryCount: number;
    postcardReferenceCount: number;
    unlockedSurpriseCount: number;
  }>;
}

interface VolumeDetailBody {
  id: string;
  stage: string;
  lifecycleState: string;
  seal: {
    manifestHash: string;
    canConfirm: boolean;
    confirmedByMe: boolean;
    counterpartConfirmed: boolean;
    sealedAt: string | null;
    manifestSummary: ManifestSummaryBody;
  } | null;
}

interface NotificationItemBody {
  id: string;
  kind: string;
  target: {
    type: string;
    id: string;
    spaceId?: string | null;
    volumeId?: string | null;
  };
  createdAt: string;
  dismissedAt: string | null;
}

const CLOCK = Symbol.for('NOTEBOOK_CLOCK');
const SECRET_MARKER = 'U17_SECRET_BODY_NEVER_LEAK_999';
const SECRET_FILENAME = 'secret-envelope-photo-only.png';
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const OPEN_Q1_AT = new Date('2028-02-15T10:00:00.000Z');
const GRACE_BEFORE_UNLOCK = new Date('2029-01-10T00:00:00.000Z');
const GRACE_AFTER_UNLOCK = new Date('2029-01-20T00:00:00.000Z');
const LOCKED_AFTER_ALL = new Date('2029-02-20T00:00:00.000Z');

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

function secretDoc(text = SECRET_MARKER, mediaId?: string): Record<string, unknown> {
  return doc([
    paragraph(text),
    ...(mediaId ? [{ type: 'imageCard', attrs: { mediaId }, content: [] }] : []),
  ]);
}

function refNode(surpriseId: string): Record<string, unknown> {
  return {
    type: 'surpriseRef',
    attrs: { surpriseId, style: 'ENVELOPE', genericLabel: '一份留给未来的心意' },
    content: [],
  };
}

describe('ROLES-P1-05 · U-17 隐藏附页到期中性唤醒与合册确认核对清单（真实 HTTP 黑盒）', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cityA: string;
  let cityB: string;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    prisma = app.get(PrismaService);
    const cities = await prisma.city.findMany({ take: 2, orderBy: { name: 'asc' } });
    cityA = cities[0]!.id;
    cityB = cities[1]!.id;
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
      throw new Error('服务端时钟未注入');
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
    const owner = await register('u17-owner');
    const partner = await register('u17-partner');
    const stranger = await register('u17-stranger');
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

  const volumePath = (ctx: Ctx): string =>
    `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}`;
  const entriesPath = (ctx: Ctx): string => `${volumePath(ctx)}/entries`;

  async function createEntry(
    ctx: Ctx,
    account: Account,
    title: string,
    text: string,
  ): Promise<{ id: string; revision: number }> {
    const created = await server()
      .post(entriesPath(ctx))
      .set('Cookie', account.cookie)
      .send({ kind: 'DIARY', title, content: doc([paragraph(text)]) })
      .expect(201);
    const body = created.body as { id: string; revision: number };
    return { id: body.id, revision: body.revision };
  }

  async function createSurpriseForEntry(input: {
    ctx: Ctx;
    author: Account;
    entryId: string;
    revision: number;
    localDateTime: string;
    text?: string;
    mediaId?: string;
  }): Promise<{ surpriseId: string }> {
    const created = await server()
      .post(`${entriesPath(input.ctx)}/${input.entryId}/surprises`)
      .set('Cookie', input.author.cookie)
      .send({
        localDateTime: input.localDateTime,
        timezone: 'UTC',
        content: secretDoc(input.text ?? SECRET_MARKER, input.mediaId),
      })
      .expect(201);
    const surpriseId = (created.body as { id: string }).id;
    await server()
      .patch(`${entriesPath(input.ctx)}/${input.entryId}`)
      .set('Cookie', input.author.cookie)
      .send({
        expectedRevision: input.revision,
        content: doc([paragraph('附页占位父页'), refNode(surpriseId)]),
      })
      .expect(200);
    return { surpriseId };
  }

  async function publishEntry(ctx: Ctx, account: Account, entryId: string): Promise<void> {
    await server()
      .post(`${entriesPath(ctx)}/${entryId}/publish`)
      .set('Cookie', account.cookie)
      .send({})
      .expect(200);
  }

  async function seedDeliveredPostcard(senderId: string, receiverId: string): Promise<string> {
    const deliverAt = new Date(Date.now() - 60_000);
    const row = await prisma.postcard.create({
      data: {
        senderId,
        receiverId,
        body: '明信片珍藏正文',
        status: 'DELIVERED',
        originCityId: cityA,
        destinationCityId: cityB,
        sentAt: new Date(deliverAt.getTime() - 86_400_000),
        deliverAt,
        deliveredAt: deliverAt,
      },
      select: { id: true },
    });
    return row.id;
  }

  async function listNotifications(account: Account): Promise<NotificationItemBody[]> {
    const res = await server()
      .get('/api/v1/notifications')
      .set('Cookie', account.cookie)
      .expect(200);
    return (res.body as { items: NotificationItemBody[] }).items;
  }

  async function syncSurprises(): Promise<{ woken: number; sealInvalidated: number }> {
    return app.get(NotificationService).syncUnlockedSurprises();
  }

  it('AC-1/2/3 到期前清单不泄露未到期附页与草稿；到期后仅向接收方写中性通知，并联动失效旧单方合册确认', async () => {
    const ctx = await withClock(OPEN_Q1_AT, () => establish());
    const uploaded = await uploadMedia(app, ctx.owner.cookie, PNG_BYTES, {
      fileName: SECRET_FILENAME,
      contentType: 'image/png',
    }).expect(201);
    const mediaId = (uploaded.body as { mediaId: string }).mediaId;
    expect(mediaId).toBeTruthy();

    // 1) 已发布页 + 隐藏附页（2029-01-15T10:00 UTC 到期）
    const mainEntry = await withClock(OPEN_Q1_AT, async () => {
      const entry = await createEntry(ctx, ctx.owner, '含附页的书页', '正文');
      const { surpriseId } = await createSurpriseForEntry({
        ctx,
        author: ctx.owner,
        entryId: entry.id,
        revision: entry.revision,
        localDateTime: '2029-01-15T10:00',
        mediaId,
      });
      await publishEntry(ctx, ctx.owner, entry.id);
      return { entryId: entry.id, surpriseId };
    });

    // 2) 对方草稿 + 自己草稿 + 已撤回页 + 正常珍藏 + 受限珍藏
    await withClock(OPEN_Q1_AT, async () => {
      await createEntry(ctx, ctx.partner, '对方草稿秘密标题', '对方草稿正文');
      await createEntry(ctx, ctx.owner, '我的草稿', '草稿正文');
      const toWithdraw = await createEntry(ctx, ctx.partner, '稍后撤回的页', '撤回前');
      await publishEntry(ctx, ctx.partner, toWithdraw.id);
      await server()
        .post(`${entriesPath(ctx)}/${toWithdraw.id}/withdraw`)
        .set('Cookie', ctx.partner.cookie)
        .send({})
        .expect(200);
    });

    const normalCard = await seedDeliveredPostcard(ctx.partner.id, ctx.owner.id);
    const restrictedCard = await seedDeliveredPostcard(ctx.owner.id, ctx.partner.id);
    await withClock(OPEN_Q1_AT, async () => {
      await server()
        .post(`${volumePath(ctx)}/postcard-references`)
        .set('Cookie', ctx.owner.cookie)
        .send({ postcardId: normalCard })
        .expect(201);
      await server()
        .post(`${volumePath(ctx)}/postcard-references`)
        .set('Cookie', ctx.owner.cookie)
        .send({ postcardId: restrictedCard })
        .expect(201);
    });
    await prisma.postcard.update({ where: { id: restrictedCard }, data: { status: 'RESTRICTED' } });

    // 到期前（GRACE_BEFORE_UNLOCK）：扫描唤醒 0；清单排除草稿、撤回页、受限珍藏与未到期附页；单方确认旧哈希
    let beforeHash = '';
    await withClock(GRACE_BEFORE_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 0, sealInvalidated: 0 });
      expect(
        (await listNotifications(ctx.partner)).filter(
          (n) => n.kind === 'NOTEBOOK_SURPRISE_UNLOCKED',
        ),
      ).toHaveLength(0);

      const detailRes = await server()
        .get(volumePath(ctx))
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
      const detail = detailRes.body as VolumeDetailBody;
      const beforeDetailText = JSON.stringify(detail);
      expect(beforeDetailText).not.toContain(SECRET_MARKER);
      expect(beforeDetailText).not.toContain(SECRET_FILENAME);
      expect(beforeDetailText).not.toContain('对方草稿秘密标题');
      expect(detail.seal?.manifestSummary.publishedEntryCount).toBe(1);
      expect(detail.seal?.manifestSummary.postcardReferenceCount).toBe(1);
      expect(detail.seal?.manifestSummary.unlockedSurpriseCount).toBe(0);
      const q1 = detail.seal?.manifestSummary.quarters.find((item) => item.quarter === 1);
      expect(q1).toMatchObject({
        quarter: 1,
        publishedEntryCount: 1,
        postcardReferenceCount: 1,
        unlockedSurpriseCount: 0,
      });

      beforeHash = detail.seal!.manifestHash;
      await server()
        .post(`${volumePath(ctx)}/seal-confirmations`)
        .set('Cookie', ctx.partner.cookie)
        .send({ manifestHash: beforeHash })
        .expect(200);
    });

    // 到期后（GRACE_AFTER_UNLOCK）：Worker 同步只向接收方发中性唤醒，同时清除旧单方确认并向双方发 VOLUME_SEAL_INVALIDATED
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 1, sealInvalidated: 2 });

      // 重复扫描幂等：不新增通知；人工清空 notifiedAt 再扫仍受唯一键保护不新增
      expect(await syncSurprises()).toEqual({ woken: 0, sealInvalidated: 0 });
      await prisma.notebookSurprise.update({
        where: { id: mainEntry.surpriseId },
        data: { notifiedAt: null },
      });
      expect(await syncSurprises()).toEqual({ woken: 0, sealInvalidated: 0 });

      const partnerNotices = await listNotifications(ctx.partner);
      const wakeNotices = partnerNotices.filter((n) => n.kind === 'NOTEBOOK_SURPRISE_UNLOCKED');
      expect(wakeNotices).toHaveLength(1);
      expect(wakeNotices[0]?.target).toEqual({
        type: 'NOTEBOOK_ENTRY',
        id: mainEntry.entryId,
        spaceId: ctx.spaceId,
        volumeId: ctx.volumeId,
      });

      // 响应与数据库行严禁出现载荷正文、文件名、秘密标题
      const partnerPayloadText = JSON.stringify(partnerNotices);
      expect(partnerPayloadText).not.toContain(SECRET_MARKER);
      expect(partnerPayloadText).not.toContain(SECRET_FILENAME);
      expect(partnerPayloadText).not.toContain('对方草稿秘密标题');

      const dbNotices = await prisma.notification.findMany({
        where: { kind: 'NOTEBOOK_SURPRISE_UNLOCKED' },
      });
      expect(dbNotices).toHaveLength(1);
      expect(JSON.stringify(dbNotices)).not.toContain(SECRET_MARKER);
      expect(JSON.stringify(dbNotices)).not.toContain(SECRET_FILENAME);

      // 接收方本人可标记已处理
      await server()
        .post(`/api/v1/notifications/${wakeNotices[0]!.id}/dismiss`)
        .set('Cookie', ctx.partner.cookie)
        .expect(200);

      // 作者本人不应收到唤醒通知，但双方都收到 VOLUME_SEAL_INVALIDATED
      const ownerNotices = await listNotifications(ctx.owner);
      expect(ownerNotices.filter((n) => n.kind === 'NOTEBOOK_SURPRISE_UNLOCKED')).toHaveLength(0);
      expect(ownerNotices.filter((n) => n.kind === 'VOLUME_SEAL_INVALIDATED')).toHaveLength(1);
      expect(partnerNotices.filter((n) => n.kind === 'VOLUME_SEAL_INVALIDATED')).toHaveLength(1);

      // 确认核对清单：已到期附页数更新为 1，旧确认已清除，旧哈希提交 409
      const afterRes = await server()
        .get(volumePath(ctx))
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
      const after = afterRes.body as VolumeDetailBody;
      const afterDetailText = JSON.stringify(after);
      expect(afterDetailText).not.toContain(SECRET_MARKER);
      expect(afterDetailText).not.toContain(SECRET_FILENAME);
      expect(afterDetailText).not.toContain('对方草稿秘密标题');
      expect(after.seal?.confirmedByMe).toBe(false);
      expect(after.seal?.counterpartConfirmed).toBe(false);
      expect(after.seal?.manifestHash).not.toBe(beforeHash);
      expect(after.seal?.manifestSummary.unlockedSurpriseCount).toBe(1);
      expect(
        after.seal?.manifestSummary.quarters.find((item) => item.quarter === 1)
          ?.unlockedSurpriseCount,
      ).toBe(1);

      const staleRes = await server()
        .post(`${volumePath(ctx)}/seal-confirmations`)
        .set('Cookie', ctx.owner.cookie)
        .send({ manifestHash: beforeHash })
        .expect(409);
      expect((staleRes.body as { code: string }).code).toBe('SEAL_VERSION_CHANGED');

      // 双方以新哈希完成合册，SEALED 后仍返回准确核对清单
      await server()
        .post(`${volumePath(ctx)}/seal-confirmations`)
        .set('Cookie', ctx.owner.cookie)
        .send({ manifestHash: after.seal!.manifestHash })
        .expect(200);
      await server()
        .post(`${volumePath(ctx)}/seal-confirmations`)
        .set('Cookie', ctx.partner.cookie)
        .send({ manifestHash: after.seal!.manifestHash })
        .expect(200);

      const sealedRes = await server()
        .get(volumePath(ctx))
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
      const sealed = sealedRes.body as VolumeDetailBody;
      expect(sealed.lifecycleState).toBe('SEALED');
      expect(sealed.seal?.manifestSummary.unlockedSurpriseCount).toBe(1);
      expect(sealed.seal?.manifestSummary.publishedEntryCount).toBe(1);
      expect(sealed.seal?.manifestSummary.postcardReferenceCount).toBe(1);
    });

    // 陌生人与管理员越权访问年册详情均拒（404 / 401）
    await server().get(volumePath(ctx)).set('Cookie', ctx.stranger.cookie).expect(404);
    const { cookie: adminCookie } = await seedAdminSession(app);
    await server().get(volumePath(ctx)).set('Cookie', adminCookie).expect(401);
  });

  it('AC-4 守卫矩阵：草稿页/撤回页/已撤销附页/ENDED/封锁/越期满截止点均不唤醒，发布后可恢复唤醒', async () => {
    // 场景 A：草稿页到点不唤醒 → 发布后再扫才唤醒
    const ctxA = await withClock(OPEN_Q1_AT, () => establish());
    const draft = await withClock(OPEN_Q1_AT, async () => {
      const entry = await createEntry(ctxA, ctxA.owner, '先留作草稿', '草稿内容');
      await createSurpriseForEntry({
        ctx: ctxA,
        author: ctxA.owner,
        entryId: entry.id,
        revision: entry.revision,
        localDateTime: '2029-01-15T10:00',
      });
      return entry.id;
    });
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 0, sealInvalidated: 0 });
      expect(
        (await listNotifications(ctxA.partner)).filter(
          (n) => n.kind === 'NOTEBOOK_SURPRISE_UNLOCKED',
        ),
      ).toHaveLength(0);
    });
    await withClock(OPEN_Q1_AT, () => publishEntry(ctxA, ctxA.owner, draft));
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 1, sealInvalidated: 0 });
      expect(
        (await listNotifications(ctxA.partner)).filter(
          (n) => n.kind === 'NOTEBOOK_SURPRISE_UNLOCKED',
        ),
      ).toHaveLength(1);
    });

    // 场景 B：撤回页 + 已撤销附页均不唤醒
    const ctxB = await withClock(OPEN_Q1_AT, () => establish());
    await withClock(OPEN_Q1_AT, async () => {
      const withdrawn = await createEntry(ctxB, ctxB.owner, '待撤回附页宿主', '正文');
      await createSurpriseForEntry({
        ctx: ctxB,
        author: ctxB.owner,
        entryId: withdrawn.id,
        revision: withdrawn.revision,
        localDateTime: '2029-01-15T10:00',
      });
      await publishEntry(ctxB, ctxB.owner, withdrawn.id);
      await server()
        .post(`${entriesPath(ctxB)}/${withdrawn.id}/withdraw`)
        .set('Cookie', ctxB.owner.cookie)
        .send({})
        .expect(200);

      const revokedHost = await createEntry(ctxB, ctxB.owner, '待移除附页宿主', '正文');
      const created = await createSurpriseForEntry({
        ctx: ctxB,
        author: ctxB.owner,
        entryId: revokedHost.id,
        revision: revokedHost.revision,
        localDateTime: '2029-01-15T10:00',
      });
      await server()
        .patch(`${entriesPath(ctxB)}/${revokedHost.id}`)
        .set('Cookie', ctxB.owner.cookie)
        .send({
          expectedRevision: revokedHost.revision + 1,
          content: doc([paragraph(`移除附页 ${created.surpriseId} 后只留普通文本`)]),
        })
        .expect(200);
      await publishEntry(ctxB, ctxB.owner, revokedHost.id);
    });
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 0, sealInvalidated: 0 });
    });

    // 场景 C：ENDED 书房不唤醒
    const ctxC = await withClock(OPEN_Q1_AT, () => establish());
    await withClock(OPEN_Q1_AT, async () => {
      const entry = await createEntry(ctxC, ctxC.owner, '结束书房前的一页', '正文');
      await createSurpriseForEntry({
        ctx: ctxC,
        author: ctxC.owner,
        entryId: entry.id,
        revision: entry.revision,
        localDateTime: '2029-01-15T10:00',
      });
      await publishEntry(ctxC, ctxC.owner, entry.id);
      await server()
        .post(`/api/v1/memories/notebooks/spaces/${ctxC.spaceId}/end`)
        .set('Cookie', ctxC.owner.cookie)
        .send({})
        .expect(200);
    });
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 0, sealInvalidated: 0 });
    });

    // 场景 D：单向封锁不唤醒
    const ctxD = await withClock(OPEN_Q1_AT, () => establish());
    await withClock(OPEN_Q1_AT, async () => {
      const entry = await createEntry(ctxD, ctxD.owner, '封锁前的一页', '正文');
      await createSurpriseForEntry({
        ctx: ctxD,
        author: ctxD.owner,
        entryId: entry.id,
        revision: entry.revision,
        localDateTime: '2029-01-15T10:00',
      });
      await publishEntry(ctxD, ctxD.owner, entry.id);
      await server()
        .post('/api/v1/safety/blocks')
        .set('Cookie', ctxD.partner.cookie)
        .send({ userId: ctxD.owner.id })
        .expect(200);
    });
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 0, sealInvalidated: 0 });
    });

    // 场景 E：FROZEN_UNSEALED 越过整理期截止点（2029-01-31）解锁的附页，在 2029-02-20 既不唤醒也不计入核对清单
    const ctxE = await withClock(OPEN_Q1_AT, () => establish());
    await withClock(OPEN_Q1_AT, async () => {
      const entry = await createEntry(ctxE, ctxE.owner, '越截止点的附页宿主', '正文');
      await createSurpriseForEntry({
        ctx: ctxE,
        author: ctxE.owner,
        entryId: entry.id,
        revision: entry.revision,
        localDateTime: '2029-02-15T10:00',
      });
      await publishEntry(ctxE, ctxE.owner, entry.id);
    });
    await withClock(LOCKED_AFTER_ALL, async () => {
      expect(await syncSurprises()).toEqual({ woken: 0, sealInvalidated: 0 });
      const res = await server()
        .get(volumePath(ctxE))
        .set('Cookie', ctxE.partner.cookie)
        .expect(200);
      const body = res.body as VolumeDetailBody;
      expect(body.lifecycleState).toBe('FROZEN_UNSEALED');
      expect(body.seal?.manifestSummary.publishedEntryCount).toBe(1);
      expect(body.seal?.manifestSummary.unlockedSurpriseCount).toBe(0);
    });
  });

  it('AC-5 P0 防饥饿与 P1/P2 边界：越截止点积压不饿死、封锁解封恢复、已确认新版不误发、死票不误触、多附页与 SEALED/CLOSED 口径、进程级 Worker', async () => {
    // 1) 队列饥饿回归 + 越截止点死记录不阻断后续合法附页唤醒
    const ctxStarve = await withClock(new Date('2025-05-01T00:00:00.000Z'), () => establish());
    const starvationChapter = await prisma.volumeChapter.findFirstOrThrow({
      where: { volumeId: ctxStarve.volumeId, quarter: 1 },
    });
    const deadRows = Array.from({ length: 105 }, (_, index) => {
      const n = String(index).padStart(4, '0');
      const entryId = `aaaaaaaa-0000-4000-8000-00000000${n}`;
      const surpriseId = `bbbbbbbb-0000-4000-8000-00000000${n}`;
      return {
        entry: {
          id: entryId,
          spaceId: ctxStarve.spaceId,
          volumeId: ctxStarve.volumeId,
          chapterId: starvationChapter.id,
          authorId: ctxStarve.owner.id,
          kind: 'DIARY' as const,
          state: 'PUBLISHED' as const,
          title: `死记录-${index}`,
          contentJson: doc([paragraph('正文'), refNode(surpriseId)]) as Prisma.InputJsonObject,
          body: '正文',
          placedAt: new Date('2025-05-02T00:00:00.000Z'),
          placementKey: `dead-${n}`,
          publishedAt: new Date('2025-05-02T00:00:00.000Z'),
        },
        surprise: {
          id: surpriseId,
          spaceId: ctxStarve.spaceId,
          volumeId: ctxStarve.volumeId,
          entryId,
          authorId: ctxStarve.owner.id,
          recipientId: ctxStarve.partner.id,
          // 2025 年册在 2026-01-31 届满，unlockAt 落于 2026-03-01 属越截止点死记录且排在最前
          unlockAt: new Date('2026-03-01T00:00:00.000Z'),
          timezone: 'UTC',
          payloadJson: secretDoc() as Prisma.InputJsonObject,
        },
      };
    });
    await prisma.notebookEntry.createMany({ data: deadRows.map((row) => row.entry) });
    await prisma.notebookSurprise.createMany({ data: deadRows.map((row) => row.surprise) });

    const ctxLive = await withClock(OPEN_Q1_AT, () => establish());
    const liveEntry = await withClock(OPEN_Q1_AT, async () => {
      const entry = await createEntry(ctxLive, ctxLive.owner, '排在后面的合法页', '正文');
      await createSurpriseForEntry({
        ctx: ctxLive,
        author: ctxLive.owner,
        entryId: entry.id,
        revision: entry.revision,
        localDateTime: '2029-01-15T10:00',
      });
      await publishEntry(ctxLive, ctxLive.owner, entry.id);
      return entry.id;
    });
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 1, sealInvalidated: 0 });
      const notices = (await listNotifications(ctxLive.partner)).filter(
        (n) => n.kind === 'NOTEBOOK_SURPRISE_UNLOCKED',
      );
      expect(notices).toHaveLength(1);
      expect(notices[0]?.target).toEqual({
        type: 'NOTEBOOK_ENTRY',
        id: liveEntry,
        spaceId: ctxLive.spaceId,
        volumeId: ctxLive.volumeId,
      });
    });

    // 非成员查询 resolveEntryTargetsForMember 不透出 spaceId / volumeId
    const reader = app.get(NotebookSurpriseReader);
    const resolvedByStranger = await reader.resolveEntryTargetsForMember(ctxLive.stranger.id, [
      liveEntry,
    ]);
    expect(resolvedByStranger.size).toBe(0);

    // 2) 单向封锁阻断唤醒 → 解除封锁后恢复唤醒（封锁期未误置 notifiedAt）；封锁期间 CLOSED_UNSEALED 排除 cutoff 后附页
    const ctxBlock = await withClock(new Date('2026-06-01T00:00:00.000Z'), () => establish());
    await withClock(new Date('2026-06-01T00:00:00.000Z'), async () => {
      const e1 = await createEntry(ctxBlock, ctxBlock.owner, '封锁前到期', '正文');
      await createSurpriseForEntry({
        ctx: ctxBlock,
        author: ctxBlock.owner,
        entryId: e1.id,
        revision: e1.revision,
        localDateTime: '2026-10-01T00:00',
      });
      await publishEntry(ctxBlock, ctxBlock.owner, e1.id);
      const e2 = await createEntry(ctxBlock, ctxBlock.owner, '封锁后才到期', '正文');
      await createSurpriseForEntry({
        ctx: ctxBlock,
        author: ctxBlock.owner,
        entryId: e2.id,
        revision: e2.revision,
        localDateTime: '2026-12-30T00:00',
      });
      await publishEntry(ctxBlock, ctxBlock.owner, e2.id);
    });
    // SafetyService.block 以真实系统时钟写入 blockedAt（2026-12-18），恰好落在 e1（10-01）与 e2（12-30）之间
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', ctxBlock.partner.cookie)
      .send({ userId: ctxBlock.owner.id })
      .expect(200);
    await withClock(new Date('2027-01-05T00:00:00.000Z'), async () => {
      const closedView = (
        await server().get(volumePath(ctxBlock)).set('Cookie', ctxBlock.partner.cookie).expect(200)
      ).body as VolumeDetailBody;
      expect(closedView.lifecycleState).toBe('CLOSED_UNSEALED');
      expect(closedView.seal?.manifestSummary.unlockedSurpriseCount).toBe(1);

      expect(await syncSurprises()).toEqual({ woken: 0, sealInvalidated: 0 });
      await server()
        .delete(`/api/v1/safety/blocks/${ctxBlock.owner.id}`)
        .set('Cookie', ctxBlock.partner.cookie)
        .expect(204);
      // 解封后再次扫描，两枚均被唤醒
      expect(await syncSurprises()).toEqual({ woken: 2, sealInvalidated: 0 });
      expect(
        (await listNotifications(ctxBlock.partner)).filter(
          (n) => n.kind === 'NOTEBOOK_SURPRISE_UNLOCKED',
        ),
      ).toHaveLength(2);
    });

    // 3) 整理期已抢先确认最新版的成员不收误发 VOLUME_SEAL_INVALIDATED；前序编辑残留死票不误触发
    const ctxPre = await withClock(OPEN_Q1_AT, () => establish());
    await withClock(OPEN_Q1_AT, async () => {
      const e = await createEntry(ctxPre, ctxPre.owner, '抢先确认新版页', '正文');
      await createSurpriseForEntry({
        ctx: ctxPre,
        author: ctxPre.owner,
        entryId: e.id,
        revision: e.revision,
        localDateTime: '2029-01-15T10:00',
      });
      await publishEntry(ctxPre, ctxPre.owner, e.id);
    });
    await withClock(GRACE_BEFORE_UNLOCK, async () => {
      const oldDetail = (
        await server().get(volumePath(ctxPre)).set('Cookie', ctxPre.partner.cookie).expect(200)
      ).body as VolumeDetailBody;
      await server()
        .post(`${volumePath(ctxPre)}/seal-confirmations`)
        .set('Cookie', ctxPre.partner.cookie)
        .send({ manifestHash: oldDetail.seal!.manifestHash })
        .expect(200);
    });
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      // owner 先于 Worker 确认了新版 H2
      const newDetail = (
        await server().get(volumePath(ctxPre)).set('Cookie', ctxPre.owner.cookie).expect(200)
      ).body as VolumeDetailBody;
      await server()
        .post(`${volumePath(ctxPre)}/seal-confirmations`)
        .set('Cookie', ctxPre.owner.cookie)
        .send({ manifestHash: newDetail.seal!.manifestHash })
        .expect(200);

      expect(await syncSurprises()).toEqual({ woken: 1, sealInvalidated: 1 });
      // partner 收到失效提醒；已确认最新版的 owner 不收误发提醒，且保留有效确认票
      expect(
        (await listNotifications(ctxPre.partner)).filter(
          (n) => n.kind === 'VOLUME_SEAL_INVALIDATED',
        ),
      ).toHaveLength(1);
      expect(
        (await listNotifications(ctxPre.owner)).filter((n) => n.kind === 'VOLUME_SEAL_INVALIDATED'),
      ).toHaveLength(0);
      const afterPre = (
        await server().get(volumePath(ctxPre)).set('Cookie', ctxPre.owner.cookie).expect(200)
      ).body as VolumeDetailBody;
      expect(afterPre.seal?.confirmedByMe).toBe(true);
      expect(afterPre.seal?.counterpartConfirmed).toBe(false);
    });

    // 前序编辑残留死票（Watcher 保留旧票）不因后续附页解锁误发 VOLUME_SEAL_INVALIDATED
    const ctxDeadTicket = await withClock(OPEN_Q1_AT, () => establish());
    await withClock(OPEN_Q1_AT, async () => {
      const e = await createEntry(ctxDeadTicket, ctxDeadTicket.owner, '含附页宿主', '正文');
      await createSurpriseForEntry({
        ctx: ctxDeadTicket,
        author: ctxDeadTicket.owner,
        entryId: e.id,
        revision: e.revision,
        localDateTime: '2029-01-15T10:00',
      });
      await publishEntry(ctxDeadTicket, ctxDeadTicket.owner, e.id);
    });
    await withClock(GRACE_BEFORE_UNLOCK, async () => {
      const v0 = (
        await server()
          .get(volumePath(ctxDeadTicket))
          .set('Cookie', ctxDeadTicket.partner.cookie)
          .expect(200)
      ).body as VolumeDetailBody;
      await server()
        .post(`${volumePath(ctxDeadTicket)}/seal-confirmations`)
        .set('Cookie', ctxDeadTicket.partner.cookie)
        .send({ manifestHash: v0.seal!.manifestHash })
        .expect(200);
      // owner 发布新页使之前确认变死票（Watcher 通知 partner 1 次）
      const extra = await createEntry(ctxDeadTicket, ctxDeadTicket.owner, '新发布的一页', '正文');
      await publishEntry(ctxDeadTicket, ctxDeadTicket.owner, extra.id);
    });
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 1, sealInvalidated: 0 });
      expect(
        (await listNotifications(ctxDeadTicket.owner)).filter(
          (n) => n.kind === 'VOLUME_SEAL_INVALIDATED',
        ),
      ).toHaveLength(0);
    });

    // 4) 同册两枚附页同时到点（单方确认）仅向双方各发 1 条 VOLUME_SEAL_INVALIDATED；SEALED 后解锁不发失效
    const ctxMulti = await withClock(OPEN_Q1_AT, () => establish());
    await withClock(OPEN_Q1_AT, async () => {
      const e1 = await createEntry(ctxMulti, ctxMulti.owner, '双附页一', '正文');
      await createSurpriseForEntry({
        ctx: ctxMulti,
        author: ctxMulti.owner,
        entryId: e1.id,
        revision: e1.revision,
        localDateTime: '2029-01-15T10:00',
      });
      await publishEntry(ctxMulti, ctxMulti.owner, e1.id);

      const e2 = await createEntry(ctxMulti, ctxMulti.partner, '双附页二', '正文');
      await createSurpriseForEntry({
        ctx: ctxMulti,
        author: ctxMulti.partner,
        entryId: e2.id,
        revision: e2.revision,
        localDateTime: '2029-01-15T11:00',
      });
      await publishEntry(ctxMulti, ctxMulti.partner, e2.id);

      const laterEntry = await createEntry(ctxMulti, ctxMulti.owner, '合册后才解锁', '正文');
      await createSurpriseForEntry({
        ctx: ctxMulti,
        author: ctxMulti.owner,
        entryId: laterEntry.id,
        revision: laterEntry.revision,
        localDateTime: '2029-01-25T10:00',
      });
      await publishEntry(ctxMulti, ctxMulti.owner, laterEntry.id);
    });
    await withClock(GRACE_BEFORE_UNLOCK, async () => {
      const d0 = (
        await server().get(volumePath(ctxMulti)).set('Cookie', ctxMulti.owner.cookie).expect(200)
      ).body as VolumeDetailBody;
      await server()
        .post(`${volumePath(ctxMulti)}/seal-confirmations`)
        .set('Cookie', ctxMulti.owner.cookie)
        .send({ manifestHash: d0.seal!.manifestHash })
        .expect(200);
    });
    let sealedHashAtJan20 = '';
    await withClock(GRACE_AFTER_UNLOCK, async () => {
      expect(await syncSurprises()).toEqual({ woken: 2, sealInvalidated: 2 });
      expect(
        (await listNotifications(ctxMulti.owner)).filter(
          (n) => n.kind === 'VOLUME_SEAL_INVALIDATED',
        ),
      ).toHaveLength(1);
      expect(
        (await listNotifications(ctxMulti.partner)).filter(
          (n) => n.kind === 'VOLUME_SEAL_INVALIDATED',
        ),
      ).toHaveLength(1);

      // 双方确认合册（sealedAt = 2029-01-20），之后 2029-01-25 附页到期不发 VOLUME_SEAL_INVALIDATED 且不改清单/哈希
      const d1 = (
        await server().get(volumePath(ctxMulti)).set('Cookie', ctxMulti.owner.cookie).expect(200)
      ).body as VolumeDetailBody;
      sealedHashAtJan20 = d1.seal!.manifestHash;
      await server()
        .post(`${volumePath(ctxMulti)}/seal-confirmations`)
        .set('Cookie', ctxMulti.owner.cookie)
        .send({ manifestHash: sealedHashAtJan20 })
        .expect(200);
      await server()
        .post(`${volumePath(ctxMulti)}/seal-confirmations`)
        .set('Cookie', ctxMulti.partner.cookie)
        .send({ manifestHash: sealedHashAtJan20 })
        .expect(200);
    });
    await withClock(new Date('2029-01-28T00:00:00.000Z'), async () => {
      expect(await syncSurprises()).toEqual({ woken: 1, sealInvalidated: 0 });
      const d2 = (
        await server().get(volumePath(ctxMulti)).set('Cookie', ctxMulti.partner.cookie).expect(200)
      ).body as VolumeDetailBody;
      expect(d2.seal?.manifestHash).toBe(sealedHashAtJan20);
      expect(d2.seal?.manifestSummary.unlockedSurpriseCount).toBe(2);
    });

    // 5) 进程级 WORKER_RUN_ONCE=1 运行 dist/worker/main.js 真实唤醒
    const workerEntry = resolve(process.cwd(), 'dist/worker/main.js');
    if (existsSync(workerEntry)) {
      const ctxWorker = await establish();
      const entry = await createEntry(ctxWorker, ctxWorker.owner, '真实 Worker 进程页', '正文');
      const { surpriseId } = await createSurpriseForEntry({
        ctx: ctxWorker,
        author: ctxWorker.owner,
        entryId: entry.id,
        revision: entry.revision,
        localDateTime: '2029-01-15T10:00',
      });
      await publishEntry(ctxWorker, ctxWorker.owner, entry.id);
      await prisma.notebookSurprise.update({
        where: { id: surpriseId },
        data: { unlockAt: new Date(Date.now() - 60_000) },
      });
      execFileSync(process.execPath, [workerEntry], {
        cwd: process.cwd(),
        env: { ...process.env, WORKER_RUN_ONCE: '1' },
        stdio: 'pipe',
      });
      const workerNotices = (await listNotifications(ctxWorker.partner)).filter(
        (n) => n.kind === 'NOTEBOOK_SURPRISE_UNLOCKED',
      );
      expect(workerNotices).toHaveLength(1);
    }
  });
});
