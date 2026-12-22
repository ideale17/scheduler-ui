<script setup>
import { ref } from 'vue'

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

  inputError.value = getInputError(name)

  if (inputError.value) {
    return false
  }

  scopeParams.value = [...scopeParams.value, name]
  paramInput.value = ''

  return true
}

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
    </div>

    <p v-if="warning" class="mt-3 text-sm text-amber-700">⚠ {{ warning }}</p>
  </section>
</template>
