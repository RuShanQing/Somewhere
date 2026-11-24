import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, mediaAssetUrl } from '../src/shared/api/client';
import NotebookContentNode from '../src/features/memories/components/NotebookContentNode.vue';
import {
  emptyContent,
  extractSurpriseRef,
  normalizeContent,
  surpriseRef,
  toPlainText,
  withSurpriseRef,
} from '../src/features/memories/content';

const SURPRISE_ID = '11111111-1111-4111-8111-111111111111';
const MARKER = 'SECRET_MARKER_NEVER_LEAK_123';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MEM2-11 · 受控 surpriseRef 前端协议', () => {
  it('P2 引用只含稳定 ID 与无害展示属性，非法 ID / 样式被拒绝', () => {
    const ref = surpriseRef(SURPRISE_ID, 'FOLD', '以后再打开', false);
    expect(ref?.attrs).toEqual({
      surpriseId: SURPRISE_ID,
      style: 'FOLD',
      genericLabel: '以后再打开',
      showUnlockDate: false,
    });
    expect(surpriseRef('not-a-uuid', 'FOLD', '', false)).toBeNull();
    expect(surpriseRef(SURPRISE_ID, 'UNKNOWN' as 'FOLD', '', false)).toBeNull();

    const normalized = normalizeContent({
      schemaVersion: 1,
      type: 'doc',
      content: [
        {
          type: 'surpriseRef',
          attrs: { surpriseId: SURPRISE_ID, style: 'ENVELOPE', payload: MARKER },
          content: [{ type: 'text', text: MARKER }],
        },
      ],
    });
    expect(normalized.content[0]?.attrs).toEqual({ surpriseId: SURPRISE_ID, style: 'ENVELOPE' });
    expect(JSON.stringify(normalized)).not.toContain(MARKER);
    expect(toPlainText(normalized)).toBe('');
  });

  it('P16 保存与读取时引用不丢失，移除后不可再被编辑器重建', () => {
    const ref = surpriseRef(SURPRISE_ID, 'ENVELOPE', '一份留给未来的心意', false)!;
    const withRef = withSurpriseRef(emptyContent(), ref);
    expect(extractSurpriseRef(withRef)?.attrs?.surpriseId).toBe(SURPRISE_ID);
    expect(extractSurpriseRef(withSurpriseRef(withRef, null))).toBeNull();
  });

  it('P12 秘密媒体 URL 只带 surpriseId，不带普通书页上下文', () => {
    const url = mediaAssetUrl('22222222-2222-4222-8222-222222222222', {
      surpriseId: SURPRISE_ID,
    });
    expect(url).toContain(`surpriseId=${SURPRISE_ID}`);
    expect(url).not.toContain('entryId');
  });
});

describe('MEM2-11 · 隐藏附页封印卡片', () => {
  function mountCard(surprise: { id: string; unlocked: boolean } | null, isMine = false) {
    return mount(NotebookContentNode, {
      props: {
        node: surpriseRef(SURPRISE_ID, 'ENVELOPE', '一份留给未来的心意', false)!,
        spaceId: '33333333-3333-4333-8333-333333333333',
        volumeId: '44444444-4444-4444-8444-444444444444',
        surprise,
        isMine,
      },
    });
  }

  it('P1 未到期时只显示通用封印，不显示按钮或秘密载荷', async () => {
    const wrapper = mountCard(null);
    expect(wrapper.find('[data-surprise-card]').attributes('data-surprise-state')).toBe('sealed');
    expect(wrapper.text()).toContain('一份留给未来的心意');
    expect(wrapper.text()).not.toContain(MARKER);
    expect(wrapper.find('[data-surprise-unseal]').exists()).toBe(false);
    expect(wrapper.find('[data-surprise-payload]').exists()).toBe(false);
  });

  it('P3 作者可预览；到期接收人拆封后只显示服务端下发的文字载荷', async () => {
    const preview = vi.spyOn(api, 'notebookSurprise').mockResolvedValue({
      id: SURPRISE_ID,
      state: 'AUTHOR',
      payload: {
        schemaVersion: 1,
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: MARKER }] }],
      },
    } as never);
    const author = mountCard(null, true);
    expect(author.find('[data-surprise-card]').attributes('data-surprise-state')).toBe('ready');
    await author.get('[data-surprise-unseal]').trigger('click');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(author.find('[data-surprise-payload]').text()).toContain(MARKER);
    expect(preview).toHaveBeenCalledWith(
      '33333333-3333-4333-8333-333333333333',
      '44444444-4444-4444-8444-444444444444',
      SURPRISE_ID,
    );

    const recipient = mountCard({ id: SURPRISE_ID, unlocked: true });
    expect(recipient.find('[data-surprise-card]').attributes('data-surprise-state')).toBe('ready');
    await recipient.get('[data-surprise-unseal]').trigger('click');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(recipient.find('[data-surprise-payload]').text()).toContain(MARKER);
  });
});
