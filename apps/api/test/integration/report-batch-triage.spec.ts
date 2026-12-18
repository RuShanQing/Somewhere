import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestApp, ensureCitiesSeeded, resetDatabase, seedAdminSession, startTestApp } from './helpers';
import {
  createSafetyFixtures,
  SHORT_BODY,
  type Account,
  type ApiErrorBody,
  type SafetyFixtures,
} from './safety-report-fixtures';

interface ReportGroupMemberBody {
  id: string;
  status: string;
  reason: string;
  details: string | null;
  createdAt: string;
  reporter: { id: string; nickname: string };
  postcard: {
    id: string;
    status: string;
    evidenceAvailable: boolean;
    evidenceExpiresAt: string | null;
    evidenceViewed: boolean;
  } | null;
}

interface ReportGroupBody {
  targetType: 'STORY' | 'POSTCARD';
  targetId: string;
  openCount: number;
  totalCount: number;
  reasonCounts: Array<{ reason: string; count: number }>;
  earliestCreatedAt: string;
  latestCreatedAt: string;
  target: {
    type: 'STORY' | 'POSTCARD';
    story: { id: string; title: string; body: string; topicTags: string[] } | null;
    postcard: {
      id: string;
      status: string;
      evidenceAvailable: boolean;
      evidenceExpiresAt: string | null;
      evidenceViewed: boolean;
    } | null;
  };
  reports: ReportGroupMemberBody[];
}

interface GroupedListBody {
  items: unknown[];
  grouped: boolean;
  groups?: ReportGroupBody[];
  limit: number;
  offset: number;
}

interface BatchDecisionBody {
  targetType: string;
  targetId: string;
  status: string;
  resolution: string;
  resolvedCount: number;
  resolvedReportIds: string[];
  resolvedAt: string;
}

/**
 * ROLES-P1-07 · A-03 同目标未决举报聚合分诊与批量裁决（真实 PostgreSQL / HTTP 黑盒）。
 */
describe('ROLES-P1-07 · A-03 同目标聚合分诊与批量裁决（真实 PostgreSQL）', () => {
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

  async function reportStory(
    account: Account,
    storyId: string,
    reason: 'PRIVACY' | 'CONTACT_INFO' | 'HARASSMENT' | 'ILLEGAL' | 'OTHER',
    details?: string,
  ): Promise<string> {
    const res = await f
      .server()
      .post('/api/v1/safety/reports')
      .set('Cookie', account.cookie)
      .send({ targetType: 'STORY', targetId: storyId, reason, ...(details ? { details } : {}) })
      .expect(201);
    return (res.body as { id: string }).id;
  }

  it('3 名用户举报同一故事时 grouped=true 聚合折叠且支持分组分页与 status=ALL', async () => {
    const city = await f.cityAt(0);
    const author = await f.register('故事作者');
    const story1 = await f.publishStory(author, city.id, '聚合测试故事一');
    const story2 = await f.publishStory(author, city.id, '聚合测试故事二');
    const moderator = await f.makeModerator();

    const r1 = await f.register('举报一');
    const r2 = await f.register('举报二');
    const r3 = await f.register('举报三');
    const r4 = await f.register('举报四');

    const id1 = await reportStory(r1, story1, 'HARASSMENT', '第一条补充说明');
    const id2 = await reportStory(r2, story1, 'PRIVACY', '第二条补充说明');
    const id3 = await reportStory(r3, story1, 'HARASSMENT', '第三条补充说明');
    const id4 = await reportStory(r4, story2, 'OTHER');

    // 默认平铺队列仍保持逐条输出，grouped=false
    const flatRes = await f
      .server()
      .get('/api/v1/moderation/reports?status=OPEN')
      .set('Cookie', moderator.cookie)
      .expect(200);
    const flat = flatRes.body as GroupedListBody;
    expect(flat.grouped).toBe(false);
    expect(flat.items).toHaveLength(4);
    expect(flat.groups).toBeUndefined();

    // 聚合分页：第一页 limit=1 只返回最早被举报的目标 story1（即使它有 3 条举报）
    const page1Res = await f
      .server()
      .get('/api/v1/moderation/reports?status=OPEN&grouped=true&limit=1&offset=0')
      .set('Cookie', moderator.cookie)
      .expect(200);
    const page1 = page1Res.body as GroupedListBody;
    expect(page1.grouped).toBe(true);
    expect(page1.items).toEqual([]);
    expect(page1.groups).toHaveLength(1);
    const group1 = page1.groups![0]!;
    expect(group1.targetType).toBe('STORY');
    expect(group1.targetId).toBe(story1);
    expect(group1.openCount).toBe(3);
    expect(group1.totalCount).toBe(3);
    expect(group1.reasonCounts).toEqual([
      { reason: 'HARASSMENT', count: 2 },
      { reason: 'PRIVACY', count: 1 },
    ]);
    expect(group1.target.story?.title).toBe('聚合测试故事一');
    expect(group1.reports.map((m) => m.id)).toEqual([id1, id2, id3]);
    expect(JSON.stringify(page1)).not.toMatch(/authorId|senderId|"email"|password|session/i);

    // 聚合分页：第二页 offset=1 返回 story2
    const page2Res = await f
      .server()
      .get('/api/v1/moderation/reports?status=OPEN&grouped=true&limit=1&offset=1')
      .set('Cookie', moderator.cookie)
      .expect(200);
    const page2 = page2Res.body as GroupedListBody;
    expect(page2.groups).toHaveLength(1);
    expect(page2.groups![0]?.targetId).toBe(story2);
    expect(page2.groups![0]?.reports.map((m) => m.id)).toEqual([id4]);

    // 驳回 story2 后，status=OPEN 仅剩 story1，status=ALL 包含 openCount=0 的 story2
    await f.decide(moderator, id4, 'DISMISS').expect(200);
    const openGroups = (
      await f
        .server()
        .get('/api/v1/moderation/reports?status=OPEN&grouped=true')
        .set('Cookie', moderator.cookie)
        .expect(200)
    ).body as GroupedListBody;
    expect(openGroups.groups).toHaveLength(1);
    expect(openGroups.groups![0]?.targetId).toBe(story1);

    const allGroups = (
      await f
        .server()
        .get('/api/v1/moderation/reports?status=ALL&grouped=true')
        .set('Cookie', moderator.cookie)
        .expect(200)
    ).body as GroupedListBody;
    expect(allGroups.groups).toHaveLength(2);
    const resolvedGroup = allGroups.groups!.find((g) => g.targetId === story2);
    expect(resolvedGroup).toMatchObject({ openCount: 0, totalCount: 1 });

    // 非法 grouped 参数 422
    await f
      .server()
      .get('/api/v1/moderation/reports?grouped=yes')
      .set('Cookie', moderator.cookie)
      .expect(422);
  });

  it('batch-decision(REMOVE_STORY) 单事务下架故事、清理向量、释放托管邀请草稿并通知全员', async () => {
    const cityA = await f.cityAt(0);
    const cityB = await f.cityAt(1);
    const author = await f.register('下架作者');
    await f.setCity(author, cityA.id);
    const storyId = await f.publishStory(author, cityA.id, '批量下架目标故事');
    const moderator = await f.makeModerator();

    // 构造源自该故事的 PENDING 托管邀请
    const inviter = await f.register('邀请旅人');
    await f.setCity(inviter, cityB.id);
    const invRes = await f
      .server()
      .post('/api/v1/invitations')
      .set('Cookie', inviter.cookie)
      .send({
        storyId,
        topic: '雨夜共途',
        firstLetterBody: '一封附带在故事邀请里的托管首信。',
      })
      .expect(201);
    const invitationId = (invRes.body as { id: string }).id;

    // 3 名用户举报：HARASSMENT × 2、PRIVACY × 1
    const r1 = await f.register('原告一');
    const r2 = await f.register('原告二');
    const r3 = await f.register('原告三');
    const rep1 = await reportStory(r1, storyId, 'PRIVACY');
    const rep2 = await reportStory(r2, storyId, 'HARASSMENT');
    const rep3 = await reportStory(r3, storyId, 'HARASSMENT');

    // 先写入非空 story_embedding，核验批量下架后被同事务置 NULL
    const vecLiteral = `[${Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0)).join(',')}]`;
    await f.prisma.$executeRaw`UPDATE "stories" SET "story_embedding" = ${vecLiteral}::vector WHERE "id" = ${storyId}::uuid`;

    const res = await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', moderator.cookie)
      .send({ targetType: 'STORY', targetId: storyId, action: 'REMOVE_STORY' })
      .expect(200);
    const body = res.body as BatchDecisionBody;
    expect(body.targetType).toBe('STORY');
    expect(body.targetId).toBe(storyId);
    expect(body.status).toBe('ACTIONED');
    expect(body.resolution).toBe('REMOVE_STORY');
    expect(body.resolvedCount).toBe(3);
    expect(body.resolvedReportIds).toEqual([rep1, rep2, rep3]);

    // 故事已从公开列表与地图聚合消失，向量置空
    const publicStories = await f.server().get('/api/v1/stories').expect(200);
    expect(JSON.stringify(publicStories.body)).not.toContain(storyId);
    const cities = await f.server().get('/api/v1/discovery/cities').expect(200);
    expect(JSON.stringify(cities.body)).not.toContain(storyId);
    const embRows = await f.prisma.$queryRaw<Array<{ has: boolean }>>`
      SELECT "story_embedding" IS NOT NULL AS "has" FROM "stories" WHERE "id" = ${storyId}::uuid
    `;
    expect(embRows[0]?.has).toBe(false);

    // 仅写一条 REMOVE 审计记录，且主原因码选出出现最多的 HARASSMENT
    const removeActions = await f.prisma.storyReviewAction.findMany({
      where: { storyId, action: 'REMOVE' },
    });
    expect(removeActions).toHaveLength(1);
    expect(removeActions[0]?.reasonCode).toBe('HARASSMENT');

    // 待回应共途邀请作废并解锁托管草稿
    const invRow = await f.prisma.passageInvitation.findUniqueOrThrow({ where: { id: invitationId } });
    expect(invRow.state).toBe('CANCELLED');
    const draftsRes = await f
      .server()
      .get('/api/v1/postcards/drafts')
      .set('Cookie', inviter.cookie)
      .expect(200);
    expect((draftsRes.body as Array<{ isEscrowed: boolean }>)[0]?.isEscrowed).toBe(false);

    // 3 条举报全部完结且 openKey 清空
    const reports = await f.prisma.report.findMany({ where: { targetId: storyId } });
    expect(reports).toHaveLength(3);
    for (const row of reports) {
      expect(row.status).toBe('ACTIONED');
      expect(row.resolutionAction).toBe('REMOVE_STORY');
      expect(row.openKey).toBeNull();
    }

    // 3 位举报人均收到 REPORT_RESOLVED 通知且设置页状态更新；作者收到 STORY_REVIEW_DECIDED
    for (const [reporter, repId] of [
      [r1, rep1],
      [r2, rep2],
      [r3, rep3],
    ] as const) {
      const notices = await f.notifications(reporter);
      expect(notices).toContainEqual(
        expect.objectContaining({
          kind: 'REPORT_RESOLVED',
          target: { type: 'REPORT', id: repId },
        }),
      );
      const mine = await f.listMine(reporter);
      expect(mine[0]).toMatchObject({
        id: repId,
        status: 'ACTIONED',
        resolutionAction: 'REMOVE_STORY',
      });
    }
    const authorNotices = await f.notifications(author);
    expect(authorNotices.some((n) => n.kind === 'STORY_REVIEW_DECIDED')).toBe(true);
    const inviterNotices = await f.notifications(inviter);
    expect(inviterNotices.some((n) => n.kind === 'INVITATION_CANCELLED_SOURCE_INVALID')).toBe(true);
  });

  it('部分历史举报已裁决时仅完结剩余 OPEN 举报且不重发通知', async () => {
    const city = await f.cityAt(0);
    const author = await f.register('混合作者');
    const storyId = await f.publishStory(author, city.id, '混合状态故事');
    const moderator = await f.makeModerator();

    const r1 = await f.register('已驳回原告');
    const r2 = await f.register('待处理原告一');
    const r3 = await f.register('待处理原告二');

    const rep1 = await reportStory(r1, storyId, 'OTHER');
    await f.decide(moderator, rep1, 'DISMISS').expect(200);
    const rep2 = await reportStory(r2, storyId, 'HARASSMENT');
    const rep3 = await reportStory(r3, storyId, 'HARASSMENT');

    const res = await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', moderator.cookie)
      .send({ targetType: 'STORY', targetId: storyId, action: 'DISMISS' })
      .expect(200);
    const body = res.body as BatchDecisionBody;
    expect(body.resolvedCount).toBe(2);
    expect(body.resolvedReportIds).toEqual([rep2, rep3]);

    const rep1Notices = await f.notifications(r1);
    expect(rep1Notices.filter((n) => n.kind === 'REPORT_RESOLVED')).toHaveLength(1);
    expect((await f.notifications(r2)).some((n) => n.kind === 'REPORT_RESOLVED')).toBe(true);
    expect((await f.notifications(r3)).some((n) => n.kind === 'REPORT_RESOLVED')).toBe(true);
  });

  it('故事已撤回时 REMOVE_STORY 409 回滚事务不改任何举报，改为 DISMISS 可批量完结', async () => {
    const city = await f.cityAt(0);
    const author = await f.register('撤回作者');
    const storyId = await f.publishStory(author, city.id, '将要撤回的故事');
    const moderator = await f.makeModerator();

    const r1 = await f.register('撤回原告一');
    const r2 = await f.register('撤回原告二');
    const rep1 = await reportStory(r1, storyId, 'PRIVACY');
    const rep2 = await reportStory(r2, storyId, 'OTHER');

    await f.server().post(`/api/v1/stories/${storyId}/withdraw`).set('Cookie', author.cookie).expect(200);

    const failRes = await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', moderator.cookie)
      .send({ targetType: 'STORY', targetId: storyId, action: 'REMOVE_STORY' })
      .expect(409);
    expect((failRes.body as ApiErrorBody).code).toBe('STORY_STATE_CONFLICT');

    // 事务回滚：两条举报保持 OPEN，无 REMOVE 审计，无 REPORT_RESOLVED 通知
    const afterFail = await f.prisma.report.findMany({ where: { id: { in: [rep1, rep2] } } });
    expect(afterFail.every((r) => r.status === 'OPEN')).toBe(true);
    expect(await f.prisma.storyReviewAction.count({ where: { storyId, action: 'REMOVE' } })).toBe(0);
    expect(await f.prisma.notification.count({ where: { kind: 'REPORT_RESOLVED' } })).toBe(0);

    // 改为批量驳回成功
    const dismissRes = await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', moderator.cookie)
      .send({ targetType: 'STORY', targetId: storyId, action: 'DISMISS' })
      .expect(200);
    expect((dismissRes.body as BatchDecisionBody).resolvedCount).toBe(2);
  });

  it('并发重复执行 batch-decision(REMOVE_STORY) 仅一次 200 其余 409', async () => {
    const city = await f.cityAt(0);
    const author = await f.register('并发作者');
    const storyId = await f.publishStory(author, city.id, '并发批量故事');
    const moderator = await f.makeModerator();

    const r1 = await f.register('并发原告一');
    const r2 = await f.register('并发原告二');
    await reportStory(r1, storyId, 'HARASSMENT');
    await reportStory(r2, storyId, 'HARASSMENT');

    const [first, second] = await Promise.all([
      f
        .server()
        .post('/api/v1/moderation/reports/batch-decision')
        .set('Cookie', moderator.cookie)
        .send({ targetType: 'STORY', targetId: storyId, action: 'REMOVE_STORY' }),
      f
        .server()
        .post('/api/v1/moderation/reports/batch-decision')
        .set('Cookie', moderator.cookie)
        .send({ targetType: 'STORY', targetId: storyId, action: 'REMOVE_STORY' }),
    ]);

    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    expect(await f.prisma.storyReviewAction.count({ where: { storyId, action: 'REMOVE' } })).toBe(1);
    expect(await f.prisma.notification.count({ where: { kind: 'REPORT_RESOLVED' } })).toBe(2);
  });

  it('私人明信片：grouped=true 不泄露正文，证据仍按单条举报 ID 查阅与 30 天 410；batch-decision(RESTRICT_POSTCARD) 原子受限', async () => {
    const { sender, receiver, postcardId } = await f.deliveredPair();
    const moderator = await f.makeModerator();
    const reportId = await f.openPostcardReport(receiver, postcardId);

    const groupedRes = await f
      .server()
      .get('/api/v1/moderation/reports?status=OPEN&grouped=true')
      .set('Cookie', moderator.cookie)
      .expect(200);
    const groupedBody = groupedRes.body as GroupedListBody;
    expect(groupedBody.groups).toHaveLength(1);
    const group = groupedBody.groups![0]!;
    expect(group.targetType).toBe('POSTCARD');
    expect(group.target.postcard?.status).toBe('DELIVERED');
    expect(group.reports[0]?.postcard?.evidenceAvailable).toBe(true);
    expect(JSON.stringify(groupedBody)).not.toContain(SHORT_BODY);
    expect(JSON.stringify(groupedBody)).not.toMatch(/senderId|"email"/i);

    // 查阅证据写只追加审计
    const ev = await f
      .server()
      .get(`/api/v1/moderation/reports/${reportId}/evidence`)
      .set('Cookie', moderator.cookie)
      .expect(200);
    expect((ev.body as { excerpt: string; viewCount: number }).excerpt).toBe(SHORT_BODY);
    expect(await f.prisma.reportEvidenceAccess.count()).toBe(1);

    // 批量限制该明信片
    const batchRes = await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', moderator.cookie)
      .send({ targetType: 'POSTCARD', targetId: postcardId, action: 'RESTRICT_POSTCARD' })
      .expect(200);
    expect((batchRes.body as BatchDecisionBody).resolvedCount).toBe(1);

    const postcardRow = await f.prisma.postcard.findUniqueOrThrow({ where: { id: postcardId } });
    expect(postcardRow.status).toBe('RESTRICTED');

    // 发件人收到随机延迟脱敏 POSTCARD_RESTRICTED（测试环境 min/max 为 0 立即释放）
    const senderNotices = await f.notifications(sender);
    expect(senderNotices.some((n) => n.kind === 'POSTCARD_RESTRICTED')).toBe(true);
    expect(JSON.stringify(senderNotices)).not.toContain(postcardId);

    // 过期后证据接口返回 410
    await f.prisma.reportEvidence.update({
      where: { reportId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await f
      .server()
      .get(`/api/v1/moderation/reports/${reportId}/evidence`)
      .set('Cookie', moderator.cookie)
      .expect(410);
  });

  it('权限与输入边界：匿名/C端 401、CONTENT_MODERATOR 与 SUPER_ADMIN 200、动作错配 422、未知目标 404、已完结 409', async () => {
    const city = await f.cityAt(0);
    const author = await f.register('边界作者');
    const storyId = await f.publishStory(author, city.id, '权限边界故事');
    const reporter = await f.register('边界原告');
    await reportStory(reporter, storyId, 'OTHER');

    const { cookie: superCookie } = await seedAdminSession(app, { role: 'SUPER_ADMIN' });

    await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .send({ targetType: 'STORY', targetId: storyId, action: 'DISMISS' })
      .expect(401);
    await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', reporter.cookie)
      .send({ targetType: 'STORY', targetId: storyId, action: 'DISMISS' })
      .expect(401);
    await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', superCookie)
      .send({ targetType: 'STORY', targetId: storyId, action: 'RESTRICT_POSTCARD' })
      .expect(422);
    await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', superCookie)
      .send({ targetType: 'STORY', targetId: randomUUID(), action: 'DISMISS' })
      .expect(404);

    // SUPER_ADMIN 正常批量驳回 200，随后重复提交 409
    await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', superCookie)
      .send({ targetType: 'STORY', targetId: storyId, action: 'DISMISS' })
      .expect(200);
    const conflict = await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', superCookie)
      .send({ targetType: 'STORY', targetId: storyId, action: 'DISMISS' })
      .expect(409);
    expect((conflict.body as ApiErrorBody).code).toBe('REPORT_STATE_CONFLICT');
  });

  it('聚合查询鉴权、grouped 边界值校验、明信片状态冲突与 >50 条历史举报下 OPEN 优先保留', async () => {
    const city = await f.cityAt(0);
    const author = await f.register('补充作者');
    const storyId = await f.publishStory(author, city.id, '截断排序验证故事');
    const historical = await f.register('历史原告');
    const activeReporter = await f.register('当前原告');
    const moderator = await f.makeModerator();

    // GET /moderation/reports?grouped=true 仅管理员可访问
    await f.server().get('/api/v1/moderation/reports?grouped=true').expect(401);
    await f
      .server()
      .get('/api/v1/moderation/reports?grouped=true')
      .set('Cookie', activeReporter.cookie)
      .expect(401);

    // grouped=false 返回逐条平铺模式；非法/空/重复参数均 422
    const flatRes = await f
      .server()
      .get('/api/v1/moderation/reports?grouped=false')
      .set('Cookie', moderator.cookie)
      .expect(200);
    expect((flatRes.body as GroupedListBody).grouped).toBe(false);
    expect((flatRes.body as GroupedListBody).groups).toBeUndefined();
    for (const qs of ['grouped=', 'grouped=1', 'grouped=true&grouped=false']) {
      await f
        .server()
        .get(`/api/v1/moderation/reports?${qs}`)
        .set('Cookie', moderator.cookie)
        .expect(422);
    }

    // status=ALL 且历史已处理 ≥50 条时，最新 OPEN 举报仍排进 50 条窗口首位
    const pastBase = Date.now() - 10 * 24 * 60 * 60 * 1000;
    await f.prisma.report.createMany({
      data: Array.from({ length: 51 }, (_, idx) => ({
        reporterId: historical.id,
        targetType: 'STORY' as const,
        targetId: storyId,
        reason: 'OTHER' as const,
        status: 'DISMISSED' as const,
        resolutionAction: 'DISMISS' as const,
        resolvedById: moderator.id,
        openKey: null,
        createdAt: new Date(pastBase + idx * 1000),
        resolvedAt: new Date(pastBase + idx * 1000 + 500),
      })),
    });
    const openId = await reportStory(activeReporter, storyId, 'HARASSMENT', '新未决举报');

    const truncatedRes = await f
      .server()
      .get('/api/v1/moderation/reports?status=ALL&grouped=true')
      .set('Cookie', moderator.cookie)
      .expect(200);
    const group = (truncatedRes.body as GroupedListBody).groups?.find((g) => g.targetId === storyId);
    expect(group).toMatchObject({ openCount: 1, totalCount: 52 });
    expect(group?.reports).toHaveLength(50);
    expect(group?.reports[0]).toMatchObject({ id: openId, status: 'OPEN' });

    // 明信片动作错配 422；已 RESTRICTED 明信片批量受限 409 且举报保持 OPEN
    const { receiver, postcardId } = await f.deliveredPair();
    const postcardReportId = await f.openPostcardReport(receiver, postcardId);
    await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', moderator.cookie)
      .send({ targetType: 'POSTCARD', targetId: postcardId, action: 'REMOVE_STORY' })
      .expect(422);

    await f.prisma.postcard.update({
      where: { id: postcardId },
      data: { status: 'RESTRICTED' },
    });
    const conflictRes = await f
      .server()
      .post('/api/v1/moderation/reports/batch-decision')
      .set('Cookie', moderator.cookie)
      .send({ targetType: 'POSTCARD', targetId: postcardId, action: 'RESTRICT_POSTCARD' })
      .expect(409);
    expect((conflictRes.body as ApiErrorBody).code).toBe('POSTCARD_STATE_CONFLICT');
    const kept = await f.prisma.report.findUniqueOrThrow({ where: { id: postcardReportId } });
    expect(kept.status).toBe('OPEN');
  });
});
