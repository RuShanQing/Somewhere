<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api, type LiteratureCalendar, type LiteratureIssue } from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import DiscoverNav from '../../../shared/ui/DiscoverNav.vue';
import LiteratureCalendarPanel from '../components/LiteratureCalendar.vue';
import LiteratureCard from '../components/LiteratureCard.vue';
import LiteratureCover from '../components/LiteratureCover.vue';
import LiteratureDateStrip from '../components/LiteratureDateStrip.vue';
import { addDays, monthOf, utcToday } from '../format';

const today = utcToday();
const selectedDate = ref(today);
const issue = ref<LiteratureIssue | null>(null);
const recent = ref<LiteratureIssue[]>([]);
const calendar = ref<LiteratureCalendar | null>(null);
const calendarMonth = ref(monthOf(today));
const stripDays = ref<Array<{ date: string; status: string }>>([]);
const showCalendar = ref(false);
const loading = ref(true);
const previewLoading = ref(false);
const calendarLoading = ref(false);
const error = ref('');
const previewError = ref('');
const calendarError = ref('');

const isToday = computed(() => selectedDate.value === today);
const publishedRecent = computed(() =>
  recent.value.filter((item) => item.status === 'PUBLISHED').slice(0, 3),
);
const toggleLabel = computed(() => (showCalendar.value ? '收起月历' : '展开月历'));

async function loadInitial(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    const [current, recentIssues, currentMonthCalendar] = await Promise.all([
      api.literatureCurrentIssue(),
      api.literatureRecentIssues({ limit: 3 }),
      api.literatureCalendar(monthOf(today)),
    ]);
    issue.value = current;
    recent.value = recentIssues.items;
    calendar.value = currentMonthCalendar;
    await loadStrip();
  } catch {
    error.value = '文学期刊暂时没有读出来。可以稍后重试，或先去读城市故事。';
  } finally {
    loading.value = false;
  }
}

async function loadStrip(): Promise<void> {
  const dates = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6));
  const months = [...new Set(dates.map((date) => monthOf(date)))];
  const statusByDate = new Map<string, string>();

  try {
    const calendars = await Promise.all(months.map((month) => api.literatureCalendar(month)));
    for (const item of calendars) {
      for (const day of item.days) {
        statusByDate.set(day.date, day.status);
      }
    }
  } catch {
    // 日期栏失败不阻断封面；缺失日期按空态展示。
  }

  stripDays.value = dates.map((date) => ({
    date,
    status: statusByDate.get(date) ?? 'EMPTY',
  }));
}

async function selectDate(date: string): Promise<void> {
  if (date > today) {
    return;
  }
  selectedDate.value = date;
  previewLoading.value = true;
  previewError.value = '';
  try {
    issue.value = await api.literatureIssue(date);
  } catch {
    issue.value = null;
    previewError.value = '这一天的期刊没有读出来，请重试。';
  } finally {
    previewLoading.value = false;
  }
}

async function loadCalendar(month: string): Promise<void> {
  calendarMonth.value = month;
  calendarLoading.value = true;
  calendarError.value = '';
  try {
    calendar.value = await api.literatureCalendar(month);
  } catch {
    calendar.value = null;
    calendarError.value = '月历暂时没有读出来。';
  } finally {
    calendarLoading.value = false;
  }
}

async function toggleCalendar(): Promise<void> {
  showCalendar.value = !showCalendar.value;
  if (showCalendar.value) {
    await loadCalendar(monthOf(selectedDate.value));
  }
}

async function selectCalendarDate(date: string): Promise<void> {
  await selectDate(date);
}

function detailTarget(workId: string) {
  return { name: 'literature-detail', params: { workId } };
}

onMounted(loadInitial);
</script>

<template>
  <div class="literature-page">
    <PageHeader
      eyebrow="发现 / 世界来信"
      title="世界来信"
      description="从可信材料里选出的一页文学。每天至多一封，人工批准，按 UTC 日期轮换；没有新刊时就让它空着。"
    >
      <template #actions>
        <RouterLink class="button button-quiet" :to="{ name: 'literature-archive' }">
          进入文学档案
        </RouterLink>
      </template>
    </PageHeader>

    <DiscoverNav active="literature" />

    <div v-if="error" class="state-block" role="alert">
      <p class="form-alert">{{ error }}</p>
      <button class="button button-quiet" type="button" @click="loadInitial">重新读取</button>
    </div>

    <template v-else>
      <LiteratureCover
        :issue="issue"
        :date="selectedDate"
        :is-today="isToday"
        :loading="loading || previewLoading"
      />

      <p v-if="previewError" class="form-alert state-inline" role="alert">
        {{ previewError }}
      </p>

      <div class="date-row">
        <LiteratureDateStrip
          :days="stripDays"
          :selected="selectedDate"
          :today="today"
          @select="selectDate"
        />
        <button
          class="calendar-toggle"
          type="button"
          :aria-expanded="showCalendar"
          aria-controls="literature-calendar"
          @click="toggleCalendar"
        >
          {{ toggleLabel }}
        </button>
      </div>

      <div v-if="showCalendar" id="literature-calendar">
        <p v-if="calendarLoading" class="form-status" role="status">正在翻开月历…</p>
        <p v-else-if="calendarError" class="form-alert" role="alert">{{ calendarError }}</p>
        <LiteratureCalendarPanel
          v-else
          :calendar="calendar"
          :month="calendarMonth"
          :max-month="monthOf(today)"
          :selected="selectedDate"
          :today="today"
          @select="selectCalendarDate"
          @change-month="loadCalendar"
        />
      </div>

      <section class="recent-section" aria-labelledby="recent-heading">
        <div class="section-row">
          <div>
            <p class="section-kicker">Recently</p>
            <h2 id="recent-heading">最近几页</h2>
          </div>
          <RouterLink class="text-link" :to="{ name: 'literature-archive' }">
            全部档案
          </RouterLink>
        </div>

        <ul v-if="publishedRecent.length > 0" class="recent-list">
          <li v-for="item in publishedRecent" :key="item.issueDate">
            <p class="recent-date mono">{{ item.issueDate }}</p>
            <LiteratureCard
              v-if="item.version"
              :item="item.version"
              :to="detailTarget(item.version.workId)"
            />
          </li>
        </ul>

        <EmptyState
          v-else
          title="最近还没有可读的期刊"
          description="这里只显示当前允许公开的版本，不会用历史作品冒充今天。"
          hint="可以去文学档案看看已经公开的作品。"
        />
      </section>
    </template>
  </div>
</template>

<style scoped>
.literature-page {
  max-width: 1120px;
}

.date-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 16px;
  align-items: end;
  margin-top: 4px;
}

.calendar-toggle {
  padding: 8px 0;
  border: 0;
  border-bottom: 1px solid var(--line-strong);
  background: transparent;
  color: var(--ink-soft);
  font-size: 11.5px;
  letter-spacing: 0.08em;
  cursor: pointer;
  white-space: nowrap;
}

.calendar-toggle:hover {
  border-color: var(--ink);
}

.state-block {
  padding: 24px 0;
}

.state-inline {
  margin-top: 12px;
}

.recent-section {
  margin-top: 54px;
  padding-top: 26px;
  border-top: 1px solid var(--line-strong);
}

.section-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}

.section-kicker {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.section-row h2 {
  margin-top: 4px;
  font-family: var(--font-kai);
  font-size: 24px;
  font-weight: 500;
}

.text-link {
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 0.06em;
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 4px;
}

.text-link:hover {
  color: var(--ink);
}

.recent-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 28px;
  margin-top: 12px;
}

.recent-date {
  margin-top: 16px;
  color: var(--muted);
  font-size: 9.5px;
  letter-spacing: 0.08em;
}

@media (max-width: 900px) {
  .recent-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .date-row {
    grid-template-columns: 1fr;
  }

  .calendar-toggle {
    justify-self: start;
  }

  .recent-list {
    grid-template-columns: 1fr;
  }

  .recent-section {
    margin-top: 40px;
  }
}
</style>
