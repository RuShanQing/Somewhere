<script setup lang="ts">
import PostageStamp from '../../../shared/ui/PostageStamp.vue';
import type { StampVariant } from '../../../shared/ui/letter-types';
import PanelSection from './PanelSection.vue';

/**
 * 邮票收藏只做票样展示：没有收藏数据、没有计数，
 * 也不暗示这些邮票已经属于用户。
 */
withDefaults(defineProps<{ hidden?: boolean }>(), { hidden: false });

const samples: ReadonlyArray<StampVariant> = ['standard', 'airmail', 'night'];
</script>

<template>
  <PanelSection title="邮票收藏" :hidden="hidden">
    <p class="collection-note">票样预览。收藏尚未开放，这里还没有属于你的邮票。</p>
    <ul class="collection-slots">
      <li v-for="variant in samples" :key="variant" class="collection-slot">
        <PostageStamp :variant="variant" decorative />
      </li>
    </ul>
    <span class="collection-badge">规划中</span>
  </PanelSection>
</template>

<style scoped>
.collection-note {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.75;
}

.collection-slots {
  display: flex;
  gap: 10px;
  margin-top: 12px;
  padding: 0;
  list-style: none;
}

.collection-slot {
  width: 46px;
}

.collection-badge {
  display: inline-block;
  margin-top: 12px;
  padding: 1px 7px;
  border: 1px solid var(--line-strong);
  border-radius: 2px;
  color: var(--muted);
  font-size: 10.5px;
  letter-spacing: 0.12em;
  line-height: 1.5;
}
</style>
