import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  NotebookEntry,
  NotebookPageOrderItem,
  NotebookPostcardReference,
} from '../src/shared/api/client';
import { api } from '../src/shared/api/client';
import NotebookPrintSheet from '../src/features/memories/components/NotebookPrintSheet.vue';

const SPACE_ID = '22222222-2222-4222-8222-222222222222';
const VOLUME_ID = '11111111-1111-4111-8111-111111111111';
const CH1 = '33333333-3333-4333-8333-333333333331';
const CH2 = '33333333-3333-4333-8333-333333333332';
const IMG_ID = '55555555-5555-4555-8555-555555555551';
const AUDIO_ID = '55555555-5555-4555-8555-555555555552';
const SURPRISE_ID = '55555555-5555-4555-8555-555555555553';

const chapters = [
  { id: CH1, quarter: 1, title: '春日初见', entryCount: 2, stage: 'OPEN' },
  { id: CH2, quarter: 2, title: '第 2 季', entryCount: 1, stage: 'OPEN' },
];

function makeEntry(overrides: Partial<NotebookEntry> & { id: string }): NotebookEntry {
  return {
    spaceId: SPACE_ID,
    volumeId: VOLUME_ID,
    chapterId: CH1,
    kind: 'DIARY',
    state: 'PUBLISHED',
    title: '默认标题',
    content: {
      schemaVersion: 1,
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '默认正文' }] }],
    },
    body: '默认正文',
    eventDate: null,
    parentEntryId: null,
    revision: 1,
    isMine: true,
    withdrawn: false,
    withdrawnAt: null,
    placedAt: '2026-01-10T00:00:00.000Z',
    placementKey: 'a',
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z',
    publishedAt: '2026-01-10T00:00:00.000Z',
    surprise: null,
    ...overrides,
  };
}

function makeRef(
  overrides: Partial<NotebookPostcardReference> & { id: string },
): NotebookPostcardReference {
  return {
    spaceId: SPACE_ID,
    volumeId: VOLUME_ID,
    chapterId: CH1,
    postcardId: '77777777-7777-4777-8777-777777777777',
    placedAt: '2026-01-11T00:00:00.000Z',
    placementKey: 'b',
    available: true,
    sentAt: '2026-01-09T00:00:00.000Z',
    deliveredAt: '2026-01-11T00:00:00.000Z',
    body: '海风把盐留在信封上。',
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('O-07 · 仅本人受控本地打印排版视图（NotebookPrintSheet）', () => {
  it('O07-1 展示古典扉页、四季章题、服务端顺序，且严格排除草稿', () => {
    const e1 = makeEntry({
      id: '44444444-4444-4444-8444-444444444441',
      title: '第一页日记',
      eventDate: '2026-03-14T00:00:00.000Z',
      content: {
        schemaVersion: 1,
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '清晨阳光落在窗台上。' }] },
          { type: 'imageCard', attrs: { mediaId: IMG_ID, caption: '窗台合影' }, content: [] },
        ],
      },
    });
    const draft = makeEntry({
      id: '44444444-4444-4444-8444-444444444449',
      state: 'DRAFT',
      title: '未发布草稿标题',
      body: '绝不能印出的草稿',
      content: {
        schemaVersion: 1,
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: '绝不能印出的草稿' }] }],
      },
    });
    const ref = makeRef({ id: '66666666-6666-4666-8666-666666666661', chapterId: CH1 });
    const e2 = makeEntry({
      id: '44444444-4444-4444-8444-444444444442',
      chapterId: CH2,
      kind: 'ECHO',
      title: '第二季回音',
      content: {
        schemaVersion: 1,
        type: 'doc',
        content: [
          {
            type: 'blockquote',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: '记得那阵海风。' }] }],
          },
        ],
      },
    });
    const pageOrder: NotebookPageOrderItem[] = [
      { kind: 'ENTRY', id: e1.id },
      { kind: 'POSTCARD_REF', id: ref.id },
      { kind: 'ENTRY', id: draft.id },
      { kind: 'ENTRY', id: e2.id },
    ];

    const wrapper = mount(NotebookPrintSheet, {
      props: {
        entries: [e1, draft, e2],
        references: [ref],
        pageOrder,
        chapters,
        volumeYear: 2026,
        volumeTitle: '我们的 2026 年册',
        volumeEpigraph: '慢一点，也能抵达。',
      },
    });

    const dialog = wrapper.get('[data-print-sheet]');
    expect(dialog.attributes('role')).toBe('dialog');
    expect(dialog.attributes('aria-modal')).toBe('true');
    expect(dialog.attributes('aria-label')).toBe('个人打印排版预览');
    expect(wrapper.text()).toContain('仅限本人本地排版留存 · 不生成公开链接');

    expect(wrapper.find('[data-print-title-page]').text()).toContain('2026');
    expect(wrapper.find('[data-print-title-page]').text()).toContain('我们的 2026 年册');
    expect(wrapper.find('[data-print-epigraph]').text()).toBe('慢一点，也能抵达。');
    expect(wrapper.text()).toContain('春日初见');
    expect(wrapper.text()).toContain('第 2 季');

    expect(wrapper.findAll('[data-print-page]').map((el) => el.attributes('data-print-page'))).toEqual([
      e1.id,
      ref.id,
      e2.id,
    ]);
    expect(wrapper.text()).toContain('2026.03.14');
    expect(wrapper.text()).toContain('海风把盐留在信封上。');
    expect(wrapper.find('blockquote').text()).toContain('记得那阵海风。');
    expect(wrapper.find(`[data-print-image="${IMG_ID}"] img`).exists()).toBe(true);
    expect(wrapper.text()).not.toContain('未发布草稿标题');
    expect(wrapper.text()).not.toContain('绝不能印出的草稿');
  });

  it('O07-2 对方已撤回页仅显示安全占位，零标题/日期/正文/媒体泄露', () => {
    const counterpartWithdrawn = makeEntry({
      id: '44444444-4444-4444-8444-444444444451',
      isMine: false,
      withdrawn: true,
      title: '对方已撤回标题_绝不泄露',
      eventDate: '2026-02-02T00:00:00.000Z',
      body: '对方已撤回正文_绝不泄露',
      content: {
        schemaVersion: 1,
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '对方已撤回正文_绝不泄露' }] },
          { type: 'imageCard', attrs: { mediaId: IMG_ID, caption: '私密图' }, content: [] },
        ],
      },
    });
    const mineWithdrawn = makeEntry({
      id: '44444444-4444-4444-8444-444444444452',
      isMine: true,
      withdrawn: true,
      title: '本人撤回页',
      body: '本人原文仍可自查',
      content: {
        schemaVersion: 1,
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: '本人原文仍可自查' }] }],
      },
    });

    const wrapper = mount(NotebookPrintSheet, {
      props: { entries: [counterpartWithdrawn, mineWithdrawn], chapters },
    });

    const otherPage = wrapper.get(`[data-print-page="${counterpartWithdrawn.id}"]`);
    expect(otherPage.find('[data-print-withdrawn]').exists()).toBe(true);
    expect(otherPage.text()).not.toContain('对方已撤回标题_绝不泄露');
    expect(otherPage.text()).not.toContain('2026.02.02');
    expect(otherPage.text()).not.toContain('对方已撤回正文_绝不泄露');
    expect(otherPage.find('img').exists()).toBe(false);

    const minePage = wrapper.get(`[data-print-page="${mineWithdrawn.id}"]`);
    expect(minePage.text()).toContain('本人撤回页');
    expect(minePage.text()).toContain('本人原文仍可自查');
  });

  it('O07-3 不可读珍藏明信片仅显示安全占位，零正文与日期泄露', () => {
    const unavailable = makeRef({
      id: '66666666-6666-4666-8666-666666666662',
      available: false,
      deliveredAt: '2026-04-05T10:00:00.000Z',
      body: '不可读明信片正文_绝不泄露',
    });
    const nullBody = makeRef({
      id: '66666666-6666-4666-8666-666666666663',
      available: true,
      deliveredAt: '2026-04-06T10:00:00.000Z',
      body: null,
    });

    const wrapper = mount(NotebookPrintSheet, {
      props: {
        entries: [],
        references: [unavailable, nullBody],
        pageOrder: [
          { kind: 'POSTCARD_REF', id: unavailable.id },
          { kind: 'POSTCARD_REF', id: nullBody.id },
        ],
        chapters,
      },
    });

    expect(wrapper.findAll('[data-print-postcard-unavailable]')).toHaveLength(2);
    expect(wrapper.text()).not.toContain('不可读明信片正文_绝不泄露');
    expect(wrapper.text()).not.toContain('送达于');
  });

  it('O07-4 隐藏附页永不请求/展开（含作者与已解锁态），音频卡转为档案印刷注', () => {
    const surpriseSpy = vi.spyOn(api, 'notebookSurprise');
    const authorEntry = makeEntry({
      id: '44444444-4444-4444-8444-444444444461',
      isMine: true,
      surprise: { id: SURPRISE_ID, unlocked: true },
      content: {
        schemaVersion: 1,
        type: 'doc',
        content: [
          {
            type: 'surpriseRef',
            attrs: { surpriseId: SURPRISE_ID, style: 'ENVELOPE', payload: 'SECRET_PRINT_LEAK' },
            content: [{ type: 'text', text: 'SECRET_PRINT_LEAK' }],
          },
          { type: 'audioCard', attrs: { mediaId: AUDIO_ID, caption: '海边晚风' }, content: [] },
        ],
      },
    });
    const unlockedEntry = makeEntry({
      id: '44444444-4444-4444-8444-444444444462',
      isMine: false,
      surprise: { id: SURPRISE_ID, unlocked: true },
      content: {
        schemaVersion: 1,
        type: 'doc',
        content: [
          { type: 'surpriseRef', attrs: { surpriseId: SURPRISE_ID, style: 'FOLD' }, content: [] },
          { type: 'audioCard', attrs: { mediaId: AUDIO_ID }, content: [] },
        ],
      },
    });

    const wrapper = mount(NotebookPrintSheet, {
      props: { entries: [authorEntry, unlockedEntry], chapters },
    });

    const redacted = wrapper.findAll('[data-print-surprise-redacted]');
    expect(redacted).toHaveLength(2);
    expect(redacted[0]!.text()).toBe('[隐藏附页 · 不在打印版展开]');
    expect(wrapper.text()).not.toContain('SECRET_PRINT_LEAK');
    expect(surpriseSpy).not.toHaveBeenCalled();

    const audioNotes = wrapper.findAll('[data-print-audio-note]');
    expect(audioNotes).toHaveLength(2);
    expect(audioNotes[0]!.text()).toBe('声音记录 · 海边晚风');
    expect(audioNotes[1]!.text()).toBe('声音记录');
    expect(wrapper.find('audio').exists()).toBe(false);
  });

  it('O07-5 版权页：仅真实 sealedAt 显示珍藏时间；ENDED 未合册绝不伪造印章', () => {
    const sealed = mount(NotebookPrintSheet, {
      props: {
        entries: [makeEntry({ id: '44444444-4444-4444-8444-444444444471' })],
        chapters,
        sealedAt: '2027-01-15T08:00:00.000Z',
        isEnded: false,
      },
    });
    expect(sealed.find('[data-print-colophon-sealed]').exists()).toBe(true);
    expect(sealed.find('[data-print-colophon-sealed]').text()).toContain('珍藏于');

    const endedUnsealed = mount(NotebookPrintSheet, {
      props: {
        entries: [makeEntry({ id: '44444444-4444-4444-8444-444444444472' })],
        chapters,
        sealedAt: null,
        isEnded: true,
      },
    });
    expect(endedUnsealed.find('[data-print-colophon-sealed]').exists()).toBe(false);
    expect(endedUnsealed.find('[data-print-colophon-ended]').text()).toContain(
      '共同书写已结束 · 未合册 · 历史只读',
    );
    expect(endedUnsealed.text()).not.toContain('珍藏于');

    const openUnsealed = mount(NotebookPrintSheet, {
      props: {
        entries: [makeEntry({ id: '44444444-4444-4444-8444-444444444473' })],
        chapters,
        sealedAt: null,
        isEnded: false,
      },
    });
    expect(openUnsealed.find('[data-print-colophon-sealed]').exists()).toBe(false);
    expect(openUnsealed.text()).not.toContain('珍藏于');
  });

  it('O07-6 点击打印触发 window.print()，关闭按钮与 Escape 均发出 close', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const wrapper = mount(NotebookPrintSheet, {
      props: {
        entries: [makeEntry({ id: '44444444-4444-4444-8444-444444444481' })],
        chapters,
      },
    });

    await wrapper.get('[data-print-trigger]').trigger('click');
    expect(printSpy).toHaveBeenCalledTimes(1);

    await wrapper.get('[data-print-close]').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(wrapper.emitted('close')).toHaveLength(2);
    wrapper.unmount();
  });
});
