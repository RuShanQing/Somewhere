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
import { Button } from '../../../shared/ui/button';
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
        <Button as-child>
          <RouterLink :to="{ name: 'compose' }">
            写一张明信片 <span aria-hidden="true">↗</span>
          </RouterLink>
        </Button>
      </template>
      <template #caption>
        <p class="hero-city absolute right-[25px] bottom-[23px] text-right text-[11px] max-[640px]:right-[15px] max-[640px]:bottom-[14px]">
          <i class="block text-[clamp(24px,3vw,30px)] leading-none" lang="it">Venezia</i>意大利 · 威尼斯
        </p>
      </template>
    </PageHeader>

    <p v-if="isLoading" class="form-status" role="status">正在整理你的信箱…</p>
    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <Button variant="quiet" type="button" @click="loadSummary">重新读取</Button>
    </div>

    <template v-else-if="summary">
      <div class="postal-desk grid grid-cols-[minmax(0,1.24fr)_minmax(0,1fr)] gap-[23px] max-[1100px]:grid-cols-1">
        <section class="post-office-inbox" aria-labelledby="postal-inbox">
          <header class="postal-title mb-2.5 flex flex-wrap items-center gap-2">
            <h2 id="postal-inbox">新来信</h2>
            <span class="postal-count rounded-xs bg-post-lavender px-[7px] py-px font-num text-xs text-post-violet">{{ summary.incoming.length }} 封来信</span>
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
          <header class="postal-title mb-2.5 flex flex-wrap items-center gap-2">
            <h2 id="postal-transit">正在路上</h2>
            <span class="postal-count rounded-xs bg-sage-soft px-[7px] py-px font-num text-xs text-sage-ink">{{ summary.inTransit.length }} 封在途</span>
          </header>
          <div v-if="transit" class="route-board rounded-xs">
            <div v-if="summary.inTransit.length > 1" class="route-options" role="group" aria-label="选择在途信件">
              <button
                v-for="(item, index) in summary.inTransit"
                :key="item.id"
                type="button"
                class="cursor-pointer rounded-xs border border-transparent bg-transparent px-[9px] py-[5px] font-num transition-colors duration-120 hover:border-line-strong hover:bg-surface aria-pressed:border-sage aria-pressed:bg-sage-soft aria-pressed:text-sage-ink"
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
            <Button v-if="!journey && !isLoadingRoute" variant="quiet" type="button" @click="routeAttempt++">
              重新读取邮路
            </Button>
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
        <header class="postal-title mb-2.5 flex flex-wrap items-center gap-2">
          <h2 id="postal-drafts">继续写信</h2>
          <span class="postal-count rounded-xs bg-post-parchment px-[7px] py-px font-num text-xs text-ink-soft">{{ summary.drafts.length }} 份草稿</span>
          <Button as-child variant="quiet" class="ms-auto">
            <RouterLink :to="{ name: 'compose' }">
              <span aria-hidden="true">＋</span> 新草稿
            </RouterLink>
          </Button>
        </header>
        <div v-if="summary.drafts.length" class="postal-list draft-list grid-cols-2 max-[640px]:grid-cols-1">
          <EnvelopeCard
            v-for="item in summary.drafts"
            :key="item.id"
            :to="{ name: 'compose', params: { id: item.id } }"
            status="DRAFT"
            layout="row"
            title="未完成的草稿"
            :badge="item.isEscrowed ? '托管锁定' : ''"
            :note="item.isEscrowed ? '只读 · 接受后寄出' : ''"
            :action-label="item.isEscrowed ? '查看' : ''"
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
.postal-title h2 { font-family: var(--post-serif); font-weight: 700; color: var(--post-navy); font-size: clamp(24px, 3vw, 27px); }
.hero-city {
  font-family: Baskerville, Georgia, serif;
  color: var(--post-navy);
  background: rgba(247, 241, 227, 0.84);
  padding: 4px 10px;
  border-radius: 2px;
}
.postal-list { display: grid; gap: 8px; }
.postal-drafts, .postal-links { margin-top: 24px; padding-top: 14px; border-top: 1px solid var(--line); }
.route-board { padding: 13px 17px; border: 1px solid var(--line-strong); background: var(--post-grain) var(--post-parchment); }
.route-options, .route-note, .postal-links { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 15px; }
.route-options { justify-content: flex-start; margin-bottom: 10px; }
.route-note { align-items: baseline; margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--line-strong); color: var(--muted); font-size: 12px; }
.post-office-page :deep(.empty-state) { margin: 0; padding: 16px; background: var(--surface); }
</style>
