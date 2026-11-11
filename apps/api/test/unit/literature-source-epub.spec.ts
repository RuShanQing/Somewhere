import { describe, expect, it } from 'vitest';
import { extractEpub } from '../../src/modules/literature/source/epub-extract';
import { CuratorError } from '../../src/modules/literature/source/source-errors';
import { buildZipFixture } from './literature-source-zip-fixture';

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

function opf(items: string, spine: string): string {
  return `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf">
  <manifest>${items}</manifest>
  <spine>${spine}</spine>
</package>`;
}

const CHAPTER_ONE = `<html><head><title>第一章</title></head><body>
<h2>第一章</h2><p>第一章正文。</p>
</body></html>`;

const CHAPTER_TWO = `<html><head><title>第二章</title></head><body>
<p>第二章正文。</p>
</body></html>`;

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

describe('EPUB 导入', () => {
  it('按 spine 顺序拼接章节', () => {
    const epub = buildZipFixture({
      'META-INF/container.xml': CONTAINER,
      'OEBPS/content.opf': opf(
        [
          '<item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>',
          '<item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>',
          '<item id="css" href="style.css" media-type="text/css"/>',
        ].join(''),
        '<itemref idref="c2"/><itemref idref="c1"/>',
      ),
      'OEBPS/ch1.xhtml': CHAPTER_ONE,
      'OEBPS/text/ch2.xhtml': CHAPTER_TWO,
      'OEBPS/style.css': 'body{}',
    });

    const extracted = extractEpub(epub);

    expect(extracted.chapters).toBe(2);
    expect(extracted.text.startsWith('## 第二章')).toBe(true);
    expect(extracted.text).toContain('第二章正文。');
    expect(extracted.text).toContain('第一章正文。');
    expect(extracted.text.indexOf('第二章正文')).toBeLessThan(extracted.text.indexOf('第一章正文'));
  });

  it('章节文件缺失时失败而不是静默跳过', () => {
    const epub = buildZipFixture({
      'META-INF/container.xml': CONTAINER,
      'OEBPS/content.opf': opf(
        '<item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>',
        '<itemref idref="c1"/>',
      ),
    });

    expectCuratorError(() => extractEpub(epub), 'SOURCE_PARSE_FAILED');
  });

  it('缺少 spine 或 container 时失败', () => {
    const noSpine = buildZipFixture({
      'META-INF/container.xml': CONTAINER,
      'OEBPS/content.opf': '<package><manifest><item id="c1" href="ch1.xhtml"/></manifest></package>',
      'OEBPS/ch1.xhtml': CHAPTER_ONE,
    });
    expectCuratorError(() => extractEpub(noSpine), 'SOURCE_PARSE_FAILED');

    const noContainer = buildZipFixture({ 'OEBPS/content.opf': '<package/>' });
    expectCuratorError(() => extractEpub(noContainer), 'SOURCE_PARSE_FAILED');
  });

  it('非 ZIP 文件失败', () => {
    expectCuratorError(() => extractEpub(Buffer.from('不是压缩包', 'utf8')), 'SOURCE_PARSE_FAILED');
  });

  it('所有章节为空时失败', () => {
    const epub = buildZipFixture({
      'META-INF/container.xml': CONTAINER,
      'OEBPS/content.opf': opf(
        '<item id="c1" href="empty.xhtml" media-type="application/xhtml+xml"/>',
        '<itemref idref="c1"/>',
      ),
      'OEBPS/empty.xhtml': '<html><body>   </body></html>',
    });
    expectCuratorError(() => extractEpub(epub), 'SOURCE_EMPTY');
  });
});
