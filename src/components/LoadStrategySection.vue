<script setup>
import { ref } from 'vue'
import ScopeParamModal from '@/components/ScopeParamModal.vue'

defineProps({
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

const isModalOpen = ref(false)
const openButtonRef = ref(null)

const closeModal = () => {
  isModalOpen.value = false
  openButtonRef.value?.focus()
}

const applyParams = (names) => {
  scopeParams.value = names
  closeModal()
}

const removeParam = (name) => {
  scopeParams.value = scopeParams.value.filter((param) => param !== name)
}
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

      <div class="flex items-start gap-2">
        <div
          class="flex min-h-[38px] min-w-0 flex-1 flex-wrap items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-1.5"
        >
          <span v-if="!scopeParams.length" class="text-sm text-gray-400">
            선택된 파라미터가 없습니다.
          </span>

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
        </div>

        <button
          ref="openButtonRef"
          type="button"
          class="shrink-0 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          :disabled="disabled"
          @click="isModalOpen = true"
        >
          파라미터 선택
        </button>
      </div>
    </div>

    <p v-if="warning" class="mt-3 text-sm text-amber-700">⚠ {{ warning }}</p>

    <ScopeParamModal
      v-if="isModalOpen"
      :selected="scopeParams"
      @apply="applyParams"
      @close="closeModal"
    />
  </section>
</template>
