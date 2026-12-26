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
      <div class="passage-identity">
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
      </div>

      <div class="passage-progress-col">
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
      </div>
    </RouterLink>

    <RouterLink
      v-if="passage.permissions.canSend && !compact"
      class="button button-quiet passage-compose"
      :to="{ name: 'compose', query: { passageId: passage.id } }"
    >
      写一张明信片
    </RouterLink>
    <slot name="actions" />
  </article>
</template>

<style scoped>
/* 首页是双列台账：卡片自带四周边框，覆盖全局列表行的单边下划线。 */
.passage-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  height: 100%;
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
}

.passage-main {
  display: grid;
  gap: 8px;
  width: 100%;
  color: inherit;
  text-decoration: none;
}

.passage-identity,
.passage-progress-col {
  display: grid;
  gap: 6px;
  align-content: start;
}

.passage-compose {
  margin-top: 12px;
  flex: none;
}

@container (min-width: 720px) {
  .passage-card:not(.passage-card-compact) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 28px;
    padding: 20px 24px;
  }

  .passage-card:not(.passage-card-compact) .passage-main {
    flex: 1 1 auto;
    grid-template-columns: minmax(220px, 0.85fr) minmax(260px, 1.15fr);
    gap: 24px;
    align-items: center;
  }

  .passage-card:not(.passage-card-compact) .passage-progress-col {
    border-left: 1px solid var(--line);
    padding-left: 24px;
  }

  .passage-card:not(.passage-card-compact) .passage-compose {
    margin-top: 0;
  }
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

.passage-kind-badge,
.passage-keepsake-tag {
  padding: 2px 8px;
  border-radius: var(--radius);
  background: rgba(25, 42, 57, 0.05);
  color: var(--muted);
  font-size: 0.78rem;
}

.passage-continuation {
  color: var(--muted);
  font-size: 0.78rem;
}

.passage-card-compact .passage-topic {
  font-size: 1rem;
}
</style>
