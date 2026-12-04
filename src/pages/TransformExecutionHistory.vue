<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getExternalApiList } from '@/api/externalApi'
import { getTransformExecutionHistory } from '@/api/transformTaskApi'

const route = useRoute()
const router = useRouter()

// 화면 상태
const historyList = ref([])
const externalApiList = ref([])
const expandedTaskId = ref(null)
const isLoading = ref(false)
const errorMessage = ref('')
const searchOptionsError = ref('')
let historyRequest = null

const statuses = {
  PENDING: { label: '대기', className: 'bg-yellow-50 text-yellow-700' },
  RUNNING: { label: '실행 중', className: 'bg-blue-50 text-blue-700' },
  SUCCESS: { label: '성공', className: 'bg-green-50 text-green-700' },
  FAILED: { label: '실패', className: 'bg-red-50 text-red-700' },
}

const searchCondition = ref({
  externalApiId: '',
  status: '',
  rawDataId: '',
})

const pageSize = 10
const totalCount = ref(0)

// URL 조회조건
const queryValue = (value) => (typeof value === 'string' ? value : '')

const currentPage = computed(() => {
  const page = Number(queryValue(route.query.page))

  return Number.isInteger(page) && page > 0 && page <= 2147483647 ? page : 1
})

// 페이징 계산
const totalPages = computed(() => {
  return Math.max(1, Math.ceil(totalCount.value / pageSize))
})

const visiblePages = computed(() => {
  const maxVisiblePages = 5
  const startPage = Math.max(
    1,
    Math.min(
      currentPage.value - Math.floor(maxVisiblePages / 2),
      totalPages.value - maxVisiblePages + 1,
    ),
  )
  const endPage = Math.min(startPage + maxVisiblePages - 1, totalPages.value)
  const pages = []

  for (let page = startPage; page <= endPage; page++) {
    pages.push(page)
  }

  return pages
})

const getRouteFilters = () => ({
  externalApiId: queryValue(route.query.externalApiId),
  status: queryValue(route.query.status),
  rawDataId: queryValue(route.query.rawDataId),
})

// URL Query를 화면의 검색조건에 반영한다.
const applyRouteQuery = () => {
  searchCondition.value = getRouteFilters()
}

const buildQuery = (filters, page) => ({
  externalApiId: filters.externalApiId || undefined,
  status: filters.status || undefined,
  rawDataId: filters.rawDataId.trim() || undefined,
  page: page > 1 ? String(page) : undefined,
})

// 검색조건과 페이지를 URL에 반영하고 같은 URL이면 다시 조회한다.
const updateRouteQuery = async (query) => {
  const target = { query }

  if (router.resolve(target).fullPath === route.fullPath) {
    await fetchTransformExecutionHistoryList()
    return
  }

  await router.push(target)
}

// 검색조건 목록 조회
const fetchExternalApiList = async () => {
  try {
    const response = await getExternalApiList()

    externalApiList.value = Array.isArray(response.data) ? response.data : []
  } catch {
    searchOptionsError.value = 'External API 목록을 불러오지 못했습니다.'
  }
}

// 가공 실행 이력 조회
const fetchTransformExecutionHistoryList = async () => {
  // 검색이나 페이지 이동 시 이전 요청은 취소한다.
  historyRequest?.abort()
  const request = new AbortController()
  historyRequest = request

  const page = currentPage.value
  const filters = getRouteFilters()
  const params = { ...buildQuery(filters, page), page, size: pageSize }

  expandedTaskId.value = null
  isLoading.value = true
  errorMessage.value = ''

  try {
    const response = await getTransformExecutionHistory(params, request.signal)

    if (request.signal.aborted) {
      return
    }

    historyList.value = Array.isArray(response.data?.content) ? response.data.content : []
    totalCount.value = Number(response.data?.totalCount || 0)

    // 필터에 해당하는 건수가 줄어들면 마지막 페이지로 이동한다.
    if (page > totalPages.value) {
      await router.replace({ query: buildQuery(filters, totalPages.value) })
    }
  } catch (error) {
    if (request.signal.aborted) {
      return
    }

    historyList.value = []
    totalCount.value = 0
    errorMessage.value =
      typeof error.response?.data === 'string'
        ? error.response.data
        : '가공 실행 이력을 불러오지 못했습니다.'
  } finally {
    if (!request.signal.aborted) {
      isLoading.value = false
    }
  }
}

// 검색
const searchTransformExecutionHistory = async () => {
  await updateRouteQuery(buildQuery(searchCondition.value, 1))
}

const resetSearchCondition = async () => {
  searchCondition.value = { externalApiId: '', status: '', rawDataId: '' }

  await updateRouteQuery({})
}

// 페이징
const changePage = async (page) => {
  if (page < 1 || page > totalPages.value || page === currentPage.value) {
    return
  }

  await updateRouteQuery(buildQuery(getRouteFilters(), page))
}

// 상세
const toggleHistoryDetail = (taskId) => {
  expandedTaskId.value = expandedTaskId.value === taskId ? null : taskId
}

// 화면 표시용 변환
const formatDateTime = (dateTime) => {
  if (!dateTime) {
    return '-'
  }

  return String(dateTime).replace('T', ' ').substring(0, 19)
}

watch(
  [
    () => route.query.externalApiId,
    () => route.query.status,
    () => route.query.rawDataId,
    () => route.query.page,
  ],
  () => {
    applyRouteQuery()
    fetchTransformExecutionHistoryList()
  },
  { immediate: true },
)

onMounted(fetchExternalApiList)
onUnmounted(() => {
  historyRequest?.abort()
})
</script>

<template>
  <div class="space-y-4">
    <form
      class="rounded-lg border border-gray-200 bg-white p-4"
      @submit.prevent="searchTransformExecutionHistory"
    >
      <div class="flex flex-wrap items-end gap-x-4 gap-y-3">
        <label class="min-w-0 flex-[1_1_9rem]">
          <span class="mb-1 block text-sm font-medium text-gray-700">API명</span>
          <select
            v-model="searchCondition.externalApiId"
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
          >
            <option value="">전체</option>
            <option
              v-for="api in externalApiList"
              :key="api.externalApiId"
              :value="String(api.externalApiId)"
            >
              {{ api.apiName }}
            </option>
          </select>
        </label>
        <label class="min-w-0 flex-[1_1_9rem]">
          <span class="mb-1 block text-sm font-medium text-gray-700">가공 상태</span>
          <select
            v-model="searchCondition.status"
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
          >
            <option value="">전체</option>
            <option v-for="(status, code) in statuses" :key="code" :value="code">
              {{ status.label }}
            </option>
          </select>
        </label>
        <label class="min-w-0 flex-[1_1_9rem]">
          <span class="mb-1 block text-sm font-medium text-gray-700">Raw Data ID</span>
          <input
            v-model="searchCondition.rawDataId"
            type="text"
            inputmode="numeric"
            pattern="[0-9]+"
            placeholder="Raw Data ID"
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
          />
        </label>
        <div class="ml-auto flex max-w-full flex-wrap justify-end gap-2 whitespace-nowrap">
          <button
            type="button"
            class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            @click="resetSearchCondition"
          >
            초기화
          </button>
          <button
            type="submit"
            class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
          >
            조회
          </button>
        </div>
      </div>
      <p v-if="searchOptionsError" class="mt-2 text-sm text-red-700" role="alert">
        {{ searchOptionsError }}
      </p>
    </form>

    <p
      v-if="isLoading"
      class="rounded-lg border border-gray-200 bg-white px-6 py-10 text-center text-sm text-gray-500"
      role="status"
    >
      가공 실행 이력을 불러오는 중입니다.
    </p>
    <p
      v-else-if="errorMessage"
      class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
      role="alert"
    >
      {{ errorMessage }}
    </p>
    <div
      v-else-if="historyList.length"
      class="overflow-x-auto rounded-lg border border-gray-200 bg-white"
    >
      <table class="w-full text-left text-sm">
        <thead class="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-500">
          <tr>
            <th scope="col" class="whitespace-nowrap px-4 py-3">작업 ID</th>
            <th scope="col" class="whitespace-nowrap px-4 py-3">Raw Data ID</th>
            <th scope="col" class="px-4 py-3">API명</th>
            <th scope="col" class="px-4 py-3">가공 규칙·버전</th>
            <th scope="col" class="px-4 py-3">상태</th>
            <th scope="col" class="whitespace-nowrap px-4 py-3">최근 처리 시각</th>
            <th scope="col" class="px-4 py-3">실패 사유</th>
            <th scope="col" class="px-4 py-3">상세</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <template v-for="history in historyList" :key="history.transformTaskId">
            <tr class="text-gray-700 hover:bg-gray-50">
              <td class="px-4 py-3">{{ history.transformTaskId }}</td>
              <td class="px-4 py-3">{{ history.rawDataId }}</td>
              <td class="px-4 py-3 font-medium text-gray-900">{{ history.apiName }}</td>
              <td class="px-4 py-3">{{ history.ruleName }} v{{ history.versionNo }}</td>
              <td class="whitespace-nowrap px-4 py-3">
                <span
                  class="rounded-full px-2 py-1 text-xs font-medium"
                  :class="statuses[history.status]?.className"
                >
                  {{ statuses[history.status]?.label || history.status }}
                </span>
              </td>
              <td class="whitespace-nowrap px-4 py-3">{{ formatDateTime(history.activityAt) }}</td>
              <td class="px-4 py-3">
                <p v-if="history.status === 'FAILED'" class="w-48 truncate text-red-700">
                  {{ history.errorMessage || '기록된 실패 사유가 없습니다.' }}
                </p>
                <span v-else>-</span>
              </td>
              <td class="whitespace-nowrap px-4 py-3">
                <button
                  type="button"
                  :aria-expanded="expandedTaskId === history.transformTaskId"
                  class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-gray-50"
                  @click="toggleHistoryDetail(history.transformTaskId)"
                >
                  {{ expandedTaskId === history.transformTaskId ? '닫기' : '상세' }}
                </button>
              </td>
            </tr>
            <tr v-if="expandedTaskId === history.transformTaskId" class="bg-gray-50">
              <td colspan="8" class="space-y-3 p-4">
                <section class="rounded-md border border-gray-200 bg-white">
                  <h2
                    class="border-b border-gray-200 px-3 py-2 text-sm font-semibold text-gray-900"
                  >
                    처리 시각
                  </h2>
                  <dl class="grid text-sm sm:grid-cols-3">
                    <div class="px-3 py-2">
                      <dt class="text-xs text-gray-500">등록 시각</dt>
                      <dd class="mt-1 break-words text-gray-700">
                        {{ formatDateTime(history.createdAt) }}
                      </dd>
                    </div>
                    <div class="px-3 py-2">
                      <dt class="text-xs text-gray-500">시작 시각</dt>
                      <dd class="mt-1 break-words text-gray-700">
                        {{ formatDateTime(history.startedAt) }}
                      </dd>
                    </div>
                    <div class="px-3 py-2">
                      <dt class="text-xs text-gray-500">종료 시각</dt>
                      <dd class="mt-1 break-words text-gray-700">
                        {{ formatDateTime(history.finishedAt) }}
                      </dd>
                    </div>
                  </dl>
                </section>
                <section
                  v-if="history.status === 'FAILED'"
                  class="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  <h2 class="font-semibold">실패 사유</h2>
                  <p class="mt-1 whitespace-pre-wrap break-all">
                    {{ history.errorMessage || '기록된 실패 사유가 없습니다.' }}
                  </p>
                </section>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <p
      v-else
      class="rounded-lg border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-700"
    >
      조회된 가공 실행 이력이 없습니다.
    </p>

    <nav
      v-if="!isLoading && !errorMessage && totalCount"
      aria-label="가공 실행 이력 페이지"
      class="flex flex-wrap items-center justify-center gap-2"
    >
      <button
        type="button"
        :disabled="currentPage <= 1"
        class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 disabled:opacity-40"
        @click="changePage(currentPage - 1)"
      >
        이전
      </button>
      <button
        v-for="page in visiblePages"
        :key="page"
        type="button"
        :aria-current="currentPage === page ? 'page' : undefined"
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
        :disabled="currentPage >= totalPages"
        class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 disabled:opacity-40"
        @click="changePage(currentPage + 1)"
      >
        다음
      </button>
      <span class="ml-2 text-xs text-gray-500">총 {{ totalCount }}건</span>
    </nav>
  </div>
</template>
