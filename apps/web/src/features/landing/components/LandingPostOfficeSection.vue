<script setup lang="ts">
import { ref } from 'vue';
import m2PostOffice from '../../../assets/landing/m2-post-office.webp';
import DeliveryRoute from '../../../shared/ui/DeliveryRoute.vue';
import PostageStamp from '../../../shared/ui/PostageStamp.vue';
import { useRevealOnScroll } from '../composables/useLandingMotion';

const sectionRef = ref<HTMLElement | null>(null);
const revealed = useRevealOnScroll(sectionRef);
</script>

<template>
  <section
    ref="sectionRef"
    class="landing-band post-band"
    :class="{ 'is-revealed': revealed }"
    aria-labelledby="landing-post-title"
  >
    <img
      class="band-plate"
      :src="m2PostOffice"
      alt=""
      aria-hidden="true"
      decoding="async"
    />
    <div class="band-fade" aria-hidden="true"></div>

    <div class="band-inner">
      <header class="band-head">
        <h2 id="landing-post-title">寄出之后，信件按距离在路上走</h2>
        <p class="band-lead">
          只有起点与终点，没有中转追踪、已读回执与催促回复。送达之前，正文始终封缄。
        </p>
      </header>

      <!-- 卡片稳居底部书桌火漆信封插画上方留白区 -->
      <div class="specimen-card">
        <div class="specimen-left">
          <PostageStamp variant="standard" denomination="50" unit="分" :decorative="true" />
          <div class="specimen-meta">
            <h3>封缄状态 · 抵达前不可拆</h3>
            <p>抵达邮戳仅在服务端真实完成投递后盖下；在途与受限信件不会提前展示正文。</p>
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
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.band-inner { padding: clamp(72px, 8vw, 108px) clamp(20px, 4vw, 48px) clamp(220px, 26vw, 310px); }
.band-head { max-width: 640px; }
.specimen-card { position: relative; margin-top: 34px; display: grid; grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr); gap: 24px 36px; align-items: center; padding: 26px 28px; background: rgba(252, 248, 239, 0.96); border: 1px solid rgba(185, 154, 97, 0.56); border-radius: 3px; box-shadow: 0 16px 36px -24px rgba(25, 42, 57, 0.22); }
.specimen-left { display: flex; align-items: flex-start; gap: 18px; padding-right: 20px; border-right: 1px solid rgba(25, 42, 57, 0.12); }
.specimen-left :deep(.postage-stamp) { width: 74px; flex: none; }
.specimen-meta h3 { font-family: var(--post-serif); font-size: 19px; font-weight: 600; color: var(--post-navy); }
.specimen-meta p { margin-top: 8px; color: var(--muted); font-size: 13px; line-height: 1.75; }
@media (max-width: 820px) {
  .specimen-card { grid-template-columns: 1fr; padding: 20px; }
  .specimen-left { padding-right: 0; padding-bottom: 18px; border-right: 0; border-bottom: 1px solid rgba(25, 42, 57, 0.12); }
}
@media (max-width: 560px) {
  .specimen-left { flex-direction: row; align-items: flex-start; gap: 14px; }
  .specimen-left :deep(.postage-stamp) { width: 60px; }
}
@media (max-width: 700px) {
  .band-inner { padding: 56px 18px 206px; }
}
</style>
