<script setup lang="ts">
withDefaults(
  defineProps<{
    eyebrow?: string;
    title: string;
    description: string;
    /** 左页边注：日期、距离、来源这类手写体小注 */
    meta?: string[];
    /** 工作台页头：标题收小，动作与标题同排 */
    compact?: boolean;
  }>(),
  { eyebrow: undefined, meta: undefined, compact: false },
);
</script>

<template>
  <header class="page-header" :class="{ 'is-compact': compact }">
    <ul v-if="meta && meta.length" class="page-meta" aria-hidden="true">
      <li v-for="line in meta" :key="line" class="page-meta-line">{{ line }}</li>
    </ul>

    <p v-if="eyebrow" class="page-eyebrow">
      <span class="eyebrow-rule" aria-hidden="true"></span>
      {{ eyebrow }}
    </p>

    <h1>{{ title }}</h1>
    <p class="page-description">{{ description }}</p>

    <div v-if="$slots.actions" class="page-actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.page-header {
  position: relative;
  margin-bottom: 30px;
}

.page-meta {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 26px;
  color: var(--muted);
  font-family: var(--font-kai);
  font-size: 13.5px;
  line-height: 1.5;
}

.page-meta-line {
  transform: rotate(-1deg);
  transform-origin: left center;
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

.page-header h1 {
  margin: 16px 0 0 -1.5px;
  max-width: 24ch;
  text-wrap: balance;
}

/* 标题下的一小截赭色手画线：全站固定记号 */
.page-header h1::after {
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

.is-compact h1 {
  font-size: 24px;
}

.is-compact h1::after {
  width: 64px;
  margin-top: 8px;
}

.is-compact .page-description {
  margin-top: 8px;
  font-size: 12.5px;
}

/* 宽屏时页边注移到标题左侧的空白里 */
@media (min-width: 1100px) {
  .page-meta {
    position: absolute;
    left: -236px;
    top: -2px;
    width: 180px;
    margin-bottom: 0;
    text-align: right;
    align-items: flex-end;
  }

  .page-meta-line {
    transform-origin: right center;
  }
}
</style>
