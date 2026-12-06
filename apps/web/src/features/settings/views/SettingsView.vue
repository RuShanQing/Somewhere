<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  api,
  ApiError,
  type AuthUser,
  type BlockedUser,
  type CitySummary,
  type Profile,
  type ReceptionMode,
} from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import { formatDateTime } from '../../../shared/format/postcard';
import { RECEPTION_OPTIONS } from '../../../shared/profile/reception';
import { MAX_BIO_LENGTH } from '../../../shared/profile/topics';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';
import { Button } from '../../../shared/ui/button';
import EncounterPreferencesForm from '../components/EncounterPreferencesForm.vue';
import SettingsMyReportsCard from '../components/SettingsMyReportsCard.vue';
import SettingsUserIdCard from '../components/SettingsUserIdCard.vue';
import { useUserAuthStore } from '../../../shared/stores/user-auth';

interface SettingsForm {
  nickname: string;
  bio: string;
  cityId: string;
  receptionMode: ReceptionMode;
}

const auth = useUserAuthStore();
const router = useRouter();

const form = reactive<SettingsForm>({ nickname: '', bio: '', cityId: '', receptionMode: 'OPEN' });
const bioLength = computed(() => Array.from(form.bio.trim()).length);
const profile = ref<Profile | null>(null);
const cities = ref<CitySummary[]>([]);
const isLoading = ref(true);
const isSaving = ref(false);
const loadError = ref<string | null>(null);
const saveError = ref<string | null>(null);
const savedMessage = ref<string | null>(null);
const blockedUsers = ref<BlockedUser[]>([]);
const unblockPendingId = ref<string | null>(null);
const blockError = ref<string | null>(null);
const blockNotice = ref<string | null>(null);

const account = ref<AuthUser | null>(null);
const passwordForm = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' });
const passwordError = ref<string | null>(null);
const passwordNotice = ref<string | null>(null);
const isChangingPassword = ref(false);
const verificationError = ref<string | null>(null);
const verificationNotice = ref<string | null>(null);
const isSendingVerification = ref(false);

const cityHint = computed(() =>
  form.cityId
    ? '只使用城市中心点计算距离，不保存住址或实时位置。'
    : '可以暂时不设置城市；寄信前需要补充。',
);

async function handleUnauthorized(error: unknown): Promise<boolean> {
  if (error instanceof ApiError && error.status === 401) {
    await router.replace({ name: 'login', query: { redirect: '/settings' } });
    return true;
  }
  return false;
}

async function loadSettings(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    const [currentProfile, cityList, blocked, me] = await Promise.all([
      api.profileMe(),
      api.cities(),
      api.blockedUsers(),
      api.me(),
    ]);
    profile.value = currentProfile;
    cities.value = cityList;
    blockedUsers.value = blocked.items;
    account.value = me;
    form.nickname = currentProfile.nickname;
    form.bio = currentProfile.bio ?? '';
    form.cityId = currentProfile.city?.id ?? '';
    form.receptionMode = currentProfile.receptionMode;
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    loadError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function saveSettings(): Promise<void> {
  if (isSaving.value) {
    return;
  }
  saveError.value = null;
  savedMessage.value = null;

  const nickname = form.nickname.trim();
  if (nickname.length < 1 || nickname.length > 32) {
    saveError.value = '昵称需要 1–32 个字符。';
    return;
  }
  const bio = form.bio.trim();
  if (Array.from(bio).length > MAX_BIO_LENGTH) {
    saveError.value = `个人简介最多 ${MAX_BIO_LENGTH} 个字符。`;
    return;
  }

  isSaving.value = true;
  try {
    const updated = await api.updateProfile({
      nickname,
      bio: bio === '' ? null : bio,
      cityId: form.cityId === '' ? null : form.cityId,
      receptionMode: form.receptionMode,
    });
    profile.value = updated;
    form.nickname = updated.nickname;
    form.bio = updated.bio ?? '';
    form.cityId = updated.city?.id ?? '';
    form.receptionMode = updated.receptionMode;
    auth.setNickname(updated.nickname);
    savedMessage.value = '已保存。下次抵达这里时，它还会在。';
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    saveError.value = toFriendlyAuthMessage(error);
  } finally {
    isSaving.value = false;
  }
}

async function unblock(userId: string): Promise<void> {
  if (unblockPendingId.value) {
    return;
  }
  unblockPendingId.value = userId;
  blockError.value = null;
  blockNotice.value = null;
  try {
    await api.unblockUser(userId);
    blockedUsers.value = blockedUsers.value.filter((item) => item.userId !== userId);
    blockNotice.value = '已解除封锁。新的通信可以按原有许可恢复。';
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    blockError.value = toFriendlyAuthMessage(error);
  } finally {
    unblockPendingId.value = null;
  }
}

async function changePassword(): Promise<void> {
  if (isChangingPassword.value) {
    return;
  }
  passwordError.value = null;
  passwordNotice.value = null;

  if (passwordForm.currentPassword.length === 0) {
    passwordError.value = '请填写当前密码。';
    return;
  }
  const length = Array.from(passwordForm.newPassword).length;
  if (length < 12 || length > 256) {
    passwordError.value = '新密码需要 12–256 个字符。';
    return;
  }
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    passwordError.value = '两次输入的新密码不一致。';
    return;
  }

  isChangingPassword.value = true;
  try {
    await api.changePassword({
      currentPassword: passwordForm.currentPassword,
      newPassword: passwordForm.newPassword,
    });
    passwordForm.currentPassword = '';
    passwordForm.newPassword = '';
    passwordForm.confirmPassword = '';
    passwordNotice.value = '密码已更新。其他设备上的会话已退出，当前设备保持登录。';
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    passwordError.value = toFriendlyAuthMessage(error);
  } finally {
    isChangingPassword.value = false;
  }
}

async function sendVerification(): Promise<void> {
  if (isSendingVerification.value) {
    return;
  }
  verificationError.value = null;
  verificationNotice.value = null;
  isSendingVerification.value = true;
  try {
    const result = await api.sendEmailVerification();
    verificationNotice.value = result.message;
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    verificationError.value = toFriendlyAuthMessage(error);
  } finally {
    isSendingVerification.value = false;
  }
}

onMounted(loadSettings);
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="设置"
      title="让别人知道怎样找到你"
      description="这里只收集城市级信息。你的邮箱不会展示给其他用户，城市也不会精确到住址。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在读取你的资料…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <Button variant="quiet" type="button" @click="loadSettings">重新读取</Button>
    </div>

    <form v-else class="section-card flex flex-col gap-[22px]" novalidate @submit.prevent="saveSettings">
      <div class="flex items-center gap-3.5 border-b border-line pb-[18px]">
        <UserAvatar
          v-if="profile"
          :user-id="profile.userId"
          :avatar="profile.avatar"
          :size="56"
          label="你的头像"
        />
        <div class="min-w-0 flex-1">
          <strong>定制头像</strong>
          <p class="field-hint">组合一个属于你的形象，会在各处一致显示。</p>
        </div>
        <Button as-child variant="quiet">
          <RouterLink to="/settings/avatar">去定制</RouterLink>
        </Button>
      </div>
      <div class="form-field">
        <label for="settings-nickname">昵称</label>
        <input
          id="settings-nickname"
          v-model="form.nickname"
          type="text"
          name="nickname"
          autocomplete="nickname"
          maxlength="32"
          required
        />
        <p class="field-hint">1–32 个字符，会显示在你写下的内容旁。</p>
      </div>

      <div class="form-field">
        <label for="settings-city">城市</label>
        <select id="settings-city" v-model="form.cityId" name="city">
          <option value="">不设置城市</option>
          <option v-for="city in cities" :key="city.id" :value="city.id">
            {{ city.name }} · {{ city.countryCode }}
          </option>
        </select>
        <p class="field-hint">{{ cityHint }}</p>
      </div>

      <div class="form-field">
        <label for="settings-bio">个人简介（可选）</label>
        <textarea
          id="settings-bio"
          v-model="form.bio"
          name="bio"
          rows="3"
          :aria-invalid="bioLength > MAX_BIO_LENGTH"
          placeholder="写几句近况、正在读的书，或者想和远方朋友聊的话题…"
        ></textarea>
        <p class="compose-foot">
          <span class="field-hint">最多 {{ MAX_BIO_LENGTH }} 个字符，留空可清除简介。</span>
          <span class="character-count" :class="{ 'character-count-over': bioLength > MAX_BIO_LENGTH }">
            {{ bioLength }} / {{ MAX_BIO_LENGTH }}
          </span>
        </p>
      </div>

      <fieldset class="m-0 border-none p-0">
        <legend class="p-0 text-[13px] font-semibold tracking-[0.02em]">接信状态</legend>
        <p class="field-hint mt-1 mb-3">这只影响新的陌生人通信，不会清除已经发生的共途或记忆。</p>
        <div class="flex flex-col gap-2">
          <label
            v-for="option in RECEPTION_OPTIONS"
            :key="option.value"
            class="radio-option flex cursor-pointer gap-2.5 rounded-none border-0 border-b border-line border-l-2 border-l-transparent bg-transparent px-2.5 py-[11px] transition-colors duration-120 hover:border-l-line-strong has-[:checked]:border-l-ink"
          >
            <input v-model="form.receptionMode" class="mt-[5px]" type="radio" name="receptionMode" :value="option.value" />
            <span class="flex flex-col gap-0.5">
              <strong>{{ option.label }}</strong>
              <span class="text-[13px] text-muted">{{ option.hint }}</span>
            </span>
          </label>
        </div>
      </fieldset>

      <p v-if="saveError" class="form-alert" role="alert">{{ saveError }}</p>
      <p v-if="savedMessage" class="form-success" role="status">{{ savedMessage }}</p>

      <div class="form-actions">
        <Button type="submit" :disabled="isSaving">
          {{ isSaving ? '正在保存…' : '保存设置' }}
        </Button>
        <span v-if="profile" class="field-hint">当前昵称：{{ profile.nickname }}</span>
      </div>
    </form>

    <SettingsUserIdCard
      v-if="!isLoading && !loadError && account"
      :user-id="account.id"
    />

    <section
      v-if="!isLoading && !loadError"
      class="section-card"
      aria-labelledby="settings-password-title"
    >
      <h2 id="settings-password-title">修改密码</h2>
      <p class="field-hint">修改成功后，其他设备上的会话会立即退出，当前设备保持登录。</p>

      <form
        id="settings-password-form"
        class="mt-3.5 flex flex-col gap-[18px]"
        novalidate
        @submit.prevent="changePassword"
      >
        <div class="form-field">
          <label for="settings-current-password">当前密码</label>
          <input
            id="settings-current-password"
            v-model="passwordForm.currentPassword"
            type="password"
            name="currentPassword"
            autocomplete="current-password"
            required
            maxlength="256"
          />
        </div>
        <div class="form-field">
          <label for="settings-new-password">新密码</label>
          <input
            id="settings-new-password"
            v-model="passwordForm.newPassword"
            type="password"
            name="newPassword"
            autocomplete="new-password"
            required
            minlength="12"
            maxlength="256"
            aria-describedby="settings-new-password-hint"
          />
          <p id="settings-new-password-hint" class="field-hint">12–256 个字符，建议用一句只有你知道的话。</p>
        </div>
        <div class="form-field">
          <label for="settings-confirm-password">再输入一次新密码</label>
          <input
            id="settings-confirm-password"
            v-model="passwordForm.confirmPassword"
            type="password"
            name="confirmPassword"
            autocomplete="new-password"
            required
            maxlength="256"
          />
        </div>

        <p v-if="passwordError" class="form-alert" role="alert">{{ passwordError }}</p>
        <p v-if="passwordNotice" class="form-success" role="status">{{ passwordNotice }}</p>

        <div class="form-actions">
          <Button type="submit" :disabled="isChangingPassword">
            {{ isChangingPassword ? '正在更新…' : '更新密码' }}
          </Button>
        </div>
      </form>
    </section>

    <section
      v-if="!isLoading && !loadError && account"
      id="settings-email-verification"
      class="section-card"
      aria-labelledby="settings-email-title"
    >
      <h2 id="settings-email-title">邮箱验证</h2>
      <p class="field-hint">邮箱只用于登录与账号安全通知，不会展示给其他用户。</p>

      <div class="mt-3.5 flex flex-wrap items-center justify-between gap-3">
        <div class="grid min-w-0 gap-0.5">
          <strong class="break-all">{{ account.email }}</strong>
          <span class="field-hint">{{ account.emailVerified ? '已验证' : '未验证' }}</span>
        </div>
        <Button
          v-if="!account.emailVerified"
          id="settings-send-verification"
          variant="quiet"
          type="button"
          :disabled="isSendingVerification"
          @click="sendVerification"
        >
          {{ isSendingVerification ? '正在寄送…' : '发送验证邮件' }}
        </Button>
      </div>

      <p v-if="verificationError" class="form-alert" role="alert">{{ verificationError }}</p>
      <p v-if="verificationNotice" class="form-success" role="status">{{ verificationNotice }}</p>
    </section>

    <section
      v-if="!isLoading && !loadError"
      class="section-card safety-actions"
      aria-labelledby="settings-blocked-title"
    >
      <h2 id="settings-blocked-title">已封锁的用户</h2>
      <p class="field-hint">
        封锁会停止双方新的通信，但不会删除已经送达的信件或共同经历。解除后，新的通信可以按原有许可恢复。
      </p>

      <p v-if="blockNotice" class="form-success" role="status">{{ blockNotice }}</p>
      <p v-if="blockError" class="form-alert" role="alert">{{ blockError }}</p>

      <ul v-if="blockedUsers.length > 0" class="mt-3.5 grid gap-2.5">
        <li
          v-for="user in blockedUsers"
          :key="user.userId"
          class="blocked-user-item flex items-center justify-between gap-3 rounded-xs border border-line p-[12px_14px] max-[560px]:flex-col max-[560px]:items-start"
        >
          <div class="grid min-w-0 gap-0.5">
            <strong>{{ user.nickname }}</strong>
            <span class="field-hint">封锁于 {{ formatDateTime(user.blockedAt) }}</span>
          </div>
          <Button
            variant="quiet"
            type="button"
            :disabled="unblockPendingId === user.userId"
            @click="unblock(user.userId)"
          >
            {{ unblockPendingId === user.userId ? '正在解除…' : '解除封锁' }}
          </Button>
        </li>
      </ul>

      <p v-else class="empty-description">还没有封锁任何用户。</p>
    </section>

    <SettingsMyReportsCard v-if="!isLoading && !loadError" />

    <EncounterPreferencesForm v-if="!isLoading && !loadError" />
  </div>
</template>
