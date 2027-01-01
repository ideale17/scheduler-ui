<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  createTransformRule,
  previewTransformRule as requestTransformPreview,
} from '@/api/transformRuleApi'
import { parseXmlTree } from '@/utils/xmlUtils'
import { findAutoMappingCandidates } from '@/utils/transformAutoMapping'

const router = useRouter()

const isSaving = ref(false)
const isPreviewing = ref(false)
const errorMessage = ref('')
const sampleError = ref('')
const sampleValidated = ref(false)
const sampleData = ref('')

const rule = ref({
  ruleName: '',
  description: '',
  enabled: 'Y',
})

const version = ref({
  dataFormat: 'JSON',
  repeatPath: '',
})

const fields = ref([])
const previewResult = ref(null)
const previewError = ref('')
const isPreviewed = ref(false)
const autoMappingMessage = ref('')
const autoMappingError = ref('')
const hasRepeatPathError = ref(false)
let previewRequestId = 0

const inputClass =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500'

// 자동 매핑 시 반복 경로가 비어 있으면 입력칸을 강조한다.
const repeatPathInputClass = computed(() =>
  hasRepeatPathError.value
    ? inputClass.replace('border-gray-300', 'border-red-500').replace('bg-white', 'bg-red-50')
    : inputClass,
)

// DATE 타입에서 선택할 수 있는 원본 날짜 형식. 백엔드의 허용 목록과 같아야 한다.
const dateFormatOptions = [
  { value: 'yyyy-MM-dd', example: '2026-12-24' },
  { value: 'yyyyMMdd', example: '20261224' },
  { value: 'yyyy.MM.dd', example: '2026.12.24' },
  { value: 'yyyy/MM/dd', example: '2026/12/24' },
  { value: 'yy.MM.dd', example: '26.12.24, 1970~2069년' },
]

const transformTypeOptions = [
  { value: 'DIRECT', label: 'DIRECT - 단일 필드 추출' },
  { value: 'CONCAT', label: 'CONCAT - 문자열 결합' },
  { value: 'DATE_COMBINE', label: 'DATE_COMBINE - 날짜 결합' },
]

const parsedSample = computed(() => {
  if (!sampleData.value.trim()) {
    return { valid: false, value: null, error: '샘플 데이터를 입력해주세요.' }
  }

  if (version.value.dataFormat === 'JSON') {
    try {
      const value = JSON.parse(sampleData.value)

      if (value === null || typeof value !== 'object') {
        return {
          valid: false,
          value: null,
          error: 'JSON 샘플은 객체 또는 배열이어야 합니다.',
        }
      }

      return { valid: true, value, error: '' }
    } catch {
      return { valid: false, value: null, error: 'JSON 형식이 올바르지 않습니다.' }
    }
  }

  const result = parseXmlTree(sampleData.value)

  return {
    valid: result.valid,
    value: result.root,
    error: result.error,
  }
})

const resetSampleValidation = () => {
  sampleValidated.value = false
  sampleError.value = ''
}

const validateSample = () => {
  sampleValidated.value = true
  sampleError.value = parsedSample.value.error

  return parsedSample.value.valid
}

// 추출 필드 추가
const addField = () => {
  fields.value.push({
    sourcePaths: [''],
    transformType: 'DIRECT',
    separator: '',
    targetName: '',
    dataType: 'STRING',
    valueFormat: '',
    requiredYn: 'N',
  })
}

// 추출 필드 삭제
const removeField = (index) => {
  fields.value.splice(index, 1)
}

/**
 * 원본 경로로 출력 필드명을 만든다.
 * 경로의 마지막 이름을 쓰고, 이미 있는 이름과 겹치면 경로 전체를 밑줄로 이어 구분한다.
 *
 * @param {string} path 원본 경로 (예: loc.lat)
 * @param {Set<string>} targetNames 이미 사용 중인 출력 필드명
 * @returns {string} 겹치지 않는 출력 필드명
 */
const createTargetName = (path, targetNames) => {
  const lastName = path.split('.').pop()

  if (!targetNames.has(lastName)) {
    return lastName
  }

  const fullName = path.replaceAll('.', '_')
  let targetName = fullName
  let suffix = 2

  while (targetNames.has(targetName)) {
    targetName = `${fullName}_${suffix}`
    suffix++
  }

  return targetName
}

/**
 * 샘플 데이터의 반복 대상 하위 경로를 DIRECT 추출 필드로 추가한다.
 * 반복 경로는 사용자가 직접 입력해야 하며, 이미 입력된 필드는 덮어쓰지 않고 같은 원본 경로는 건너뛴다.
 * 결과는 autoMappingMessage, autoMappingError에 설정한다.
 */
const autoMapFields = () => {
  autoMappingMessage.value = ''
  autoMappingError.value = ''
  hasRepeatPathError.value = false

  // 1. 반복 경로는 사용자가 직접 입력해야 한다.
  const repeatPath = version.value.repeatPath.trim()

  if (!repeatPath) {
    hasRepeatPathError.value = true
    autoMappingError.value = '자동 매핑을 하려면 반복 경로를 먼저 입력해주세요.'
    return
  }

  // 2. 샘플 데이터 문법을 검사한다.
  if (!validateSample()) {
    autoMappingError.value = '샘플 데이터 형식을 확인해주세요.'
    return
  }

  // 3. 반복 대상 하위의 원본 경로 후보를 찾는다. XML은 문법 검사를 통과했으므로 DOM으로 다시 파싱해서 넘긴다.
  const dataFormat = version.value.dataFormat
  const sample =
    dataFormat === 'JSON'
      ? parsedSample.value.value
      : new DOMParser().parseFromString(sampleData.value, 'application/xml').documentElement

  const { error, candidates } = findAutoMappingCandidates({
    dataFormat,
    sample,
    repeatPath,
  })

  if (error) {
    autoMappingError.value = error
    return
  }

  // 4. 기존 필드에 없는 원본 경로만 추가한다.
  const existingPaths = new Set(
    fields.value.flatMap((field) => field.sourcePaths.map((path) => path.trim())),
  )
  const targetNames = new Set(fields.value.map((field) => field.targetName.trim()))
  let addedCount = 0
  let skippedCount = 0

  for (const candidate of candidates) {
    if (existingPaths.has(candidate.path)) {
      skippedCount++
      continue
    }

    const targetName = createTargetName(candidate.path, targetNames)
    targetNames.add(targetName)

    fields.value.push({
      sourcePaths: [candidate.path],
      transformType: 'DIRECT',
      separator: '',
      targetName,
      dataType: candidate.dataType,
      valueFormat: '',
      requiredYn: 'N',
    })

    addedCount++
  }

  autoMappingMessage.value =
    `자동 매핑 완료: 필드 ${addedCount}개를 추가했습니다.` +
    (skippedCount > 0 ? ` 이미 있는 원본 경로 ${skippedCount}개는 건너뛰었습니다.` : '') +
    (addedCount > 0 ? ' 필요 없는 필드는 삭제하고, 타입과 필수 여부를 확인해주세요.' : '')
}

// 가공 방식에 따라 원본 경로 개수와 출력 데이터 타입을 설정한다.
const changeTransformType = (field) => {
  // 1. 기존 첫 번째 원본 경로는 유지한다.
  const firstPath = field.sourcePaths[0] ?? ''

  // 2. 가공 방식별 필수 원본 경로를 설정한다.
  if (field.transformType === 'DATE_COMBINE') {
    field.sourcePaths = [firstPath, '', '']
    field.dataType = 'STRING'
  } else if (field.transformType === 'CONCAT') {
    field.sourcePaths = [firstPath, '']
    field.dataType = 'STRING'
  } else {
    field.sourcePaths = [firstPath]
  }

  // 3. 이전 가공 방식의 변환 옵션을 초기화한다.
  field.separator = ''
  field.valueFormat = ''
}

/**
 * 데이터 타입을 바꾸면 이전 타입에서 선택한 날짜 형식을 초기화한다.
 *
 * @param {object} field 추출 필드
 */
const changeDataType = (field) => {
  field.valueFormat = ''
}

// CONCAT 원본 경로 추가
const addSourcePath = (field) => {
  if (field.transformType !== 'CONCAT') {
    return
  }

  field.sourcePaths.push('')
}

// CONCAT 원본 경로 삭제
const removeSourcePath = (field, index) => {
  if (field.transformType !== 'CONCAT' || field.sourcePaths.length <= 2) {
    return
  }

  field.sourcePaths.splice(index, 1)
}

// 필드 입력값을 API 요청 구조로 변환한다.
const buildFields = () =>
  fields.value.map((field, index) => ({
    sourcePaths: field.sourcePaths.map((path) => path.trim()),
    transformType: field.transformType,
    separator: field.transformType === 'CONCAT' ? field.separator : null,
    targetName: field.targetName.trim(),
    dataType: field.dataType,
    valueFormat:
      field.transformType === 'DIRECT' && ['DATETIME', 'DATE'].includes(field.dataType)
        ? field.valueFormat.trim() || null
        : null,
    requiredYn: field.requiredYn,
    sortOrder: index,
  }))

// 입력값 검증
const validateForm = () => {
  errorMessage.value = ''

  // 1. 가공 규칙 기본 정보를 검증한다.
  if (!rule.value.ruleName.trim()) {
    errorMessage.value = '가공 규칙명을 입력해주세요.'
    return false
  }

  if (rule.value.ruleName.trim().length > 100) {
    errorMessage.value = '가공 규칙명은 100자 이하여야 합니다.'
    return false
  }

  if (rule.value.description.length > 500) {
    errorMessage.value = '가공 규칙 설명은 500자 이하여야 합니다.'
    return false
  }

  if (version.value.repeatPath.trim().length > 1000) {
    errorMessage.value = '반복 경로는 1000자 이하여야 합니다.'
    return false
  }

  // 2. 샘플 데이터 형식을 검증한다.
  if (!validateSample()) {
    errorMessage.value = '샘플 데이터 형식을 확인해주세요.'
    return false
  }

  // 3. 추출 필드 존재 여부를 확인한다.
  if (fields.value.length === 0) {
    errorMessage.value = '추출 필드를 최소 1개 이상 추가해주세요.'
    return false
  }

  const targetNames = new Set()

  // 4. 추출 필드별 원본 경로와 가공 설정을 검증한다.
  for (const field of fields.value) {
    const targetName = field.targetName.trim()
    const sourcePaths = field.sourcePaths.map((path) => path.trim())

    if (!targetName || sourcePaths.some((path) => !path)) {
      errorMessage.value = '모든 원본 경로와 출력 필드명을 입력해주세요.'
      return false
    }

    if (targetName.length > 100 || sourcePaths.some((path) => path.length > 1000)) {
      errorMessage.value = '원본 경로 또는 출력 필드명의 길이가 제한을 초과했습니다.'
      return false
    }

    if (targetNames.has(targetName)) {
      errorMessage.value = `출력 필드명이 중복되었습니다: ${targetName}`
      return false
    }

    targetNames.add(targetName)

    if (field.transformType === 'DIRECT') {
      if (sourcePaths.length !== 1) {
        errorMessage.value = `DIRECT는 원본 경로 1개가 필요합니다: ${targetName}`
        return false
      }
    } else if (field.transformType === 'CONCAT') {
      if (sourcePaths.length < 2 || field.dataType !== 'STRING') {
        errorMessage.value = `CONCAT은 문자열 원본 경로 2개 이상이 필요합니다: ${targetName}`
        return false
      }

      if (field.separator == null || field.separator.length > 20) {
        errorMessage.value = 'CONCAT 구분자는 20자 이하여야 합니다.'
        return false
      }
    } else if (field.transformType === 'DATE_COMBINE') {
      if (sourcePaths.length !== 3 || field.dataType !== 'STRING') {
        errorMessage.value = `DATE_COMBINE은 연, 월, 일 경로 3개가 필요합니다: ${targetName}`
        return false
      }
    } else {
      errorMessage.value = `지원하지 않는 가공 방식입니다: ${targetName}`
      return false
    }

    if (
      field.transformType === 'DIRECT' &&
      ['DATETIME', 'DATE'].includes(field.dataType) &&
      !field.valueFormat.trim()
    ) {
      errorMessage.value = `날짜 입력 형식을 선택해주세요: ${targetName}`
      return false
    }

    if (field.valueFormat.trim().length > 100) {
      errorMessage.value = '날짜 입력 형식은 100자 이하여야 합니다.'
      return false
    }
  }

  return true
}

// JSON/XML 가공 결과 미리보기
const previewTransformRule = async () => {
  if (isSaving.value || isPreviewing.value) {
    return
  }

  previewResult.value = null
  previewError.value = ''
  isPreviewed.value = false

  // 1. 입력값과 샘플 데이터 형식을 검증한다.
  if (!validateForm()) {
    return
  }

  // 2. 미리보기 요청 데이터를 생성한다.
  const requestData = {
    rawData: sampleData.value,
    version: {
      dataFormat: version.value.dataFormat,
      repeatPath: version.value.repeatPath.trim() || null,
    },
    fields: buildFields(),
  }

  const requestId = ++previewRequestId
  isPreviewing.value = true

  try {
    // 3. 백엔드 가공 엔진을 호출한다.
    const response = await requestTransformPreview(requestData)

    if (requestId !== previewRequestId) {
      return
    }

    // 4. 가공 결과를 화면에 설정한다.
    previewResult.value = response.data
    isPreviewed.value = true
  } catch (error) {
    if (requestId !== previewRequestId) {
      return
    }

    console.error('가공 결과 미리보기 실패:', error)

    previewError.value =
      typeof error.response?.data === 'string'
        ? error.response.data
        : '가공 결과 미리보기에 실패했습니다.'
  } finally {
    isPreviewing.value = false
  }
}

// 가공 규칙 등록
const addTransformRule = async () => {
  // 1. 중복 등록 및 입력값을 검증한다.
  if (isSaving.value || !validateForm()) {
    return
  }

  // 2. 사용자에게 등록 여부를 확인한다.
  if (!confirm('가공 규칙을 등록하시겠습니까?')) {
    return
  }

  // 3. 등록 요청 데이터를 생성한다.
  const requestData = {
    rule: {
      ruleName: rule.value.ruleName.trim(),
      description: rule.value.description.trim() || null,
      enabled: rule.value.enabled,
    },
    version: {
      dataFormat: version.value.dataFormat,
      repeatPath: version.value.repeatPath.trim() || null,
    },
    fields: buildFields(),
  }

  isSaving.value = true
  errorMessage.value = ''

  try {
    // 4. 가공 규칙을 등록한다.
    await createTransformRule(requestData)

    alert('가공 규칙이 등록되었습니다.')
    router.push('/transform-rule')
  } catch (error) {
    console.error('가공 규칙 등록 실패:', error)

    errorMessage.value =
      typeof error.response?.data === 'string'
        ? error.response.data
        : '가공 규칙 등록에 실패했습니다.'
  } finally {
    isSaving.value = false
  }
}

// 입력값 변경 시 이전 미리보기 결과를 초기화한다.
watch(
  [sampleData, version, fields],
  () => {
    previewRequestId++
    previewResult.value = null
    previewError.value = ''
    isPreviewed.value = false
  },
  { deep: true },
)
</script>

<template>
  <div class="space-y-4">
    <!-- 기본 정보 -->
    <section class="rounded-lg border border-gray-200 bg-white p-5">
      <h3 class="mb-4 text-base font-semibold text-gray-900">기본 정보</h3>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">
            규칙명 <span class="text-red-500">*</span>
          </label>
          <input
            v-model="rule.ruleName"
            type="text"
            maxlength="100"
            placeholder="예: 부동산 매매 거래 데이터 가공"
            :class="inputClass"
          />
        </div>

        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">
            데이터 형식 <span class="text-red-500">*</span>
          </label>
          <select v-model="version.dataFormat" :class="inputClass" @change="resetSampleValidation">
            <option value="JSON">JSON</option>
            <option value="XML">XML</option>
          </select>
        </div>

        <div class="md:col-span-2">
          <label class="mb-1 block text-sm font-medium text-gray-700">설명</label>
          <textarea
            v-model="rule.description"
            rows="2"
            maxlength="500"
            placeholder="가공 규칙에 대한 설명"
            :class="inputClass"
          ></textarea>
        </div>

        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">사용 여부</label>
          <select v-model="rule.enabled" :class="inputClass">
            <option value="Y">사용</option>
            <option value="N">미사용</option>
          </select>
        </div>
      </div>
    </section>

    <!-- 샘플 데이터 -->
    <section class="rounded-lg border border-gray-200 bg-white p-5">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-base font-semibold text-gray-900">샘플 데이터</h3>
          <p class="mt-1 text-xs text-gray-500">
            가공 대상 {{ version.dataFormat }} 데이터를 붙여넣어 주세요. 샘플 원문은 저장하지
            않습니다.
          </p>
        </div>

        <button
          type="button"
          class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          @click="validateSample"
        >
          문법 검사
        </button>
      </div>

      <textarea
        v-model="sampleData"
        rows="12"
        spellcheck="false"
        :placeholder="
          version.dataFormat === 'JSON'
            ? '{\n  &quot;features&quot;: []\n}'
            : '<response>\n  <items></items>\n</response>'
        "
        :class="inputClass + ' font-mono'"
        @input="resetSampleValidation"
      ></textarea>

      <p v-if="sampleValidated && !sampleError" class="mt-2 text-xs text-green-700">
        {{ version.dataFormat }} 문법 검사가 완료되었습니다.
      </p>

      <p v-if="sampleError" class="mt-2 text-xs text-red-600">
        {{ sampleError }}
      </p>
    </section>

    <!-- 반복 경로 -->
    <section class="rounded-lg border border-gray-200 bg-white p-5">
      <h3 class="mb-4 text-base font-semibold text-gray-900">반복 대상</h3>

      <label class="mb-1 block text-sm font-medium text-gray-700">반복 경로</label>

      <input
        v-model="version.repeatPath"
        type="text"
        maxlength="1000"
        :placeholder="
          version.dataFormat === 'JSON' ? '예: features' : '예: response.body.items.item'
        "
        :class="repeatPathInputClass"
        @input="hasRepeatPathError = false"
      />

      <p v-if="hasRepeatPathError" class="mt-2 text-xs text-red-600">
        자동 매핑을 하려면 반복 경로를 먼저 입력해주세요.
      </p>

      <p class="mt-2 text-xs text-gray-500">
        반복 경로는 선택 사항입니다. 지정하지 않으면 최상위 객체 또는 배열을 가공합니다. XML에서는
        반복 요소의 경로를 지정할 수 있습니다.
      </p>
    </section>

    <!-- 추출 필드 -->
    <section class="rounded-lg border border-gray-200 bg-white p-5">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-base font-semibold text-gray-900">추출 필드</h3>
          <p class="mt-1 text-xs text-gray-500">
            반복 대상 요소를 기준으로 원본 경로를 입력합니다.
          </p>
        </div>

        <div class="flex gap-2">
          <button
            type="button"
            class="rounded-md border border-blue-600 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
            @click="autoMapFields"
          >
            자동 매핑
          </button>

          <button
            type="button"
            class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            @click="addField"
          >
            + 필드 추가
          </button>
        </div>
      </div>

      <div
        v-if="autoMappingError"
        class="mb-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
      >
        {{ autoMappingError }}
      </div>

      <div
        v-else-if="autoMappingMessage"
        class="mb-3 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
      >
        {{ autoMappingMessage }}
      </div>

      <div
        v-if="fields.length === 0"
        class="rounded-md border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500"
      >
        등록된 추출 필드가 없습니다. 필드를 추가해주세요.
      </div>

      <div
        v-else
        class="space-y-3 xl:space-y-0 xl:divide-y xl:divide-gray-200 xl:rounded-md xl:border xl:border-gray-200"
      >
        <!-- 표 제목 (넓은 화면에서만 표시) -->
        <div
          class="hidden gap-3 rounded-t-md bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700 xl:grid xl:grid-cols-12"
        >
          <span class="col-span-2">가공 방식 <span class="text-red-500">*</span></span>
          <span class="col-span-2">출력 필드명 <span class="text-red-500">*</span></span>
          <span class="col-span-4">원본 경로 <span class="text-red-500">*</span></span>
          <span class="col-span-2">데이터 타입</span>
          <span>필수 여부</span>
        </div>

        <!-- 넓은 화면은 필드당 한 줄, 좁은 화면은 카드로 표시 -->
        <div
          v-for="(field, index) in fields"
          :key="index"
          class="rounded-md border border-gray-200 bg-gray-50 p-4 xl:rounded-none xl:border-x-0 xl:border-b-0 xl:bg-white xl:px-3 xl:py-2"
        >
          <div class="mb-3 flex items-center justify-between xl:hidden">
            <h4 class="text-sm font-semibold text-gray-800">필드 {{ index + 1 }}</h4>

            <button
              type="button"
              class="text-sm font-medium text-red-600 hover:text-red-700"
              @click="removeField(index)"
            >
              삭제
            </button>
          </div>

          <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12">
            <!-- 가공 방식 -->
            <div class="xl:col-span-2">
              <label class="mb-1 block text-sm font-medium text-gray-700 xl:hidden">
                가공 방식 <span class="text-red-500">*</span>
              </label>

              <select
                v-model="field.transformType"
                :class="inputClass"
                @change="changeTransformType(field)"
              >
                <option
                  v-for="option in transformTypeOptions"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </option>
              </select>
            </div>

            <!-- 출력 필드명 -->
            <div class="xl:col-span-2">
              <label class="mb-1 block text-sm font-medium text-gray-700 xl:hidden">
                출력 필드명 <span class="text-red-500">*</span>
              </label>

              <input
                v-model="field.targetName"
                type="text"
                maxlength="100"
                placeholder="예: contractDate"
                :class="inputClass"
              />
            </div>

            <!-- 원본 경로 목록 -->
            <div class="md:col-span-2 xl:col-span-4">
              <label class="mb-1 block text-sm font-medium text-gray-700 xl:hidden">
                원본 경로 <span class="text-red-500">*</span>
              </label>

              <div
                class="flex flex-col gap-2 xl:flex-row"
                :class="{ 'xl:flex-wrap': field.transformType === 'CONCAT' }"
              >
                <div
                  v-for="(sourcePath, pathIndex) in field.sourcePaths"
                  :key="pathIndex"
                  class="flex items-center gap-1 xl:flex-1"
                  :class="field.transformType === 'CONCAT' ? 'xl:min-w-[130px]' : 'xl:min-w-0'"
                >
                  <span
                    v-if="field.transformType === 'DATE_COMBINE'"
                    class="shrink-0 text-xs text-gray-500"
                  >
                    {{ ['연', '월', '일'][pathIndex] }}
                  </span>

                  <input
                    v-model="field.sourcePaths[pathIndex]"
                    type="text"
                    maxlength="1000"
                    :placeholder="
                      field.transformType === 'DATE_COMBINE'
                        ? ['dealYear', 'dealMonth', 'dealDay'][pathIndex]
                        : '예: properties.mag'
                    "
                    :class="inputClass"
                  />

                  <button
                    v-if="field.transformType === 'CONCAT' && field.sourcePaths.length > 2"
                    type="button"
                    title="원본 경로 삭제"
                    aria-label="원본 경로 삭제"
                    class="shrink-0 px-1 text-sm font-medium text-red-600 hover:text-red-700"
                    @click="removeSourcePath(field, pathIndex)"
                  >
                    ×
                  </button>
                </div>
              </div>

              <p
                v-if="field.transformType === 'DATE_COMBINE'"
                class="mt-2 text-xs text-gray-500 xl:hidden"
              >
                연도, 월, 일 순서로 입력합니다. 결과는 YYYY-MM-DD 형식입니다.
              </p>
            </div>

            <!-- 데이터 타입 -->
            <div class="xl:col-span-2">
              <label class="mb-1 block text-sm font-medium text-gray-700 xl:hidden"
                >데이터 타입</label
              >

              <select
                v-model="field.dataType"
                :disabled="field.transformType !== 'DIRECT'"
                :class="[inputClass, 'disabled:bg-gray-100 disabled:text-gray-500']"
                @change="changeDataType(field)"
              >
                <option value="STRING">STRING</option>
                <option value="INTEGER">INTEGER</option>
                <option value="DECIMAL">DECIMAL</option>
                <option value="BOOLEAN">BOOLEAN</option>
                <option value="DATETIME">DATETIME</option>
                <option value="DATE">DATE</option>
              </select>
            </div>

            <!-- 필수 여부 -->
            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700 xl:hidden"
                >필수 여부</label
              >

              <select v-model="field.requiredYn" :class="inputClass">
                <option value="N">선택</option>
                <option value="Y">필수</option>
              </select>
            </div>

            <!-- 필드 삭제 (좁은 화면은 카드 제목 옆에 표시) -->
            <div class="hidden h-[38px] items-center justify-end xl:flex">
              <button
                type="button"
                class="text-sm font-medium text-red-600 hover:text-red-700"
                @click="removeField(index)"
              >
                삭제
              </button>
            </div>
          </div>

          <!-- CONCAT 추가 설정 -->
          <div
            v-if="field.transformType === 'CONCAT'"
            class="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600 xl:pl-[calc(33.333%+4px)]"
          >
            <span>결합 구분자</span>

            <input
              v-model="field.separator"
              type="text"
              maxlength="20"
              placeholder="예: -"
              :class="[inputClass, '!w-24']"
            />

            <span class="text-xs text-gray-500">빈 값이면 구분자 없이 결합</span>

            <button
              type="button"
              class="font-medium text-gray-700 hover:text-gray-900"
              @click="addSourcePath(field)"
            >
              + 원본 경로 추가
            </button>
          </div>

          <!-- DATETIME 추가 설정 -->
          <div
            v-if="field.transformType === 'DIRECT' && field.dataType === 'DATETIME'"
            class="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600 xl:pl-[calc(33.333%+4px)]"
          >
            <span>원본 날짜 형식</span>

            <select v-model="field.valueFormat" :class="[inputClass, '!w-72']">
              <option value="">날짜 형식을 선택하세요</option>
              <option value="ISO_DATETIME">ISO 8601 날짜·시간 (시간대 포함)</option>
              <option value="EPOCH_MILLIS">Unix 타임스탬프 (밀리초)</option>
            </select>

            <span v-if="field.valueFormat" class="break-all font-mono text-xs text-gray-500">
              예:
              {{
                field.valueFormat === 'ISO_DATETIME' ? '2026-10-24T12:30:00+09:00' : '1792812600000'
              }}
              → 2026-10-24T03:30:00Z
            </span>
          </div>

          <!-- DATE 추가 설정 -->
          <div
            v-if="field.transformType === 'DIRECT' && field.dataType === 'DATE'"
            class="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600 xl:pl-[calc(33.333%+4px)]"
          >
            <span>원본 날짜 형식</span>

            <select v-model="field.valueFormat" :class="[inputClass, '!w-72']">
              <option value="">날짜 형식을 선택하세요</option>
              <option v-for="option in dateFormatOptions" :key="option.value" :value="option.value">
                {{ option.value }} ({{ option.example }})
              </option>
            </select>

            <span v-if="field.valueFormat" class="text-xs text-gray-500"> 결과: 2026-12-24 </span>
          </div>
        </div>
      </div>
    </section>

    <!-- 가공 결과 미리보기 -->
    <section class="rounded-lg border border-gray-200 bg-white p-5">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 class="text-base font-semibold text-gray-900">가공 결과 미리보기</h3>
          <p class="mt-1 text-xs text-gray-500">
            샘플 JSON/XML에 추출 경로 및 결합 설정을 적용합니다.
          </p>
        </div>

        <button
          type="button"
          :disabled="isSaving || isPreviewing"
          class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          @click="previewTransformRule"
        >
          {{ isPreviewing ? '가공 중...' : '미리보기 실행' }}
        </button>
      </div>

      <div
        v-if="previewError"
        class="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
      >
        {{ previewError }}
      </div>

      <div v-if="isPreviewed">
        <div class="mb-3 flex items-center justify-between">
          <span class="text-sm font-medium text-green-700"> 가공이 완료되었습니다. </span>

          <span class="text-xs text-gray-500">
            결과 {{ Array.isArray(previewResult) ? previewResult.length : 1 }}건
          </span>
        </div>

        <pre
          class="max-h-96 overflow-auto rounded-md border border-gray-200 bg-gray-50 p-4 font-mono text-xs leading-6 text-gray-800"
          >{{ JSON.stringify(previewResult, null, 2) }}</pre
        >
      </div>

      <div
        v-else-if="!previewError"
        class="rounded-md border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500"
      >
        미리보기를 실행하면 가공된 JSON 결과가 표시됩니다.
      </div>
    </section>

    <!-- 안내 -->
    <div class="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
      가공 규칙의 설정만 저장합니다. 샘플 데이터는 미리보기에만 사용되며, 실제 Raw Data의 가공 및
      결과 저장은 가공 작업을 통해 처리합니다.
    </div>

    <!-- 오류 메시지 -->
    <div
      v-if="errorMessage"
      class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
    >
      {{ errorMessage }}
    </div>

    <!-- 하단 버튼 -->
    <div class="flex justify-end gap-2">
      <button
        type="button"
        class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        @click="router.push('/transform-rule')"
      >
        취소
      </button>

      <button
        type="button"
        :disabled="isSaving"
        class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
        @click="addTransformRule"
      >
        {{ isSaving ? '등록 중...' : '등록' }}
      </button>
    </div>
  </div>
</template>
