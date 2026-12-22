<script setup>
import { ref, watch } from 'vue'
import { getExternalApiList, getExternalApiParams } from '@/api/externalApi'

defineProps({
  disabled: { type: Boolean, default: false },
  warning: { type: String, default: '' },
})

const loadStrategy = defineModel('loadStrategy', { type: String, required: true })
const scopeParams = defineModel('scopeParams', { type: Array, required: true })

// 백엔드(AnalysisModelService)의 범위 파라미터 검증 규칙과 동일하게 유지한다.
const MAX_SCOPE_PARAM_COUNT = 10
const SCOPE_PARAM_PATTERN = /^[A-Za-z0-9_.-]+$/

// 페이지마다 값이 달라지는 파라미터를 범위에 넣으면 페이지 단위로 쪼개진다.
const PAGING_PARAM_NAMES = ['pageNo', 'numOfRows']

const strategyOptions = [
  { value: 'APPEND', label: '누적 적재', description: '가공 결과를 계속 추가합니다.' },
  {
    value: 'REPLACE_SCOPE',
    label: '범위 교체',
    description: '같은 범위의 기존 데이터를 교체합니다.',
  },
]

const paramInput = ref('')
const inputError = ref('')

const getInputError = (name) => {
  if (!SCOPE_PARAM_PATTERN.test(name)) {
    return '영문, 숫자, _, ., - 만 사용할 수 있습니다.'
  }

  if (scopeParams.value.includes(name)) {
    return '이미 추가된 파라미터입니다.'
  }

  if (scopeParams.value.length >= MAX_SCOPE_PARAM_COUNT) {
    return `범위 파라미터는 ${MAX_SCOPE_PARAM_COUNT}개까지 지정할 수 있습니다.`
  }

  if (PAGING_PARAM_NAMES.includes(name)) {
    return '페이징 파라미터는 범위로 지정할 수 없습니다.'
  }

  return ''
}

/**
 * 검증을 통과한 이름을 범위 파라미터에 추가한다.
 */
const addParam = (name) => {
  inputError.value = getInputError(name)

  if (inputError.value) {
    return false
  }

  scopeParams.value = [...scopeParams.value, name]

  return true
}

/**
 * 입력 중인 이름을 목록에 추가한다.
 *
 * 저장 직전에도 호출하므로, 추가하지 못한 입력값이 남으면 false를 반환한다.
 */
const commit = () => {
  const name = paramInput.value.trim()

  if (loadStrategy.value !== 'REPLACE_SCOPE' || !name) {
    inputError.value = ''
    return true
  }

  if (!addParam(name)) {
    return false
  }

  paramInput.value = ''

  return true
}

// 범위 파라미터를 직접 외우지 않도록 API의 요청 파라미터를 보여 준다.
const apiList = ref([])
const selectedApiId = ref('')
const candidates = ref([])
const isLoadingCandidates = ref(false)
const candidateError = ref('')

let candidateRequestId = 0

const isRepeatParam = (param) => ['LIST', 'RANGE'].includes(param.repeatType)

const fetchApiList = async () => {
  candidateError.value = ''

  try {
    const response = await getExternalApiList()

    apiList.value = Array.isArray(response.data) ? response.data : []
  } catch (error) {
    console.error('External API 목록 조회 실패:', error)
    candidateError.value = 'API 목록을 불러오지 못했습니다. 파라미터명을 직접 입력해주세요.'
  }
}

const fetchCandidates = async () => {
  const requestId = ++candidateRequestId

  candidates.value = []
  candidateError.value = ''
  isLoadingCandidates.value = false

  if (!selectedApiId.value) {
    return
  }

  isLoadingCandidates.value = true

  try {
    const response = await getExternalApiParams(selectedApiId.value)

    if (requestId !== candidateRequestId) {
      return
    }

    const params = Array.isArray(response.data) ? response.data : []

    // 헤더와 페이징 파라미터는 제외하고, 범위로 주로 쓰는 반복 파라미터를 앞에 둔다.
    candidates.value = params
      .filter(
        (param) =>
          param.paramLocation !== 'HEADER' && !PAGING_PARAM_NAMES.includes(param.paramName),
      )
      .sort((a, b) => Number(isRepeatParam(b)) - Number(isRepeatParam(a)))
  } catch (error) {
    if (requestId !== candidateRequestId) {
      return
    }

    console.error('External API 파라미터 조회 실패:', error)
    candidateError.value = 'API 파라미터를 불러오지 못했습니다.'
  } finally {
    if (requestId === candidateRequestId) {
      isLoadingCandidates.value = false
    }
  }
}

// 범위 교체를 선택한 경우에만 API 목록을 조회한다.
watch(
  loadStrategy,
  (strategy) => {
    if (strategy === 'REPLACE_SCOPE' && !apiList.value.length) {
      fetchApiList()
    }
  },
  { immediate: true },
)

const removeParam = (name) => {
  scopeParams.value = scopeParams.value.filter((param) => param !== name)
  inputError.value = ''
}

defineExpose({ commit })
</script>

<template>
  <section class="rounded-lg border border-gray-200 bg-white p-5">
    <h3 class="mb-4 text-base font-semibold text-gray-900">적재 방식</h3>

    <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
      <label
        v-for="option in strategyOptions"
        :key="option.value"
        class="flex cursor-pointer items-start gap-3 rounded-md border p-3"
        :class="loadStrategy === option.value ? 'border-gray-900 bg-gray-50' : 'border-gray-300'"
      >
        <input
          v-model="loadStrategy"
          type="radio"
          class="mt-1"
          :value="option.value"
          :disabled="disabled"
        />

        <span>
          <span class="block text-sm font-medium text-gray-900">{{ option.label }}</span>
          <span class="mt-0.5 block text-xs text-gray-500">{{ option.description }}</span>
        </span>
      </label>
    </div>

    <div v-if="loadStrategy === 'REPLACE_SCOPE'" class="mt-4">
      <label class="mb-1 block text-sm font-medium text-gray-700">
        범위 파라미터 <span class="text-red-500">*</span>
      </label>

      <div
        class="flex flex-wrap items-center gap-2 rounded-md border border-gray-300 bg-white px-2 py-1.5 focus-within:border-gray-500"
      >
        <span
          v-for="param in scopeParams"
          :key="param"
          class="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-0.5 font-mono text-xs text-gray-700"
        >
          {{ param }}

          <button
            type="button"
            class="text-gray-400 hover:text-gray-700"
            :aria-label="`${param} 삭제`"
            :disabled="disabled"
            @click="removeParam(param)"
          >
            ×
          </button>
        </span>

        <input
          v-model="paramInput"
          class="min-w-[180px] flex-1 px-1 py-0.5 text-sm outline-none"
          maxlength="200"
          placeholder="파라미터명 입력 후 Enter"
          :disabled="disabled"
          @keydown.enter.prevent="commit"
          @blur="commit"
        />
      </div>

      <p v-if="inputError" class="mt-1 text-xs text-red-600">{{ inputError }}</p>

      <p class="mt-1 text-xs text-gray-500">API 요청 파라미터명과 똑같이 입력하세요.</p>

      <div class="mt-3 flex flex-wrap items-center gap-2">
        <label class="text-sm text-gray-700" for="scope-param-api">파라미터를 가져올 API</label>

        <select
          id="scope-param-api"
          v-model="selectedApiId"
          class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-gray-500"
          :disabled="disabled"
          @change="fetchCandidates"
        >
          <option value="">API 선택</option>

          <option v-for="api in apiList" :key="api.externalApiId" :value="api.externalApiId">
            {{ api.apiName }}
          </option>
        </select>

        <button
          v-for="param in candidates"
          :key="`${param.paramLocation}-${param.paramName}`"
          type="button"
          class="rounded-full border border-gray-300 bg-white px-2.5 py-0.5 font-mono text-xs text-gray-700 hover:bg-gray-50 disabled:cursor-default disabled:opacity-40"
          :disabled="disabled || scopeParams.includes(param.paramName)"
          @click="addParam(param.paramName)"
        >
          + {{ param.paramName }}<span v-if="isRepeatParam(param)"> (반복)</span>
        </button>

        <span v-if="isLoadingCandidates" class="text-xs text-gray-500">조회 중...</span>

        <span
          v-else-if="selectedApiId && !candidates.length && !candidateError"
          class="text-xs text-gray-500"
        >
          선택할 수 있는 파라미터가 없습니다.
        </span>
      </div>

      <p v-if="candidateError" class="mt-1 text-xs text-red-600">{{ candidateError }}</p>
    </div>

    <p v-if="warning" class="mt-3 text-sm text-amber-700">⚠ {{ warning }}</p>
  </section>
</template>
