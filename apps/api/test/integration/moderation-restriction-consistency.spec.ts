import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryService } from '../../src/modules/memory/memory.service';
import { closeTestApp, ensureCitiesSeeded, resetDatabase, seedPassage, startTestApp } from './helpers';
import {
  createSafetyFixtures,
  GRACE_2029,
  OPEN_2028,
  SHORT_BODY,
  type Account,
  type ApiErrorBody,
  type SafetyFixtures,
} from './safety-report-fixtures';

/**
 * ROLES-P0-10 · A-03 P0 RESTRICT_POSTCARD 全视图一致性与 30 天证据审计
 * （真实 PostgreSQL / HTTP 黑盒）。U-20 举报追踪与封锁编排见
 * safety-report-tracking-and-block-orchestration.spec.ts。
 */
describe('ROLES-P0-10 · A-03 受限处置全视图一致性（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let f: SafetyFixtures;

  beforeAll(async () => {
    app = await startTestApp();
    f = createSafetyFixtures(app);
    await ensureCitiesSeeded(app);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  it('A-03 裁决后档案占位、详情占位、延迟脱敏通知与 REPORT_RESOLVED；C 端凭据无裁决权', async () => {
    const { sender, receiver, postcardId } = await f.deliveredPair();
    const moderator = await f.makeModerator();
    const reportId = await f.openPostcardReport(receiver, postcardId);

    // AdminAuthGuard：C 端 user_token 一律 401。
    await f
      .server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', receiver.cookie)
      .send({ action: 'RESTRICT_POSTCARD' })
      .expect(401);
    await f.server().get('/api/v1/moderation/reports').set('Cookie', receiver.cookie).expect(401);

    await f.decide(moderator, reportId, 'RESTRICT_POSTCARD').expect(200);

    // U-06：双方按月档案纳入受限占位，详情正文为空。
    const from = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const to = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    for (const [account, direction] of [
      [receiver, 'received'],
      [sender, 'sent'],
    ] as const) {
      const page = await f
        .server()
        .get('/api/v1/postcards/archive')
        .query({ direction, from, to })
        .set('Cookie', account.cookie)
        .expect(200);
      const items = (page.body as { items: Array<{ id: string; status: string }> }).items;
      expect(items.map((item) => item.id)).toEqual([postcardId]);
      expect(items[0]?.status).toBe('RESTRICTED');
      expect(JSON.stringify(page.body)).not.toMatch(/"body"/);

      const detail = await f
        .server()
        .get(`/api/v1/postcards/${postcardId}`)
        .set('Cookie', account.cookie)
        .expect(200);
      expect((detail.body as { status: string; body: string | null }).status).toBe('RESTRICTED');
      expect((detail.body as { body: string | null }).body).toBeNull();
    }

    // U-19：发件人通知脱敏 + 延迟释放（测试环境窗口 0/0，立即可见但字段全脱敏）。
    const restrictedRow = await f.prisma.notification.findFirstOrThrow({
      where: { userId: sender.id, kind: 'POSTCARD_RESTRICTED' },
    });
    expect(restrictedRow.targetType).toBe('SYSTEM');
    expect(restrictedRow.targetId).not.toBe(postcardId);
    expect(restrictedRow.deliverAfter).not.toBeNull();
    expect(restrictedRow.createdAt.toISOString()).toBe(restrictedRow.deliverAfter?.toISOString());
    const senderNotices = await f.notifications(sender);
    expect(senderNotices.map((item) => item.kind)).toEqual(['POSTCARD_RESTRICTED']);
    expect(JSON.stringify(senderNotices)).not.toContain(postcardId);
    expect(JSON.stringify(senderNotices)).not.toContain(receiver.id);

    const receiverNotices = await f.notifications(receiver);
    expect(receiverNotices.map((item) => item.kind)).toEqual(['REPORT_RESOLVED']);
    expect(receiverNotices[0]?.target).toEqual({ type: 'REPORT', id: reportId });
  });

  it('A-03/U-14 裁决受限后双城日记整页隐藏，对端未受限信件不退回重配', async () => {
    const a = await f.register('甲');
    const b = await f.register('乙');
    const city = await f.cityAt(0);
    await f.setCity(a, city.id);
    await f.setCity(b, city.id);
    const seeded = await seedPassage(app, {
      topic: '受限日记的一程',
      participants: [{ userId: a.id }, { userId: b.id }],
    });
    const sendPassageCard = async (sender: Account, payload: Record<string, unknown>) => {
      const draft = await f
        .server()
        .post('/api/v1/postcards/drafts')
        .set('Cookie', sender.cookie)
        .send(payload)
        .expect(201);
      const sent = await f
        .server()
        .post(`/api/v1/postcards/drafts/${(draft.body as { id: string }).id}/send`)
        .set('Cookie', sender.cookie)
        .set('Idempotency-Key', `diary-${(draft.body as { id: string }).id}`)
        .expect(201);
      return (sent.body as { postcardId: string }).postcardId;
    };
    const originalId = await sendPassageCard(a, {
      body: '慢慢寄出的原信。',
      passageId: seeded.id,
    });
    await f.deliver(originalId);
    const replyId = await sendPassageCard(b, {
      body: '慢慢抵达的回信。',
      replyToPostcardId: originalId,
    });
    await f.deliver(replyId);
    expect(await app.get(MemoryService).generateDueDiaries()).toBeGreaterThanOrEqual(1);
    expect(await f.prisma.diaryPage.count()).toBe(1);

    const moderator = await f.makeModerator();
    const reportId = await f.openPostcardReport(b, originalId);
    await f.decide(moderator, reportId, 'RESTRICT_POSTCARD').expect(200);

    for (const account of [a, b]) {
      const list = await f
        .server()
        .get('/api/v1/memories/diaries')
        .set('Cookie', account.cookie)
        .expect(200);
      expect((list.body as { items: unknown[] }).items).toEqual([]);
    }
    const page = await f.prisma.diaryPage.findFirstOrThrow();
    await f
      .server()
      .get(`/api/v1/memories/diaries/${page.id}`)
      .set('Cookie', a.cookie)
      .expect(404);

    // 对端未受限回信保持 DELIVERED，不被退回重配成新页。
    const reply = await f.prisma.postcard.findUniqueOrThrow({ where: { id: replyId } });
    expect(reply.status).toBe('DELIVERED');
    expect(await app.get(MemoryService).generateDueDiaries()).toBe(0);
    expect(await f.prisma.diaryPage.count()).toBe(1);
  });

  it('A-03/U-16 书房珍藏：合册前排除出清单与哈希，合册后保留 sealedManifestHash 与阅读占位', async () => {
    interface Ctx {
      owner: Account;
      partner: Account;
      spaceId: string;
      volumeId: string;
    }
    const ctx = await f.withClock(OPEN_2028, async (): Promise<Ctx> => {
      const owner = await f.register('书房主');
      const partner = await f.register('书房伴');
      const created = await f
        .server()
        .post('/api/v1/memories/notebooks/spaces')
        .set('Cookie', owner.cookie)
        .send({ partnerId: partner.id })
        .expect(201);
      const space = created.body as { id: string; invitation: { id: string } };
      await f
        .server()
        .post(`/api/v1/memories/notebooks/invitations/${space.invitation.id}/accept`)
        .set('Cookie', partner.cookie)
        .expect(200);
      const volume = await f
        .server()
        .post(`/api/v1/memories/notebooks/spaces/${space.id}/volumes`)
        .set('Cookie', owner.cookie)
        .send({})
        .expect(201);
      return {
        owner,
        partner,
        spaceId: space.id,
        volumeId: (volume.body as { id: string }).id,
      };
    });

    const cities = await f.prisma.city.findMany({ take: 2, orderBy: { name: 'asc' } });
    const seedDelivered = async (senderId: string, receiverId: string): Promise<string> => {
      const deliverAt = new Date(Date.now() - 60_000);
      const row = await f.prisma.postcard.create({
        data: {
          senderId,
          receiverId,
          body: SHORT_BODY,
          status: 'DELIVERED',
          originCityId: cities[0]!.id,
          destinationCityId: cities[1]!.id,
          sentAt: new Date(deliverAt.getTime() - 86_400_000),
          deliverAt,
          deliveredAt: deliverAt,
        },
        select: { id: true },
      });
      return row.id;
    };
    const first = await seedDelivered(ctx.partner.id, ctx.owner.id);
    const second = await seedDelivered(ctx.owner.id, ctx.partner.id);
    const moderator = await f.makeModerator();

    const volumePath = `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}`;
    const sealHash = async (): Promise<string> => {
      const response = await f
        .server()
        .get(volumePath)
        .set('Cookie', ctx.owner.cookie)
        .expect(200);
      return (response.body as { seal: { manifestHash: string } }).seal.manifestHash;
    };
    const treasure = (account: Account, postcardId: string) =>
      f
        .server()
        .post(`${volumePath}/postcard-references`)
        .set('Cookie', account.cookie)
        .send({ postcardId });
    const confirmSeal = (account: Account, manifestHash: string) =>
      f
        .server()
        .post(`${volumePath}/seal-confirmations`)
        .set('Cookie', account.cookie)
        .send({ manifestHash });

    await f.withClock(GRACE_2029, async () => {
      const emptyHash = await sealHash();
      await treasure(ctx.owner, first).expect(201);
      expect(await sealHash()).not.toBe(emptyHash);

      // 合册前经真实裁决端点受限：清单与哈希回到不含该引用的版本。
      const firstReport = await f.openPostcardReport(ctx.owner, first);
      await f.decide(moderator, firstReport, 'RESTRICT_POSTCARD').expect(200);
      expect(await sealHash()).toBe(emptyHash);

      // 用第二封信合册；合册后再受限不改写 sealedManifestHash。
      await treasure(ctx.owner, second).expect(201);
      const sealManifestHash = await sealHash();
      await confirmSeal(ctx.owner, sealManifestHash).expect(200);
      await confirmSeal(ctx.partner, sealManifestHash).expect(200);
      const secondReport = await f.openPostcardReport(ctx.partner, second);
      await f.decide(moderator, secondReport, 'RESTRICT_POSTCARD').expect(200);

      const volume = await f.prisma.annualVolume.findUniqueOrThrow({
        where: { id: ctx.volumeId },
      });
      expect(volume.sealedManifestHash).toBe(sealManifestHash);
      const list = await f
        .server()
        .get(`${volumePath}/entries`)
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
      const body = list.body as {
        postcardReferences: Array<{ available: boolean; body: string | null }>;
        pageOrder: Array<{ kind: string }>;
      };
      expect(body.postcardReferences.every((ref) => !ref.available && ref.body === null)).toBe(
        true,
      );
      expect(body.pageOrder.filter((item) => item.kind === 'POSTCARD_REF')).toHaveLength(2);
    });
  });

  it('A-03 证据 30 天过期 410；每次查阅只追加审计且 viewCount 递增', async () => {
    const { receiver, postcardId } = await f.deliveredPair();
    const moderator = await f.makeModerator();
    const reportId = await f.openPostcardReport(receiver, postcardId);
    const evidencePath = `/api/v1/moderation/reports/${reportId}/evidence`;

    const first = await f.server().get(evidencePath).set('Cookie', moderator.cookie).expect(200);
    expect((first.body as { viewCount: number }).viewCount).toBe(1);
    const second = await f.server().get(evidencePath).set('Cookie', moderator.cookie).expect(200);
    expect((second.body as { viewCount: number }).viewCount).toBe(2);

    const evidence = await f.prisma.reportEvidence.findUniqueOrThrow({ where: { reportId } });
    const accesses = await f.prisma.reportEvidenceAccess.findMany({
      where: { evidenceId: evidence.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(accesses).toHaveLength(2);
    expect(accesses.every((row) => row.actorId === moderator.id)).toBe(true);

    await f.prisma.reportEvidence.update({
      where: { reportId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expired = await f
      .server()
      .get(evidencePath)
      .set('Cookie', moderator.cookie)
      .expect(410);
    expect((expired.body as ApiErrorBody).code).toBe('EVIDENCE_EXPIRED');
    expect(JSON.stringify(expired.body)).not.toContain(SHORT_BODY);

    // 过期读取不追加审计，也不递增 viewCount。
    expect(
      await f.prisma.reportEvidenceAccess.count({ where: { evidenceId: evidence.id } }),
    ).toBe(2);
    const after = await f.prisma.reportEvidence.findUniqueOrThrow({ where: { reportId } });
    expect(after.viewCount).toBe(2);
  });
});