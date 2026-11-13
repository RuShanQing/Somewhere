<script setup lang="ts">
import { computed } from 'vue';
import type { DeliveryProgress, PassageSummary } from '../../../shared/api/client';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';
import JourneyStamps from './JourneyStamps.vue';
import { cardStatusHint, cityLabels, kindLabel, progressLabel } from '../passage-groups';

const props = withDefaults(
  defineProps<{
    passage: PassageSummary;
    /** 本人城市；接口失败或未设置时为 null，卡片只显示对方城市。 */
    selfCityName?: string | null;
    /** 走过的路用紧凑样式：只标注终态。 */
    compact?: boolean;
    /** 双邮戳；尚未加载或读取失败时为 null，卡片不假装「尚未寄出」。 */
    progress?: DeliveryProgress | null;
  }>(),
  { selfCityName: null, compact: false, progress: null },
);

const cities = computed(() => cityLabels(props.passage, props.selfCityName));
const kind = computed(() => kindLabel(props.passage.kind));
const statusHint = computed(() => cardStatusHint(props.passage));
</script>

<template>
  <article class="passage-card" :class="{ 'passage-card-compact': compact }">
    <RouterLink
      class="passage-main"
      :to="{ name: 'passage-detail', params: { id: passage.id } }"
    >
      <span class="passage-topic">{{ passage.topic }}</span>

      <span class="passage-meta">
        <UserAvatar
          :user-id="passage.counterpart.id"
          :avatar="passage.counterpart.avatar"
          :size="24"
          label="对方头像"
        />
        与 {{ passage.counterpart.nickname }}
      </span>

      <span v-if="cities.length" class="passage-cities">{{ cities.join(' · ') }}</span>

      <span class="passage-badges">
        <span v-if="compact" class="passage-status-badge">
          {{ progressLabel(passage.progressStatus) }}
        </span>
        <span class="passage-kind-badge">{{ kind }}</span>
        <span v-if="compact && passage.completedAt" class="passage-keepsake-tag">
          有完成票根
        </span>
        <span v-if="passage.previousPassage" class="passage-continuation">
          续自 {{ passage.previousPassage.topic }}
        </span>
      </span>

      <JourneyStamps v-if="progress" :progress="progress" />

      <span class="passage-hint">{{ statusHint }}</span>
    </RouterLink>

    <RouterLink
      v-if="passage.permissions.canSend"
      class="button button-quiet passage-compose"
      :to="{ name: 'compose', query: { passageId: passage.id } }"
    >
      写一张明信片
    </RouterLink>
  </article>
</template>

<style scoped>
/* 首页是双列台账：卡片自带四周边框，覆盖全局列表行的单边下划线。 */
.passage-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  height: 100%;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
}

.passage-main {
  display: grid;
  gap: 5px;
  width: 100%;
  color: inherit;
  text-decoration: none;
}

.passage-main:focus-visible {
  outline: 2px solid var(--indigo);
  outline-offset: 2px;
}

.passage-compose {
  margin-top: 10px;
}

.passage-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.passage-cities {
  color: var(--muted);
  font-size: 0.85rem;
  letter-spacing: 0.04em;
}

.passage-kind-badge {
  padding: 2px 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  font-size: 0.78rem;
}

.passage-continuation {
  color: var(--muted);
  font-size: 0.78rem;
}

.passage-keepsake-tag {
  padding: 2px 8px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  color: var(--ink-soft);
  font-size: 0.78rem;
}

.passage-card-compact .passage-topic {
  font-size: 1rem;
}
</style>
