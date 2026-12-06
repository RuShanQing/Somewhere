import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { registerPayload, seedAdminSession, sessionCookiePair } from './helpers';

export interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

export interface Account {
  id: string;
  nickname: string;
  email: string;
  cookie: string;
}

export interface ApiErrorBody {
  code: string;
  details?: string[];
}

export interface OwnStoryBody {
  id: string;
  reviewStatus: string;
  publishedAt: string | null;
  removedBy: string | null;
  lastDecisionReason: string | null;
}

export interface PublicListBody {
  items: Array<{ id: string; title: string; publishedAt: string }>;
  nextCursor: string | null;
}

export interface PublishedPatrolBody {
  items: Array<{
    id: string;
    title: string;
    body: string;
    authorNickname: string;
    city: CityBody;
    publishedAt: string;
    privacyFlags: string[];
  }>;
  nextCursor: string | null;
}

export const RAIN_BODY = '雨落在旧书店的玻璃上，雨夜里读书的人都很安静，只有翻页的声音。';
export const CODE_BODY = '最近沉迷编程和棋盘游戏，周末都在写代码，键盘声代替了街上的喧闹。';

let sequence = 0;
function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `story-sem.${prefix}.${Date.now()}.${sequence}@example.test`;
}

/** ROLES-P0-08 语义检索与巡检测试共用的黑盒夹具（只走 HTTP 与必要的 DB 断言）。 */
export function createStoryFixtures(app: INestApplication) {
  const prisma = app.get(PrismaService);
  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function register(prefix: string): Promise<Account> {
    const email = uniqueEmail(prefix);
    const nickname = `${prefix}作者`;
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email, nickname }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      nickname,
      email,
      cookie: sessionCookiePair(response),
    };
  }

  async function cityAt(index: number): Promise<CityBody> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as CityBody[])[index];
    if (!city) {
      throw new Error(`城市目录不足 ${index + 1} 条`);
    }
    return city;
  }

  async function makeAdmin(): Promise<Account> {
    const { admin, cookie } = await seedAdminSession(app);
    return { id: admin.id, nickname: admin.displayName, email: admin.email, cookie };
  }

  async function createStory(
    account: Account,
    input: {
      cityId: string;
      title: string;
      body?: string;
      topicTags?: string[];
      acceptsPassageInvites?: boolean;
    },
  ): Promise<OwnStoryBody> {
    const response = await server()
      .post('/api/v1/stories')
      .set('Cookie', account.cookie)
      .send({
        cityId: input.cityId,
        title: input.title,
        body: input.body ?? RAIN_BODY,
        topicTags: input.topicTags ?? ['雨天'],
        ...(input.acceptsPassageInvites ? { acceptsPassageInvites: true } : {}),
      })
      .expect(201);
    return response.body as OwnStoryBody;
  }

  async function submitStory(account: Account, id: string): Promise<void> {
    await server().post(`/api/v1/stories/${id}/submit`).set('Cookie', account.cookie).expect(200);
  }

  async function decide(
    admin: Account,
    id: string,
    action: 'APPROVE' | 'REJECT' | 'REMOVE',
    reasonCode?: string,
  ): Promise<void> {
    await server()
      .post(`/api/v1/moderation/stories/${id}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action, ...(reasonCode ? { reasonCode } : {}) })
      .expect(200);
  }

  async function publish(
    author: Account,
    admin: Account,
    input: {
      cityId: string;
      title: string;
      body?: string;
      topicTags?: string[];
      acceptsPassageInvites?: boolean;
    },
  ): Promise<OwnStoryBody> {
    const draft = await createStory(author, input);
    await submitStory(author, draft.id);
    await decide(admin, draft.id, 'APPROVE');
    return draft;
  }

  async function listPublic(query: string, cookie?: string): Promise<PublicListBody> {
    const req = server().get(`/api/v1/stories${query}`);
    if (cookie) {
      req.set('Cookie', cookie);
    }
    const response = await req.expect(200);
    return response.body as PublicListBody;
  }

  async function hasVector(storyId: string): Promise<boolean> {
    const rows = await prisma.$queryRaw<Array<{ has: boolean }>>`
      SELECT story_embedding IS NOT NULL AS "has" FROM stories WHERE id = ${storyId}::uuid`;
    return rows[0]!.has;
  }

  async function clearVector(storyId: string): Promise<void> {
    await prisma.$executeRaw`UPDATE stories SET story_embedding = NULL WHERE id = ${storyId}::uuid`;
  }

  async function setProfile(account: Account, cityId: string): Promise<void> {
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', account.cookie)
      .send({ cityId, receptionMode: 'OPEN' })
      .expect(200);
  }

  return {
    prisma,
    server,
    register,
    cityAt,
    makeAdmin,
    createStory,
    submitStory,
    decide,
    publish,
    listPublic,
    hasVector,
    clearVector,
    setProfile,
  };
}