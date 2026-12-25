<script setup lang="ts">
import m4Memories from '../../../assets/landing/m4-memories.webp';
import LandingBotanicalAccent from './LandingBotanicalAccent.vue';

const books = [
  {
    key: 'diary',
    label: 'VOL. I',
    title: '双城日记',
    tone: 'sage',
    summary: '双方真实交换且两封信都已抵达后自动形成，保留当时的城市与抵达时间。',
  },
  {
    key: 'notes',
    label: 'VOL. II',
    title: '私人手记',
    tone: 'parchment',
    summary: '只归你本人查阅的私密片段，可随时书写与录音，永不进入公开推荐。',
  },
  {
    key: 'shared',
    label: 'VOL. III',
    title: '共同手帐',
    tone: 'violet',
    summary: '需要双方独立自愿建立双人书房，不因完成共途或成为信友而自动创建。',
  },
] as const;
</script>

<template>
  <section class="memories-band" aria-labelledby="landing-memories-title">
    <img
      class="band-plate"
      :src="m4Memories"
      alt=""
      aria-hidden="true"
      decoding="async"
    />

    <div class="band-inner">
      <header class="band-head">
        <p class="band-eyebrow">04 · Passages &amp; Memories</p>
        <h2 id="landing-memories-title">共途与纪念册，每一段授权彼此独立</h2>
        <p class="band-lead">
          信友是双方同意的长期联系授权，共途是可以续程、停泊或归档的共同经历，书房是独立的共同创作空间。结束关系不会自动公开或擦除记忆。
        </p>
      </header>

      <!-- 三书封与共途规则条稳居底部精装书脊插画上方留白区 -->
      <div class="memories-deck">
        <div class="book-grid">
          <article
            v-for="book in books"
            :key="book.key"
            class="book-tile"
            :data-tone="book.tone"
          >
            <span class="book-vol">{{ book.label }}</span>
            <h3>{{ book.title }}</h3>
            <p>{{ book.summary }}</p>
          </article>
        </div>

        <div class="boundary-strip">
          <span class="boundary-item">双邮戳旅程 · 续程或停泊不删历史</span>
          <span class="boundary-sep" aria-hidden="true">·</span>
          <span class="boundary-item">私人手记、共同手帐与隐藏附页一律私人</span>
          <span class="boundary-sep" aria-hidden="true">·</span>
          <span class="boundary-item">合册不改变原有可见性</span>
        </div>

        <LandingBotanicalAccent variant="books" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.memories-band {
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
  padding: clamp(72px, 8vw, 108px) clamp(20px, 4vw, 48px) clamp(240px, 27vw, 340px);
}

.band-head {
  max-width: 680px;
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

.memories-deck {
  position: relative;
  margin-top: 34px;
  padding: 24px 26px 20px;
  background: rgba(252, 248, 239, 0.96);
  border: 1px solid rgba(185, 154, 97, 0.56);
  border-radius: 3px;
  box-shadow: 0 16px 34px -24px rgba(25, 42, 57, 0.22);
}

.book-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.book-tile {
  padding: 18px 20px;
  border-radius: 2px;
  border: 1px solid rgba(25, 42, 57, 0.14);
  background: #fffdf8;
}

.book-tile[data-tone='sage'] {
  border-top: 3px solid var(--sage);
}

.book-tile[data-tone='parchment'] {
  border-top: 3px solid var(--post-gold);
}

.book-tile[data-tone='violet'] {
  border-top: 3px solid var(--post-violet);
}

.book-vol {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--muted);
}

.book-tile h3 {
  margin-top: 8px;
  font-family: var(--post-serif);
  font-size: 20px;
  font-weight: 600;
  color: var(--post-navy);
}

.book-tile p {
  margin-top: 8px;
  color: var(--ink-soft);
  font-size: 13px;
  line-height: 1.75;
}

.boundary-strip {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px dashed rgba(142, 121, 95, 0.45);
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  color: var(--muted);
  font-size: 12px;
}

@media (max-width: 860px) {
  .book-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 700px) {
  .band-inner {
    padding: 56px 18px 182px;
  }

  .memories-deck {
    padding: 18px;
  }
}
</style>
