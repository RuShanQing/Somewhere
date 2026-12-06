<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type DiarySummary } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { useSharedSpaces } from '../composables/useSharedSpaces';
import { toFriendlyDiaryMessage } from '../messages';

const {
  isLoading: notebookLoading,
  loadError: notebookError,
  actionError,
  notice,
  partnerId,
  isPending,
  activeSpace,
  endedSpaces,
  pendingSpace,
  pendingIncoming,
  candidates,
  load: loadNotebook,
  createSpace,
  createSpaceFor,
  acceptPending,
  cancelPending,
} = useSharedSpaces();

const CANDIDATE_RELATION_LABELS: Record<string, string> = {
  BOTH: '信友 · 已完成共途',
  PENPAL: '信友',
  COMPLETED_PASSAGE: '已完成共途',
};

const diaries = ref<DiarySummary[]>([]);
const diariesLoading = ref(true);
const diariesError = ref<string | null>(null);

async function loadDiaries(): Promise<void> {
  diariesLoading.value = true;
  diariesError.value = null;
  try {
    const result = await api.diaries({ limit: 20 });
    diaries.value = result.items;
  } catch (error) {
    diariesError.value = toFriendlyDiaryMessage(error);
  } finally {
    diariesLoading.value = false;
  }
}

onMounted(() => {
  void loadDiaries();
  void loadNotebook();
});
</script>

<template>
  <div class="page">
    <PageHeader
      cover="memories"
      eyebrow="纪念册"
      title="把共同的时间收好"
      description="双城日记由双方真实交换、两封信都已抵达的内容自动形成；私人手记只归你个人查看。"
    />

    <nav class="book-shelf" aria-label="纪念册三本书">
      <a
        class="book-cover book-cover-diary"
        data-book="diaries"
        data-book-theme="sage"
        aria-label="双城日记"
        href="#book-diaries"
      >
        <span class="book-cover-title">双城日记</span>
        <span class="book-cover-hint">两封信都已抵达，才成为一页</span>
      </a>
      <RouterLink
        class="book-cover book-cover-notes"
        data-book="notes"
        data-book-theme="apricot"
        aria-label="私人手记"
        :to="{ name: 'personal-notes' }"
      >
        <span class="book-cover-title">私人手记</span>
        <span class="book-cover-hint">只属于你的片段，可以慢慢写</span>
      </RouterLink>
      <RouterLink
        v-if="activeSpace"
        class="book-cover book-cover-shared"
        data-book="shared"
        data-book-theme="violet"
        aria-label="共同手帐"
        :to="{ name: 'notebook-space', params: { id: activeSpace?.id ?? '' } }"
      >
        <span class="book-cover-title">共同手帐</span>
        <span class="book-cover-hint">书房已建立 · 一起翻开这一本</span>
      </RouterLink>
      <RouterLink
        v-else-if="endedSpaces.length > 0"
        class="book-cover book-cover-shared"
        data-book="shared-ended"
        data-book-theme="violet"
        aria-label="共同手帐（历史只读）"
        :to="{ name: 'notebook-space', params: { id: endedSpaces[0]?.id ?? '' } }"
      >
        <span class="book-cover-title">共同手帐</span>
        <span class="book-cover-hint">共同书写已结束 · 历史只读</span>
      </RouterLink>
      <div
        v-else
        class="book-cover book-cover-shared"
        data-book="shared"
        data-book-theme="violet"
        aria-label="共同手帐"
        role="note"
        tabindex="0"
        aria-disabled="true"
      >
        <span class="book-cover-title">共同手帐</span>
        <span class="book-cover-hint">需要双方自愿建立书房</span>
      </div>
    </nav>

    <div class="section-stack">
      <SectionCard
        id="book-diaries"
        title="双城日记"
        description="只由双方真实交换并且已经抵达的内容形成。"
      >
        <p v-if="diariesLoading" class="form-status" role="status">正在读取双城日记…</p>

        <div v-else-if="diariesError" class="form-alert" role="alert">
          <p>{{ diariesError }}</p>
          <button class="button button-quiet" type="button" @click="loadDiaries">
            重新读取
          </button>
        </div>

        <EmptyState
          v-else-if="diaries.length === 0"
          title="还没有双城日记"
          description="当你们之间出现一次完整的双向交换，并且两封信都已抵达，这里才会出现第一页。"
          hint="没有内容时不会生成示例日记。"
        />

        <ul v-else class="passage-grid diary-list">
          <li v-for="diary in diaries" :key="diary.id" class="passage-card">
            <span class="passage-topic">{{ diary.topic }}</span>
            <p class="field-hint">
              {{ diary.leftCity.name }} → {{ diary.rightCity.name }}
            </p>
            <span class="passage-hint">
              {{ formatDateTime(diary.leftSentAt) }} / {{ formatDateTime(diary.rightSentAt) }}
            </span>
            <div class="penpal-actions">
              <RouterLink
                class="button button-quiet"
                :to="{ name: 'diary-detail', params: { id: diary.id } }"
              >
                打开这一页
              </RouterLink>
            </div>
          </li>
        </ul>
      </SectionCard>

      <SectionCard
        id="book-shared"
        title="共同手帐"
        badge="双人书房"
        description="一份独立的共同创作授权；不会因共途、信友或相遇推荐自动产生。"
      >
        <p v-if="notebookLoading" class="form-status" role="status">正在读取书房…</p>

        <div v-else-if="notebookError" class="form-alert" role="alert">
          <p>{{ notebookError }}</p>
          <button class="button button-quiet" type="button" @click="loadNotebook">
            重新读取
          </button>
        </div>

        <template v-else>
          <p v-if="notice" class="form-success" role="status">{{ notice }}</p>
          <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>

          <div v-if="activeSpace" class="space-entry-card" :data-space-id="activeSpace.id">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="passage-topic">书房已建立</span>
              <Badge variant="pill-sage">共写中</Badge>
            </div>
            <p class="field-hint">两位成员已明确同意，可以一起写下共同手帐。</p>
            <div class="penpal-actions">
              <Button as-child variant="quiet">
                <RouterLink :to="{ name: 'notebook-space', params: { id: activeSpace?.id ?? '' } }">
                  进入书房
                </RouterLink>
              </Button>
            </div>
          </div>

          <div v-else-if="pendingIncoming" class="space-entry-card">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="passage-topic">收到书房邀请</span>
              <Badge variant="pill-ochre">待确认</Badge>
            </div>
            <p class="field-hint">只有你明确接受后，两人才会进入同一间书房。</p>
            <div class="form-actions">
              <Button
                data-notebook-accept
                type="button"
                :disabled="isPending"
                @click="acceptPending"
              >
                {{ isPending ? '正在处理…' : '接受邀请' }}
              </Button>
            </div>
          </div>

          <div
            v-else-if="pendingSpace"
            class="space-entry-card"
            :data-notebook-invitation="pendingSpace?.invitation?.id ?? ''"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="passage-topic">等待对方接受</span>
              <Badge variant="pill-ochre">邀请中</Badge>
            </div>
            <p class="field-hint">邀请限时且只能使用一次；你可以在对方回应前撤回。</p>
            <div class="form-actions">
              <Button
                variant="quiet"
                data-notebook-cancel
                type="button"
                :disabled="isPending"
                @click="cancelPending"
              >
                {{ isPending ? '正在处理…' : '撤回邀请' }}
              </Button>
            </div>
          </div>

          <template v-else>
            <EmptyState
              v-if="endedSpaces.length === 0 && candidates.length === 0"
              title="还没有书房"
              description="共同手帐需要两个人自愿建立；不由共途、信友或相遇推荐自动创建。"
              hint="邀请只发给一位你指定的人，且需要对方明确接受。"
            />
            <section
              v-if="candidates.length > 0"
              class="grid gap-2"
              data-notebook-candidates
              aria-label="可发起书房的候选对象"
            >
              <p class="field-hint m-0">
                从已建立信友或已完成共途的人里点选发起；仍然需要对方明确接受。
              </p>
              <ul class="passage-grid m-0 list-none p-0">
                <li
                  v-for="candidate in candidates"
                  :key="candidate.userId"
                  class="passage-card"
                  :data-notebook-candidate="candidate.userId"
                >
                  <div class="flex items-center gap-2.5">
                    <UserAvatar
                      :user-id="candidate.userId"
                      :avatar="candidate.avatar"
                      :size="36"
                      :label="`${candidate.nickname} 的头像`"
                    />
                    <div class="grid min-w-0 gap-0.5">
                      <span class="passage-topic">{{ candidate.nickname }}</span>
                      <span class="field-hint">
                        {{ candidate.city ? `${candidate.city.name} · ${candidate.city.countryCode}` : '未设置城市' }}
                      </span>
                    </div>
                  </div>
                  <Badge variant="pill-sage">
                    {{ CANDIDATE_RELATION_LABELS[candidate.relation] ?? candidate.relation }}
                  </Badge>
                  <div class="penpal-actions">
                    <Button
                      data-notebook-candidate-create
                      type="button"
                      :disabled="isPending"
                      @click="createSpaceFor(candidate.userId)"
                    >
                      {{ isPending ? '正在发送…' : '发起书房' }}
                    </Button>
                  </div>
                </li>
              </ul>
            </section>
            <details
              class="grid gap-2"
              :open="candidates.length === 0"
              data-notebook-manual-fallback
            >
              <summary class="cursor-pointer text-xs text-muted">
                手动输入对方的账号 ID 发起
              </summary>
              <form class="compose-form" novalidate @submit.prevent="createSpace">
                <div class="form-field">
                  <label for="notebook-partner">对方的账号 ID</label>
                  <input
                    id="notebook-partner"
                    v-model="partnerId"
                    name="partnerId"
                    type="text"
                    autocomplete="off"
                    aria-describedby="notebook-partner-hint"
                  />
                  <p id="notebook-partner-hint" class="field-hint">
                    只使用对方公开的账号 ID；不会公开邮箱、精确位置或私人记录。
                  </p>
                </div>
                <div class="form-actions">
                  <Button
                    data-notebook-create
                    type="submit"
                    :disabled="isPending || partnerId.trim().length === 0"
                  >
                    {{ isPending ? '正在发送…' : '发起书房' }}
                  </Button>
                </div>
              </form>
            </details>
          </template>

          <section
            v-if="endedSpaces.length > 0"
            class="mt-1 border-t border-line pt-3"
            data-notebook-history
            aria-label="已结束的书房"
          >
            <h3 class="m-0 mb-3">历史书房</h3>
            <p class="field-hint">
              共同书写结束后只能翻阅历史；这些书册不会被新书房替换，也不会自动删除。
            </p>
            <ul class="mt-1 flex flex-wrap gap-2">
              <li v-for="item in endedSpaces" :key="item.id">
                <RouterLink
                  class="history-spine flex items-center gap-2 border border-line-strong bg-surface px-3 py-1"
                  :data-ended-space-id="item.id"
                  :to="{ name: 'notebook-space', params: { id: item.id } }"
                >
                  <span class="font-num text-xs text-ink">
                    {{ item.endedAt ? `结束于 ${formatDateTime(item.endedAt)}` : '已结束' }}
                  </span>
                  <Badge variant="pill">历史只读</Badge>
                </RouterLink>
              </li>
            </ul>
          </section>
        </template>
      </SectionCard>
    </div>
  </div>
</template>

<style scoped>
/* ---- 纪念册三书封面（精装书脊 + 叠页 + 古典金框） ---- */
.book-shelf {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 28px;
}

.book-cover {
  position: relative;
  display: grid;
  align-content: end;
  gap: 6px;
  min-height: 170px;
  padding: 22px 24px 18px 34px;
  overflow: hidden;
  border: 1px solid var(--bk-bd, rgba(185, 154, 97, .65));
  border-radius: 3px 10px 10px 3px;
  color: var(--post-navy);
  background:
    linear-gradient(90deg, rgba(25, 42, 57, .2), rgba(255, 255, 255, .36) 2px, transparent 6px) 15px 0 / 6px 100% no-repeat,
    repeating-linear-gradient(90deg, var(--surface) 0 1.5px, rgba(185, 154, 97, .46) 1.5px 2.5px) right 0 / 7px 100% no-repeat,
    var(--post-grain),
    var(--bk-bg);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .65), 0 12px 24px -16px rgba(25, 42, 57, .4), 0 3px 8px -3px rgba(25, 42, 57, .12);
  transition: transform var(--dur-2) var(--ease-out), box-shadow var(--dur-2) var(--ease-out), border-color var(--dur-2) var(--ease-out);
}
.book-cover::before, .book-cover::after { content: ''; position: absolute; pointer-events: none; }
.book-cover::before { inset: 0 auto 0 0; width: 15px; background: var(--bk-sp); box-shadow: 2px 0 4px rgba(25, 42, 57, .2); }
.book-cover::after { inset: 8px 13px 8px 23px; border: 1px solid rgba(185, 154, 97, .52); border-radius: 2px 5px 5px 2px; }
.book-cover:not([aria-disabled='true']):hover { transform: translateY(-3px); border-color: var(--post-gold); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .72), 0 16px 28px -15px rgba(25, 42, 57, .46), 0 4px 10px -3px rgba(25, 42, 57, .14); }
.book-cover-diary { --bk-bg: linear-gradient(148deg, #e7eee0, #d2dec8 58%, #becfb1); --bk-sp: linear-gradient(90deg, #566449, #879a76 48%, #4c5a40); --bk-bd: rgba(111, 127, 95, .62); }
.book-cover-notes { --bk-bg: linear-gradient(148deg, #fff9ee, #f6e7cb 58%, #ebd3a6); --bk-sp: linear-gradient(90deg, #96682c, #d2b378 48%, #8c612a); }
.book-cover-shared { --bk-bg: linear-gradient(148deg, #f6ebf4, #e7d5e5 58%, #d6bdd5); --bk-sp: linear-gradient(90deg, #543b56, #896a8b 48%, #452e47); --bk-bd: rgba(101, 73, 103, .52); }
.book-cover-title { position: relative; z-index: 1; font: 700 23px/1.22 var(--post-serif); letter-spacing: .04em; }
.book-cover-title::before { content: ''; display: block; width: 26px; height: 1px; margin-bottom: 10px; background: var(--post-gold); }
.book-cover-hint { position: relative; z-index: 1; font-size: 13px; line-height: 1.55; color: var(--ink-soft); }
.space-entry-card { display: grid; gap: 8px; padding: 14px 16px; border: 1px solid var(--post-gold); border-left: 5px solid var(--post-violet); border-radius: 2px 6px 6px 2px; background: var(--post-grain) var(--surface); }
.history-spine { min-height: 44px; border-left: 4px solid var(--muted); border-radius: 2px 6px 6px 2px; }
.history-spine:hover { border-color: var(--ink); }

@media (max-width: 720px) {
  .book-shelf { grid-template-columns: 1fr; }
  .book-cover { min-height: 134px; padding: 18px 22px 16px 32px; }
}
@media (prefers-reduced-motion: reduce) {
  .book-cover { transition: none; }
  .book-cover:not([aria-disabled='true']):hover { transform: none; }
}
</style>
