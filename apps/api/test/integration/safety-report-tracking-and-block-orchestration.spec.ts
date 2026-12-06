import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NotificationService } from '../../src/modules/notification/notification.service';
import { PostcardDeliveryService } from '../../src/modules/postcard/postcard-delivery.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  resetDatabase,
  seedAdminSession,
  seedPassage,
  startTestApp,
} from './helpers';
import {
  createSafetyFixtures,
  DEMO_RECIPIENT_EMAIL,
  doc,
  GRACE_2029,
  GRACE_2031,
  MY_REPORT_KEYS,
  OPEN_2028,
  OPEN_2030,
  paragraph,
  type Account,
  type ApiErrorBody,
  type SafetyFixtures,
} from './safety-report-fixtures';

/**
 * ROLES-P0-10 · U-20 举报状态追踪 + 单向封锁全链路防探测编排（真实 PostgreSQL / HTTP 黑盒）。
 * A-03 受限一致性见 moderation-restriction-consistency.spec.ts。
 */
describe('ROLES-P0-10 · 举报追踪与封锁编排（真实 PostgreSQL）', () => {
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

  interface SpaceCtx {
    spaceId: string;
    sealedVolumeId: string;
    openVolumeId: string;
  }
  const volumePath = (ctx: SpaceCtx, volumeId: string): string =>
    `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${volumeId}`;
  async function sealHash(ctx: SpaceCtx, volumeId: string, account: Account): Promise<string> {
    const response = await f
      .server()
      .get(volumePath(ctx, volumeId))
      .set('Cookie', account.cookie)
      .expect(200);
    return (response.body as { seal: { manifestHash: string } }).seal.manifestHash;
  }
  function confirmSeal(account: Account, ctx: SpaceCtx, volumeId: string, manifestHash: string) {
    return f
      .server()
      .post(`${volumePath(ctx, volumeId)}/seal-confirmations`)
      .set('Cookie', account.cookie)
      .send({ manifestHash });
  }
  /** 书房：2028 年册双签合册；2030 年册未合册（供单方确认与封锁清理断言）。 */
  async function establishTwoVolumeSpace(owner: Account, partner: Account): Promise<SpaceCtx> {
    const base = await f.withClock(OPEN_2028, async () => {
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
      return { spaceId: space.id, sealedVolumeId: (volume.body as { id: string }).id };
    });
    const ctx: SpaceCtx = { ...base, openVolumeId: '' };
    await f.withClock(GRACE_2029, async () => {
      const hash = await sealHash(ctx, ctx.sealedVolumeId, owner);
      await confirmSeal(owner, ctx, ctx.sealedVolumeId, hash).expect(200);
      await confirmSeal(partner, ctx, ctx.sealedVolumeId, hash).expect(200);
    });
    ctx.openVolumeId = await f.withClock(OPEN_2030, async () => {
      const volume = await f
        .server()
        .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes`)
        .set('Cookie', owner.cookie)
        .send({})
        .expect(201);
      return (volume.body as { id: string }).id;
    });
    return ctx;
  }
  const countConfirmations = (volumeId: string): Promise<number> =>
    f.prisma.volumeSealConfirmation.count({ where: { volumeId } });

  it('U-20 STORY 与 POSTCARD 举报全周期：OPEN → DISMISSED/ACTIONED，严格白名单字段与倒序', async () => {
    const city = await f.cityAt(0);
    const author = await f.register('故事作者');
    await f.setCity(author, city.id);
    const storyId = await f.publishStory(author, city.id, '被举报的灯塔故事');
    const { sender, receiver, postcardId } = await f.deliveredPair();
    const moderator = await f.makeModerator();

    const storyReport = await f
      .server()
      .post('/api/v1/safety/reports')
      .set('Cookie', receiver.cookie)
      .send({ targetType: 'STORY', targetId: storyId, reason: 'PRIVACY', details: '含精确位置' })
      .expect(201);
    const storyReportId = (storyReport.body as { id: string }).id;
    const postcardReportId = await f.openPostcardReport(receiver, postcardId);
    // 固定时间差，保证倒序断言确定性。
    await f.prisma.report.update({
      where: { id: storyReportId },
      data: { createdAt: new Date(Date.now() - 3_600_000) },
    });

    const open = await f.listMine(receiver);
    expect(open.map((item) => item.id)).toEqual([postcardReportId, storyReportId]);
    for (const item of open) {
      expect(Object.keys(item).sort()).toEqual(MY_REPORT_KEYS);
      expect(item.status).toBe('OPEN');
      expect(item.resolutionAction).toBeNull();
      expect(item.resolvedAt).toBeNull();
    }
    expect(open[0]?.targetType).toBe('POSTCARD');
    expect(open[1]?.targetType).toBe('STORY');
    expect(JSON.stringify(open)).not.toContain('含精确位置');
    expect(JSON.stringify(open)).not.toContain(postcardId);
    expect(JSON.stringify(open)).not.toContain(storyId);

    await f.decide(moderator, storyReportId, 'DISMISS').expect(200);
    await f.decide(moderator, postcardReportId, 'RESTRICT_POSTCARD').expect(200);

    const resolved = await f.listMine(receiver);
    const dismissed = resolved.find((item) => item.id === storyReportId);
    const actioned = resolved.find((item) => item.id === postcardReportId);
    expect(dismissed).toMatchObject({ status: 'DISMISSED', resolutionAction: 'DISMISS' });
    expect(dismissed?.resolvedAt).toBeTruthy();
    expect(actioned).toMatchObject({ status: 'ACTIONED', resolutionAction: 'RESTRICT_POSTCARD' });
    expect(actioned?.resolvedAt).toBeTruthy();
    for (const item of resolved) {
      expect(Object.keys(item).sort()).toEqual(MY_REPORT_KEYS);
    }
    const serialized = JSON.stringify(resolved);
    expect(serialized).not.toContain(moderator.id);
    expect(serialized).not.toContain(receiver.id);
    expect(serialized).not.toContain(sender.id);

    const resolvedNotices = (await f.notifications(receiver)).filter(
      (item) => item.kind === 'REPORT_RESOLVED',
    );
    expect(resolvedNotices.map((item) => item.target.id).sort()).toEqual(
      [storyReportId, postcardReportId].sort(),
    );
    expect(resolvedNotices.every((item) => item.target.type === 'REPORT')).toBe(true);
  });

  it('U-20 跨用户隔离与鉴权：他人举报不可见，admin_token 与匿名一律 401', async () => {
    const city = await f.cityAt(0);
    const author = await f.register('作者');
    await f.setCity(author, city.id);
    const storyId = await f.publishStory(author, city.id, '隔离故事');
    const reporter = await f.register('举报人');
    const stranger = await f.register('路人');
    await f
      .server()
      .post('/api/v1/safety/reports')
      .set('Cookie', reporter.cookie)
      .send({ targetType: 'STORY', targetId: storyId, reason: 'OTHER' })
      .expect(201);

    expect(await f.listMine(reporter)).toHaveLength(1);
    expect(await f.listMine(stranger)).toEqual([]);

    const { cookie: adminCookie } = await seedAdminSession(app);
    await f.server().get('/api/v1/safety/reports/mine').set('Cookie', adminCookie).expect(401);
    await f.server().get('/api/v1/safety/reports/mine').expect(401);
  });

  it('U-20 发起方封锁：同事务取消 PENDING 邀请退草稿 + 清理未决合册确认，SEALED 保留且零通知', async () => {
    const city = await f.cityAt(0);
    const owner = await f.register('发起方');
    const partner = await f.register('受邀方');
    await f.setCity(owner, city.id);
    await f.setCity(partner, city.id);

    // 共途邀请：owner → partner 的故事，首封信托管。
    const storyId = await f.publishStory(partner, city.id, '封锁编排故事');
    const invitation = await f
      .server()
      .post('/api/v1/invitations')
      .set('Cookie', owner.cookie)
      .send({ storyId, topic: '交换夜色', firstLetterBody: '封锁后立即退回的信。' })
      .expect(201);
    const invitationId = (invitation.body as { id: string }).id;
    const escrowedDraft = (
      await f.server().get('/api/v1/postcards/drafts').set('Cookie', owner.cookie).expect(200)
    ).body as Array<{ id: string; isEscrowed: boolean }>;
    expect(escrowedDraft[0]?.isEscrowed).toBe(true);
    const draftId = escrowedDraft[0]!.id;

    const ctx = await establishTwoVolumeSpace(owner, partner);
    const sealedBefore = await f.prisma.annualVolume.findUniqueOrThrow({
      where: { id: ctx.sealedVolumeId },
    });
    expect(sealedBefore.sealedAt).not.toBeNull();

    await f.withClock(GRACE_2031, async () => {
      const hash = await sealHash(ctx, ctx.openVolumeId, owner);
      await confirmSeal(owner, ctx, ctx.openVolumeId, hash).expect(200);
      expect(await countConfirmations(ctx.openVolumeId)).toBe(1);
      const partnerNoticesBefore = await f.prisma.notification.count({
        where: { userId: partner.id },
      });

      await f.block(owner, partner.id);
      await f.prisma.userBlock.updateMany({
        where: { blockerId: owner.id, blockedId: partner.id },
        data: { createdAt: GRACE_2031 },
      });

      // 邀请同事务取消并退回托管草稿。
      const row = await f.prisma.passageInvitation.findUniqueOrThrow({
        where: { id: invitationId },
      });
      expect(row.state).toBe('CANCELLED');
      expect(row.cancelReason).toBe('BLOCK');
      const released = await f
        .server()
        .get(`/api/v1/postcards/drafts/${draftId}`)
        .set('Cookie', owner.cookie)
        .expect(200);
      expect((released.body as { isEscrowed: boolean }).isEscrowed).toBe(false);

      // 未决确认清除；已 SEALED 年册事实分毫不动。
      expect(await countConfirmations(ctx.openVolumeId)).toBe(0);
      const sealedAfter = await f.prisma.annualVolume.findUniqueOrThrow({
        where: { id: ctx.sealedVolumeId },
      });
      expect(sealedAfter.sealedAt?.toISOString()).toBe(sealedBefore.sealedAt?.toISOString());
      expect(sealedAfter.sealedManifestHash).toBe(sealedBefore.sealedManifestHash);

      // 被封锁方视角：未合册年册中性降级 CLOSED_UNSEALED，写入 409；已合册保持 SEALED。
      const openDetail = await f
        .server()
        .get(volumePath(ctx, ctx.openVolumeId))
        .set('Cookie', partner.cookie)
        .expect(200);
      expect((openDetail.body as { lifecycleState: string }).lifecycleState).toBe(
        'CLOSED_UNSEALED',
      );
      const sealedDetail = await f
        .server()
        .get(volumePath(ctx, ctx.sealedVolumeId))
        .set('Cookie', partner.cookie)
        .expect(200);
      expect((sealedDetail.body as { lifecycleState: string }).lifecycleState).toBe('SEALED');
      const write = await f
        .server()
        .post(`${volumePath(ctx, ctx.openVolumeId)}/entries`)
        .set('Cookie', partner.cookie)
        .send({ kind: 'DIARY', title: '封锁后', content: doc([paragraph('不应写入')]) });
      expect(write.status).toBe(409);
      expect((write.body as ApiErrorBody).code).toBe('SHARED_SPACE_ENDED');

      // 抗探测：封锁清理不产生任何 VOLUME_SEAL_INVALIDATED，被封锁方通知总数不变。
      expect(
        await f.prisma.notification.count({ where: { kind: 'VOLUME_SEAL_INVALIDATED' } }),
      ).toBe(0);
      expect(await f.prisma.notification.count({ where: { userId: partner.id } })).toBe(
        partnerNoticesBefore,
      );
    });
  });

  it('U-20 反向封锁：受邀方封锁发起方同样清除对方未决确认，但不误取消发起方 PENDING 邀请', async () => {
    const city = await f.cityAt(0);
    const owner = await f.register('发起方');
    const partner = await f.register('受邀方');
    await f.setCity(owner, city.id);
    await f.setCity(partner, city.id);
    const storyId = await f.publishStory(partner, city.id, '反向封锁故事');
    const invitation = await f
      .server()
      .post('/api/v1/invitations')
      .set('Cookie', owner.cookie)
      .send({ storyId, topic: '反向夜色', firstLetterBody: '保持托管的信。' })
      .expect(201);
    const invitationId = (invitation.body as { id: string }).id;
    const escrowedDraft = (
      await f.server().get('/api/v1/postcards/drafts').set('Cookie', owner.cookie).expect(200)
    ).body as Array<{ id: string; isEscrowed: boolean }>;
    const draftId = escrowedDraft[0]!.id;

    const ctx = await establishTwoVolumeSpace(owner, partner);
    await f.withClock(GRACE_2031, async () => {
      const hash = await sealHash(ctx, ctx.openVolumeId, owner);
      await confirmSeal(owner, ctx, ctx.openVolumeId, hash).expect(200);
      expect(await countConfirmations(ctx.openVolumeId)).toBe(1);

      // 反向：非确认方兼受邀方 partner 封锁 owner。
      await f.block(partner, owner.id);

      // 对称 OR 分支：owner 的未决确认票同样被清除。
      expect(await countConfirmations(ctx.openVolumeId)).toBe(0);
      // 发起方发出的 PENDING 邀请不被误取消：保持托管，等待自然过期。
      const row = await f.prisma.passageInvitation.findUniqueOrThrow({
        where: { id: invitationId },
      });
      expect(row.state).toBe('PENDING');
      expect(row.cancelReason).toBeNull();
      const draft = await f
        .server()
        .get(`/api/v1/postcards/drafts/${draftId}`)
        .set('Cookie', owner.cookie)
        .expect(200);
      expect((draft.body as { isEscrowed: boolean }).isEscrowed).toBe(true);

      // 受邀方 incoming 隐匿被封锁发起方的邀请；发起方 outgoing 维持等待。
      const incoming = await f
        .server()
        .get('/api/v1/invitations')
        .set('Cookie', partner.cookie)
        .expect(200);
      expect((incoming.body as { incoming: unknown[] }).incoming).toEqual([]);
      const outgoing = await f
        .server()
        .get('/api/v1/invitations')
        .set('Cookie', owner.cookie)
        .expect(200);
      expect(
        (outgoing.body as { outgoing: Array<{ id: string }> }).outgoing.map((item) => item.id),
      ).toContain(invitationId);

      expect(
        await f.prisma.notification.count({ where: { kind: 'VOLUME_SEAL_INVALIDATED' } }),
      ).toBe(0);
    });
  });

  it('U-20 重复封锁幂等；GRACE 期解封后旧单方确认不复活', async () => {
    const city = await f.cityAt(0);
    const owner = await f.register('发起方');
    const partner = await f.register('受邀方');
    await f.setCity(owner, city.id);
    await f.setCity(partner, city.id);
    const ctx = await establishTwoVolumeSpace(owner, partner);

    await f.withClock(GRACE_2031, async () => {
      const hash = await sealHash(ctx, ctx.openVolumeId, owner);
      await confirmSeal(owner, ctx, ctx.openVolumeId, hash).expect(200);
      expect(await countConfirmations(ctx.openVolumeId)).toBe(1);

      await f.block(owner, partner.id);
      await f.block(owner, partner.id);
      expect(await f.prisma.userBlock.count()).toBe(1);
      expect(await countConfirmations(ctx.openVolumeId)).toBe(0);

      await f
        .server()
        .delete(`/api/v1/safety/blocks/${partner.id}`)
        .set('Cookie', owner.cookie)
        .expect(204);

      // 解封回到 GRACE 可写，但旧单方确认不复活：行数为 0，双方确认标记均 false。
      const detail = await f
        .server()
        .get(volumePath(ctx, ctx.openVolumeId))
        .set('Cookie', owner.cookie)
        .expect(200);
      const body = detail.body as {
        lifecycleState: string;
        seal: { canConfirm: boolean; confirmedByMe: boolean; counterpartConfirmed: boolean };
      };
      expect(body.lifecycleState).toBe('GRACE');
      expect(body.seal.canConfirm).toBe(true);
      expect(body.seal.confirmedByMe).toBe(false);
      expect(body.seal.counterpartConfirmed).toBe(false);
      expect(await countConfirmations(ctx.openVolumeId)).toBe(0);
      const sealed = await f.prisma.annualVolume.findUniqueOrThrow({
        where: { id: ctx.sealedVolumeId },
      });
      expect(sealed.sealedAt).not.toBeNull();
    });
  });

  it('U-20 单向封锁中性降级矩阵：写寄 409、在途抑止、新邀中性拒收、共途伪装停泊', async () => {
    const blocker = await f.register('封锁方', DEMO_RECIPIENT_EMAIL);
    const blocked = await f.register('被封锁方');
    const city = await f.cityAt(0);
    await f.setCity(blocker, city.id);
    await f.setCity(blocked, city.id);

    // U-05：被封锁方寄出的在途信，到期锁内复检后静默抑止。
    const inTransitId = await f.sendPostcard(blocked, blocker, '封锁前寄出的在途信。');
    await f.prisma.postcard.update({
      where: { id: inTransitId },
      data: {
        sentAt: new Date(Date.now() - 12 * 60 * 60 * 1000),
        deliverAt: new Date(Date.now() - 60_000),
      },
    });
    const storyId = await f.publishStory(blocker, city.id, '封锁方的故事');
    const seeded = await seedPassage(app, {
      topic: '封锁矩阵的一程',
      participants: [{ userId: blocker.id }, { userId: blocked.id }],
    });

    await f.block(blocker, blocked.id);
    expect(await app.get(PostcardDeliveryService).deliverDue()).toBe(0);

    const suppressed = await f.prisma.postcard.findUniqueOrThrow({ where: { id: inTransitId } });
    expect(suppressed.status).toBe('DELIVERED_SUPPRESSED');
    expect(suppressed.deliveredAt).toBeNull();
    await app.get(NotificationService).syncDeliveredPostcards();
    // 抑止不产生送达通知（封锁方作为故事作者的审核通知与此无关）。
    expect(
      (await f.notifications(blocker)).filter((item) => item.kind === 'POSTCARD_DELIVERED'),
    ).toEqual([]);
    const inbox = await f
      .server()
      .get('/api/v1/postcards/inbox')
      .set('Cookie', blocker.cookie)
      .expect(200);
    expect(inbox.body).toHaveLength(0);
    // 寄件方视角维持中性已寄出完结态，不暴露 SUPPRESSED。
    const senderDetail = await f
      .server()
      .get(`/api/v1/postcards/${inTransitId}`)
      .set('Cookie', blocked.cookie)
      .expect(200);
    const senderBody = senderDetail.body as { status: string; body: string };
    expect(senderBody.status).toBe('DELIVERED');
    expect(senderBody.body).toBe('封锁前寄出的在途信。');
    expect(JSON.stringify(senderBody)).not.toContain('SUPPRESSED');

    // U-04：被封锁方新写寄与对方暂不接信一致的中性 409。
    const draft = await f
      .server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', blocked.cookie)
      .send({ body: '封锁后的新信。', recipientId: blocker.id })
      .expect(409);
    expect((draft.body as ApiErrorBody).code).toBe('RECIPIENT_UNAVAILABLE');

    // U-11：被封锁方发起新邀请得到与对方不开放完全一致的中性拒绝。
    const invite = await f
      .server()
      .post('/api/v1/invitations')
      .set('Cookie', blocked.cookie)
      .send({ storyId, topic: '封锁后的新邀请' })
      .expect(403);
    expect((invite.body as ApiErrorBody).code).toBe('INVITATION_NOT_ALLOWED');
    expect((invite.body as ApiErrorBody).message).toBe('对方当前不接收新的共途邀请');

    // U-12：被封锁方看进行中共途与对方主动停泊完全一致；封锁方保留真实意愿。
    const blockedView = await f
      .server()
      .get(`/api/v1/passages/${seeded.id}`)
      .set('Cookie', blocked.cookie)
      .expect(200);
    const blockedBody = blockedView.body as {
      permissions: { canSend: boolean };
      counterpart: { consentState: string };
    };
    expect(blockedBody.permissions.canSend).toBe(false);
    expect(blockedBody.counterpart.consentState).toBe('PAUSED');
    const blockerView = await f
      .server()
      .get(`/api/v1/passages/${seeded.id}`)
      .set('Cookie', blocker.cookie)
      .expect(200);
    expect(
      (blockerView.body as { counterpart: { consentState: string } }).counterpart.consentState,
    ).toBe('ALLOW');
    const participants = await f.prisma.passageParticipant.findMany({
      where: { passageId: seeded.id },
    });
    expect(participants.every((item) => item.consentState === 'ALLOW')).toBe(true);
  });
});