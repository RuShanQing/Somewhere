<script setup lang="ts">
import { ref } from 'vue';
import m5Closing from '../../../assets/landing/m5-closing.webp';
import { Button } from '../../../shared/ui/button';
import { useRevealOnScroll } from '../composables/useLandingMotion';

defineProps<{
  isAuthenticated: boolean;
}>();

const sectionRef = ref<HTMLElement | null>(null);
const revealed = useRevealOnScroll(sectionRef);
</script>

<template>
  <section
    ref="sectionRef"
    class="landing-band closing-band"
    :class="{ 'is-revealed': revealed }"
    aria-labelledby="landing-closing-title"
  >
    <img
      class="band-plate"
      :src="m5Closing"
      alt=""
      aria-hidden="true"
      decoding="async"
    />
    <div class="band-fade" aria-hidden="true"></div>

    <div class="band-inner closing-inner">
      <h2 id="landing-closing-title">写一封不催促回复的信</h2>
      <p class="closing-lead">
        可先匿名阅读城市故事与世界来信，也可创建账号，把第一张明信片交给距离。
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
          <RouterLink to="/discover">先逛城市故事</RouterLink>
        </Button>
      </div>

      <footer class="closing-footer">Somewhere —— 慢一点，也能抵达。</footer>
    </div>
  </section>
</template>

<style scoped>
.closing-inner { max-width: 760px; text-align: center; padding: clamp(84px, 10vw, 132px) clamp(20px, 4vw, 48px) clamp(230px, 26vw, 330px); }
h2 { font-size: clamp(32px, 4vw, 48px); line-height: 1.2; }
.closing-lead { margin: 18px auto 0; max-width: 54ch; text-wrap: balance; color: var(--ink-soft); font-size: 15px; line-height: 1.9; }
.closing-actions { margin-top: 30px; display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
.closing-footer { margin-top: 28px; color: var(--muted); font-family: var(--font-kai); font-size: 13px; letter-spacing: 0.06em; }
@media (max-width: 700px) {
  .closing-inner { padding: 64px 18px 184px; }
}
</style>
