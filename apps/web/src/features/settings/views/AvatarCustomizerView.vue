<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError, type AvatarCatalog, type Profile } from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import { ACCENT_HEX, defaultAvatarFor, type AvatarComposition } from '../../../shared/avatar/avatar';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';

const SLOT_LABELS: Record<string, string> = {
  face: '脸型',
  eyes: '眼睛',
  brows: '眉毛',
  mouth: '嘴型',
  hair: '发型',
  accessory: '配饰',
  top: '上衣',
  background: '背景',
};

const PART_LABELS: Record<string, string> = {
  'face-round': '圆润', 'face-oval': '椭圆', 'face-square': '方圆',
  'eyes-dot': '圆点', 'eyes-wide': '大眼', 'eyes-happy': '弯弯',
  'brows-soft': '柔和', 'brows-bold': '浓眉',
  'mouth-smile': '微笑', 'mouth-open': '开朗', 'mouth-calm': '平静',
  'hair-short': '短发', 'hair-bob': '波波', 'hair-curly': '卷发', 'hair-bun': '丸子',
  none: '无', 'acc-glasses': '眼镜', 'acc-beanie': '帽子', 'acc-earring': '耳环',
  'top-tee': 'T恤', 'top-hoodie': '卫衣', 'top-collar': '衬衫',
  'bg-plain': '纯净', 'bg-dots': '圆点', 'bg-arc': '弧线',
};

const COLOR_LABELS: Record<string, string> = {
  orange: '橙', blue: '电光蓝', yellow: '柠檬黄', none: '无',
};

const router = useRouter();
const catalog = ref<AvatarCatalog | null>(null);
const profile = ref<Profile | null>(null);
const parts = reactive<Record<string, string>>({});
const colors = reactive<Record<string, number>>({});
const isLoading = ref(true);
const isSaving = ref(false);
const loadError = ref<string | null>(null);
const saveError = ref<string | null>(null);
const savedMessage = ref<string | null>(null);

const userId = computed(() => profile.value?.userId ?? '');
const working = computed<AvatarComposition>(() => ({
  version: catalog.value?.version ?? 1,
  parts: { ...parts },
  colors: { ...colors },
}));

function applyComposition(composition: AvatarComposition): void {
  for (const slot of Object.keys(composition.parts)) {
    parts[slot] = composition.parts[slot] ?? '';
  }
  for (const slot of Object.keys(composition.colors)) {
    colors[slot] = composition.colors[slot] ?? 3;
  }
}

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    const [catalogData, profileData] = await Promise.all([api.avatarCatalog(), api.profileMe()]);
    catalog.value = catalogData;
    profile.value = profileData;
    applyComposition(profileData.avatar ?? defaultAvatarFor(profileData.userId));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await router.replace({ name: 'login', query: { redirect: '/settings/avatar' } });
      return;
    }
    loadError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

function selectPart(slot: string, partId: string): void {
  parts[slot] = partId;
  savedMessage.value = null;
}

function selectColor(slot: string, index: number): void {
  colors[slot] = index;
  savedMessage.value = null;
}

async function save(): Promise<void> {
  if (isSaving.value) {
    return;
  }
  isSaving.value = true;
  saveError.value = null;
  savedMessage.value = null;
  try {
    profile.value = await api.updateProfile({ avatar: working.value });
    savedMessage.value = '已保存。你的新形象会在各处一致显示。';
  } catch (error) {
    saveError.value = toFriendlyAuthMessage(error);
  } finally {
    isSaving.value = false;
  }
}

async function reset(): Promise<void> {
  if (isSaving.value) {
    return;
  }
  isSaving.value = true;
  saveError.value = null;
  savedMessage.value = null;
  try {
    profile.value = await api.updateProfile({ avatar: null });
    applyComposition(defaultAvatarFor(profile.value.userId));
    savedMessage.value = '已恢复默认头像。';
  } catch (error) {
    saveError.value = toFriendlyAuthMessage(error);
  } finally {
    isSaving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="设置 · 定制头像"
      title="组合你的形象"
      description="黑白灰为主体，橙、电光蓝、柠檬黄作点缀。所有部件都经过审核，任意组合都可用。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在读取部件目录…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load">重新读取</button>
    </div>

    <template v-else-if="catalog && profile">
      <section class="section-card avatar-preview-card">
        <UserAvatar :user-id="userId" :avatar="working" :size="120" label="头像预览" />
        <div class="avatar-actions">
          <button class="button" type="button" :disabled="isSaving" @click="save">
            {{ isSaving ? '正在保存…' : '保存头像' }}
          </button>
          <button class="button button-quiet" type="button" :disabled="isSaving" @click="reset">
            恢复默认
          </button>
        </div>
        <p v-if="saveError" class="form-alert" role="alert">{{ saveError }}</p>
        <p v-if="savedMessage" class="form-success" role="status">{{ savedMessage }}</p>
      </section>

      <section
        v-for="slot in catalog.slots"
        :key="slot.slot"
        class="section-card avatar-slot"
        :aria-labelledby="`slot-${slot.slot}`"
      >
        <h2 :id="`slot-${slot.slot}`">{{ SLOT_LABELS[slot.slot] ?? slot.slot }}</h2>
        <div class="avatar-options" role="group" :aria-label="SLOT_LABELS[slot.slot] ?? slot.slot">
          <button
            v-for="partId in slot.parts"
            :key="partId"
            type="button"
            class="avatar-option"
            :aria-pressed="parts[slot.slot] === partId"
            @click="selectPart(slot.slot, partId)"
          >
            {{ PART_LABELS[partId] ?? partId }}
          </button>
        </div>

        <div v-if="catalog.palettes.some((p) => p.slot === slot.slot)" class="avatar-colors">
          <button
            v-for="(color, index) in catalog.palettes.find((p) => p.slot === slot.slot)!.colors"
            :key="color"
            type="button"
            class="avatar-swatch"
            :style="{ backgroundColor: ACCENT_HEX[color] }"
            :aria-pressed="colors[slot.slot] === index"
            :aria-label="`点缀色：${COLOR_LABELS[color] ?? color}`"
            @click="selectColor(slot.slot, index)"
          />
        </div>
      </section>

      <p class="field-hint">
        <RouterLink to="/settings">返回设置</RouterLink>
      </p>
    </template>
  </div>
</template>

<style scoped>
.avatar-preview-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.avatar-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}
.avatar-slot h2 {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 600;
}
.avatar-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.avatar-option {
  padding: 7px 12px;
  border: 1px solid var(--line);
  border-radius: 2px;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
}
.avatar-option[aria-pressed='true'] {
  border-color: var(--ink);
  border-left-width: 3px;
  font-weight: 600;
}
.avatar-colors {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.avatar-swatch {
  width: 26px;
  height: 26px;
  border: 1px solid var(--line);
  border-radius: 50%;
  cursor: pointer;
  padding: 0;
}
.avatar-swatch[aria-pressed='true'] {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}
</style>