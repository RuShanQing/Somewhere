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
  <article class="cover" aria-live="polite">
    <div class="cover-head flex flex-wrap items-baseline justify-between text-muted text-[11px] tracking-[0.12em]">
      <p class="cover-eyebrow inline-flex items-center">
        <span aria-hidden="true">·</span>
        {{ isToday ? '今日来信' : '历史期刊' }}
      </p>
      <p class="cover-date mono text-[10.5px]">{{ fullDateLabel(date) }}</p>
    </div>

    <p v-if="loading" class="cover-state text-muted font-note text-[15px]" role="status">正在拆开这一页…</p>

    <template v-else-if="isPublished && version">
      <p class="cover-kicker text-ochre-ink font-note text-[13px] tracking-[0.08em]">
        {{ formLabel(version.form) }} · {{ moodLabel(version.mood) }}
      </p>
      <h2 class="cover-title font-cover wrap-anywhere">
        <RouterLink
          :to="{ name: 'literature-detail', params: { workId: version.workId } }"
        >
          {{ version.title }}
        </RouterLink>
      </h2>
      <p class="cover-author text-ink-soft text-[13px]">作者 / {{ version.authorName }}</p>
      <p v-if="version.sourceEdition" class="cover-source mt-1 text-muted font-num text-[10.5px]">
        来源版本 / {{ version.sourceEdition }}
      </p>
      <RouterLink
        class="button cover-action"
        :to="{ name: 'literature-detail', params: { workId: version.workId } }"
      >
        阅读这封来信
      </RouterLink>
    </template>

    <template v-else-if="issue?.status === 'UNAVAILABLE'">
      <h2 class="cover-title cover-title-quiet font-cover wrap-anywhere text-ink-soft">这一天没有可公开的正文</h2>
      <p class="cover-lede text-muted text-[13px]">
        作品可能已被撤回，或授权已到期。这里不会用旧版本或其他作品冒充当期。
      </p>
    </template>

    <template v-else>
      <h2 class="cover-title cover-title-quiet font-cover wrap-anywhere text-ink-soft">这一天还没有编成期刊</h2>
      <p class="cover-lede text-muted text-[13px]">
        这一天没有可公开阅读的新作。可以翻阅其他日期，或进入文学档案。
      </p>
    </template>
  </article>
</template>

<style scoped>
.cover { padding: clamp(20px, 4vw, 42px); border: 1px solid var(--post-gold); background: var(--post-grain, none) var(--post-cream); }
.cover-head { gap: 8px 18px; }
.cover-eyebrow { gap: 7px; text-transform: uppercase; }
.cover-date, .cover-author, .cover-source { letter-spacing: 0.04em; }
.cover-kicker { margin-top: clamp(30px, 6vw, 58px); }
.cover-title { max-width: 16ch; margin-top: 10px; font-size: clamp(26px, 4.4vw, 48px); line-height: 1.22; text-wrap: balance; }
.cover-title a { text-decoration: underline; text-decoration-color: transparent; text-underline-offset: 8px; transition: text-decoration-color var(--dur-2) var(--ease-out); }
.cover-title a:hover { text-decoration-color: var(--ochre); }
.cover-title-quiet { margin-top: 40px; font-size: clamp(24px, 3vw, 34px); }
.cover-author { margin-top: 16px; }
.cover-lede { max-width: 44ch; margin-top: 22px; line-height: 1.9; }
.cover-action { margin-top: 28px; }
.cover-state { margin-top: 48px; }
</style>
