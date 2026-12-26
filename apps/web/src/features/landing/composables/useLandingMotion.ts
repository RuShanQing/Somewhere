import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * 官网单次滚动入场（零外部依赖）：
 * prefers-reduced-motion 或无 IntersectionObserver 时直接保持可见，不做延迟隐藏。
 */
export function useRevealOnScroll(target: Ref<HTMLElement | null>): Ref<boolean> {
  const revealed = ref(true);
  let observer: IntersectionObserver | null = null;

  onMounted(() => {
    const el = target.value;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      revealed.value = true;
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      revealed.value = true;
      return;
    }
    revealed.value = false;
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          revealed.value = true;
          observer?.disconnect();
          observer = null;
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );
    observer.observe(el);
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
  });

  return revealed;
}

/**
 * 像素对齐分层滚动进度（-1..1）：
 * 仅用于 M1 / M4 轻景深偏移，建筑与主平面锚定不飘移；
 * prefers-reduced-motion 下恒为 0，静态叠合还原原图。
 */
export function useLayerScrollProgress(target: Ref<HTMLElement | null>): Ref<number> {
  const progress = ref(0);
  let rafId = 0;

  function update(): void {
    rafId = 0;
    const el = target.value;
    if (!el || prefersReducedMotion()) {
      progress.value = 0;
      return;
    }
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 900;
    const centerOffset = (rect.top + rect.height * 0.5 - vh * 0.5) / vh;
    const clamped = Math.max(-1, Math.min(1, centerOffset));
    progress.value = Math.round(clamped * 1000) / 1000;
  }

  function schedule(): void {
    if (!rafId) {
      rafId = window.requestAnimationFrame(update);
    }
  }

  onMounted(() => {
    if (prefersReducedMotion()) {
      progress.value = 0;
      return;
    }
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
  });

  onBeforeUnmount(() => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    }
  });

  return progress;
}
