import type { IncomingMessage } from 'node:http';
import { AppError } from '../errors/app-error';

/**
 * 媒体上传的二进制请求体读取器。
 *
 * 为什么不走 multipart：本项目零新增依赖，`@nestjs/platform-express` 的 multer 没有配套类型，
 * 而 `application/json` 的 base64 载荷会被 `body-parser` 的默认 100 KB 上限卡住（真实上限约 76.7 KB）。
 * 这里直接读原始流，用显式上限逐块计数，超限立刻 413，不缓存超过上限的字节。
 *
 * 安全边界：
 * - 只接受图片 / 音频 / octet-stream 三类 Content-Type，其它一律 422，避免被当成通用请求体通道；
 * - `Content-Length` 明显超标时先拒绝，不开始读；
 * - 超限与空体都返回安全文案，不回显字节数、配置名或磁盘路径。
 */

/** 允许的媒体 Content-Type 前缀；magic bytes 仍是最终判据（服务端不信任声明）。 */
const ALLOWED_PREFIXES = ['image/', 'audio/'] as const;
const GENERIC_TYPE = 'application/octet-stream';

export function isMediaContentType(value: string | undefined): boolean {
  if (value === undefined) {
    return false;
  }
  const type = value.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (type === GENERIC_TYPE) {
    return true;
  }
  return ALLOWED_PREFIXES.some((prefix) => type.startsWith(prefix));
}

export interface ReadBinaryBodyOptions {
  /** 显式上限（字节）；调用方必须给出一个有限值，杜绝无界缓冲。 */
  maxBytes: number;
}

export async function readBinaryBody(
  request: IncomingMessage,
  options: ReadBinaryBodyOptions,
): Promise<Buffer> {
  const { maxBytes } = options;
  const declared = Number(request.headers['content-length'] ?? Number.NaN);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw AppError.payloadTooLarge();
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buffer.length;
    if (total > maxBytes) {
      // 立刻停止缓存并抛 413。声明了 Content-Length 的请求已在上面被提前拒绝，
      // 这里覆盖的是未声明长度（chunked）的异常客户端。
      throw AppError.payloadTooLarge();
    }
    chunks.push(buffer);
  }

  if (total === 0) {
    throw AppError.validation(['file:empty']);
  }
  return Buffer.concat(chunks, total);
}
