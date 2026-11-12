<script setup lang="ts">
defineProps<{ active: 'stories' | 'literature' | 'map' | 'encounters' }>();
</script>

<template>
  <nav class="discover-nav" aria-label="发现分栏">
    <RouterLink
      class="discover-nav-link"
      :class="{ 'is-active': active === 'stories' }"
      :aria-current="active === 'stories' ? 'page' : undefined"
      :to="{ name: 'discover' }"
    >
      城市故事站
    </RouterLink>
    <RouterLink
      class="discover-nav-link"
      :class="{ 'is-active': active === 'literature' }"
      :aria-current="active === 'literature' ? 'page' : undefined"
      :to="{ name: 'literature' }"
    >
      世界来信
    </RouterLink>
    <RouterLink
      class="discover-nav-link"
      :class="{ 'is-active': active === 'map' }"
      :aria-current="active === 'map' ? 'page' : undefined"
      :to="{ name: 'map' }"
    >
      世界记忆地图
    </RouterLink>
    <RouterLink
      class="discover-nav-link"
      :class="{ 'is-active': active === 'encounters' }"
      :aria-current="active === 'encounters' ? 'page' : undefined"
      :to="{ name: 'encounters' }"
    >
      相遇
    </RouterLink>
  </nav>
</template>

<style scoped>
.discover-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 26px;
  margin: -4px 0 26px;
}

.discover-nav-link {
  position: relative;
  padding: 0 0 6px;
  color: var(--muted);
  font-size: 13px;
  letter-spacing: 0.08em;
  transition: color var(--dur-1) var(--ease-out);
}

.discover-nav-link:hover {
  color: var(--ink);
}

.discover-nav-link.is-active {
  color: var(--ink);
}

.discover-nav-link.is-active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 1.5px;
  background: var(--ochre);
}
</style>
