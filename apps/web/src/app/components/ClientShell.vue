<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import m2PostOffice from '../../assets/landing/m2-post-office.webp';
import AppHeader from './AppHeader.vue';
import BrandMark from './BrandMark.vue';
import { hasFatalError, resetFatalError } from '../../shared/state/app-health';

const route = useRoute();
const vintage = computed(() => route.name !== 'forbidden');
const showShell = computed(() => route.meta.mainNav === true || route.meta.shell === true);
const isLanding = computed(() => route.meta.landingShell === true);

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

  <div v-else-if="isLanding" class="landing-shell">
    <main id="main-content" class="landing-main" tabindex="-1">
      <RouterView />
    </main>
  </div>

  <div v-else class="auth-shell">
    <img class="auth-plate" :src="m2PostOffice" alt="" aria-hidden="true" decoding="async" />
    <div class="auth-grid">
      <aside class="auth-editorial">
        <RouterLink class="auth-brand" to="/">
          <BrandMark />
          <span>Somewhere</span>
        </RouterLink>
        <p class="auth-tagline">慢一点，也能抵达</p>
        <p class="auth-intro">
          按城市级距离延迟送达的明信片空间。不设在线状态、已读回执与热度催促，把时间留给值得认真写下的话。
        </p>
        <ul class="auth-index">
          <li><span>01</span>邮局 · 城市距离决定送达时长</li>
          <li><span>02</span>发现 · 已审核故事与世界来信</li>
          <li><span>03</span>纪念册 · 私人手记与双人书房</li>
        </ul>
        <div class="auth-nav-links">
          <RouterLink to="/">返回官网</RouterLink>
          <span aria-hidden="true">·</span>
          <RouterLink to="/discover">先逛发现页</RouterLink>
        </div>
      </aside>
      <main id="main-content" class="auth-main" tabindex="-1">
        <RouterView />
      </main>
    </div>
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
  --surface: #fcf8ef;
  --line: rgba(25, 42, 57, 0.14);
  --line-strong: #8e795f;
  --main-left: var(--gutter);
  --post-grain: url('../../assets/post-office/paper-grain.png');
  background: var(--post-grain) var(--landing-parchment);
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

/* ---------- 全幅官网外壳 ---------- */
.landing-shell {
  min-height: 100vh;
  background: var(--landing-parchment);
  color: var(--post-navy);
}

.landing-main:focus {
  outline: none;
}

/* ---------- 认证页：双栏画册均衡布局，底部露出书桌火漆信封插画 ---------- */
.auth-shell {
  position: relative;
  min-height: 100vh;
  overflow: hidden;
  padding: clamp(56px, 8vh, 88px) var(--gutter) clamp(220px, 24vh, 280px);
  background: var(--landing-parchment);
  color: var(--post-navy);
}

.auth-plate {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center bottom;
  pointer-events: none;
  z-index: 0;
}

.auth-shell::before {
  content: '';
  position: fixed;
  inset: 12px;
  border: 1px solid rgba(185, 154, 97, 0.34);
  pointer-events: none;
  z-index: 1;
}

.auth-grid {
  position: relative;
  z-index: 2;
  max-width: 1040px;
  margin-inline: auto;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 440px);
  gap: clamp(32px, 5vw, 72px);
  align-items: start;
}

.auth-editorial {
  padding-top: 20px;
}

.auth-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--post-navy);
  font-family: var(--post-serif);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
}

.auth-tagline {
  margin-top: 28px;
  font-family: var(--post-serif);
  font-size: clamp(30px, 3.6vw, 44px);
  font-weight: 600;
  line-height: 1.24;
  color: var(--post-navy);
}

.auth-intro {
  margin-top: 18px;
  max-width: 38ch;
  color: var(--ink-soft);
  font-size: 14.5px;
  line-height: 1.9;
}

.auth-index {
  margin-top: 32px;
  padding-top: 18px;
  border-top: 1px solid rgba(185, 154, 97, 0.42);
  display: grid;
  gap: 12px;
  color: var(--ink-soft);
  font-size: 13px;
}

.auth-index li {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.auth-index span {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--landing-gold-ink);
  letter-spacing: 0.1em;
}

.auth-nav-links {
  margin-top: 28px;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-size: 13px;
}

.auth-nav-links a {
  border-bottom: 1px solid rgba(25, 42, 57, 0.28);
}

.auth-nav-links a:hover {
  color: var(--post-navy);
  border-bottom-color: var(--post-navy);
}

.auth-main {
  width: 100%;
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
    padding: 36px var(--gutter) 180px;
  }

  .auth-grid {
    grid-template-columns: 1fr;
    gap: 20px;
  }

  .auth-editorial {
    display: none;
  }
}
</style>