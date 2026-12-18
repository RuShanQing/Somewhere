import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  NotebookEntry,
  NotebookVolumeExport,
  PersonalMemoryExport,
} from '../src/shared/api/client';
import { ApiError, api } from '../src/shared/api/client';
import NotebookPrintSheet from '../src/features/memories/components/NotebookPrintSheet.vue';
import NotebookReader from '../src/features/memories/components/NotebookReader.vue';
import PersonalNotesView from '../src/features/memories/views/PersonalNotesView.vue';

const SPACE_ID = '22222222-2222-4222-8222-222222222222';
const VOLUME_ID = '11111111-1111-4111-8111-111111111111';
const CH1 = '33333333-3333-4333-8333-333333333331';

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  return {
    ...actual,
    onBeforeRouteLeave: vi.fn(),
    useRoute: () => ({ params: { id: SPACE_ID }, query: {} }),
    useRouter: () => ({ push: vi.fn() }),
  };
});

function makeEntry(): NotebookEntry {
  return {
    id: '44444444-4444-4444-8444-444444444401',
    spaceId: SPACE_ID,
    volumeId: VOLUME_ID,
    chapterId: CH1,
    kind: 'DIARY',
    state: 'PUBLISHED',
    title: '港口之页',
    content: {
      schemaVersion: 1,
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文内容' }] }],
    },
    body: '正文内容',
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
  };
}

describe('ROLES-P1-06 · 前端脱敏静态归档导出入口', () => {
  let clickSpy: ReturnType<typeof vi.spyOn>;
  let downloadedNames: string[];
  let originalCreateObjectURL: PropertyDescriptor | undefined;
  let originalRevokeObjectURL: PropertyDescriptor | undefined;

  beforeEach(() => {
    downloadedNames = [];
    originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:mock-archive'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedNames.push(this.download);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalCreateObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
    } else {
      Reflect.deleteProperty(URL, 'createObjectURL');
    }
    if (originalRevokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
    } else {
      Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
    vi.restoreAllMocks();
  });

  it('PersonalNotesView 点击导出脱敏归档会调用导出接口并触发本地下载；异常给出提示', async () => {
    vi.spyOn(api, 'personalMemories').mockResolvedValue({
      items: [
        {
          id: '11111111-1111-4111-8111-111111111101',
          title: '独处日记',
          body: '今天天气晴',
          content: null,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    });
    const exportPayload: PersonalMemoryExport = {
      schemaVersion: 1,
      archiveType: 'PERSONAL_MEMORIES',
      exportedAt: '2026-12-19T00:00:00.000Z',
      scopeNote: '仅限本人本地归档留存',
      totalCount: 1,
      items: [
        {
          id: '11111111-1111-4111-8111-111111111101',
          title: '独处日记',
          body: '今天天气晴',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      markdown: '# 私人手记脱敏归档',
    };
    const exportSpy = vi.spyOn(api, 'exportPersonalMemories').mockResolvedValueOnce(exportPayload);

    const pinia = createPinia();
    setActivePinia(pinia);
    const wrapper = mount(PersonalNotesView, {
      global: { plugins: [pinia], stubs: { RouterLink: true, MemoryEditor: true, EmptyState: true } },
    });
    await flushPromises();

    vi.useFakeTimers();
    await wrapper.get('[data-personal-export]').trigger('click');
    await flushPromises();

    expect(exportSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(downloadedNames[0]).toBe('personal-notes-archive-2026-12-19.json');
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-archive');
    expect(wrapper.get('[data-personal-export-done]').text()).toContain('共 1 篇');

    vi.spyOn(api, 'exportPersonalMemories').mockRejectedValueOnce(new Error('network'));
    await wrapper.get('[data-personal-export]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-personal-export-error]').text()).toContain('网络暂时不可用');
  });

  it('NotebookPrintSheet 仅在终态启用导出，并在 409 冲突时展示正确终态文案', async () => {
    const chapters = [{ id: CH1, quarter: 1, title: '春' }];
    const openSheet = mount(NotebookPrintSheet, {
      props: {
        spaceId: SPACE_ID,
        volumeId: VOLUME_ID,
        lifecycleState: 'OPEN',
        entries: [makeEntry()],
        chapters,
      },
    });
    expect(openSheet.get('[data-volume-export]').attributes('disabled')).toBeDefined();
    expect(openSheet.get('[data-volume-export-hint]').text()).toContain('仅已合册、期满冻结或已结束归档');
    openSheet.unmount();

    const graceSheet = mount(NotebookPrintSheet, {
      props: {
        spaceId: SPACE_ID,
        volumeId: VOLUME_ID,
        lifecycleState: 'GRACE',
        entries: [makeEntry()],
        chapters,
      },
    });
    expect(graceSheet.get('[data-volume-export]').attributes('disabled')).toBeDefined();
    graceSheet.unmount();

    const archive: NotebookVolumeExport = {
      schemaVersion: 1,
      archiveType: 'ANNUAL_VOLUME',
      exportedAt: '2026-12-19T00:00:00.000Z',
      scopeNote: '仅限本册成员本地静态归档留存',
      volume: {
        id: VOLUME_ID,
        year: 2026,
        lifecycleState: 'CLOSED_UNSEALED',
        title: '2026 年 · 我们的书',
        epigraph: null,
        sealedAt: null,
      },
      chapters: [{ id: CH1, quarter: 1, title: '春', itemCount: 1 }],
      items: [],
      markdown: '# 2026 年 · 我们的书',
    };
    const exportVolumeSpy = vi.spyOn(api, 'exportNotebookVolume').mockResolvedValueOnce(archive);

    const closedSheet = mount(NotebookPrintSheet, {
      props: {
        spaceId: SPACE_ID,
        volumeId: VOLUME_ID,
        lifecycleState: 'CLOSED_UNSEALED',
        entries: [makeEntry()],
        chapters,
        isEnded: true,
      },
    });
    expect(closedSheet.get('[data-volume-export]').attributes('disabled')).toBeUndefined();
    await closedSheet.get('[data-volume-export]').trigger('click');
    await flushPromises();

    expect(exportVolumeSpy).toHaveBeenCalledWith(SPACE_ID, VOLUME_ID);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(closedSheet.get('[data-volume-export-done]').text()).toContain('已导出脱敏归档');

    exportVolumeSpy.mockRejectedValueOnce(
      new ApiError('ANNUAL_VOLUME_CONFLICT', 409, '书册尚未进入只读终态'),
    );
    await closedSheet.get('[data-volume-export]').trigger('click');
    await flushPromises();
    expect(closedSheet.get('[data-volume-export-error]').text()).toContain(
      '书册尚未进入只读终态，仅已合册、期满冻结或已结束归档的书册支持导出。',
    );
    expect(closedSheet.get('[data-volume-export-error]').text()).not.toContain('这一年已经有一本年册');
    closedSheet.unmount();

    // SEALED、FROZEN_UNSEALED、以及 isEnded=true + 旧 lifecycleState='OPEN' 短时窗口均启用导出，防重入
    let resolveDeferred!: (value: NotebookVolumeExport) => void;
    const deferred = new Promise<NotebookVolumeExport>((resolve) => {
      resolveDeferred = resolve;
    });
    const staleOpenEnded = mount(NotebookPrintSheet, {
      props: {
        spaceId: SPACE_ID,
        volumeId: VOLUME_ID,
        lifecycleState: 'OPEN',
        entries: [makeEntry()],
        chapters,
        isEnded: true,
      },
    });
    expect(staleOpenEnded.get('[data-volume-export]').attributes('disabled')).toBeUndefined();
    exportVolumeSpy.mockReturnValueOnce(deferred);
    await staleOpenEnded.get('[data-volume-export]').trigger('click');
    await staleOpenEnded.get('[data-volume-export]').trigger('click');
    expect(exportVolumeSpy).toHaveBeenCalledTimes(3);
    resolveDeferred(archive);
    await flushPromises();
    expect(downloadedNames.at(-1)).toBe('notebook-2026-archive-2026-12-19.json');
    staleOpenEnded.unmount();

    for (const terminalState of ['SEALED', 'FROZEN_UNSEALED'] as const) {
      const sheet = mount(NotebookPrintSheet, {
        props: {
          spaceId: SPACE_ID,
          volumeId: VOLUME_ID,
          lifecycleState: terminalState,
          entries: [makeEntry()],
          chapters,
        },
      });
      expect(sheet.get('[data-volume-export]').attributes('disabled')).toBeUndefined();
      sheet.unmount();
    }
  });

  it('空终态书册可在 NotebookReader 打开面板导出脱敏归档，同时禁用浏览器打印按钮', async () => {
    const reader = mount(NotebookReader, {
      props: {
        spaceId: SPACE_ID,
        volumeId: VOLUME_ID,
        entries: [],
        chapters: [{ id: CH1, quarter: 1, title: '春', entryCount: 0, stage: 'LOCKED' }],
        stage: 'LOCKED',
        lifecycleState: 'FROZEN_UNSEALED',
        selectedChapterId: null,
        selectedEntryId: null,
        isLoading: false,
        errorCode: null,
        errorMessage: null,
      },
      global: { stubs: { RouterLink: true } },
    });

    const openBtn = reader.get('[data-reader-print-open]');
    expect(openBtn.attributes('disabled')).toBeUndefined();
    await openBtn.trigger('click');

    expect(reader.find('[data-print-empty]').exists()).toBe(true);
    expect(reader.get('[data-print-trigger]').attributes('disabled')).toBeDefined();
    expect(reader.get('[data-volume-export]').attributes('disabled')).toBeUndefined();
    reader.unmount();
  });
});
