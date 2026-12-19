import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface TaxonomyItem {
  id: string;
  kind: 'TOPIC' | 'LANGUAGE';
  code: string;
  label: string;
  isActive?: boolean;
  sortOrder: number;
}

interface PublicTaxonomyBody {
  topics: TaxonomyItem[];
  languages: TaxonomyItem[];
}

interface AdminTaxonomyListBody {
  items: TaxonomyItem[];
}

interface AuditListBody {
  items: Array<{
    id: string;
    taxonomyId: string;
    kind: 'TOPIC' | 'LANGUAGE';
    code: string;
    label: string;
    actorAdminId: string;
    actorDisplayName: string | null;
    action: 'CREATE' | 'UPDATE' | 'DELETE' | 'DISABLE';
    before: { label: string; isActive: boolean; sortOrder: number } | null;
    after: { label: string; isActive: boolean; sortOrder: number } | null;
    createdAt: string;
  }>;
  nextCursor: string | null;
  available: boolean;
}

interface ProfileBody {
  languages: string[];
  topicTags: string[];
  encounterPreferences: {
    excludedTopicTags: string[];
  };
  deprecatedTaxonomy: {
    topics: Array<{ code: string; label: string }>;
    languages: Array<{ code: string; label: string }>;
  };
}

let seq = 0;
function uniqueEmail(prefix: string): string {
  seq += 1;
  return `taxonomy.${prefix}.${Date.now()}.${seq}@example.test`;
}

describe('ROLES-P1-09 (A-07) · 动态词表配置与软停用兼容（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function registerUser(prefix: string): Promise<string> {
    const res = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: uniqueEmail(prefix), nickname: `${prefix}旅人` }))
      .expect(201);
    return sessionCookiePair(res);
  }

  it('预置 27 话题与 12 语言公开只读，管理接口严格隔离匿名与 C 端且无 DELETE', async () => {
    const pub = await server().get('/api/v1/taxonomy').expect(200);
    const body = pub.body as PublicTaxonomyBody;
    expect(body.topics).toHaveLength(27);
    expect(body.languages).toHaveLength(12);
    expect(body.topics[0]).not.toHaveProperty('isActive');

    const userCookie = await registerUser('普通');
    const mod = await seedAdminSession(app, { role: 'CONTENT_MODERATOR', displayName: '审核员' });
    const superAdmin = await seedAdminSession(app, { role: 'SUPER_ADMIN', displayName: '超管' });

    for (const cookie of [undefined, userCookie]) {
      const reqList = server().get('/api/v1/admin/taxonomy');
      if (cookie) reqList.set('Cookie', cookie);
      await reqList.expect(401);

      const reqCreate = server()
        .post('/api/v1/admin/taxonomy')
        .send({ kind: 'TOPIC', code: '胶片', label: '胶片' });
      if (cookie) reqCreate.set('Cookie', cookie);
      await reqCreate.expect(401);
    }

    const adminList = await server()
      .get('/api/v1/admin/taxonomy')
      .set('Cookie', mod.cookie)
      .expect(200);
    const listBody = adminList.body as AdminTaxonomyListBody;
    expect(listBody.items).toHaveLength(39);

    const targetId = listBody.items[0]!.id;
    const delRes = await server()
      .delete(`/api/v1/admin/taxonomy/${targetId}`)
      .set('Cookie', superAdmin.cookie);
    expect([404, 405]).toContain(delRes.status);
  });

  it('新增实时生效、冲突 409、禁改 code/kind、NOOP 不写审计、软停用兼容老用户并记审计', async () => {
    const { admin, cookie: adminCookie } = await seedAdminSession(app, {
      displayName: '词表治理员',
    });
    const oldUser = await registerUser('老用户');
    const newUser = await registerUser('新用户');

    // 新增话题与语言（LANGUAGE code 自动小写归一）
    const createdTopic = await server()
      .post('/api/v1/admin/taxonomy')
      .set('Cookie', adminCookie)
      .send({ kind: 'TOPIC', code: '胶片摄影', label: '胶片摄影' })
      .expect(201);
    const topicId = (createdTopic.body as TaxonomyItem).id;

    const createdLang = await server()
      .post('/api/v1/admin/taxonomy')
      .set('Cookie', adminCookie)
      .send({ kind: 'LANGUAGE', code: 'SV', label: '瑞典语 (sv)' })
      .expect(201);
    expect((createdLang.body as TaxonomyItem).code).toBe('sv');
    const langId = (createdLang.body as TaxonomyItem).id;

    // 重复 code 返回 409 TAXONOMY_CODE_CONFLICT
    const dup = await server()
      .post('/api/v1/admin/taxonomy')
      .set('Cookie', adminCookie)
      .send({ kind: 'TOPIC', code: '胶片摄影', label: '重复胶片' })
      .expect(409);
    expect((dup.body as { code: string }).code).toBe('TAXONOMY_CODE_CONFLICT');

    // 禁止通过 PATCH 篡改 code 或 kind
    await server()
      .patch(`/api/v1/admin/taxonomy/${topicId}`)
      .set('Cookie', adminCookie)
      .send({ code: 'hacked' })
      .expect(422);
    await server()
      .patch(`/api/v1/admin/taxonomy/${topicId}`)
      .set('Cookie', adminCookie)
      .send({ kind: 'LANGUAGE' })
      .expect(422);

    // 公开接口立刻包含新增项
    const pubAfterCreate = (await server().get('/api/v1/taxonomy').expect(200))
      .body as PublicTaxonomyBody;
    expect(pubAfterCreate.topics.some((item) => item.code === '胶片摄影')).toBe(true);
    expect(pubAfterCreate.languages.some((item) => item.code === 'sv')).toBe(true);

    // 老用户选择新增的话题、语言与排除话题
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', oldUser)
      .send({
        topicTags: ['胶片摄影', '写作'],
        languages: ['sv', 'zh'],
        encounterPreferences: { excludedTopicTags: ['胶片摄影'] },
      })
      .expect(200);

    // 修改标签（UPDATE）与 NOOP（重复提交相同值不写审计）
    await server()
      .patch(`/api/v1/admin/taxonomy/${topicId}`)
      .set('Cookie', adminCookie)
      .send({ label: '胶片与暗房', sortOrder: 50 })
      .expect(200);
    await server()
      .patch(`/api/v1/admin/taxonomy/${topicId}`)
      .set('Cookie', adminCookie)
      .send({ label: '胶片与暗房', sortOrder: 50 })
      .expect(200);

    // 软停用新话题与新语言（DISABLE）
    await server()
      .patch(`/api/v1/admin/taxonomy/${topicId}`)
      .set('Cookie', adminCookie)
      .send({ isActive: false })
      .expect(200);
    await server()
      .patch(`/api/v1/admin/taxonomy/${langId}`)
      .set('Cookie', adminCookie)
      .send({ isActive: false })
      .expect(200);

    // 公开词表立刻移除停用项
    const pubAfterDisable = (await server().get('/api/v1/taxonomy').expect(200))
      .body as PublicTaxonomyBody;
    expect(pubAfterDisable.topics.some((item) => item.code === '胶片摄影')).toBe(false);
    expect(pubAfterDisable.languages.some((item) => item.code === 'sv')).toBe(false);

    // 新用户选择已停用项返回 422
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', newUser)
      .send({ topicTags: ['胶片摄影'] })
      .expect(422);
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', newUser)
      .send({ languages: ['sv'] })
      .expect(422);
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', newUser)
      .send({ encounterPreferences: { excludedTopicTags: ['胶片摄影'] } })
      .expect(422);

    // 老用户读取资料不报错，并在 deprecatedTaxonomy 回显本人历史停用词条
    const oldProfileRes = await server()
      .get('/api/v1/profile/me')
      .set('Cookie', oldUser)
      .expect(200);
    const oldProfile = oldProfileRes.body as ProfileBody;
    expect(oldProfile.topicTags).toEqual(['胶片摄影', '写作']);
    expect(oldProfile.languages).toEqual(['sv', 'zh']);
    expect(oldProfile.deprecatedTaxonomy).toEqual({
      topics: [{ code: '胶片摄影', label: '胶片与暗房' }],
      languages: [{ code: 'sv', label: '瑞典语 (sv)' }],
    });

    // 未选中过停用词条的新用户不会在 deprecatedTaxonomy 看到停用项
    const newProfile = (
      await server().get('/api/v1/profile/me').set('Cookie', newUser).expect(200)
    ).body as ProfileBody;
    expect(newProfile.deprecatedTaxonomy).toEqual({ topics: [], languages: [] });

    // 老用户保留历史停用词条并叠加启用词条可成功保存
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', oldUser)
      .send({
        topicTags: ['胶片摄影', '写作', '诗'],
        languages: ['sv', 'zh'],
        encounterPreferences: { excludedTopicTags: ['胶片摄影'] },
      })
      .expect(200);

    // 老用户主动移除已停用词条后，再次添加则被 422 拒绝
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', oldUser)
      .send({ topicTags: ['写作', '诗'] })
      .expect(200);
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', oldUser)
      .send({ topicTags: ['胶片摄影', '写作'] })
      .expect(422);

    // isActive 布尔筛选参数（true/false 精确过滤，非法值 422）
    const inactiveOnly = (
      await server()
        .get('/api/v1/admin/taxonomy?isActive=false')
        .set('Cookie', adminCookie)
        .expect(200)
    ).body as AdminTaxonomyListBody;
    expect(inactiveOnly.items.map((item) => item.code).sort()).toEqual(['sv', '胶片摄影'].sort());
    await server()
      .get('/api/v1/admin/taxonomy?isActive=maybe')
      .set('Cookie', adminCookie)
      .expect(422);

    // A-05 第 6 类审计检索：CREATE（topic+lang）+ UPDATE（label/sort）+ DISABLE（topic+lang）共 5 条（NOOP 未写）
    const auditRes = await server()
      .get('/api/v1/admin/audit/taxonomy')
      .set('Cookie', adminCookie)
      .query({ actorAdminId: admin.id, limit: '50' })
      .expect(200);
    const auditBody = auditRes.body as AuditListBody;
    expect(auditBody.available).toBe(true);
    expect(auditBody.items).toHaveLength(5);
    const topicAudits = auditBody.items.filter((row) => row.taxonomyId === topicId);
    expect(topicAudits.map((row) => row.action)).toEqual(['DISABLE', 'UPDATE', 'CREATE']);
    expect(topicAudits[0]!.before).toMatchObject({ isActive: true });
    expect(topicAudits[0]!.after).toMatchObject({ isActive: false });
    expect(topicAudits[1]!.before).toMatchObject({ label: '胶片摄影' });
    expect(topicAudits[1]!.after).toMatchObject({ label: '胶片与暗房', sortOrder: 50 });
    expect(topicAudits[2]!.before).toBeNull();
    expect(topicAudits[2]!.actorDisplayName).toBe('词表治理员');

    // 数据库触发器硬防篡改：直接 UPDATE / DELETE 审计行被 23514 拒绝
    const sampleAuditId = auditBody.items[0]!.id;
    await expect(
      prisma.$executeRaw`UPDATE "platform_taxonomy_audits" SET "action" = 'DELETE' WHERE "id" = ${sampleAuditId}::uuid`,
    ).rejects.toThrow(/词表审计只允许追加|23514/);
    await expect(
      prisma.$executeRaw`DELETE FROM "platform_taxonomy_audits" WHERE "id" = ${sampleAuditId}::uuid`,
    ).rejects.toThrow(/词表审计只允许追加|23514/);
  });

  it('严格拒绝 JSON sortOrder 强转与显式 null、裁剪首尾空白、钳位末尾排序并串行化并发停用保留', async () => {
    const { cookie: adminCookie } = await seedAdminSession(app, {
      displayName: '边界测试管理员',
    });

    // M-1: POST 拒绝非整数类型或显式 null
    for (const badSortOrder of ['', false, '5', null]) {
      await server()
        .post('/api/v1/admin/taxonomy')
        .set('Cookie', adminCookie)
        .send({ kind: 'TOPIC', code: '非法排序词', label: '非法排序词', sortOrder: badSortOrder })
        .expect(422);
    }

    // L-2: 首尾空白裁剪后恰好 32 字符的话题代码可创建成功
    const thirtyTwoChars = '甲'.repeat(32);
    const trimmedCreated = await server()
      .post('/api/v1/admin/taxonomy')
      .set('Cookie', adminCookie)
      .send({
        kind: 'TOPIC',
        code: `  ${thirtyTwoChars}  `,
        label: '  三十二字话题  ',
        sortOrder: 10000,
      })
      .expect(201);
    const maxItem = trimmedCreated.body as TaxonomyItem;
    expect(maxItem.code).toBe(thirtyTwoChars);
    expect(maxItem.label).toBe('三十二字话题');
    expect(maxItem.sortOrder).toBe(10000);

    // M-2: 已有 10000 后缺省 sortOrder 新增应钳位在 10000 而非 10001，后续 PATCH 可正常编辑
    const clampedCreated = await server()
      .post('/api/v1/admin/taxonomy')
      .set('Cookie', adminCookie)
      .send({ kind: 'TOPIC', code: '钳位末尾词', label: '钳位末尾词' })
      .expect(201);
    const clampedItem = clampedCreated.body as TaxonomyItem;
    expect(clampedItem.sortOrder).toBe(10000);
    await server()
      .patch(`/api/v1/admin/taxonomy/${clampedItem.id}`)
      .set('Cookie', adminCookie)
      .send({ label: '钳位后已更新' })
      .expect(200);

    // M-1: PATCH 显式 null 与布尔/字符串 sortOrder 均返回 422（不落入 NOOP 200）
    for (const badPatch of [
      { isActive: null },
      { label: null },
      { sortOrder: null },
      { sortOrder: true },
      { sortOrder: '5' },
    ]) {
      await server()
        .patch(`/api/v1/admin/taxonomy/${clampedItem.id}`)
        .set('Cookie', adminCookie)
        .send(badPatch)
        .expect(422);
    }

    // H-1: 并发 PATCH（移除已停用词条 vs 试图保留该词条）经事务行锁串行化后绝不复活已移除词条
    const raceUser = await registerUser('并发');
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', raceUser)
      .send({ topicTags: ['钳位末尾词', '写作'] })
      .expect(200);
    await server()
      .patch(`/api/v1/admin/taxonomy/${clampedItem.id}`)
      .set('Cookie', adminCookie)
      .send({ isActive: false })
      .expect(200);

    const [removeRes, keepRes] = await Promise.all([
      server()
        .patch('/api/v1/profile/me')
        .set('Cookie', raceUser)
        .send({ topicTags: ['写作'] }),
      server()
        .patch('/api/v1/profile/me')
        .set('Cookie', raceUser)
        .send({ topicTags: ['钳位末尾词', '写作'] }),
    ]);
    expect(removeRes.status).toBe(200);
    expect([200, 422]).toContain(keepRes.status);

    const finalProfile = (
      await server().get('/api/v1/profile/me').set('Cookie', raceUser).expect(200)
    ).body as ProfileBody;
    expect(finalProfile.topicTags).toEqual(['写作']);
  });
});
