<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getTransformResultList } from '@/api/transformResultApi'
import { getExternalApiList } from '@/api/externalApi'
import { getTransformRuleList } from '@/api/transformRuleApi'
import { retryTransformTask } from '@/api/transformTaskApi'
import TablePagination from '@/components/TablePagination.vue'
import { useAuthStore } from '@/stores/authStore'
import { useToastStore } from '@/stores/toastStore'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const toastStore = useToastStore()

// 1. 화면 상태
const transformResultList = ref([])
const externalApiList = ref([])
const transformRuleList = ref([])
const isLoading = ref(false)
const errorMessage = ref('')

// 처리 상태
const transformStatuses = {
  SUCCESS: { label: '성공', className: 'bg-green-100 text-green-700' },
  FAILED: { label: '실패', className: 'bg-red-100 text-red-700' },
  PENDING: { label: '대기', className: 'bg-yellow-100 text-yellow-700' },
  RUNNING: { label: '실행 중', className: 'bg-blue-100 text-blue-700' },
}

const requestTypeLabels = {
  SCHEDULED: '자동',
  MANUAL: '수동',
}

// 실패 사유 상세를 펼친 가공 작업 ID
const expandedTaskId = ref(null)

// 재가공을 요청 중인 가공 작업 ID
const retryingTaskId = ref(null)

// 펼친 실패 건의 재가공 등록 오류. 조치 방법을 읽을 수 있도록 알림창 대신 실패 사유 칸에 표시한다.
const retryErrorMessage = ref('')

const searchCondition = ref({
  externalApiId: '',
  transformRuleId: '',
  status: '',
  startDate: '',
  endDate: '',
})

const pageSize = ref(10)
const totalCount = ref(0)

// 최신 요청의 응답만 반영하기 위한 식별자
let requestId = 0

// URL 조회조건
const queryValue = (value) => (typeof value === 'string' ? value : '')

const currentPage = computed(() => {
  const page = Number(route.query.page)

  return Number.isSafeInteger(page) && page > 0 ? page : 1
})

const getQueryParams = () => ({
  externalApiId: queryValue(route.query.externalApiId),
  transformRuleId: queryValue(route.query.transformRuleId),
  status: queryValue(route.query.status),
  startDate: queryValue(route.query.startDate),
  endDate: queryValue(route.query.endDate),
  page: currentPage.value,
  size: pageSize.value,
})

// 페이징 계산
const totalPages = computed(() => {
  if (totalCount.value === 0) {
    return 1
  }

  return Math.ceil(totalCount.value / pageSize.value)
})

// URL의 검색조건을 화면에 복원한다.
const applyRouteQuery = () => {
  searchCondition.value = {
    externalApiId: queryValue(route.query.externalApiId),
    transformRuleId: queryValue(route.query.transformRuleId),
    status: queryValue(route.query.status),
    startDate: queryValue(route.query.startDate),
    endDate: queryValue(route.query.endDate),
  }
}

// 검색조건 목록 조회
const fetchSearchOptions = async () => {
  try {
    const [apiResponse, ruleResponse] = await Promise.all([
      getExternalApiList(),
      getTransformRuleList(),
    ])

    externalApiList.value = Array.isArray(apiResponse.data) ? apiResponse.data : []
    transformRuleList.value = Array.isArray(ruleResponse.data) ? ruleResponse.data : []
  } catch (error) {
    console.error('가공 결과 검색조건 조회 실패:', error)

    errorMessage.value = '검색조건 목록을 불러오지 못했습니다.'
  }
}

// 가공 결과 목록 조회
const fetchTransformResultList = async () => {
  const currentRequestId = ++requestId

  const params = getQueryParams()

  isLoading.value = true
  errorMessage.value = ''
  expandedTaskId.value = null
  retryErrorMessage.value = ''

  try {
    const response = await getTransformResultList(params)

    // 이전 요청 결과는 화면에 반영하지 않는다.
    if (currentRequestId !== requestId) {
      return
    }

    transformResultList.value = Array.isArray(response.data.content) ? response.data.content : []

    totalCount.value = Number(response.data.totalCount || 0)
  } catch (error) {
    if (currentRequestId !== requestId) {
      return
    }

    console.error('가공 결과 목록 조회 실패:', error)

    transformResultList.value = []
    totalCount.value = 0

    errorMessage.value =
      typeof error.response?.data === 'string'
        ? error.response.data
        : '가공 결과 목록을 불러오지 못했습니다.'
  } finally {
    if (currentRequestId === requestId) {
      isLoading.value = false
    }
  }
}

// URL Query 갱신
const updateRouteQuery = async (query) => {
  const target = router.resolve({
    path: '/transform-result',
    query,
  })

  if (target.fullPath === route.fullPath) {
    await fetchTransformResultList()
    return
  }

  await router.push({
    path: '/transform-result',
    query,
  })
}

// 검색
const searchTransformResult = async () => {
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
    transformRuleId: searchCondition.value.transformRuleId || undefined,
    status: searchCondition.value.status || undefined,
    startDate: searchCondition.value.startDate || undefined,
    endDate: searchCondition.value.endDate || undefined,
    page: '1',
  })
}

// 검색 초기화
const resetSearchCondition = async () => {
  searchCondition.value = {
    externalApiId: '',
    transformRuleId: '',
    status: '',
    startDate: '',
    endDate: '',
  }

  await updateRouteQuery({ page: '1' })
}

// 페이지 변경
const changePage = async (page) => {
  if (page < 1 || page > totalPages.value || page === currentPage.value) {
    return
  }

  await updateRouteQuery({
    externalApiId: queryValue(route.query.externalApiId) || undefined,
    transformRuleId: queryValue(route.query.transformRuleId) || undefined,
    status: queryValue(route.query.status) || undefined,
    startDate: queryValue(route.query.startDate) || undefined,
    endDate: queryValue(route.query.endDate) || undefined,
    page: String(page),
  })
}

// 가공 결과 상세 이동
const goTransformResultDetail = (transformResultId) => {
  router.push({
    path: `/transform-result/${transformResultId}`,
    query: route.query,
  })
}

// 실패 사유 상세 펼침
const toggleErrorMessage = (transformTaskId) => {
  expandedTaskId.value = expandedTaskId.value === transformTaskId ? null : transformTaskId
  retryErrorMessage.value = ''
}

// 실패 건을 가공 규칙의 현재 버전으로 다시 가공한다.
const retryFailedTask = async (item) => {
  if (
    !authStore.isAdmin ||
    item.status !== 'FAILED' ||
    item.reprocessedYn === 'Y' ||
    retryingTaskId.value !== null
  ) {
    return
  }

  const question =
    item.versionNo === item.currentVersionNo
      ? `가공 규칙이 실패했을 때와 같은 v${item.versionNo}입니다. 그대로 다시 가공하시겠습니까?`
      : `v${item.versionNo} 실패 건을 v${item.currentVersionNo}로 다시 가공하시겠습니까?`

  if (!confirm(`${question}\n수집은 다시 하지 않고 저장된 원본을 사용합니다.`)) {
    return
  }

  let failureMessage = ''
  retryingTaskId.value = item.transformTaskId
  retryErrorMessage.value = ''

  try {
    await retryTransformTask(item.transformTaskId)
    toastStore.success('재가공 등록', '가공 작업을 대기 상태로 등록했습니다.')
  } catch (error) {
    const message = error.response?.data

    failureMessage =
      typeof message === 'string' && message.trim()
        ? message
        : '재가공 작업을 등록하지 못했습니다.\n잠시 후 다시 시도하세요.'
  } finally {
    // 목록을 갱신한 뒤 보고 있던 실패 사유를 다시 펼친다.
    await fetchTransformResultList()
    expandedTaskId.value = item.transformTaskId
    retryErrorMessage.value = failureMessage
    retryingTaskId.value = null
  }
}

// 상태 표시
const getTransformStatus = (status) =>
  transformStatuses[status] || { label: status || '-', className: 'bg-gray-100 text-gray-700' }

// 날짜 표시
const formatDateTime = (dateTime) => {
  if (!dateTime) {
    return '-'
  }

  return String(dateTime).replace('T', ' ').substring(0, 19)
}

// 검색조건과 페이지 변경 시 목록 조회
watch(
  [
    () => route.query.externalApiId,
    () => route.query.transformRuleId,
    () => route.query.status,
    () => route.query.startDate,
    () => route.query.endDate,
    () => route.query.page,
  ],
  () => {
    applyRouteQuery()
    fetchTransformResultList()
  },
  { immediate: true },
)

// 초기 검색조건 조회
onMounted(() => {
  fetchSearchOptions()
})

// 화면 종료 후 이전 요청 결과 반영 방지
onUnmounted(() => {
  requestId++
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
          <label class="mb-1 block text-sm font-medium text-gray-700">가공 규칙</label>

          <select
            v-model="searchCondition.transformRuleId"
            class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
          >
            <option value="">전체 규칙</option>

            <option
              v-for="rule in transformRuleList"
              :key="rule.transformRuleId"
              :value="String(rule.transformRuleId)"
            >
              {{ rule.ruleName }}
            </option>
          </select>
        </div>

        <div class="min-w-0 flex-[1_1_9rem]">
          <label class="mb-1 block text-sm font-medium text-gray-700">처리 상태</label>

          <select
            v-model="searchCondition.status"
            class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
          >
            <option value="">전체 상태</option>

            <option v-for="(status, code) in transformStatuses" :key="code" :value="code">
              {{ status.label }}
            </option>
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
            :disabled="isLoading"
            class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            @click="resetSearchCondition"
          >
            초기화
          </button>

          <button
            type="button"
            :disabled="isLoading"
            class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50"
            @click="searchTransformResult"
          >
            {{ isLoading ? '조회 중...' : '조회' }}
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
      v-if="isLoading && transformResultList.length === 0"
      class="rounded-lg border border-gray-200 bg-white px-6 py-10 text-center text-sm text-gray-500"
    >
      가공 결과 목록을 불러오는 중입니다.
    </div>

    <!-- 가공 결과 목록 -->
    <div
      v-else-if="transformResultList.length > 0"
      class="overflow-x-auto rounded-lg border border-gray-200 bg-white"
      :class="totalPages > 1 ? 'min-h-[592px]' : 'min-h-[420px]'"
    >
      <table class="w-full min-w-[1140px] table-fixed text-sm">
        <!-- 페이지마다 열 너비가 달라지지 않도록 고정한다. 너비가 없는 열은 남는 공간을 나눠 쓴다. -->
        <colgroup>
          <col class="w-[100px]" />
          <col class="w-[120px]" />
          <col />
          <col />
          <col class="w-[110px]" />
          <col class="w-[80px]" />
          <col class="w-[90px]" />
          <col class="w-[176px]" />
          <col class="w-[90px]" />
        </colgroup>
        <thead class="border-b border-gray-200 bg-gray-50">
          <tr>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">작업 ID</th>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">Raw Data ID</th>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">API명</th>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">가공 규칙</th>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">버전</th>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">요청</th>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">상태</th>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">처리 일시</th>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">상세</th>
          </tr>
        </thead>

        <tbody class="divide-y divide-gray-100">
          <template v-for="item in transformResultList" :key="item.transformTaskId">
            <tr class="hover:bg-gray-50">
              <td class="px-4 py-3 text-center text-gray-600">
                {{ item.transformTaskId }}
              </td>

              <td class="px-4 py-3 text-center text-gray-600">
                {{ item.rawDataId }}
              </td>

              <td
                class="truncate px-4 py-3 text-center font-medium text-gray-900"
                :title="item.apiName || `API #${item.externalApiId}`"
              >
                {{ item.apiName || `API #${item.externalApiId}` }}
              </td>

              <td class="truncate px-4 py-3 text-center text-gray-700" :title="item.ruleName">
                {{ item.ruleName }}
              </td>

              <td class="px-4 py-3 text-center text-gray-600">
                v{{ item.versionNo }} ({{ item.dataFormat }})
              </td>

              <td class="px-4 py-3 text-center text-gray-600">
                {{ requestTypeLabels[item.requestType] || item.requestType || '-' }}
              </td>

              <td class="px-4 py-3 text-center">
                <span
                  :class="[
                    'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium',
                    getTransformStatus(item.status).className,
                  ]"
                >
                  {{ getTransformStatus(item.status).label }}
                </span>
              </td>

              <td class="whitespace-nowrap px-4 py-3 text-center text-gray-600">
                {{ formatDateTime(item.processedAt) }}
              </td>

              <td class="px-4 py-3 text-center">
                <!-- 성공: 결과 상세 이동 -->
                <button
                  v-if="item.status === 'SUCCESS' && item.transformResultId"
                  type="button"
                  class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  @click="goTransformResultDetail(item.transformResultId)"
                >
                  상세
                </button>

                <!-- 실패: 실패 사유 펼침 -->
                <button
                  v-else-if="item.status === 'FAILED'"
                  type="button"
                  class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  :aria-expanded="expandedTaskId === item.transformTaskId"
                  @click="toggleErrorMessage(item.transformTaskId)"
                >
                  {{ expandedTaskId === item.transformTaskId ? '닫기' : '상세' }}
                </button>

                <span v-else class="text-gray-400">-</span>
              </td>
            </tr>

            <!-- 실패 사유 상세 -->
            <tr v-if="item.status === 'FAILED' && expandedTaskId === item.transformTaskId">
              <td colspan="9" class="bg-gray-50 p-4">
                <div class="rounded-md border border-red-200 bg-red-50 p-3">
                  <!-- 안내 문구가 나타나도 버튼이 움직이지 않도록 실패 사유와 버튼만 한 줄에 둔다. -->
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="min-w-0 flex-1">
                      <div class="mb-1 text-sm font-semibold text-red-700">가공 실패 사유</div>

                      <div class="whitespace-pre-wrap break-all text-sm text-red-700">
                        {{ item.errorMessage || '기록된 실패 사유가 없습니다.' }}
                      </div>
                    </div>

                    <button
                      type="button"
                      :disabled="
                        !authStore.isAdmin || retryingTaskId !== null || item.reprocessedYn === 'Y'
                      "
                      class="shrink-0 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                      @click="retryFailedTask(item)"
                    >
                      {{ retryingTaskId === item.transformTaskId ? '요청 중…' : '재가공' }}
                    </button>
                  </div>

                  <div v-if="item.reprocessedYn === 'Y'" class="mt-1 text-sm text-red-900">
                    이미 재가공한 건입니다. 현재 규칙 버전(v{{ item.currentVersionNo }})의 작업을
                    확인하세요.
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

    <!-- 데이터 없음 -->
    <div
      v-else
      class="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-12 text-center"
    >
      <p class="text-sm font-medium text-gray-700">조회된 가공 결과가 없습니다.</p>
      <p class="mt-1 text-sm text-gray-500">검색조건을 변경하여 다시 조회해보세요.</p>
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
