<script setup lang="ts">
import { reactive, ref } from 'vue';
import { api, ApiError, type CitySummary, type DeliveryPreview } from '../../../shared/api/client';
import DeliveryRoute from '../../../shared/ui/DeliveryRoute.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';

defineProps<{ cities?: CitySummary[]; citiesLoading?: boolean; citiesError?: boolean }>();
const emit = defineEmits<{ (e: 'retry-cities'): void }>();

const FIELDS = [
  { key: 'origin', label: '寄出城市' },
  { key: 'destination', label: '到达城市' },
] as const;

const choice = reactive({ origin: '', destination: '' });
const result = ref<DeliveryPreview | null>(null);
const isLoading = ref(false);
const errorMessage = ref('');
let requestSequence = 0;

/** 作废所有在途请求并清空展示态：改选、互换、重置与缺参提交共用。 */
function clearPreview(): void {
  requestSequence += 1;
  isLoading.value = false;
  result.value = null;
  errorMessage.value = '';
}

async function calculate(): Promise<void> {
  if (!choice.origin || !choice.destination) {
    clearPreview();
    errorMessage.value = '请先选择两座城市';
    return;
  }
  const sequence = ++requestSequence;
  isLoading.value = true;
  errorMessage.value = '';
  const preview = await api
    .deliveryPreview(choice.origin, choice.destination)
    .catch((error: unknown) => {
      if (sequence === requestSequence) {
        result.value = null;
        errorMessage.value =
          error instanceof ApiError ? error.message : '网络异常，请稍后再试';
        isLoading.value = false;
      }
      return null;
    });
  if (sequence === requestSequence) {
    isLoading.value = false;
    if (preview) {
      result.value = preview;
    }
  }
}

function swap(): void {
  const origin = choice.origin;
  choice.origin = choice.destination;
  choice.destination = origin;
  clearPreview();
}

function reset(): void {
  choice.origin = '';
  choice.destination = '';
  clearPreview();
}
</script>

<template>
  <SectionCard
    title="慢邮距离时效交互试算"
    description="仅作城市质心慢邮时效演示，不关联账号与真实信件；邮路仅为象征。"
    data-testid="delivery-preview-calculator"
  >
    <p v-if="citiesLoading && !cities?.length" class="form-status" role="status">
      正在读取城市目录…
    </p>
    <div v-else-if="citiesError && !cities?.length">
      <p class="form-alert" role="alert">城市目录加载失败，暂时无法试算。</p>
      <button
        class="button button-quiet"
        type="button"
        data-testid="delivery-preview-retry-cities"
        @click="emit('retry-cities')"
      >
        重新加载城市
      </button>
    </div>

    <form class="filter-row" @submit.prevent="calculate">
      <div v-for="field in FIELDS" :key="field.key" class="form-field">
        <label :for="`delivery-preview-${field.key}`">{{ field.label }}</label>
        <select
          :id="`delivery-preview-${field.key}`"
          v-model="choice[field.key]"
          @change="clearPreview"
        >
          <option value="">请选择</option>
          <option v-for="city in cities ?? []" :key="city.id" :value="city.id">
            {{ city.name }}
          </option>
        </select>
      </div>
      <button class="button" type="submit" :disabled="isLoading || !cities?.length">
        试算时效
      </button>
      <button
        class="button button-quiet"
        type="button"
        data-testid="delivery-preview-swap"
        :disabled="isLoading || !cities?.length"
        @click="swap"
      >
        互换
      </button>
      <button
        class="button button-quiet"
        type="button"
        data-testid="delivery-preview-reset"
        @click="reset"
      >
        重置
      </button>
    </form>

    <p v-if="isLoading" class="form-status" role="status">正在试算…</p>
    <p v-else-if="errorMessage" class="form-alert" role="alert">{{ errorMessage }}</p>

    <div v-else-if="result" data-testid="delivery-preview-result">
      <DeliveryRoute
        :origin-city="result.originCity.name"
        :destination-city="result.destinationCity.name"
        :sent-at="result.estimatedSentAt"
        :deliver-at="result.estimatedDeliverAt"
        status="IN_TRANSIT"
        :show-status="false"
      />
      <p class="field-hint">
        {{ `两城相距约 ${result.distanceKm} 公里，慢邮预计 ${result.delayHours} 小时（约 ${(result.delayHours / 24).toFixed(1)} 天）送达。` }}
      </p>
    </div>
  </SectionCard>
</template>