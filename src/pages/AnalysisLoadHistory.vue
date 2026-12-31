<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getAnalysisLoadHistory, retryAnalysisLoad } from '@/api/analysisLoadApi'
import { getAnalysisModelList } from '@/api/analysisModelApi'
import { getExternalApiList } from '@/api/externalApi'
import TablePagination from '@/components/TablePagination.vue'
import { useAuthStore } from '@/stores/authStore'
import { useToastStore } from '@/stores/toastStore'

// 화면 상태
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const toastStore = useToastStore()

const historyList = ref([])
const selectedHistoryId = ref(null)
const isLoading = ref(false)

// 재적재를 요청 중인 적재 작업 ID
const retryingLoadSourceId = ref(null)

// 펼친 실패 건의 재적재 등록 오류. 조치 방법을 읽을 수 있도록 알림창 대신 실패 사유 칸에 표시한다.
const retryErrorMessage = ref('')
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
  retryErrorMessage.value = ''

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

// 실패 건을 다시 적재한다. 사용할 적재 모델 버전은 서버가 정한 값(retryModelVersionNo)을 표시한다.
const retryFailedLoad = async (history) => {
  if (
    !authStore.isAdmin ||
    history.status !== 'FAILED' ||
    history.reloadedYn === 'Y' ||
    retryingLoadSourceId.value !== null
  ) {
    return
  }

  const { modelVersionNo, currentModelVersionNo, retryModelVersionNo } = history
  let reason = '실패했을 때와 같은 버전입니다.'

  if (retryModelVersionNo !== modelVersionNo) {
    reason = `실패했을 때는 v${modelVersionNo}이었고, 최신 버전으로 적재합니다.`
  } else if (currentModelVersionNo !== modelVersionNo) {
    reason = `최신 v${currentModelVersionNo}는 가공 규칙 버전이 달라 이 건에 쓸 수 없습니다.`
  }

  if (!confirm(`적재 모델 v${retryModelVersionNo}로 다시 적재하시겠습니까?\n${reason}`)) {
    return
  }

  let failureMessage = ''
  retryingLoadSourceId.value = history.analysisLoadSourceId
  retryErrorMessage.value = ''

  try {
    await retryAnalysisLoad(history.analysisLoadSourceId)
    toastStore.success('재적재 등록', '적재 작업을 대기 상태로 등록했습니다.')
  } catch (error) {
    const message = error.response?.data

    failureMessage =
      typeof message === 'string' && message.trim()
        ? message
        : '재적재 작업을 등록하지 못했습니다.\n잠시 후 다시 시도하세요.'
  } finally {
    await fetchLoadHistoryList()
    retryErrorMessage.value = failureMessage
    retryingLoadSourceId.value = null
  }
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
    retryErrorMessage.value = ''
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
      v-if="isLoading && historyList.length === 0"
      class="rounded-lg border border-gray-200 bg-white px-6 py-10 text-center text-sm text-gray-500"
    >
      적재 실행 이력을 불러오는 중입니다.
    </div>

    <!-- 적재 실행 이력 -->
    <div
      v-else-if="historyList.length > 0"
      class="overflow-x-auto rounded-lg border border-gray-200 bg-white"
      :class="totalPages > 1 ? 'min-h-[592px]' : 'min-h-[420px]'"
    >
      <table class="w-full min-w-[1140px] table-fixed text-sm">
        <!-- 페이지마다 열 너비가 달라지지 않도록 고정한다. 너비가 없는 열은 남는 공간을 나눠 쓴다. -->
        <colgroup>
          <col class="w-[120px]" />
          <col />
          <col />
          <col class="w-[80px]" />
          <col class="w-[100px]" />
          <col class="w-[90px]" />
          <col class="w-[100px]" />
          <col class="w-[176px]" />
          <col class="w-[90px]" />
        </colgroup>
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

              <td
                class="truncate px-4 py-3 text-center font-medium text-gray-900"
                :title="history.apiName || `API #${history.externalApiId}`"
              >
                {{ history.apiName || `API #${history.externalApiId}` }}
              </td>

              <td class="truncate px-4 py-3 text-center text-gray-700" :title="history.modelName">
                {{ history.modelName }}
              </td>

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
                  <!-- 안내 문구가 나타나도 버튼이 움직이지 않도록 실패 사유와 버튼만 한 줄에 둔다. -->
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="min-w-0 flex-1">
                      <div class="mb-1 text-sm font-semibold text-red-700">적재 실패 사유</div>

                      <div class="whitespace-pre-wrap break-all text-sm text-red-700">
                        {{ history.errorMessage || '기록된 실패 사유가 없습니다.' }}
                      </div>
                    </div>

                    <button
                      type="button"
                      :disabled="
                        !authStore.isAdmin ||
                        retryingLoadSourceId !== null ||
                        history.reloadedYn === 'Y'
                      "
                      class="shrink-0 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                      @click="retryFailedLoad(history)"
                    >
                      {{
                        retryingLoadSourceId === history.analysisLoadSourceId
                          ? '요청 중…'
                          : '재적재'
                      }}
                    </button>
                  </div>

                  <div v-if="history.reloadedYn === 'Y'" class="mt-1 text-sm text-red-900">
                    이미 다시 적재한 건입니다. 같은 Raw Data ID의 다른 적재 작업을 확인하세요.
                  </div>
                  <div
                    v-else-if="retryErrorMessage"
                    role="alert"
                    class="mt-3 whitespace-pre-line border-t border-red-200 pt-3 text-sm font-medium text-red-900"
                  >
                    {{ retryErrorMessage }}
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
    <TablePagination
      v-if="totalCount > 0"
      :current-page="currentPage"
      :total-count="totalCount"
      :page-size="pageSize"
      :disabled="isLoading"
      @change="changePage"
    />
  </div>
</template>
