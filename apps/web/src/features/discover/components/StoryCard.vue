<script setup lang="ts">
import type { PublicStoryItem } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';

defineProps<{ story: PublicStoryItem }>();
</script>

<template>
  <li class="story-card">
    <div class="story-card-head">
      <UserAvatar :user-id="story.id" :avatar="story.authorAvatar" :size="40" label="作者头像" />
      <div>
        <h2 class="story-card-title">
          <RouterLink :to="{ name: 'story-detail', params: { id: story.id } }">
            {{ story.title }}
          </RouterLink>
        </h2>
        <p class="story-meta">
          {{ story.city.name }} · {{ story.authorNickname }} · {{ formatDateTime(story.publishedAt) }}
        </p>
      </div>
    </div>
    <p class="story-excerpt">{{ story.excerpt }}</p>
    <div class="mt-3 flex flex-wrap items-center gap-3">
      <ul v-if="story.topicTags.length > 0" class="tag-list m-0" aria-label="主题标签">
        <li v-for="tag in story.topicTags" :key="tag" class="tag">{{ tag }}</li>
      </ul>
      <RouterLink class="delivery-link" :to="{ name: 'story-detail', params: { id: story.id } }">
        阅读全文 <span aria-hidden="true">→</span>
      </RouterLink>
    </div>
  </li>
</template>
