import { describe, expect, it } from 'vitest';
import {
  MEMORY_CONTENT_SCHEMA_VERSION,
  memoryContentToPlainText,
  validateMemoryContent,
} from '../../src/common/memory-content';

const MEDIA_ID = '11111111-1111-4111-8111-111111111111';

function doc(content: unknown[]): Record<string, unknown> {
  return { schemaVersion: MEMORY_CONTENT_SCHEMA_VERSION, type: 'doc', content };
}

function card(type: 'imageCard' | 'audioCard', attrs: Record<string, unknown>): Record<string, unknown> {
  return { type, attrs };
}

describe('MEM2-07 · 受控内容协议媒体卡（RED）', () => {
  it('AC-02 接受 imageCard / audioCard，且只保留无害引用与说明文字', () => {
    const result = validateMemoryContent(
      doc([
        card('imageCard', { mediaId: MEDIA_ID, caption: '海边' }),
        card('audioCard', { mediaId: MEDIA_ID }),
      ]),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.content[0]?.attrs).toEqual({ mediaId: MEDIA_ID, caption: '海边' });
      expect(result.value.content[1]?.attrs).toEqual({ mediaId: MEDIA_ID });
      expect(result.value.content[0]?.content).toEqual([]);
    }
  });

  it('AC-05 拒绝私有坐标、任意 HTML / JS 载荷与未知字段', () => {
    const payloads = [
      card('imageCard', { mediaId: MEDIA_ID, storageKey: 'private-key' }),
      card('imageCard', { mediaId: MEDIA_ID, url: 'https://example.test/private' }),
      card('audioCard', { mediaId: MEDIA_ID, html: '<script>alert(1)</script>' }),
      { type: 'imageCard', attrs: { mediaId: MEDIA_ID }, content: [{ type: 'text', text: '<img onerror=1>' }] },
      { type: 'rawHtml', attrs: { mediaId: MEDIA_ID } },
    ];
    for (const payload of payloads) {
      const result = validateMemoryContent(doc([payload]));
      expect(result.ok).toBe(false);
    }
  });

  it('AC-03 拒绝非法 mediaId、过长说明与非 UUID 引用', () => {
    const payloads = [
      card('imageCard', { mediaId: 'not-a-uuid' }),
      card('imageCard', { mediaId: '../../etc/passwd' }),
      card('imageCard', { caption: '无引用' }),
      card('audioCard', { mediaId: MEDIA_ID, caption: 'x'.repeat(121) }),
    ];
    for (const payload of payloads) {
      const result = validateMemoryContent(doc([payload]));
      expect(result.ok).toBe(false);
    }
  });

  it('AC-02 纯媒体卡也派生安全占位文本，不产生空正文', () => {
    const result = validateMemoryContent(doc([card('audioCard', { mediaId: MEDIA_ID })]));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(memoryContentToPlainText(result.value)).toContain('音频');
    }
  });
});
