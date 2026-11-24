<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type DiarySummary } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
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
  load: loadNotebook,
  createSpace,
  acceptPending,
  cancelPending,
} = useSharedSpaces();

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
        aria-label="双城日记"
        href="#book-diaries"
      >
        <span class="book-cover-title">双城日记</span>
        <span class="book-cover-hint">两封信都已抵达，才成为一页</span>
      </a>
      <RouterLink
        class="book-cover book-cover-notes"
        data-book="notes"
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

          <div v-if="activeSpace" class="passage-card penpal-card" :data-space-id="activeSpace.id">
            <span class="passage-topic">书房已建立</span>
            <p class="field-hint">两位成员已明确同意，可以一起写下共同手帐。</p>
            <div class="penpal-actions">
              <RouterLink
                class="button button-quiet"
                :to="{ name: 'notebook-space', params: { id: activeSpace?.id ?? '' } }"
              >
                进入书房
              </RouterLink>
            </div>
          </div>

          <div v-else-if="pendingIncoming" class="passage-card penpal-card">
            <span class="passage-topic">收到书房邀请</span>
            <p class="field-hint">只有你明确接受后，两人才会进入同一间书房。</p>
            <div class="form-actions">
              <button
                class="button"
                data-notebook-accept
                type="button"
                :disabled="isPending"
                @click="acceptPending"
              >
                {{ isPending ? '正在处理…' : '接受邀请' }}
              </button>
            </div>
          </div>

          <div
            v-else-if="pendingSpace"
            class="passage-card penpal-card"
            :data-notebook-invitation="pendingSpace?.invitation?.id ?? ''"
          >
            <span class="passage-topic">等待对方接受</span>
            <p class="field-hint">邀请限时且只能使用一次；你可以在对方回应前撤回。</p>
            <div class="form-actions">
              <button
                class="button button-quiet"
                data-notebook-cancel
                type="button"
                :disabled="isPending"
                @click="cancelPending"
              >
                {{ isPending ? '正在处理…' : '撤回邀请' }}
              </button>
            </div>
          </div>

          <template v-else>
            <EmptyState
              v-if="endedSpaces.length === 0"
              title="还没有书房"
              description="共同手帐需要两个人自愿建立；不由共途、信友或相遇推荐自动创建。"
              hint="邀请只发给一位你指定的人，且需要对方明确接受。"
            />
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
                <button
                  class="button"
                  data-notebook-create
                  type="submit"
                  :disabled="isPending || partnerId.trim().length === 0"
                >
                  {{ isPending ? '正在发送…' : '发起书房' }}
                </button>
              </div>
            </form>
          </template>

          <section
            v-if="endedSpaces.length > 0"
            class="notebook-history"
            data-notebook-history
            aria-label="已结束的书房"
          >
            <h3 class="volume-title">历史书房</h3>
            <p class="field-hint">
              共同书写结束后只能翻阅历史；这些书册不会被新书房替换，也不会自动删除。
            </p>
            <ul class="entry-list">
              <li v-for="item in endedSpaces" :key="item.id">
                <RouterLink
                  class="button button-quiet"
                  :data-ended-space-id="item.id"
                  :to="{ name: 'notebook-space', params: { id: item.id } }"
                >
                  {{ item.endedAt ? `结束于 ${formatDateTime(item.endedAt)}` : '已结束' }} ·
                  历史只读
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
/* ---- 纪念册三书封面 ---- */
.book-shelf {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 28px;
}

.book-cover {
  display: grid;
  align-content: end;
  gap: 6px;
  min-height: 166px;
  padding: 20px;
  border: 1px solid var(--post-gold);
  border-left-width: 5px;
  border-radius: 2px 8px 8px 2px;
  background: var(--post-grain) var(--book-color, var(--post-parchment));
}
.book-cover-diary { --book-color: var(--sage-soft); }
.book-cover-shared { --book-color: var(--post-lavender); }
.book-cover-title { font: 700 24px/1.2 var(--post-serif); }
.book-cover-hint {
  font-size: 13px;
  line-height: 1.6;
  color: var(--muted);
}

@media (max-width: 720px) {
  .book-shelf {
    grid-template-columns: 1fr;
  }
}

</style>
