<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TablePagination from '@/components/TablePagination.vue'
import { useAuthStore } from '@/stores/authStore'
import { useToastStore } from '@/stores/toastStore'
import {
  deleteJob as deleteJobApi,
  getJobList,
  pauseJobs as pauseJobsApi,
  resumeJobs as resumeJobsApi,
  runJobs as runJobsApi,
} from '@/api/jobApi'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const showAdminActions = computed(() => authStore.isAdmin || authStore.isGuest)
const jobList = ref([])
const jobGroups = ref([])
const totalCount = ref(0)
const pageSize = 10
const JOB_LIST_PATH = '/jobList'
const isLoading = ref(false)
const errorMessage = ref('')

// 여러 페이지에서 선택한 Job의 이름과 그룹을 관리한다.
const selectedJobs = ref([])

const searchForm = ref({
  jobName: '',
  jobGroup: '',
  triggerState: '',
})

// 최신 요청만 결과에 반영하기 위한 식별자
let requestId = 0

const toastStore = useToastStore()

// 현재 실행 중인 일괄 작업을 관리한다.
// null: 대기, run: 즉시 실행, resume: 시작, pause: 중지
const processingAction = ref(null)

// 현재 삭제 요청 중인 Job의 식별자를 관리한다.
const deletingJobKey = ref(null)

const canProcessSelectedJobs = computed(
  () =>
    authStore.isAdmin &&
    selectedJobs.value.length > 0 &&
    processingAction.value === null &&
    deletingJobKey.value === null,
)

const getJobKey = (job) => {
  return `${job.jobGroup}:${job.jobName}`
}

const toJobTarget = ({ jobName, jobGroup }) => ({ jobName, jobGroup })

const selectedJobKeys = computed(() => new Set(selectedJobs.value.map(getJobKey)))

// 현재 페이지에 없는 선택 건수
const otherPageSelectedCount = computed(() => {
  const currentKeys = new Set(jobList.value.map(getJobKey))

  return selectedJobs.value.filter((job) => !currentKeys.has(getJobKey(job))).length
})

// 전체 선택은 현재 페이지에만 적용하고 다른 페이지의 선택은 유지한다.
const allSelected = computed({
  get() {
    return (
      jobList.value.length > 0 &&
      jobList.value.every((job) => selectedJobKeys.value.has(getJobKey(job)))
    )
  },
  set(checked) {
    const currentKeys = new Set(jobList.value.map(getJobKey))
    const otherPageJobs = selectedJobs.value.filter((job) => !currentKeys.has(getJobKey(job)))

    selectedJobs.value = checked
      ? [...otherPageJobs, ...jobList.value.map(toJobTarget)]
      : otherPageJobs
  },
})

// URL 조회조건
const queryValue = (value) => (typeof value === 'string' ? value : '')

const currentPage = computed(() => {
  const page = Number(route.query.page)

  return Number.isSafeInteger(page) && page > 0 ? page : 1
})

const totalPages = computed(() => Math.max(Math.ceil(totalCount.value / pageSize), 1))

const appliedSearch = computed(() => ({
  jobName: queryValue(route.query.jobName),
  jobGroup: queryValue(route.query.jobGroup),
  triggerState: queryValue(route.query.triggerState),
}))

const hasAppliedSearch = computed(() => Object.values(appliedSearch.value).some(Boolean))

// 조회 중이거나 Job을 처리하는 동안에는 목록을 바꾸는 동작을 막는다.
const isBusy = computed(
  () => isLoading.value || processingAction.value !== null || deletingJobKey.value !== null,
)

const fetchJobList = async () => {
  // 다른 화면으로 이동하는 중이면 그 화면의 URL로 조회하지 않는다.
  if (route.path !== JOB_LIST_PATH) return

  const currentRequestId = ++requestId

  isLoading.value = true
  errorMessage.value = ''

  try {
    const { data } = await getJobList({
      ...appliedSearch.value,
      page: currentPage.value,
      size: pageSize,
    })

    // 이전 요청의 응답은 화면에 반영하지 않는다.
    if (currentRequestId !== requestId) {
      return
    }

    jobList.value = Array.isArray(data.content) ? data.content : []
    jobGroups.value = Array.isArray(data.jobGroups) ? data.jobGroups : []
    totalCount.value = Number(data.totalCount || 0)
  } catch (error) {
    if (currentRequestId !== requestId) {
      return
    }

    console.error('목록 불러오기 실패:', error)
    jobList.value = []
    totalCount.value = 0
    errorMessage.value = 'Job 목록을 불러오지 못했습니다.'
  } finally {
    if (currentRequestId === requestId) {
      isLoading.value = false
    }
  }

  // 삭제나 상태 변경으로 현재 페이지가 없어지면 마지막 페이지로 이동한다.
  if (
    route.path === JOB_LIST_PATH &&
    currentRequestId === requestId &&
    totalCount.value > 0 &&
    currentPage.value > totalPages.value
  ) {
    await router.replace({
      path: JOB_LIST_PATH,
      query: { ...route.query, page: String(totalPages.value) },
    })
  }
}

// 조회조건을 URL에 반영한다. 조건과 페이지가 그대로면 목록만 다시 조회한다.
const updateRouteQuery = async (search, page) => {
  const target = router.resolve({
    path: JOB_LIST_PATH,
    query: {
      jobName: search.jobName || undefined,
      jobGroup: search.jobGroup || undefined,
      triggerState: search.triggerState || undefined,
      page: page > 1 ? String(page) : undefined,
    },
  })

  if (target.fullPath === route.fullPath) {
    await fetchJobList()
    return
  }

  await router.push(target)
}

const searchJobList = () => {
  if (isBusy.value) return

  return updateRouteQuery({ ...searchForm.value, jobName: searchForm.value.jobName.trim() }, 1)
}

const resetSearch = () => {
  if (isBusy.value) return

  searchForm.value = { jobName: '', jobGroup: '', triggerState: '' }

  return updateRouteQuery(searchForm.value, 1)
}

const changePage = (page) => updateRouteQuery(appliedSearch.value, page)

const deleteJob = async (jobName, jobGroup) => {
  // 1. 다른 Job의 삭제 요청이 진행 중이면 중복 실행을 방지한다.
  if (!authStore.isAdmin || deletingJobKey.value !== null || processingAction.value !== null) {
    return
  }

  // 2. 삭제할 Job의 식별자를 생성한다.
  const jobKey = getJobKey({ jobName, jobGroup })

  // 3. Job 삭제 여부를 확인한다.
  if (!confirm(`정말 ${jobGroup} 그룹의 ${jobName} Job을 삭제하시겠습니까?`)) {
    return
  }

  // 4. 삭제 요청 상태를 설정한다.
  deletingJobKey.value = jobKey

  try {
    // 5. Job 삭제 API를 호출한다.
    await deleteJobApi(jobName, jobGroup)

    // 6. 삭제된 Job의 체크박스 선택 상태를 제거한다.
    selectedJobs.value = selectedJobs.value.filter((job) => getJobKey(job) !== jobKey)

    // 7. 삭제 성공 메시지를 표시한다.
    toastStore.success('Job 삭제 완료', `${jobName} Job이 삭제되었습니다.`)
  } catch (error) {
    console.error('Job 삭제 실패:', error)

    // 8. 삭제 실패 시 오류 메시지를 표시한다.
    toastStore.error('Job 삭제 실패', `${jobName} Job 삭제에 실패했습니다.`)
    return
  } finally {
    // 9. 삭제 요청 상태를 해제한다.
    deletingJobKey.value = null
  }

  // 10. 삭제 성공 후 최신 Job 목록을 조회한다.
  await fetchJobList()
}

/**
 * 선택한 Job에 대한 일괄 작업을 처리한다.
 *
 * @param {string} action 작업 종류
 */
const processSelectedJobs = async (action) => {
  // 1. 다른 일괄 작업이 진행 중이면 중복 요청을 방지한다.
  if (!authStore.isAdmin || processingAction.value !== null || deletingJobKey.value !== null) {
    return
  }

  // 2. 작업 종류별 API와 메시지를 정의한다.
  const actions = {
    run: {
      label: '즉시 실행',
      api: runJobsApi,
      completedTitle: 'Job 실행 요청 완료',
      failedTitle: 'Job 실행 요청 실패',
    },
    resume: {
      label: '시작',
      api: resumeJobsApi,
      completedTitle: 'Job 시작 완료',
      failedTitle: 'Job 시작 요청 실패',
    },
    pause: {
      label: '중지',
      api: pauseJobsApi,
      completedTitle: 'Job 중지 완료',
      failedTitle: 'Job 중지 요청 실패',
    },
  }

  const config = actions[action]

  if (!config) {
    return
  }

  // 3. 선택된 Job 목록을 확인한다.
  const jobs = selectedJobs.value

  if (jobs.length === 0) {
    toastStore.warning('Job을 선택해주세요.', `${config.label}할 Job이 없습니다.`)
    return
  }

  // 4. 일괄 작업 실행 여부를 확인한다.
  const otherPageLabel =
    otherPageSelectedCount.value > 0 ? `\n(다른 페이지 ${otherPageSelectedCount.value}개 포함)` : ''

  if (!confirm(`선택한 ${jobs.length}개의 Job을 ${config.label}하시겠습니까?${otherPageLabel}`)) {
    return
  }

  // 5. API 요청 시작 전에 로딩 상태를 설정한다.
  processingAction.value = action

  try {
    // 6. 선택된 Job 목록으로 일괄 API를 호출한다.
    const response = await config.api(jobs)

    const successCount = response.data.successCount
    const failCount = response.data.failCount
    const message = `성공 ${successCount}건 · 실패 ${failCount}건`

    // 7. 처리 결과에 따라 공통 알림을 표시한다.
    if (failCount > 0) {
      toastStore.warning(`일부 Job ${config.label} 실패`, message)
    } else {
      toastStore.success(config.completedTitle, message)
    }

    // 8. 선택 상태를 초기화하고 최신 Job 목록을 조회한다.
    selectedJobs.value = []
    await fetchJobList()
  } catch (error) {
    console.error(`Job 일괄 ${config.label} 실패:`, error)

    toastStore.error(config.failedTitle, '서버 요청에 실패했습니다. 다시 시도해주세요.')
  } finally {
    // 9. 성공과 실패 모두 로딩 상태를 해제한다.
    processingAction.value = null
  }
}

const editJob = (jobName, jobGroup) => {
  router.push(`/edit/${encodeURIComponent(jobName)}/${encodeURIComponent(jobGroup)}`)
}

const viewJobHistory = (jobName, jobGroup) => {
  router.push({
    path: '/JobHistory',
    query: {
      jobName: jobName,
      jobGroup: jobGroup,
    },
  })
}

const jobStatusLabels = {
  NORMAL: '정상',
  PAUSED: '중지',
  BLOCKED: '실행 중',
  COMPLETE: '완료',
  ERROR: '오류',
  NONE: '미등록',
}

const getJobStatusLabel = (triggerState) => {
  return jobStatusLabels[triggerState] || triggerState || '-'
}

const getJobStatusClass = (triggerState) => {
  const statusClasses = {
    NORMAL: 'bg-green-100 text-green-700',
    PAUSED: 'bg-yellow-100 text-yellow-700',
    BLOCKED: 'bg-blue-100 text-blue-700',
    COMPLETE: 'bg-gray-100 text-gray-700',
    ERROR: 'bg-red-100 text-red-700',
    NONE: 'bg-gray-100 text-gray-500',
  }

  return statusClasses[triggerState] || 'bg-gray-100 text-gray-700'
}

const formatRepeatInterval = (repeatInterval) => {
  if (repeatInterval == null) {
    return '-'
  }

  if (repeatInterval % 60000 === 0) {
    return `${repeatInterval / 60000}분 간격`
  }

  if (repeatInterval % 1000 === 0) {
    return `${repeatInterval / 1000}초 간격`
  }

  return `${repeatInterval}ms 간격`
}

const getSimpleRepeatLabel = (repeatCount) => {
  if (repeatCount == null) {
    return ''
  }

  if (repeatCount === -1) {
    return '무한 반복'
  }

  return `${repeatCount + 1}회 실행`
}

const formatFireTime = (fireTime) => {
  if (!fireTime) {
    return '-'
  }

  const milliseconds = Number(fireTime)

  // Quartz는 실행 기록이 없으면 -1을 저장한다.
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) {
    return '-'
  }

  const date = new Date(milliseconds)
  const pad = (value) => String(value).padStart(2, '0')

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

// 조회조건이 바뀌면 보이지 않는 Job이 처리되지 않도록 선택을 해제한다.
watch(appliedSearch, (search, previousSearch) => {
  if (Object.keys(search).some((key) => search[key] !== previousSearch[key])) {
    selectedJobs.value = []
  }
})

// 조회조건과 페이지가 변경된 경우에만 목록을 조회한다.
watch(
  [
    () => route.query.jobName,
    () => route.query.jobGroup,
    () => route.query.triggerState,
    () => route.query.page,
  ],
  () => {
    searchForm.value = { ...appliedSearch.value }
    fetchJobList()
  },
  { immediate: true },
)
</script>

<template>
  <div class="space-y-4">
    <!-- 조회조건 -->
    <section class="rounded-lg border border-gray-200 bg-white p-4">
      <form @submit.prevent="searchJobList">
        <div class="flex flex-wrap items-end gap-x-4 gap-y-3">
          <div class="min-w-0 flex-[1_1_9rem]">
            <label for="jobNameSearch" class="mb-1 block text-sm font-medium text-gray-700">
              Job 이름
            </label>

            <input
              id="jobNameSearch"
              v-model="searchForm.jobName"
              type="text"
              maxlength="200"
              placeholder="Job 이름 입력"
              class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
            />
          </div>

          <div class="min-w-0 flex-[1_1_9rem]">
            <label for="jobGroupSearch" class="mb-1 block text-sm font-medium text-gray-700">
              Job 그룹
            </label>

            <select
              id="jobGroupSearch"
              v-model="searchForm.jobGroup"
              class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="">전체</option>
              <option v-for="jobGroup in jobGroups" :key="jobGroup" :value="jobGroup">
                {{ jobGroup }}
              </option>
            </select>
          </div>

          <div class="min-w-0 flex-[1_1_9rem]">
            <label for="triggerStateSearch" class="mb-1 block text-sm font-medium text-gray-700">
              상태
            </label>

            <select
              id="triggerStateSearch"
              v-model="searchForm.triggerState"
              class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="">전체</option>
              <option v-for="(label, state) in jobStatusLabels" :key="state" :value="state">
                {{ label }}
              </option>
            </select>
          </div>

          <div class="ml-auto flex max-w-full flex-wrap justify-end gap-2 whitespace-nowrap">
            <button
              type="button"
              :disabled="isBusy"
              class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              @click="resetSearch"
            >
              초기화
            </button>

            <button
              type="submit"
              :disabled="isBusy"
              class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              조회
            </button>
          </div>
        </div>
      </form>
    </section>

    <!-- 선택 작업 -->
    <div
      v-if="showAdminActions"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3"
    >
      <div class="text-sm text-gray-500">
        선택된 Job
        <span class="font-semibold text-gray-900">
          {{ selectedJobs.length }}
        </span>
        개
        <span v-if="otherPageSelectedCount > 0">
          (다른 페이지 {{ otherPageSelectedCount }}개 포함)
        </span>
        <button
          v-if="selectedJobs.length > 0"
          type="button"
          :disabled="processingAction !== null"
          class="ml-2 text-gray-700 underline hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
          @click="selectedJobs = []"
        >
          선택 해제
        </button>
      </div>

      <div class="flex items-center gap-2">
        <div class="group relative">
          <button
            type="button"
            :disabled="!canProcessSelectedJobs"
            class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            @click="processSelectedJobs('run')"
          >
            <span class="inline-flex items-center gap-2">
              <span
                v-if="processingAction === 'run'"
                class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700"
                aria-hidden="true"
              ></span>
              {{ processingAction === 'run' ? '실행 요청 중...' : '즉시 실행' }}
            </span>
          </button>

          <div
            class="pointer-events-none absolute right-0 top-full z-10 mt-2 hidden w-64 rounded-md bg-gray-900 px-3 py-2 text-xs leading-5 text-white shadow-lg group-hover:block"
          >
            선택한 Job을 1회 실행하고 기존 스케줄은 유지합니다.
          </div>
        </div>
        <div class="group relative">
          <button
            type="button"
            :disabled="!canProcessSelectedJobs"
            class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            @click="processSelectedJobs('resume')"
          >
            <span class="inline-flex items-center gap-2">
              <span
                v-if="processingAction === 'resume'"
                class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700"
                aria-hidden="true"
              ></span>
              {{ processingAction === 'resume' ? '시작 처리 중...' : '시작' }}
            </span>
          </button>

          <div
            class="pointer-events-none absolute right-0 top-full z-10 mt-2 hidden w-64 rounded-md bg-gray-900 px-3 py-2 text-xs leading-5 text-white shadow-lg group-hover:block"
          >
            중지된 Job의 스케줄 실행을 다시 활성화합니다.
          </div>
        </div>

        <div class="group relative">
          <button
            type="button"
            :disabled="!canProcessSelectedJobs"
            class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            @click="processSelectedJobs('pause')"
          >
            <span class="inline-flex items-center gap-2">
              <span
                v-if="processingAction === 'pause'"
                class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700"
                aria-hidden="true"
              ></span>
              {{ processingAction === 'pause' ? '중지 처리 중...' : '중지' }}
            </span>
          </button>
          <div
            class="pointer-events-none absolute right-0 top-full z-10 mt-2 hidden w-64 rounded-md bg-gray-900 px-3 py-2 text-xs leading-5 text-white shadow-lg group-hover:block"
          >
            선택한 Job의 스케줄 실행을 중지합니다.
          </div>
        </div>

        <button
          type="button"
          :disabled="!authStore.isAdmin"
          class="ml-2 rounded-md bg-gray-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
          @click="router.push('/add')"
        >
          Job 등록
        </button>
      </div>
    </div>

    <!-- 조회 오류 -->
    <div
      v-if="errorMessage"
      class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
    >
      {{ errorMessage }}
    </div>

    <!-- Job 목록 -->
    <div
      v-if="jobList.length > 0"
      class="overflow-x-auto rounded-lg border border-gray-200 bg-white"
      :class="{ 'min-h-[696px]': totalPages > 1 }"
    >
      <table class="w-full min-w-[1570px] table-fixed text-sm">
        <!-- 페이지마다 열 너비가 달라지지 않도록 고정한다. 너비가 없는 열은 남는 공간을 쓴다. -->
        <colgroup>
          <col class="w-12" />
          <col class="w-[290px]" />
          <col />
          <col class="w-[170px]" />
          <col class="w-[84px]" />
          <col class="w-[150px]" />
          <col class="w-[170px]" />
          <col class="w-[170px]" />
          <col class="w-[190px]" />
        </colgroup>
        <thead class="border-b border-gray-200 bg-gray-50">
          <tr>
            <th class="w-12 px-4 py-3 text-center">
              <input v-model="allSelected" type="checkbox" :disabled="processingAction !== null" />
            </th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">Job 이름</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">Job 설명</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">Job 그룹</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">상태</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">스케줄</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">최근 실행시간</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">다음 실행시간</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">관리</th>
          </tr>
        </thead>

        <tbody class="divide-y divide-gray-100">
          <tr
            v-for="job in jobList"
            :key="job.jobName + job.jobGroup"
            class="transition-colors hover:bg-gray-50"
          >
            <td class="px-4 py-3 text-center">
              <input
                v-model="selectedJobs"
                type="checkbox"
                :value="toJobTarget(job)"
                :disabled="processingAction !== null"
              />
            </td>

            <td
              class="truncate px-4 py-3 text-center font-medium text-gray-900"
              :title="job.jobName"
            >
              {{ job.jobName }}
            </td>

            <td class="px-4 py-3 text-center text-gray-600">
              <div class="truncate" :title="job.description || ''">
                {{ job.description || '-' }}
              </div>
            </td>

            <td class="truncate px-4 py-3 text-center text-gray-600" :title="job.jobGroup">
              {{ job.jobGroup }}
            </td>

            <td class="px-4 py-3 text-center">
              <span
                class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
                :class="getJobStatusClass(job.schedulerTriggerState)"
              >
                {{ getJobStatusLabel(job.schedulerTriggerState) }}
              </span>
            </td>

            <td class="px-4 py-3">
              <template v-if="job.triggerType === 'CRON'">
                <div class="text-xs font-semibold text-blue-700">CRON</div>
                <div class="mt-1 truncate text-sm text-gray-700" :title="job.cronExpression">
                  {{ job.cronExpression || '-' }}
                </div>
              </template>

              <template v-else-if="job.triggerType === 'SIMPLE'">
                <div class="text-xs font-semibold text-green-700">SIMPLE</div>

                <div class="mt-1 truncate text-sm text-gray-700">
                  {{ formatRepeatInterval(job.repeatInterval) }}
                  <span
                    v-if="getSimpleRepeatLabel(job.repeatCount)"
                    class="ml-1 text-xs text-gray-500"
                  >
                    {{ getSimpleRepeatLabel(job.repeatCount) }}
                  </span>
                </div>
              </template>

              <span v-else class="text-gray-400">-</span>
            </td>

            <td class="whitespace-nowrap px-4 py-3 text-center text-gray-600">
              {{ formatFireTime(job.prevFireTime) }}
            </td>

            <td class="whitespace-nowrap px-4 py-3 text-center text-gray-600">
              {{ formatFireTime(job.nextFireTime) }}
            </td>

            <td class="whitespace-nowrap px-4 py-3 text-center">
              <div class="flex items-center justify-center gap-1">
                <button
                  type="button"
                  class="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  @click="viewJobHistory(job.jobName, job.jobGroup)"
                >
                  이력
                </button>

                <button
                  v-if="showAdminActions"
                  type="button"
                  :disabled="!authStore.isAdmin"
                  class="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                  @click="editJob(job.jobName, job.jobGroup)"
                >
                  수정
                </button>

                <button
                  v-if="showAdminActions"
                  type="button"
                  :disabled="!authStore.isAdmin || deletingJobKey !== null"
                  class="rounded-md px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                  @click="deleteJob(job.jobName, job.jobGroup)"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <!-- 해당 Job 삭제 요청 중에만 스피너 표시 -->
                    <span
                      v-if="deletingJobKey === getJobKey(job)"
                      class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-red-200 border-t-red-600"
                      aria-hidden="true"
                    ></span>

                    {{ deletingJobKey === getJobKey(job) ? '삭제 중...' : '삭제' }}
                  </span>
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 첫 조회 중 -->
    <div
      v-else-if="isLoading"
      class="rounded-lg border border-gray-200 bg-white px-6 py-12 text-center"
    >
      <p class="text-sm text-gray-500">Job 목록을 조회하고 있습니다.</p>
    </div>

    <!-- 조회 결과 없음 -->
    <div
      v-else-if="!errorMessage && hasAppliedSearch"
      class="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-12 text-center"
    >
      <p class="text-sm font-medium text-gray-700">조회조건에 해당하는 Job이 없습니다.</p>

      <p class="mt-1 text-sm text-gray-500">조회조건을 변경하거나 초기화한 후 다시 조회해주세요.</p>
    </div>

    <!-- 등록된 Job 없음 -->
    <div
      v-else-if="!errorMessage"
      class="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-12 text-center"
    >
      <p class="text-sm font-medium text-gray-700">등록된 Job이 없습니다.</p>

      <p class="mt-1 text-sm text-gray-500">
        새 Job을 등록하면 이곳에서 스케줄과 실행 상태를 관리할 수 있습니다.
      </p>

      <button
        v-if="showAdminActions"
        type="button"
        :disabled="!authStore.isAdmin"
        class="mt-4 rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
        @click="router.push('/add')"
      >
        새 Job 등록
      </button>
    </div>

    <!-- 페이징 -->
    <TablePagination
      v-if="totalCount > 0"
      :current-page="currentPage"
      :total-count="totalCount"
      :page-size="pageSize"
      :disabled="isBusy"
      @change="changePage"
    />
  </div>
</template>
