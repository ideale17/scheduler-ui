<script setup>
import { onMounted, ref } from 'vue'
import { getExternalApiList, getExternalApiParams } from '@/api/externalApi'

const props = defineProps({
  selected: { type: Array, required: true },
})

const emit = defineEmits(['apply', 'close'])

// 백엔드(AnalysisModelService)의 범위 파라미터 검증 규칙과 동일하게 유지한다.
const MAX_SCOPE_PARAM_COUNT = 10
const SCOPE_PARAM_PATTERN = /^[A-Za-z0-9_.-]{1,200}$/

// 페이지마다 값이 달라지는 파라미터를 범위에 넣으면 페이지 단위로 쪼개진다.
const PAGING_PARAM_NAMES = ['pageNo', 'numOfRows']

const REPEAT_TYPE_LABELS = { LIST: '목록 반복', RANGE: '기간 반복' }

const modalRef = ref(null)
const draft = ref([...props.selected])

const apiList = ref([])
const selectedApiId = ref('')
const params = ref([])
const isLoadingApis = ref(false)
const isLoadingParams = ref(false)
const errorMessage = ref('')

// 뒤늦게 도착한 응답이 현재 선택한 API의 목록을 덮어쓰지 않도록 한다.
let paramRequestId = 0

const isRepeatParam = (param) => param.repeatType in REPEAT_TYPE_LABELS

const isSelectable = (name) =>
  draft.value.includes(name) ||
  (draft.value.length < MAX_SCOPE_PARAM_COUNT && SCOPE_PARAM_PATTERN.test(name))

const fetchApiList = async () => {
  isLoadingApis.value = true

  try {
    const response = await getExternalApiList()

    apiList.value = Array.isArray(response.data) ? response.data : []
  } catch (error) {
    console.error('External API 목록 조회 실패:', error)
    errorMessage.value = 'API 목록을 불러오지 못했습니다.'
  } finally {
    isLoadingApis.value = false
  }
}

const fetchParams = async () => {
  const requestId = ++paramRequestId

  params.value = []
  errorMessage.value = ''
  isLoadingParams.value = false

  if (!selectedApiId.value) {
    return
  }

  isLoadingParams.value = true

  try {
    const response = await getExternalApiParams(selectedApiId.value)

    if (requestId !== paramRequestId) {
      return
    }

    const list = Array.isArray(response.data) ? response.data : []

    // 헤더와 페이징 파라미터는 제외하고, 범위로 주로 쓰는 반복 파라미터를 앞에 둔다.
    params.value = list
      .filter(
        (param) =>
          param.paramLocation !== 'HEADER' && !PAGING_PARAM_NAMES.includes(param.paramName),
      )
      .sort((a, b) => Number(isRepeatParam(b)) - Number(isRepeatParam(a)))
  } catch (error) {
    if (requestId !== paramRequestId) {
      return
    }

    console.error('External API 파라미터 조회 실패:', error)
    errorMessage.value = 'API 파라미터를 불러오지 못했습니다.'
  } finally {
    if (requestId === paramRequestId) {
      isLoadingParams.value = false
    }
  }
}

onMounted(() => {
  modalRef.value?.focus()
  fetchApiList()
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      @click.self="emit('close')"
    >
      <div
        ref="modalRef"
        role="dialog"
        aria-modal="true"
        aria-labelledby="scope-param-modal-title"
        tabindex="-1"
        class="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-xl outline-none"
        @keydown.esc.stop="emit('close')"
      >
        <div class="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h3 id="scope-param-modal-title" class="text-base font-semibold text-gray-900">
            범위 파라미터 선택
          </h3>

          <button
            type="button"
            class="rounded-md px-2 py-1 text-gray-500 hover:bg-gray-100"
            aria-label="닫기"
            @click="emit('close')"
          >
            ✕
          </button>
        </div>

        <div class="overflow-y-auto p-5">
          <label class="mb-1 block text-sm font-medium text-gray-700" for="scope-param-api">
            API
          </label>

          <select
            id="scope-param-api"
            v-model="selectedApiId"
            class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
            :disabled="isLoadingApis"
            @change="fetchParams"
          >
            <option value="">{{ isLoadingApis ? 'API 목록 조회 중...' : 'API 선택' }}</option>

            <option v-for="api in apiList" :key="api.externalApiId" :value="api.externalApiId">
              {{ api.apiName }}
            </option>
          </select>

          <p v-if="errorMessage" role="alert" class="mt-2 text-sm text-red-600">
            {{ errorMessage }}
          </p>

          <div class="mt-4 overflow-x-auto rounded-md border border-gray-200">
            <table class="w-full text-sm">
              <thead class="border-b border-gray-200 bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th class="w-12 px-3 py-2 text-center">선택</th>
                  <th class="px-3 py-2 text-left">파라미터명</th>
                  <th class="px-3 py-2 text-left">반복 방식</th>
                  <th class="px-3 py-2 text-left">설명</th>
                </tr>
              </thead>

              <tbody class="divide-y divide-gray-100">
                <tr
                  v-for="param in params"
                  :key="`${param.paramLocation}-${param.paramName}`"
                  class="hover:bg-gray-50"
                >
                  <td class="px-3 py-2 text-center">
                    <input
                      :id="`scope-param-${param.paramLocation}-${param.paramName}`"
                      v-model="draft"
                      type="checkbox"
                      :value="param.paramName"
                      :disabled="!isSelectable(param.paramName)"
                    />
                  </td>

                  <td class="px-3 py-2 font-mono text-gray-900">
                    <label
                      class="cursor-pointer"
                      :for="`scope-param-${param.paramLocation}-${param.paramName}`"
                    >
                      {{ param.paramName }}
                    </label>
                  </td>

                  <td class="px-3 py-2 text-gray-600">
                    {{ REPEAT_TYPE_LABELS[param.repeatType] ?? '-' }}
                  </td>

                  <td class="px-3 py-2 text-gray-500">{{ param.description || '-' }}</td>
                </tr>

                <tr v-if="!params.length">
                  <td colspan="4" class="px-4 py-8 text-center text-gray-500">
                    <template v-if="isLoadingParams">파라미터를 불러오는 중입니다.</template>
                    <template v-else-if="!selectedApiId">API를 선택해주세요.</template>
                    <template v-else>선택할 수 있는 파라미터가 없습니다.</template>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="flex items-center justify-between gap-3 border-t border-gray-200 px-5 py-4">
          <p class="min-w-0 break-all text-sm text-gray-500">
            {{ draft.length }}개 선택<span v-if="draft.length">: {{ draft.join(', ') }}</span>
          </p>

          <div class="flex shrink-0 gap-2">
            <button
              type="button"
              class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              @click="emit('close')"
            >
              취소
            </button>

            <button
              type="button"
              class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
              @click="emit('apply', [...draft])"
            >
              적용
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
