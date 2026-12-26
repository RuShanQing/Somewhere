<script setup lang="ts">
import { computed, ref } from 'vue';
import m4L1Bg from '../../../assets/landing/layers/m4-l1-bg.webp';
import m4L2Books from '../../../assets/landing/layers/m4-l2-books.webp';
import m4L3Petals from '../../../assets/landing/layers/m4-l3-petals.webp';
import { useLayerScrollProgress, useRevealOnScroll } from '../composables/useLandingMotion';

const books = [
  {
    key: 'diary',
    title: '双城日记',
    tone: 'sage',
    summary: '双方真实交换且两封信都已抵达后自动形成，保留当时的城市与抵达时间。',
  },
  {
    key: 'notes',
    title: '私人手记',
    tone: 'parchment',
    summary: '只归你本人查阅的私密片段，可随时书写与录音，不进公开推荐。',
  },
  {
    key: 'shared',
    title: '共同手帐',
    tone: 'violet',
    summary: '须双方自愿建立双人书房，不随完成共途或成为信友自动创建。',
  },
] as const;

const sectionRef = ref<HTMLElement | null>(null);
const revealed = useRevealOnScroll(sectionRef);
const scrollProgress = useLayerScrollProgress(sectionRef);
const booksLayerStyle = computed(() => ({
  transform: `translate3d(0, ${(scrollProgress.value * -9).toFixed(2)}px, 0)`,
}));
const petalsLayerStyle = computed(() => ({
  transform: `translate3d(0, ${(scrollProgress.value * -18).toFixed(2)}px, 0)`,
}));
</script>

<template>
  <section
    ref="sectionRef"
    class="landing-band memories-band"
    :class="{ 'is-revealed': revealed }"
    aria-labelledby="landing-memories-title"
  >
    <div class="memories-layers" aria-hidden="true">
      <img class="band-plate band-plate-bg" :src="m4L1Bg" alt="" decoding="async" />
      <img class="band-plate band-plate-layer" :src="m4L2Books" :style="booksLayerStyle" alt="" decoding="async" />
      <img class="band-plate band-plate-layer" :src="m4L3Petals" :style="petalsLayerStyle" alt="" decoding="async" />
    </div>
    <div class="band-fade" aria-hidden="true"></div>

    <div class="band-inner">
      <header class="band-head">
        <h2 id="landing-memories-title">共途与纪念册，<br class="mobile-break" />每一段授权彼此独立</h2>
        <p class="band-lead">
          信友、共途与书房彼此独立；结束关系不会公开或擦除既有记忆。
        </p>
      </header>

      <!-- 拆除外层套框：三书直接落在羊皮纸留白区上方 -->
      <div class="memories-deck">
        <div class="book-grid">
          <article
            v-for="book in books"
            :key="book.key"
            class="book-tile"
            :data-tone="book.tone"
          >
            <h3>{{ book.title }}</h3>
            <p>{{ book.summary }}</p>
          </article>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.memories-layers { position: absolute; inset: 0; pointer-events: none; z-index: 0; }
.band-plate-layer { will-change: transform; }
.band-inner { padding: clamp(72px, 8vw, 108px) clamp(20px, 4vw, 48px) clamp(240px, 27vw, 340px); }
.band-head { max-width: 680px; }
.mobile-break { display: none; }
.band-lead { text-wrap: balance; }
.memories-deck { position: relative; margin-top: 34px; }
.book-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.book-tile { padding: 20px 22px; border-radius: 3px; border: 1px solid rgba(185, 154, 97, 0.42); background: rgba(252, 248, 239, 0.94); transition: transform var(--dur-2) var(--ease-out), border-color var(--dur-2) var(--ease-out); }
.book-tile:hover { transform: translateY(-2px); border-color: var(--post-gold); }
.book-tile[data-tone='sage'] { border-top: 3px solid var(--sage); }
.book-tile[data-tone='parchment'] { border-top: 3px solid var(--post-gold); }
.book-tile[data-tone='violet'] { border-top: 3px solid var(--post-violet); }
.book-tile h3 { font-family: var(--post-serif); font-size: 20px; font-weight: 600; color: var(--post-navy); }
.book-tile p { margin-top: 8px; color: var(--ink-soft); font-size: 13px; line-height: 1.75; }
@media (max-width: 860px) { .book-grid { grid-template-columns: 1fr; } }
@media (max-width: 700px) {
  .mobile-break { display: inline; }
  .band-plate-bg { object-fit: cover; }
  .band-inner { padding: 56px 18px 224px; }
}
</style>
