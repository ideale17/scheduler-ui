<script setup>
import ScopeParamTable from '@/components/ScopeParamTable.vue'

defineProps({
  transformRuleId: { type: [Number, String], default: '' },
  disabled: { type: Boolean, default: false },
  warning: { type: String, default: '' },
})

const loadStrategy = defineModel('loadStrategy', { type: String, required: true })
const scopeParams = defineModel('scopeParams', { type: Array, required: true })

const strategyOptions = [
  { value: 'APPEND', label: '누적 적재', description: '가공 결과를 계속 추가합니다.' },
  {
    value: 'REPLACE_SCOPE',
    label: '범위 교체',
    description: '같은 범위의 기존 데이터를 교체합니다.',
  },
]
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
      <div class="mb-1 text-sm font-medium text-gray-700">
        범위 파라미터 <span class="text-red-500">*</span>
      </div>

      <ScopeParamTable
        v-model:scope-params="scopeParams"
        :transform-rule-id="transformRuleId"
        :disabled="disabled"
      />
    </div>

    <p v-if="warning" class="mt-3 text-sm text-amber-700">⚠ {{ warning }}</p>
  </section>
</template>
