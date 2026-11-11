<script setup lang="ts">
import { computed } from 'vue';
import type { LiteratureIssue } from '../../../shared/api/client';
import { formLabel, moodLabel } from '../options';
import { fullDateLabel } from '../format';

const props = defineProps<{
  issue: LiteratureIssue | null;
  date: string;
  isToday: boolean;
  loading: boolean;
}>();

const version = computed(() => props.issue?.version ?? null);
const isPublished = computed(() => props.issue?.status === 'PUBLISHED' && version.value !== null);
</script>

<template>
  <article class="cover" :class="{ 'is-historic': !isToday }" aria-live="polite">
    <div class="cover-head">
      <p class="cover-eyebrow">
        <span aria-hidden="true">·</span>
        {{ isToday ? '今日来信' : '历史期刊' }}
      </p>
      <p class="cover-date mono">{{ fullDateLabel(date) }}</p>
    </div>

    <p v-if="loading" class="cover-state" role="status">正在拆开这一页…</p>

    <template v-else-if="isPublished && version">
      <p class="cover-kicker">
        {{ formLabel(version.form) }} · {{ moodLabel(version.mood) }}
      </p>
      <h2 class="cover-title">
        <RouterLink
          :to="{ name: 'literature-detail', params: { workId: version.workId } }"
        >
          {{ version.title }}
        </RouterLink>
      </h2>
      <p class="cover-author">作者 / {{ version.authorName }}</p>
      <p v-if="version.sourceEdition" class="cover-source">
        来源版本 / {{ version.sourceEdition }}
      </p>
      <p class="cover-lede">
        这一页只保留作品本身与必要书目信息。读完之后，可以安静离开，也可以继续翻下一封。
      </p>
      <RouterLink
        class="button cover-action"
        :to="{ name: 'literature-detail', params: { workId: version.workId } }"
      >
        阅读这封来信
      </RouterLink>
    </template>

    <template v-else-if="issue?.status === 'UNAVAILABLE'">
      <h2 class="cover-title cover-title-quiet">这一天没有可公开的正文</h2>
      <p class="cover-lede">
        作品可能已被撤回，或授权已到期。这里不会用旧版本或其他作品冒充当期。
      </p>
    </template>

    <template v-else>
      <h2 class="cover-title cover-title-quiet">这一天还没有编成期刊</h2>
      <p class="cover-lede">
        没有合格作品时，这里会保持空白；不会用示例文字或历史作品填充今日。
      </p>
    </template>
  </article>
</template>

<style scoped>
.cover {
  position: relative;
  display: flex;
  min-height: 340px;
  flex-direction: column;
  padding: clamp(24px, 4vw, 46px);
  border: 1px solid var(--line);
  background:
    linear-gradient(115deg, rgba(184, 130, 60, 0.05), transparent 42%),
    repeating-linear-gradient(
      0deg,
      transparent 0,
      transparent 31px,
      rgba(30, 29, 25, 0.025) 31px,
      rgba(30, 29, 25, 0.025) 32px
    ),
    var(--surface);
}

.cover::before {
  position: absolute;
  top: 14px;
  right: 16px;
  width: 42px;
  height: 42px;
  border-top: 1px solid var(--ochre);
  border-right: 1px solid var(--ochre);
  content: '';
  opacity: 0.55;
}

.cover.is-historic {
  background:
    linear-gradient(115deg, rgba(59, 74, 104, 0.04), transparent 42%),
    var(--surface);
}

.cover-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 18px;
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 0.12em;
}

.cover-eyebrow {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  text-transform: uppercase;
}

.cover-date {
  font-size: 10.5px;
  letter-spacing: 0.04em;
}

.cover-kicker {
  margin-top: clamp(30px, 6vw, 58px);
  color: var(--ochre-ink);
  font-family: var(--font-kai);
  font-size: 13px;
  letter-spacing: 0.08em;
}

.cover-title {
  max-width: 16ch;
  margin-top: 10px;
  font-family: var(--font-kai);
  font-size: clamp(30px, 4.4vw, 52px);
  font-weight: 500;
  line-height: 1.22;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.cover-title a {
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 8px;
  transition: text-decoration-color var(--dur-2) var(--ease-out);
}

.cover-title a:hover {
  text-decoration-color: var(--ochre);
}

.cover-title-quiet {
  margin-top: 40px;
  color: var(--ink-soft);
  font-size: clamp(24px, 3vw, 34px);
}

.cover-author {
  margin-top: 16px;
  color: var(--ink-soft);
  font-size: 13px;
  letter-spacing: 0.04em;
}

.cover-source {
  margin-top: 4px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.04em;
}

.cover-lede {
  max-width: 44ch;
  margin-top: 22px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.9;
}

.cover-action {
  align-self: flex-start;
  margin-top: 28px;
}

.cover-state {
  margin-top: 48px;
  color: var(--muted);
  font-family: var(--font-kai);
  font-size: 15px;
}

@media (max-width: 640px) {
  .cover {
    min-height: 0;
    padding: 22px 20px 26px;
  }

  .cover-title {
    font-size: clamp(28px, 9vw, 40px);
  }
}
</style>
