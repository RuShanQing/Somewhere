import type { INestApplication } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  sessionCookiePair,
  startTestApp,
  uploadMedia,
} from './helpers';

/**
 * 真实大小媒体上传全链路（2026-11-16 补丁轮）。
 *
 * 夹具全部由本机 ffmpeg 现场生成的真实编码文件（JPEG / PNG / libopus webm / ID3 mp3），
 * 不使用伪造极小图代表「能上传照片」。走的是二进制流入口，不再受 JSON base64 的 100 KB 限制。
 * `DOC-*` 用例记录仍未修复的缺陷（音频元数据、票据、限流、阻塞），修复时同步更新。
 */

interface Account {
  id: string;
  cookie: string;
}

interface Fixture {
  name: string;
  bytes: Buffer;
}

const fixtures: Record<string, Fixture> = {};
const measurements: string[] = [];

function ffmpeg(args: string[]): void {
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: 'ignore', timeout: 60_000 });
}

function probe(file: string): string {
  return execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration,format_name', '-of', 'default=nw=1', file],
    { encoding: 'utf8', timeout: 30_000 },
  ).trim();
}

describe('MEM2-07 · 真实大小媒体上传全链路（真实 HTTP 黑盒 / ffmpeg 真实编码）', () => {
  let app: INestApplication;
  let storage: string;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    saved.MEDIA_STORAGE_DIR = process.env.MEDIA_STORAGE_DIR;
    saved.MEDIA_AUDIO_SAMPLE_RATE = process.env.MEDIA_AUDIO_SAMPLE_RATE;
    saved.MEDIA_MAX_INFLIGHT_UPLOADS = process.env.MEDIA_MAX_INFLIGHT_UPLOADS;
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-real-'));
    process.env.MEDIA_STORAGE_DIR = storage;
    // 打开转码路径，用于核对「transcoded 声明」与实际下发字节是否一致。
    process.env.MEDIA_AUDIO_SAMPLE_RATE = '16000';
    // 本文件测吞吐与阻塞，把闸门放宽；闸门自身另有专门用例。
    process.env.MEDIA_MAX_INFLIGHT_UPLOADS = '32';

    const dir = mkdtempSync(join(tmpdir(), 'somewhere-fixture-'));
    try {
      const sources: Array<[string, string[]]> = [
        ['photo-47kb.jpg', ['-f', 'lavfi', '-i', 'nullsrc=s=400x300,geq=random(1)*255:128:128', '-frames:v', '1', '-q:v', '12']],
        ['photo-481kb.jpg', ['-f', 'lavfi', '-i', 'nullsrc=s=1100x850,geq=random(1)*255:128:128', '-frames:v', '1', '-q:v', '6']],
        ['photo-518kb.png', ['-f', 'lavfi', '-i', 'nullsrc=s=700x520,geq=random(1)*255:128:128', '-frames:v', '1']],
        ['photo-1_7mb.jpg', ['-f', 'lavfi', '-i', 'nullsrc=s=1750x1350,geq=random(1)*255:128:128', '-frames:v', '1', '-q:v', '1']],
        ['rec-5s.webm', ['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '5', '-c:a', 'libopus']],
        ['rec-60s.webm', ['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '60', '-c:a', 'libopus', '-b:a', '32k']],
        ['tagged.mp3', ['-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '6', '-c:a', 'libmp3lame', '-b:a', '64k', '-metadata', 'title=我的录音', '-metadata', 'artist=某人的卧室', '-metadata', 'comment=GPS 39.9042,116.4074']],
      ];
      for (const [name, args] of sources) {
        ffmpeg([...args, join(dir, name)]);
        fixtures[name] = { name, bytes: readFileSync(join(dir, name)) };
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    app = await startTestApp();
    await ensureCitiesSeeded(app);
  });

  afterAll(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    await closeTestApp(app);
    rmSync(storage, { recursive: true, force: true });
    for (const line of measurements) {
      process.stdout.write(`${line}\n`);
    }
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function register(): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-real.${randomUUID()}@example.test`, nickname: '真实上传' }))
      .expect(201);
    return { id: (response.body as { id: string }).id, cookie: sessionCookiePair(response) };
  }

  function upload(
    cookie: string,
    bytes: Buffer,
    contentType = 'image/jpeg',
    fileName = 'sample',
  ): Promise<request.Response> {
    return uploadMedia(app, cookie, bytes, { fileName, contentType });
  }

  function read(cookie: string, mediaId: string, query = ''): Promise<request.Response> {
    return server().get(`/api/v1/media/assets/${mediaId}/bytes${query}`).set('Cookie', cookie);
  }

  function storedFiles(): string[] {
    return readdirSync(storage).sort();
  }

  function playable(bytes: Buffer, ext: string): string {
    const dir = mkdtempSync(join(tmpdir(), 'somewhere-probe-'));
    const file = join(dir, `probe.${ext}`);
    writeFileSync(file, bytes);
    try {
      return probe(file);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('AC-1 真实照片 481 KB / 518 KB PNG / 1.7 MB 都能上传、读回并解码', async () => {
    const owner = await register();
    const results: string[] = [];
    for (const name of ['photo-481kb.jpg', 'photo-518kb.png', 'photo-1_7mb.jpg']) {
      const fixture = fixtures[name] as Fixture;
      const type = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
      const created = await upload(owner.cookie, fixture.bytes, type, name);
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ state: 'READY', kind: 'IMAGE' });

      const mediaId = (created.body as { mediaId: string }).mediaId;
      const bytes = await read(owner.cookie, mediaId);
      expect(bytes.status).toBe(200);
      const detail = playable(bytes.body as Buffer, name.endsWith('.png') ? 'png' : 'jpg');
      results.push(
        `${(fixture.bytes.length / 1024).toFixed(0)}KB→读取 ${(bytes.body as Buffer).length}B/${detail.split('\n').pop()}`,
      );
    }
    measurements.push(`[REAL] 大图上传：${results.join('；')}`);
  });

  it('AC-1 47 KB 真实 JPEG 上传后剥离元数据，读回字节与 byteSize 一致', async () => {
    const owner = await register();
    const fixture = fixtures['photo-47kb.jpg'] as Fixture;
    const created = await upload(owner.cookie, fixture.bytes, 'image/jpeg', 'photo-47kb.jpg');
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ state: 'READY', kind: 'IMAGE', mimeType: 'image/jpeg' });

    const mediaId = (created.body as { mediaId: string }).mediaId;
    const bytes = await read(owner.cookie, mediaId);
    const detail = playable(bytes.body as Buffer, 'jpg');
    measurements.push(
      `[REAL] 47 KB JPEG：原始 ${fixture.bytes.length}B，byteSize=${String((created.body as { byteSize: number }).byteSize)}B，读回 ${(bytes.body as Buffer).length}B，${detail.replace(/\n/g, ' ')}`,
    );
    expect(bytes.status).toBe(200);
    expect((created.body as { byteSize: number }).byteSize).toBe((bytes.body as Buffer).length);
    expect((bytes.body as Buffer).length).toBeLessThanOrEqual(fixture.bytes.length);
  });

  it('AC-1/3 5 秒真实录音（51 KB webm）可上传、探测时长、读回仍是可解码音频', async () => {
    const owner = await register();
    const fixture = fixtures['rec-5s.webm'] as Fixture;
    const before = storedFiles().length;
    const created = await upload(owner.cookie, fixture.bytes, 'audio/webm', 'rec-5s.webm');
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ state: 'READY', kind: 'AUDIO', mimeType: 'audio/webm' });
    const durationMs = (created.body as { durationMs: number | null }).durationMs;
    expect(durationMs).not.toBeNull();
    expect(Math.round((durationMs as number) / 1000)).toBe(5);

    const mediaId = (created.body as { mediaId: string }).mediaId;
    const bytes = await read(owner.cookie, mediaId);
    expect(bytes.status).toBe(200);
    const detail = playable(bytes.body as Buffer, 'webm');
    const written = storedFiles().slice(before);
    measurements.push(
      `[REAL] 51 KB webm：READY，durationMs=${durationMs}，transcoded=${String((created.body as { transcoded: boolean }).transcoded)}，读回 ${(bytes.body as Buffer).length}B，落盘新增 ${written.length} 个文件，${detail.replace(/\n/g, ' ')}`,
    );
    // DOC-4 取证：开启转码后仍多写一份 .wav，但下发的是原始 webm。
    expect(written.length).toBe(2);
    expect((bytes.body as Buffer).equals(fixture.bytes)).toBe(true);
  });

  it('AC-1 60 秒真实录音（381 KB，MediaRecorder 量级）可上传并探测出约 60 秒时长', async () => {
    const owner = await register();
    const fixture = fixtures['rec-60s.webm'] as Fixture;
    const created = await upload(owner.cookie, fixture.bytes, 'audio/webm', 'rec-60s.webm');
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ state: 'READY', kind: 'AUDIO' });
    const durationMs = (created.body as { durationMs: number | null }).durationMs;
    measurements.push(
      `[REAL] 60s webm（${(fixture.bytes.length / 1024).toFixed(0)} KB）：READY，durationMs=${durationMs}`,
    );
    expect(durationMs).not.toBeNull();
    expect(Math.round((durationMs as number) / 1000)).toBe(60);
  });

  it('DOC-5 音频容器元数据未剥离：ID3 里的「GPS」原样随字节返回', async () => {
    const owner = await register();
    const fixture = fixtures['tagged.mp3'] as Fixture;
    const created = await upload(owner.cookie, fixture.bytes, 'audio/mpeg', 'tagged.mp3');
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;
    const bytes = await read(owner.cookie, mediaId);
    expect(bytes.status).toBe(200);
    const served = bytes.body as Buffer;
    const leaked = ['TIT2', 'TPE1', 'GPS 39.9042'].filter((needle) =>
      served.includes(Buffer.from(needle)),
    );
    measurements.push(
      `[REAL] mp3 元数据：state=${String((created.body as { state: string }).state)}，仍含 ${leaked.join(' / ') || '无'}`,
    );
    expect(leaked).toEqual(['TIT2', 'TPE1', 'GPS 39.9042']);
  });

  it('DOC-6 票据默认不签发且字节端点根本不接受 ticket 参数', async () => {
    const owner = await register();
    const fixture = fixtures['photo-47kb.jpg'] as Fixture;
    const created = await upload(owner.cookie, fixture.bytes);
    const mediaId = (created.body as { mediaId: string }).mediaId;

    const ticket = await server()
      .post('/api/v1/memories/notebooks/media/tickets')
      .set('Cookie', owner.cookie)
      .send({ mediaId });
    expect(ticket.status).toBe(201);
    expect((ticket.body as { ticket: string | null }).ticket).toBeNull();

    const withTicket = await read(owner.cookie, mediaId, `?ticket=${randomUUID()}`);
    const withoutTicket = await read(owner.cookie, mediaId);
    measurements.push(
      `[REAL] 票据：默认 ticket=null，decision=${String((ticket.body as { decision: string }).decision)}；带未知 ticket 参数→${withTicket.status}，不带→${withoutTicket.status}`,
    );
    expect(withTicket.status).toBe(422);
    expect(withoutTicket.status).toBe(200);
  });

  it('DOC-7 上传仍无请求级速率限制：同一账号连续 15 次真实上传全部成功', async () => {
    const owner = await register();
    const fixture = fixtures['photo-47kb.jpg'] as Fixture;
    const startedAt = Date.now();
    const statuses: number[] = [];
    for (let index = 0; index < 15; index += 1) {
      statuses.push((await upload(owner.cookie, fixture.bytes)).status);
    }
    const elapsed = Date.now() - startedAt;
    measurements.push(
      `[REAL] 速率：15 次连续上传耗时 ${elapsed}ms，状态=${[...new Set(statuses)].join('/')}（429=${statuses.filter((code) => code === 429).length}）`,
    );
    expect(statuses.every((code) => code === 201)).toBe(true);
  });

  it('DOC-7b 上传请求内同步 spawn ffmpeg / ffprobe：录音上传仍被串行化', async () => {
    const owner = await register();
    const fixture = fixtures['rec-5s.webm'] as Fixture;
    const latency = async (): Promise<number> => {
      const start = Date.now();
      await server().get('/api/v1/health').expect(200);
      return Date.now() - start;
    };

    await latency();
    const baseline: number[] = [];
    for (let index = 0; index < 3; index += 1) {
      baseline.push(await latency());
    }

    const singleStart = Date.now();
    expect((await upload(owner.cookie, fixture.bytes, 'audio/webm')).status).toBe(201);
    const single = Date.now() - singleStart;

    const burstStart = Date.now();
    const uploads = Array.from({ length: 8 }, () =>
      upload(owner.cookie, fixture.bytes, 'audio/webm').then((r) => r),
    );
    const probes: number[] = [];
    for (let index = 0; index < 5; index += 1) {
      probes.push(await latency());
    }
    const results = await Promise.all(uploads);
    const burst = Date.now() - burstStart;

    measurements.push(
      `[REAL] 阻塞：健康检查基线 max ${Math.max(...baseline)}ms；8 并发录音上传 ${burst}ms（单次 ${single}ms，约 ${(burst / single).toFixed(1)}×）；期间健康检查 ${probes.join('/')}ms`,
    );
    expect(results.every((response) => response.status === 201)).toBe(true);
    // 闸门放宽后仍是线性排队：证明 execFileSync 的阻塞没有被闸门消除。
    expect(burst).toBeGreaterThan(single * 3);
  });

  it('AC-3 真实照片走完 上传 → 插入书页 → 正式发布 → 成员读取 → 解码 全链路', async () => {
    const owner = await register();
    const partnerResponse = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-real.partner.${randomUUID()}@example.test`, nickname: '书房伙伴' }))
      .expect(201);
    const partner: Account = {
      id: (partnerResponse.body as { id: string }).id,
      cookie: sessionCookiePair(partnerResponse),
    };
    const space = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const spaceId = (space.body as { id: string }).id;
    await server()
      .post(
        `/api/v1/memories/notebooks/invitations/${(space.body as { invitation: { id: string } }).invitation.id}/accept`,
      )
      .set('Cookie', partner.cookie)
      .expect(200);
    const volume = await server()
      .post(`/api/v1/memories/notebooks/spaces/${spaceId}/volumes`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(201);
    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${(volume.body as { id: string }).id}/entries`;

    const fixture = fixtures['photo-481kb.jpg'] as Fixture;
    const created = await upload(owner.cookie, fixture.bytes, 'image/jpeg', 'photo-481kb.jpg');
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;

    const entry = await server()
      .post(entriesPath)
      .set('Cookie', owner.cookie)
      .send({
        kind: 'NOTE',
        title: '带真实照片的书页',
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [{ type: 'imageCard', attrs: { mediaId } }],
        },
      })
      .expect(201);
    const entryId = (entry.body as { id: string }).id;
    const query = `?entryId=${entryId}`;
    expect((await read(partner.cookie, mediaId, query)).status).toBe(404);

    await server()
      .post(`${entriesPath}/${entryId}/publish`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(200);

    const partnerBytes = await read(partner.cookie, mediaId, query);
    expect(partnerBytes.status).toBe(200);
    expect(partnerBytes.headers['content-type']).toContain('image/jpeg');
    const detail = playable(partnerBytes.body as Buffer, 'jpg');
    measurements.push(
      `[REAL] 全链路：481 KB 照片插入书页 → 草稿期伙伴 404 → 发布后伙伴 ${partnerBytes.status}，${(partnerBytes.body as Buffer).length}B，${detail.replace(/\n/g, ' ')}`,
    );
  });
});
