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
  seedPassage,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface Account {
  id: string;
  cookie: string;
}

interface InvitationBody {
  id: string;
  state: string;
  expiresAt: string;
}

interface SpaceBody {
  id: string;
  state: string;
  role: string;
  memberCount: number;
  invitation: InvitationBody | null;
  endedAt?: string | null;
}

interface SpaceListBody {
  items: SpaceBody[];
}

interface InvitationListBody {
  incoming: InvitationBody[];
  outgoing: InvitationBody[];
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('MEM2-02 · 双人书房邀请与对象级隔离（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
    await ensureCitiesSeeded(app);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function register(prefix: string): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: uniqueEmail(prefix), nickname: `${prefix}旅人` }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
    };
  }

  async function createSpace(owner: Account, partnerId: string): Promise<SpaceBody> {
    const response = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId })
      .expect(201);
    return response.body as SpaceBody;
  }

  async function listSpaces(account: Account): Promise<SpaceBody[]> {
    const response = await server()
      .get('/api/v1/memories/notebooks/spaces')
      .set('Cookie', account.cookie)
      .expect(200);
    return (response.body as SpaceListBody).items;
  }

  async function listInvitations(account: Account): Promise<InvitationListBody> {
    const response = await server()
      .get('/api/v1/memories/notebooks/invitations')
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as InvitationListBody;
  }

  function accept(account: Account, invitationId: string) {
    return server()
      .post(`/api/v1/memories/notebooks/invitations/${invitationId}/accept`)
      .set('Cookie', account.cookie);
  }

  function cancel(account: Account, invitationId: string) {
    return server()
      .post(`/api/v1/memories/notebooks/invitations/${invitationId}/cancel`)
      .set('Cookie', account.cookie);
  }

  it('MEM2-RED-01 A 创建后为待邀请态，B 接受前看不到书房', async () => {
    const owner = await register('owner');
    const partner = await register('partner');

    const space = await createSpace(owner, partner.id);

    expect(space.state).toBe('PENDING_PARTNER');
    expect(space.role).toBe('OWNER');
    expect(space.memberCount).toBe(1);
    expect(space.invitation?.state).toBe('PENDING');
    expect(await listSpaces(partner)).toEqual([]);
    await server()
      .get(`/api/v1/memories/notebooks/spaces/${space.id}`)
      .set('Cookie', partner.cookie)
      .expect(404);
  });

  it('MEM2-RED-02 B 明确接受后，两人在同一间 ACTIVE 书房', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    const space = await createSpace(owner, partner.id);
    const invitationId = space.invitation?.id;
    expect(invitationId).toBeTruthy();

    const incoming = await listInvitations(partner);
    expect(incoming.incoming.map((item) => item.id)).toContain(invitationId);

    const accepted = await accept(partner, invitationId as string).expect(200);
    expect((accepted.body as SpaceBody).state).toBe('ACTIVE');

    const ownerSpaces = await listSpaces(owner);
    const partnerSpaces = await listSpaces(partner);
    expect(ownerSpaces.map((item) => item.id)).toEqual([space.id]);
    expect(partnerSpaces.map((item) => item.id)).toEqual([space.id]);
    expect(ownerSpaces[0]?.memberCount).toBe(2);
    expect(partnerSpaces[0]?.role).toBe('PARTNER');
  });

  it('MEM2-RED-03 第三人读详情与接受邀请统一 404，不泄露存在性', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    const stranger = await register('stranger');
    const space = await createSpace(owner, partner.id);
    const invitationId = space.invitation?.id as string;

    const detail = await server()
      .get(`/api/v1/memories/notebooks/spaces/${space.id}`)
      .set('Cookie', stranger.cookie)
      .expect(404);
    const attempt = await accept(stranger, invitationId).expect(404);
    expect((detail.body as { code: string }).code).toBe('RESOURCE_NOT_ACCESSIBLE');
    expect((attempt.body as { code: string }).code).toBe('RESOURCE_NOT_ACCESSIBLE');
    expect(await listInvitations(stranger)).toEqual({ incoming: [], outgoing: [] });
  });

  it('MEM2-AC-01 邀请限时：到期后不可接受，读取呈现 EXPIRED', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    const space = await createSpace(owner, partner.id);
    const invitationId = space.invitation?.id as string;

    // 只构造服务端已写入的到期时间，再走真实接受逻辑；不调用生产 Service 内部 helper。
    await prisma.$executeRawUnsafe(
      'UPDATE "shared_space_invitations" SET "created_at" = NOW() - INTERVAL \'1 day\', "expires_at" = NOW() - INTERVAL \'1 minute\' WHERE "id" = $1::uuid',
      invitationId,
    );

    const incoming = await listInvitations(partner);
    expect(incoming.incoming.find((item) => item.id === invitationId)?.state).toBe('EXPIRED');
    await accept(partner, invitationId).expect(409);
    expect(await listSpaces(partner)).toEqual([]);
  });

  it('MEM2-AC-02 邀请可撤回：撤回后不可接受，重复撤回幂等', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    const space = await createSpace(owner, partner.id);
    const invitationId = space.invitation?.id as string;

    const cancelled = await cancel(owner, invitationId).expect(200);
    expect((cancelled.body as InvitationBody).state).toBe('CANCELLED');
    await cancel(owner, invitationId).expect(200);
    await accept(partner, invitationId).expect(409);
    expect(await listSpaces(partner)).toEqual([]);
  });

  it('MEM2-AC-03 单次消费与重复接受幂等：成员数始终为 2', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    const space = await createSpace(owner, partner.id);
    const invitationId = space.invitation?.id as string;

    const first = await accept(partner, invitationId).expect(200);
    const second = await accept(partner, invitationId).expect(200);

    expect((first.body as SpaceBody).id).toBe((second.body as SpaceBody).id);
    expect((second.body as SpaceBody).memberCount).toBe(2);
    expect(await prisma.sharedSpaceMembership.count({ where: { spaceId: space.id } })).toBe(2);
  });

  it('MEM2-AC-04 并发接受不会重复占座或重复激活', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    const space = await createSpace(owner, partner.id);
    const invitationId = space.invitation?.id as string;

    const results = await Promise.all([
      accept(partner, invitationId),
      accept(partner, invitationId),
    ]);
    expect(results.map((item) => item.status)).toEqual([200, 200]);
    expect(await prisma.sharedSpaceMembership.count({ where: { spaceId: space.id } })).toBe(2);
    expect((await listSpaces(owner))[0]?.state).toBe('ACTIVE');
  });

  it('MEM2-AC-05 书房满员后第三人仍被拒，管理台凭据访问 C 端书房接口一律 401', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    const stranger = await register('stranger');
    const space = await createSpace(owner, partner.id);
    const invitationId = space.invitation?.id as string;
    await accept(partner, invitationId).expect(200);

    await accept(stranger, invitationId).expect(404);
    await server()
      .get(`/api/v1/memories/notebooks/spaces/${space.id}`)
      .set('Cookie', stranger.cookie)
      .expect(404);
    expect(await listSpaces(stranger)).toEqual([]);

    // 管理台凭据（admin_token）没有私人内容读取入口
    const { admin, cookie: adminCookie } = await seedAdminSession(app);
    const adminActor = { id: admin.id, cookie: adminCookie };
    const adminAccept = await accept(adminActor, invitationId).expect(401);
    expect((adminAccept.body as { code: string }).code).toBe('AUTH_REQUIRED');
    const adminDetail = await server()
      .get(`/api/v1/memories/notebooks/spaces/${space.id}`)
      .set('Cookie', adminCookie)
      .expect(401);
    expect((adminDetail.body as { code: string }).code).toBe('AUTH_REQUIRED');
    const adminList = await server()
      .get('/api/v1/memories/notebooks/spaces')
      .set('Cookie', adminCookie)
      .expect(401);
    expect((adminList.body as { code: string }).code).toBe('AUTH_REQUIRED');
  });

  it('MEM2-AC-06/U-16 封锁后书房按已结束只读呈现，不暴露封锁事实', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    const space = await createSpace(owner, partner.id);
    await accept(partner, space.invitation?.id as string).expect(200);

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', owner.cookie)
      .send({ userId: partner.id })
      .expect(200);

    for (const actor of [owner, partner]) {
      const items = await listSpaces(actor);
      expect(items).toHaveLength(1);
      expect(items[0]?.id).toBe(space.id);
      expect(items[0]?.state).toBe('ENDED');
      // 抗探测：与主动结束完全一致（含 endedAt 时间戳），不携带封锁布尔；DB 不落库。
      expect(JSON.stringify(items[0])).not.toContain('blocked');
      expect(items[0]?.endedAt).toBeTruthy();
      const spaceRow = await prisma.sharedSpace.findUniqueOrThrow({ where: { id: space.id } });
      expect(spaceRow.state).toBe('ACTIVE');
      expect(spaceRow.endedAt).toBeNull();
      const detail = await server()
        .get(`/api/v1/memories/notebooks/spaces/${space.id}`)
        .set('Cookie', actor.cookie)
        .expect(200);
      expect((detail.body as { state: string }).state).toBe('ENDED');
    }

    // 解除封锁后恢复原状态（未真实结束）。
    await server()
      .delete(`/api/v1/safety/blocks/${partner.id}`)
      .set('Cookie', owner.cookie)
      .expect(204);
    const restored = await server()
      .get(`/api/v1/memories/notebooks/spaces/${space.id}`)
      .set('Cookie', partner.cookie)
      .expect(200);
    expect((restored.body as { state: string }).state).toBe('ACTIVE');
  });

  it('MEM2-AC-07 共途完成与信友成立都不自动产生书房；加入书房不改变接信状态', async () => {
    const owner = await register('owner');
    const partner = await register('partner');
    await seedPassage(app, {
      progressStatus: 'COMPLETED',
      participants: [{ userId: owner.id }, { userId: partner.id }],
    });
    await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', owner.cookie)
      .send({ counterpartId: partner.id })
      .expect(200);
    await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', partner.cookie)
      .send({ counterpartId: owner.id })
      .expect(200);

    const profileBefore = await server()
      .get('/api/v1/profile/me')
      .set('Cookie', partner.cookie)
      .expect(200);
    const recipientsBefore = await server()
      .get('/api/v1/postcards/recipients')
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(await listSpaces(owner)).toEqual([]);
    expect(await listSpaces(partner)).toEqual([]);

    const space = await createSpace(owner, partner.id);
    await accept(partner, space.invitation?.id as string).expect(200);

    const profileAfter = await server()
      .get('/api/v1/profile/me')
      .set('Cookie', partner.cookie)
      .expect(200);
    const recipientsAfter = await server()
      .get('/api/v1/postcards/recipients')
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(profileAfter.body).toEqual(profileBefore.body);
    expect(recipientsAfter.body).toEqual(recipientsBefore.body);
    expect(
      (await server().get('/api/v1/postcards/transit').set('Cookie', owner.cookie).expect(200))
        .body,
    ).toEqual([]);
  });
});
