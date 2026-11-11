import { inflateRawSync } from 'node:zlib';
import { CuratorError } from './source-errors';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

function fail(message: string): never {
  throw new CuratorError('SOURCE_PARSE_FAILED', message);
}

/**
 * 最小 ZIP 读取器：只支持 stored / deflate、非加密、非 ZIP64。
 *
 * 宁可明确失败，也不跳过读不出来的条目——EPUB 缺章比报错更危险。
 */
export function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  const eocd = findEndOfCentralDirectory(buffer);
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);

  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    fail('不支持 ZIP64 格式的 EPUB');
  }
  if (centralOffset + centralSize > buffer.length) {
    fail('ZIP 中央目录越界');
  }

  const entries = new Map<string, Buffer>();
  let pointer = centralOffset;

  for (let index = 0; index < entryCount; index += 1) {
    if (pointer + 46 > buffer.length || buffer.readUInt32LE(pointer) !== CENTRAL_SIGNATURE) {
      fail('ZIP 中央目录损坏');
    }

    const flags = buffer.readUInt16LE(pointer + 8);
    const method = buffer.readUInt16LE(pointer + 10);
    const compressedSize = buffer.readUInt32LE(pointer + 20);
    const nameLength = buffer.readUInt16LE(pointer + 28);
    const extraLength = buffer.readUInt16LE(pointer + 30);
    const commentLength = buffer.readUInt16LE(pointer + 32);
    const localOffset = buffer.readUInt32LE(pointer + 42);
    const name = buffer.toString('utf8', pointer + 46, pointer + 46 + nameLength);

    pointer += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith('/')) {
      continue;
    }
    if ((flags & 0x0001) !== 0) {
      fail(`ZIP 条目已加密：${name}`);
    }
    if (method !== 0 && method !== 8) {
      fail(`ZIP 条目使用不支持的压缩方法：${name}`);
    }
    if (entries.has(name)) {
      fail(`ZIP 条目重复：${name}`);
    }

    entries.set(name, readEntryData(buffer, localOffset, method, compressedSize, name));
  }

  return entries;
}

function findEndOfCentralDirectory(buffer: Buffer): number {
  const minimum = Math.max(0, buffer.length - 22 - 0xffff);
  for (let offset = buffer.length - 22; offset >= minimum; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) {
      return offset;
    }
  }
  return fail('不是有效的 ZIP / EPUB 文件');
}

function readEntryData(
  buffer: Buffer,
  localOffset: number,
  method: number,
  compressedSize: number,
  name: string,
): Buffer {
  if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
    fail(`ZIP 条目头损坏：${name}`);
  }

  const nameLength = buffer.readUInt16LE(localOffset + 26);
  const extraLength = buffer.readUInt16LE(localOffset + 28);
  const start = localOffset + 30 + nameLength + extraLength;
  const end = start + compressedSize;

  if (end > buffer.length) {
    fail(`ZIP 条目数据越界：${name}`);
  }

  const compressed = buffer.subarray(start, end);
  if (method === 0) {
    return Buffer.from(compressed);
  }

  try {
    return inflateRawSync(compressed);
  } catch {
    return fail(`ZIP 条目解压失败：${name}`);
  }
}
