<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  api,
  ApiError,
  type PostcardDetail,
  type PostOfficeSummary,
  type ReceptionMode,
} from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import { formatRouteTime } from '../../../shared/format/postcard';
import { receptionLabel } from '../../../shared/profile/reception';
import DeliveryRoute from '../../../shared/ui/DeliveryRoute.vue';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import EnvelopeCard from '../../../shared/ui/EnvelopeCard.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import { DEFAULT_WRITING_PROMPT } from '../writing-prompts';

const router = useRouter();
const summary = shallowRef<PostOfficeSummary | null>(null);
const mode = ref<ReceptionMode | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const selection = ref('');
const transit = computed(() => {
  const items = summary.value?.inTransit;
  return items?.find(({ id }) => id === selection.value) ?? items?.[0];
});
type RouteDetails = Pick<PostcardDetail,
  'originCity' | 'destinationCity' | 'sentAt' | 'deliverAt' | 'deliveredAt' | 'status'
>;

const journey = shallowRef<RouteDetails | null>(null);
const routeAttempt = ref(0);
const isLoadingRoute = ref(false);

async function loadSummary(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    summary.value = await api.postOfficeSummary();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await router.replace({ name: 'login', query: { redirect: '/post-office' } });
      return;
    }
    loadError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

watch([transit, routeAttempt], async ([item], _, onCleanup) => {
  journey.value = null;
  if (!item) return;

  let current = true;
  onCleanup(() => { current = false; });
  isLoadingRoute.value = true;
  try {
    const { originCity, destinationCity, sentAt, deliverAt, deliveredAt, status } =
      await api.postcardDetail(item.id);
    if (current) {
      journey.value = { originCity, destinationCity, sentAt, deliverAt, deliveredAt, status };
    }
  } catch {
    // 概览仍可显示原有预计时间；详情页负责说明该信是否可访问。
  } finally {
    if (current) isLoadingRoute.value = false;
  }
});

onMounted(async () => {
  void loadSummary();
  try {
    mode.value = (await api.profileMe()).receptionMode;
  } catch {
    mode.value = null;
  }
});
</script>

<template>
  <div class="page post-office-page">
    <PageHeader cover="post" eyebrow="Post Office" title="邮局" description="有些话，值得慢慢抵达。">
      <template #actions>
        <RouterLink class="button" :to="{ name: 'compose' }">
          写一张明信片 <span aria-hidden="true">↗</span>
        </RouterLink>
      </template>
      <template #caption>
        <p class="hero-city"><i lang="it">Venezia</i>意大利 · 威尼斯</p>
      </template>
    </PageHeader>

    <p v-if="isLoading" class="form-status" role="status">正在整理你的信箱…</p>
    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="loadSummary">重新读取</button>
    </div>

    <template v-else-if="summary">
      <div class="postal-desk">
        <section class="post-office-inbox" aria-labelledby="postal-inbox">
          <header class="postal-title">
            <h2 id="postal-inbox">新来信</h2>
            <span class="postal-count">{{ summary.incoming.length }} 封来信</span>
          </header>
          <div v-if="summary.incoming.length" class="postal-list">
            <EnvelopeCard
              v-for="(item, index) in summary.incoming"
              :key="item.id"
              :to="{ name: 'postcard-detail', params: { id: item.id } }"
              status="DELIVERED"
              :layout="index === 0 ? 'featured' : 'row'"
              :title="`${item.senderNickname} 的来信`"
              :meta="[{ label: '抵达', value: formatRouteTime(item.deliveredAt) }]"
            />
          </div>
          <EmptyState v-else title="还没有新来信" description="送达的明信片会出现在这里。" />
        </section>

        <section class="post-office-transit" aria-labelledby="postal-transit">
          <header class="postal-title">
            <h2 id="postal-transit">正在路上</h2>
            <span class="postal-count">{{ summary.inTransit.length }} 封在途</span>
          </header>
          <div v-if="transit" class="route-board">
            <div v-if="summary.inTransit.length > 1" class="route-options" role="group" aria-label="选择在途信件">
              <button
                v-for="(item, index) in summary.inTransit"
                :key="item.id"
                type="button"
                :aria-pressed="item.id === transit.id"
                @click="selection = item.id"
              >
                第 {{ index + 1 }} 封
              </button>
            </div>
            <DeliveryRoute
              v-if="journey"
              :key="transit.id"
              :status="journey.status"
              :origin-city="journey.originCity.name"
              :destination-city="journey.destinationCity.name"
              :sent-at="journey.sentAt"
              :deliver-at="journey.deliverAt"
              :delivered-at="journey.deliveredAt"
            />
            <p v-else class="field-hint" role="status">
              {{ isLoadingRoute ? '正在读取邮路…' : '暂时无法读取邮路' }} · 预计 {{ formatRouteTime(transit.deliverAt) }}
            </p>
            <button v-if="!journey && !isLoadingRoute" class="button button-quiet" type="button" @click="routeAttempt++">
              重新读取邮路
            </button>
            <div class="route-note">
              <span>象征性邮路</span>
              <RouterLink class="delivery-link" :to="{ name: 'postcard-detail', params: { id: transit.id } }">
                查看这封信 <span aria-hidden="true">→</span>
              </RouterLink>
            </div>
          </div>
          <EmptyState v-else title="没有正在路上的信" description="寄出的明信片会在这里显示邮路。" />
        </section>
      </div>

      <section class="postal-drafts" aria-labelledby="postal-drafts">
        <header class="postal-title">
          <h2 id="postal-drafts">继续写信</h2>
          <span class="postal-count">{{ summary.drafts.length }} 份草稿</span>
          <RouterLink class="button button-quiet new-draft" :to="{ name: 'compose' }">
            <span aria-hidden="true">＋</span> 新草稿
          </RouterLink>
        </header>
        <div v-if="summary.drafts.length" class="postal-list draft-list">
          <EnvelopeCard
            v-for="item in summary.drafts"
            :key="item.id"
            :to="{ name: 'compose', params: { id: item.id } }"
            status="DRAFT"
            layout="row"
            title="未完成的草稿"
            :meta="[{ label: '修改', value: formatRouteTime(item.updatedAt) }]"
          />
        </div>
        <EmptyState v-else title="还没有草稿" description="写到一半的明信片可以留在这里。" />
      </section>
    </template>

    <div class="postal-links">
      <RouterLink class="delivery-link" :to="{ name: 'archive' }">查看通信档案 <span aria-hidden="true">→</span></RouterLink>
      <RouterLink class="delivery-link" :to="{ name: 'compose' }">{{ DEFAULT_WRITING_PROMPT.title }} <span aria-hidden="true">↗</span></RouterLink>
      <RouterLink class="delivery-link" :to="{ name: 'settings' }">接信状态 · {{ receptionLabel(mode) }} <span aria-hidden="true">↗</span></RouterLink>
    </div>
  </div>
</template>

<style scoped>
.postal-title h2 { font-family: var(--post-serif); font-weight: 700; }
.hero-city { font-family: Baskerville, Georgia, serif; }
.hero-label { color: var(--post-apricot); font-size: 13px; font-weight: 600; letter-spacing: .25em; text-transform: uppercase; }
.post-office-hero h1, .postal-title h2 { font-family: var(--post-serif); font-weight: 700; }
.post-office-hero h1 { margin: 6px 0; font-size: clamp(58px, 6.1vw, 92px); letter-spacing: .08em; }
.hero-subtitle { margin-bottom: 21px; font-family: var(--post-serif); font-size: 18px; }
.hero-action { border-color: var(--post-apricot); background: var(--post-apricot); color: var(--post-navy); }
.hero-action:hover, .hero-action:focus-visible { background: var(--post-cream); color: var(--post-navy); }
.hero-city { font-family: Baskerville, Georgia, serif; position: absolute; right: 25px; bottom: 23px; text-align: right; font-size: 11px; }
.hero-city i { display: block; font-size: clamp(24px, 3vw, 30px); line-height: 1; }
.postal-desk, .draft-list { display: grid; grid-template-columns: minmax(0, 1.24fr) minmax(0, 1fr); gap: 23px; }
.postal-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
.postal-title h2 { color: var(--post-navy); font-size: clamp(24px, 3vw, 27px); }
.postal-count { padding: 1px 7px; border-radius: var(--radius); background: var(--post-parchment); color: var(--ink-soft); font-size: 12px; }
.post-office-inbox .postal-count { background: var(--post-lavender); color: var(--post-violet); }
.post-office-transit .postal-count { background: var(--sage-soft); color: var(--sage-ink); }
.postal-list { display: grid; gap: 8px; }
.postal-drafts, .postal-links { margin-top: 24px; padding-top: 14px; border-top: 1px solid var(--line); }
.draft-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.new-draft { margin-inline-start: auto; }
.route-board { padding: 13px 17px; border: 1px solid var(--line-strong); background: var(--post-grain) var(--post-parchment); }
.route-options, .route-note, .postal-links { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 15px; }
.route-options { justify-content: flex-start; margin-bottom: 10px; }
.route-options button { border: 1px solid transparent; padding: 5px 9px; background: none; cursor: pointer; }
.route-options [aria-pressed='true'] { border-color: var(--sage); background: var(--sage-soft); color: var(--sage-ink); }
.route-note { align-items: baseline; margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--line-strong); color: var(--muted); font-size: 12px; }
.post-office-page :deep(.empty-state) { margin: 0; padding: 16px; background: var(--surface); }

@media (max-width: 1100px) { .postal-desk { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 640px) {
  .hero-city { right: 15px; bottom: 14px; }
  .draft-list { grid-template-columns: minmax(0, 1fr); }
}
</style>
