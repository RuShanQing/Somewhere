import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createThumbnail,
  probeMedia,
  resolveMediaTools,
  transcodeAudio,
  type MediaTools,
} from '../../src/common/media-processing';

/** 有效 1x1 PNG（虚构像素，不含任何真实用户内容）。 */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** 虚构 PCM WAV：8000 Hz / 单声道 / 8 bit，data 8000 字节 → 1000 ms。 */
function wav(): Uint8Array {
  const dataSize = 8000;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, value: string): void => {
    for (let index = 0; index < value.length; index += 1) {
      bytes[offset + index] = value.charCodeAt(index);
    }
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  ascii(36, 'data');
  view.setUint32(40, dataSize, true);
  return bytes;
}

describe('MEM2-07 · 真实像素缩放 / 转码（本地 ffmpeg / ffprobe 替身）', () => {
  let dir: string;
  let tools: MediaTools;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'somewhere-media-processing-'));
    const resolved = resolveMediaTools();
    // 本机与 CI 若缺少系统二进制，测试必须诚实地失败，而不是放宽断言变绿。
    expect(resolved).not.toBeNull();
    tools = resolved as MediaTools;
    writeFileSync(join(dir, 'sample.png'), Buffer.from(PNG_BASE64, 'base64'));
    writeFileSync(join(dir, 'sample.wav'), wav());
    writeFileSync(join(dir, 'broken.bin'), Buffer.from('not a media file'));
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('AC-07 ffprobe 真实探测图片尺寸与音频时长，不接受客户端自报', () => {
    const image = probeMedia(tools, join(dir, 'sample.png'), 15_000);
    expect(image).toMatchObject({ codecType: 'video', width: 1, height: 1 });
    const audio = probeMedia(tools, join(dir, 'sample.wav'), 15_000);
    expect(audio?.durationMs).toBe(1000);
  });

  it('AC-07 真实像素缩放：产物宽度由 ffprobe 重新核对', () => {
    const result = createThumbnail(
      tools,
      join(dir, 'sample.png'),
      join(dir, 'thumbnail.png'),
      32,
      15_000,
    );
    expect(result).toMatchObject({ ok: true, width: 32 });
  });

  it('AC-07 真实音频转码：单声道 PCM WAV 且时长可核对', () => {
    const result = transcodeAudio(
      tools,
      join(dir, 'sample.wav'),
      join(dir, 'transcoded.wav'),
      8000,
      15_000,
    );
    expect(result.ok).toBe(true);
    expect(result.durationMs).toBe(1000);
  });

  it('AC-07 无扩展名的私有对象 key 仍能被真实探测与缩放', () => {
    writeFileSync(join(dir, 'opaque-key'), Buffer.from(PNG_BASE64, 'base64'));
    expect(probeMedia(tools, join(dir, 'opaque-key'), 15_000)?.width).toBe(1);
    const result = createThumbnail(
      tools,
      join(dir, 'opaque-key'),
      join(dir, 'opaque.thumb.png'),
      32,
      15_000,
    );
    expect(result).toMatchObject({ ok: true, width: 32 });
  });

  it('AC-02 损坏载荷不得伪装成已探测 / 已缩放', () => {
    expect(probeMedia(tools, join(dir, 'broken.bin'), 15_000)).toBeNull();
    expect(
      createThumbnail(tools, join(dir, 'broken.bin'), join(dir, 'bad-thumb.png'), 32, 15_000).ok,
    ).toBe(false);
  });
});
