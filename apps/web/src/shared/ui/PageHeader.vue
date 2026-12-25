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
  margin: 16px 0 0 -1.5px;
  max-width: 24ch;
  text-wrap: balance;
  font-family: var(--heading-font, var(--font-sans));
}

/* 标题下的一小截赭色手画线：全站固定记号 */
h1::after {
  content: '';
  display: block;
  width: 96px;
  height: 6px;
  margin-top: 10px;
  background:
    linear-gradient(
      170deg,
      transparent 44%,
      var(--ochre) 44%,
      var(--ochre) 62%,
      transparent 62%
    );
  opacity: 0.75;
}

.page-description {
  margin-top: 12px;
  max-width: 62ch;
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

[data-cover='post'] { --art: url('../../assets/post-office/venezia.webp'); }
[data-cover='discover'] { --art: url('../../assets/editorial/paris.webp'); }
[data-cover='passages'] { --art: url('../../assets/editorial/valley.webp'); }
[data-cover='memories'] { --art: url('../../assets/editorial/books.webp'); }
[data-cover='literature'] { --art: url('../../assets/editorial/literary-desk.webp'); }
[data-cover='map'] { --art: url('../../assets/editorial/rhine.webp'); }

[data-cover] {
  padding: clamp(32px, 4.5vw, 62px) clamp(23px, 6vw, 90px);
  --indigo: var(--post-navy);
  --heading-font: var(--post-serif);
  background: var(--landing-parchment) var(--art) var(--crop, right center / cover) no-repeat;
  color: var(--post-navy);
}
[data-cover]::after {
  position: absolute;
  inset: clamp(7px, 1vw, 11px);
  border: 1px solid rgba(185, 154, 97, 0.65);
  content: '';
  pointer-events: none;
}

[data-cover] h1 {
  margin: 8px 0 0;
  max-width: 12em;
  font-size: clamp(32px, 4.1vw, 60px);
}
[data-cover='post'] h1 { font-size: clamp(56px, 6.1vw, 92px); }
[data-cover] h1::after { display: none; }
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
    --crop: right bottom / 110% auto;
    padding: 30px 20px 186px;
  }

  [data-cover='discover'] {
    --crop: right bottom / 100% auto;
    padding-bottom: 214px;
  }
}
</style>
