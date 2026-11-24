<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import AppHeader from './app/components/AppHeader.vue';
import BrandMark from './app/components/BrandMark.vue';
import { useAuthStore } from './shared/stores/auth';
import { hasFatalError, resetFatalError } from './shared/state/app-health';

const route = useRoute();
const auth = useAuthStore();
const vintage = computed(() => auth.isAuthenticated && !route.meta.requiresModerator && !route.meta.requiresAdmin && route.name !== 'forbidden');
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

  <div v-else-if="showShell" class="app-shell" :data-theme="vintage ? 'vintage' : undefined">
    <AppHeader :data-postal="vintage || undefined" />
    <main id="main-content" class="app-main" tabindex="-1">
      <RouterView />
    </main>
    <footer class="app-footer">Somewhere —— 慢一点，也能抵达。</footer>
  </div>

  <div v-else class="auth-shell">
    <RouterLink class="auth-brand" to="/discover">
      <BrandMark />
      <span>Somewhere</span>
    </RouterLink>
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
  border-radius: 2px;
  background: var(--ink);
  color: var(--paper);
  transition: top 0.15s ease;
}

.skip-link:focus {
  top: 16px;
}

.app-shell {
  display: flex;
  min-height: 100vh;
  flex-direction: column;
}

[data-theme='vintage'] {
  --heading-font: var(--post-serif);
  --ochre: var(--post-gold);
  --ink: var(--post-navy);
  --indigo: var(--post-navy);
  --indigo-deep: var(--post-violet);
  --surface: var(--post-cream);
  --line: #cabcaa;
  --line-strong: #8e795f;
  --main-left: var(--gutter);
  --post-grain: url('./assets/post-office/paper-grain.png');
  background: var(--post-grain) var(--post-paper);
}

.app-main {
  flex: 1;
  padding: 30px var(--gutter) 40px var(--main-left);
}

[data-theme='vintage'] .app-main,
[data-theme='vintage'] .app-footer {
  width: 100%;
  max-width: calc(1280px + 2 * var(--gutter));
  margin-inline: auto;
}

.app-main:focus {
  outline: none;
}

.app-footer {
  padding: 0 var(--gutter) 26px var(--main-left);
  color: var(--muted);
  font-family: var(--font-kai);
  font-size: 12.5px;
  letter-spacing: 0.04em;
}

/* ---------- 整页错误 ---------- */
.fatal-shell {
  display: grid;
  min-height: 100vh;
  padding: 90px var(--gutter);
  place-items: start;
}

.fatal-main {
  width: min(100%, 460px);
  padding-top: 18px;
  border-top: 1px solid var(--line-strong);
}

.fatal-main:focus {
  outline: none;
}

.fatal-eyebrow {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

.fatal-main h1 {
  margin-top: 12px;
}

.fatal-hint {
  margin-top: 12px;
  max-width: 46ch;
  color: var(--muted);
  font-size: 13.5px;
  line-height: 1.9;
}

.fatal-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 24px;
}

/* ---------- 认证页：与内页同一条左锚线 ---------- */
.auth-shell {
  min-height: 100vh;
  padding: 84px var(--gutter) 64px;
}

.auth-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-left: calc(var(--main-left) - var(--gutter));
  color: var(--ink);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

.auth-main {
  width: min(100%, 460px);
  margin: 26px 0 0 calc(var(--main-left) - var(--gutter));
}

.auth-main:focus {
  outline: none;
}

@media (max-width: 900px) {
  .app-main {
    padding: 20px var(--gutter) 32px;
  }

  .app-footer {
    padding: 0 var(--gutter) 24px;
  }

  .auth-shell {
    padding: 40px var(--gutter) 48px;
  }

  .auth-brand,
  .auth-main {
    margin-left: 0;
  }

  .auth-brand {
    font-size: 10px;
  }
}
</style>
