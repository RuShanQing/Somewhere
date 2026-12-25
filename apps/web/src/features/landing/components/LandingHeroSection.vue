<script setup lang="ts">
import m1Hero from '../../../assets/landing/m1-hero.webp';
import type { CitySummary } from '../../../shared/api/client';
import { Button } from '../../../shared/ui/button';
import LandingBotanicalAccent from './LandingBotanicalAccent.vue';
import LandingDeliveryPreview from './LandingDeliveryPreview.vue';

defineProps<{
  cities: CitySummary[];
  citiesLoading: boolean;
  citiesError: boolean;
  isAuthenticated: boolean;
}>();

const emit = defineEmits<{ (e: 'retry-cities'): void }>();
</script>

<template>
  <section class="hero-band" aria-labelledby="landing-hero-title">
    <img
      class="hero-plate"
      :src="m1Hero"
      alt=""
      aria-hidden="true"
      fetchpriority="high"
      decoding="async"
    />
    <div class="hero-frame" aria-hidden="true"></div>

    <div class="hero-inner">
      <div class="hero-copy">
        <p class="hero-eyebrow">
          <span class="eyebrow-rule" aria-hidden="true"></span>
          Slow Post · 慢递邮局
        </p>

        <h1 id="landing-hero-title">有些话，<br />值得穿过距离<br />慢慢抵达</h1>
        <p class="hero-en" lang="en">Slow enough to reach you with care.</p>
        <p class="hero-lead">
          在 Somewhere，一封明信片的投递时长只由两座城市之间的距离决定。
          没有即时已读、在线状态与热度催促，只有按期抵达的信笺、公开的城市故事与两人自愿合写的纪念册。
        </p>

        <div class="hero-cta">
          <Button as-child>
            <RouterLink :to="isAuthenticated ? '/post-office' : '/auth/register'">
              {{ isAuthenticated ? '进入我的邮局 ↗' : '开始写信 ↗' }}
            </RouterLink>
          </Button>
          <Button as-child variant="quiet">
            <RouterLink to="/discover">先逛城市故事</RouterLink>
          </Button>
        </div>

        <p class="hero-note">
          <span class="wax-dot" aria-hidden="true"></span>
          <span>投递时间由服务端按城市质心计算 · 私人手帐与隐藏附页始终不进公开源</span>
        </p>
      </div>

      <!-- 端正 UI 卡片固定在右上方干净留白区，下方完整露出水彩石拱桥、紫罗兰与火漆信封 -->
      <div class="hero-widget-slot">
        <div class="hero-widget-card">
          <LandingDeliveryPreview
            :cities="cities"
            :cities-loading="citiesLoading"
            :cities-error="citiesError"
            @retry-cities="emit('retry-cities')"
          />
          <LandingBotanicalAccent variant="hero" />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero-band {
  position: relative;
  min-height: clamp(680px, 86vh, 880px);
  overflow: hidden;
  background: var(--landing-parchment);
  color: var(--post-navy);
}

.hero-plate {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center bottom;
  pointer-events: none;
  z-index: 0;
}

.hero-frame {
  position: absolute;
  inset: clamp(8px, 1vw, 14px);
  border: 1px solid rgba(185, 154, 97, 0.48);
  pointer-events: none;
  z-index: 1;
}

.hero-inner {
  position: relative;
  z-index: 2;
  max-width: 1360px;
  margin-inline: auto;
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(0, 0.96fr);
  align-items: start;
  gap: clamp(28px, 4vw, 56px);
  padding: clamp(54px, 7vw, 96px) clamp(24px, 5vw, 72px) clamp(210px, 24vh, 260px);
}

.hero-copy {
  max-width: 580px;
}

.hero-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  color: var(--landing-gold-ink);
  font-family: var(--post-serif);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.eyebrow-rule {
  width: 30px;
  height: 1px;
  background: var(--post-gold);
}

h1 {
  margin-top: 22px;
  font-family: var(--post-serif);
  font-size: clamp(38px, 4.6vw, 62px);
  font-weight: 600;
  line-height: 1.18;
  letter-spacing: 0.01em;
  color: var(--post-navy);
}

.hero-en {
  margin-top: 12px;
  font-family: var(--post-serif);
  font-style: italic;
  font-size: clamp(17px, 1.6vw, 20px);
  letter-spacing: 0.03em;
  color: var(--post-violet);
}

.hero-lead {
  margin-top: 22px;
  max-width: 46ch;
  color: var(--ink-soft);
  font-size: 15px;
  line-height: 1.9;
}

.hero-cta {
  margin-top: 30px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.hero-note {
  margin-top: 30px;
  padding-top: 14px;
  border-top: 1px solid rgba(25, 42, 57, 0.14);
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}

.wax-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--landing-wax);
  flex: 0 0 auto;
}

.hero-widget-slot {
  align-self: start;
  justify-self: end;
  width: min(100%, 520px);
}

.hero-widget-card {
  position: relative;
  padding: 20px 22px 22px;
  background: rgba(252, 248, 239, 0.96);
  border: 1px solid rgba(185, 154, 97, 0.62);
  border-radius: 3px;
  box-shadow: 0 18px 38px -24px rgba(25, 42, 57, 0.25);
}

@media (max-width: 960px) {
  .hero-inner {
    grid-template-columns: 1fr;
    padding-bottom: clamp(180px, 28vw, 240px);
  }

  .hero-widget-slot {
    justify-self: stretch;
    width: 100%;
  }
}

@media (max-width: 700px) {
  .hero-band {
    min-height: 0;
  }

  .hero-plate {
    object-position: 82% bottom;
  }

  .hero-inner {
    padding: 36px 18px 204px;
  }

  .hero-widget-card {
    padding: 16px;
  }
}
</style>
