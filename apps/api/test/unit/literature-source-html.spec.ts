import { describe, expect, it } from 'vitest';
import { extractHtml } from '../../src/modules/literature/source/html-extract';
import { CuratorError } from '../../src/modules/literature/source/source-errors';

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

describe('HTML 导入', () => {
  it('转换段落、标题、换行与实体字符', () => {
    const html = [
      '<html><head><title>忽略</title><style>p{color:red}</style></head><body>',
      '<h2>第一章 &amp; 灯</h2>',
      '<p>第一段&nbsp;文字。</p>',
      '<p>第二段&#20320;好 &mdash; ok</p>',
      '<p>行一<br>行二</p>',
      '<script>window.alert(1)</script>',
      '</body></html>',
    ].join('');

    const extracted = extractHtml(html);

    expect(extracted.text).toContain('## 第一章 & 灯');
    expect(extracted.text).toContain('第一段 文字。');
    expect(extracted.text).toContain('第二段你好 — ok');
    expect(extracted.text).toContain('行一\n行二');
    expect(extracted.text).not.toContain('window.alert');
    expect(extracted.text).not.toContain('color:red');
  });

  it('英文段落与引用块保留段落边界', () => {
    const html = '<article><p>First line.</p><blockquote>Second line.</blockquote></article>';
    const extracted = extractHtml(html);
    expect(extracted.text).toContain('First line.');
    expect(extracted.text).toContain('Second line.');
    expect(extracted.paragraphs).toBe(2);
  });

  it('不支持的结构直接失败', () => {
    expectCuratorError(() => extractHtml('<pre>保留空格</pre>'), 'SOURCE_UNSUPPORTED_STRUCTURE');
    expectCuratorError(
      () => extractHtml('<table><tr><td>单元格</td></tr></table>'),
      'SOURCE_UNSUPPORTED_STRUCTURE',
    );
  });

  it('未闭合标签与空内容失败', () => {
    expectCuratorError(() => extractHtml('<p 没有闭合'), 'SOURCE_PARSE_FAILED');
    expectCuratorError(() => extractHtml('<html><body>   </body></html>'), 'SOURCE_EMPTY');
  });

  it('实体解码后的尖括号不会被误判为标签', () => {
    const extracted = extractHtml('<p>&lt;灯&gt; 与 &amp; 风</p>');
    expect(extracted.text).toBe('<灯> 与 & 风');
  });

  it('非法数字实体失败', () => {
    expectCuratorError(() => extractHtml('<p>&#x110000;</p>'), 'SOURCE_PARSE_FAILED');
  });
});
