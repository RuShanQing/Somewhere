import { TextDecoder } from 'node:util';
import { CuratorError } from './source-errors';

const UTF8_BOM = [0xef, 0xbb, 0xbf] as const;

/**
 * 严格解码文本：无法确认编码时直接失败，绝不用替换字符默默吞掉内容。
 */
export function decodeTextBuffer(buffer: Buffer): string {
  if (buffer.length >= 3 && buffer[0] === UTF8_BOM[0] && buffer[1] === UTF8_BOM[1] && buffer[2] === UTF8_BOM[2]) {
    return decodeUtf8(buffer.subarray(3));
  }

  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString('utf16le');
  }

  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return swapBytePairs(buffer.subarray(2)).toString('utf16le');
  }

  return decodeUtf8(buffer);
}

function decodeUtf8(buffer: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new CuratorError(
      'SOURCE_ENCODING_UNSUPPORTED',
      '无法按 UTF-8 / UTF-16 解码输入文件',
      '请先转成 UTF-8 再导入',
    );
  }
}

function swapBytePairs(buffer: Buffer): Buffer {
  const copy = Buffer.from(buffer);
  for (let index = 0; index + 1 < copy.length; index += 2) {
    const first = copy[index];
    const second = copy[index + 1];
    if (first === undefined || second === undefined) {
      break;
    }
    copy[index] = second;
    copy[index + 1] = first;
  }
  return copy;
}
