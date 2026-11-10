<script setup lang="ts">
withDefaults(
  defineProps<{
    fromName: string;
    fromCity: string;
    toName: string;
    toPlace: string;
    /** transit：未盖邮戳；arrived：邮戳落下；restricted：安全拦截 */
    state?: 'transit' | 'arrived' | 'restricted';
    sentLabel?: string;
    deliveredLabel?: string;
    /** 可替换的画面与邮票；不传时用内置线稿与 50 分邮票 */
    art?: string;
    stampArt?: string;
    caption?: string;
  }>(),
  {
    state: 'arrived',
    sentLabel: '',
    deliveredLabel: '',
    art: undefined,
    stampArt: undefined,
    caption: '',
  },
);
</script>

<template>
  <figure class="postcard">
    <div class="sheet" :data-state="state">
      <!-- 画面：换图时传 art -->
      <div class="art" :style="art ? { backgroundImage: `url('${art}')` } : undefined" :data-has-art="art ? 'true' : 'false'">
        <svg viewBox="0 0 300 347" preserveAspectRatio="none" aria-hidden="true">
          <rect width="300" height="347" fill="#3b4a68" />
          <path d="M0 268 C 46 250, 86 262, 128 258 C 176 253, 218 266, 300 254 V347 H0Z" fill="#33415c" />
          <path d="M0 296 C 54 282, 96 294, 146 290 C 196 286, 246 296, 300 288 V347 H0Z" fill="#2d3a52" />
          <g stroke="#f2ead9" fill="none" stroke-linecap="round">
            <rect x="86" y="84" width="128" height="136" stroke-width="1.8" opacity=".88" />
            <path d="M150 84V220M86 152H214" stroke-width="1.2" opacity=".5" />
            <g stroke-width="1" opacity=".34">
              <path d="M46 54l-10 24" /><path d="M66 138l-10 24" /><path d="M236 102l-10 24" />
              <path d="M40 184l-10 24" /><path d="M252 176l-10 24" /><path d="M54 246l-10 24" />
              <path d="M248 252l-10 24" /><path d="M32 300l-10 24" /><path d="M224 314l-10 24" />
              <path d="M112 288l-10 24" /><path d="M194 300l-10 24" />
            </g>
            <circle cx="242" cy="56" r="16" stroke-width="1.1" opacity=".55" />
          </g>
          <text
            x="22" y="330" font-family="SF Mono, Menlo" font-size="7" letter-spacing="2.4"
            fill="#f2ead9" opacity=".5"
          >RAIN · ALL NIGHT</text>
        </svg>
      </div>

      <div class="side">
        <!-- 邮票 -->
        <div class="stamp" :style="stampArt ? { backgroundImage: `url('${stampArt}')` } : undefined">
          <svg v-if="!stampArt" viewBox="0 0 64 76" aria-hidden="true">
            <defs>
              <pattern id="pc-perf" width="8" height="8" patternUnits="userSpaceOnUse">
                <circle cx="4" cy="4" r="3.35" fill="#000" />
              </pattern>
              <mask id="pc-holes">
                <rect width="64" height="76" fill="#fff" />
                <rect x="0" y="0" width="64" height="6" fill="url(#pc-perf)" />
                <rect x="0" y="70" width="64" height="6" fill="url(#pc-perf)" />
                <rect x="0" y="0" width="6" height="76" fill="url(#pc-perf)" />
                <rect x="58" y="0" width="6" height="76" fill="url(#pc-perf)" />
              </mask>
              <filter id="pc-soft"><feGaussianBlur stdDeviation=".9" /></filter>
            </defs>
            <g mask="url(#pc-holes)" filter="url(#pc-soft)" transform="translate(0,1.3)" opacity=".22">
              <rect width="64" height="76" fill="#1e1d19" />
            </g>
            <g mask="url(#pc-holes)">
              <rect width="64" height="76" fill="#ffffff" />
              <rect x="9" y="9" width="46" height="58" fill="none" stroke="#3b4a68" stroke-width=".9" />
              <circle cx="45" cy="21" r="3.6" fill="#b8823c" opacity=".85" />
              <path d="M13 52c7-8 12-2 18-9s8-3 14-8" stroke="#3b4a68" stroke-width=".9" fill="none" opacity=".38" />
              <text
                x="32" y="40" text-anchor="middle" font-family="PingFang SC" font-size="16"
                font-weight="600" fill="#b8823c"
              >50</text>
              <text
                x="32" y="50" text-anchor="middle" font-family="Kaiti SC" font-size="8"
                fill="#b8823c"
              >分</text>
              <text
                x="32" y="63" text-anchor="middle" font-family="SF Mono, Menlo" font-size="3.4"
                letter-spacing=".4" fill="#3b4a68" opacity=".6"
              >SOMEWHERE POST</text>
            </g>
          </svg>
        </div>

        <div class="rules" aria-hidden="true"><i></i><i></i></div>
        <p class="addr"><b>{{ toName }}</b> 收<br>{{ toPlace }}</p>
        <p class="sender"><em>SENDER</em>{{ fromName }} 寄 · {{ fromCity }}</p>

        <!-- 邮戳：只表示「已经抵达」 -->
        <div v-if="state === 'arrived'" class="postmark" aria-hidden="true">
          <svg viewBox="0 0 124 124">
            <g fill="none" stroke="#b2503a" opacity=".86">
              <circle cx="62" cy="62" r="48" stroke-width="2" />
              <circle cx="62" cy="62" r="38" stroke-width=".9" />
              <text
                x="62" y="48" text-anchor="middle" font-family="PingFang SC" font-size="9.5"
                letter-spacing="3" fill="#b2503a" stroke="none"
              >{{ fromCity }}</text>
              <text
                x="62" y="70" text-anchor="middle" font-family="SF Mono, Menlo" font-size="12.5"
                letter-spacing="1.2" fill="#b2503a" stroke="none"
              >{{ deliveredLabel }}</text>
              <path d="M24 62H10M100 62h14" stroke-width="1.1" />
            </g>
          </svg>
        </div>

        <!-- 受限：不出现邮戳，只盖拦截章 -->
        <div v-if="state === 'restricted'" class="hold" aria-hidden="true">暂停投递</div>

        <p class="trip mono">{{ sentLabel }}</p>
      </div>
    </div>
    <figcaption v-if="caption" class="caption">{{ caption }}</figcaption>
  </figure>
</template>

<style scoped>
/* 卡片按容器宽度等比缩放：所有尺寸都是 cqw */
.postcard {
  margin: 0;
  container-type: inline-size;
  width: 100%;
  max-width: 520px;
}

.sheet {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 3 / 2;
  background: var(--surface);
  border: 1px solid rgba(30, 29, 25, 0.2);
  border-radius: 1.5px;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 1px 2px rgba(30, 29, 25, 0.06),
    0 14px 24px -20px rgba(30, 29, 25, 0.5);
  overflow: hidden;
}

.sheet::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.05;
  mix-blend-mode: multiply;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='0.6'/%3E%3C/svg%3E");
  background-size: 140px 140px;
}

.art {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 57.7%;
  border-right: 1px solid rgba(30, 29, 25, 0.14);
  overflow: hidden;
  background-color: var(--indigo);
  background-position: center;
  background-size: cover;
}

.art svg {
  display: block;
  width: 100%;
  height: 100%;
}

.art[data-has-art='true'] svg {
  display: none;
}

.side {
  position: absolute;
  left: 57.7%;
  right: 0;
  top: 0;
  bottom: 0;
}

.stamp {
  position: absolute;
  right: 3.85cqw;
  top: 3.1cqw;
  width: 12.3cqw;
  height: 14.6cqw;
  background-position: center;
  background-size: cover;
}

.stamp svg {
  display: block;
  width: 100%;
  height: 100%;
}

.rules {
  position: absolute;
  left: 3.85cqw;
  right: 3.85cqw;
  top: 43.8cqw;
}

.rules i {
  display: block;
  height: 1px;
  background: rgba(30, 29, 25, 0.15);
  margin-bottom: 4.8cqw;
}

.addr {
  position: absolute;
  left: 4.2cqw;
  top: 38.5cqw;
  max-width: 31.5cqw;
  font-family: var(--font-kai);
  font-size: 2.88cqw;
  line-height: 5cqw;
  color: #2a2924;
  transform: rotate(-0.5deg);
  transform-origin: left center;
}

.addr b {
  font-weight: 600;
}

.sender {
  position: absolute;
  left: 4.2cqw;
  bottom: 6.5cqw;
  font-family: var(--font-kai);
  font-size: 2.5cqw;
  color: var(--muted);
}

.sender em {
  margin-right: 1.2cqw;
  font-family: var(--font-mono);
  font-size: 1.63cqw;
  font-style: normal;
  letter-spacing: 0.16em;
  color: #716b5f;
}

.postmark {
  position: absolute;
  right: 3.85cqw;
  top: 17.7cqw;
  width: 23.8cqw;
  height: 23.8cqw;
  transform: rotate(-8deg);
  mix-blend-mode: multiply;
}

.postmark svg {
  display: block;
  width: 100%;
  height: 100%;
}

.hold {
  position: absolute;
  left: -8.8cqw;
  top: 26.5cqw;
  width: 33.8cqw;
  padding: 2.3cqw 1.5cqw;
  border: 2px solid var(--ink);
  color: var(--ink);
  text-align: center;
  font-size: 2.7cqw;
  letter-spacing: 0.26em;
  transform: rotate(-7deg);
  mix-blend-mode: multiply;
}

.trip {
  position: absolute;
  left: 4.2cqw;
  bottom: 2.7cqw;
  font-size: 1.73cqw;
  letter-spacing: 0.13em;
  color: rgba(30, 29, 25, 0.64);
}

.caption {
  margin-top: 12px;
  font-family: var(--font-kai);
  font-size: 13px;
  color: var(--muted);
}

/* 受限：画面褪色，不盖邮戳 */
.sheet[data-state='restricted'] .art svg {
  filter: grayscale(0.3) brightness(0.88) opacity(0.85);
}
</style>
