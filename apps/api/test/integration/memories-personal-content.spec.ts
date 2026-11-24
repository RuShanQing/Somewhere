import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface Account {
  id: string;
  cookie: string;
}

interface ContentNode {
  schemaVersion: number;
  type: string;
  content: Array<{ type: string; content?: unknown; text?: string }>;
}

interface MemoryBody {
  id: string;
  title: string;
  body: string;
  content: ContentNode | null;
  createdAt: string;
  updatedAt: string;
}

function paragraph(text: string): ContentNode {
  return {
    schemaVersion: 1,
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

let sequence = 0;

function uniqueEmail(): string {
  sequence += 1;
  return `mem2-content.${Date.now()}.${sequence}@example.test`;
}

describe('MEM2-01 · 私人手记结构化内容（真实 PostgreSQL）', () => {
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

  async function register(): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: uniqueEmail(), nickname: '手记旅人' }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
    };
  }

  it('MEM2-RED-01 创建带 content 的手记，响应与列表都返回同一份结构化内容', async () => {
    const account = await register();
    const content = paragraph('傍晚的港口有一点咸味。');

    const created = await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', account.cookie)
      .send({ title: '港口的风', body: '傍晚的港口有一点咸味。', content })
      .expect(201);

    expect((created.body as MemoryBody).content).toEqual(content);

    const list = await server()
      .get('/api/v1/memories/personal')
      .set('Cookie', account.cookie)
      .expect(200);
    expect((list.body as { items: MemoryBody[] }).items[0]?.content).toEqual(content);
  });

  it('MEM2-RED-02 旧纯文本手记仍完整可读，content 为 null', async () => {
    const account = await register();

    const created = await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', account.cookie)
      .send({ title: '旧记录', body: '只有纯文本。' })
      .expect(201);

    expect((created.body as MemoryBody).body).toBe('只有纯文本。');
    expect((created.body as MemoryBody).content).toBeNull();
  });

  it('MEM2-RED-03 合法节点可写入，非白名单节点被拒绝且不回显注入内容', async () => {
    const account = await register();

    await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', account.cookie)
      .send({ title: '合法', body: '正文', content: paragraph('正常的一段') })
      .expect(201);

    const response = await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', account.cookie)
      .send({
        title: '注入',
        body: '正文',
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [{ type: 'script', content: 'alert(1)' }],
        },
      })
      .expect(422);

    expect(JSON.stringify(response.body)).not.toContain('alert(1)');
  });

  it('MEM2-RED-04 更新 content 后旧值被替换，他人列表仍不可见', async () => {
    const owner = await register();
    const other = await register();

    const created = await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', owner.cookie)
      .send({ title: '海', body: '风', content: paragraph('第一版') })
      .expect(201);
    const id = (created.body as MemoryBody).id;

    const updated = await server()
      .patch(`/api/v1/memories/personal/${id}`)
      .set('Cookie', owner.cookie)
      .send({ content: paragraph('第二版') })
      .expect(200);
    expect((updated.body as MemoryBody).content).toEqual(paragraph('第二版'));
    expect((updated.body as MemoryBody).body).toBe('第二版');

    const ownerList = await server()
      .get('/api/v1/memories/personal')
      .set('Cookie', owner.cookie)
      .expect(200);
    expect((ownerList.body as { items: MemoryBody[] }).items[0]?.body).toBe('第二版');

    const otherList = await server()
      .get('/api/v1/memories/personal')
      .set('Cookie', other.cookie)
      .expect(200);
    expect((otherList.body as { items: MemoryBody[] }).items).toHaveLength(0);
  });

  it('MEM2-AC 结构化正文总文本超限或为空文档时被拒，错误不回显正文', async () => {
    const account = await register();
    const tooLong = paragraph('字'.repeat(2000));
    const response = await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', account.cookie)
      .send({
        title: '超长',
        body: '正文',
        content: { ...tooLong, content: [...tooLong.content, ...tooLong.content] },
      })
      .expect(422);
    expect(JSON.stringify(response.body)).not.toContain('字'.repeat(20));

    await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', account.cookie)
      .send({
        title: '空文档',
        body: '正文',
        content: { schemaVersion: 1, type: 'doc', content: [] },
      })
      .expect(422);
  });
});
