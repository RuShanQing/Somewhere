<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  api,
  ApiError,
  type PostOfficeSummary,
  type ReceptionMode,
} from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import EnvelopeCard from '../../../shared/ui/EnvelopeCard.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import PostOfficeAside from '../components/PostOfficeAside.vue';

const router = useRouter();
const summary = ref<PostOfficeSummary | null>(null);
const receptionMode = ref<ReceptionMode | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);

/** 统计只数真实响应里的条数；未加载时是 null，面板会显示占位符 */
const counts = computed(() => ({
  incoming: summary.value ? summary.value.incoming.length : null,
  inTransit: summary.value ? summary.value.inTransit.length : null,
  drafts: summary.value ? summary.value.drafts.length : null,
}));

async function handleUnauthorized(error: unknown): Promise<boolean> {
  if (error instanceof ApiError && error.status === 401) {
    await router.replace({ name: 'login', query: { redirect: '/post-office' } });
    return true;
  }
  return false;
}

async function loadSummary(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    summary.value = await api.postOfficeSummary();
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    loadError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

/** 接信状态失败不影响主列表；面板会显示「尚未读取」 */
async function loadReception(): Promise<void> {
  try {
    const profile = await api.profileMe();
    receptionMode.value = profile.receptionMode;
  } catch {
    receptionMode.value = null;
  }
}

function reload(): void {
  void loadSummary();
  void loadReception();
}

onMounted(reload);
</script>

<template>
  <div class="page post-office-page">
    <PageHeader
      eyebrow="POST OFFICE"
      title="你的信，会按距离慢慢抵达"
      description="一封信要走过两座城市之间的距离。这里不会催你回复，也不会显示谁已经读过。"
    >
      <template #actions>
        <RouterLink class="button" :to="{ name: 'compose' }">写一张明信片</RouterLink>
        <p class="post-office-hint">同城最快 12 小时，最远约 5 天；具体时间由服务器计算。</p>
      </template>
    </PageHeader>

    <div class="post-office-workspace">
      <div class="post-office-main">
        <p v-if="isLoading" class="form-status" role="status">正在整理你的信箱…</p>

        <div v-else-if="loadError" class="section-card post-office-error">
          <p class="form-alert" role="alert">{{ loadError }}</p>
          <button class="button button-quiet post-office-retry" type="button" @click="reload">
            重新读取
          </button>
        </div>

        <div v-else-if="summary" class="section-stack">
          <SectionCard
            title="新来信"
            :badge="String(summary.incoming.length)"
            description="已经抵达、属于你的明信片。"
          >
            <div v-if="summary.incoming.length > 0" class="letter-list">
              <EnvelopeCard
                v-for="item in summary.incoming"
                :key="item.id"
                :to="{ name: 'postcard-detail', params: { id: item.id } }"
                status="DELIVERED"
                :title="`${item.senderNickname} 的来信`"
                :meta="[{ label: '抵达', value: formatDateTime(item.deliveredAt), mono: true }]"
                :stamp="{ variant: 'airmail', denomination: '80' }"
                :postmark="{ city: '', at: item.deliveredAt }"
              />
            </div>
            <EmptyState
              v-else
              title="还没有新来信"
              description="当有人寄来的明信片抵达你的城市，它会出现在这里。"
              hint="没有消息时，这里也不会出现示例信件。"
            />
          </SectionCard>

          <SectionCard
            title="正在路上"
            :badge="String(summary.inTransit.length)"
            description="寄出后仍在投递中的信，具体到达时间由服务器按城市距离计算。"
          >
            <div v-if="summary.inTransit.length > 0" class="letter-list">
              <EnvelopeCard
                v-for="item in summary.inTransit"
                :key="item.id"
                :to="{ name: 'postcard-detail', params: { id: item.id } }"
                status="IN_TRANSIT"
                title="一封正在路上的信"
                :meta="[{ label: '预计', value: formatDateTime(item.deliverAt), mono: true }]"
                :stamp="{ variant: 'standard', denomination: '50' }"
              />
            </div>
            <EmptyState
              v-else
              title="没有正在路上的信"
              description="寄出的明信片会经历一段安静的等待，再抵达对方的城市。"
              hint="你仍然可以现在就写一张。"
            />
          </SectionCard>

          <SectionCard
            title="继续写信"
            :badge="String(summary.drafts.length)"
            description="只属于你的未完成内容，不会在寄出前被任何人读到。"
          >
            <div v-if="summary.drafts.length > 0" class="letter-list">
              <EnvelopeCard
                v-for="item in summary.drafts"
                :key="item.id"
                :to="{ name: 'compose', params: { id: item.id } }"
                status="DRAFT"
                title="未完成的草稿"
                :meta="[{ label: '修改', value: formatDateTime(item.updatedAt), mono: true }]"
              />
            </div>
            <EmptyState
              v-else
              title="还没有草稿"
              description="草稿会保存在这里，直到你决定寄出或放弃。"
              hint="写下的内容在寄出前只有你能看到。"
            />
          </SectionCard>
        </div>
      </div>

      <div class="post-office-side">
        <PostOfficeAside
          :incoming="counts.incoming"
          :in-transit="counts.inTransit"
          :drafts="counts.drafts"
          :reception-mode="receptionMode"
        />
      </div>
    </div>

    <p class="archive-entry">
      <RouterLink :to="{ name: 'archive' }">
        查看通信档案
        <span aria-hidden="true">→</span>
      </RouterLink>
    </p>
  </div>
</template>

<style scoped>
.post-office-page {
  max-width: 1080px;
}

.post-office-hint {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}

.archive-entry {
  margin-top: 34px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
  font-family: var(--font-kai);
  font-size: 13px;
}

.archive-entry a {
  display: inline-flex;
  min-height: 32px;
  align-items: center;
  gap: 6px;
  color: var(--indigo);
  text-decoration: underline;
  text-underline-offset: 4px;
}

.post-office-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 264px;
  gap: 44px;
  align-items: start;
}

.post-office-side {
  position: sticky;
  top: 24px;
}

.post-office-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
}

.post-office-retry {
  flex: none;
}

.letter-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 16px;
}

/* 单栏时侧栏落到主栏之后；桌面双栏见上面的 grid */
@media (max-width: 1240px) {
  .post-office-workspace {
    grid-template-columns: minmax(0, 1fr);
    gap: 36px;
  }

  .post-office-side {
    position: static;
  }
}

/* 平板与窄桌面：情境栏折成两列，避免四块面板拉成长长一条 */
@media (min-width: 641px) and (max-width: 1240px) {
  .post-office-side .post-office-aside {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px 32px;
    align-items: start;
  }
}
</style>
