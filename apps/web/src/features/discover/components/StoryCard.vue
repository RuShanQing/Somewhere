<script setup lang="ts">
import type { PublicStoryItem } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';
import { Badge } from '../../../shared/ui/badge';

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
      <Badge variant="pill" class="status-pill">已审核</Badge>
    </div>
    <p class="story-excerpt">{{ story.excerpt }}</p>
    <ul v-if="story.topicTags.length > 0" class="tag-list" aria-label="主题标签">
      <li v-for="tag in story.topicTags" :key="tag" class="tag">{{ tag }}</li>
    </ul>
  </li>
</template>
