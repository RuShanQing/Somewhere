<script setup lang="ts">
import m2PostOffice from '../../../assets/landing/m2-post-office.webp';
import DeliveryRoute from '../../../shared/ui/DeliveryRoute.vue';
import PostageStamp from '../../../shared/ui/PostageStamp.vue';
import LandingBotanicalAccent from './LandingBotanicalAccent.vue';
</script>

<template>
  <section class="post-band" aria-labelledby="landing-post-title">
    <img
      class="band-plate"
      :src="m2PostOffice"
      alt=""
      aria-hidden="true"
      decoding="async"
    />

    <div class="band-inner">
      <header class="band-head">
        <p class="band-eyebrow">02 · Slow Post Office</p>
        <h2 id="landing-post-title">寄出之后，信件按距离在路上走</h2>
        <p class="band-lead">
          只有起点与终点，没有中转站追踪、已读回执与催促回复。送达之前，任何读接口都不会向收件人泄露正文。
        </p>
      </header>

      <!-- 卡片稳居底部书桌火漆信封插画上方留白区 -->
      <div class="specimen-card">
        <div class="specimen-left">
          <PostageStamp variant="standard" denomination="50" unit="分" :decorative="true" />
          <div class="specimen-meta">
            <span class="sample-pill">静态规则样张</span>
            <h3>封缄状态 · 抵达前不可拆</h3>
            <p>抵达邮戳仅在服务端真实完成投递后盖下；在途与受限信件绝不提前展示正文。</p>
          </div>
        </div>

        <div class="specimen-right">
          <DeliveryRoute
            origin-city="威尼斯"
            destination-city="京都"
            sent-at="2026-12-20T08:00:00.000Z"
            deliver-at="2026-12-25T14:00:00.000Z"
            status="IN_TRANSIT"
            size="compact"
          />
          <p class="specimen-foot">象征性邮路预览 · 不关联任何真实账号或信件</p>
        </div>

        <LandingBotanicalAccent variant="desk" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.post-band {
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

.band-inner {
  position: relative;
  z-index: 2;
  max-width: 1200px;
  margin-inline: auto;
  padding: clamp(72px, 8vw, 108px) clamp(20px, 4vw, 48px) clamp(220px, 26vw, 310px);
}

.band-head {
  max-width: 640px;
}

.band-eyebrow {
  color: var(--landing-gold-ink);
  font-family: var(--post-serif);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
}

h2 {
  margin-top: 12px;
  font-family: var(--post-serif);
  font-size: clamp(28px, 3.2vw, 42px);
  font-weight: 600;
  line-height: 1.24;
  color: var(--post-navy);
}

.band-lead {
  margin-top: 14px;
  color: var(--ink-soft);
  font-size: 14.5px;
  line-height: 1.85;
}

.specimen-card {
  position: relative;
  margin-top: 34px;
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
  gap: 24px 36px;
  align-items: center;
  padding: 26px 28px;
  background: rgba(252, 248, 239, 0.96);
  border: 1px solid rgba(185, 154, 97, 0.56);
  border-radius: 3px;
  box-shadow: 0 16px 36px -24px rgba(25, 42, 57, 0.22);
}

.specimen-left {
  display: flex;
  align-items: flex-start;
  gap: 18px;
  padding-right: 20px;
  border-right: 1px solid rgba(25, 42, 57, 0.12);
}

.sample-pill {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 2px;
  background: var(--landing-violet-soft);
  color: var(--post-violet);
  font-size: 11px;
  letter-spacing: 0.06em;
}

.specimen-meta h3 {
  margin-top: 8px;
  font-family: var(--post-serif);
  font-size: 19px;
  font-weight: 600;
  color: var(--post-navy);
}

.specimen-meta p {
  margin-top: 6px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.75;
}

.specimen-foot {
  margin-top: 12px;
  color: var(--muted);
  font-size: 11.5px;
}

@media (max-width: 820px) {
  .specimen-card {
    grid-template-columns: 1fr;
    padding: 20px;
  }

  .specimen-left {
    padding-right: 0;
    padding-bottom: 18px;
    border-right: 0;
    border-bottom: 1px solid rgba(25, 42, 57, 0.12);
  }
}

@media (max-width: 700px) {
  .band-inner {
    padding: 56px 18px 188px;
  }
}
</style>
