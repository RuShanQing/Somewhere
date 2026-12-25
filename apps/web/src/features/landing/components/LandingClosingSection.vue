<script setup lang="ts">
import m5Closing from '../../../assets/landing/m5-closing.webp';
import { Button } from '../../../shared/ui/button';

defineProps<{
  isAuthenticated: boolean;
}>();
</script>

<template>
  <section class="closing-band" aria-labelledby="landing-closing-title">
    <img
      class="band-plate"
      :src="m5Closing"
      alt=""
      aria-hidden="true"
      decoding="async"
    />

    <div class="closing-inner">
      <p class="closing-eyebrow">Somewhere</p>
      <h2 id="landing-closing-title">写一封不催促回复的信</h2>
      <p class="closing-lead">
        可以先匿名阅读已审核的城市故事与世界来信，也可以创建一个账号，把第一张明信片交给距离。
      </p>

      <div class="closing-actions">
        <Button as-child>
          <RouterLink :to="isAuthenticated ? '/post-office' : '/auth/register'">
            {{ isAuthenticated ? '进入我的邮局' : '创建账号' }}
          </RouterLink>
        </Button>
        <Button v-if="!isAuthenticated" as-child variant="quiet">
          <RouterLink to="/auth/login">登录</RouterLink>
        </Button>
        <Button as-child variant="quiet">
          <RouterLink to="/discover">先逛发现页</RouterLink>
        </Button>
      </div>

      <footer class="closing-footer">Somewhere —— 慢一点，也能抵达。</footer>
    </div>
  </section>
</template>

<style scoped>
.closing-band {
  position: relative;
  overflow: hidden;
  background: var(--landing-parchment);
  border-top: 1px solid rgba(185, 154, 97, 0.34);
  color: var(--post-navy);
}

.band-plate {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center bottom;
  pointer-events: none;
  z-index: 0;
}

.closing-inner {
  position: relative;
  z-index: 2;
  max-width: 760px;
  margin-inline: auto;
  text-align: center;
  padding: clamp(84px, 10vw, 132px) clamp(20px, 4vw, 48px) clamp(230px, 26vw, 330px);
}

.closing-eyebrow {
  color: var(--landing-gold-ink);
  font-family: var(--post-serif);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

h2 {
  margin-top: 18px;
  font-family: var(--post-serif);
  font-size: clamp(32px, 4vw, 48px);
  font-weight: 600;
  line-height: 1.2;
  color: var(--post-navy);
}

.closing-lead {
  margin: 18px auto 0;
  max-width: 48ch;
  color: var(--ink-soft);
  font-size: 15px;
  line-height: 1.9;
}

.closing-actions {
  margin-top: 30px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}

.closing-footer {
  margin-top: 42px;
  color: var(--muted);
  font-family: var(--font-kai);
  font-size: 13px;
  letter-spacing: 0.06em;
}

@media (max-width: 700px) {
  .closing-inner {
    padding: 64px 18px 168px;
  }
}
</style>
