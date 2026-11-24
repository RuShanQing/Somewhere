import { describe, expect, it } from 'vitest';
import {
  MEMORY_CONTENT_SCHEMA_VERSION,
  collectMediaIdsFromContent,
  collectSurpriseIds,
  contentHasSurpriseRef,
  findSurpriseRefs,
  memoryContentToPlainText,
  validateMemoryContent,
} from '../../src/common/memory-content';

const SURPRISE_ID = '11111111-1111-4111-8111-111111111111';

function doc(content: unknown[]): Record<string, unknown> {
  return { schemaVersion: MEMORY_CONTENT_SCHEMA_VERSION, type: 'doc', content };
}

function ref(attrs: Record<string, unknown>): Record<string, unknown> {
  return { type: 'surpriseRef', attrs: { surpriseId: SURPRISE_ID, style: 'ENVELOPE', ...attrs } };
}

describe('MEM2-11 · 受控 surpriseRef 协议', () => {
  it('P2 接受受控引用，只保留稳定 ID 与无害展示属性', () => {
    const result = validateMemoryContent(
      doc([
        { type: 'paragraph', content: [{ type: 'text', text: '看得见的正文' }] },
        ref({ genericLabel: '一份留给未来的心意', showUnlockDate: false }),
      ]),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.content[1]?.attrs).toEqual({
        surpriseId: SURPRISE_ID,
        style: 'ENVELOPE',
        genericLabel: '一份留给未来的心意',
        showUnlockDate: false,
      });
      expect(result.value.content[1]?.content).toEqual([]);
      expect(collectSurpriseIds(result.value)).toEqual([SURPRISE_ID]);
      // 秘密标签不进入 body，普通全文搜索无法命中。
      expect(memoryContentToPlainText(result.value)).toBe('看得见的正文');
    }
  });

  it('P1/P2 载荷、媒体 ID、URL、解锁时间、接收人与子树一律拒绝', () => {
    const payloads = [
      ref({ payload: 'SECRET_MARKER_NEVER_LEAK_123' }),
      ref({ mediaId: '22222222-2222-4222-8222-222222222222' }),
      ref({ url: 'https://example.test/private' }),
      ref({ unlockAt: '2027-01-01T00:00:00.000Z' }),
      ref({ recipientId: '33333333-3333-4333-8333-333333333333' }),
      { ...ref({}), content: [{ type: 'text', text: 'SECRET_MARKER_NEVER_LEAK_123' }] },
      { type: 'surpriseRef', attrs: { surpriseId: 'not-a-uuid', style: 'ENVELOPE' } },
      { type: 'surpriseRef', attrs: { surpriseId: SURPRISE_ID, style: 'UNKNOWN' } },
      { type: 'surpriseRef', attrs: { surpriseId: SURPRISE_ID, style: 'FOLD', genericLabel: 'x'.repeat(41) } },
      { type: 'surpriseRef', attrs: { surpriseId: SURPRISE_ID, style: 'FOLD', showUnlockDate: 'yes' } },
    ];
    for (const payload of payloads) {
      expect(validateMemoryContent(doc([payload])).ok).toBe(false);
    }
  });

  it('P16 宽容读取已落库引用：移除后旧 ID 不再被承认', () => {
    const withRef = doc([ref({ style: 'FOLD' })]);
    expect(findSurpriseRefs(withRef)).toEqual([
      { surpriseId: SURPRISE_ID, style: 'FOLD' },
    ]);
    expect(contentHasSurpriseRef(withRef, SURPRISE_ID)).toBe(true);
    expect(contentHasSurpriseRef(doc([]), SURPRISE_ID)).toBe(false);
    expect(findSurpriseRefs({ type: 'doc', content: [{ type: 'surpriseRef', attrs: { payload: 'x' } }] })).toEqual([]);
  });

  it('只改解锁计划时能从载荷重建秘密媒体列表', () => {
    const mediaId = '44444444-4444-4444-8444-444444444444';
    const content = doc([
      { type: 'imageCard', attrs: { mediaId } },
      { type: 'paragraph', content: [{ type: 'text', text: '文字' }] },
    ]);
    expect(collectMediaIdsFromContent(content)).toEqual([mediaId]);
    expect(collectMediaIdsFromContent(doc([]))).toEqual([]);
  });
});
