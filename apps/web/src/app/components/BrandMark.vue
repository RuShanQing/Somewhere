<template>
  <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
</template>

<style scoped>
/* 四根高低不同的刻度：全站唯一的图形记号 */
.brand-mark {
  display: inline-flex;
  height: 14px;
  flex: none;
  align-items: flex-end;
  gap: 3px;
}

.brand-mark i {
  display: block;
  width: 1px;
  background: currentColor;
}

.brand-mark i:nth-child(1) {
  height: 5px;
}

.brand-mark i:nth-child(2) {
  height: 10px;
}

.brand-mark i:nth-child(3) {
  height: 14px;
}

.brand-mark i:nth-child(4) {
  height: 7px;
}
</style>
