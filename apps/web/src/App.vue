<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import AppHeader from './app/components/AppHeader.vue';
import { hasFatalError, resetFatalError } from './shared/state/app-health';

const route = useRoute();
const showShell = computed(() => route.meta.mainNav === true || route.meta.shell === true);

function reload(): void {
  resetFatalError();
  window.location.reload();
}
</script>

<template>
  <a class="skip-link" href="#main-content">跳到主要内容</a>

  <div v-if="hasFatalError" class="fatal-shell">
    <main id="main-content" class="fatal-main" tabindex="-1">
      <p class="fatal-eyebrow">Somewhere</p>
      <h1>页面出了一点问题</h1>
      <p class="fatal-hint">
        你的信件和记忆都还在，只是这个页面没能加载完整。重新载入通常就能继续。
      </p>
      <div class="fatal-actions">
        <button class="button" type="button" @click="reload">重新载入</button>
        <RouterLink class="button button-quiet" to="/discover" @click="resetFatalError">
          先回到发现
        </RouterLink>
      </div>
    </main>
  </div>

  <div v-else-if="showShell" class="app-shell">
    <AppHeader />
    <main id="main-content" class="app-main" tabindex="-1">
      <RouterView />
    </main>
    <footer class="app-footer">Somewhere · 慢一点，也能抵达</footer>
  </div>

  <div v-else class="auth-shell">
    <main id="main-content" class="auth-main" tabindex="-1">
      <RouterView />
    </main>
  </div>
</template>
