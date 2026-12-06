<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ApiError, api, type DeliveryProgress } from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { Button } from '../../../shared/ui/button';
import InvitationDrawer from '../components/InvitationDrawer.vue';
import PassageCard from '../components/PassageCard.vue';
import { useInvitations } from '../composables/useInvitations';
import { usePassages } from '../composables/usePassages';
import { toFriendlyPassageMessage } from '../messages';
import {
  canExpandActive,
  groupPassages,
  needsStatusFilter,
  visibleActive,
  type PassageStatusFilter,
} from '../passage-groups';

const { items, isLoading, loadError, load } = usePassages();
const {
  data: invitationData,
  closed: closedInvitations,
  isLoading: invitationsLoading,
  isClosedLoading,
  loadError: invitationsError,
  closedError: closedInvitationsError,
  actionError: invitationActionError,
  busyId: invitationBusyId,
  pendingIncomingCount,
  load: loadInvitations,
  loadClosed,
  accept,
  decline,
  cancel,
} = useInvitations();

const drawerOpen = ref(false);
/** 卡片上的双邮戳：一次批量读取，失败时不显示，也不回落成「尚未寄出」。 */
const journeyByPassage = ref<Record<string, DeliveryProgress>>({});

async function loadJourneys(ids: string[]): Promise<void> {
  if (ids.length === 0) {
    journeyByPassage.value = {};
    return;
  }
  try {
    const result = await api.passageJourneys(ids.slice(0, 20));
    const next: Record<string, DeliveryProgress> = {};
    for (const item of result.items) {
      next[item.passageId] = item.deliveryProgress;
    }
    journeyByPassage.value = next;
  } catch {
    // 读取失败不能回落成「尚未寄出」：整批标记为暂时无法确认，由邮戳组件明确表达。
    const fallback: Record<string, DeliveryProgress> = {};
    for (const id of ids) {
      fallback[id] = {
        selfState: 'UNAVAILABLE',
        counterpartState: 'UNAVAILABLE',
        bilateralDelivered: false,
        selfDeliveredCount: 0,
        counterpartDeliveredCount: 0,
        asOf: '',
      };
    }
    journeyByPassage.value = fallback;
  }
}

function openDrawer(): void {
  drawerOpen.value = true;
  void loadClosed();
}

/** 接受成功后只关闭面板并刷新列表；是否进入详情由用户自己决定。 */
async function acceptInvitation(id: string): Promise<void> {
  const created = await accept(id);
  if (created) {
    drawerOpen.value = false;
    await load();
    await loadJourneys(groupPassages(items.value).active.map((item) => item.id));
  }
}

async function declineInvitation(id: string): Promise<void> {
  await decline(id);
}

async function cancelInvitation(id: string): Promise<void> {
  await cancel(id);
}

const selfCityName = ref<string | null>(null);
const selfCityFailed = ref(false);
const expanded = ref(false);
const archivedExpanded = ref(false);
const unarchiveBusyId = ref<string | null>(null);
const archiveActionError = ref<string | null>(null);
const statusFilter = ref<PassageStatusFilter>('ALL');

const filterOptions: { value: PassageStatusFilter; label: string }[] = [
  { value: 'ALL', label: '全部' },
  { value: 'ACTIVE', label: '进行中' },
  { value: 'COMPLETED', label: '已完成' },
  { value: 'ENDED', label: '已提前结束' },
];

const filtered = computed(() =>
  statusFilter.value === 'ALL'
    ? items.value
    : items.value.filter((item) => item.progressStatus === statusFilter.value),
);
const groups = computed(() => groupPassages(filtered.value));
const shownActive = computed(() => visibleActive(groups.value.active, expanded.value));
const showExpand = computed(() => canExpandActive(groups.value.active, expanded.value));

/** 未经过筛选的原始分组：筛选阈值与邀请引导卡都按它判断，避免筛选态改变入口。 */
const unfilteredGroups = computed(() => groupPassages(items.value));
/** 筛选按「进行中」的数量出现，与规格里 10+ 那一行一致。 */
const showFilter = computed(() => needsStatusFilter(unfilteredGroups.value.active.length));
const filtering = computed(() => statusFilter.value !== 'ALL');
/** 筛选时空组直接隐藏，避免把「筛选无结果」伪装成真实空态。 */
const showActiveSection = computed(() => !filtering.value || groups.value.active.length > 0);
const showHistorySection = computed(() => groups.value.history.length > 0);
const showArchivedSection = computed(() => groups.value.archived.length > 0);
const closedInvitationList = computed(() =>
  [...closedInvitations.value.incoming, ...closedInvitations.value.outgoing].sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  ),
);
const noFilterResults = computed(
  () =>
    filtering.value &&
    !groups.value.active.length &&
    !groups.value.history.length &&
    !groups.value.archived.length,
);

async function unarchivePassage(id: string): Promise<void> {
  if (unarchiveBusyId.value) {
    return;
  }
  unarchiveBusyId.value = id;
  archiveActionError.value = null;
  try {
    const updated = await api.unarchivePassage(id);
    items.value = items.value.map((item) => (item.id === id ? updated : item));
    if (updated.progressStatus === 'ACTIVE') {
      await loadJourneys(groupPassages(items.value).active.map((item) => item.id));
    }
  } catch (error) {
    archiveActionError.value = toFriendlyPassageMessage(error);
  } finally {
    unarchiveBusyId.value = null;
  }
}

/** 本人城市只用于卡片对照；读不到时降级为只显示对方城市，不影响共途列表。 */
async function loadSelfCity(): Promise<void> {
  selfCityFailed.value = false;
  try {
    const profile = await api.profileMe();
    selfCityName.value = profile.city?.name ?? null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return;
    }
    selfCityFailed.value = true;
  }
}

onMounted(async () => {
  await load();
  void loadInvitations();
  void loadSelfCity();
  await loadJourneys(groupPassages(items.value).active.map((item) => item.id));
});
</script>

<template>
  <div class="page">
    <PageHeader
      cover="passages"
      eyebrow="共途"
      title="那些一起走过的路"
      description="有些故事正在发生，有些已经成为回忆。"
    >
      <template #actions>
        <Button type="button" @click="openDrawer">
          邀请<template v-if="pendingIncomingCount > 0"> {{ pendingIncomingCount }}</template>
        </Button>
      </template>
    </PageHeader>

    <div class="section-stack">
      <p v-if="isLoading" class="form-status" role="status">正在整理你的共途…</p>

      <div v-else-if="loadError" class="section-card">
        <p class="form-alert" role="alert">{{ loadError }}</p>
        <button class="button button-quiet" type="button" @click="load">重新读取</button>
      </div>

      <template v-else>
        <div v-if="showFilter" class="journey-filter" role="group" aria-label="按状态筛选共途">
          <button
            v-for="option in filterOptions"
            :key="option.value"
            class="journey-filter-chip"
            type="button"
            :aria-pressed="statusFilter === option.value"
            @click="statusFilter = option.value"
          >
            {{ option.label }}
          </button>
        </div>

        <p v-if="selfCityFailed" class="journey-partial" role="status">
          暂时读不到你的城市，卡片只显示对方城市。
        </p>

        <section
          v-if="!filtering && unfilteredGroups.active.length === 0 && pendingIncomingCount > 0"
          class="section-card journey-invite-hint"
        >
          <p class="passage-hint">有一份新的共途邀请，正在等待你的决定。</p>
          <button class="button" type="button" @click="openDrawer">查看邀请</button>
        </section>

        <p v-if="noFilterResults" class="form-status" role="status">没有符合这个状态的共途。</p>

        <section
          v-if="showActiveSection"
          class="section-card"
          aria-labelledby="passages-active-title"
        >
          <header class="section-heading">
            <h2 id="passages-active-title">正在同行</h2>
            <span class="passage-status-badge">{{ groups.active.length }}</span>
          </header>

          <ul v-if="shownActive.length > 0" class="journey-grid">
            <li v-for="passage in shownActive" :key="passage.id">
              <PassageCard
                :passage="passage"
                :self-city-name="selfCityName"
                :progress="journeyByPassage[passage.id] ?? null"
              />
            </li>
          </ul>

          <EmptyState
            v-else
            title="还没有正在进行的共途"
            description="从一篇已审核的城市故事发出邀请，对方接受后会出现在这里。"
            hint="完成共途不会自动成为信友；信友需要双方另行同意。"
          />

          <button
            v-if="showExpand"
            class="button button-quiet"
            type="button"
            @click="expanded = true"
          >
            查看全部 {{ groups.active.length }} 段共途
          </button>
        </section>

        <section
          v-if="showHistorySection"
          class="section-card"
          aria-labelledby="passages-history-title"
        >
          <header class="section-heading">
            <h2 id="passages-history-title">走过的路</h2>
            <span class="passage-status-badge">{{ groups.history.length }}</span>
          </header>

          <ul class="journey-grid">
            <li v-for="passage in groups.history" :key="passage.id">
              <PassageCard
                :passage="passage"
                :self-city-name="selfCityName"
                :progress="journeyByPassage[passage.id] ?? null"
                compact
              />
            </li>
          </ul>
        </section>

        <section
          v-if="showArchivedSection"
          class="section-card"
          aria-labelledby="passages-archived-title"
        >
          <header class="section-heading">
            <h2 id="passages-archived-title">已收纳</h2>
            <span class="passage-status-badge">{{ groups.archived.length }}</span>
            <button
              class="button button-quiet"
              type="button"
              :aria-expanded="archivedExpanded"
              aria-controls="passages-archived-list"
              @click="archivedExpanded = !archivedExpanded"
            >
              {{ archivedExpanded ? '收起已收纳' : `展开已收纳（${groups.archived.length}）` }}
            </button>
          </header>

          <p class="passage-hint">
            收纳只整理你自己的列表，不会改变对方的视图或这段共途的进度。
          </p>
          <p v-if="archiveActionError" class="form-alert" role="alert">{{ archiveActionError }}</p>

          <ul v-if="archivedExpanded" id="passages-archived-list" class="journey-grid">
            <li v-for="passage in groups.archived" :key="passage.id">
              <PassageCard
                :passage="passage"
                :self-city-name="selfCityName"
                :progress="journeyByPassage[passage.id] ?? null"
                compact
              >
                <template #actions>
                  <button
                    class="button button-quiet passage-compose"
                    type="button"
                    :disabled="unarchiveBusyId === passage.id"
                    @click="unarchivePassage(passage.id)"
                  >
                    {{ unarchiveBusyId === passage.id ? '正在取消收纳…' : '取消收纳' }}
                  </button>
                </template>
              </PassageCard>
            </li>
          </ul>
        </section>

        <SectionCard
          title="还可以去"
          description="共途负责一段经历；写信、认识新的人与长期通信分别由各自的地方管理。"
        >
          <div class="journey-links">
            <RouterLink class="button button-quiet" :to="{ name: 'penpals' }">
              查看我的信友
            </RouterLink>
            <RouterLink class="button button-quiet" :to="{ name: 'discover' }">
              发现城市故事
            </RouterLink>
          </div>
          <p class="passage-hint">
            停泊只阻止新的通信，不会取消已经寄出的信，也不会删除已经发生的记录。
          </p>
        </SectionCard>
      </template>
    </div>

    <InvitationDrawer
      v-if="drawerOpen"
      :incoming="invitationData.incoming"
      :outgoing="invitationData.outgoing"
      :closed="closedInvitationList"
      :is-loading="invitationsLoading"
      :is-closed-loading="isClosedLoading"
      :load-error="invitationsError"
      :closed-error="closedInvitationsError"
      :action-error="invitationActionError"
      :busy-id="invitationBusyId"
      @accept="acceptInvitation"
      @decline="declineInvitation"
      @cancel="cancelInvitation"
      @retry="loadInvitations"
      @retry-closed="loadClosed"
      @close="drawerOpen = false"
    />
  </div>
</template>

<style scoped>
.journey-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.journey-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.journey-filter-chip {
  padding: 4px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}

.journey-filter-chip[aria-pressed='true'] {
  border-color: var(--indigo);
  color: var(--indigo);
}

.journey-filter-chip:focus-visible {
  outline: 2px solid var(--indigo);
  outline-offset: 2px;
}

.journey-partial {
  margin: 0;
  color: var(--muted);
  font-size: 0.85rem;
}

.journey-links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 900px) {
  .journey-grid {
    grid-template-columns: 1fr;
  }
}
</style>
