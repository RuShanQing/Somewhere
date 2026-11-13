<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type PassageLineage } from '../../../shared/api/client';

const props = defineProps<{ passageId: string }>();

const lineage = ref<PassageLineage | null>(null);
const loadError = ref(false);

async function load(): Promise<void> {
  loadError.value = false;
  try {
    lineage.value = await api.passageLineage(props.passageId);
  } catch {
    lineage.value = null;
    loadError.value = true;
  }
}

onMounted(load);
</script>

<template>
  <section
    v-if="lineage && lineage.items.length > 1"
    class="journey-lineage"
    aria-labelledby="journey-lineage-title"
  >
    <h3 id="journey-lineage-title">这一路是怎么走过来的</h3>

    <ol class="journey-lineage-list">
      <li
        v-for="(item, index) in lineage.items"
        :key="item.passageId"
        class="journey-lineage-item"
        :data-current="item.role === 'CURRENT' ? 'true' : undefined"
      >
        <span class="journey-lineage-step" aria-hidden="true">{{ index + 1 }}</span>
        <RouterLink
          v-if="item.role !== 'CURRENT'"
          class="journey-lineage-link"
          :to="{ name: 'passage-detail', params: { id: item.passageId } }"
        >
          {{ item.topic }}
        </RouterLink>
        <span v-else class="journey-lineage-current">
          {{ item.topic }}
          <span class="journey-lineage-tag">当前这一程</span>
        </span>
      </li>
    </ol>

    <p v-if="lineage.truncated" class="passage-hint">
      更早或更晚的某一段暂时不可访问，序列在这里截断。
    </p>
    <p v-if="lineage.nextCursor" class="passage-hint">
      还有更多段落未显示。
    </p>
  </section>

  <p v-else-if="loadError" class="passage-hint">暂时读不到这一路的完整序列。</p>
</template>

<style scoped>
.journey-lineage {
  display: grid;
  gap: 10px;
  padding: 12px 0;
  border-top: 1px solid var(--line);
}

.journey-lineage h3 {
  margin: 0;
  font-size: 0.9rem;
  color: var(--muted);
}

.journey-lineage-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.journey-lineage-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
}

.journey-lineage-step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 1px solid var(--line);
  border-radius: 50%;
  color: var(--muted);
  font-size: 0.7rem;
}

.journey-lineage-item[data-current='true'] .journey-lineage-step {
  border-color: var(--indigo);
  color: var(--indigo);
}

.journey-lineage-link {
  color: inherit;
}

.journey-lineage-current {
  color: var(--ink);
  font-weight: 600;
}

.journey-lineage-tag {
  margin-left: 6px;
  padding: 0 6px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 400;
}
</style>
