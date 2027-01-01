<script setup>
import { computed, onMounted, ref } from 'vue'
import { getDashboardInfo } from '@/api/dashboardApi'
import { getExternalApiList } from '@/api/externalApi'

const dashboard = ref(null)
const isLoading = ref(false)
const errorMessage = ref('')
const externalApis = ref([])
const selectedExternalApiId = ref('')
const appliedExternalApiId = ref('')
const isApiListLoading = ref(false)
const apiListError = ref('')

const pipelineCards = [
  {
    title: '수집',
    metrics: [
      { label: '실행', key: 'apiExecutionCount' },
      { label: '성공', key: 'apiSuccessCount', color: 'text-green-700', status: 'SUCCESS' },
      { label: '실패', key: 'apiFailedCount', color: 'text-red-700', status: 'FAILED' },
    ],
    linkLabel: 'API 실행 이력',
    subCount: { label: '수집 데이터', key: 'collectedCount' },
    dailyLinkPath: '/externalApi/history',
  },
  {
    title: '가공',
    pendingKey: 'pendingTransformCount',
    metrics: [
      { label: '가공 등록', key: 'transformCreatedCount' },
      { label: '성공', key: 'transformSuccessCount', color: 'text-green-700', status: 'SUCCESS' },
      { label: '실패', key: 'transformFailedCount', color: 'text-red-700', status: 'FAILED' },
    ],
    linkLabel: '가공 결과',
    dailyLinkPath: '/transform-result',
  },
  {
    title: '적재',
    pendingKey: 'pendingLoadCount',
    warning: { label: '자동 등록 실패', key: 'autoLoadRegistrationFailedCount' },
    metrics: [
      { label: '적재 등록', key: 'loadCreatedCount' },
      { label: '성공', key: 'loadSuccessCount', color: 'text-green-700', status: 'SUCCESS' },
      { label: '실패', key: 'loadFailedCount', color: 'text-red-700', status: 'FAILED' },
    ],
    linkLabel: '적재 실행 이력',
    dailyLinkPath: '/analysis-load/history',
  },
]

const schedulerMetrics = [
  { label: '전체 Job', key: 'totalJobCount' },
  { label: '정상', key: 'normalJobCount', color: 'text-green-700' },
  { label: '중지', key: 'pausedJobCount', color: 'text-yellow-700' },
  { label: '오늘 실행', key: 'todayExecutionCount' },
  { label: '실행 성공', key: 'todaySuccessCount', color: 'text-green-700' },
  { label: '실행 실패', key: 'todayFailedCount', color: 'text-red-700' },
]

const jobTypes = {
  ExternalApiCallJob: { label: '외부 API 수집', order: 0 },
  TransformWorkerJob: { label: '가공 Worker', order: 1 },
  AnalysisLoadWorkerJob: { label: '적재 Worker', order: 2 },
}

const scheduleStatuses = {
  NORMAL: { label: '정상', color: 'text-green-700' },
  PAUSED: { label: '중지', color: 'text-yellow-700' },
  BLOCKED: { label: '실행 중', color: 'text-blue-700' },
  COMPLETE: { label: '완료' },
  ERROR: { label: '오류', color: 'text-red-700' },
  NONE: { label: '미등록' },
}

const executionStatuses = {
  STARTED: { label: '실행 중', color: 'text-blue-700' },
  SUCCESS: { label: '성공', color: 'text-green-700' },
  FAILED: { label: '실패', color: 'text-red-700' },
  VETOED: { label: '실행 거부' },
}

const numberFormat = new Intl.NumberFormat('ko-KR')
const formatCount = (value) => (value == null ? '—' : numberFormat.format(value))
const formatDateTime = (value) => (value ? value.replace('T', ' ').substring(0, 19) : '—')
const getJobType = (className) => jobTypes[className?.split('.').at(-1)]

const pipelineJobs = computed(() =>
  [...(dashboard.value?.pipelineJobs ?? [])].sort(
    (first, second) =>
      (getJobType(first.jobClassName)?.order ?? 3) - (getJobType(second.jobClassName)?.order ?? 3),
  ),
)

const pipelineSummary = computed(() =>
  appliedExternalApiId.value === selectedExternalApiId.value
    ? dashboard.value?.pipelineSummary
    : null,
)

const pipelinePeriod = computed(() => {
  const queriedDate = dashboard.value?.queriedAt?.substring(0, 10)
  return queriedDate ? `오늘 ${queriedDate} 00:00 ~ 현재` : ''
})

// 오늘 처리된 이력을 선택한 API 조건으로 조회한다. 상태가 없으면 전체 상태를 조회한다.
const getDailyLink = (path, status) => {
  const queriedDate = dashboard.value?.queriedAt?.substring(0, 10)
  return {
    path,
    query: {
      externalApiId: appliedExternalApiId.value || undefined,
      status,
      startDate: queriedDate,
      endDate: queriedDate,
    },
  }
}

const fetchDashboardInfo = async () => {
  if (isLoading.value) return

  const externalApiId = selectedExternalApiId.value
  isLoading.value = true
  errorMessage.value = ''

  try {
    const { data } = await getDashboardInfo(externalApiId || undefined)
    dashboard.value = data ?? null
    appliedExternalApiId.value = externalApiId
  } catch (error) {
    console.error('Dashboard 정보 조회 실패:', error)
    errorMessage.value = '대시보드 정보를 불러오지 못했습니다.'
  } finally {
    isLoading.value = false
  }
}

const fetchExternalApis = async () => {
  isApiListLoading.value = true
  apiListError.value = ''

  try {
    const { data } = await getExternalApiList()
    externalApis.value = Array.isArray(data) ? data : []
  } catch (error) {
    console.error('External API 목록 조회 실패:', error)
    apiListError.value = 'API 목록을 불러오지 못했습니다.'
  } finally {
    isApiListLoading.value = false
  }
}

const refreshDashboard = () => {
  if (apiListError.value) fetchExternalApis()
  fetchDashboardInfo()
}

onMounted(() => {
  fetchExternalApis()
  fetchDashboardInfo()
})
</script>

<template>
  <div class="min-w-0 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-4 rounded border bg-white p-5">
      <div>
        <h3 class="text-lg font-semibold">운영 Dashboard</h3>
        <p v-if="dashboard?.queriedAt" class="mt-1 text-sm text-gray-500">
          마지막 조회 {{ formatDateTime(dashboard.queriedAt) }}
        </p>
      </div>

      <button
        type="button"
        class="rounded bg-gray-900 px-3 py-2 text-sm text-white hover:bg-gray-700 disabled:opacity-50"
        :disabled="isLoading"
        @click="refreshDashboard"
      >
        {{ isLoading ? '조회 중...' : '새로고침' }}
      </button>
    </div>

    <p
      v-if="errorMessage"
      role="alert"
      class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700"
    >
      {{ errorMessage }}
    </p>

    <section class="rounded border bg-white p-5">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 class="font-semibold">데이터 처리 현황</h4>
          <p v-if="pipelineSummary && pipelinePeriod" class="mt-1 text-sm text-gray-500">
            {{ pipelinePeriod }}
          </p>
        </div>
        <select
          v-model="selectedExternalApiId"
          aria-label="데이터 처리 현황 API"
          :disabled="isLoading || isApiListLoading"
          class="w-full max-w-64 rounded border border-gray-300 bg-white px-3 py-2 text-sm disabled:opacity-50 sm:w-auto"
          @change="fetchDashboardInfo"
        >
          <option value="">전체 API</option>
          <option
            v-for="api in externalApis"
            :key="api.externalApiId"
            :value="String(api.externalApiId)"
          >
            {{ api.apiName }}
          </option>
        </select>
      </div>

      <p v-if="apiListError" role="alert" class="mb-4 text-sm text-red-700">{{ apiListError }}</p>

      <div
        v-if="pipelineSummary"
        class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-2"
      >
        <template v-for="(card, index) in pipelineCards" :key="card.title">
          <div
            v-if="index > 0"
            aria-hidden="true"
            class="hidden items-center text-gray-400 lg:flex"
          >
            <svg
              class="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>
          </div>

          <article class="flex min-w-0 flex-col rounded border bg-gray-50 p-4">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <h5 class="font-semibold">{{ card.title }}</h5>
              <div class="flex flex-wrap justify-end gap-1.5 text-xs">
                <span
                  v-if="card.warning && pipelineSummary[card.warning.key] > 0"
                  class="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-red-700"
                >
                  {{ card.warning.label }} {{ formatCount(pipelineSummary[card.warning.key]) }}건
                </span>
                <span
                  v-if="card.pendingKey"
                  class="rounded-full bg-gray-200 px-2 py-0.5 text-gray-700"
                >
                  대기 {{ formatCount(pipelineSummary[card.pendingKey]) }}건
                </span>
              </div>
            </div>

            <dl class="mb-3 mt-4 grid grid-cols-3 gap-2">
              <div
                v-for="metric in card.metrics"
                :key="metric.key"
                class="min-w-0 rounded border bg-white p-2.5 text-center"
              >
                <dt class="text-xs text-gray-600">{{ metric.label }}</dt>
                <dd
                  class="mt-1 break-words text-xl font-semibold tabular-nums"
                  :class="metric.color"
                >
                  <RouterLink
                    v-if="metric.status"
                    :to="getDailyLink(card.dailyLinkPath, metric.status)"
                    :title="`오늘 ${card.title} ${metric.label} 이력 보기`"
                    class="underline-offset-4 hover:underline"
                  >
                    {{ formatCount(pipelineSummary[metric.key]) }}
                  </RouterLink>
                  <template v-else>
                    {{ formatCount(pipelineSummary[metric.key]) }}
                  </template>
                </dd>
              </div>
            </dl>

            <div class="mt-auto flex flex-wrap items-baseline gap-x-1.5 border-t pt-3 text-sm">
              <RouterLink
                :to="getDailyLink(card.dailyLinkPath)"
                class="text-gray-600 underline hover:text-gray-900"
              >
                {{ card.linkLabel }}
              </RouterLink>
              <span v-if="card.subCount" class="text-xs text-gray-500">
                · {{ card.subCount.label }} {{ formatCount(pipelineSummary[card.subCount.key]) }}건
              </span>
            </div>
          </article>
        </template>
      </div>

      <p v-else-if="isLoading" role="status" class="py-4 text-sm text-gray-500">
        데이터 처리 현황을 불러오는 중입니다.
      </p>
      <p v-else-if="!errorMessage" class="py-4 text-sm text-gray-500">
        데이터 처리 현황을 확인할 수 없습니다.
      </p>
    </section>

    <template v-if="dashboard">
      <section class="rounded border bg-white p-5">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h4 class="font-semibold">Scheduler 실행 현황</h4>
          <RouterLink to="/jobList" class="text-sm text-gray-600 underline hover:text-gray-900">
            Job 관리
          </RouterLink>
        </div>

        <dl class="grid grid-cols-2 gap-3 md:grid-cols-3">
          <div v-for="metric in schedulerMetrics" :key="metric.key" class="rounded border p-3">
            <dt class="text-sm text-gray-500">{{ metric.label }}</dt>
            <dd class="mt-1 text-xl font-semibold tabular-nums" :class="metric.color">
              {{ formatCount(dashboard[metric.key]) }}
            </dd>
          </div>
        </dl>

        <div v-if="Array.isArray(dashboard.pipelineJobs)" class="mt-4 rounded border">
          <h5 class="px-3 py-3 font-semibold">Job / Worker 실행 상태</h5>

          <p v-if="!pipelineJobs.length" class="px-3 pb-4 text-sm text-gray-500">
            등록된 데이터 처리 Job이 없습니다.
          </p>
          <table v-else class="w-full table-fixed break-words border-t text-sm">
            <thead class="border-b bg-gray-50 text-left">
              <tr>
                <th scope="col" class="w-1/3 px-2 py-2 font-medium sm:px-3">실행 주체</th>
                <th scope="col" class="px-2 py-2 font-medium sm:px-3">상태</th>
                <th scope="col" class="px-2 py-2 font-medium sm:px-3">최근 실행</th>
                <th scope="col" class="px-2 py-2 font-medium sm:px-3">실행 결과</th>
                <th scope="col" class="px-2 py-2 font-medium sm:px-3">다음 실행</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="job in pipelineJobs"
                :key="JSON.stringify([job.jobGroup, job.jobName])"
                class="border-b align-top last:border-b-0"
              >
                <th scope="row" class="px-2 py-2 text-left font-medium sm:px-3">
                  {{ getJobType(job.jobClassName)?.label || job.jobName }}
                  <span class="block text-xs font-normal text-gray-500">
                    {{ job.jobName }} · {{ job.jobGroup }}
                  </span>
                </th>
                <td
                  class="px-2 py-2 sm:px-3"
                  :class="scheduleStatuses[job.schedulerTriggerState]?.color"
                >
                  {{
                    scheduleStatuses[job.schedulerTriggerState]?.label ||
                    job.schedulerTriggerState ||
                    '—'
                  }}
                </td>
                <td class="px-2 py-2 tabular-nums sm:px-3">
                  {{ formatDateTime(job.lastFireTime) }}
                </td>
                <td
                  class="px-2 py-2 sm:px-3"
                  :class="executionStatuses[job.lastExecutionStatus]?.color"
                >
                  {{
                    executionStatuses[job.lastExecutionStatus]?.label ||
                    job.lastExecutionStatus ||
                    '—'
                  }}
                </td>
                <td class="px-2 py-2 tabular-nums sm:px-3">
                  {{ formatDateTime(job.nextFireTime) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="rounded border bg-white p-5">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h4 class="font-semibold">최근 실패 Job</h4>
          <RouterLink to="/JobHistory" class="text-sm text-gray-600 underline hover:text-gray-900">
            실행 이력 보기
          </RouterLink>
        </div>

        <p
          v-if="!dashboard.recentFailedJobs?.length"
          class="py-6 text-center text-sm text-gray-500"
        >
          최근 실패 Job이 없습니다.
        </p>

        <table v-else class="w-full table-fixed break-words text-sm">
          <thead class="border-b bg-gray-50 text-left">
            <tr>
              <th scope="col" class="w-1/5 px-2 py-2 font-medium sm:px-3">Job 이름</th>
              <th scope="col" class="w-1/6 px-2 py-2 font-medium sm:px-3">Job 그룹</th>
              <th scope="col" class="w-1/4 px-2 py-2 font-medium sm:px-3">실행 시각</th>
              <th scope="col" class="px-2 py-2 font-medium sm:px-3">예외 메시지</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(job, index) in dashboard.recentFailedJobs"
              :key="index"
              class="border-b align-top last:border-b-0"
            >
              <td class="px-2 py-3 sm:px-3">{{ job.jobName || '—' }}</td>
              <td class="px-2 py-3 sm:px-3">{{ job.jobGroup || '—' }}</td>
              <td class="px-2 py-3 tabular-nums sm:px-3">
                {{ formatDateTime(job.actualFireTime) }}
              </td>
              <td class="px-2 py-3 text-red-700 sm:px-3">{{ job.exceptionMessage || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </template>
  </div>
</template>
