<script setup lang="ts">
import { useUserAuthStore } from '../../../shared/stores/user-auth';
import { Button } from '../../../shared/ui/button';

const auth = useUserAuthStore();
</script>

<template>
  <header class="landing-header">
    <RouterLink class="landing-brand" to="/" aria-label="Somewhere 首页">
      <svg class="brand-seal" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <circle cx="14" cy="14" r="11.5" stroke="currentColor" stroke-width="1.1" />
        <circle cx="14" cy="14" r="8.5" stroke="var(--post-gold)" stroke-width="0.85" />
        <path
          d="M8.5 14.5C11.5 12 16.5 12 19.5 14.5"
          stroke="currentColor"
          stroke-width="1"
          stroke-dasharray="1.6 2"
        />
        <circle cx="8.5" cy="14.5" r="1.4" fill="var(--landing-wax)" />
        <circle cx="19.5" cy="14.5" r="1.4" fill="currentColor" />
      </svg>
      <span class="brand-word">Somewhere</span>
    </RouterLink>

    <nav class="landing-nav" aria-label="官网导航">
      <RouterLink class="nav-item" to="/discover">发现</RouterLink>
      <RouterLink class="nav-item" to="/discover/literature">世界来信</RouterLink>
    </nav>

    <div class="landing-actions">
      <template v-if="auth.isAuthenticated">
        <Button as-child>
          <RouterLink to="/post-office">进入我的邮局</RouterLink>
        </Button>
      </template>
      <template v-else>
        <RouterLink class="login-link" to="/auth/login">登录</RouterLink>
        <Button as-child>
          <RouterLink to="/auth/register">开始写信</RouterLink>
        </Button>
      </template>
    </div>
  </header>
</template>

<style scoped>
.landing-header {
  position: relative;
  z-index: 10;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 16px;
  min-height: 74px;
  padding: 12px clamp(20px, 4vw, 56px);
  background: rgba(247, 241, 227, 0.9);
  border-bottom: 1px solid rgba(185, 154, 97, 0.48);
  color: var(--post-navy);
}

.landing-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  justify-self: start;
  color: var(--post-navy);
}

.brand-seal {
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
}

.brand-word {
  font-family: var(--post-serif);
  font-size: 21px;
  font-weight: 600;
  letter-spacing: 0.16em;
  line-height: 1;
}

.landing-nav {
  display: flex;
  align-items: center;
  gap: clamp(18px, 3vw, 34px);
}

.nav-item {
  color: var(--ink-soft);
  font-size: 13px;
  letter-spacing: 0.12em;
  transition: color var(--dur-1) var(--ease-out);
}

.nav-item:hover {
  color: var(--post-navy);
}

.landing-actions {
  justify-self: end;
  display: flex;
  align-items: center;
  gap: 18px;
}

.login-link {
  color: var(--ink-soft);
  font-size: 13px;
  letter-spacing: 0.08em;
}

.login-link:hover {
  color: var(--post-navy);
}

@media (max-width: 700px) {
  .landing-header {
    grid-template-columns: auto 1fr;
    gap: 10px 14px;
    padding: 12px 18px;
  }

  .landing-nav {
    grid-column: 1 / -1;
    order: 3;
    justify-content: flex-start;
    gap: 20px;
    padding-top: 6px;
    border-top: 1px solid rgba(185, 154, 97, 0.25);
  }

  .brand-word {
    font-size: 18px;
  }

  .landing-actions {
    gap: 12px;
  }
}
</style>
