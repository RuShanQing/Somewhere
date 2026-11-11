<script setup lang="ts">
import { computed } from 'vue';
import { avatarDataUri, resolveComposition, type AvatarComposition } from '../avatar/avatar';

const props = withDefaults(
  defineProps<{
    userId: string;
    avatar?: AvatarComposition | null;
    size?: number;
    label?: string;
  }>(),
  { avatar: null, size: 48, label: '用户头像' },
);

const src = computed(() => avatarDataUri(resolveComposition(props.userId, props.avatar)));
</script>

<template>
  <img class="user-avatar" :src="src" :width="size" :height="size" :alt="label" />
</template>

<style scoped>
.user-avatar {
  display: inline-block;
  border-radius: 50%;
  flex-shrink: 0;
}
</style>