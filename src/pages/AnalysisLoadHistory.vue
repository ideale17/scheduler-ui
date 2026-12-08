<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getAnalysisLoadHistory } from '@/api/analysisLoadApi'
import { getAnalysisModelList } from '@/api/analysisModelApi'
import { getExternalApiList } from '@/api/externalApi'

// 화면 상태
const route = useRoute()
const router = useRouter()

const historyList = ref([])
const selectedHistoryId = ref(null)
const isLoading = ref(false)
const errorMessage = ref('')

// 검색조건 목록
const externalApiList = ref([])
const analysisModelList = ref([])

// 최신 요청만 결과에 반영하기 위한 식별자
let listRequestId = 0

const searchCondition = ref({
  externalApiId: '',
  analysisModelId: '',
  status: '',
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

const visiblePages = computed(() => {
  const maxVisiblePages = 5

  let startPage = Math.max(currentPage.value - Math.floor(maxVisiblePages / 2), 1)
  let endPage = startPage + maxVisiblePages - 1

  if (endPage > totalPages.value) {
    endPage = totalPages.value
    startPage = Math.max(endPage - maxVisiblePages + 1, 1)
  }

  const pages = []

  for (let page = startPage; page <= endPage; page++) {
    pages.push(page)
  }

  return pages
})

// URL Query를 화면의 검색조건과 페이지에 반영한다.
const applyRouteQuery = () => {
  searchCondition.value = {
    externalApiId: queryValue(route.query.externalApiId),
    analysisModelId: queryValue(route.query.analysisModelId),
    status: queryValue(route.query.status),
    startDate: queryValue(route.query.startDate),
    endDate: queryValue(route.query.endDate),
  }
}

// 현재 검색조건과 페이지를 URL Query에 반영한다.
const updateRouteQuery = async (query) => {
  const target = router.resolve({
    path: '/analysis-load/history',
    query,
  })

  if (target.fullPath === route.fullPath) {
    await fetchLoadHistoryList()
    return
  }

  await router.push({
    path: '/analysis-load/history',
    query,
  })
}

// 적재 실행 이력 조회
const fetchLoadHistoryList = async () => {
  const currentRequestId = ++listRequestId

  // URL에 확정된 조건만 조회에 사용한다.
  const params = {
    externalApiId: queryValue(route.query.externalApiId),
    analysisModelId: queryValue(route.query.analysisModelId),
    status: queryValue(route.query.status),
    startDate: queryValue(route.query.startDate),
    endDate: queryValue(route.query.endDate),
    page: currentPage.value,
    size: pageSize.value,
  }

  isLoading.value = true
  errorMessage.value = ''

  try {
    const response = await getAnalysisLoadHistory(params)

    if (currentRequestId !== listRequestId) {
      return
    }

    historyList.value = Array.isArray(response.data.content) ? response.data.content : []

    totalCount.value = Number(response.data.totalCount || 0)
  } catch (error) {
    if (currentRequestId !== listRequestId) {
      return
    }

    console.error('적재 실행 이력 조회 실패:', error)

    historyList.value = []
    totalCount.value = 0
    errorMessage.value =
      typeof error.response?.data === 'string'
        ? error.response.data
        : '적재 실행 이력을 불러오지 못했습니다.'
  } finally {
    if (currentRequestId === listRequestId) {
      isLoading.value = false
    }
  }
}

// 검색
const searchLoadHistory = async () => {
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
    analysisModelId: searchCondition.value.analysisModelId || undefined,
    status: searchCondition.value.status || undefined,
    startDate: searchCondition.value.startDate || undefined,
    endDate: searchCondition.value.endDate || undefined,
    page: '1',
  })
}

const resetSearchCondition = async () => {
  searchCondition.value = {
    externalApiId: '',
    analysisModelId: '',
    status: '',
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
    analysisModelId: queryValue(route.query.analysisModelId) || undefined,
    status: queryValue(route.query.status) || undefined,
    startDate: queryValue(route.query.startDate) || undefined,
    endDate: queryValue(route.query.endDate) || undefined,
    page: String(page),
  })
}

// 상세
const toggleHistoryDetail = async (analysisLoadSourceId) => {
  const selectedLoadSourceId =
    selectedHistoryId.value === analysisLoadSourceId ? undefined : String(analysisLoadSourceId)

  await router.replace({
    path: '/analysis-load/history',
    query: {
      ...route.query,
      selectedLoadSourceId,
    },
  })
}

// 화면 표시용 변환
const getLoadMode = (loadMode) => {
  if (loadMode === 'AUTO') {
    return '자동'
  }

  if (loadMode === 'MANUAL') {
    return '수동'
  }

  return '-'
}

const formatDateTime = (dateTime) => {
  if (!dateTime) {
    return '-'
  }

  return String(dateTime).replace('T', ' ').substring(0, 19)
}

// 검색조건 목록 조회
const fetchSearchOptions = async () => {
  try {
    const [apiResponse, modelResponse] = await Promise.all([
      getExternalApiList(),
      getAnalysisModelList(),
    ])

    externalApiList.value = Array.isArray(apiResponse.data) ? apiResponse.data : []
    analysisModelList.value = Array.isArray(modelResponse.data) ? modelResponse.data : []
  } catch (error) {
    console.error('적재 실행 이력 검색조건 조회 실패:', error)
    errorMessage.value = '검색조건 목록을 불러오지 못했습니다.'
  }
}

onMounted(() => {
  fetchSearchOptions()
})

watch(
  [
    () => route.query.externalApiId,
    () => route.query.analysisModelId,
    () => route.query.status,
    () => route.query.startDate,
    () => route.query.endDate,
    () => route.query.page,
  ],
  () => {
    applyRouteQuery()
    fetchLoadHistoryList()
  },
  { immediate: true },
)

watch(
  () => route.query.selectedLoadSourceId,
  (selectedLoadSourceId) => {
    const id = Number(selectedLoadSourceId)

    selectedHistoryId.value = Number.isSafeInteger(id) && id > 0 ? id : null
  },
  { immediate: true },
)

onUnmounted(() => {
  listRequestId++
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
          <label class="mb-1 block text-sm font-medium text-gray-700">적재 모델</label>

          <select
            v-model="searchCondition.analysisModelId"
            class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
          >
            <option value="">전체 모델</option>

            <option
              v-for="model in analysisModelList"
              :key="model.analysisModelId"
              :value="String(model.analysisModelId)"
            >
              {{ model.modelName }}
            </option>
          </select>
        </div>

        <div class="min-w-0 flex-[1_1_9rem]">
          <label class="mb-1 block text-sm font-medium text-gray-700">적재 상태</label>

          <select
            v-model="searchCondition.status"
            class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
          >
            <option value="">전체</option>
            <option value="SUCCESS">성공</option>
            <option value="FAILED">실패</option>
            <option value="PENDING">대기</option>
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
            @click="searchLoadHistory"
          >
            조회
          </button>
        </div>
      </div>
    </div>

    <!-- 조회 오류 -->
    <div
      v-if="errorMessage"
      class="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {{ errorMessage }}
    </div>

    <!-- 로딩 -->
    <div
      v-if="isLoading"
      class="rounded-lg border border-gray-200 bg-white px-6 py-10 text-center text-sm text-gray-500"
    >
      적재 실행 이력을 불러오는 중입니다.
    </div>

    <!-- 적재 실행 이력 -->
    <div
      v-else-if="historyList.length > 0"
      class="min-h-[420px] overflow-x-auto rounded-lg border border-gray-200 bg-white"
    >
      <table class="w-full text-sm">
        <thead class="border-b border-gray-200 bg-gray-50">
          <tr>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              Raw Data ID
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              API명
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              적재 모델
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              버전
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              적재 방식
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              상태
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              적재 건수
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              처리 일시
            </th>
            <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
              상세
            </th>
          </tr>
        </thead>

        <tbody class="divide-y divide-gray-100">
          <template v-for="history in historyList" :key="history.analysisLoadSourceId">
            <tr class="transition-colors hover:bg-gray-50">
              <td class="px-4 py-3 text-center text-gray-600">{{ history.rawDataId }}</td>

              <td class="px-4 py-3 text-center font-medium text-gray-900">
                {{ history.apiName || `API #${history.externalApiId}` }}
              </td>

              <td class="px-4 py-3 text-center text-gray-700">{{ history.modelName }}</td>

              <td class="px-4 py-3 text-center text-gray-600">v{{ history.modelVersionNo }}</td>

              <td class="px-4 py-3 text-center text-gray-600">
                {{ getLoadMode(history.loadMode) }}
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
                  v-else-if="history.status === 'PENDING'"
                  class="inline-flex rounded-full bg-yellow-100 px-2.5 py-1 text-xs font-medium text-yellow-700"
                >
                  대기
                </span>

                <span
                  v-else-if="history.status === 'RUNNING'"
                  class="inline-flex rounded-full bg-blue-100 px-2.5 py-1 text-xs font-medium text-blue-700"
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
                {{ history.status === 'SUCCESS' ? `${history.loadedCount ?? 0}건` : '-' }}
              </td>

              <td class="whitespace-nowrap px-4 py-3 text-center text-gray-600">
                {{ formatDateTime(history.processedAt) }}
              </td>

              <td class="px-4 py-3 text-center">
                <button
                  v-if="history.status === 'FAILED'"
                  type="button"
                  class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  @click="toggleHistoryDetail(history.analysisLoadSourceId)"
                >
                  {{ selectedHistoryId === history.analysisLoadSourceId ? '닫기' : '상세' }}
                </button>

                <span v-else class="text-gray-400">-</span>
              </td>
            </tr>

            <!-- 상세 -->
            <tr
              v-if="
                history.status === 'FAILED' && selectedHistoryId === history.analysisLoadSourceId
              "
            >
              <td colspan="9" class="bg-gray-50 p-4">
                <div class="rounded-md border border-red-200 bg-red-50 p-3">
                  <div class="mb-1 text-sm font-semibold text-red-700">적재 실패 사유</div>

                  <div class="whitespace-pre-wrap break-all text-sm text-red-700">
                    {{ history.errorMessage || '기록된 실패 사유가 없습니다.' }}
                  </div>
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
      <p class="text-sm font-medium text-gray-700">적재 실행 이력이 없습니다.</p>

      <p class="mt-1 text-sm text-gray-500">조건을 변경하여 다시 조회해보세요.</p>
    </div>

    <!-- 페이징 -->
    <div v-if="!isLoading && totalCount > 0" class="flex items-center justify-center gap-2">
      <button
        type="button"
        :disabled="currentPage === 1"
        class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
        @click="changePage(currentPage - 1)"
      >
        이전
      </button>

      <button
        v-for="page in visiblePages"
        :key="page"
        type="button"
        class="min-w-9 rounded-md border px-3 py-1.5 text-sm"
        :class="
          currentPage === page
            ? 'border-gray-900 bg-gray-900 text-white'
            : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
        "
        @click="changePage(page)"
      >
        {{ page }}
      </button>

      <button
        type="button"
        :disabled="currentPage === totalPages"
        class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
        @click="changePage(currentPage + 1)"
      >
        다음
      </button>
    </div>
  </div>
</template>
