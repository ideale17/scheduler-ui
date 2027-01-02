<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TablePagination from '@/components/TablePagination.vue'
import { useAuthStore } from '@/stores/authStore'
import { useToastStore } from '@/stores/toastStore'
import { executeExternalApi, getExternalApiPage } from '@/api/externalApi'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const toastStore = useToastStore()
const showAdminActions = computed(() => authStore.isAdmin || authStore.isGuest)

const externalApiList = ref([])
const totalCount = ref(0)
const pageSize = 10
const EXTERNAL_API_LIST_PATH = '/externalApi'
const isLoading = ref(false)
const errorMessage = ref('')

// 검색조건
const searchForm = ref({ apiName: '', httpMethod: '', enabled: '' })

// 최신 요청만 결과에 반영하기 위한 식별자
let requestId = 0

// URL 조회조건
const queryValue = (value) => (typeof value === 'string' ? value : '')

const currentPage = computed(() => {
  const page = Number(route.query.page)

  return Number.isSafeInteger(page) && page > 0 ? page : 1
})

const totalPages = computed(() => Math.max(Math.ceil(totalCount.value / pageSize), 1))

const appliedSearch = computed(() => ({
  apiName: queryValue(route.query.apiName),
  httpMethod: queryValue(route.query.httpMethod),
  enabled: queryValue(route.query.enabled),
}))

const hasAppliedSearch = computed(() => Object.values(appliedSearch.value).some(Boolean))

const fetchExternalApiList = async () => {
  // 다른 화면으로 이동하는 중이면 그 화면의 URL로 조회하지 않는다.
  if (route.path !== EXTERNAL_API_LIST_PATH) return

  const currentRequestId = ++requestId

  isLoading.value = true
  errorMessage.value = ''

  try {
    const { data } = await getExternalApiPage({
      ...appliedSearch.value,
      page: currentPage.value,
      size: pageSize,
    })

    // 이전 요청의 응답은 화면에 반영하지 않는다.
    if (currentRequestId !== requestId) return

    externalApiList.value = Array.isArray(data.content) ? data.content : []
    totalCount.value = Number(data.totalCount || 0)
  } catch (error) {
    if (currentRequestId !== requestId) return

    console.error('API 목록 조회 실패:', error)
    externalApiList.value = []
    totalCount.value = 0
    errorMessage.value =
      typeof error.response?.data === 'string' && error.response.data
        ? error.response.data
        : 'External API 목록을 불러오지 못했습니다.'
  } finally {
    if (currentRequestId === requestId) {
      isLoading.value = false
    }
  }

  // 삭제 등으로 현재 페이지가 없어지면 마지막 페이지로 이동한다.
  if (
    route.path === EXTERNAL_API_LIST_PATH &&
    currentRequestId === requestId &&
    totalCount.value > 0 &&
    currentPage.value > totalPages.value
  ) {
    await router.replace({
      path: EXTERNAL_API_LIST_PATH,
      query: { ...route.query, page: String(totalPages.value) },
    })
  }
}

// 조회조건을 URL에 반영한다. 조건과 페이지가 그대로면 목록만 다시 조회한다.
const updateRouteQuery = async (search, page) => {
  const target = router.resolve({
    path: EXTERNAL_API_LIST_PATH,
    query: {
      apiName: search.apiName || undefined,
      httpMethod: search.httpMethod || undefined,
      enabled: search.enabled || undefined,
      page: page > 1 ? String(page) : undefined,
    },
  })

  if (target.fullPath === route.fullPath) {
    await fetchExternalApiList()
    return
  }

  await router.push(target)
}

const searchExternalApiList = () =>
  updateRouteQuery({ ...searchForm.value, apiName: searchForm.value.apiName.trim() }, 1)

const resetSearch = () => {
  searchForm.value = { apiName: '', httpMethod: '', enabled: '' }

  return updateRouteQuery(searchForm.value, 1)
}

const changePage = (page) => updateRouteQuery(appliedSearch.value, page)

const executeApi = async (externalApi) => {
  if (!authStore.isAdmin || !confirm(`${externalApi.apiName} API를 즉시 실행하시겠습니까?`)) {
    return
  }

  try {
    await executeExternalApi(externalApi.externalApiId)

    toastStore.success(
      '외부 API 실행 시작',
      `${externalApi.apiName} API 실행을 시작했습니다. 진행 상태는 호출 이력에서 확인할 수 있습니다.`,
    )
  } catch (error) {
    console.error('External API 실행 요청 실패:', error)
    toastStore.error(
      '외부 API 실행 실패',
      typeof error.response?.data === 'string' && error.response.data
        ? error.response.data
        : `${externalApi.apiName} API 실행을 시작하지 못했습니다.`,
    )
  }
}

const getEnabledLabel = (enabled) => {
  return enabled === 'Y' ? '사용' : '미사용'
}

const getEnabledClass = (enabled) => {
  return enabled === 'Y' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
}

const getMethodClass = (httpMethod) => {
  const methodClasses = {
    GET: 'bg-blue-100 text-blue-700',
    POST: 'bg-green-100 text-green-700',
    PUT: 'bg-yellow-100 text-yellow-700',
    PATCH: 'bg-orange-100 text-orange-700',
    DELETE: 'bg-red-100 text-red-700',
  }

  return methodClasses[httpMethod] || 'bg-gray-100 text-gray-700'
}

const viewDetail = (externalApiId) => {
  router.push(`/externalApi/${externalApiId}`)
}

const viewCallHistory = (externalApi) => {
  router.push({
    path: '/externalApi/history',
    query: {
      externalApiId: externalApi.externalApiId,
    },
  })
}

// 조회조건과 페이지가 변경된 경우에만 목록을 조회한다.
watch(
  [
    () => route.query.apiName,
    () => route.query.httpMethod,
    () => route.query.enabled,
    () => route.query.page,
  ],
  () => {
    searchForm.value = { ...appliedSearch.value }
    fetchExternalApiList()
  },
  { immediate: true },
)
</script>

<template>
  <div class="space-y-4">
    <!-- 조회조건 -->
    <section class="rounded-lg border border-gray-200 bg-white p-4">
      <form @submit.prevent="searchExternalApiList">
        <div class="flex flex-wrap items-end gap-x-4 gap-y-3">
          <!-- API 이름 -->
          <div class="min-w-0 flex-[1_1_9rem]">
            <label class="mb-1 block text-sm font-medium text-gray-700"> API 이름 </label>

            <input
              v-model="searchForm.apiName"
              type="text"
              maxlength="100"
              placeholder="API 이름 입력"
              class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
            />
          </div>

          <!-- HTTP Method -->
          <div class="min-w-0 flex-[1_1_9rem]">
            <label class="mb-1 block text-sm font-medium text-gray-700"> HTTP Method </label>

            <select
              v-model="searchForm.httpMethod"
              class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="">전체</option>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="PATCH">PATCH</option>
              <option value="DELETE">DELETE</option>
            </select>
          </div>

          <!-- 사용 여부 -->
          <div class="min-w-0 flex-[1_1_9rem]">
            <label class="mb-1 block text-sm font-medium text-gray-700"> 사용 여부 </label>

            <select
              v-model="searchForm.enabled"
              class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="">전체</option>
              <option value="Y">사용</option>
              <option value="N">미사용</option>
            </select>
          </div>

          <!-- 조회 버튼 -->
          <div class="ml-auto flex max-w-full flex-wrap justify-end gap-2 whitespace-nowrap">
            <button
              type="button"
              :disabled="isLoading"
              class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              @click="resetSearch"
            >
              초기화
            </button>

            <button
              type="submit"
              :disabled="isLoading"
              class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {{ isLoading ? '조회 중...' : '조회' }}
            </button>
          </div>
        </div>
      </form>
    </section>

    <!-- API 등록 -->
    <div class="flex justify-end">
      <button
        v-if="showAdminActions"
        type="button"
        :disabled="!authStore.isAdmin"
        class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
        @click="router.push('/externalApi/add')"
      >
        API 등록
      </button>
    </div>

    <!-- 조회 오류 -->
    <div
      v-if="errorMessage"
      class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
    >
      {{ errorMessage }}
    </div>

    <!-- External API 목록 -->
    <div
      v-if="externalApiList.length > 0"
      class="overflow-x-auto rounded-lg border border-gray-200 bg-white"
      :class="{ 'min-h-[592px]': totalPages > 1 }"
    >
      <table class="w-full min-w-[1230px] table-fixed text-sm">
        <!-- 페이지마다 열 너비가 달라지지 않도록 고정한다. 너비가 없는 열은 남는 공간을 쓴다. -->
        <colgroup>
          <col class="w-[290px]" />
          <col class="w-[130px]" />
          <col />
          <col class="w-[100px]" />
          <col class="w-[300px]" />
          <col class="w-[236px]" />
        </colgroup>
        <thead class="border-b border-gray-200 bg-gray-50">
          <tr>
            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">API 이름</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">HTTP Method</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">URL</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">사용 여부</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">설명</th>

            <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">관리</th>
          </tr>
        </thead>

        <tbody class="divide-y divide-gray-100">
          <tr
            v-for="externalApi in externalApiList"
            :key="externalApi.externalApiId"
            class="transition-colors hover:bg-gray-50"
          >
            <td
              class="truncate px-4 py-3 text-center font-medium text-gray-900"
              :title="externalApi.apiName"
            >
              {{ externalApi.apiName }}
            </td>

            <td class="px-4 py-3 text-center">
              <span
                class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
                :class="getMethodClass(externalApi.httpMethod)"
              >
                {{ externalApi.httpMethod }}
              </span>
            </td>

            <td class="max-w-md px-4 py-3 text-gray-600">
              <div class="truncate" :title="externalApi.apiUrl">
                {{ externalApi.apiUrl }}
              </div>
            </td>

            <td class="px-4 py-3 text-center">
              <span
                class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
                :class="getEnabledClass(externalApi.enabled)"
              >
                {{ getEnabledLabel(externalApi.enabled) }}
              </span>
            </td>

            <td class="max-w-xs px-4 py-3 text-gray-600">
              <div class="truncate" :title="externalApi.description || ''">
                {{ externalApi.description || '-' }}
              </div>
            </td>

            <td class="whitespace-nowrap px-4 py-3 text-center">
              <div class="flex items-center justify-center gap-1">
                <button
                  type="button"
                  class="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  @click="viewDetail(externalApi.externalApiId)"
                >
                  상세
                </button>

                <button
                  type="button"
                  class="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  @click="viewCallHistory(externalApi)"
                >
                  호출 이력
                </button>

                <button
                  v-if="showAdminActions"
                  type="button"
                  :disabled="!authStore.isAdmin"
                  class="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                  @click="executeApi(externalApi)"
                >
                  즉시 실행
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 조회 중 -->
    <div
      v-else-if="isLoading"
      class="rounded-lg border border-gray-200 bg-white px-6 py-12 text-center"
    >
      <p class="text-sm text-gray-500">External API 목록을 조회하고 있습니다.</p>
    </div>

    <!-- 빈 상태 -->
    <div
      v-else-if="!errorMessage"
      class="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-12 text-center"
    >
      <template v-if="hasAppliedSearch">
        <p class="text-sm font-medium text-gray-700">
          조회조건에 해당하는 External API가 없습니다.
        </p>

        <p class="mt-1 text-sm text-gray-500">
          검색조건을 변경하거나 초기화한 후 다시 조회해주세요.
        </p>
      </template>

      <template v-else>
        <p class="text-sm font-medium text-gray-700">등록된 External API가 없습니다.</p>

        <p class="mt-1 text-sm text-gray-500">
          External API를 등록하면 스케줄러에서 호출하고 실행 이력을 관리할 수 있습니다.
        </p>

        <button
          v-if="showAdminActions"
          type="button"
          :disabled="!authStore.isAdmin"
          class="mt-4 rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
          @click="router.push('/externalApi/add')"
        >
          API 등록
        </button>
      </template>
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
