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

<style scoped>
.skip-link {
  position: absolute;
  top: -100px;
  left: 16px;
  z-index: 20;
  padding: 10px 18px;
  border-radius: 999px;
  background: var(--ink);
  color: var(--paper);
  transition: top 0.15s ease;
}

.skip-link:focus {
  top: 16px;
}

.app-shell {
  display: grid;
  grid-template-columns: 288px minmax(0, 1fr);
  grid-template-rows: 1fr auto;
  min-height: 100vh;
  background-image: linear-gradient(90deg, var(--paper-deep) 0 288px, transparent 288px);
}

.app-main {
  grid-column: 2;
  padding: 56px clamp(24px, 5vw, 80px) 48px;
}

.app-main:focus {
  outline: none;
}

.app-footer {
  grid-column: 2;
  padding: 0 clamp(24px, 5vw, 80px) 32px;
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 0.12em;
}

.fatal-shell {
  display: grid;
  min-height: 100vh;
  padding: 40px 20px;
  place-items: center;
  background:
    radial-gradient(circle at 18% 12%, rgba(149, 86, 47, 0.1), transparent 42%),
    var(--paper);
}

.fatal-main {
  width: min(100%, 520px);
  padding: clamp(28px, 5vw, 44px);
  border: 1px solid var(--line);
  border-radius: 20px;
  background: var(--surface);
}

.fatal-main:focus {
  outline: none;
}

.fatal-eyebrow {
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.fatal-hint {
  margin-top: 14px;
  color: var(--muted);
}

.fatal-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 24px;
}

@media (max-width: 900px) {
  .app-shell {
    display: block;
    background-image: none;
  }

  .app-main {
    padding: 28px 20px 40px;
  }

  .app-footer {
    padding: 0 20px 28px;
  }
}

/* ---------- 认证页 ---------- */

.auth-shell {
  display: grid;
  min-height: 100vh;
  padding: 40px 20px;
  place-items: center;
  background:
    radial-gradient(circle at 18% 12%, rgba(149, 86, 47, 0.1), transparent 42%),
    radial-gradient(circle at 82% 88%, rgba(38, 36, 31, 0.08), transparent 46%),
    var(--paper);
}

.auth-main:focus {
  outline: none;
}
</style>
