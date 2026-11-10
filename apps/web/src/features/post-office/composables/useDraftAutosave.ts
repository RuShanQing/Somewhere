import { onBeforeUnmount, onMounted, ref } from 'vue';

export type AutosaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export interface AutosaveDraft {
  id: string;
  recipient?: { nickname: string } | null;
}

export interface DraftPayload {
  body: string;
  recipientId: string | null;
}

interface DraftAutosaveOptions {
  canSave: () => boolean;
  getPayload: () => DraftPayload;
  getDraftId: () => string | null;
  createDraft: (payload: DraftPayload) => Promise<AutosaveDraft>;
  updateDraft: (id: string, payload: DraftPayload) => Promise<AutosaveDraft>;
  onSaved?: (draft: AutosaveDraft, created: boolean) => void;
  formatError?: (error: unknown) => string;
  delay?: number;
}

export const AUTOSAVE_DELAY = 800;

/**
 * 草稿自动保存：800ms 防抖 + 单飞（同一时间只有一个保存请求）。
 *
 * 队列里永远取「最新」的正文快照；旧请求完成后如果页面又有改动，
 * 会继续保存新版本，所以后发的请求不会被先发的旧响应覆盖。
 * 状态只在服务端确认后进入 `saved`。
 */
export function useDraftAutosave(options: DraftAutosaveOptions) {
  const status = ref<AutosaveStatus>('idle');
  const errorMessage = ref<string | null>(null);
  let lastSaved: DraftPayload | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<boolean> | null = null;
  let pending = false;
  let disposed = false;
  const delay = options.delay ?? AUTOSAVE_DELAY;

  function payload(): DraftPayload {
    return options.getPayload();
  }

  function changed(): boolean {
    const current = payload();
    if (!lastSaved) {
      return current.body.trim().length > 0 || current.recipientId !== null;
    }
    return current.body !== lastSaved.body || current.recipientId !== lastSaved.recipientId;
  }

  /** 只有「服务器没有确认过当前内容」才算未保存 */
  function hasUnsaved(): boolean {
    return changed() || status.value === 'error';
  }

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function describe(error: unknown): string {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return '网络已断开，内容还留在这页上。恢复后会自动重试，也可以手动重试。';
    }
    const base = options.formatError ? options.formatError(error) : '保存失败。';
    return `${base} 内容还留在这页上，可以重试。`;
  }

  async function drain(): Promise<boolean> {
    if (inFlight) {
      pending = true;
      return inFlight;
    }

    inFlight = (async () => {
      while (!disposed && pending) {
        pending = false;
        const snapshot = payload();
        if (!options.canSave() || snapshot.body.trim().length === 0) {
          status.value = 'idle';
          return true;
        }

        status.value = 'saving';
        errorMessage.value = null;
        try {
          const id = options.getDraftId();
          const saved = id
            ? await options.updateDraft(id, snapshot)
            : await options.createDraft(snapshot);
          if (disposed) {
            return true;
          }
          lastSaved = snapshot;
          options.onSaved?.(saved, !id);
        } catch (error) {
          if (disposed) {
            return false;
          }
          status.value = 'error';
          errorMessage.value = describe(error);
          return false;
        }

        const current = payload();
        if (current.body !== snapshot.body || current.recipientId !== snapshot.recipientId) {
          pending = true;
        }
      }

      if (status.value === 'saving') {
        status.value = 'saved';
      }
      return true;
    })();

    try {
      return await inFlight;
    } finally {
      inFlight = null;
    }
  }

  function schedule(): void {
    if (disposed) {
      return;
    }
    clearTimer();
    const current = payload();
    if (!options.canSave() || current.body.trim().length === 0) {
      status.value = 'idle';
      return;
    }
    errorMessage.value = null;
    if (!inFlight) {
      status.value = 'pending';
    }
    timer = setTimeout(() => {
      timer = null;
      pending = true;
      void drain();
    }, delay);
  }

  function retry(): void {
    if (disposed) {
      return;
    }
    clearTimer();
    pending = true;
    void drain();
  }

  /** 显式保存/发送前调用：取消防抖并等待服务端确认 */
  async function flush(): Promise<boolean> {
    clearTimer();
    if (!options.canSave()) {
      return false;
    }
    pending = true;
    return drain();
  }

  /** 载入草稿后调用，避免把刚读到的内容当成未保存改动 */
  function markClean(): void {
    clearTimer();
    pending = false;
    lastSaved = payload();
    status.value = 'saved';
    errorMessage.value = null;
  }

  function handleOnline(): void {
    if (!disposed && status.value === 'error' && changed()) {
      retry();
    }
  }

  onMounted(() => {
    window.addEventListener('online', handleOnline);
  });

  onBeforeUnmount(() => {
    disposed = true;
    clearTimer();
    window.removeEventListener('online', handleOnline);
  });

  return {
    status,
    errorMessage,
    hasUnsaved,
    schedule,
    retry,
    flush,
    markClean,
  };
}
