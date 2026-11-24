import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => ({
  entry: {
    id: '44444444-4444-4444-8444-444444444441',
    spaceId: '22222222-2222-4222-8222-222222222222',
    volumeId: '11111111-1111-4111-8111-111111111111',
    chapterId: null,
    kind: 'DIARY',
    state: 'DRAFT',
    title: '未提交的标题',
    content: { schemaVersion: 1, type: 'doc', content: [] },
    body: '未提交的正文',
    eventDate: null,
    parentEntryId: null,
    revision: 3,
    isMine: true,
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
    api: {
      createNotebookEntry: vi.fn(async () => fixtures.entry),
      updateNotebookEntry: vi.fn(async () => fixtures.entry),
      publishNotebookEntry: vi.fn(async () => fixtures.entry),
      notebookEntry: vi.fn(async () => fixtures.entry),
    },
  };
});

import { api, ApiError } from '../src/shared/api/client';
import NotebookEntryComposer from '../src/features/memories/components/NotebookEntryComposer.vue';

function mountComposer() {
  return mount(NotebookEntryComposer, {
    props: { spaceId: fixtures.entry.spaceId, volumeId: fixtures.entry.volumeId },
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
});
