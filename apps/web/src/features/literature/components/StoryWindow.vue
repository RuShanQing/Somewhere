<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ApiError,
  api,
  type PublicStoryItem,
} from '../../../shared/api/client';
import { windowForMood } from '../story-window/mood-topics';
import { mergeStories, selectNextStory } from '../story-window/select-story';

const props = defineProps<{ mood: string; workId: string }>();

const route = useRoute();
const router = useRouter();

const sessionSeen = new Map<string, Set<string>>();
const candidateCache = new Map<string, PublicStoryItem[]>();

const open = ref(false);
const loading = ref(false);
const story = ref<PublicStoryItem | null>(null);
const error = ref<
  'NONE' | 'NETWORK' | 'EMPTY' | 'ALL_SEEN' | 'STORY_UNAVAILABLE' | 'UNSUPPORTED'
>('NONE');
const requestId = ref(0);
let lastRequestedStoryId: string | null = null;

const windowInfo = computed(() => windowForMood(props.mood));
const supported = computed(() => windowInfo.value !== null);
const note = computed(() => windowInfo.value?.note ?? '');
const errorMessage = computed(() => {
  switch (error.value) {
    case 'NETWORK':
      return '这一扇窗暂时没有推开，可能是网络中断了。';
    case 'EMPTY':
      return '这一类心境暂时没有匹配的公开故事。窗口会保持空着，不会用无关内容填充。';
    case 'ALL_SEEN':
      return '这次会话里能匹配的公开故事都已经看过了。可以收起窗口，或稍后再来。';
    case 'STORY_UNAVAILABLE':
      return '刚才那篇故事现在不可公开阅读了。可以换一扇窗，或收起窗口。';
    case 'UNSUPPORTED':
      return '这一类心境还没有对应的城市故事窗口。';
    default:
      return '';
  }
});

function seenFor(mood: string): Set<string> {
  let seen = sessionSeen.get(mood);
  if (seen === undefined) {
    seen = new Set<string>();
    sessionSeen.set(mood, seen);
  }
  return seen;
}

function rememberedSeen(): Set<string> {
  const seen = seenFor(props.mood);
  const raw = route.query.seen;
  if (typeof raw === 'string') {
    for (const value of raw.split(',')) {
      if (value.length > 0) {
        seen.add(value);
      }
    }
  }
  return seen;
}

function syncQuery(): void {
  const seen = [...seenFor(props.mood)].slice(-12);
  void router.replace({
    query: {
      ...route.query,
      ...(open.value ? { window: 'open' } : { window: undefined }),
      ...(open.value && story.value !== null ? { story: story.value.id } : { story: undefined }),
      ...(seen.length > 0 ? { seen: seen.join(',') } : { seen: undefined }),
    },
  });
}

async function fetchCandidates(force: boolean): Promise<PublicStoryItem[]> {
  if (!force) {
    const cached = candidateCache.get(props.mood);
    if (cached !== undefined) {
      return cached;
    }
  }

  const topics = windowInfo.value?.topics ?? [];
  const results = await Promise.allSettled(
    topics.map((topic) => api.stories({ topic, limit: 8 })),
  );
  const pages = results.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value.items] : [],
  );
  if (pages.length === 0) {
    throw new Error('story topics unavailable');
  }

  const merged = mergeStories(pages);
  candidateCache.set(props.mood, merged);
  return merged;
}

async function verifyStory(item: PublicStoryItem): Promise<PublicStoryItem | null> {
  try {
    const detail = await api.storyDetail(item.id);
    return {
      id: detail.id,
      title: detail.title,
      excerpt: detail.body.slice(0, 140),
      topicTags: detail.topicTags,
      authorNickname: detail.authorNickname,
      authorAvatar: detail.authorAvatar,
      city: detail.city,
      publishedAt: detail.publishedAt,
    };
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 404) {
      return null;
    }
    throw caught;
  }
}

async function showNext(options: { force: boolean; excludeCurrent: boolean }): Promise<void> {
  if (!supported.value) {
    open.value = true;
    error.value = 'UNSUPPORTED';
    return;
  }

  const previousId = options.excludeCurrent
    ? story.value?.id ?? lastRequestedStoryId
    : null;
  const seen = rememberedSeen();
  if (previousId !== null) {
    seen.add(previousId);
  }

  const currentRequest = requestId.value + 1;
  requestId.value = currentRequest;
  loading.value = true;
  error.value = 'NONE';
  story.value = null;

  try {
    const candidates = await fetchCandidates(options.force);
    if (requestId.value !== currentRequest) {
      return;
    }

    if (candidates.length === 0) {
      error.value = 'EMPTY';
      return;
    }

    let picked = selectNextStory(candidates, seen, previousId);
    while (picked !== null) {
      lastRequestedStoryId = picked.id;
      const verified = await verifyStory(picked);
      if (requestId.value !== currentRequest) {
        return;
      }
      if (verified !== null) {
        story.value = verified;
        seen.add(verified.id);
        syncQuery();
        return;
      }
      seen.add(picked.id);
      picked = selectNextStory(candidates, seen, previousId);
    }

    error.value = 'ALL_SEEN';
  } catch {
    if (requestId.value === currentRequest) {
      error.value = 'NETWORK';
    }
  } finally {
    if (requestId.value === currentRequest) {
      loading.value = false;
    }
  }
}

async function openWindow(): Promise<void> {
  if (!supported.value) {
    open.value = true;
    error.value = 'UNSUPPORTED';
    return;
  }
  open.value = true;
  lastRequestedStoryId = null;
  await showNext({ force: false, excludeCurrent: false });
}

function changeWindow(): void {
  void showNext({ force: false, excludeCurrent: true });
}

function retry(): void {
  void showNext({ force: true, excludeCurrent: false });
}

function closeWindow(): void {
  requestId.value += 1;
  open.value = false;
  loading.value = false;
  story.value = null;
  lastRequestedStoryId = null;
  error.value = 'NONE';
  syncQuery();
}

function rememberScroll(): void {
  window.history.replaceState(
    { ...window.history.state, literatureWindowScrollY: window.scrollY },
    '',
  );
}

async function revalidateVisible(): Promise<void> {
  const current = story.value;
  if (!open.value || current === null || loading.value) {
    return;
  }
  try {
    await api.storyDetail(current.id);
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 404) {
      story.value = null;
      error.value = 'STORY_UNAVAILABLE';
      syncQuery();
    }
  }
}

function onWindowFocus(): void {
  void revalidateVisible();
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'visible') {
    void revalidateVisible();
  }
}

onMounted(() => {
  window.addEventListener('focus', onWindowFocus);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const savedScroll = window.history.state?.literatureWindowScrollY;
  if (typeof savedScroll === 'number') {
    window.requestAnimationFrame(() => window.scrollTo({ top: savedScroll }));
  }

  if (route.query.window !== 'open') {
    return;
  }

  open.value = true;
  const restoredId = typeof route.query.story === 'string' ? route.query.story : null;
  if (restoredId === null) {
    void showNext({ force: false, excludeCurrent: false });
    return;
  }

  const currentRequest = ++requestId.value;
  loading.value = true;
  const seen = rememberedSeen();
  void (async () => {
    try {
      const detail = await api.storyDetail(restoredId);
      if (requestId.value !== currentRequest) {
        return;
      }
      story.value = {
        id: detail.id,
        title: detail.title,
        excerpt: detail.body.slice(0, 140),
        topicTags: detail.topicTags,
        authorNickname: detail.authorNickname,
        authorAvatar: detail.authorAvatar,
        city: detail.city,
        publishedAt: detail.publishedAt,
      };
      seen.add(detail.id);
      syncQuery();
    } catch (caught) {
      if (requestId.value !== currentRequest) {
        return;
      }
      error.value =
        caught instanceof ApiError && caught.status === 404
          ? 'STORY_UNAVAILABLE'
          : 'NETWORK';
    } finally {
      if (requestId.value === currentRequest) {
        loading.value = false;
      }
    }
  })();
});

onBeforeUnmount(() => {
  window.removeEventListener('focus', onWindowFocus);
  document.removeEventListener('visibilitychange', onVisibilityChange);
});
</script>

<template>
  <section class="story-window" aria-labelledby="story-window-heading">
    <header class="window-head">
      <div>
        <p class="window-kicker">A window, far away</p>
        <h2 id="story-window-heading">远方的一扇窗</h2>
      </div>
      <p class="window-note">{{ note || '从公开城市故事里，看看与这段文字相近的生活。' }}</p>
    </header>

    <button
      v-if="!open"
      class="button button-quiet window-open"
      type="button"
      :disabled="!supported"
      @click="openWindow"
    >
      去城市里看看
    </button>
    <p v-else-if="error === 'UNSUPPORTED'" class="window-empty" role="status">
      {{ errorMessage }}
    </p>

    <div v-else class="window-panel" aria-live="polite">
      <div class="window-toolbar">
        <p class="window-hint">一次只推开一扇窗，不会自动连续加载。</p>
        <div class="window-actions">
          <button
            class="window-action"
            type="button"
            :disabled="error === 'ALL_SEEN'"
            @click="changeWindow"
          >
            换一扇窗
          </button>
          <button class="window-action" type="button" @click="closeWindow">收起</button>
        </div>
      </div>

      <p v-if="loading" class="window-empty" role="status">正在推开一扇窗…</p>

      <template v-else-if="story">
        <article class="preview">
          <p class="preview-city mono">
            {{ story.city.name }} · {{ story.city.countryCode }}
          </p>
          <h3 class="preview-title">{{ story.title }}</h3>
          <p class="preview-note">{{ note }}</p>
          <p class="preview-excerpt">{{ story.excerpt }}</p>
          <RouterLink
            class="button button-quiet preview-link"
            :to="{ name: 'story-detail', params: { id: story.id } }"
            @click="rememberScroll"
          >
            阅读完整故事
          </RouterLink>
        </article>
      </template>

      <div v-else-if="error !== 'NONE'" class="window-error" role="status">
        <p>{{ errorMessage }}</p>
        <button
          v-if="error === 'NETWORK' || error === 'EMPTY'"
          class="window-action"
          type="button"
          @click="retry"
        >
          再试一次
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.story-window {
  max-width: 34rem;
  margin: 34px auto 0;
  padding: 20px 22px;
  border: 1px dashed var(--line-strong);
  color: var(--muted);
}

.window-head {
  display: grid;
  gap: 6px;
}

.window-kicker {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.window-head h2 {
  color: var(--ink-soft);
  font-family: var(--font-kai);
  font-size: 19px;
  font-weight: 500;
}

.window-note {
  font-size: 11.5px;
  line-height: 1.8;
}

.window-open {
  margin-top: 14px;
}

.window-panel {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  animation: window-in 220ms var(--ease-out);
}

.window-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.window-hint {
  font-size: 10.5px;
}

.window-actions {
  display: flex;
  gap: 14px;
}

.window-action {
  padding: 2px 0;
  border: 0;
  border-bottom: 1px solid var(--line-strong);
  background: transparent;
  color: var(--ink-soft);
  font-size: 10.5px;
  letter-spacing: 0.06em;
  cursor: pointer;
}

.window-action:hover:not(:disabled) {
  border-color: var(--ink);
}

.window-action:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.window-empty {
  margin-top: 18px;
  font-family: var(--font-kai);
  font-size: 14px;
  line-height: 1.9;
}

.preview {
  margin-top: 18px;
}

.preview-city {
  color: var(--ochre-ink);
  font-size: 9.5px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.preview-title {
  margin-top: 5px;
  color: var(--ink);
  font-family: var(--font-kai);
  font-size: 22px;
  font-weight: 500;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.preview-note {
  margin-top: 6px;
  color: var(--ochre-ink);
  font-family: var(--font-kai);
  font-size: 11.5px;
}

.preview-excerpt {
  margin-top: 10px;
  color: var(--ink-soft);
  font-size: 12.5px;
  line-height: 1.9;
  white-space: pre-wrap;
}

.preview-link {
  margin-top: 16px;
}

.window-error {
  margin-top: 18px;
  color: var(--muted);
  font-family: var(--font-kai);
  font-size: 13px;
  line-height: 1.9;
}

.window-error .window-action {
  margin-top: 10px;
}

@keyframes window-in {
  from {
    opacity: 0;
    transform: translateY(-3px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 640px) {
  .story-window {
    padding: 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .window-panel {
    animation: none;
  }
}
</style>
