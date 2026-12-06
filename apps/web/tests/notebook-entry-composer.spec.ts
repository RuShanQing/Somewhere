import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => ({
  entry: {
    id: '44444444-4444-4444-8444-444444444441',
    spaceId: '22222222-2222-4222-8222-222222222222',
    volumeId: '11111111-1111-4111-8111-111111111111',
    chapterId: null,
    kind: 'DIARY' as const,
    state: 'DRAFT' as const,
    title: '未提交的标题',
    content: { schemaVersion: 1, type: 'doc', content: [] } as Record<string, unknown>,
    body: '未提交的正文',
    eventDate: null,
    parentEntryId: null,
    revision: 3,
    isMine: true,
    withdrawn: false,
    placedAt: null,
    placementKey: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    publishedAt: null,
  },
}));

vi.mock('../src/shared/api/client', () => {
  class ApiError extends Error {
    readonly code: string;
    constructor(code: string, status?: number, message?: string) {
      super(message ?? code);
      this.code = code;
      void status;
    }
  }
  return {
    ApiError,
    mediaAssetUrl: vi.fn((id: string) => `/api/v1/media/${id}`),
    api: {
      createNotebookEntry: vi.fn(async () => fixtures.entry),
      updateNotebookEntry: vi.fn(async () => fixtures.entry),
      publishNotebookEntry: vi.fn(async () => fixtures.entry),
      notebookEntry: vi.fn(async () => fixtures.entry),
      createNotebookSurprise: vi.fn(async () => ({
        id: '55555555-5555-4555-8555-555555555551',
        version: 1,
      })),
      updateNotebookSurprise: vi.fn(async () => ({
        id: '55555555-5555-4555-8555-555555555551',
        version: 2,
      })),
    },
  };
});

import { api, ApiError, type NotebookEntry } from '../src/shared/api/client';
import {
  emptyContent,
  mediaCard,
  surpriseRef,
  toContentPayload,
} from '../src/features/memories/content';
import MemoryEditor from '../src/features/memories/components/MemoryEditor.vue';
import NotebookEntryComposer from '../src/features/memories/components/NotebookEntryComposer.vue';

function mountComposer(initial: NotebookEntry | null = null) {
  return mount(NotebookEntryComposer, {
    props: { spaceId: fixtures.entry.spaceId, volumeId: fixtures.entry.volumeId, initial },
    global: { stubs: { MemoryEditor: true } },
  });
}

describe('MEM2-04 · 书页编辑器的保存与冲突恢复', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('MEM2-04-AC-W3 保存草稿后显示稳定草稿 ID；发布调用同一 ID', async () => {
    const wrapper = mountComposer();
    await wrapper.find('[data-entry-title]').setValue('未提交的标题');
    await wrapper.find('[data-save-draft]').trigger('click');
    await flushPromises();

    expect(api.createNotebookEntry).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-draft-id]').attributes('data-draft-id')).toBe(fixtures.entry.id);

    await wrapper.find('[data-publish-entry]').trigger('click');
    await flushPromises();
    expect(api.publishNotebookEntry).toHaveBeenCalledWith(
      fixtures.entry.spaceId,
      fixtures.entry.volumeId,
      fixtures.entry.id,
    );
  });

  it('MEM2-04-AC-W4 409 保留未提交文字，可重新读取版本号后重试', async () => {
    const wrapper = mountComposer();
    await wrapper.find('[data-entry-title]').setValue('原稿');
    await wrapper.find('[data-save-draft]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-draft-id]').exists()).toBe(true);

    vi.mocked(api.updateNotebookEntry).mockRejectedValueOnce(
      new ApiError('NOTEBOOK_ENTRY_CONFLICT', 409, '冲突'),
    );
    await wrapper.find('[data-entry-title]').setValue('未提交的标题');
    await wrapper.find('[data-save-draft]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-entry-conflict]').exists()).toBe(true);
    expect((wrapper.find('[data-entry-title]').element as HTMLInputElement).value).toBe(
      '未提交的标题',
    );
    await wrapper.find('[data-reload-latest]').trigger('click');
    await flushPromises();
    expect(api.notebookEntry).toHaveBeenCalled();
    expect(wrapper.find('[data-entry-conflict]').exists()).toBe(false);
  });

  it('MEM2-04-AC-W5 输入后自动保存草稿（不依赖显式点击）', async () => {
    const wrapper = mountComposer();
    await wrapper.find('[data-entry-title]').setValue('自动保存的标题');
    await vi.runAllTimersAsync();
    await flushPromises();

    expect(api.createNotebookEntry).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-draft-id]').exists()).toBe(true);
  });

  it('隐藏附页快捷预设（1 个月后 / 下季初 / 跨年夜）填入本地时间并展示中文确认句，提交契约不变', async () => {
    vi.setSystemTime(new Date('2026-01-31T08:00:00Z'));
    const wrapper = mountComposer();
    await wrapper.find('[data-entry-title]').setValue('留给未来的书页');
    await wrapper.find('[data-save-draft]').trigger('click');
    await flushPromises();

    await wrapper.find('[data-surprise-timezone]').setValue('Asia/Shanghai');

    const monthBtn = wrapper.find('[data-surprise-preset="month"]');
    const quarterBtn = wrapper.find('[data-surprise-preset="quarter"]');
    const yearEndBtn = wrapper.find('[data-surprise-preset="year-end"]');
    expect(monthBtn.text()).toBe('1 个月后');
    expect(quarterBtn.text()).toBe('下季初');
    expect(yearEndBtn.text()).toBe('跨年夜');

    await monthBtn.trigger('click');
    const timeInput = wrapper.find('[data-surprise-local-time]');
    expect((timeInput.element as HTMLInputElement).value).toBe('2026-02-28T09:00');
    expect(wrapper.find('[data-surprise-schedule-summary]').text()).toBe(
      '将按 Asia/Shanghai 于 2026年2月28日 09:00 后开放拆封',
    );

    await quarterBtn.trigger('click');
    expect((timeInput.element as HTMLInputElement).value).toBe('2026-04-01T09:00');
    expect(wrapper.find('[data-surprise-schedule-summary]').text()).toBe(
      '将按 Asia/Shanghai 于 2026年4月1日 09:00 后开放拆封',
    );

    await yearEndBtn.trigger('click');
    expect((timeInput.element as HTMLInputElement).value).toBe('2026-12-31T23:59');
    expect(wrapper.find('[data-surprise-schedule-summary]').text()).toBe(
      '将按 Asia/Shanghai 于 2026年12月31日 23:59 后开放拆封',
    );

    await wrapper.find('[data-surprise-text]').setValue('留到跨年的话');
    await wrapper.find('[data-surprise-save]').trigger('click');
    await flushPromises();

    expect(api.createNotebookSurprise).toHaveBeenCalledWith(
      fixtures.entry.spaceId,
      fixtures.entry.volumeId,
      fixtures.entry.id,
      {
        localDateTime: '2026-12-31T23:59',
        timezone: 'Asia/Shanghai',
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '留到跨年的话' }] }],
        },
      },
    );
    expect(wrapper.find('[data-surprise-draft-preview]').exists()).toBe(true);
    expect(wrapper.text()).not.toMatch(/寄出|送达|已读/);
  });

  it('隐藏附页在跨年临近与非法时区下保持有效未来时间与清晰提示', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:55:00Z'));
    const wrapper = mountComposer();
    await wrapper.find('[data-entry-title]').setValue('年末书页');
    await wrapper.find('[data-save-draft]').trigger('click');
    await flushPromises();

    await wrapper.find('[data-surprise-timezone]').setValue('UTC');
    await wrapper.find('[data-surprise-preset="quarter"]').trigger('click');
    expect((wrapper.find('[data-surprise-local-time]').element as HTMLInputElement).value).toBe(
      '2027-01-01T09:00',
    );
    await wrapper.find('[data-surprise-preset="year-end"]').trigger('click');
    expect((wrapper.find('[data-surprise-local-time]').element as HTMLInputElement).value).toBe(
      '2027-12-31T23:59',
    );

    await wrapper.find('[data-surprise-timezone]').setValue('Invalid/Zone');
    expect(wrapper.find('[data-surprise-schedule-summary]').text()).toContain('IANA');
  });

  it('四季写作提示栏按季度匹配、完全可选，支持换一句与填入标题且无催促文案', async () => {
    vi.setSystemTime(new Date('2026-05-10T10:00:00Z'));
    const wrapper = mountComposer();

    const bar = wrapper.find('[data-seasonal-prompts]');
    expect(bar.exists()).toBe(true);
    expect(bar.text()).toContain('春日来信');
    expect(bar.text()).toContain('城市散步');
    expect(bar.text()).toContain('海边周末');
    expect(bar.text()).toContain('冬夜絮语');
    expect(wrapper.find('[data-prompt-season="2"]').attributes('aria-pressed')).toBe('true');

    // 纯可选：挂载后不会强行填入标题或触发保存
    const titleInput = wrapper.find('[data-entry-title]');
    expect((titleInput.element as HTMLInputElement).value).toBe('');
    await vi.runAllTimersAsync();
    expect(api.createNotebookEntry).not.toHaveBeenCalled();

    const firstPrompt = wrapper.find('[data-prompt-text]').text();
    expect(firstPrompt.length).toBeGreaterThan(0);

    await wrapper.find('[data-prompt-next]').trigger('click');
    const secondPrompt = wrapper.find('[data-prompt-text]').text();
    expect(secondPrompt).not.toBe(firstPrompt);
    expect((titleInput.element as HTMLInputElement).value).toBe('');

    await wrapper.find('[data-prompt-season="4"]').trigger('click');
    expect(wrapper.find('[data-prompt-season="4"]').attributes('aria-pressed')).toBe('true');
    const winterPrompt = wrapper.find('[data-prompt-text]').text();
    expect(winterPrompt.length).toBeGreaterThan(0);

    await wrapper.find('[data-prompt-apply]').trigger('click');
    expect((titleInput.element as HTMLInputElement).value).toBe(winterPrompt);
    expect(wrapper.text()).not.toMatch(/寄出|送达|已读|打卡|连续/);
  });

  it('已有媒体与附页引用的草稿展示内联预览卡并支持移除附页', async () => {
    const img = mediaCard('imageCard', '66666666-6666-4666-8666-666666666661', '雨后橱窗')!;
    const refNode = surpriseRef(
      '77777777-7777-4777-8777-777777777771',
      'ENVELOPE',
      '一份留给未来的心意',
      false,
    )!;
    const wrapper = mountComposer({
      ...fixtures.entry,
      content: toContentPayload({ schemaVersion: 1, type: 'doc', content: [img, refNode] }),
    });

    expect(wrapper.findAll('[data-media-cards] .media-card-row')).toHaveLength(1);
    expect(wrapper.find('[data-surprise-draft-preview]').exists()).toBe(true);

    await wrapper.find('[data-surprise-remove]').trigger('click');
    expect(wrapper.find('[data-surprise-draft-preview]').exists()).toBe(false);
  });

  it('MemoryEditor 保留写作工具栏结构与可访问名称', () => {
    const wrapper = mount(MemoryEditor, {
      props: { modelValue: emptyContent() },
    });

    expect(wrapper.find('[data-memory-editor]').exists()).toBe(true);
    const toolbar = wrapper.find('[role="group"][aria-label="写作工具"]');
    expect(toolbar.exists()).toBe(true);
    for (const label of ['小标题', '加粗', '列表', '斜体', '引用', '撤销', '重做']) {
      expect(toolbar.text()).toContain(label);
    }
    wrapper.unmount();
  });
});
