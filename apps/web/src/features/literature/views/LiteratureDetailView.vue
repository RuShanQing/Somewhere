<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  ApiError,
  api,
  type LiteratureCard as LiteratureCardModel,
  type LiteratureDetail,
  type LiteratureSimilarStrategy,
} from '../../../shared/api/client';
import LiteratureCard from '../components/LiteratureCard.vue';
import LiteratureMarkdown from '../components/LiteratureMarkdown.vue';
import StoryWindow from '../components/StoryWindow.vue';
import ContentUnavailableState from '../../../shared/ui/ContentUnavailableState.vue';
import { formLabel, moodLabel } from '../options';
import { parseLiteratureBody } from '../markdown';

const route = useRoute();
const workId = computed(() => (typeof route.params.workId === 'string' ? route.params.workId : ''));
const detail = ref<LiteratureDetail | null>(null);
const loading = ref(true);
const errorType = ref<'not-found' | 'network' | null>(null);

const similarItems = ref<LiteratureCardModel[]>([]);
const similarStrategy = ref<LiteratureSimilarStrategy | null>(null);
const similarLoading = ref(false);
const similarError = ref(false);

let loadSeq = 0;
let similarSeq = 0;

const blocks = computed(() =>
  detail.value === null ? [] : parseLiteratureBody(detail.value.bodyMarkdown),
);
const isTranslation = computed(
  () =>
    detail.value !== null &&
    detail.value.originalLanguage.toLowerCase() !== detail.value.displayLanguage.toLowerCase(),
);
const archiveTarget = computed(() => ({
  name: 'literature-archive' as const,
  query:
    errorType.value !== 'not-found' && route.query.from === 'archive'
      ? {
          ...(typeof route.query.form === 'string' ? { form: route.query.form } : {}),
          ...(typeof route.query.mood === 'string' ? { mood: route.query.mood } : {}),
        }
      : {},
}));

function similarTarget(targetWorkId: string) {
  return {
    name: 'literature-detail' as const,
    params: { workId: targetWorkId },
    query:
      route.query.from === 'archive'
        ? {
            from: 'archive',
            ...(typeof route.query.form === 'string' ? { form: route.query.form } : {}),
            ...(typeof route.query.mood === 'string' ? { mood: route.query.mood } : {}),
          }
        : {},
  };
}

async function loadSimilar(targetWorkId: string): Promise<void> {
  const seq = ++similarSeq;
  similarLoading.value = true;
  similarError.value = false;

  try {
    const result = await api.literatureSimilar(targetWorkId, { limit: 4 });
    if (seq !== similarSeq || workId.value !== targetWorkId) {
      return;
    }
    similarItems.value = result.items;
    similarStrategy.value = result.strategy;
  } catch {
    if (seq !== similarSeq || workId.value !== targetWorkId) {
      return;
    }
    similarItems.value = [];
    similarStrategy.value = null;
    similarError.value = true;
  } finally {
    if (seq === similarSeq && workId.value === targetWorkId) {
      similarLoading.value = false;
    }
  }
}

async function load(): Promise<void> {
  const targetWorkId = workId.value;
  if (route.name !== 'literature-detail' || !targetWorkId) {
    return;
  }
  const seq = ++loadSeq;
  similarSeq += 1;
  loading.value = true;
  errorType.value = null;
  similarItems.value = [];
  similarStrategy.value = null;
  similarError.value = false;
  similarLoading.value = false;

  try {
    const loaded = await api.literatureDetail(targetWorkId);
    if (seq !== loadSeq) {
      return;
    }
    detail.value = loaded;
    loading.value = false;
    void loadSimilar(loaded.workId);
  } catch (error) {
    if (seq !== loadSeq) {
      return;
    }
    detail.value = null;
    errorType.value = error instanceof ApiError && error.status === 404 ? 'not-found' : 'network';
    loading.value = false;
  }
}

watch(
  workId,
  (nextWorkId) => {
    if (route.name !== 'literature-detail' || !nextWorkId) {
      return;
    }
    void load();
  },
  { immediate: true },
);
</script>

<template>
  <div class="reading-page">
    <div class="reading-top">
      <RouterLink class="back-link" :to="archiveTarget">← 返回文学档案</RouterLink>
      <p class="reading-mark mono">World Letter / 世界来信</p>
    </div>

    <p v-if="loading" class="form-status" role="status">正在展开这一页…</p>

    <ContentUnavailableState
      v-else-if="errorType === 'not-found'"
      heading-tag="h1"
      title="这篇作品现在不可公开阅读"
      description="这个链接指向的作品现在无法公开阅读；不会显示旧版本正文，也不会用其他作品替代。"
      root-target="/discover/literature/archive"
      root-label="返回文学档案"
    />

    <div v-else-if="errorType === 'network'" class="reading-error" role="alert">
      <p class="error-kicker">Connection</p>
      <h1>这一页没有读出来</h1>
      <p>网络可能中断了。你的位置还在，可以重新试一次。</p>
      <button class="button button-quiet" type="button" @click="load">重新读取</button>
    </div>

    <article v-else-if="detail" class="work">
      <header class="work-head">
        <p class="work-kicker">
          {{ formLabel(detail.form) }} · {{ moodLabel(detail.mood) }}
        </p>
        <h1 class="work-title">{{ detail.title }}</h1>
        <p v-if="detail.originalTitle" class="work-original">{{ detail.originalTitle }}</p>
        <p class="work-author">作者 / {{ detail.authorName }}</p>

        <dl class="work-meta">
          <div>
            <dt>原作语言</dt>
            <dd>{{ detail.originalLanguage }}</dd>
          </div>
          <div>
            <dt>展示语言</dt>
            <dd>{{ detail.displayLanguage }}</dd>
          </div>
          <div v-if="detail.sourceEdition">
            <dt>来源版本</dt>
            <dd>{{ detail.sourceEdition }}</dd>
          </div>
          <div>
            <dt>公开日期</dt>
            <dd>{{ detail.publishedAt.slice(0, 10) }}</dd>
          </div>
        </dl>
      </header>

      <div class="work-body">
        <LiteratureMarkdown :blocks="blocks" />
      </div>

      <p class="end-mark" aria-label="正文结束">
        <span aria-hidden="true">·</span>
        正文结束
        <span aria-hidden="true">·</span>
      </p>

      <footer class="work-foot">
        <h2>关于这一页</h2>
        <p>
          本页正文来自已核验版本，只呈现当前允许公开的内容。版本标识
          <span class="mono version-id">{{ detail.versionId }}</span>。
        </p>
        <p v-if="isTranslation">
          这是一个译本：原作语言为 {{ detail.originalLanguage }}，展示语言为
          {{ detail.displayLanguage }}；译者信息以版本记录为准。
        </p>
        <p v-else>
          作品以原文语言 {{ detail.originalLanguage }} 展示。
        </p>
        <RouterLink class="button button-quiet" :to="archiveTarget">再读一页</RouterLink>
      </footer>

      <section
        class="work-foot"
        data-testid="literature-similar-section"
        aria-labelledby="literature-similar-heading"
      >
        <h2 id="literature-similar-heading">相似心境 · 关联阅读</h2>
        <p>
          {{
            similarStrategy === 'TAG_FALLBACK'
              ? '按相近心境与文体为你选出同处公共阅读馆藏的公开来信，不依赖外部推荐服务。'
              : '根据馆藏作品的离线静态文脉与心境相近度选出，不追踪阅读历史，也不调用线上模型。'
          }}
        </p>

        <p v-if="similarLoading" class="form-status" role="status">正在寻找相近来信…</p>

        <div v-else-if="similarError" role="status">
          <p class="form-alert">相似来信暂时没有读出来，正文仍可继续阅读。</p>
          <div class="form-actions">
            <button
              class="button button-quiet"
              type="button"
              @click="loadSimilar(detail.workId)"
            >
              重新读取
            </button>
          </div>
        </div>

        <ul
          v-else-if="similarItems.length > 0"
          class="similar-list"
          data-testid="literature-similar-list"
        >
          <li v-for="item in similarItems" :key="item.workId">
            <LiteratureCard :item="item" :to="similarTarget(item.workId)" />
          </li>
        </ul>

        <p v-else class="form-status" data-testid="literature-similar-empty">
          当前暂无其他同心境或相似的公开来信。
        </p>
      </section>

      <StoryWindow :key="detail.workId" :mood="detail.mood" :work-id="detail.workId" />
    </article>
  </div>
</template>

<style scoped>
.reading-page {
  max-width: 980px;
  margin: 0 auto;
}

.reading-top {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.back-link {
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 0.05em;
}

.back-link:hover {
  color: var(--ink);
}

.reading-mark {
  color: var(--muted);
  font-size: 9.5px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.work {
  padding: clamp(28px, 6vw, 64px) 0 20px;
}

.work-head {
  max-width: 40rem;
  margin: 0 auto;
}

.work-kicker {
  color: var(--ochre-ink);
  font-family: var(--font-kai);
  font-size: 12.5px;
  letter-spacing: 0.08em;
}

.work-title {
  margin-top: 12px;
  font-family: var(--heading-font, var(--font-kai));
  font-size: clamp(30px, 5vw, 50px);
  font-weight: 500;
  line-height: 1.22;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.work-original {
  margin-top: 8px;
  color: var(--muted);
  font-family: var(--font-kai);
  font-size: 14px;
}

.work-author {
  margin-top: 14px;
  color: var(--ink-soft);
  font-size: 13px;
}

.work-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 26px;
  margin: 22px 0 0;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 10.5px;
}

.work-meta div {
  display: flex;
  gap: 6px;
}

.work-meta dt,
.work-meta dd {
  margin: 0;
}

.work-meta dd {
  color: var(--ink-soft);
}

.work-body {
  margin-top: clamp(34px, 7vw, 72px);
}

.end-mark {
  margin: 48px auto 0;
  color: var(--muted);
  font-family: var(--font-kai);
  font-size: 11.5px;
  letter-spacing: 0.18em;
  text-align: center;
}

.end-mark span {
  margin: 0 8px;
  color: var(--ochre);
}

.work-foot {
  max-width: 34rem;
  margin: clamp(42px, 8vw, 76px) auto 0;
  padding-top: 20px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 12px;
  line-height: 1.9;
}

.work-foot h2 {
  margin-bottom: 6px;
  color: var(--ink);
  font-family: var(--font-kai);
  font-size: 17px;
  font-weight: 500;
}

.work-foot p + p {
  margin-top: 8px;
}

.version-id {
  overflow-wrap: anywhere;
  font-size: 10px;
}

.similar-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 24px;
  margin-top: 14px;
}

.reading-error {
  max-width: 40rem;
  margin: clamp(60px, 12vw, 120px) auto;
}

.error-kicker {
  color: var(--red);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.reading-error h1 {
  margin-top: 12px;
  font-family: var(--heading-font, var(--font-kai));
  font-size: clamp(26px, 4vw, 36px);
  font-weight: 500;
}

.reading-error p {
  margin-top: 14px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.9;
}

.reading-error .button {
  margin-top: 24px;
}

@media (max-width: 640px) {
  .work {
    padding-top: 26px;
  }

  .work-title {
    font-size: clamp(28px, 9vw, 40px);
  }

  .work-meta {
    gap: 8px 16px;
  }

  .similar-list {
    grid-template-columns: 1fr;
  }
}
</style>
