<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/authStore'
import { useToastStore } from '@/stores/toastStore'
import {
  deleteExternalApi,
  executeExternalApi,
  getExternalApi,
  getExternalApiPaging,
  getExternalApiParams,
} from '@/api/externalApi'
import { getTransformAutoConfigList } from '@/api/transformAutoConfigApi'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const toastStore = useToastStore()
const showAdminActions = computed(() => authStore.isAdmin || authStore.isGuest)

const externalApi = ref(null)
const paging = ref(null)
const params = ref([])
const autoConfigs = ref([])
const loading = ref(true)

// 즉시 실행 및 삭제 요청 상태를 구분한다.
const processingAction = ref(null)
const canManageApi = computed(() => authStore.isAdmin && processingAction.value === null)

// 날짜·시간 오프셋 단위를 화면에 표시할 이름으로 변환한다.
const getOffsetUnitLabel = (offsetUnit) => {
  const unitLabels = {
    MINUTE: '분',
    HOUR: '시간',
    DAY: '일',
    MONTH: '월',
    YEAR: '년',
  }

  return unitLabels[offsetUnit] || '-'
}

// 반복 방식에 따라 표시할 이름을 반환한다.
const getRepeatTypeLabel = (repeatType) => {
  const typeLabels = {
    NONE: '반복 없음',
    LIST: '목록 반복',
    RANGE: '기간 반복',
  }

  return typeLabels[repeatType || 'NONE'] || '-'
}

// LIST 반복값을 표시 순서대로 반환한다.
const getRepeatValues = (param) => {
  if (!Array.isArray(param.repeatValues)) {
    return []
  }

  return [...param.repeatValues].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
}

// RANGE 반복으로 생성될 값의 개수를 계산한다.
const getRepeatRangeCount = (param) => {
  const start = param.repeatStart
  const end = param.repeatEnd
  const step = param.repeatStep

  if (
    start == null ||
    end == null ||
    step == null ||
    !Number.isInteger(Number(start)) ||
    !Number.isInteger(Number(end)) ||
    !Number.isInteger(Number(step)) ||
    Number(start) > Number(end) ||
    Number(step) <= 0
  ) {
    return 0
  }

  return Math.floor((Number(end) - Number(start)) / Number(step)) + 1
}

const fetchExternalApiDetail = async () => {
  try {
    // 1. URL에서 External API 식별자를 조회한다.
    const externalApiId = route.params.externalApiId

    // 2. External API 기본정보, 파라미터 및 자동 가공 설정을 조회한다.
    const [externalApiResponse, pagingResponse, paramsResponse, autoConfigResponse] =
      await Promise.all([
        getExternalApi(externalApiId),
        getExternalApiPaging(externalApiId),
        getExternalApiParams(externalApiId),
        getTransformAutoConfigList(externalApiId),
      ])

    // 3. 조회 결과를 화면 상태에 저장한다.
    externalApi.value = externalApiResponse.data
    paging.value = pagingResponse.data || null
    params.value = Array.isArray(paramsResponse.data) ? paramsResponse.data : []
    autoConfigs.value = Array.isArray(autoConfigResponse.data) ? autoConfigResponse.data : []
  } catch (error) {
    console.error('External API 상세 조회 실패:', error)
    alert('External API 상세 조회에 실패했습니다.')
    router.push('/externalApi')
  } finally {
    loading.value = false
  }
}

const executeApi = async () => {
  if (!externalApi.value || !canManageApi.value) {
    return
  }

  if (!confirm(`${externalApi.value.apiName} API를 즉시 실행하시겠습니까?`)) {
    return
  }

  // 즉시 실행 요청 상태를 설정한다.
  processingAction.value = 'execute'

  try {
    // External API 즉시 실행을 시작한다. 수집은 서버의 백그라운드에서 진행된다.
    await executeExternalApi(externalApi.value.externalApiId)

    toastStore.success(
      '외부 API 실행 시작',
      `${externalApi.value.apiName} API 실행을 시작했습니다.`,
    )

    // 실행 이력 화면으로 이동하여 진행 상태를 보여준다.
    router.push({
      path: '/externalApi/history',
      query: {
        externalApiId: externalApi.value.externalApiId,
      },
    })
  } catch (error) {
    console.error('External API 실행 요청 실패:', error)
    toastStore.error(
      '외부 API 실행 실패',
      typeof error.response?.data === 'string' && error.response.data
        ? error.response.data
        : `${externalApi.value.apiName} API 실행을 시작하지 못했습니다.`,
    )
  } finally {
    // 즉시 실행 요청 상태를 해제한다.
    processingAction.value = null
  }
}

const getEnabledLabel = (enabled) => {
  return enabled === 'Y' ? '사용' : '미사용'
}

const getAutoLoadStatus = (config) => {
  if (!config.analysisModelId) return '사용 안 함'
  if (config.ruleEnabled !== 'Y') return '중지 · 가공 규칙 사용 중지'
  if (config.enabled !== 'Y') return '중지 · 자동 가공 미사용'
  if (config.analysisModelEnabled !== 'Y') return '중지 · 적재 모델 사용 중지'
  if (config.analysisModelTransformRuleVersionId !== config.transformRuleVersionId) {
    return `중지 · 가공 버전 불일치 (모델은 가공 v${config.analysisModelTransformRuleVersionNo} 사용)`
  }
  return ''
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

const deleteApi = async () => {
  if (!externalApi.value || !canManageApi.value) {
    return
  }

  if (!confirm(`${externalApi.value.apiName} API를 삭제하시겠습니까?`)) {
    return
  }

  // 삭제 요청 상태를 설정한다.
  processingAction.value = 'delete'

  try {
    // External API 삭제 API를 호출한다.
    await deleteExternalApi(externalApi.value.externalApiId)

    // 삭제 완료 메시지를 표시한다.
    toastStore.success('외부 API 삭제 완료', `${externalApi.value.apiName} API가 삭제되었습니다.`)
  } catch (error) {
    console.error('External API 삭제 실패:', error)

    // 예상 가능한 업무 오류는 서버에서 반환한 메시지를 사용한다.
    const status = error.response?.status

    const message =
      (status === 409 || status === 404) && typeof error.response?.data === 'string'
        ? error.response.data
        : '외부 API 삭제 중 오류가 발생했습니다.'

    toastStore.error('외부 API 삭제 실패', message)

    return
  } finally {
    // 삭제 요청 상태를 해제한다.
    processingAction.value = null
  }

  // 삭제 성공 후 API 목록 화면으로 이동한다.
  await router.push('/externalApi')
}

onMounted(() => {
  fetchExternalApiDetail()
})
</script>

<template>
  <div class="space-y-4">
    <!-- 조회 중 -->
    <div
      v-if="loading"
      class="rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-500"
    >
      External API 정보를 불러오는 중입니다.
    </div>

    <template v-else-if="externalApi">
      <!-- 기본 정보 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-base font-semibold text-gray-900">기본 정보</h3>
            <p class="mt-1 text-sm text-gray-500">External API의 기본 호출 설정을 확인합니다.</p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              v-if="showAdminActions"
              type="button"
              :disabled="!canManageApi"
              class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              @click="executeApi"
            >
              <span class="inline-flex items-center gap-2">
                <!-- 즉시 실행 요청 중 로딩 표시 -->
                <span
                  v-if="processingAction === 'execute'"
                  class="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700"
                  aria-hidden="true"
                ></span>

                {{ processingAction === 'execute' ? '요청 중...' : '즉시 실행' }}
              </span>
            </button>

            <button
              v-if="showAdminActions"
              type="button"
              :disabled="!canManageApi"
              class="rounded-md bg-gray-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
              @click="router.push(`/externalApi/${externalApi.externalApiId}/edit`)"
            >
              수정
            </button>

            <button
              v-if="showAdminActions"
              type="button"
              :disabled="!canManageApi"
              class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              @click="
                router.push({
                  path: '/externalApi/add',
                  query: { copyFrom: externalApi.externalApiId },
                })
              "
            >
              복사
            </button>

            <button
              v-if="showAdminActions"
              type="button"
              :disabled="!canManageApi"
              class="rounded-md px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              @click="deleteApi"
            >
              <span class="inline-flex items-center gap-2">
                <!-- 삭제 요청 중 로딩 표시 -->
                <span
                  v-if="processingAction === 'delete'"
                  class="h-4 w-4 animate-spin rounded-full border-2 border-red-200 border-t-red-600"
                  aria-hidden="true"
                ></span>

                {{ processingAction === 'delete' ? '삭제 중...' : '삭제' }}
              </span>
            </button>

            <button
              type="button"
              :disabled="processingAction !== null"
              class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              @click="router.push('/externalApi')"
            >
              목록
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
          <div>
            <div class="text-xs font-medium text-gray-500">API 이름</div>
            <div class="mt-1 text-sm font-medium text-gray-900">
              {{ externalApi.apiName }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">HTTP Method</div>

            <span
              class="mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
              :class="getMethodClass(externalApi.httpMethod)"
            >
              {{ externalApi.httpMethod }}
            </span>
          </div>

          <div class="md:col-span-2">
            <div class="text-xs font-medium text-gray-500">API URL</div>
            <div class="mt-1 break-all text-sm text-gray-700">
              {{ externalApi.apiUrl }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">사용 여부</div>

            <span
              class="mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
              :class="getEnabledClass(externalApi.enabled)"
            >
              {{ getEnabledLabel(externalApi.enabled) }}
            </span>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">재시도 사용 여부</div>

            <span
              class="mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
              :class="getEnabledClass(externalApi.retryEnabled)"
            >
              {{ getEnabledLabel(externalApi.retryEnabled) }}
            </span>
          </div>

          <div v-if="externalApi.retryEnabled === 'Y'">
            <div class="text-xs font-medium text-gray-500">최대 재시도 횟수</div>
            <div class="mt-1 text-sm text-gray-700">{{ externalApi.maxRetryCount }}회</div>
          </div>

          <div v-if="externalApi.retryEnabled === 'Y'">
            <div class="text-xs font-medium text-gray-500">재시도 간격</div>
            <div class="mt-1 text-sm text-gray-700">{{ externalApi.retryIntervalSec }}초</div>
          </div>

          <div class="md:col-span-2">
            <div class="text-xs font-medium text-gray-500">설명</div>
            <div class="mt-1 text-sm text-gray-700">
              {{ externalApi.description || '-' }}
            </div>
          </div>
        </div>
      </section>

      <!-- 인증 정보 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-5">
          <h3 class="text-base font-semibold text-gray-900">인증 정보</h3>
          <p class="mt-1 text-sm text-gray-500">API 호출에 사용되는 인증 방식을 확인합니다.</p>
        </div>

        <div class="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
          <div>
            <div class="text-xs font-medium text-gray-500">인증 방식</div>
            <div class="mt-1 text-sm font-medium text-gray-900">
              {{ externalApi.authType || 'NONE' }}
            </div>
          </div>

          <template v-if="externalApi.authType === 'API_KEY'">
            <div>
              <div class="text-xs font-medium text-gray-500">전달 위치</div>
              <div class="mt-1 text-sm text-gray-700">
                {{ externalApi.authLocation || '-' }}
              </div>
            </div>

            <div>
              <div class="text-xs font-medium text-gray-500">Key 이름</div>
              <div class="mt-1 text-sm text-gray-700">
                {{ externalApi.authKey || '-' }}
              </div>
            </div>

            <div>
              <div class="text-xs font-medium text-gray-500">API Key</div>
              <div class="mt-1 text-sm text-gray-700">********</div>
            </div>
          </template>

          <template v-if="externalApi.authType === 'BEARER'">
            <div>
              <div class="text-xs font-medium text-gray-500">Bearer Token</div>
              <div class="mt-1 text-sm text-gray-700">********</div>
            </div>
          </template>

          <template v-if="externalApi.authType === 'BASIC'">
            <div>
              <div class="text-xs font-medium text-gray-500">Username</div>
              <div class="mt-1 text-sm text-gray-700">
                {{ externalApi.authUsername || '-' }}
              </div>
            </div>

            <div>
              <div class="text-xs font-medium text-gray-500">Password</div>
              <div class="mt-1 text-sm text-gray-700">********</div>
            </div>
          </template>

          <div v-if="!externalApi.authType || externalApi.authType === 'NONE'">
            <div class="text-xs font-medium text-gray-500">인증 정보</div>
            <div class="mt-1 text-sm text-gray-700">사용하지 않음</div>
          </div>
        </div>
      </section>

      <!-- 페이징 설정 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-5 flex items-center justify-between gap-4">
          <div>
            <h3 class="text-base font-semibold text-gray-900">페이징 설정</h3>
            <p class="mt-1 text-sm text-gray-500">
              여러 페이지로 제공되는 API의 반복 호출 설정입니다.
            </p>
          </div>

          <span
            class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
            :class="paging ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'"
          >
            {{ paging ? '설정됨' : '미설정' }}
          </span>
        </div>

        <div v-if="paging" class="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
          <div>
            <div class="text-xs font-medium text-gray-500">페이징 방식</div>
            <div class="mt-1 text-sm text-gray-700">
              {{ paging.paginationType }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">종료 조건</div>
            <div class="mt-1 text-sm text-gray-700">
              {{ paging.terminationType }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">페이지 번호 전달 위치</div>
            <div class="mt-1 text-sm text-gray-700">
              {{ paging.pageParamLocation }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">페이지 번호 파라미터명</div>
            <div class="mt-1 text-sm text-gray-700">
              {{ paging.pageParamName }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">시작 페이지</div>
            <div class="mt-1 text-sm text-gray-700">
              {{ paging.pageStart }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">페이지 크기 전달 위치</div>
            <div class="mt-1 text-sm text-gray-700">
              {{ paging.sizeParamLocation }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">페이지 크기 파라미터명</div>
            <div class="mt-1 text-sm text-gray-700">
              {{ paging.sizeParamName }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">페이지당 조회 건수</div>
            <div class="mt-1 text-sm text-gray-700">
              {{ paging.pageSize }}
            </div>
          </div>

          <div class="md:col-span-2">
            <div class="text-xs font-medium text-gray-500">전체 건수 경로</div>
            <div class="mt-1 break-all text-sm text-gray-700">
              {{ paging.totalCountPath }}
            </div>
          </div>

          <div>
            <div class="text-xs font-medium text-gray-500">최대 요청 횟수</div>
            <div class="mt-1 text-sm text-gray-700">{{ paging.maxRequestCount }}회</div>
          </div>
        </div>

        <div
          v-else
          class="rounded-md border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center text-sm text-gray-500"
        >
          등록된 페이징 설정이 없습니다.
        </div>
      </section>

      <!-- 파라미터 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-4">
          <h3 class="text-base font-semibold text-gray-900">파라미터</h3>
          <p class="mt-1 text-sm text-gray-500">
            API 호출 시 전달되는 Header, Query, Body 파라미터입니다.
          </p>
        </div>

        <div v-if="params.length > 0" class="overflow-x-auto rounded-lg border border-gray-200">
          <table class="w-full text-sm">
            <thead class="border-b border-gray-200 bg-gray-50">
              <tr>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  위치
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  이름
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  값 유형
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  값
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  포맷
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  이동 단위
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  이동 값
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  반복 설정
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  필수
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  순서
                </th>
                <th class="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">
                  설명
                </th>
              </tr>
            </thead>

            <tbody class="divide-y divide-gray-100">
              <tr
                v-for="param in params"
                :key="param.paramId"
                class="transition-colors hover:bg-gray-50"
              >
                <td class="px-4 py-3 text-center text-gray-600">
                  {{ param.paramLocation }}
                </td>

                <td class="px-4 py-3 text-center font-medium text-gray-900">
                  {{ param.paramName }}
                </td>

                <td class="px-4 py-3 text-center text-gray-600">
                  {{ param.valueType }}
                </td>

                <td class="max-w-xs px-4 py-3 text-gray-600">
                  <div class="truncate" :title="param.paramValue || ''">
                    {{ param.paramValue || '-' }}
                  </div>
                </td>

                <td class="px-4 py-3 text-center text-gray-600">
                  {{ param.valueFormat || '-' }}
                </td>

                <!-- 날짜·시간 이동 단위 -->
                <td class="px-4 py-3 text-center text-gray-600">
                  {{ getOffsetUnitLabel(param.offsetUnit) }}
                </td>

                <!-- 날짜·시간 이동 값 -->
                <td class="px-4 py-3 text-center text-gray-600">
                  {{ param.offsetUnit ? (param.offsetValue ?? 0) : '-' }}
                </td>

                <!-- 반복 설정 -->
                <td class="min-w-52 px-4 py-3 text-gray-600">
                  <div v-if="!param.repeatType || param.repeatType === 'NONE'">
                    <span class="text-sm text-gray-400">
                      {{ getRepeatTypeLabel(param.repeatType) }}
                    </span>
                  </div>

                  <!-- LIST: 등록된 반복 목록 -->
                  <div v-else-if="param.repeatType === 'LIST'" class="space-y-1">
                    <span class="text-xs font-semibold text-gray-900">
                      {{ getRepeatTypeLabel(param.repeatType) }}
                    </span>

                    <div
                      v-if="getRepeatValues(param).length > 0"
                      class="flex max-w-72 flex-wrap gap-1"
                    >
                      <span
                        v-for="(value, valueIndex) in getRepeatValues(param)"
                        :key="value.repeatValueId ?? valueIndex"
                        class="inline-flex rounded bg-gray-100 px-2 py-1 text-xs text-gray-700"
                      >
                        {{ value.paramValue }}
                      </span>
                    </div>

                    <p v-else class="text-xs text-gray-400">등록된 반복값 없음</p>

                    <p class="text-xs text-gray-500">총 {{ getRepeatValues(param).length }}개 값</p>
                  </div>

                  <!-- RANGE: 날짜 반복 범위 -->
                  <div v-else-if="param.repeatType === 'RANGE'" class="space-y-1">
                    <span class="text-xs font-semibold text-gray-900">
                      {{ getRepeatTypeLabel(param.repeatType) }}
                    </span>

                    <p class="text-xs">반복 단위: {{ getOffsetUnitLabel(param.repeatUnit) }}</p>

                    <p class="text-xs">
                      범위: {{ param.repeatStart ?? '-' }}
                      ~
                      {{ param.repeatEnd ?? '-' }}
                    </p>

                    <p class="text-xs">간격: {{ param.repeatStep ?? 1 }}</p>

                    <p class="text-xs text-gray-500">총 {{ getRepeatRangeCount(param) }}개 값</p>
                  </div>

                  <span v-else class="text-xs text-gray-400"> 알 수 없는 반복 방식 </span>
                </td>

                <td class="px-4 py-3 text-center">
                  <span
                    class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
                    :class="
                      param.requiredYn === 'Y'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-gray-100 text-gray-600'
                    "
                  >
                    {{ param.requiredYn === 'Y' ? '필수' : '선택' }}
                  </span>
                </td>

                <td class="px-4 py-3 text-center text-gray-600">
                  {{ param.sortOrder }}
                </td>

                <td class="max-w-xs px-4 py-3 text-gray-600">
                  <div class="truncate" :title="param.description || ''">
                    {{ param.description || '-' }}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div
          v-else
          class="rounded-md border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center text-sm text-gray-500"
        >
          등록된 파라미터가 없습니다.
        </div>
      </section>

      <!-- 자동 가공 설정 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-5 flex items-center justify-between gap-4">
          <div>
            <h3 class="text-base font-semibold text-gray-900">자동 가공 설정</h3>
            <p class="mt-1 text-sm text-gray-500">
              Raw Data 수집 시 자동으로 적용되는 가공 규칙 설정입니다.
            </p>
          </div>

          <span
            class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
            :class="
              autoConfigs.length > 0 ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
            "
          >
            {{ autoConfigs.length > 0 ? '설정됨' : '미설정' }}
          </span>
        </div>

        <!-- 연결된 자동 가공 규칙 -->
        <div
          v-if="autoConfigs.length > 0"
          class="overflow-x-auto rounded-lg border border-gray-200"
        >
          <table class="w-full text-sm">
            <thead class="border-b border-gray-200 bg-gray-50">
              <tr>
                <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">가공 규칙</th>
                <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">현재 버전</th>
                <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">자동 가공</th>
                <th class="px-4 py-3 text-center text-xs font-semibold text-gray-500">
                  자동 적재 모델
                </th>
              </tr>
            </thead>

            <tbody class="divide-y divide-gray-100">
              <tr
                v-for="config in autoConfigs"
                :key="config.autoConfigId"
                class="transition-colors hover:bg-gray-50"
              >
                <td class="px-4 py-3 text-center font-medium text-gray-900">
                  {{ config.ruleName }}
                </td>

                <td class="px-4 py-3 text-center text-gray-700">v{{ config.currentVersion }}</td>

                <td class="px-4 py-3 text-center">
                  <span
                    class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
                    :class="getEnabledClass(config.ruleEnabled === 'Y' ? config.enabled : 'N')"
                  >
                    {{
                      config.ruleEnabled === 'Y'
                        ? getEnabledLabel(config.enabled)
                        : '중지 · 규칙 사용 중지'
                    }}
                  </span>
                </td>

                <td class="px-4 py-3 text-center">
                  <span v-if="config.analysisModelId">
                    {{ config.analysisModelName }} (v{{ config.analysisModelVersionNo }})
                  </span>
                  <p v-if="getAutoLoadStatus(config)" class="text-xs text-gray-600">
                    {{ getAutoLoadStatus(config) }}
                  </p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 연결된 규칙 없음 -->
        <div
          v-else
          class="rounded-md border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center text-sm text-gray-500"
        >
          등록된 자동 가공 규칙이 없습니다.
        </div>
      </section>
    </template>
  </div>
</template>
