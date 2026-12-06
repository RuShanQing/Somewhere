<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import ClientShell from './app/components/ClientShell.vue';

// 双壳：/admin/* 由懒加载的 AdminShell 路由组件承载（见 router.ts），
// C 端主 bundle 不携带任何后台布局代码。
const route = useRoute();
const isAdminShell = computed(() => route.meta.adminShell === true);
</script>

<template>
  <RouterView v-if="isAdminShell" />
  <ClientShell v-else />
</template>