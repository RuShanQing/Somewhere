<script setup lang="ts">
import { computed } from 'vue';
import m3Discover from '../../../assets/landing/m3-discover.webp';
import type { LiteratureIssue, PublicStoryItem } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { moodLabel } from '../../../shared/story/mood-topics';
import { Button } from '../../../shared/ui/button';

const FORM_LABELS: Record<string, string> = {
  ESSAY: '散文',
  POEM: '诗歌',
  LETTER: '书信',
  EXCERPT: '节选',
};

function formLabel(value: string): string {
  return FORM_LABELS[value] ?? value;
}

const props = defineProps<{
  stories: PublicStoryItem[];
  storiesLoading: boolean;
  storiesError: boolean;
  issue: LiteratureIssue | null;
  issueLoading: boolean;
  issueError: boolean;
}>();

const publishedVersion = computed(() =>
  props.issue?.status === 'PUBLISHED' && props.issue.version ? props.issue.version : null,
);
</script>

<template>
  <section class="discover-band" aria-labelledby="landing-discover-title">
    <img
      class="band-plate"
      :src="m3Discover"
      alt=""
      aria-hidden="true"
      decoding="async"
    />

    <div class="band-inner">
      <header class="band-head">
        <div>
          <p class="band-eyebrow">03 · Discover &amp; Literature</p>
          <h2 id="landing-discover-title">公开的城市故事与每日世界来信</h2>
          <p class="band-lead">
            不设热度榜，不按点赞排序。这里只展示作者主动公开且已通过审核的生活片段，以及经人工审定的公有领域文学来信。
          </p>
        </div>
        <div class="band-links">
          <Button as-child variant="quiet">
            <RouterLink to="/discover">进入发现页</RouterLink>
          </Button>
          <Button as-child variant="quiet">
            <RouterLink to="/discover/literature">浏览世界来信</RouterLink>
          </Button>
        </div>
      </header>

      <!-- 两栏端正卡片稳居底部俯拍水彩画册插画上方留白区 -->
      <div class="discover-grid">
        <article class="folio-card" aria-label="已审核城市故事">
          <div class="folio-head">
            <span class="folio-kicker">城市故事站</span>
            <span class="folio-chip">已审核公开</span>
          </div>

          <p v-if="storiesLoading" class="folio-state" role="status">正在读取公开故事…</p>
          <p v-else-if="storiesError" class="folio-state">
            公开故事暂时未能读取。你可以直接进入发现页重试，我们不会用虚构故事填充这里。
          </p>
          <ul v-else-if="stories.length > 0" class="story-preview-list">
            <li v-for="story in stories" :key="story.id" class="story-preview-item">
              <h3>
                <RouterLink :to="{ name: 'story-detail', params: { id: story.id } }">
                  {{ story.title }}
                </RouterLink>
              </h3>
              <p class="story-meta">
                {{ story.city.name }} · {{ story.authorNickname }} · {{ formatDateTime(story.publishedAt) }}
              </p>
              <p class="story-excerpt">{{ story.excerpt }}</p>
            </li>
          </ul>
          <div v-else class="folio-empty">
            <h3>暂无已公开故事</h3>
            <p>发现页只呈现经人工审核且作者主动公开的城市片段；不会以示例账号或伪造内容填充。</p>
          </div>
        </article>

        <article class="folio-card" aria-label="今日世界来信">
          <div class="folio-head">
            <span class="folio-kicker">世界来信</span>
            <span class="folio-chip">每日至多一封</span>
          </div>

          <p v-if="issueLoading" class="folio-state" role="status">正在拆开今日刊期…</p>
          <p v-else-if="issueError" class="folio-state">
            期刊目录暂时未能读取，请稍后前往世界来信页查看。
          </p>
          <div v-else-if="publishedVersion" class="lit-preview">
            <p class="lit-meta">
              {{ formLabel(publishedVersion.form) }} · {{ moodLabel(publishedVersion.mood) }}
            </p>
            <h3>
              <RouterLink :to="{ name: 'literature-detail', params: { workId: publishedVersion.workId } }">
                {{ publishedVersion.title }}
              </RouterLink>
            </h3>
            <p class="lit-author">作者 / {{ publishedVersion.authorName }}</p>
            <p v-if="publishedVersion.sourceEdition" class="lit-source">
              来源版本 / {{ publishedVersion.sourceEdition }}
            </p>
            <RouterLink
              class="lit-link"
              :to="{ name: 'literature-detail', params: { workId: publishedVersion.workId } }"
            >
              阅读这封来信 →
            </RouterLink>
          </div>
          <div v-else class="folio-empty">
            <h3>今日期刊待发布或暂不可用</h3>
            <p>世界来信按 UTC 日期编排，源自 36 篇公有领域种子库与人工审定；未刊发日期保持诚实留白。</p>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.discover-band {
  position: relative;
  overflow: hidden;
  background: var(--landing-parchment);
  border-top: 1px solid rgba(185, 154, 97, 0.34);
  color: var(--post-navy);
}

.band-plate {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center bottom;
  pointer-events: none;
  z-index: 0;
}

.band-inner {
  position: relative;
  z-index: 2;
  max-width: 1200px;
  margin-inline: auto;
  padding: clamp(72px, 8vw, 108px) clamp(20px, 4vw, 48px) clamp(210px, 24vw, 290px);
}

.band-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px 28px;
}

.band-eyebrow {
  color: var(--landing-gold-ink);
  font-family: var(--post-serif);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
}

h2 {
  margin-top: 12px;
  font-family: var(--post-serif);
  font-size: clamp(28px, 3.2vw, 42px);
  font-weight: 600;
  line-height: 1.24;
  color: var(--post-navy);
}

.band-lead {
  margin-top: 14px;
  max-width: 58ch;
  color: var(--ink-soft);
  font-size: 14.5px;
  line-height: 1.85;
}

.band-links {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.discover-grid {
  margin-top: 34px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.folio-card {
  padding: 24px 26px;
  background: rgba(252, 248, 239, 0.96);
  border: 1px solid rgba(185, 154, 97, 0.54);
  border-radius: 3px;
  box-shadow: 0 16px 34px -24px rgba(25, 42, 57, 0.2);
}

.folio-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(25, 42, 57, 0.12);
}

.folio-kicker {
  font-family: var(--post-serif);
  font-size: 17px;
  font-weight: 600;
  color: var(--post-navy);
}

.folio-chip {
  padding: 2px 8px;
  border-radius: 2px;
  background: var(--sage-soft);
  color: var(--sage-ink);
  font-size: 11px;
}

.folio-state {
  margin-top: 16px;
  color: var(--muted);
  font-size: 13.5px;
  line-height: 1.75;
}

.story-preview-list {
  margin-top: 14px;
  display: grid;
  gap: 14px;
}

.story-preview-item + .story-preview-item {
  padding-top: 14px;
  border-top: 1px solid rgba(25, 42, 57, 0.1);
}

.story-preview-item h3,
.lit-preview h3,
.folio-empty h3 {
  font-family: var(--post-serif);
  font-size: 19px;
  font-weight: 600;
  color: var(--post-navy);
}

.story-preview-item h3 a:hover,
.lit-preview h3 a:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

.story-meta,
.lit-author,
.lit-source {
  margin-top: 4px;
  color: var(--muted);
  font-size: 12px;
}

.story-excerpt,
.folio-empty p {
  margin-top: 8px;
  color: var(--ink-soft);
  font-size: 13.5px;
  line-height: 1.75;
}

.lit-preview {
  margin-top: 16px;
}

.lit-meta {
  color: var(--landing-gold-ink);
  font-size: 12px;
  letter-spacing: 0.06em;
}

.lit-preview h3 {
  margin-top: 8px;
}

.lit-link {
  display: inline-block;
  margin-top: 14px;
  color: var(--post-navy);
  font-size: 13px;
  border-bottom: 1px solid rgba(25, 42, 57, 0.36);
}

.folio-empty {
  margin-top: 16px;
}

@media (max-width: 820px) {
  .discover-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 700px) {
  .band-inner {
    padding: 56px 18px 176px;
  }

  .folio-card {
    padding: 20px;
  }
}
</style>
