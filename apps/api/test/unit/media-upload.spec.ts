import { describe, expect, it } from 'vitest';
import { scanUpload } from '../../src/common/media-readiness';
import {
  deriveUploadState,
  detectMedia,
  isPublishable,
  type DetectedMedia,
} from '../../src/common/media-upload';

const encoder = new TextEncoder();

/** 最小虚构 JPEG：SOI + APP0 + SOS + 少量图像数据 + EOI，不含真实照片。 */
function jpeg(): Uint8Array {
  return Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02, 0x01, 0x02, 0x03, 0xff,
    0xd9,
  ]);
}

/** 最小虚构 PNG：8 字节签名 + IHDR 长度与类型。 */
function png(): Uint8Array {
  return Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48,
    0x44, 0x52,
  ]);
}

/** 虚构 PCM WAV：8000 Hz / 单声道 / 8 bit，data 8000 字节 → 时长 1000 ms。 */
function wav(durationMs = 1000): Uint8Array {
  const sampleRate = 8000;
  const byteRate = sampleRate;
  const dataSize = Math.floor((byteRate * durationMs) / 1000);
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
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  ascii(36, 'data');
  view.setUint32(40, dataSize, true);
  return bytes;
}

function readyInput(overrides: Partial<Parameters<typeof deriveUploadState>[0]> = {}) {
  return {
    scanVerdict: 'CLEAN' as const,
    detected: { kind: 'IMAGE', mimeType: 'image/jpeg', durationMs: null } satisfies DetectedMedia,
    metadataStripped: true,
    thumbnailReady: true,
    ...overrides,
  };
}

describe('MEM2-07 · 私有媒体上传纯策略（RED）', () => {
  it('AC-02 服务端真实探测 JPEG / PNG 类型，不依赖客户端自报', () => {
    expect(detectMedia(jpeg())).toEqual({
      kind: 'IMAGE',
      mimeType: 'image/jpeg',
      durationMs: null,
    });
    expect(detectMedia(png())?.mimeType).toBe('image/png');
  });

  it('AC-02 服务端从 WAV 头推导真实时长', () => {
    expect(detectMedia(wav(1000))).toMatchObject({
      kind: 'AUDIO',
      mimeType: 'audio/wav',
      durationMs: 1000,
    });
  });

  it('AC-02 未知或空载荷不得伪装成已探测', () => {
    expect(detectMedia(new Uint8Array(0))).toBeNull();
    expect(detectMedia(encoder.encode('not a media file'))).toBeNull();
  });

  it('AC-02 隔离样本绝不进入 READY', () => {
    const sample = encoder.encode('prefixSOMEWHERE_LOCAL_AUDIT_QUARANTINE_SAMPLEsuffix');
    expect(deriveUploadState(readyInput({ scanVerdict: scanUpload(sample).verdict }))).toBe(
      'QUARANTINED',
    );
  });

  it('AC-02 探测失败或元数据未剥离时诚实失败，不产生假 READY', () => {
    expect(deriveUploadState(readyInput({ detected: null }))).toBe('FAILED');
    expect(deriveUploadState(readyInput({ metadataStripped: false }))).toBe('FAILED');
    expect(deriveUploadState(readyInput({ thumbnailReady: false }))).toBe('FAILED');
  });

  it('AC-02 全部前置通过才 READY，且只有 READY 可发布 / 播放', () => {
    expect(deriveUploadState(readyInput())).toBe('READY');
    expect(isPublishable('READY')).toBe(true);
    expect(isPublishable('PENDING')).toBe(false);
    expect(isPublishable('QUARANTINED')).toBe(false);
    expect(isPublishable('FAILED')).toBe(false);
  });
});
