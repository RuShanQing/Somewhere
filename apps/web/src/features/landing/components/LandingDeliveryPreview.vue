<script setup lang="ts">
import { reactive, ref } from 'vue';
import { api, ApiError, type CitySummary, type DeliveryPreview } from '../../../shared/api/client';
import DeliveryRoute from '../../../shared/ui/DeliveryRoute.vue';
import { Button } from '../../../shared/ui/button';

defineProps<{ cities: CitySummary[]; citiesLoading: boolean; citiesError: boolean }>();
const emit = defineEmits<{ (e: 'retry-cities'): void }>();

const choice = reactive({ origin: '', destination: '' });
const result = ref<DeliveryPreview | null>(null);
const isLoading = ref(false);
const errorMessage = ref('');
let requestSequence = 0;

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
        errorMessage.value = error instanceof ApiError ? error.message : '网络异常，请稍后再试';
        isLoading.value = false;
      }
      return null;
    });
  if (sequence === requestSequence) {
    isLoading.value = false;
    if (preview) result.value = preview;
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
  <div class="preview-shell" data-testid="delivery-preview-calculator">
    <div class="preview-head">
      <div>
        <p class="preview-kicker">Delivery Preview · Distance Estimator</p>
        <h2>慢邮距离时效试算</h2>
      </div>
      <span class="preview-tag">服务端计算</span>
    </div>

    <p v-if="citiesLoading && !cities.length" class="form-status" role="status">正在读取城市目录…</p>
    <div v-else-if="citiesError && !cities.length" class="preview-fallback" role="status">
      <p>城市目录暂时未能读取，可稍后重试。</p>
      <Button variant="quiet" type="button" @click="emit('retry-cities')">重新加载城市</Button>
    </div>

    <template v-else>
      <form class="preview-form" @submit.prevent="calculate">
        <div class="city-fields">
          <div class="field-item">
            <label for="landing-origin">寄出城市</label>
            <select id="landing-origin" v-model="choice.origin" @change="clearPreview">
              <option value="">请选择</option>
              <option v-for="city in cities" :key="city.id" :value="city.id">{{ city.name }}</option>
            </select>
          </div>
          <button
            class="swap-btn"
            type="button"
            aria-label="互换寄出与到达城市"
            :disabled="isLoading || !cities.length"
            @click="swap"
          >
            ⇄
          </button>
          <div class="field-item">
            <label for="landing-destination">到达城市</label>
            <select id="landing-destination" v-model="choice.destination" @change="clearPreview">
              <option value="">请选择</option>
              <option v-for="city in cities" :key="city.id" :value="city.id">{{ city.name }}</option>
            </select>
          </div>
        </div>

        <div class="preview-actions">
          <Button type="submit" :disabled="isLoading || !cities.length">试算时效</Button>
          <Button variant="quiet" type="button" @click="reset">重置</Button>
        </div>
      </form>

      <p v-if="isLoading" class="form-status preview-msg" role="status">正在试算…</p>
      <p v-else-if="errorMessage" class="form-alert preview-msg" role="alert">{{ errorMessage }}</p>
      <div v-else-if="result" class="preview-result">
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
    </template>

    <p class="preview-foot">仅作城市质心慢邮时效演示，不关联账号与真实信件；邮路仅为象征。</p>
  </div>
</template>

<style scoped>
.preview-shell {
  display: grid;
  gap: 14px;
}

.preview-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(25, 42, 57, 0.12);
}

.preview-kicker {
  color: var(--landing-gold-ink);
  font-size: 11px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

h2 {
  margin-top: 4px;
  font-family: var(--post-serif);
  font-size: 21px;
  font-weight: 600;
  color: var(--post-navy);
}

.preview-tag {
  flex: 0 0 auto;
  padding: 2px 8px;
  border-radius: 2px;
  background: var(--landing-violet-soft);
  color: var(--post-violet);
  font-size: 11px;
}

.preview-form {
  display: grid;
  gap: 12px;
}

.city-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: end;
  gap: 8px;
}

.field-item {
  display: grid;
  gap: 4px;
}

.field-item label {
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 0.08em;
}

.field-item select {
  width: 100%;
  height: 38px;
  padding: 0 10px;
  border: 1px solid rgba(25, 42, 57, 0.24);
  border-radius: 2px;
  background: #fffdf8;
  color: var(--post-navy);
}

.swap-btn {
  width: 34px;
  height: 38px;
  border: 1px solid rgba(185, 154, 97, 0.56);
  border-radius: 2px;
  background: var(--landing-parchment);
  color: var(--landing-gold-ink);
  cursor: pointer;
}

.swap-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.preview-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.preview-result {
  padding: 12px 14px;
  border-radius: 2px;
  border: 1px solid rgba(111, 127, 95, 0.28);
  background: var(--sage-soft);
}

.preview-msg,
.preview-fallback {
  display: grid;
  justify-items: start;
  gap: 12px;
}

.preview-fallback {
  padding: 16px 18px;
  border-radius: 2px;
  border: 1px dashed rgba(142, 121, 95, 0.48);
  background: var(--landing-parchment);
  color: var(--ink-soft);
  font-size: 13.5px;
  line-height: 1.7;
}

.preview-foot {
  padding-top: 10px;
  border-top: 1px dashed rgba(142, 121, 95, 0.42);
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.6;
}

@media (max-width: 700px) {
  .field-item select {
    font-size: 16px;
  }
}

@media (max-width: 520px) {
  .city-fields {
    grid-template-columns: 1fr;
  }

  .swap-btn {
    width: 100%;
    height: 34px;
  }
}
</style>
