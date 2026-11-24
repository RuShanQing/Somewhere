import { describe, expect, it } from 'vitest';
import {
  MEMORY_CONTENT_SCHEMA_VERSION,
  memoryContentToPlainText,
  validateMemoryContent,
} from '../../src/modules/memory/domain/personal-memory-content';

function doc(content: unknown[]): Record<string, unknown> {
  return { schemaVersion: MEMORY_CONTENT_SCHEMA_VERSION, type: 'doc', content };
}

function paragraph(text: string): Record<string, unknown> {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

describe('MEM2-01 · 受控内容节点白名单', () => {
  it('接受合法文档并规范化 schemaVersion', () => {
    const result = validateMemoryContent(doc([paragraph('港口的风')]));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.schemaVersion).toBe(1);
      expect(result.value.content).toEqual([paragraph('港口的风')]);
    }
  });

  it('接受标题、加粗、列表与引用等白名单节点', () => {
    const result = validateMemoryContent(
      doc([
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '小标题' }] },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '重点', marks: [{ type: 'bold' }] }],
        },
        { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('一')] }] },
        { type: 'blockquote', content: [paragraph('引文')] },
        { type: 'hardBreak' },
      ]),
    );
    expect(result.ok).toBe(true);
  });

  it('拒绝 script / iframe 等任意 HTML 节点', () => {
    const result = validateMemoryContent(
      doc([{ type: 'script', content: 'alert(1)' }]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.details).toContain('content:nodeNotAllowed');
    }
  });

  it('拒绝未知字段、未知 mark 与非法 heading level', () => {
    expect(
      validateMemoryContent(doc([{ type: 'paragraph', onclick: 'x', content: [] }])).ok,
    ).toBe(false);
    expect(
      validateMemoryContent(doc([paragraph('x'), { type: 'doc', extra: true, content: [] }])).ok,
    ).toBe(false);
    expect(
      validateMemoryContent(
        doc([{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link' }] }] }]),
      ).ok,
    ).toBe(false);
    expect(
      validateMemoryContent(
        doc([{ type: 'heading', attrs: { level: 7 }, content: [] }]),
      ).ok,
    ).toBe(false);
  });

  it('拒绝错误 schemaVersion、非对象负载与额外顶层字段', () => {
    expect(validateMemoryContent(null).ok).toBe(false);
    expect(validateMemoryContent('plain text').ok).toBe(false);
    expect(validateMemoryContent({ ...doc([]), schemaVersion: 2 }).ok).toBe(false);
    expect(validateMemoryContent({ ...doc([]), body: '走私字段' }).ok).toBe(false);
  });

  it('限制文本长度、节点数与嵌套深度', () => {
    expect(
      validateMemoryContent(doc([paragraph('字'.repeat(3001))])).ok,
    ).toBe(false);
    expect(
      validateMemoryContent(
        doc([paragraph('字'.repeat(2000)), paragraph('字'.repeat(2000))]),
      ).ok,
    ).toBe(false);
    expect(
      validateMemoryContent(
        doc([
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'x',
                marks: Array.from({ length: 9 }, () => ({ type: 'bold' })),
              },
            ],
          },
        ]),
      ).ok,
    ).toBe(false);
    expect(
      validateMemoryContent(doc([{ type: 'doc', content: [paragraph('嵌套')] }])).ok,
    ).toBe(false);
    expect(
      validateMemoryContent(doc(Array.from({ length: 501 }, () => paragraph('x')))).ok,
    ).toBe(false);
    let nested: Record<string, unknown> = paragraph('x');
    for (let depth = 0; depth < 10; depth += 1) {
      nested = { type: 'blockquote', content: [nested] };
    }
    expect(validateMemoryContent(doc([nested])).ok).toBe(false);
  });

  it('降级为纯文本时按段落换行，不包含节点标记', () => {
    const result = validateMemoryContent(doc([paragraph('第一段'), paragraph('第二段')]));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(memoryContentToPlainText(result.value)).toBe('第一段\n第二段');
    }
  });
});
