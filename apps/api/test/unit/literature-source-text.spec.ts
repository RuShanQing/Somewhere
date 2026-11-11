import { describe, expect, it } from 'vitest';
import { CuratorError } from '../../src/modules/literature/source/source-errors';
import { decodeTextBuffer } from '../../src/modules/literature/source/text-decode';
import { extractPlainText } from '../../src/modules/literature/source/text-extract';

function expectCuratorError(action: () => unknown, code: string): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(CuratorError);
    expect((error as CuratorError).code).toBe(code);
    return;
  }
  throw new Error(`预期抛出 ${code}`);
}

describe('TXT 导入', () => {
  it('保留中英文段落与诗歌换行', () => {
    const raw = '第一段。\r\n\r\nLine one.\r\nLine two.\r\n\r\n第三段。\r\n';
    const result = extractPlainText(raw);

    expect(result.text).toBe('第一段。\n\nLine one.\nLine two.\n\n第三段。');
    expect(result.paragraphs).toBe(3);
    expect(result.lines).toBe(6);
  });

  it('空文件与纯空白拒绝', () => {
    expectCuratorError(() => extractPlainText(''), 'SOURCE_EMPTY');
    expectCuratorError(() => extractPlainText(' \n\n\t\n'), 'SOURCE_EMPTY');
  });

  it('解码 UTF-8 BOM', () => {
    const buffer = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('窗边的灯', 'utf8')]);
    expect(decodeTextBuffer(buffer)).toBe('窗边的灯');
  });

  it('解码 UTF-16LE 与 UTF-16BE', () => {
    const le = Buffer.from('\ufeff窗边的灯', 'utf16le');
    expect(decodeTextBuffer(le)).toBe('窗边的灯');

    const beSource = Buffer.from('\ufeff窗边的灯', 'utf16le');
    const be = Buffer.from(beSource);
    for (let index = 0; index + 1 < be.length; index += 2) {
      const first = be[index];
      const second = be[index + 1];
      if (first === undefined || second === undefined) {
        break;
      }
      be[index] = second;
      be[index + 1] = first;
    }
    const withBeBom = Buffer.concat([Buffer.from([0xfe, 0xff]), be.subarray(2)]);
    expect(decodeTextBuffer(withBeBom)).toBe('窗边的灯');
  });

  it('非法 UTF-8 明确失败', () => {
    expectCuratorError(() => decodeTextBuffer(Buffer.from([0xc3, 0x28])), 'SOURCE_ENCODING_UNSUPPORTED');
  });

  it('保留英文诗歌原始换行', () => {
    const poem = 'The lamp is lit,\nthe street is quiet,\nno one is waiting.\n';
    const result = extractPlainText(poem);
    expect(result.text.split('\n')).toEqual([
      'The lamp is lit,',
      'the street is quiet,',
      'no one is waiting.',
    ]);
  });
});
