/**
 * MEM2-07 媒体上传纯策略：从文件字节本身探测类型与时长，并判定是否允许进入 READY。
 *
 * 与 `media-readiness.ts` 的治理策略分开：本文件不依赖 NestJS / Prisma / 数据库 / 对象存储，
 * 不读写文件、不签发票据。它只回答「字节是否是可识别的媒体」与「前置条件是否齐备」；
 * 探测不到就诚实返回 null / FAILED，绝不产生假 READY。
 */

export type MediaUploadKind = 'IMAGE' | 'AUDIO';
export type MediaAssetState = 'PENDING' | 'READY' | 'QUARANTINED' | 'FAILED';

export interface DetectedMedia {
  kind: MediaUploadKind;
  mimeType: string;
  durationMs: number | null;
}

export interface UploadStateInput {
  scanVerdict: 'QUARANTINED' | 'CLEAN' | 'REJECTED';
  detected: DetectedMedia | null;
  metadataStripped: boolean;
  thumbnailReady: boolean;
}

const JPEG_SIGNATURE = Uint8Array.from([0xff, 0xd8, 0xff]);
const PNG_SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBM_SIGNATURE = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3]);

function startsWith(bytes: Uint8Array, signature: Uint8Array): boolean {
  if (bytes.length < signature.length) {
    return false;
  }
  return signature.every((value, index) => bytes[index] === value);
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  if (offset < 0 || offset + length > bytes.length) {
    return '';
  }
  let value = '';
  for (let index = offset; index < offset + length; index += 1) {
    value += String.fromCharCode(bytes[index] ?? 0);
  }
  return value;
}

/** 只解析 PCM WAV 的 fmt / data chunk；chunk 损坏或字节率非法时返回 null。 */
function detectWav(bytes: Uint8Array): DetectedMedia | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let byteRate = 0;
  let dataSize = 0;
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const chunkId = readAscii(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const dataOffset = offset + 8;
    if (dataOffset + chunkSize > bytes.length) {
      return null;
    }
    if (chunkId === 'fmt ') {
      if (chunkSize < 16 || view.getUint16(dataOffset, true) !== 1) {
        return null;
      }
      byteRate = view.getUint32(dataOffset + 8, true);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }
    // RIFF chunk 按偶数字节对齐。
    offset = dataOffset + chunkSize + (chunkSize % 2);
  }

  if (byteRate <= 0 || dataSize <= 0) {
    return null;
  }
  return {
    kind: 'AUDIO',
    mimeType: 'audio/wav',
    durationMs: Math.round((dataSize / byteRate) * 1000),
  };
}

/**
 * 服务端真实探测：只信任文件头，不接受客户端自报 MIME。
 * 无法从头部可靠推导时长的格式返回 durationMs=null，由状态机拒绝发布。
 */
export function detectMedia(bytes: Uint8Array): DetectedMedia | null {
  if (startsWith(bytes, JPEG_SIGNATURE)) {
    return { kind: 'IMAGE', mimeType: 'image/jpeg', durationMs: null };
  }
  if (startsWith(bytes, PNG_SIGNATURE)) {
    return { kind: 'IMAGE', mimeType: 'image/png', durationMs: null };
  }
  if (readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WAVE') {
    return detectWav(bytes);
  }
  const mpegFrameSync = bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0;
  if (readAscii(bytes, 0, 3) === 'ID3' || mpegFrameSync) {
    return { kind: 'AUDIO', mimeType: 'audio/mpeg', durationMs: null };
  }
  if (startsWith(bytes, WEBM_SIGNATURE)) {
    return { kind: 'AUDIO', mimeType: 'audio/webm', durationMs: null };
  }
  return null;
}

/**
 * 扫描、探测、元数据去除与缩略图条件全部通过才 READY；音频还必须有可核对的时长。
 *
 * `metadataStripped` 只覆盖图片（JPEG / PNG）的不可见元数据；音频容器标签
 * （ID3 / webm tags）不在本地替身的剥离范围，不得据此宣称音频已净化。
 */
export function deriveUploadState(input: UploadStateInput): MediaAssetState {
  if (input.scanVerdict === 'QUARANTINED') {
    return 'QUARANTINED';
  }
  if (input.scanVerdict === 'REJECTED') {
    return 'FAILED';
  }
  if (!input.detected || !input.metadataStripped || !input.thumbnailReady) {
    return 'FAILED';
  }
  if (input.detected.kind === 'AUDIO' && input.detected.durationMs === null) {
    return 'FAILED';
  }
  return 'READY';
}

export function isPublishable(state: MediaAssetState): boolean {
  return state === 'READY';
}

/**
 * 单文件上传的技术内存上限：**不是产品配额**，只是为了给「原始流逐块计数」一个有限边界。
 *
 * 依据：上传全程把字节留在内存里（后续处理和解码也在内存里完成），
 * 25 MB 的单文件在缺省 4 个在途闸门下最坏约 100 MB 驻留，属于可以接受的进程内峰值。
 * 产品上限必须通过 `MEDIA_MAX_UPLOAD_BYTES` 显式给出并被批准；未配置时这个值只是安全带。
 */
export const TECHNICAL_UPLOAD_CEILING_BYTES = 25 * 1024 * 1024;

/**
 * 显式配置优先且不被静默改写；未配置时才回到技术上限。
 * 二者都只影响 413 的触发点，不出现在响应正文里。
 */
export function resolveUploadCeiling(configured: number | null): number {
  return configured ?? TECHNICAL_UPLOAD_CEILING_BYTES;
}
