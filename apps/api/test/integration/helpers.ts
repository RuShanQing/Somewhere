import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import { createApp } from '../../src/app.factory';
import { hashPassword } from '../../src/modules/auth/domain/password-hashing';
import { ProfileService } from '../../src/modules/profile/profile.service';
import { PrismaService } from '../../src/prisma/prisma.service';

interface CitySeed {
  name: string;
  countryCode: string;
  lat: number;
  lon: number;
}

interface TaxonomySeed {
  kind: 'TOPIC' | 'LANGUAGE';
  code: string;
  label: string;
  sortOrder: number;
}

let cachedTaxonomySeed: TaxonomySeed[] | null = null;
function loadTaxonomySeed(): TaxonomySeed[] {
  if (!cachedTaxonomySeed) {
    cachedTaxonomySeed = JSON.parse(
      readFileSync(resolve(process.cwd(), 'prisma/data/taxonomy.json'), 'utf8'),
    ) as TaxonomySeed[];
  }
  return cachedTaxonomySeed;
}

export const SESSION_COOKIE_NAME = 'user_token';
export const ADMIN_COOKIE_NAME = 'admin_token';

export interface RegisterPayload {
  email: string;
  password: string;
  nickname: string;
  adultConfirmed: boolean;
}

export function registerPayload(overrides: Partial<RegisterPayload> = {}): RegisterPayload {
  return {
    email: 'traveler@example.test',
    password: 'fictional-passphrase-1',
    nickname: '海边写信的人',
    adultConfirmed: true,
    ...overrides,
  };
}

export async function startTestApp(): Promise<INestApplication> {
  const app = await createApp({ logger: false });
  await app.init();
  return app;
}

export async function closeTestApp(app: INestApplication): Promise<void> {
  await app.close();
}

export interface UploadOverrides {
  fileName?: string;
  requestKey?: string;
  contentType?: string;
}

/**
 * 上传私有媒体：请求体是文件字节本身（不是 JSON base64），与浏览器 `fetch(body: File)` 一致。
 * 默认 Content-Type 用 `application/octet-stream`；需要验证媒体类型时显式传入。
 */
export function uploadMedia(
  app: INestApplication,
  cookie: string,
  bytes: Uint8Array | Buffer,
  overrides: UploadOverrides = {},
): request.Test {
  const query = new URLSearchParams({
    fileName: overrides.fileName ?? 'sample',
    copyrightConfirmed: 'true',
  });
  if (overrides.requestKey !== undefined) {
    query.set('requestKey', overrides.requestKey);
  }
  return request(app.getHttpServer())
    .post(`/api/v1/media/uploads/stream?${query.toString()}`)
    .set('Cookie', cookie)
    .set('Content-Type', overrides.contentType ?? 'application/octet-stream')
    .send(Buffer.from(bytes));
}

export async function resetDatabase(app: INestApplication): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL ?? '';
  if (!databaseUrl.toLowerCase().includes('test')) {
    throw new Error('拒绝清空非测试数据库');
  }
  const prisma = app.get(PrismaService);
  // 等待在途名片向量异步任务，避免 TRUNCATE 与异步写回竞态
  await app.get(ProfileService).waitForPendingEmbeddings();
  // cities 是静态目录，跨测试保留；清空业务表后幂等重插预置词表，防止用例间污染
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "platform_taxonomy_audits", "platform_taxonomies", "city_delivery_bucket_snapshots", "daily_operational_metrics", "literature_audit_records", "literature_sync_records", "literary_daily_issue_revisions", "literary_daily_issues", "literary_public_grants", "literary_approvals", "literary_versions", "literary_works", "account_restriction_orders", "admin_account_audit_logs", "admins", "notifications", "reports", "diary_pages", "passage_invitations", "personal_memories", "penpal_consents", "user_blocks", "passage_events", "passage_participants", "passages", "story_review_actions", "stories", "postcard_drafts", "postcards", "media_contexts", "media_reservations", "media_usage", "media_assets", "postcard_references", "notebook_surprises", "notebook_entries", "volume_seal_confirmations", "volume_chapters", "annual_volumes", "shared_space_invitations", "shared_space_memberships", "shared_spaces", "profiles", "account_tokens", "sessions", "users" RESTART IDENTITY CASCADE',
  );
  await prisma.platformTaxonomy.createMany({
    data: loadTaxonomySeed().map((item) => ({
      kind: item.kind,
      code: item.code,
      label: item.label,
      sortOrder: item.sortOrder,
      isActive: true,
    })),
    skipDuplicates: true,
  });
}

export interface AdminFixture {
  id: string;
  email: string;
  password: string;
  displayName: string;
  role: 'SUPER_ADMIN' | 'CONTENT_MODERATOR';
}

/**
 * 测试夹具：直接写入独立 admins 账号池（不经过 HTTP，避免依赖账号池接口本身）。
 * 管理员没有 C 端账号；需要后台请求时用 loginAsAdmin 换取 admin_token。
 */
export async function createAdmin(
  app: INestApplication,
  overrides: Partial<Omit<AdminFixture, 'id'>> & { isActive?: boolean } = {},
): Promise<AdminFixture> {
  const prisma = app.get(PrismaService);
  const email = overrides.email ?? `admin.${randomUUID().slice(0, 8)}@example.test`;
  const password = overrides.password ?? 'fictional-admin-passphrase';
  const displayName = overrides.displayName ?? '测试管理员';
  const role = overrides.role ?? 'SUPER_ADMIN';
  const admin = await prisma.admin.create({
    data: {
      emailNormalized: email,
      displayName,
      passwordHash: await hashPassword(password),
      role,
      isActive: overrides.isActive ?? true,
    },
  });
  return { id: admin.id, email, password, displayName, role };
}

/** 通过真实登录端点换取 admin_token Cookie 片段。 */
export async function loginAsAdmin(
  app: INestApplication,
  admin: Pick<AdminFixture, 'email' | 'password'>,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/api/v1/admin/auth/login')
    .send({ email: admin.email, password: admin.password })
    .expect(200);
  return adminCookiePair(response);
}

/** 一步创建管理员并登录，返回账号与 Cookie。 */
export async function seedAdminSession(
  app: INestApplication,
  overrides: Partial<Omit<AdminFixture, 'id'>> & { isActive?: boolean } = {},
): Promise<{ admin: AdminFixture; cookie: string }> {
  const admin = await createAdmin(app, overrides);
  const cookie = await loginAsAdmin(app, admin);
  return { admin, cookie };
}

/** 直接运行 vitest 时也能保证城市目录存在（正常由 prepare-test-db 写入）。 */
export async function ensureCitiesSeeded(app: INestApplication): Promise<void> {
  const prisma = app.get(PrismaService);
  if ((await prisma.city.count()) >= 30) {
    return;
  }
  const cities = JSON.parse(
    readFileSync(resolve(process.cwd(), 'prisma/data/cities.json'), 'utf8'),
  ) as CitySeed[];

  for (const city of cities) {
    await prisma.city.upsert({
      where: { name_countryCode: { name: city.name, countryCode: city.countryCode } },
      update: { centroidLat: city.lat, centroidLon: city.lon },
      create: {
        name: city.name,
        countryCode: city.countryCode,
        centroidLat: city.lat,
        centroidLon: city.lon,
      },
    });
  }
}

export interface PassageFixtureParticipant {
  userId: string;
  consentState?: 'ALLOW' | 'PAUSED' | 'CLOSED';
  archivedAt?: Date | null;
}

export interface PassageFixtureInput {
  topic?: string;
  kind?: 'ONE_OFF' | 'ONGOING';
  progressStatus?: 'ACTIVE' | 'COMPLETED' | 'ENDED';
  bilateralDeliveredAt?: Date | null;
  endedAt?: Date | null;
  participants: PassageFixtureParticipant[];
}

/**
 * 测试夹具：直接写入共途三表。
 * 生产代码不提供 HTTP 创建入口；夹具用于让测试从外部验证状态与权限，
 * 不调用 PassageService 的内部 helper 代替断言。
 */
export async function seedPassage(
  app: INestApplication,
  input: PassageFixtureInput,
): Promise<{ id: string }> {
  const prisma = app.get(PrismaService);
  const id = randomUUID();
  const topic = input.topic ?? '海边的冬天';
  const kind = input.kind ?? 'ONE_OFF';
  const progressStatus = input.progressStatus ?? 'ACTIVE';
  const now = new Date();
  const completedAt = progressStatus === 'COMPLETED' ? now : null;
  const bilateralDeliveredAt =
    input.bilateralDeliveredAt !== undefined
      ? input.bilateralDeliveredAt
      : completedAt;
  const endedAt = progressStatus === 'ENDED' ? (input.endedAt ?? now) : null;

  await prisma.$executeRawUnsafe(
    'INSERT INTO "passages" ("id", "topic", "kind", "progress_status", "bilateral_delivered_at", "completed_at", "ended_at", "created_at", "updated_at") VALUES ($1::uuid, $2, $3::"PassageKind", $4::"PassageProgressStatus", $5, $6, $7, NOW(), NOW())',
    id,
    topic,
    kind,
    progressStatus,
    bilateralDeliveredAt,
    completedAt,
    endedAt,
  );

  for (const participant of input.participants) {
    const consentState = participant.consentState ?? 'ALLOW';
    await prisma.$executeRawUnsafe(
      'INSERT INTO "passage_participants" ("passage_id", "user_id", "consent_state", "paused_at", "last_confirmed_at", "archived_at") VALUES ($1::uuid, $2::uuid, $3::"PassageConsentState", $4, NOW(), $5)',
      id,
      participant.userId,
      consentState,
      consentState === 'PAUSED' ? new Date() : null,
      participant.archivedAt ?? null,
    );
  }

  const actorId = input.participants[0]?.userId;
  if (actorId) {
    await prisma.$executeRawUnsafe(
      'INSERT INTO "passage_events" ("id", "passage_id", "actor_id", "event_type", "created_at") VALUES ($1::uuid, $2::uuid, $3::uuid, \'CREATED\', NOW())',
      randomUUID(),
      id,
      actorId,
    );
  }

  return { id };
}

interface SetCookieCarrier {
  headers: { 'set-cookie'?: string[] | string };
}

export function readSetCookies(response: SetCookieCarrier): string[] {
  const raw = response.headers['set-cookie'];
  if (!raw) {
    return [];
  }
  return Array.isArray(raw) ? raw : [raw];
}

/** 返回可直接放入 Cookie 请求头的 `name=value` 片段。 */
export function sessionCookiePair(response: SetCookieCarrier): string {
  const cookie = readSetCookies(response).find((item) => item.startsWith(`${SESSION_COOKIE_NAME}=`));
  if (!cookie) {
    throw new Error('响应中没有会话 Cookie');
  }
  return cookie.split(';')[0] ?? '';
}

export function findSessionCookie(response: SetCookieCarrier): string | undefined {
  return readSetCookies(response).find((item) => item.startsWith(`${SESSION_COOKIE_NAME}=`));
}

/** 返回可直接放入 Cookie 请求头的 admin_token 片段。 */
export function adminCookiePair(response: SetCookieCarrier): string {
  const cookie = readSetCookies(response).find((item) => item.startsWith(`${ADMIN_COOKIE_NAME}=`));
  if (!cookie) {
    throw new Error('响应中没有管理台 Cookie');
  }
  return cookie.split(';')[0] ?? '';
}

export function findAdminCookie(response: SetCookieCarrier): string | undefined {
  return readSetCookies(response).find((item) => item.startsWith(`${ADMIN_COOKIE_NAME}=`));
}

export function isClearingCookie(setCookie: string | undefined): boolean {
  if (!setCookie) {
    return false;
  }
  return /Expires=Thu, 01 Jan 1970|Max-Age=0/i.test(setCookie);
}
