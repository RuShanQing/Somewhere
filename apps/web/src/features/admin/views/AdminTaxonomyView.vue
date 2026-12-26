<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import {
  api,
  ApiError,
  type AdminTaxonomyItem,
  type TaxonomyKind,
} from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { toFriendlyAdminMessage } from '../admin-messages';

const items = ref<AdminTaxonomyItem[]>([]);
const kindFilter = ref<'ALL' | TaxonomyKind>('ALL');
const statusFilter = ref<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const actionError = ref<string | null>(null);
const actionSuccess = ref<string | null>(null);
const isCreating = ref(false);
const pendingId = ref<string | null>(null);

const createForm = reactive<{
  kind: TaxonomyKind;
  code: string;
  label: string;
  sortOrder: string | number;
}>({
  kind: 'TOPIC',
  code: '',
  label: '',
  sortOrder: '',
});

const editingId = ref<string | null>(null);
const editLabel = ref('');
const editSortOrder = ref<string | number>('');

let loadToken = 0;

function kindLabel(kind: TaxonomyKind): string {
  return kind === 'LANGUAGE' ? '语言' : '兴趣话题';
}

function toTaxonomyErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'NOT_FOUND') {
      return '没有找到这个词条，可能已被调整，请刷新后重试。';
    }
    if (error.code === 'FORBIDDEN') {
      return '没有权限执行词表变更操作。';
    }
    if (error.code === 'VALIDATION_ERROR') {
      const details = error.details ?? [];
      if (details.includes('code:format')) {
        return '语言代码需符合 BCP 47 小写格式（如 sv、zh-hant）。';
      }
      if (details.includes('code:length') || details.includes('code:invalid')) {
        return '稳定代码需为 1–32 个有效字符，且不能包含控制字符。';
      }
      if (details.includes('label:length') || details.includes('label:invalid')) {
        return '展示标签需为 1–40 个有效字符，且不能包含控制字符。';
      }
      if (details.includes('sortOrder:range') || details.includes('sortOrder:type')) {
        return '排序权重需要是 0–10000 之间的整数。';
      }
      if (details.includes('body:empty')) {
        return '请至少修改一项词条字段后再保存。';
      }
    }
  }
  return toFriendlyAdminMessage(error);
}

function parseOptionalSortOrder(raw: string | number): number | undefined | null {
  const trimmed = String(raw).trim();
  if (trimmed === '') {
    return undefined;
  }
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 10000) {
    return null;
  }
  return parsed;
}

function onFilterChange(): void {
  cancelEdit();
  void load();
}

async function load(): Promise<void> {
  const token = ++loadToken;
  isLoading.value = true;
  loadError.value = null;
  try {
    const result = await api.adminTaxonomy({
      ...(kindFilter.value === 'ALL' ? {} : { kind: kindFilter.value }),
      ...(statusFilter.value === 'ALL'
        ? {}
        : { isActive: statusFilter.value === 'ACTIVE' }),
    });
    if (token !== loadToken) {
      return;
    }
    items.value = result.items;
  } catch (error) {
    if (token === loadToken) {
      actionSuccess.value = null;
      loadError.value = toTaxonomyErrorMessage(error);
    }
  } finally {
    if (token === loadToken) {
      isLoading.value = false;
    }
  }
}

async function createItem(): Promise<void> {
  if (isCreating.value) {
    return;
  }
  actionError.value = null;
  actionSuccess.value = null;
  const code = createForm.code.trim();
  const label = createForm.label.trim();
  if (!code || !label) {
    actionError.value = '请填写词条代码与展示标签。';
    return;
  }
  const sortOrder = parseOptionalSortOrder(createForm.sortOrder);
  if (sortOrder === null) {
    actionError.value = '排序权重需要是 0–10000 之间的整数。';
    return;
  }

  isCreating.value = true;
  try {
    const created = await api.createAdminTaxonomy({
      kind: createForm.kind,
      code,
      label,
      ...(sortOrder === undefined ? {} : { sortOrder }),
    });
    createForm.code = '';
    createForm.label = '';
    createForm.sortOrder = '';
    actionSuccess.value = `已新增${kindLabel(created.kind)}「${created.label}」，并写入词表审计。`;
    await load();
  } catch (error) {
    actionError.value = toTaxonomyErrorMessage(error);
  } finally {
    isCreating.value = false;
  }
}

function startEdit(item: AdminTaxonomyItem): void {
  editingId.value = item.id;
  editLabel.value = item.label;
  editSortOrder.value = String(item.sortOrder);
  actionError.value = null;
  actionSuccess.value = null;
}

function cancelEdit(): void {
  editingId.value = null;
  editLabel.value = '';
  editSortOrder.value = '';
}

async function saveEdit(item: AdminTaxonomyItem): Promise<void> {
  if (pendingId.value) {
    return;
  }
  actionError.value = null;
  actionSuccess.value = null;
  const label = editLabel.value.trim();
  if (!label) {
    actionError.value = '展示标签不能为空。';
    return;
  }
  const sortOrder = parseOptionalSortOrder(editSortOrder.value);
  if (sortOrder === null || sortOrder === undefined) {
    actionError.value = '排序权重需要是 0–10000 之间的整数。';
    return;
  }
  if (label === item.label && sortOrder === item.sortOrder) {
    editingId.value = null;
    actionSuccess.value = `「${item.label}」未检测到字段变更，未写入新审计记录。`;
    return;
  }

  pendingId.value = item.id;
  try {
    const updated = await api.updateAdminTaxonomy(item.id, { label, sortOrder });
    editingId.value = null;
    actionSuccess.value = `已更新「${updated.label}」，变更已同步至词表审计。`;
    await load();
  } catch (error) {
    actionError.value = toTaxonomyErrorMessage(error);
  } finally {
    pendingId.value = null;
  }
}

async function toggleActive(item: AdminTaxonomyItem): Promise<void> {
  if (pendingId.value) {
    return;
  }
  actionError.value = null;
  actionSuccess.value = null;
  pendingId.value = item.id;
  const nextActive = !item.isActive;
  try {
    const updated = await api.updateAdminTaxonomy(item.id, { isActive: nextActive });
    actionSuccess.value = nextActive
      ? `已重新启用「${updated.label}」。`
      : `已软停用「${updated.label}」，历史用户偏好仍保留回显。`;
    await load();
  } catch (error) {
    actionError.value = toTaxonomyErrorMessage(error);
  } finally {
    pendingId.value = null;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <div class="page">
    <PageHeader
      title="词表配置"
      description="动态维护平台兴趣话题与语言词表：支持新增、修改标签/排序与软停用（不物理删除，老用户历史偏好平滑兼容）；全部变更同步写入不可篡改审计。"
    />

    <SectionCard title="新增词条">
      <form class="filter-row" novalidate @submit.prevent="createItem">
        <div class="form-field">
          <label for="taxonomy-new-kind">类别</label>
          <select id="taxonomy-new-kind" v-model="createForm.kind">
            <option value="TOPIC">兴趣话题</option>
            <option value="LANGUAGE">语言</option>
          </select>
        </div>
        <div class="form-field">
          <label for="taxonomy-new-code">稳定代码</label>
          <input
            id="taxonomy-new-code"
            v-model="createForm.code"
            type="text"
            maxlength="32"
            autocomplete="off"
            placeholder="如：胶片 或 sv"
          />
        </div>
        <div class="form-field">
          <label for="taxonomy-new-label">展示标签</label>
          <input
            id="taxonomy-new-label"
            v-model="createForm.label"
            type="text"
            maxlength="40"
            autocomplete="off"
            placeholder="如：胶片 或 瑞典语 (sv)"
          />
        </div>
        <div class="form-field">
          <label for="taxonomy-new-sort">排序权重（可选）</label>
          <input
            id="taxonomy-new-sort"
            v-model="createForm.sortOrder"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            maxlength="5"
            placeholder="默认末尾"
          />
        </div>
        <div class="form-actions">
          <Button type="submit" :disabled="isCreating">
            {{ isCreating ? '正在新增…' : '新增词条' }}
          </Button>
        </div>
      </form>
    </SectionCard>

    <div class="filter-row mt-5">
      <div class="form-field">
        <label for="taxonomy-filter-kind">筛选类别</label>
        <select id="taxonomy-filter-kind" v-model="kindFilter" @change="onFilterChange">
          <option value="ALL">全部类别</option>
          <option value="TOPIC">兴趣话题</option>
          <option value="LANGUAGE">语言</option>
        </select>
      </div>
      <div class="form-field">
        <label for="taxonomy-filter-status">启用状态</label>
        <select id="taxonomy-filter-status" v-model="statusFilter" @change="onFilterChange">
          <option value="ALL">全部状态</option>
          <option value="ACTIVE">仅看启用中</option>
          <option value="INACTIVE">仅看已停用</option>
        </select>
      </div>
      <Button variant="quiet" type="button" :disabled="isLoading" @click="load">
        刷新列表
      </Button>
    </div>

    <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>
    <p v-if="actionSuccess" class="form-success" role="status">{{ actionSuccess }}</p>

    <p v-if="isLoading" class="form-status" role="status">正在读取词表…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <Button variant="quiet" size="sm" type="button" @click="load">重新读取</Button>
    </div>

    <SectionCard v-else :title="`词表条目（${items.length}）`">
      <EmptyState
        v-if="items.length === 0"
        title="没有符合条件的词条"
        description="调整筛选条件，或使用上方表单新增兴趣话题与语言词条。"
      />
      <ul v-else class="admin-queue">
        <li v-for="item in items" :key="item.id" class="admin-queue-item">
          <p class="admin-queue-title">
            <Badge>{{ kindLabel(item.kind) }}</Badge>
            <Badge>{{ item.isActive ? '启用中' : '已停用' }}</Badge>
            {{ item.label }}
            <span class="mono">（{{ item.code }}）</span>
          </p>
          <p class="admin-queue-meta">
            排序 {{ item.sortOrder }} · 更新于 {{ formatDateTime(item.updatedAt) }} · ID {{ item.id }}
          </p>

          <form
            v-if="editingId === item.id"
            class="filter-row"
            novalidate
            @submit.prevent="saveEdit(item)"
          >
            <div class="form-field">
              <label :for="`taxonomy-edit-label-${item.id}`">展示标签</label>
              <input
                :id="`taxonomy-edit-label-${item.id}`"
                v-model="editLabel"
                type="text"
                maxlength="40"
              />
            </div>
            <div class="form-field">
              <label :for="`taxonomy-edit-sort-${item.id}`">排序权重</label>
              <input
                :id="`taxonomy-edit-sort-${item.id}`"
                v-model="editSortOrder"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                maxlength="5"
              />
            </div>
            <div class="form-actions">
              <Button size="sm" type="submit" :disabled="pendingId !== null">
                {{ pendingId === item.id ? '正在保存…' : '保存修改' }}
              </Button>
              <Button
                variant="quiet"
                size="sm"
                type="button"
                :disabled="pendingId !== null"
                @click="cancelEdit"
              >
                取消
              </Button>
            </div>
          </form>

          <div v-else class="form-actions mt-2">
            <Button
              variant="quiet"
              size="sm"
              type="button"
              :disabled="pendingId !== null"
              @click="startEdit(item)"
            >
              编辑
            </Button>
            <Button
              variant="quiet"
              size="sm"
              type="button"
              :disabled="pendingId !== null"
              @click="toggleActive(item)"
            >
              {{ item.isActive ? '软停用' : '重新启用' }}
            </Button>
          </div>
        </li>
      </ul>
    </SectionCard>
  </div>
</template>
