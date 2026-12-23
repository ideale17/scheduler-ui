<script setup>
import { computed, ref, watch } from 'vue'
import { getExternalApiList, getExternalApiParams } from '@/api/externalApi'
import { getLinkedExternalApis } from '@/api/transformAutoConfigApi'

const props = defineProps({
  transformRuleId: { type: [Number, String], default: '' },
  disabled: { type: Boolean, default: false },
})

const scopeParams = defineModel('scopeParams', { type: Array, required: true })

// 백엔드(AnalysisModelService)의 범위 파라미터 검증 규칙과 동일하게 유지한다.
const MAX_SCOPE_PARAM_COUNT = 10
const SCOPE_PARAM_PATTERN = /^[A-Za-z0-9_.-]{1,200}$/

// 페이지마다 값이 달라지는 파라미터를 범위에 넣으면 페이지 단위로 쪼개진다.
const PAGING_PARAM_NAMES = ['pageNo', 'numOfRows']

const REPEAT_TYPE_LABELS = { LIST: '목록 반복', RANGE: '기간 반복' }

// 규칙에 연결된 API. 연결된 API가 없으면 사용자가 직접 고른 API 하나를 사용한다.
const linkedApis = ref([])
const allApis = ref([])
const pickedApiId = ref('')

const params = ref([])
const showFixed = ref(false)
const isLoading = ref(false)
const isLoaded = ref(false)
const errorMessage = ref('')

// 뒤늦게 도착한 응답이 현재 선택한 규칙의 목록을 덮어쓰지 않도록 한다.
let requestId = 0

const pickedApi = computed(() =>
  allApis.value.find((api) => api.externalApiId === pickedApiId.value),
)

const sourceApis = computed(() => {
  if (linkedApis.value.length) {
    return linkedApis.value
  }

  return pickedApi.value ? [pickedApi.value] : []
})

/**
 * 파라미터 값이 어떻게 정해지는지 표시할 이름을 구한다.
 *
 * @param {Object} param API 파라미터
 * @returns {string} 값 방식 이름
 */
const getKindLabel = (param) => {
  if (REPEAT_TYPE_LABELS[param.repeatType]) {
    return REPEAT_TYPE_LABELS[param.repeatType]
  }

  if (param.valueType === 'CURRENT_DATE') {
    return '실행 날짜'
  }

  if (param.valueType === 'CURRENT_TIME' || param.valueType === 'CURRENT_DATETIME') {
    return '실행 시각'
  }

  return '고정값'
}

/**
 * 여러 API의 파라미터를 이름이 같은 것끼리 한 줄로 합친다.
 *
 * @param {Array} apis API 목록
 * @param {Array} paramLists API 순서대로 조회한 파라미터 목록
 * @returns {Array} 화면에 표시할 파라미터 목록
 */
const mergeParams = (apis, paramLists) => {
  const merged = new Map()

  paramLists.forEach((list, index) => {
    list.forEach((param) => {
      const name = param.paramName

      if (
        param.paramLocation === 'HEADER' ||
        PAGING_PARAM_NAMES.includes(name) ||
        !SCOPE_PARAM_PATTERN.test(name)
      ) {
        return
      }

      if (!merged.has(name)) {
        merged.set(name, { name, kinds: [], values: [], apiIds: [], description: '' })
      }

      const row = merged.get(name)

      row.kinds.push(getKindLabel(param))
      row.values.push(param.paramValue ?? '')
      row.apiIds.push(apis[index].externalApiId)
      row.description = row.description || param.description || ''
    })
  })

  return [...merged.values()].map((row) => {
    let kind = row.kinds.find((label) => label !== '고정값') ?? '고정값'

    // 고정값이라도 API마다 값이 다르면 API별로 범위가 나뉘어야 한다.
    if (kind === '고정값' && new Set(row.values).size > 1) {
      kind = 'API마다 다름'
    }

    return {
      name: row.name,
      kind,
      description: row.description,
      // 범위에서 빠지면 다른 데이터까지 교체될 수 있는 파라미터
      splitsScope: kind !== '고정값' && kind !== '실행 시각',
      missingApiNames: apis
        .filter((api) => !row.apiIds.includes(api.externalApiId))
        .map((api) => api.apiName),
    }
  })
}

/**
 * API들의 파라미터를 조회해 후보 목록을 만들고, 선택된 값이 없으면 자동으로 체크한다.
 *
 * @param {Array} apis API 목록
 * @param {number} currentRequestId 이 조회의 요청 번호
 */
const loadParams = async (apis, currentRequestId) => {
  const responses = await Promise.all(apis.map((api) => getExternalApiParams(api.externalApiId)))

  if (currentRequestId !== requestId) {
    return
  }

  const lists = responses.map((response) => (Array.isArray(response.data) ? response.data : []))

  params.value = mergeParams(apis, lists)

  if (!scopeParams.value.length) {
    scopeParams.value = params.value
      .filter((param) => param.splitsScope && !param.missingApiNames.length)
      .slice(0, MAX_SCOPE_PARAM_COUNT)
      .map((param) => param.name)
  }
}

/**
 * 조회 상태와 오류 표시를 처리하며 조회 작업을 실행한다.
 *
 * @param {Function} task 요청 번호를 받아 실행할 조회 작업
 */
const runLoad = async (task) => {
  const currentRequestId = ++requestId

  params.value = []
  showFixed.value = false
  errorMessage.value = ''
  isLoaded.value = false
  isLoading.value = true

  try {
    await task(currentRequestId)

    if (currentRequestId === requestId) {
      isLoaded.value = true
    }
  } catch (error) {
    if (currentRequestId !== requestId) {
      return
    }

    console.error('범위 파라미터 후보 조회 실패:', error)
    errorMessage.value = '범위 파라미터 후보를 불러오지 못했습니다.'
  } finally {
    if (currentRequestId === requestId) {
      isLoading.value = false
    }
  }
}

/**
 * 가공 규칙에 연결된 API와 파라미터를 조회한다.
 * 연결된 API가 없으면 직접 고를 수 있도록 전체 API 목록을 조회한다.
 */
const loadByRule = () => {
  linkedApis.value = []
  allApis.value = []
  pickedApiId.value = ''

  if (!props.transformRuleId) {
    ++requestId
    params.value = []
    errorMessage.value = ''
    isLoading.value = false
    isLoaded.value = false
    return
  }

  runLoad(async (currentRequestId) => {
    const response = await getLinkedExternalApis(Number(props.transformRuleId))

    if (currentRequestId !== requestId) {
      return
    }

    const apis = Array.isArray(response.data) ? response.data : []

    if (apis.length) {
      linkedApis.value = apis
      await loadParams(apis, currentRequestId)
      return
    }

    const listResponse = await getExternalApiList()

    if (currentRequestId === requestId) {
      allApis.value = Array.isArray(listResponse.data) ? listResponse.data : []
    }
  })
}

/**
 * 직접 고른 API의 파라미터를 조회한다.
 * 이미 선택한 파라미터 중 이 API에 있는 것은 유지하고, 하나도 없으면 자동으로 체크한다.
 */
const loadByPickedApi = () => {
  if (!pickedApi.value) {
    ++requestId
    params.value = []
    errorMessage.value = ''
    isLoading.value = false
    return
  }

  const api = pickedApi.value

  runLoad(async (currentRequestId) => {
    const previous = scopeParams.value

    await loadParams([api], currentRequestId)

    if (currentRequestId !== requestId || !previous.length) {
      return
    }

    const kept = previous.filter((name) => params.value.some((param) => param.name === name))

    scopeParams.value = kept.length
      ? kept
      : params.value
          .filter((param) => param.splitsScope)
          .slice(0, MAX_SCOPE_PARAM_COUNT)
          .map((param) => param.name)
  })
}

/**
 * 조회에 실패했을 때 마지막 조회를 다시 실행한다.
 */
const retry = () => {
  if (pickedApi.value) {
    loadByPickedApi()
    return
  }

  loadByRule()
}

watch(() => props.transformRuleId, loadByRule, { immediate: true })

const isSelected = (name) => scopeParams.value.includes(name)

const fixedParams = computed(() => params.value.filter((param) => param.kind === '고정값'))

const hasVaryingParams = computed(() => params.value.length > fixedParams.value.length)

// 이미 저장되어 있지만 현재 API에는 없는 파라미터
const unknownParams = computed(() => {
  if (!isLoaded.value) {
    return []
  }

  return scopeParams.value
    .filter((name) => !params.value.some((param) => param.name === name))
    .map((name) => ({ name, kind: '-', description: '', unknown: true, missingApiNames: [] }))
})

// 고정값 파라미터는 접어 두되, 선택했거나 고정값만 있으면 바로 보여준다.
const rows = computed(() => [
  ...params.value.filter(
    (param) =>
      param.kind !== '고정값' ||
      showFixed.value ||
      !hasVaryingParams.value ||
      isSelected(param.name),
  ),
  ...unknownParams.value,
])

/**
 * 체크박스를 사용할 수 있는지 확인한다. 이미 선택한 것은 언제든 해제할 수 있다.
 *
 * @param {Object} row 표의 한 줄
 * @returns {boolean} 사용할 수 있으면 true
 */
const isSelectable = (row) =>
  isSelected(row.name) ||
  (!row.missingApiNames.length && scopeParams.value.length < MAX_SCOPE_PARAM_COUNT)

/**
 * 파라미터가 API에 있는지 표시할 문구를 구한다.
 *
 * @param {Object} row 표의 한 줄
 * @returns {string} 표시할 문구
 */
const getApiText = (row) => {
  if (row.unknown) {
    return sourceApis.value.length ? '연결된 API에 없음' : '확인할 API 없음'
  }

  if (row.missingApiNames.length) {
    return `${row.missingApiNames.join(', ')}에 없음`
  }

  return sourceApis.value.length > 1 ? `${sourceApis.value.length}개 모두` : '있음'
}

const droppedNames = computed(() =>
  params.value
    .filter((param) => param.splitsScope && !isSelected(param.name))
    .map((param) => param.name)
    .join(', '),
)
</script>

<template>
  <div>
    <p v-if="!transformRuleId" class="rounded-md border border-gray-200 p-4 text-sm text-gray-500">
      가공 규칙을 먼저 선택해주세요.
    </p>

    <template v-else>
      <p v-if="linkedApis.length" class="mb-2 break-words text-sm text-gray-500">
        연결된 API {{ linkedApis.length }}개:
        {{ linkedApis.map((api) => api.apiName).join(', ') }}
      </p>

      <!-- 규칙에 연결된 API가 없을 때만 API를 직접 고른다. -->
      <div v-else-if="allApis.length" class="mb-3 rounded-md border border-gray-200 p-4">
        <label class="mb-2 block text-sm text-gray-700" for="scope-param-api">
          이 가공 규칙에 연결된 API가 없습니다. 파라미터를 가져올 API를 선택해주세요.
        </label>

        <select
          id="scope-param-api"
          v-model="pickedApiId"
          class="w-full max-w-md rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
          :disabled="disabled"
          @change="loadByPickedApi"
        >
          <option value="">API 선택</option>

          <option v-for="api in allApis" :key="api.externalApiId" :value="api.externalApiId">
            {{ api.apiName }}
          </option>
        </select>
      </div>

      <p v-if="isLoading" class="rounded-md border border-gray-200 p-4 text-sm text-gray-500">
        파라미터를 불러오는 중입니다.
      </p>

      <p v-else-if="errorMessage" role="alert" class="text-sm text-red-600">
        {{ errorMessage }}

        <button type="button" class="ml-1 underline" @click="retry">다시 시도</button>
      </p>

      <template v-else>
        <div v-if="rows.length" class="overflow-x-auto rounded-md border border-gray-200">
          <table class="w-full min-w-[640px] text-sm">
            <thead class="border-b border-gray-200 bg-gray-50 text-xs text-gray-500">
              <tr>
                <th class="w-14 px-3 py-2 text-center">선택</th>
                <th class="px-3 py-2 text-left">파라미터명</th>
                <th class="px-3 py-2 text-left">값 방식</th>
                <th class="px-3 py-2 text-left">설명</th>
                <th class="px-3 py-2 text-left">연결된 API</th>
              </tr>
            </thead>

            <tbody class="divide-y divide-gray-100">
              <tr v-for="row in rows" :key="row.name" class="hover:bg-gray-50">
                <td class="px-3 py-2 text-center">
                  <input
                    :id="`scope-param-${row.name}`"
                    v-model="scopeParams"
                    type="checkbox"
                    :value="row.name"
                    :disabled="disabled || !isSelectable(row)"
                  />
                </td>

                <td class="px-3 py-2 font-mono text-gray-900">
                  <label class="cursor-pointer" :for="`scope-param-${row.name}`">
                    {{ row.name }}
                  </label>
                </td>

                <td class="px-3 py-2 text-gray-600">{{ row.kind }}</td>
                <td class="px-3 py-2 text-gray-500">{{ row.description || '-' }}</td>

                <td
                  class="px-3 py-2"
                  :class="
                    row.unknown || row.missingApiNames.length ? 'text-red-600' : 'text-gray-600'
                  "
                >
                  {{ getApiText(row) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p
          v-else-if="sourceApis.length"
          class="rounded-md border border-gray-200 p-4 text-sm text-gray-500"
        >
          선택할 수 있는 파라미터가 없습니다.
        </p>

        <button
          v-if="hasVaryingParams && fixedParams.length"
          type="button"
          class="mt-2 text-sm text-gray-600 underline hover:text-gray-900"
          @click="showFixed = !showFixed"
        >
          {{
            showFixed ? '고정값 파라미터 접기' : `고정값 파라미터 ${fixedParams.length}개 더 보기`
          }}
        </button>

        <p
          v-if="scopeParams.length"
          class="mt-3 break-words rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-700"
        >
          <span class="font-mono">{{ scopeParams.join(', ') }}</span>
          값이 같은 데이터를 다시 수집하면, 먼저 적재한 데이터를 새 데이터로 교체합니다.
        </p>

        <p v-if="scopeParams.length && droppedNames" class="mt-3 text-sm text-amber-700">
          ⚠ {{ droppedNames }} 없이 저장하면, 이번에 수집하지 않은 다른 {{ droppedNames }}의 기존
          데이터도 삭제될 수 있습니다.
        </p>
      </template>
    </template>
  </div>
</template>
