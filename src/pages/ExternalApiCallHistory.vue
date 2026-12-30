<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  getExternalApiCallHistory,
  getExternalApiCallHistoryDetail,
  getExternalApiCallAttemptDetail,
  getExternalApiExecutionStatuses,
  getExternalApiResumePoint,
} from '@/api/externalApiCallHistoryApi'
import { getExternalApiList, restartExternalApi, resumeExternalApi } from '@/api/externalApi'
import TablePagination from '@/components/TablePagination.vue'
import { useAuthStore } from '@/stores/authStore'
import { useToastStore } from '@/stores/toastStore'

// 화면 상태
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const toastStore = useToastStore()
const restartingExecutionId = ref(null)
const resumingExecutionId = ref(null)

// 처음부터 재실행 또는 이어서 실행을 요청 중이면 두 버튼을 모두 막는다.
const isReprocessing = computed(
  () => restartingExecutionId.value !== null || resumingExecutionId.value !== null,
)

// 선택한 실패 실행의 이어서 실행 시작 지점
const resumePoint = ref(null)

const historyList = ref([])
const selectedHistoryId = ref(null)
const detailList = ref([])
const detailLoading = ref(false)

// 호출 시도 이력 페이징과 실패만 보기 상태
const DETAIL_PAGE_SIZE = 50
const detailPage = ref(1)
const detailFailedOnly = ref(false)
const detailTotalCount = ref(0)
const detailFailedCount = ref(0)
const detailScrollRef = ref(null)

const isLoading = ref(false)
const errorMessage = ref('')

// External API 검색조건 목록
const externalApiList = ref([])

// 최신 요청만 결과에 반영하기 위한 식별자
let listRequestId = 0
let detailRequestId = 0
let resumePointRequestId = 0

// 실행 중인 이력의 진행 상태를 다시 조회하는 간격(ms)
const STATUS_POLL_INTERVAL = 5000

let statusPollTimer = null

// 호출 시도 상세 모달 상태
const isAttemptModalOpen = ref(false)
const attemptDetail = ref(null)
const attemptDetailLoading = ref(false)
const attemptDetailError = ref('')
const attemptModalRef = ref(null)

let attemptDetailRequestId = 0
let attemptTrigger = null

// 호출 시도 상세 정보를 조회하고 모달을 연다.
const openAttemptDetail = async (apiCallLogId) => {
  if (!apiCallLogId) {
    return
  }

  const currentRequestId = ++attemptDetailRequestId

  // 모달을 닫으면 원래 조작하던 요소로 포커스를 되돌린다.
  if (!isAttemptModalOpen.value) {
    attemptTrigger = document.activeElement
  }

  isAttemptModalOpen.value = true
  attemptDetail.value = null
  attemptDetailError.value = ''
  attemptDetailLoading.value = true

  await nextTick()
  attemptModalRef.value?.focus()

  try {
    const response = await getExternalApiCallAttemptDetail(apiCallLogId)

    if (currentRequestId !== attemptDetailRequestId) {
      return
    }

    attemptDetail.value = {
      ...response.data,
      params: Array.isArray(response.data?.params) ? response.data.params : [],
    }
  } catch (error) {
    if (currentRequestId !== attemptDetailRequestId) {
      return
    }

    console.error('External API 호출 시도 상세 조회 실패:', error)
    attemptDetailError.value = 'HTTP 호출 상세 정보를 불러오지 못했습니다.'
  } finally {
    if (currentRequestId === attemptDetailRequestId) {
      attemptDetailLoading.value = false
    }
  }
}

// 호출 시도 상세 모달을 닫는다.
const closeAttemptDetail = () => {
  attemptDetailRequestId++
  isAttemptModalOpen.value = false
  attemptDetail.value = null
  attemptDetailError.value = ''
  attemptDetailLoading.value = false

  attemptTrigger?.focus?.()
  attemptTrigger = null
}

// 선택한 호출의 Raw Data 상세 화면으로 이동한다.
const goAttemptRawDataDetail = () => {
  const rawDataId = attemptDetail.value?.rawDataId

  if (!rawDataId) {
    return
  }

  const returnTo = route.fullPath

  closeAttemptDetail()

  router.push({
    path: `/raw-data/${rawDataId}`,
    query: { returnTo },
  })
}

const searchCondition = ref({
  externalApiId: '',
  status: '',
  fireInstanceId: '',
  startDate: '',
  endDate: '',
})

const pageSize = ref(10)
const totalCount = ref(0)

// URL 조회조건
const queryValue = (value) => (typeof value === 'string' ? value : '')

const currentPage = computed(() => {
  const page = Number(route.query.page)

  return Number.isSafeInteger(page) && page > 0 ? page : 1
})

// 계산값
const totalPages = computed(() => {
  if (totalCount.value === 0) {
    return 1
  }

  return Math.ceil(totalCount.value / pageSize.value)
})

// 현재 필터(전체 또는 실패)에 해당하는 호출 시도 건수
const detailFilteredCount = computed(() =>
  detailFailedOnly.value ? detailFailedCount.value : detailTotalCount.value,
)

const detailTotalPages = computed(() =>
  Math.max(Math.ceil(detailFilteredCount.value / DETAIL_PAGE_SIZE), 1),
)

// 예: '1~50 / 307건'
const detailRangeLabel = computed(() => {
  const offset = (detailPage.value - 1) * DETAIL_PAGE_SIZE
  const start = (offset + 1).toLocaleString()
  const end = (offset + detailList.value.length).toLocaleString()

  return `${start}~${end} / ${detailFilteredCount.value.toLocaleString()}건`
})

// URL Query를 화면의 검색조건과 페이지에 반영한다.
const applyRouteQuery = () => {
  searchCondition.value = {
    externalApiId: queryValue(route.query.externalApiId),
    status: queryValue(route.query.status),
    fireInstanceId: queryValue(route.query.fireInstanceId),
    startDate: queryValue(route.query.startDate),
    endDate: queryValue(route.query.endDate),
  }
}

// 현재 검색조건과 페이지를 URL Query에 반영한다.
const updateRouteQuery = async (query) => {
  const target = router.resolve({
    path: '/externalApi/history',
    query,
  })

  if (target.fullPath === route.fullPath) {
    await fetchCallHistoryList()
    return
  }

  await router.push({
    path: '/externalApi/history',
    query,
  })
}

// External API 호출 이력 조회
const fetchCallHistoryList = async () => {
  const currentRequestId = ++listRequestId
  clearTimeout(statusPollTimer)

  // URL에 확정된 조건만 조회에 사용한다.
  const params = {
    externalApiId: queryValue(route.query.externalApiId),
    status: queryValue(route.query.status),
    fireInstanceId: queryValue(route.query.fireInstanceId),
    startDate: queryValue(route.query.startDate),
    endDate: queryValue(route.query.endDate),
    page: currentPage.value,
    size: pageSize.value,
  }

  isLoading.value = true
  errorMessage.value = ''

  try {
    const response = await getExternalApiCallHistory(params)

    if (currentRequestId !== listRequestId) {
      return
    }

    historyList.value = Array.isArray(response.data.content) ? response.data.content : []

    totalCount.value = Number(response.data.totalCount || 0)
    scheduleStatusPoll()
  } catch (error) {
    if (currentRequestId !== listRequestId) {
      return
    }

    console.error('External API 호출 이력 조회 실패:', error)

    historyList.value = []
    totalCount.value = 0
    errorMessage.value = 'API 호출 이력을 불러오지 못했습니다.'
  } finally {
    if (currentRequestId === listRequestId) {
      isLoading.value = false
    }
  }
}

// 목록에 실행 중인 이력이 있을 때만 다음 진행 상태 조회를 예약한다.
const scheduleStatusPoll = () => {
  clearTimeout(statusPollTimer)

  if (historyList.value.some((history) => history.status === 'RUNNING')) {
    statusPollTimer = setTimeout(pollExecutionStatuses, STATUS_POLL_INTERVAL)
  }
}

// 실행 중인 이력의 요청 수를 갱신하고, 끝난 실행이 있으면 목록을 다시 조회한다.
const pollExecutionStatuses = async () => {
  const currentRequestId = listRequestId
  const runningHistories = historyList.value.filter((history) => history.status === 'RUNNING')

  try {
    const response = await getExternalApiExecutionStatuses(
      runningHistories.map((history) => history.executionId),
    )

    // 조회하는 동안 목록이 바뀌었거나 화면을 떠났으면 반영하지 않는다.
    if (currentRequestId !== listRequestId) {
      return
    }

    const statuses = new Map(response.data.map((item) => [item.executionId, item]))
    const finishedIds = []

    runningHistories.forEach((history) => {
      const current = statuses.get(history.executionId)

      if (current?.status === 'RUNNING') {
        history.requestCount = current.requestCount
        history.combinationNo = current.combinationNo
      } else {
        finishedIds.push(history.executionId)
      }
    })

    if (finishedIds.length > 0) {
      await fetchCallHistoryList()

      // 끝난 실행의 상세를 보고 있으면 호출 시도 이력과 이어서 실행 위치도 갱신한다.
      if (finishedIds.includes(selectedHistoryId.value)) {
        fetchResumePoint(selectedHistoryId.value)
        await fetchDetailPage(detailPage.value, detailFailedOnly.value)
      }

      return
    }
  } catch (error) {
    if (currentRequestId !== listRequestId) {
      return
    }

    console.error('External API 실행 진행 상태 조회 실패:', error)
  }

  scheduleStatusPoll()
}

// 서버가 보낸 오류 메시지가 있으면 사용하고, 없으면 기본 메시지를 사용한다.
const getResponseMessage = (error, defaultMessage) => {
  const responseMessage = error.response?.data

  return typeof responseMessage === 'string' && responseMessage.trim()
    ? responseMessage
    : defaultMessage
}

const restartHistory = async (history) => {
  if (
    authStore.isGuest ||
    history.status !== 'FAILED' ||
    !history.executionId ||
    isReprocessing.value
  ) {
    return
  }

  const apiName = history.apiName || `API #${history.externalApiId}`

  if (
    !confirm(
      `${apiName}을(를) 최초 실행 설정으로 처음부터 다시 실행하시겠습니까?\n` +
        '이미 성공한 요청도 다시 호출되며, 인증은 현재 설정을 사용합니다.',
    )
  ) {
    return
  }

  restartingExecutionId.value = history.executionId

  try {
    await restartExternalApi(history.executionId)
    toastStore.success('API 재실행 시작', `${apiName} 재실행을 시작했습니다.`)
  } catch (error) {
    toastStore.error(
      'API 재실행 실패',
      getResponseMessage(error, 'API 재실행을 시작하지 못했습니다.'),
    )
  } finally {
    await fetchCallHistoryList()
    await fetchResumePoint(history.executionId)
    restartingExecutionId.value = null
  }
}

const resumeHistory = async (history) => {
  if (
    authStore.isGuest ||
    history.status !== 'FAILED' ||
    !history.executionId ||
    !canResume.value ||
    isReprocessing.value
  ) {
    return
  }

  const apiName = history.apiName || `API #${history.externalApiId}`

  if (
    !confirm(
      `${apiName}을(를) ${resumeStartLabel.value}부터 이어서 실행하시겠습니까?\n` +
        '이미 성공한 조합은 다시 호출하지 않으며, 인증은 현재 설정을 사용합니다.',
    )
  ) {
    return
  }

  resumingExecutionId.value = history.executionId

  try {
    await resumeExternalApi(history.executionId)
    toastStore.success('API 이어서 실행 시작', `${apiName} 이어서 실행을 시작했습니다.`)
  } catch (error) {
    toastStore.error(
      'API 이어서 실행 실패',
      getResponseMessage(error, 'API 이어서 실행을 시작하지 못했습니다.'),
    )
  } finally {
    await fetchCallHistoryList()
    await fetchResumePoint(history.executionId)
    resumingExecutionId.value = null
  }
}

// 실패한 실행이면 이어서 실행할 시작 조합과 남은 조합 수를 조회한다.
const fetchResumePoint = async (executionId) => {
  const currentRequestId = ++resumePointRequestId
  resumePoint.value = null

  // 목록에서 실패가 아닌 실행으로 확인되면 조회하지 않는다.
  const history = historyList.value.find((item) => item.executionId === executionId)

  if (!executionId || (history && history.status !== 'FAILED')) {
    return
  }

  try {
    const response = await getExternalApiResumePoint(executionId)

    if (currentRequestId === resumePointRequestId) {
      resumePoint.value = response.data || null
    }
  } catch (error) {
    // 과거 실행처럼 이어서 실행할 수 없는 경우에는 '처음부터 재실행'만 표시한다.
    if (currentRequestId === resumePointRequestId) {
      resumePoint.value = null
    }

    if (error.response?.status !== 409) {
      console.error('External API 이어서 실행 위치 조회 실패:', error)
    }
  }
}

// 이미 다른 실행으로 재처리한 실패 실행인지 확인한다.
const isAlreadyReprocessed = computed(() => resumePoint.value?.reprocessedYn === 'Y')

const canResume = computed(
  () => resumePoint.value?.remainingCombinationCount > 0 && !isAlreadyReprocessed.value,
)

// 예: '#549 조합', '#549 조합 3페이지'
const resumeStartLabel = computed(() => {
  if (!resumePoint.value) {
    return ''
  }

  const { combinationNo, pageNo } = resumePoint.value

  return pageNo ? `#${combinationNo} 조합 ${pageNo}페이지` : `#${combinationNo} 조합`
})

// 검색
const searchCallHistory = async () => {
  if (
    searchCondition.value.startDate &&
    searchCondition.value.endDate &&
    searchCondition.value.startDate > searchCondition.value.endDate
  ) {
    alert('시작일은 종료일보다 늦을 수 없습니다.')
    return
  }

  await updateRouteQuery({
    externalApiId: searchCondition.value.externalApiId || undefined,
    status: searchCondition.value.status || undefined,
    fireInstanceId: searchCondition.value.fireInstanceId || undefined,
    startDate: searchCondition.value.startDate || undefined,
    endDate: searchCondition.value.endDate || undefined,
    page: '1',
    returnTo: searchCondition.value.fireInstanceId
      ? returnToJobHistory.value || undefined
      : undefined,
  })
}

const resetSearchCondition = async () => {
  searchCondition.value = {
    externalApiId: '',
    status: '',
    fireInstanceId: '',
    startDate: '',
    endDate: '',
  }

  await updateRouteQuery({ page: '1' })
}

// 페이징
const changePage = async (page) => {
  if (page < 1 || page > totalPages.value || page === currentPage.value) {
    return
  }

  await updateRouteQuery({
    externalApiId: queryValue(route.query.externalApiId) || undefined,
    status: queryValue(route.query.status) || undefined,
    fireInstanceId: queryValue(route.query.fireInstanceId) || undefined,
    startDate: queryValue(route.query.startDate) || undefined,
    endDate: queryValue(route.query.endDate) || undefined,
    page: String(page),
    returnTo: returnToJobHistory.value || undefined,
  })
}

// 상세
const toggleHistoryDetail = async (executionId) => {
  const selectedExecutionId = selectedHistoryId.value === executionId ? undefined : executionId

  await router.replace({
    path: '/externalApi/history',
    query: {
      ...route.query,
      selectedExecutionId,
    },
  })
}

// 화면 표시용 변환
const formatRunMillis = (runMillis) => {
  const millis = Number(runMillis)

  // 실행 중이면 전체 시간이 아직 없다.
  if (runMillis == null || !Number.isFinite(millis)) {
    return '-'
  }

  if (millis < 1000) {
    return `${millis}ms`
  }

  const seconds = millis / 1000

  return Number.isInteger(seconds) ? `${seconds}초` : `${seconds.toFixed(2)}초`
}

const formatDateTime = (dateTime) => {
  if (!dateTime) {
    return '-'
  }

  return String(dateTime).replace('T', ' ').substring(0, 19)
}

const getExecutionType = (fireInstanceId) => {
  return fireInstanceId ? '스케줄 실행' : '즉시 실행'
}

// 재처리 방식을 표시한다. 일반 실행은 '-'로 표시한다.
const getReprocessType = (reprocessMode) => {
  if (reprocessMode === 'RESUME') {
    return '이어서 실행'
  }

  if (reprocessMode === 'RESTART') {
    return '처음부터 재실행'
  }

  return '-'
}

// 실행 ID(UUID)는 앞 8자리만 표시하고 전체 값은 마우스를 올렸을 때 보여 준다.
const formatExecutionId = (executionId) => {
  return executionId ? executionId.substring(0, 8) : '-'
}

// Job 실행 이력에서 이동한 경우에만 복귀 경로를 사용한다.
const returnToJobHistory = computed(() => {
  const returnTo = route.query.returnTo

  if (typeof returnTo !== 'string') {
    return ''
  }

  // 임의의 외부 URL이나 다른 페이지로 이동하지 않도록 경로를 제한한다.
  if (!/^\/JobHistory(?:\?|$)/.test(returnTo)) {
    return ''
  }

  return returnTo
})

const goJobHistory = () => {
  if (!returnToJobHistory.value) {
    return
  }

  router.push(returnToJobHistory.value)
}

// 선택한 API 실행에서 수집한 Raw Data 목록으로 이동한다.
const goRawDataList = (executionId) => {
  if (!executionId) {
    return
  }

  // 1. 현재 API 호출 이력 화면의 URL을 복귀 경로로 사용한다.
  const returnTo = route.fullPath

  // 2. 실행 식별자를 전달하여 Raw Data 목록으로 이동한다.
  router.push({
    path: '/raw-data',
    query: {
      executionId,
      returnTo,
    },
  })
}

// External API 검색조건 목록 조회
const fetchExternalApiOptions = async () => {
  try {
    const response = await getExternalApiList()
    externalApiList.value = Array.isArray(response.data) ? response.data : []
  } catch (error) {
    console.error('External API 목록 조회 실패:', error)
    errorMessage.value = 'External API 목록을 불러오지 못했습니다.'
  }
}

onMounted(() => {
  fetchExternalApiOptions()
})

watch(
  [
    () => route.query.externalApiId,
    () => route.query.status,
    () => route.query.fireInstanceId,
    () => route.query.startDate,
    () => route.query.endDate,
    () => route.query.page,
  ],
  () => {
    applyRouteQuery()
    fetchCallHistoryList()
  },
  { immediate: true },
)

// 선택한 실행의 호출 시도 이력과 이어서 실행할 위치를 처음부터 조회한다.
const fetchHistoryDetail = async (executionId) => {
  detailRequestId++
  detailList.value = []
  detailPage.value = 1
  detailFailedOnly.value = false
  detailTotalCount.value = 0
  detailFailedCount.value = 0
  detailLoading.value = false

  fetchResumePoint(executionId)

  if (executionId) {
    await fetchDetailPage(1, false)
  }
}

// 선택한 실행의 호출 시도 이력 한 페이지를 조회한다. 실패하면 보던 페이지를 유지한다.
const fetchDetailPage = async (page, failedOnly) => {
  const currentRequestId = ++detailRequestId

  detailLoading.value = true

  try {
    const response = await getExternalApiCallHistoryDetail({
      executionId: selectedHistoryId.value,
      failedOnly,
      page,
      size: DETAIL_PAGE_SIZE,
    })

    if (currentRequestId !== detailRequestId) {
      return
    }

    detailList.value = Array.isArray(response.data.content) ? response.data.content : []
    detailTotalCount.value = Number(response.data.totalCount || 0)
    detailFailedCount.value = Number(response.data.failedCount || 0)
    detailPage.value = page
    detailFailedOnly.value = failedOnly

    // v-for 안의 ref는 배열로 담긴다. 새 페이지는 맨 위부터 보여 준다.
    detailScrollRef.value?.[0]?.scrollTo(0, 0)
  } catch (error) {
    if (currentRequestId !== detailRequestId) {
      return
    }

    console.error('External API 호출 상세 이력 조회 실패:', error)
    toastStore.error('호출 시도 이력 조회 실패', '호출 시도 이력을 불러오지 못했습니다.')
  } finally {
    if (currentRequestId === detailRequestId) {
      detailLoading.value = false
    }
  }
}

watch(
  () => route.query.selectedExecutionId,
  (selectedExecutionId) => {
    selectedHistoryId.value =
      typeof selectedExecutionId === 'string' && selectedExecutionId ? selectedExecutionId : null

    fetchHistoryDetail(selectedHistoryId.value)
  },
  { immediate: true },
)

onUnmounted(() => {
  clearTimeout(statusPollTimer)
  listRequestId++
  detailRequestId++
  resumePointRequestId++
})
</script>

<template>
  <div class="space-y-4">
    <!-- 검색조건 -->
    <div class="rounded-lg border border-gray-200 bg-white p-4">
      <div class="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div class="min-w-0 flex-[1_1_9rem]">
          <label class="mb-1 block text-sm font-medium text-gray-700">External API</label>

          <select
            v-model="searchCondition.externalApiId"
            class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
          >
            <option value="">전체 API</option>

            <option
              v-for="api in externalApiList"
              :key="api.externalApiId"
              :value="String(api.externalApiId)"
            >
              {{ api.apiName }}
            </option>
          </select>
        </div>

        <div class="min-w-0 flex-[1_1_9rem]">
          <label class="mb-1 block text-sm font-medium text-gray-700">호출 상태</label>

          <select
            v-model="searchCondition.status"
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
          >
            <option value="">전체</option>
            <option value="SUCCESS">성공</option>
            <option value="FAILED">실패</option>
            <option value="RUNNING">실행 중</option>
          </select>
        </div>

        <div class="min-w-0 flex-[1_1_9rem]">
          <label class="mb-1 block text-sm font-medium text-gray-700">처리 시작일</label>

          <input
            v-model="searchCondition.startDate"
            type="date"
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
          />
        </div>

        <div class="min-w-0 flex-[1_1_9rem]">
          <label class="mb-1 block text-sm font-medium text-gray-700">처리 종료일</label>

          <input
            v-model="searchCondition.endDate"
            type="date"
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
          />
        </div>

        <div class="ml-auto flex max-w-full flex-wrap justify-end gap-2 whitespace-nowrap">
          <button
            type="button"
            class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            @click="resetSearchCondition"
          >
            초기화
          </button>

          <button
            type="button"
            class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
            @click="searchCallHistory"
          >
            조회
          </button>
        </div>
      </div>
    </div>

    <!-- Job 실행 이력에서 이동한 경우 -->
    <div
      v-if="searchCondition.fireInstanceId"
      class="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-sm font-medium text-blue-900">Job 실행 기준으로 조회 중</div>

          <div class="mt-1 break-all text-xs text-blue-700">
            Fire Instance ID: {{ searchCondition.fireInstanceId }}
          </div>
        </div>

        <button
          v-if="returnToJobHistory"
          type="button"
          class="shrink-0 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          @click="goJobHistory"
        >
          ← Job 실행 이력으로 돌아가기
        </button>
      </div>
    </div>

    <!-- 호출 이력 -->
    <div
      v-if="historyList.length > 0"
      class="overflow-x-auto rounded-lg border border-gray-200 bg-white"
      :class="totalPages > 1 ? 'min-h-[592px]' : 'min-h-[420px]'"
    >
      <table class="w-full min-w-[1150px] table-fixed text-sm">
        <!-- 페이지마다 열 너비가 달라지지 않도록 고정한다. 너비가 없는 열은 남는 공간을 나눠 쓴다. -->
        <colgroup>
          <col class="w-[96px]" />
          <col />
          <col class="w-[172px]" />
          <col class="w-[84px]" />
          <col class="w-[88px]" />
          <col class="w-[76px]" />
          <col class="w-[92px]" />
          <col class="w-[92px]" />
          <col class="w-[112px]" />
          <col class="w-[136px]" />
          <col class="w-[84px]" />
        </colgroup>
        <thead class="border-b border-gray-200 bg-gray-50">
          <tr>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              실행 ID
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              API명
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              시작시간
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              상태
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              요청횟수
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              재시도
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              전체시간
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              API시간
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              실행 구분
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              재처리
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              상세
            </th>
          </tr>
        </thead>

        <tbody class="divide-y divide-gray-100">
          <template v-for="history in historyList" :key="history.executionId">
            <tr class="transition-colors hover:bg-gray-50">
              <td
                class="whitespace-nowrap px-4 py-3 text-center font-mono text-xs text-gray-600"
                :title="history.executionId"
              >
                {{ formatExecutionId(history.executionId) }}
              </td>

              <td
                class="truncate px-4 py-3 text-center font-medium text-gray-900"
                :title="history.apiName || `API #${history.externalApiId}`"
              >
                {{ history.apiName || `API #${history.externalApiId}` }}
              </td>

              <td class="whitespace-nowrap px-4 py-3 text-center text-gray-600">
                {{ formatDateTime(history.startedAt) }}
              </td>

              <td class="px-4 py-3 text-center">
                <span
                  v-if="history.status === 'SUCCESS'"
                  class="inline-flex rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium text-green-700"
                >
                  성공
                </span>

                <span
                  v-else-if="history.status === 'FAILED'"
                  class="inline-flex rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-700"
                >
                  실패
                </span>

                <span
                  v-else-if="history.status === 'RUNNING'"
                  class="inline-flex whitespace-nowrap rounded-full bg-blue-100 px-2.5 py-1 text-xs font-medium text-blue-700"
                >
                  실행 중
                </span>

                <span
                  v-else
                  class="inline-flex rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700"
                >
                  {{ history.status }}
                </span>
              </td>

              <td class="px-4 py-3 text-center text-gray-600">
                {{ history.requestCount }}회

                <!-- 실행 중이면 현재 처리 중인 파라미터 조합을 함께 표시한다. -->
                <div
                  v-if="history.status === 'RUNNING' && history.combinationNo"
                  class="whitespace-nowrap text-xs text-gray-400"
                >
                  #{{ history.combinationNo }} 조합
                </div>
              </td>

              <td class="px-4 py-3 text-center text-gray-600">{{ history.retryCount }}회</td>

              <td class="whitespace-nowrap px-4 py-3 text-center text-gray-600">
                {{ formatRunMillis(history.totalRunMillis) }}
              </td>

              <td class="whitespace-nowrap px-4 py-3 text-center text-gray-600">
                {{ formatRunMillis(history.apiRunMillis) }}
              </td>

              <td class="whitespace-nowrap px-4 py-3 text-center text-gray-600">
                {{ getExecutionType(history.fireInstanceId) }}
              </td>

              <td class="whitespace-nowrap px-4 py-3 text-center text-gray-600">
                {{ getReprocessType(history.reprocessMode) }}
              </td>

              <td class="px-4 py-3 text-center">
                <button
                  type="button"
                  class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  @click="toggleHistoryDetail(history.executionId)"
                >
                  {{ selectedHistoryId === history.executionId ? '닫기' : '상세' }}
                </button>
              </td>
            </tr>

            <!-- 상세 -->
            <tr v-if="selectedHistoryId === history.executionId">
              <td colspan="11" class="bg-gray-50 p-4">
                <div
                  v-if="history.status === 'FAILED'"
                  class="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 p-3"
                >
                  <div class="min-w-0 flex-1">
                    <div class="mb-1 text-sm font-semibold text-red-700">실행 실패 사유</div>

                    <div class="break-all text-sm text-red-700">
                      {{ history.errorMessage || '기록된 실패 사유가 없습니다.' }}
                    </div>

                    <!-- 이어서 실행할 시작 지점 또는 이미 재처리했다는 안내를 표시한다. -->
                    <div v-if="isAlreadyReprocessed" class="mt-1 text-sm text-red-900">
                      이미 재처리한 실행입니다. 가장 최근 재처리 실행에서 다시 시도하세요.
                    </div>
                    <div v-else-if="canResume" class="mt-1 text-sm text-red-900">
                      전체 {{ resumePoint.totalCombinationCount }}개 조합 중
                      {{ resumeStartLabel }}부터 이어서 실행할 수 있습니다. (남은 조합
                      {{ resumePoint.remainingCombinationCount }}개)
                    </div>
                  </div>

                  <div v-if="history.executionId" class="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      :disabled="authStore.isGuest || isReprocessing || isAlreadyReprocessed"
                      class="rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                      @click="restartHistory(history)"
                    >
                      {{
                        restartingExecutionId === history.executionId
                          ? '요청 중…'
                          : '처음부터 재실행'
                      }}
                    </button>

                    <button
                      v-if="canResume"
                      type="button"
                      :disabled="authStore.isGuest || isReprocessing"
                      class="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
                      @click="resumeHistory(history)"
                    >
                      {{
                        resumingExecutionId === history.executionId
                          ? '요청 중…'
                          : `이어서 실행 (${resumePoint.remainingCombinationCount}개 조합)`
                      }}
                    </button>
                  </div>
                </div>

                <div class="rounded-lg border border-gray-200 bg-white p-4">
                  <div class="mb-3 flex flex-wrap items-center gap-3 sm:justify-between">
                    <h4 class="text-sm font-semibold text-gray-800">호출 시도 이력</h4>
                    <div v-if="detailTotalCount > 0" class="flex gap-1">
                      <button
                        v-for="option in [
                          { failedOnly: false, label: '전체', count: detailTotalCount },
                          { failedOnly: true, label: '실패', count: detailFailedCount },
                        ]"
                        :key="option.label"
                        type="button"
                        :aria-pressed="detailFailedOnly === option.failedOnly"
                        class="rounded-md border px-3 py-1.5 text-xs font-medium"
                        :class="
                          detailFailedOnly === option.failedOnly
                            ? 'border-gray-900 bg-gray-900 text-white'
                            : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                        "
                        @click="fetchDetailPage(1, option.failedOnly)"
                      >
                        {{ option.label }} {{ option.count.toLocaleString() }}건
                      </button>
                    </div>
                  </div>

                  <div
                    v-if="detailLoading && detailList.length === 0"
                    class="py-4 text-sm text-gray-500"
                  >
                    호출 이력을 불러오는 중입니다.
                  </div>

                  <div
                    v-else-if="detailList.length > 0"
                    ref="detailScrollRef"
                    class="overflow-auto [contain:inline-size] [scrollbar-gutter:stable] rounded-md border border-gray-200"
                    :class="detailTotalPages > 1 ? 'h-[480px]' : 'max-h-[480px]'"
                  >
                    <table class="w-full min-w-[960px] table-fixed text-sm">
                      <!-- 페이지마다 내용 길이가 달라도 열 너비가 바뀌지 않도록 고정한다. 오류 열은 남은 너비를 쓴다. -->
                      <colgroup>
                        <col class="w-[7%]" />
                        <col class="w-[7%]" />
                        <col class="w-[6%]" />
                        <col class="w-[9%]" />
                        <col class="w-[7%]" />
                        <col class="w-[6%]" />
                        <col class="w-[15%]" />
                        <col class="w-[8%]" />
                        <col />
                      </colgroup>
                      <thead
                        class="sticky top-0 z-10 whitespace-nowrap border-b border-gray-200 bg-gray-50"
                      >
                        <tr>
                          <th class="px-3 py-2 text-center text-xs font-semibold text-gray-500">
                            요청순번
                          </th>
                          <!-- 파라미터 조합 순번. 이어서 실행해도 최초 실행과 같은 번호를 사용한다. -->
                          <th class="px-3 py-2 text-center text-xs font-semibold text-gray-500">
                            조합
                          </th>
                          <!-- 페이징 요청 시 실제 페이지 번호를 표시한다. -->
                          <th class="px-3 py-2 text-center text-xs font-semibold text-gray-500">
                            페이지
                          </th>
                          <th class="px-3 py-2 text-center text-xs font-semibold text-gray-500">
                            호출 구분
                          </th>
                          <th class="px-3 py-2 text-center text-xs font-semibold text-gray-500">
                            상태
                          </th>
                          <th class="px-3 py-2 text-center text-xs font-semibold text-gray-500">
                            HTTP
                          </th>
                          <th class="px-3 py-2 text-center text-xs font-semibold text-gray-500">
                            시작시간
                          </th>
                          <th class="px-3 py-2 text-center text-xs font-semibold text-gray-500">
                            호출시간
                          </th>
                          <th class="px-3 py-2 text-center text-xs font-semibold text-gray-500">
                            오류
                          </th>
                        </tr>
                      </thead>

                      <tbody class="divide-y divide-gray-100">
                        <tr
                          v-for="detail in detailList"
                          :key="detail.apiCallLogId"
                          class="cursor-pointer transition-colors hover:bg-gray-100"
                          @click="openAttemptDetail(detail.apiCallLogId)"
                        >
                          <td class="px-3 py-2 text-center text-gray-600">
                            {{ detail.requestSequence }}
                          </td>

                          <td class="px-3 py-2 text-center text-gray-600">
                            {{ detail.combinationNo ? `#${detail.combinationNo}` : '-' }}
                          </td>

                          <!-- 페이징을 사용하지 않은 경우에는 '-'를 표시한다. -->
                          <td class="px-3 py-2 text-center text-gray-600">
                            {{ detail.pageNo ?? '-' }}
                          </td>

                          <td class="px-3 py-2 text-center text-gray-600">
                            {{
                              detail.attemptNo === 1
                                ? '최초 호출'
                                : `재시도 ${detail.attemptNo - 1}`
                            }}
                          </td>

                          <td class="px-3 py-2 text-center">
                            <span
                              v-if="detail.status === 'SUCCESS'"
                              class="inline-flex rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700"
                            >
                              성공
                            </span>

                            <span
                              v-else
                              class="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700"
                            >
                              실패
                            </span>
                          </td>

                          <td class="px-3 py-2 text-center text-gray-600">
                            {{ detail.httpStatus ?? '-' }}
                          </td>

                          <td class="whitespace-nowrap px-3 py-2 text-center text-gray-600">
                            {{ formatDateTime(detail.startedAt) }}
                          </td>

                          <td class="whitespace-nowrap px-3 py-2 text-center text-gray-600">
                            {{ formatRunMillis(detail.runMillis) }}
                          </td>

                          <td class="px-3 py-2 text-gray-600">
                            <div class="flex items-center justify-between gap-2">
                              <div
                                class="min-w-0 flex-1 truncate"
                                :title="detail.errorMessage || ''"
                              >
                                {{ detail.errorMessage || '-' }}
                              </div>

                              <!-- 행 클릭 기능을 안내하고 키보드 접근성을 제공한다. -->
                              <button
                                type="button"
                                class="shrink-0 rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-200 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900"
                                :aria-label="`요청 ${detail.requestSequence}, ${detail.attemptNo === 1 ? '최초 호출' : `재시도 ${detail.attemptNo - 1}`} 상세 보기`"
                                title="HTTP 요청 상세 보기"
                                @click.stop="openAttemptDetail(detail.apiCallLogId)"
                              >
                                <svg
                                  xmlns="http://www.w3.org/2000/svg"
                                  class="h-4 w-4"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  stroke-width="2"
                                  stroke-linecap="round"
                                  stroke-linejoin="round"
                                  aria-hidden="true"
                                >
                                  <path d="m9 18 6-6-6-6" />
                                </svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div v-else class="py-4 text-sm text-gray-500">
                    {{
                      detailFailedOnly ? '실패한 호출이 없습니다.' : '호출 시도 이력이 없습니다.'
                    }}
                  </div>

                  <!-- 호출 시도 이력 건수와 페이징 -->
                  <div
                    v-if="detailList.length > 0"
                    class="mt-3 flex flex-col items-start gap-2 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center"
                  >
                    <span class="text-xs text-gray-500">{{ detailRangeLabel }}</span>

                    <TablePagination
                      v-if="detailTotalPages > 1"
                      small
                      :current-page="detailPage"
                      :total-pages="detailTotalPages"
                      @change="(page) => fetchDetailPage(page, detailFailedOnly)"
                    />
                  </div>
                </div>

                <!-- Raw Data 목록 이동 -->
                <div class="mt-4 flex justify-end border-t border-gray-200 pt-4">
                  <button
                    type="button"
                    :disabled="!history.executionId || history.status === 'RUNNING'"
                    class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    @click="goRawDataList(history.executionId)"
                  >
                    Raw Data 보기 →
                  </button>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <!-- 빈 상태 -->
    <div
      v-else
      class="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-12 text-center"
    >
      <p class="text-sm font-medium text-gray-700">External API 호출 이력이 없습니다.</p>

      <p class="mt-1 text-sm text-gray-500">조건을 변경하여 다시 조회해보세요.</p>
    </div>

    <!-- 페이징 -->
    <TablePagination
      v-if="totalCount > 0"
      :current-page="currentPage"
      :total-pages="totalPages"
      @change="changePage"
    />

    <Teleport to="body">
      <!-- HTTP 요청 및 응답 상세 모달 -->
      <div
        v-if="isAttemptModalOpen"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        @click.self="closeAttemptDetail"
      >
        <div
          ref="attemptModalRef"
          role="dialog"
          aria-modal="true"
          aria-labelledby="attempt-modal-title"
          tabindex="-1"
          class="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg bg-white shadow-xl outline-none"
          @keydown.esc.stop="closeAttemptDetail"
        >
          <!-- 헤더 -->
          <div class="flex items-center justify-between border-b border-gray-200 px-5 py-4">
            <h3 id="attempt-modal-title" class="text-base font-semibold text-gray-900">
              HTTP 요청 및 응답 상세
            </h3>

            <button
              type="button"
              class="rounded-md px-2 py-1 text-gray-500 hover:bg-gray-100"
              aria-label="닫기"
              @click="closeAttemptDetail"
            >
              ✕
            </button>
          </div>

          <!-- 본문 -->
          <div class="space-y-5 overflow-y-auto p-5">
            <div v-if="attemptDetailLoading" class="py-8 text-center text-sm text-gray-500">
              상세 정보를 불러오는 중입니다.
            </div>

            <div
              v-else-if="attemptDetailError"
              role="alert"
              class="rounded-md bg-red-50 p-4 text-sm text-red-700"
            >
              {{ attemptDetailError }}
            </div>

            <template v-else-if="attemptDetail">
              <!-- 호출 결과 -->
              <section>
                <h4 class="mb-3 text-sm font-semibold text-gray-800">호출 정보</h4>

                <div
                  class="grid grid-cols-2 gap-4 rounded-md bg-gray-50 p-4 text-sm sm:grid-cols-4"
                >
                  <div>
                    <div class="text-xs text-gray-500">요청순번</div>
                    <div class="mt-1 font-medium">{{ attemptDetail.requestSequence ?? '-' }}</div>
                  </div>

                  <div>
                    <div class="text-xs text-gray-500">페이지</div>
                    <div class="mt-1 font-medium">{{ attemptDetail.pageNo ?? '-' }}</div>
                  </div>

                  <div>
                    <div class="text-xs text-gray-500">호출 구분</div>
                    <div class="mt-1 font-medium">
                      {{
                        attemptDetail.attemptNo === 1
                          ? '최초 호출'
                          : `재시도 ${attemptDetail.attemptNo - 1}`
                      }}
                    </div>
                  </div>

                  <div>
                    <div class="text-xs text-gray-500">상태</div>
                    <div class="mt-1 font-medium">{{ attemptDetail.status || '-' }}</div>
                  </div>

                  <div>
                    <div class="text-xs text-gray-500">HTTP</div>
                    <div class="mt-1 font-medium">{{ attemptDetail.httpStatus ?? '-' }}</div>
                  </div>

                  <div>
                    <div class="text-xs text-gray-500">호출 시간</div>
                    <div class="mt-1 font-medium">
                      {{ formatRunMillis(attemptDetail.runMillis) }}
                    </div>
                  </div>

                  <div class="col-span-2">
                    <div class="text-xs text-gray-500">시작시간</div>
                    <div class="mt-1 font-medium">
                      {{ formatDateTime(attemptDetail.startedAt) }}
                    </div>
                  </div>
                </div>
              </section>

              <!-- 요청 URL -->
              <section>
                <h4 class="mb-3 text-sm font-semibold text-gray-800">요청 정보</h4>

                <template v-if="attemptDetail.requestId">
                  <div class="mb-2 text-sm font-medium">
                    {{ attemptDetail.requestMethod || '-' }}
                  </div>
                  <div class="break-all rounded-md bg-gray-50 p-3 text-sm text-gray-700">
                    {{ attemptDetail.requestUrl || '-' }}
                  </div>
                </template>

                <p v-else class="text-sm text-gray-500">이 호출에 저장된 요청 정보가 없습니다.</p>
              </section>

              <!-- 요청 파라미터 -->
              <section>
                <h4 class="mb-3 text-sm font-semibold text-gray-800">요청 파라미터</h4>

                <div
                  v-if="attemptDetail.params.length > 0"
                  class="overflow-x-auto rounded-md border border-gray-200"
                >
                  <table class="w-full text-sm">
                    <thead class="bg-gray-50 text-xs text-gray-500">
                      <tr>
                        <th class="px-3 py-2 text-left">위치</th>
                        <th class="px-3 py-2 text-left">이름</th>
                        <th class="px-3 py-2 text-left">값</th>
                      </tr>
                    </thead>

                    <tbody class="divide-y divide-gray-100">
                      <tr v-for="param in attemptDetail.params" :key="param.requestParamId">
                        <td class="px-3 py-2">{{ param.paramLocation }}</td>
                        <td class="break-all px-3 py-2">{{ param.paramName }}</td>
                        <td class="break-all px-3 py-2">{{ param.paramValue ?? '-' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <p v-else class="text-sm text-gray-500">저장된 요청 파라미터가 없습니다.</p>
              </section>

              <!-- 오류 메시지 -->
              <section v-if="attemptDetail.errorMessage">
                <h4 class="mb-3 text-sm font-semibold text-gray-800">오류 정보</h4>

                <div
                  class="whitespace-pre-wrap break-all rounded-md bg-red-50 p-3 text-sm text-red-700"
                >
                  {{ attemptDetail.errorMessage }}
                </div>
              </section>
            </template>
          </div>

          <!-- 하단 -->
          <div class="flex justify-end gap-2 border-t border-gray-200 px-5 py-4">
            <button
              v-if="attemptDetail?.rawDataId"
              type="button"
              class="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              @click="goAttemptRawDataDetail"
            >
              Raw Data 상세 보기
            </button>

            <button
              type="button"
              class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
              @click="closeAttemptDetail"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
