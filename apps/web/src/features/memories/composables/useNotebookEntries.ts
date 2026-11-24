import { computed, ref } from 'vue';
import {
  api,
  ApiError,
  type NotebookEntry,
  type NotebookPageOrderItem,
  type NotebookPostcardReference,
} from '../../../shared/api/client';
import { toFriendlySharedSpaceMessage } from '../messages';

/** 书页列表状态；草稿隔离由后端完成，前端只按 state / isMine 分区展示。 */
export function useNotebookEntries(spaceId: string, volumeId: () => string | null) {
  const entries = ref<NotebookEntry[]>([]);
  /** 珍藏引用与阅读顺序都由服务端给出；前端只按 pageOrder 渲染。 */
  const references = ref<NotebookPostcardReference[]>([]);
  const pageOrder = ref<NotebookPageOrderItem[]>([]);
  const isLoading = ref(true);
  const loadError = ref<string | null>(null);
  /** 供阅读器区分「无权」与「空章」，不靠后端细分错误暴露资源存在性。 */
  const loadErrorCode = ref<string | null>(null);

  const published = computed(() => entries.value.filter((item) => item.state === 'PUBLISHED'));
  const myDrafts = computed(
    () => entries.value.filter((item) => item.state === 'DRAFT' && item.isMine),
  );

  async function load(): Promise<void> {
    const id = volumeId();
    if (!id) {
      entries.value = [];
      references.value = [];
      pageOrder.value = [];
      isLoading.value = false;
      loadErrorCode.value = null;
      return;
    }
    isLoading.value = true;
    loadError.value = null;
    loadErrorCode.value = null;
    try {
      const result = await api.listNotebookEntries(spaceId, id);
      entries.value = result.items;
      references.value = result.postcardReferences ?? [];
      pageOrder.value = result.pageOrder ?? [];
    } catch (error) {
      entries.value = [];
      references.value = [];
      pageOrder.value = [];
      loadError.value = toFriendlySharedSpaceMessage(error);
      loadErrorCode.value = error instanceof ApiError ? error.code : null;
    } finally {
      isLoading.value = false;
    }
  }

  return {
    entries,
    references,
    pageOrder,
    published,
    myDrafts,
    isLoading,
    loadError,
    loadErrorCode,
    load,
  };
}
