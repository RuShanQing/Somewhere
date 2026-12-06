<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  api,
  ApiError,
  type BlockedUser,
  type PassageJourney,
  type PassageSummary,
  type PenpalOverview,
} from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';
import JourneyStamps from '../components/JourneyStamps.vue';
import JourneyExchanges from '../components/JourneyExchanges.vue';
import JourneyKeepsake from '../components/JourneyKeepsake.vue';
import JourneyLineage from '../components/JourneyLineage.vue';
import JourneyTimeline from '../components/JourneyTimeline.vue';
import { consentLabel, kindLabel, progressLabel } from '../passage-groups';
import { describePassageView } from '../passage-view';
import {
  toFriendlyPassageMessage,
  toFriendlyPenpalActionMessage,
} from '../messages';

const route = useRoute();
const passage = ref<PassageSummary | null>(null);
const journey = ref<PassageJourney | null>(null);
const journeyError = ref(false);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const unavailable = ref(false);
const actionPending = ref(false);
const actionNotice = ref<string | null>(null);
const actionError = ref<string | null>(null);
const isEndConfirming = ref(false);
const timelineVersion = ref(0);
const blockedUsers = ref<BlockedUser[]>([]);
const blockStateError = ref<string | null>(null);
const isBlockConfirming = ref(false);
const blockPending = ref(false);
const blockNotice = ref<string | null>(null);
const blockError = ref<string | null>(null);
const penpalOverview = ref<PenpalOverview>({ active: [], incoming: [], outgoing: [] });
const penpalStateError = ref<string | null>(null);
const penpalPending = ref(false);
const penpalNotice = ref<string | null>(null);
const penpalError = ref<string | null>(null);
const isPenpalRevokeConfirming = ref(false);

const passageId = computed(() => String(route.params.id ?? ''));
const counterpartId = computed(() => passage.value?.counterpart.id ?? '');
const isBlocked = computed(() =>
  Boolean(
    counterpartId.value &&
      blockedUsers.value.some((item) => item.userId === counterpartId.value),
  ),
);
const view = computed(() =>
  passage.value
    ? describePassageView(passage.value, { blockedBySelf: isBlocked.value })
    : null,
);
const penpalRelationship = computed<'ACTIVE' | 'INCOMING' | 'OUTGOING' | 'NONE'>(() => {
  const target = counterpartId.value;
  if (!target) {
    return 'NONE';
  }
  if (penpalOverview.value.active.some((item) => item.counterpart.id === target)) {
    return 'ACTIVE';
  }
  if (penpalOverview.value.incoming.some((item) => item.counterpart.id === target)) {
    return 'INCOMING';
  }
  if (penpalOverview.value.outgoing.some((item) => item.counterpart.id === target)) {
    return 'OUTGOING';
  }
  return 'NONE';
});

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  unavailable.value = false;
  try {
    passage.value = await api.passageDetail(passageId.value);
  } catch (error) {
    passage.value = null;
    loadError.value = toFriendlyPassageMessage(error);
    unavailable.value = error instanceof ApiError && error.code === 'RESOURCE_NOT_ACCESSIBLE';
  } finally {
    isLoading.value = false;
  }
}

/** 双邮戳只读；失败时明确显示「暂时无法确认」，不回落成「尚未寄出」。 */
async function loadJourney(): Promise<void> {
  journeyError.value = false;
  try {
    journey.value = await api.passageJourney(passageId.value);
  } catch {
    journey.value = null;
    journeyError.value = true;
  }
}

type DetailAction = 'pause' | 'resume' | 'complete' | 'end' | 'archive' | 'unarchive';

const ACTION_CALLS: Record<DetailAction, (id: string) => Promise<PassageSummary>> = {
  pause: (id) => api.pausePassage(id),
  resume: (id) => api.resumePassage(id),
  complete: (id) => api.completePassage(id),
  end: (id) => api.endPassage(id),
  archive: (id) => api.archivePassage(id),
  unarchive: (id) => api.unarchivePassage(id),
};

const ACTION_NOTICES: Record<DetailAction, string> = {
  pause: '已停泊。只有你能恢复这段共途的通信。',
  resume: '已恢复通信许可。是否继续通信仍由双方各自决定。',
  complete: '这一程已经完成，完成票根已生成。',
  end: '这段共途已提前结束。已在途的明信片仍会按原定时间送达，已有历史保留。',
  archive: '已收纳到你的「已收纳」分组，不影响对方视图或这段共途的进度。',
  unarchive: '已取消收纳，这段共途已恢复到主列表。',
};

const ACTION_BUTTONS: {
  key: DetailAction;
  label: string;
  primary?: boolean;
  confirmEnd?: boolean;
}[] = [
  { key: 'complete', label: '完成这一程', primary: true },
  { key: 'pause', label: '停泊' },
  { key: 'resume', label: '恢复' },
  { key: 'archive', label: '收纳' },
  { key: 'unarchive', label: '取消收纳' },
  { key: 'end', label: '提前结束这段共途', confirmEnd: true },
];

const detailHint = computed(() => {
  const item = passage.value;
  if (!item) {
    return '';
  }
  if (item.progressStatus === 'COMPLETED') {
    return '共途完成不等于成为信友；长期通信许可需要双方另行同意。';
  }
  if (item.progressStatus === 'ENDED') {
    return '这一程已提前结束，不会生成完成票根，也不会解锁信友资格；已在途的明信片仍会按原定时间送达，历史记录保留。';
  }
  if (item.kind === 'ONE_OFF') {
    return '双方各有一封明信片送达后，这段共途会自动完成；你也可以随时停泊、收纳或提前结束。';
  }
  return item.bilateralDeliveredAt
    ? '双方都已有明信片送达；你可以继续交换，也可以随时手动「完成这一程」留存完成票根。'
    : '持续共途不会自动结束；双方各自至少送达一封明信片后，任一方都可以手动完成这一程。';
});

const visibleActionButtons = computed(() => {
  const actions = view.value?.actions ?? [];
  return ACTION_BUTTONS.filter((btn) => actions.includes(btn.key));
});

async function runAction(action: DetailAction): Promise<void> {
  if (!passage.value || actionPending.value) {
    return;
  }
  actionPending.value = true;
  actionError.value = null;
  actionNotice.value = null;
  try {
    passage.value = await ACTION_CALLS[action](passage.value.id);
    if (action === 'end') {
      isEndConfirming.value = false;
    }
    if (action === 'complete' || action === 'end') {
      void loadJourney();
    }
    if (action !== 'archive' && action !== 'unarchive') {
      timelineVersion.value += 1;
    }
    actionNotice.value = ACTION_NOTICES[action];
  } catch (error) {
    actionError.value = toFriendlyPassageMessage(error);
  } finally {
    actionPending.value = false;
  }
}

async function loadBlockState(): Promise<void> {
  blockStateError.value = null;
  try {
    const result = await api.blockedUsers();
    blockedUsers.value = result.items;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return;
    }
    blockStateError.value = toFriendlyAuthMessage(error);
  }
}

async function loadPenpalState(): Promise<void> {
  penpalStateError.value = null;
  try {
    penpalOverview.value = await api.penpals();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return;
    }
    penpalStateError.value = toFriendlyAuthMessage(error);
  }
}

async function requestPenpal(): Promise<void> {
  if (!counterpartId.value || penpalPending.value) {
    return;
  }
  penpalPending.value = true;
  penpalError.value = null;
  penpalNotice.value = null;
  try {
    const result = await api.consentPenpal({ counterpartId: counterpartId.value });
    await loadPenpalState();
    penpalNotice.value =
      result.state === 'ACTIVE'
        ? '你们已经成为信友。'
        : '已表达意愿，等待对方回应。';
  } catch (error) {
    penpalError.value = toFriendlyPenpalActionMessage(error);
  } finally {
    penpalPending.value = false;
  }
}

async function revokePenpal(
  message = '已撤销信友许可；历史内容不受影响。',
): Promise<void> {
  if (!counterpartId.value || penpalPending.value) {
    return;
  }
  penpalPending.value = true;
  penpalError.value = null;
  penpalNotice.value = null;
  try {
    await api.revokePenpalConsent(counterpartId.value);
    isPenpalRevokeConfirming.value = false;
    await loadPenpalState();
    penpalNotice.value = message;
  } catch (error) {
    penpalError.value = toFriendlyPenpalActionMessage(error);
  } finally {
    penpalPending.value = false;
  }
}

async function confirmBlock(): Promise<void> {
  if (!passage.value || !counterpartId.value || blockPending.value) {
    return;
  }
  blockPending.value = true;
  blockError.value = null;
  blockNotice.value = null;
  try {
    await api.blockUser({ userId: counterpartId.value });
    await loadBlockState();
    passage.value = {
      ...passage.value,
      permissions: { ...passage.value.permissions, canSend: false },
    };
    isBlockConfirming.value = false;
  } catch (error) {
    blockError.value = toFriendlyAuthMessage(error);
  } finally {
    blockPending.value = false;
  }
}

watch(passageId, () => {
  isEndConfirming.value = false;
  timelineVersion.value += 1;
  void load();
  void loadJourney();
});

onMounted(() => {
  void load();
  void loadJourney();
  void loadBlockState();
  void loadPenpalState();
});
</script>

<template>
  <div class="page">
    <p v-if="isLoading" class="form-status" role="status">正在读取这段共途…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <div class="passage-actions">
        <button v-if="!unavailable" class="button button-quiet" type="button" @click="load">
          重新读取
        </button>
        <RouterLink class="button button-quiet" :to="{ name: 'passages' }">
          返回共途
        </RouterLink>
      </div>
    </div>

    <template v-else-if="passage">
      <PageHeader
        eyebrow="共途"
        :title="passage.topic"
        description="这是一段两个人的共同经历；进度、通信意愿与记忆可见性彼此独立。"
      />

      <div class="section-stack">
        <section class="section-card passage-detail-card">
          <header class="section-heading">
            <h2>这段共途</h2>
            <span class="passage-status-badge">{{ progressLabel(passage.progressStatus) }}</span>
            <span v-if="passage.me.archivedAt" class="passage-status-badge">已收纳</span>
          </header>

          <dl class="passage-facts">
            <div>
              <dt>对方</dt>
              <dd>
                <UserAvatar :user-id="passage.counterpart.id" :avatar="passage.counterpart.avatar" :size="28" label="对方头像" />
                {{ passage.counterpart.nickname }}
                <template v-if="passage.counterpart.city">
                  · {{ passage.counterpart.city.name }}
                </template>
              </dd>
            </div>
            <div>
              <dt>类型</dt>
              <dd>{{ kindLabel(passage.kind) }}</dd>
            </div>
            <div v-if="passage.previousPassage">
              <dt>续自</dt>
              <dd>
                <RouterLink
                  :to="{ name: 'passage-detail', params: { id: passage.previousPassage.id } }"
                >
                  {{ passage.previousPassage.topic }}
                </RouterLink>
              </dd>
            </div>
            <div v-if="passage.sourceStoryAvailable !== null">
              <dt>来源故事</dt>
              <dd>
                <RouterLink
                  v-if="passage.sourceStoryAvailable && passage.sourceStory"
                  :to="{ name: 'story-detail', params: { id: passage.sourceStory.id } }"
                >
                  {{ passage.sourceStory.title }}
                </RouterLink>
                <template v-else>原来源故事已不可访问</template>
              </dd>
            </div>
            <div>
              <dt>通信意愿</dt>
              <dd>你的状态：{{ consentLabel(passage.me.consentState) }}</dd>
            </div>
            <div>
              <dt>对方意愿</dt>
              <dd>对方状态：{{ consentLabel(passage.counterpart.consentState) }}</dd>
            </div>
          </dl>

          <div class="journey-delivery">
            <h3>明信片到哪了</h3>
            <JourneyStamps
              v-if="journey"
              :progress="journey.deliveryProgress"
              :kind="passage.kind"
              show-text
            />
            <template v-else-if="journeyError">
              <p class="form-alert" role="alert">
                暂时无法确认双方的送达状态，请稍后重新读取。
              </p>
              <button class="button button-quiet" type="button" @click="loadJourney">
                重新读取送达状态
              </button>
            </template>
            <p v-else class="form-status" role="status">正在读取送达状态…</p>
            <RouterLink class="delivery-link" :to="{ name: 'post-office' }">
              去邮局看这段共途的信件
            </RouterLink>
          </div>

          <JourneyExchanges v-if="journey?.exchanges" :exchanges="journey.exchanges" />

          <JourneyKeepsake
            v-if="journey?.keepsake"
            :keepsake="journey.keepsake"
            :archived="Boolean(passage.me.archivedAt)"
          />

          <JourneyLineage :key="passage.id" :passage-id="passage.id" />
          <JourneyTimeline :key="`${passage.id}-${timelineVersion}`" :passage-id="passage.id" />

          <p class="passage-hint" data-testid="passage-headline">{{ view?.headline }}</p>
          <p v-if="detailHint" class="passage-hint">{{ detailHint }}</p>

          <div class="passage-actions">
            <RouterLink
              v-if="view?.actions.includes('compose')"
              class="button"
              :to="{ name: 'compose', query: { passageId: passage.id } }"
            >
              写一张明信片
            </RouterLink>
            <RouterLink
              v-if="view?.actions.includes('continue')"
              class="button"
              :to="
                penpalRelationship === 'ACTIVE'
                  ? {
                    name: 'penpal-start-passage',
                    params: { counterpartId: passage.counterpart.id },
                    query: { previousPassageId: passage.id },
                  }
                  : { name: 'passage-continue', params: { id: passage.id } }
              "
            >
              开启下一程
            </RouterLink>
            <button
              v-for="btn in visibleActionButtons"
              :key="btn.key"
              class="button"
              :class="{ 'button-quiet': !btn.primary }"
              type="button"
              :disabled="actionPending"
              @click="btn.confirmEnd ? (isEndConfirming = true) : runAction(btn.key)"
            >
              {{ btn.label }}
            </button>
          </div>

          <div
            v-if="isEndConfirming && passage.progressStatus === 'ACTIVE'"
            class="send-confirm"
            role="region"
            aria-label="确认提前结束共途"
          >
            <p class="send-confirm-title">确认提前结束「{{ passage.topic }}」？</p>
            <p class="field-hint">
              提前结束会停止双方在这段共途中的新寄信，并进入不可逆的历史态；不会生成完成票根，也不会解锁信友资格。已经在途的明信片仍会按原定时间送达，已有历史记录会继续保留。
            </p>
            <div class="form-actions">
              <button
                class="button"
                type="button"
                :disabled="actionPending"
                @click="runAction('end')"
              >
                {{ actionPending ? '正在结束…' : '确认提前结束' }}
              </button>
              <button
                class="button button-quiet"
                type="button"
                :disabled="actionPending"
                @click="isEndConfirming = false"
              >
                先不结束
              </button>
            </div>
          </div>

          <p v-if="actionNotice" class="form-status" role="status">{{ actionNotice }}</p>
          <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>
          <button
            v-if="actionError"
            class="button button-quiet"
            type="button"
            @click="actionError = null"
          >
            知道了
          </button>
        </section>

        <section
          v-if="passage.completedAt && counterpartId && !isBlocked"
          class="section-card"
          aria-labelledby="passage-penpal-title"
        >
          <h2 id="passage-penpal-title">信友</h2>

          <p v-if="penpalStateError" class="form-alert" role="alert">{{ penpalStateError }}</p>
          <template v-else>
            <p v-if="penpalRelationship === 'NONE'" class="passage-hint">
              你们已经完成过一段共途。是否继续保持通信，需要双方分别同意；完成共途本身不会自动建立信友关系。
            </p>
            <p v-else-if="penpalRelationship === 'OUTGOING'" class="passage-hint">
              已发出请求，等待对方回应。没有回应也不会产生催促提醒。
            </p>
            <p v-else-if="penpalRelationship === 'INCOMING'" class="passage-hint">
              对方希望与你成为信友。同意后，双方可以继续直接寄信。
            </p>
            <p v-else class="passage-hint">
              你们已经同意保持通信。信友关系独立于共途，可以随时撤销。
            </p>

            <div class="passage-actions">
              <button
                v-if="penpalRelationship === 'NONE'"
                class="button"
                type="button"
                :disabled="penpalPending"
                @click="requestPenpal"
              >
                {{ penpalPending ? '正在记录…' : '请求成为信友' }}
              </button>
              <template v-else-if="penpalRelationship === 'INCOMING'">
                <button
                  class="button"
                  type="button"
                  :disabled="penpalPending"
                  @click="requestPenpal"
                >
                  同意
                </button>
                <button
                  class="button button-quiet"
                  type="button"
                  :disabled="penpalPending"
                  @click="revokePenpal('已关闭这个请求。')"
                >
                  拒绝
                </button>
              </template>
              <button
                v-else-if="penpalRelationship === 'OUTGOING'"
                class="button button-quiet"
                type="button"
                :disabled="penpalPending"
                @click="revokePenpal('已撤回请求。')"
              >
                撤回请求
              </button>
              <button
                v-else
                class="button button-quiet"
                type="button"
                :disabled="penpalPending"
                @click="isPenpalRevokeConfirming = true"
              >
                撤销信友许可
              </button>
              <RouterLink class="delivery-link" :to="{ name: 'penpals' }">
                查看我的信友
              </RouterLink>
            </div>

            <div v-if="isPenpalRevokeConfirming" class="send-confirm">
              <p class="send-confirm-title">
                确认撤销与 {{ passage.counterpart.nickname }} 的信友许可？
              </p>
              <p class="field-hint">
                撤销后，新的直接联系会被拒绝；已经寄出的信和共同经历不会被删除。
              </p>
              <div class="form-actions">
                <button
                  class="button"
                  type="button"
                  :disabled="penpalPending"
                  @click="revokePenpal()"
                >
                  {{ penpalPending ? '正在撤销…' : '确认撤销' }}
                </button>
                <button
                  class="button button-quiet"
                  type="button"
                  :disabled="penpalPending"
                  @click="isPenpalRevokeConfirming = false"
                >
                  先不撤销
                </button>
              </div>
            </div>

            <p v-if="penpalNotice" class="form-success" role="status">{{ penpalNotice }}</p>
            <p v-if="penpalError" class="form-alert" role="alert">{{ penpalError }}</p>
          </template>
        </section>

        <section class="section-card">
          <h2>这段经历不会替你决定的事</h2>
          <p class="passage-hint">
            停泊只阻止新的共途通信，不会取消已经寄出的信，也不会删除已经发生的记录。
            双方意愿各自独立；任何人都不能替对方续程。
          </p>
          <p class="passage-hint">
            共途与信友是不同维度：结束一段共途不会自动建立或撤销长期通信许可。
          </p>
        </section>

        <section class="section-card" aria-labelledby="passage-safety-title">
          <h2 id="passage-safety-title">安全</h2>

          <p v-if="blockStateError" class="form-alert" role="alert">{{ blockStateError }}</p>
          <template v-else-if="counterpartId">
            <p v-if="isBlocked" class="form-status" role="status">
              你已封锁对方。双方新的通信已经停止，历史内容仍会保留；可以在设置中解除。
            </p>

            <template v-else>
              <p class="passage-hint">
                封锁会停止双方新的共途和明信片通信，不会删除已经发生的历史；解除后可以恢复新的通信。
              </p>
              <button
                class="button button-quiet"
                type="button"
                :disabled="blockPending"
                @click="isBlockConfirming = true"
              >
                封锁对方
              </button>

              <div v-if="isBlockConfirming" class="send-confirm">
                <p class="send-confirm-title">确认封锁 {{ passage.counterpart.nickname }}？</p>
                <p class="field-hint">
                  封锁后，双方都不能再寄新的明信片或继续共途通信。可以在设置中解除。
                </p>
                <div class="form-actions">
                  <button
                    class="button"
                    type="button"
                    :disabled="blockPending"
                    @click="confirmBlock"
                  >
                    {{ blockPending ? '正在封锁…' : '确认封锁' }}
                  </button>
                  <button
                    class="button button-quiet"
                    type="button"
                    :disabled="blockPending"
                    @click="isBlockConfirming = false"
                  >
                    先不封锁
                  </button>
                </div>
              </div>
            </template>

            <p v-if="blockNotice" class="form-success" role="status">{{ blockNotice }}</p>
            <p v-if="blockError" class="form-alert" role="alert">{{ blockError }}</p>
            <RouterLink class="delivery-link" :to="{ name: 'settings' }">前往设置</RouterLink>
          </template>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.passage-detail-card {
  display: grid;
  gap: 14px;
}

.passage-facts {
  display: grid;
  gap: 10px;
  margin: 0;
}

.passage-facts div {
  display: grid;
  grid-template-columns: 96px 1fr;
  gap: 12px;
}

.passage-facts dt {
  color: var(--muted);
  font-size: 0.9rem;
}

.passage-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.passage-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.journey-delivery {
  display: grid;
  gap: 8px;
  padding: 12px 0;
  border-top: 1px solid var(--line);
}

.journey-delivery h3 {
  margin: 0;
  font-size: 0.9rem;
  color: var(--muted);
}

@media (max-width: 560px) {
  .passage-facts div {
    grid-template-columns: 1fr;
    gap: 2px;
  }
}
</style>
