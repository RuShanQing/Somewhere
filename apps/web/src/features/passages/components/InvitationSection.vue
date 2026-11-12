<script setup lang="ts">
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { useInvitations } from '../composables/useInvitations';

const router = useRouter();
const {
  data,
  isLoading,
  loadError,
  actionError,
  busyId,
  load,
  accept,
  decline,
  cancel,
} = useInvitations();

async function acceptInvitation(id: string): Promise<void> {
  const passage = await accept(id);
  if (passage) {
    await router.push({ name: 'passage-detail', params: { id: passage.id } });
  }
}

onMounted(load);
</script>

<template>
  <SectionCard
    title="邀请"
    :badge="String(data.incoming.length + data.outgoing.length)"
    description="邀请只带一个共同主题；来源可以是城市故事或上一程共途，对方接受后才会真正开始。"
  >
    <p v-if="isLoading" class="form-status" role="status">正在整理你的邀请…</p>

    <div v-else-if="loadError" class="invitation-error">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load">重新读取</button>
    </div>

    <template v-else>
      <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>

      <div class="invitation-group">
        <h3>收到的邀请</h3>
        <ul v-if="data.incoming.length > 0" class="passage-grid">
          <li v-for="invitation in data.incoming" :key="invitation.id" class="passage-card">
            <span class="passage-topic">{{ invitation.topic }}</span>
            <span class="passage-meta">来自 {{ invitation.counterpart.nickname }}</span>
            <span class="passage-hint">
              <template v-if="invitation.source === 'ENCOUNTER'">
                来自相遇
              </template>
              <template v-else-if="invitation.previousPassage">
                续自：{{ invitation.previousPassage.topic }}
              </template>
              <template v-else>
                故事：{{ invitation.story?.title ?? '原故事已不可见' }}
              </template>
            </span>
            <span class="passage-hint">
              收到于 {{ formatDateTime(invitation.createdAt) }} ·
              {{ formatDateTime(invitation.expiresAt) }} 前有效
            </span>
            <div class="form-actions story-actions">
              <button
                class="button"
                type="button"
                :disabled="busyId === invitation.id"
                @click="acceptInvitation(invitation.id)"
              >
                接受并开始
              </button>
              <button
                class="button button-quiet"
                type="button"
                :disabled="busyId === invitation.id"
                @click="decline(invitation.id)"
              >
                拒绝
              </button>
            </div>
          </li>
        </ul>
        <EmptyState
          v-else
          title="还没有收到的邀请"
          description="当一位读者从你的城市故事，或一位共途对方从上一程发出邀请，它会出现在这里。"
          hint="接受前，共途不会开始，也不会有新的信件。"
        />
      </div>

      <div class="invitation-group">
        <h3>我发出的邀请</h3>
        <ul v-if="data.outgoing.length > 0" class="passage-grid">
          <li v-for="invitation in data.outgoing" :key="invitation.id" class="passage-card">
            <span class="passage-topic">{{ invitation.topic }}</span>
            <span class="passage-meta">发给 {{ invitation.counterpart.nickname }}</span>
            <span class="passage-hint">
              <template v-if="invitation.source === 'ENCOUNTER'">
                来自相遇
              </template>
              <template v-else-if="invitation.previousPassage">
                续自：{{ invitation.previousPassage.topic }}
              </template>
              <template v-else>
                故事：{{ invitation.story?.title ?? '原故事已不可见' }}
              </template>
            </span>
            <span class="passage-hint">
              等待对方回应 · {{ formatDateTime(invitation.expiresAt) }} 前有效
            </span>
            <div class="form-actions story-actions">
              <button
                class="button button-quiet"
                type="button"
                :disabled="busyId === invitation.id"
                @click="cancel(invitation.id)"
              >
                取消邀请
              </button>
            </div>
          </li>
        </ul>
        <EmptyState
          v-else
          title="还没有发出的邀请"
          description="从一篇已审核的城市故事，或从一段已完成/已归档的共途发出邀请，等对方决定是否开始。"
          hint="不要催促回应；邀请会自然过期。"
        />
      </div>
    </template>
  </SectionCard>
</template>

<style scoped>
/* ---- 邀请 ---- */
.invitation-group {
  display: grid;
  gap: 12px;
  margin-top: 18px;
}

.invitation-group h3 {
  font-size: 1rem;
}

.invitation-error {
  display: grid;
  gap: 12px;
  justify-items: start;
}
</style>
