<script setup lang="ts">
withDefaults(
  defineProps<{
    eyebrow?: string;
    title: string;
    description: string;
    cover?: 'post' | 'discover' | 'passages' | 'memories' | 'literature' | 'map';
  }>(),
  { eyebrow: undefined, cover: undefined },
);
</script>

<template>
  <header class="page-header" :data-cover="cover">
    <p v-if="eyebrow" class="page-eyebrow">
      <span class="eyebrow-rule" aria-hidden="true"></span>
      {{ eyebrow }}
    </p>

    <h1>{{ title }}</h1>
    <p class="page-description">{{ description }}</p>

    <div v-if="$slots.actions" class="page-actions">
      <slot name="actions" />
    </div>
    <slot name="caption" />
  </header>
</template>

<style scoped>
.page-header {
  position: relative;
  margin-bottom: 30px;
}

.page-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 0.24em;
  line-height: 1;
}

.eyebrow-rule {
  width: 22px;
  height: 1px;
  background: var(--line-strong);
}

h1 {
  margin: 12px 0 0 -1.5px;
  max-width: 36ch;
  font-family: var(--heading-font, var(--font-sans));
}

.page-description {
  margin-top: 12px;
  max-width: 62ch;
  text-wrap: balance;
  color: var(--muted);
  font-size: 13.5px;
  line-height: 1.85;
}

.page-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}

[data-cover='post'] { --art: url('../../assets/post-office/venezia.webp'); --crop: right bottom / cover; }
[data-cover='discover'] { --art: url('../../assets/editorial/paris.webp'); }
[data-cover='passages'] { --art: url('../../assets/editorial/valley.webp'); }
[data-cover='memories'] { --art: url('../../assets/editorial/books.webp'); }
[data-cover='literature'] { --art: url('../../assets/editorial/literary-desk.webp'); }
[data-cover='map'] { --art: url('../../assets/editorial/rhine.webp'); }

[data-cover] {
  padding: clamp(32px, 4.5vw, 62px) clamp(23px, 6vw, 90px);
  --indigo: var(--post-navy);
  --heading-font: var(--post-serif);
  border: 1px solid rgba(185, 154, 97, 0.42);
  border-radius: 3px;
  background: var(--landing-parchment) var(--art) var(--crop, right center / cover) no-repeat;
  color: var(--post-navy);
  overflow: hidden;
}
[data-cover]::before {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    to bottom,
    var(--landing-parchment) 0%,
    rgba(247, 241, 227, 0.78) 14%,
    transparent 42%
  );
  content: '';
  pointer-events: none;
  z-index: 0;
}
[data-cover] > * {
  position: relative;
  z-index: 1;
}

[data-cover] h1 {
  margin: 6px 0 0;
  max-width: 12em;
  font-size: clamp(32px, 4.1vw, 60px);
}
[data-cover='post'] h1 { font-size: clamp(50px, 5.6vw, 84px); }
[data-cover] .page-eyebrow {
  color: var(--landing-gold-ink);
  font-family: var(--post-serif);
  font-weight: 600;
}
[data-cover] .eyebrow-rule { background: var(--post-gold); }
[data-cover] .page-description { max-width: 36em; color: var(--ink-soft); }
[data-cover] :slotted([data-slot='button']) {
  background: var(--post-navy);
  border-color: var(--post-navy);
  color: var(--post-cream);
}
[data-cover] :slotted([data-slot='button']):hover {
  background: var(--post-violet);
  border-color: var(--post-violet);
  color: var(--post-cream);
}

@media (max-width: 700px) {
  [data-cover] {
    --crop: right bottom / 104% auto;
    padding: 18px 18px 110px;
  }

  [data-cover]::before {
    background: linear-gradient(
      to bottom,
      var(--landing-parchment) 0%,
      var(--landing-parchment) 34%,
      rgba(247, 241, 227, 0.6) 52%,
      transparent 72%
    );
  }

  [data-cover='post'] h1 {
    font-size: clamp(36px, 9.6vw, 50px);
  }

  [data-cover='discover'] {
    --crop: right bottom / 98% auto;
    padding-bottom: 136px;
  }
}
</style>
