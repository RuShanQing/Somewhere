<script setup lang="ts">
defineProps<{ active: 'stories' | 'map' }>();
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
      :class="{ 'is-active': active === 'map' }"
      :aria-current="active === 'map' ? 'page' : undefined"
      :to="{ name: 'map' }"
    >
      世界记忆地图
    </RouterLink>
  </nav>
</template>

<style scoped>
.discover-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: -14px 0 22px;
}

.discover-nav-link {
  padding: 7px 15px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  font-size: 14px;
  transition: border-color 0.2s ease, color 0.2s ease, background 0.2s ease;
}

.discover-nav-link:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.discover-nav-link.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}
</style>
