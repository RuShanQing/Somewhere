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

interface ApiErrorBody {
  code: string;
  message: string;
  requestId: string;
  details?: string[];
}

interface AvatarBody {
  version: number;
  parts: Record<string, string>;
  colors: Record<string, number>;
}

interface ProfileBody {
  userId: string;
  nickname: string;
  avatar: AvatarBody | null;
  email?: unknown;
  passwordHash?: unknown;
}

function validAvatar(): AvatarBody {
  return {
    version: 1,
    parts: {
      face: 'face-round',
      eyes: 'eyes-wide',
      brows: 'brows-bold',
      mouth: 'mouth-smile',
      hair: 'hair-bob',
      accessory: 'acc-glasses',
      top: 'top-hoodie',
      background: 'bg-dots',
    },
    colors: { accessory: 1, top: 0, background: 2 },
  };
}

let sequence = 0;
function avatarEmail(): string {
  sequence += 1;
  return `avatar.${Date.now()}.${sequence}@example.test`;
}

describe('AVATAR · 定制头像（真实 PostgreSQL）', () => {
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

  async function registerAndGetCookie(): Promise<string> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: avatarEmail() }))
      .expect(201);
    return sessionCookiePair(response);
  }

  it('AC-04 部件目录公开可读，八维度 + 三点缀色板，配饰含 none', async () => {
    const response = await server().get('/api/v1/avatar/catalog').expect(200);
    const catalog = response.body as {
      version: number;
      slots: { slot: string; parts: string[] }[];
      palettes: { slot: string; colors: string[] }[];
    };
    expect(catalog.version).toBe(1);
    expect(catalog.slots.map((s) => s.slot)).toEqual([
      'face', 'eyes', 'brows', 'mouth', 'hair', 'accessory', 'top', 'background',
    ]);
    expect(catalog.slots.find((s) => s.slot === 'accessory')!.parts).toContain('none');
    expect(catalog.palettes.map((p) => p.slot)).toEqual(['accessory', 'top', 'background']);
    for (const palette of catalog.palettes) {
      expect(palette.colors).toEqual(['orange', 'blue', 'yellow', 'none']);
    }
  });

  it('AC-01 未定制默认 avatar 为 null；保存合法组合后可持久读取', async () => {
    const cookie = await registerAndGetCookie();

    const initial = await server().get('/api/v1/profile/me').set('Cookie', cookie).expect(200);
    expect((initial.body as ProfileBody).avatar).toBeNull();

    const avatar = validAvatar();
    const updated = await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', cookie)
      .send({ avatar })
      .expect(200);
    const updatedBody = updated.body as ProfileBody;
    expect(updatedBody.avatar).toEqual(avatar);
    expect(updatedBody).not.toHaveProperty('email');
    expect(updatedBody).not.toHaveProperty('passwordHash');

    const reloaded = await server().get('/api/v1/profile/me').set('Cookie', cookie).expect(200);
    expect((reloaded.body as ProfileBody).avatar).toEqual(avatar);
  });

  it('AC-03 传 null 恢复默认头像', async () => {
    const cookie = await registerAndGetCookie();
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', cookie)
      .send({ avatar: validAvatar() })
      .expect(200);

    const reset = await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', cookie)
      .send({ avatar: null })
      .expect(200);
    expect((reset.body as ProfileBody).avatar).toBeNull();
  });

  it('AC-02 / AC-09 白名单外部件、越界色板、非法版本、多余字段均 422 且不落库', async () => {
    const cookie = await registerAndGetCookie();

    const badPart = validAvatar();
    badPart.parts.face = 'face-unknown';
    const partResponse = await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', cookie)
      .send({ avatar: badPart })
      .expect(422);
    expect((partResponse.body as ApiErrorBody).details?.join(',')).toContain('avatar:parts.face');

    const badColor = validAvatar();
    badColor.colors.top = 9;
    const colorResponse = await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', cookie)
      .send({ avatar: badColor })
      .expect(422);
    expect((colorResponse.body as ApiErrorBody).details?.join(',')).toContain('avatar:colors.top');

    const badVersion = { ...validAvatar(), version: 99 };
    const versionResponse = await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', cookie)
      .send({ avatar: badVersion })
      .expect(422);
    expect((versionResponse.body as ApiErrorBody).details?.join(',')).toContain('avatar:version');

    const extraField = { ...validAvatar(), extra: 'x' };
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', cookie)
      .send({ avatar: extraField })
      .expect(422);

    // 非法请求不落库：头像仍为 null
    const reloaded = await server().get('/api/v1/profile/me').set('Cookie', cookie).expect(200);
    expect((reloaded.body as ProfileBody).avatar).toBeNull();
  });

  it('AC-01 一个账号的头像不影响另一个账号', async () => {
    const first = await registerAndGetCookie();
    const second = await registerAndGetCookie();
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', first)
      .send({ avatar: validAvatar() })
      .expect(200);

    const secondProfile = await server().get('/api/v1/profile/me').set('Cookie', second).expect(200);
    expect((secondProfile.body as ProfileBody).avatar).toBeNull();
  });
});