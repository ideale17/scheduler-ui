<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToastStore } from '@/stores/toastStore'
import {
  getExternalApi,
  getExternalApiPaging,
  getExternalApiParams,
  updateExternalApiBasic,
  updateExternalApiAuth,
  updateExternalApiParams,
  saveExternalApiPaging,
  deleteExternalApiPaging,
} from '@/api/externalApi'
import { getTransformRuleList } from '@/api/transformRuleApi'
import { getAnalysisModelList } from '@/api/analysisModelApi'
import {
  getTransformAutoConfigList,
  updateTransformAutoConfigs,
} from '@/api/transformAutoConfigApi'
import { useExternalApiLimits } from '@/utils/externalApiLimits'
import { moveToField, setFieldError } from '@/utils/formValidation'

const route = useRoute()
const router = useRouter()

const toastStore = useToastStore()

// 현재 진행 중인 저장 또는 삭제 작업을 관리한다.
const processingAction = ref(null)

const apiNameInput = ref(null)
const apiUrlInput = ref(null)
const maxRetryCountInput = ref(null)
const retryIntervalSecInput = ref(null)

const authLocationInput = ref(null)
const authKeyInput = ref(null)
const authValueInput = ref(null)
const authUsernameInput = ref(null)
const authPasswordInput = ref(null)

const pageParamNameInput = ref(null)
const pageStartInput = ref(null)
const sizeParamNameInput = ref(null)
const pageSizeInput = ref(null)
const totalCountPathInput = ref(null)
const maxRequestCountInput = ref(null)

const paramNameInputs = ref([])
const paramValueInputs = ref([])
const paramFormatInputs = ref([])

const errors = ref({
  apiName: '',
  apiUrl: '',
  maxRetryCount: '',
  retryIntervalSec: '',

  authLocation: '',
  authKey: '',
  authValue: '',
  authUsername: '',
  authPassword: '',

  pageParamName: '',
  pageStart: '',
  sizeParamName: '',
  pageSize: '',
  totalCountPath: '',
  maxRequestCount: '',

  params: [],
})

const clearBasicErrors = () => {
  errors.value.apiName = ''
  errors.value.apiUrl = ''
  errors.value.maxRetryCount = ''
  errors.value.retryIntervalSec = ''
}

const clearAuthErrors = () => {
  errors.value.authLocation = ''
  errors.value.authKey = ''
  errors.value.authValue = ''
  errors.value.authUsername = ''
  errors.value.authPassword = ''
}

const clearPagingErrors = () => {
  errors.value.pageParamName = ''
  errors.value.pageStart = ''
  errors.value.sizeParamName = ''
  errors.value.pageSize = ''
  errors.value.totalCountPath = ''
  errors.value.maxRequestCount = ''
}

const clearParamErrors = () => {
  errors.value.params = []
}

const externalApi = ref({
  apiName: '',
  apiUrl: '',
  httpMethod: 'GET',
  enabled: 'Y',

  authType: 'NONE',
  authLocation: '',
  authKey: '',
  authValue: '',
  authUsername: '',
  authPassword: '',
  authValueConfigured: false,
  authPasswordConfigured: false,

  retryEnabled: 'N',
  maxRetryCount: '',
  retryIntervalSec: '',
  description: '',
})

const paging = ref({
  enabled: 'Y',
  paginationType: 'PAGE',
  terminationType: 'TOTAL_COUNT',

  pageParamLocation: 'QUERY',
  pageParamName: '',
  pageStart: 1,

  sizeParamLocation: 'QUERY',
  sizeParamName: '',
  pageSize: '',

  totalCountPath: '',
  maxRequestCount: 100,
})

const pagingConfigured = ref(false)

const params = ref([])
const loading = ref(true)

const { maxTotalRequestCount, loadExternalApiLimits, exceedsMaxTotalRequestCount } =
  useExternalApiLimits()
const savedAuthType = ref('NONE')

// 자동 가공 규칙 설정
const transformRuleOptions = ref([])
const analysisModelOptions = ref([])
const autoConfigs = ref([])
const autoConfigError = ref('')

const fetchExternalApi = async () => {
  try {
    // 1. URL에서 External API 식별자를 조회한다.
    const externalApiId = route.params.externalApiId

    // 2. External API 기본정보와 파라미터를 조회한다.
    const [
      externalApiResponse,
      pagingResponse,
      paramsResponse,
      transformRuleResponse,
      autoConfigResponse,
      analysisModelResponse,
    ] = await Promise.all([
      getExternalApi(externalApiId),
      getExternalApiPaging(externalApiId),
      getExternalApiParams(externalApiId),
      getTransformRuleList(),
      getTransformAutoConfigList(externalApiId),
      getAnalysisModelList(),
    ])

    savedAuthType.value = externalApiResponse.data.authType ?? 'NONE'

    // 3. 조회한 기본정보를 수정 화면에 설정한다.
    externalApi.value = {
      apiName: externalApiResponse.data.apiName,
      apiUrl: externalApiResponse.data.apiUrl,
      httpMethod: externalApiResponse.data.httpMethod,
      enabled: externalApiResponse.data.enabled,

      authType: externalApiResponse.data.authType || 'NONE',
      authLocation: externalApiResponse.data.authLocation || '',
      authKey: externalApiResponse.data.authKey || '',

      // 비밀값은 서버에서 조회하지 않고 새 값 입력용으로 비워둔다.
      authValue: '',

      authUsername: externalApiResponse.data.authUsername || '',

      // 비밀값은 서버에서 조회하지 않고 새 값 입력용으로 비워둔다.
      authPassword: '',

      authValueConfigured: externalApiResponse.data.authValueConfigured ?? false,
      authPasswordConfigured: externalApiResponse.data.authPasswordConfigured ?? false,

      retryEnabled: externalApiResponse.data.retryEnabled ?? 'N',
      maxRetryCount:
        externalApiResponse.data.retryEnabled === 'Y'
          ? (externalApiResponse.data.maxRetryCount ?? '')
          : '',
      retryIntervalSec:
        externalApiResponse.data.retryEnabled === 'Y'
          ? (externalApiResponse.data.retryIntervalSec ?? '')
          : '',
      description: externalApiResponse.data.description || '',
    }

    // 4. 조회한 페이징 설정을 화면에 설정한다.
    if (pagingResponse.data) {
      pagingConfigured.value = true

      paging.value = {
        enabled: pagingResponse.data.enabled ?? 'Y',
        paginationType: pagingResponse.data.paginationType ?? 'PAGE',
        terminationType: pagingResponse.data.terminationType ?? 'TOTAL_COUNT',

        pageParamLocation: pagingResponse.data.pageParamLocation ?? 'QUERY',
        pageParamName: pagingResponse.data.pageParamName ?? '',
        pageStart: pagingResponse.data.pageStart ?? 1,

        sizeParamLocation: pagingResponse.data.sizeParamLocation ?? 'QUERY',
        sizeParamName: pagingResponse.data.sizeParamName ?? '',
        pageSize: pagingResponse.data.pageSize ?? '',

        totalCountPath: pagingResponse.data.totalCountPath ?? '',
        maxRequestCount: pagingResponse.data.maxRequestCount ?? 100,
      }
    } else {
      pagingConfigured.value = false

      paging.value = {
        enabled: 'Y',
        paginationType: 'PAGE',
        terminationType: 'TOTAL_COUNT',
        pageParamLocation: 'QUERY',
        pageParamName: '',
        pageStart: 1,
        sizeParamLocation: 'QUERY',
        sizeParamName: '',
        pageSize: '',
        totalCountPath: '',
        maxRequestCount: 100,
      }
    }

    // 5. 조회한 파라미터와 반복 설정을 수정 화면에 설정한다.
    params.value = Array.isArray(paramsResponse.data)
      ? paramsResponse.data.map((param) => ({
          paramLocation: param.paramLocation,
          paramName: param.paramName,
          valueType: param.valueType,
          paramValue: param.paramValue || '',
          valueFormat: param.valueFormat || '',
          offsetUnit: param.offsetUnit || '',
          offsetValue: param.offsetValue ?? 0,

          repeatType: param.repeatType || 'NONE',
          repeatUnit: param.repeatUnit || '',
          repeatStart: param.repeatStart ?? null,
          repeatEnd: param.repeatEnd ?? null,
          repeatStep: param.repeatStep ?? 1,
          repeatValuesText: Array.isArray(param.repeatValues)
            ? param.repeatValues.map((value) => value.paramValue).join('\n')
            : '',

          requiredYn: param.requiredYn,
          sortOrder: param.sortOrder,
          description: param.description || '',
        }))
      : []

    // 6. 등록된 가공 규칙과 자동 가공 연결 설정을 조회 결과로 설정한다.
    transformRuleOptions.value = Array.isArray(transformRuleResponse.data)
      ? transformRuleResponse.data
      : []

    analysisModelOptions.value = Array.isArray(analysisModelResponse.data)
      ? analysisModelResponse.data
      : []

    autoConfigs.value = Array.isArray(autoConfigResponse.data)
      ? autoConfigResponse.data.map((config) => ({
          transformRuleId: config.transformRuleId,
          enabled: config.enabled,
          analysisModelId: config.analysisModelId ?? '',
        }))
      : []

    autoConfigError.value = ''
  } catch (error) {
    console.error('External API 수정 정보 조회 실패:', error)
    alert('External API 수정 정보를 조회하지 못했습니다.')
    router.push('/externalApi')
  } finally {
    loading.value = false
  }
}

const offsetUnitOptions = {
  CURRENT_DATE: [
    { value: 'DAY', label: '일' },
    { value: 'MONTH', label: '월' },
    { value: 'YEAR', label: '년' },
  ],
  CURRENT_TIME: [
    { value: 'MINUTE', label: '분' },
    { value: 'HOUR', label: '시간' },
  ],
  CURRENT_DATETIME: [
    { value: 'MINUTE', label: '분' },
    { value: 'HOUR', label: '시간' },
    { value: 'DAY', label: '일' },
    { value: 'MONTH', label: '월' },
    { value: 'YEAR', label: '년' },
  ],
}

// 값 유형에 따라 선택 가능한 이동 단위를 반환한다.
const getOffsetUnitOptions = (valueType) => {
  return offsetUnitOptions[valueType] || []
}

// 값 유형을 변경하면 이전 오프셋 및 반복 설정을 초기화한다.
const changeParamValueType = (param) => {
  param.offsetUnit = ''
  param.offsetValue = 0
  param.repeatType = 'NONE'
  changeRepeatType(param)
}

// 이동 단위를 해제하면 이동 값을 초기화한다.
const changeOffsetUnit = (param) => {
  if (!param.offsetUnit) {
    param.offsetValue = 0
  }
}

// 값 유형에 따라 선택 가능한 반복 방식을 반환한다.
const getRepeatTypeOptions = (valueType) => {
  const options = [{ value: 'NONE', label: '반복 없음' }]

  if (valueType === 'STATIC') {
    options.push({ value: 'LIST', label: '목록 반복 (LIST)' })
  }

  if (valueType === 'CURRENT_DATE') {
    options.push({ value: 'RANGE', label: '기간 반복 (RANGE)' })
  }

  return options
}

// 반복 방식을 변경하면 이전 반복 설정을 초기화한다.
const changeRepeatType = (param) => {
  param.repeatUnit = ''
  param.repeatStart = null
  param.repeatEnd = null
  param.repeatStep = 1
  param.repeatValuesText = ''
}

// 입력한 반복 목록을 배열로 변환한다.
const parseRepeatValues = (text) => {
  return String(text || '')
    .split(/[\n,]+/)
    .map((value) => value.trim())
    .filter((value) => value !== '')
}

// 파라미터별 반복 개수를 계산한다.
const getRepeatValueCount = (param) => {
  if (param.repeatType === 'LIST') {
    return parseRepeatValues(param.repeatValuesText).length
  }

  if (param.repeatType === 'RANGE') {
    const start = Number(param.repeatStart)
    const end = Number(param.repeatEnd)
    const step = Number(param.repeatStep)

    if (
      param.repeatStart === null ||
      param.repeatStart === '' ||
      param.repeatEnd === null ||
      param.repeatEnd === '' ||
      param.repeatStep === null ||
      param.repeatStep === '' ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      !Number.isInteger(step) ||
      start > end ||
      step <= 0
    ) {
      return 0
    }

    return Math.floor((end - start) / step) + 1
  }

  return 1
}

// 모든 반복 파라미터의 조합 수를 계산한다.
const expectedCombinationCount = computed(() => {
  return params.value.reduce((count, param) => count * getRepeatValueCount(param), 1)
})

// 반복 방식별 입력값을 검증한다.
const validateParamRepeat = (param) => {
  const repeatType = param.repeatType || 'NONE'

  if (repeatType === 'NONE') {
    return ''
  }

  if (param.paramLocation !== 'QUERY' && param.paramLocation !== 'BODY') {
    return '반복 파라미터 위치는 QUERY 또는 BODY여야 합니다.'
  }

  if (repeatType === 'LIST') {
    if (param.valueType !== 'STATIC') {
      return '목록 반복은 STATIC 값 유형에서만 사용할 수 있습니다.'
    }

    const values = parseRepeatValues(param.repeatValuesText)

    if (values.length === 0) {
      return '반복 목록 값을 하나 이상 입력해주세요.'
    }

    if (exceedsMaxTotalRequestCount(values.length)) {
      return `반복 목록은 최대 ${maxTotalRequestCount.value}개까지 입력할 수 있습니다.`
    }

    if (values.some((value) => value.length > 2000)) {
      return '반복 목록 값은 최대 2000자까지 입력할 수 있습니다.'
    }

    if (new Set(values).size !== values.length) {
      return '반복 목록에 중복된 값이 있습니다.'
    }

    return ''
  }

  if (repeatType === 'RANGE') {
    if (param.valueType !== 'CURRENT_DATE') {
      return '기간 반복은 CURRENT_DATE 값 유형에서만 사용할 수 있습니다.'
    }

    if (!['DAY', 'MONTH', 'YEAR'].includes(param.repeatUnit)) {
      return '기간 반복 단위를 선택해주세요.'
    }

    const start = Number(param.repeatStart)
    const end = Number(param.repeatEnd)
    const step = Number(param.repeatStep)

    if (
      param.repeatStart === null ||
      param.repeatStart === '' ||
      param.repeatEnd === null ||
      param.repeatEnd === '' ||
      param.repeatStep === null ||
      param.repeatStep === '' ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      !Number.isInteger(step)
    ) {
      return '시작값, 종료값, 반복 간격을 정수로 입력해주세요.'
    }

    if (start < -10000 || start > 10000 || end < -10000 || end > 10000) {
      return '시작값과 종료값은 -10000부터 10000까지 입력할 수 있습니다.'
    }

    if (start > end) {
      return '시작값은 종료값보다 클 수 없습니다.'
    }

    if (step < 1) {
      return '반복 간격은 1 이상이어야 합니다.'
    }

    if (exceedsMaxTotalRequestCount(getRepeatValueCount(param))) {
      return `기간 반복은 최대 ${maxTotalRequestCount.value}개까지 생성할 수 있습니다.`
    }

    return ''
  }

  return '지원하지 않는 반복 방식입니다.'
}

// 날짜·시간 오프셋 입력값을 검증한다.
const validateParamOffset = (param) => {
  // 1. 고정값 유형은 오프셋을 사용하지 않는다.
  if (param.valueType === 'STATIC') {
    return ''
  }

  // 2. 이동 단위가 없으면 이동 값은 0이어야 한다.
  if (!param.offsetUnit) {
    if (param.offsetValue !== 0 && param.offsetValue !== '0') {
      return '이동 값을 사용하려면 이동 단위를 선택해주세요.'
    }

    return ''
  }

  // 3. 값 유형에 사용할 수 있는 이동 단위인지 확인한다.
  const validUnits = getOffsetUnitOptions(param.valueType)

  if (!validUnits.some((unit) => unit.value === param.offsetUnit)) {
    return '선택한 값 유형에서 사용할 수 없는 이동 단위입니다.'
  }

  // 4. 이동 값이 정수인지 확인한다.
  if (
    param.offsetValue === '' ||
    param.offsetValue === null ||
    !Number.isInteger(Number(param.offsetValue))
  ) {
    return '이동 값은 정수로 입력해주세요.'
  }

  // 5. 이동 값의 허용 범위를 확인한다.
  if (Number(param.offsetValue) < -10000 || Number(param.offsetValue) > 10000) {
    return '이동 값은 -10000부터 10000까지 입력할 수 있습니다.'
  }

  return ''
}

const createEmptyParam = () => {
  return {
    paramLocation: 'QUERY',
    paramName: '',
    valueType: 'STATIC',
    paramValue: '',
    valueFormat: '',
    offsetUnit: '',
    offsetValue: 0,

    repeatType: 'NONE',
    repeatUnit: '',
    repeatStart: null,
    repeatEnd: null,
    repeatStep: 1,
    repeatValuesText: '',

    requiredYn: 'N',
    sortOrder: params.value.length + 1,
    description: '',
  }
}

const changeAuthType = () => {
  // 1. 사용자가 인증 방식을 변경하면 기존 인증 입력값을 초기화한다.
  externalApi.value.authLocation = ''
  externalApi.value.authKey = ''
  externalApi.value.authValue = ''
  externalApi.value.authUsername = ''
  externalApi.value.authPassword = ''

  // 2. 기존 인증 검증 오류를 초기화한다.
  clearAuthErrors()
}

const addParam = async () => {
  // 1. 파라미터 목록에 새로운 입력 항목을 추가한다.
  params.value.push(createEmptyParam())

  // 2. 새로운 입력 항목이 화면에 렌더링될 때까지 대기한다.
  await nextTick()

  // 3. 추가된 파라미터의 이름 입력란으로 스크롤한다.
  const input = paramNameInputs.value[params.value.length - 1]

  input?.scrollIntoView({
    behavior: 'smooth',
    block: 'center',
  })

  // 4. 이름 입력란에 포커스를 설정한다.
  input?.focus({ preventScroll: true })
}

const removeParam = (index) => {
  params.value.splice(index, 1)

  // 삭제 후 화면 순서에 맞게 정렬 순서를 다시 설정한다.
  params.value.forEach((param, paramIndex) => {
    param.sortOrder = paramIndex + 1
  })
}

const validateBasicInfo = () => {
  // 1. 기존 기본 정보 검증 오류를 초기화한다.
  clearBasicErrors()

  // 2. API 이름을 검증한다.
  if (!externalApi.value.apiName.trim()) {
    return setFieldError(errors, 'apiName', 'API 이름을 입력해주세요.', apiNameInput.value)
  }

  // 3. API URL을 검증한다.
  if (!externalApi.value.apiUrl.trim()) {
    return setFieldError(errors, 'apiUrl', 'API URL을 입력해주세요.', apiUrlInput.value)
  }

  let url

  try {
    url = new URL(externalApi.value.apiUrl.trim())
  } catch {
    return setFieldError(errors, 'apiUrl', '올바른 URL을 입력해주세요.', apiUrlInput.value)
  }

  // 4. 프로토콜을 검증한다.
  if (!['http:', 'https:'].includes(url.protocol)) {
    return setFieldError(
      errors,
      'apiUrl',
      'HTTP 또는 HTTPS URL만 사용할 수 있습니다.',
      apiUrlInput.value,
    )
  }

  // 5. 재시도 설정을 검증한다.
  if (externalApi.value.retryEnabled === 'Y') {
    if (!externalApi.value.maxRetryCount) {
      return setFieldError(
        errors,
        'maxRetryCount',
        '최대 재시도 횟수를 선택해주세요.',
        maxRetryCountInput.value,
      )
    }

    if (!externalApi.value.retryIntervalSec) {
      return setFieldError(
        errors,
        'retryIntervalSec',
        '재시도 간격을 선택해주세요.',
        retryIntervalSecInput.value,
      )
    }
  }

  return true
}

const validateAuthInfo = () => {
  // 1. 기존 인증 정보 검증 오류를 초기화한다.
  clearAuthErrors()

  // 2. API Key 인증 정보를 검증한다.
  if (externalApi.value.authType === 'API_KEY') {
    if (!externalApi.value.authLocation) {
      return setFieldError(
        errors,
        'authLocation',
        'API Key 전달 위치를 선택해주세요.',
        authLocationInput.value,
      )
    }

    if (!externalApi.value.authKey.trim()) {
      return setFieldError(errors, 'authKey', 'API Key 이름을 입력해주세요.', authKeyInput.value)
    }

    const hasExistingAuthValue =
      savedAuthType.value === 'API_KEY' && externalApi.value.authValueConfigured

    if (!hasExistingAuthValue && !externalApi.value.authValue.trim()) {
      return setFieldError(errors, 'authValue', 'API Key 값을 입력해주세요.', authValueInput.value)
    }
  }

  // 3. Bearer Token 인증 정보를 검증한다.
  if (externalApi.value.authType === 'BEARER') {
    const hasExistingAuthValue =
      savedAuthType.value === 'BEARER' && externalApi.value.authValueConfigured

    if (!hasExistingAuthValue && !externalApi.value.authValue.trim()) {
      return setFieldError(
        errors,
        'authValue',
        'Bearer Token을 입력해주세요.',
        authValueInput.value,
      )
    }
  }

  // 4. Basic Auth 인증 정보를 검증한다.
  if (externalApi.value.authType === 'BASIC') {
    if (!externalApi.value.authUsername.trim()) {
      return setFieldError(
        errors,
        'authUsername',
        'Basic Auth Username을 입력해주세요.',
        authUsernameInput.value,
      )
    }

    const hasExistingPassword =
      savedAuthType.value === 'BASIC' && externalApi.value.authPasswordConfigured

    if (!hasExistingPassword && !externalApi.value.authPassword.trim()) {
      return setFieldError(
        errors,
        'authPassword',
        'Basic Auth Password를 입력해주세요.',
        authPasswordInput.value,
      )
    }
  }

  return true
}

const validatePaging = () => {
  // 1. 기존 페이징 검증 오류를 초기화한다.
  clearPagingErrors()

  // 2. 페이지 번호 파라미터명을 검증한다.
  if (!paging.value.pageParamName.trim()) {
    return setFieldError(
      errors,
      'pageParamName',
      '페이지 번호 파라미터명을 입력해주세요.',
      pageParamNameInput.value,
    )
  }

  // 3. 시작 페이지를 검증한다.
  if (paging.value.pageStart === null || paging.value.pageStart < 0) {
    return setFieldError(
      errors,
      'pageStart',
      '시작 페이지는 0 이상이어야 합니다.',
      pageStartInput.value,
    )
  }

  // 4. 페이지 크기 파라미터명을 검증한다.
  if (!paging.value.sizeParamName.trim()) {
    return setFieldError(
      errors,
      'sizeParamName',
      '페이지 크기 파라미터명을 입력해주세요.',
      sizeParamNameInput.value,
    )
  }

  // 5. 페이지당 조회 건수를 검증한다.
  if (!paging.value.pageSize || paging.value.pageSize <= 0) {
    return setFieldError(
      errors,
      'pageSize',
      '페이지당 조회 건수는 1 이상이어야 합니다.',
      pageSizeInput.value,
    )
  }

  // 6. 전체 건수 경로를 검증한다.
  if (!paging.value.totalCountPath.trim()) {
    return setFieldError(
      errors,
      'totalCountPath',
      '전체 건수 경로를 입력해주세요.',
      totalCountPathInput.value,
    )
  }

  // 7. 최대 요청 횟수를 검증한다.
  if (!paging.value.maxRequestCount || paging.value.maxRequestCount <= 0) {
    return setFieldError(
      errors,
      'maxRequestCount',
      '최대 요청 횟수는 1 이상이어야 합니다.',
      maxRequestCountInput.value,
    )
  }

  return true
}

const validateParams = () => {
  // 1. 기존 파라미터 검증 오류를 초기화한다.
  clearParamErrors()

  const paramNames = new Set()

  // 2. 파라미터 입력값을 검증한다.
  for (let i = 0; i < params.value.length; i += 1) {
    const param = params.value[i]

    errors.value.params[i] = {
      paramName: '',
      paramValue: '',
      valueFormat: '',
      offsetValue: '',
      repeat: '',
    }

    if (!param.paramName.trim()) {
      errors.value.params[i].paramName = '파라미터 이름을 입력해주세요.'
      moveToField(paramNameInputs.value[i])
      return false
    }

    // 동일한 위치에 동일한 이름의 파라미터가 중복되지 않도록 검증한다.
    const paramKey = `${param.paramLocation}:${param.paramName.trim()}`

    if (paramNames.has(paramKey)) {
      errors.value.params[i].paramName = '동일한 위치에 중복된 파라미터가 있습니다.'
      moveToField(paramNameInputs.value[i])
      return false
    }

    paramNames.add(paramKey)

    if (
      param.valueType === 'STATIC' &&
      (param.repeatType || 'NONE') === 'NONE' &&
      !param.paramValue.trim() &&
      param.requiredYn === 'Y'
    ) {
      errors.value.params[i].paramValue = '필수 파라미터 값을 입력해주세요.'
      moveToField(paramValueInputs.value[i])
      return false
    }

    if (param.valueType !== 'STATIC' && !param.valueFormat.trim()) {
      errors.value.params[i].valueFormat = '포맷을 입력해주세요.'
      moveToField(paramFormatInputs.value[i])
      return false
    }

    // 3. 날짜·시간 오프셋 설정을 검증한다.
    const offsetError = validateParamOffset(param)

    if (offsetError) {
      errors.value.params[i].offsetValue = offsetError
      return false
    }

    // 4. 반복 설정을 검증한다.
    const repeatError = validateParamRepeat(param)

    if (repeatError) {
      errors.value.params[i].repeat = repeatError
      return false
    }
  }

  // 5. 전체 반복 조합 수를 제한한다.
  if (exceedsMaxTotalRequestCount(expectedCombinationCount.value)) {
    alert(`전체 파라미터 조합은 최대 ${maxTotalRequestCount.value}개까지 생성할 수 있습니다.`)
    return false
  }

  return true
}

const saveBasicInfo = async () => {
  // 다른 작업이 진행 중이면 중복 요청을 방지한다.
  if (processingAction.value !== null) {
    return
  }

  // 기본 정보 입력값을 검증한다.
  if (!validateBasicInfo()) {
    return
  }

  // 수정 여부를 확인한다.
  if (!confirm('기본 정보를 수정하시겠습니까?')) {
    return
  }

  // 기본 정보 저장 상태를 설정한다.
  processingAction.value = 'basic'

  try {
    // 재시도를 사용하지 않으면 관련 값을 0으로 설정한다.
    const retryEnabled = externalApi.value.retryEnabled

    // 기본 정보 수정 요청 데이터를 구성한다.
    const basic = {
      apiName: externalApi.value.apiName,
      apiUrl: externalApi.value.apiUrl,
      httpMethod: externalApi.value.httpMethod,
      enabled: externalApi.value.enabled,

      retryEnabled,
      maxRetryCount: retryEnabled === 'Y' ? externalApi.value.maxRetryCount : 0,
      retryIntervalSec: retryEnabled === 'Y' ? externalApi.value.retryIntervalSec : 0,

      description: externalApi.value.description || null,
    }

    // External API 기본 정보를 수정한다.
    await updateExternalApiBasic(route.params.externalApiId, basic)

    // 수정된 정보를 다시 조회한다.
    await fetchExternalApi()

    // 수정 성공 결과를 표시한다.
    toastStore.success('기본 정보 수정 완료', '외부 API 기본 정보가 수정되었습니다.')
  } catch (error) {
    console.error('External API 기본 정보 수정 실패:', error)
    toastStore.error('기본 정보 수정 실패', '외부 API 기본 정보 수정에 실패했습니다.')
  } finally {
    // 저장 요청 상태를 해제한다.
    processingAction.value = null
  }
}

const saveAuthInfo = async () => {
  // 다른 작업이 진행 중이면 중복 요청을 방지한다.
  if (processingAction.value !== null) {
    return
  }

  // 인증 정보 입력값을 검증한다.
  if (!validateAuthInfo()) {
    return
  }

  if (!confirm('인증 정보를 수정하시겠습니까?')) {
    return
  }

  // 인증 정보 저장 상태를 설정한다.
  processingAction.value = 'auth'

  try {
    // 현재 인증 방식을 확인한다.
    const authType = externalApi.value.authType

    // 인증 방식에 따라 수정 요청 데이터를 구성한다.
    const auth = {
      authType,
      authLocation: authType === 'API_KEY' ? externalApi.value.authLocation || null : null,
      authKey: authType === 'API_KEY' ? externalApi.value.authKey || null : null,
      authValue:
        authType === 'API_KEY' || authType === 'BEARER'
          ? externalApi.value.authValue || null
          : null,
      authUsername: authType === 'BASIC' ? externalApi.value.authUsername || null : null,
      authPassword: authType === 'BASIC' ? externalApi.value.authPassword || null : null,
    }

    // External API 인증 정보를 수정한다.
    await updateExternalApiAuth(route.params.externalApiId, auth)

    // 수정된 정보를 다시 조회한다.
    await fetchExternalApi()

    toastStore.success('인증 정보 수정 완료', '외부 API 인증 정보가 수정되었습니다.')
  } catch (error) {
    console.error('External API 인증 정보 수정 실패:', error)
    toastStore.error('인증 정보 수정 실패', '외부 API 인증 정보 수정에 실패했습니다.')
  } finally {
    processingAction.value = null
  }
}

const savePaging = async () => {
  // 다른 작업이 진행 중이면 중복 요청을 방지한다.
  if (processingAction.value !== null) {
    return
  }

  // 페이징 설정을 검증한다.
  if (!validatePaging()) {
    return
  }

  // 저장 여부를 확인한다.
  if (!confirm('페이징 설정을 저장하시겠습니까?')) {
    return
  }

  // 저장 상태를 설정한다.
  processingAction.value = 'paging'

  try {
    // External API 페이징 설정을 저장한다.
    await saveExternalApiPaging(route.params.externalApiId, paging.value)

    // 페이징 설정 상태를 갱신한다.
    pagingConfigured.value = true

    // 수정된 정보를 다시 조회한다.
    await fetchExternalApi()

    toastStore.success('페이징 설정 저장 완료', '페이징 설정이 저장되었습니다.')
  } catch (error) {
    console.error('External API 페이징 설정 저장 실패:', error)
    toastStore.error('페이징 설정 저장 실패', '페이징 설정 저장에 실패했습니다.')
  } finally {
    processingAction.value = null
  }
}

const saveParams = async () => {
  // 다른 작업이 진행 중이면 중복 요청을 방지한다.
  if (processingAction.value !== null) {
    return
  }

  // 파라미터 입력값을 검증한다.
  if (!validateParams()) {
    return
  }

  // 수정 여부를 확인한다.
  if (!confirm('파라미터 정보를 수정하시겠습니까?')) {
    return
  }

  processingAction.value = 'params'

  try {
    // 백엔드 수정 요청 형식으로 파라미터를 구성한다.
    const requestParams = params.value.map((param) => {
      const repeatType = param.repeatType || 'NONE'

      return {
        paramLocation: param.paramLocation,
        paramName: param.paramName.trim(),
        valueType: param.valueType,
        paramValue:
          param.valueType === 'STATIC' && repeatType === 'NONE' ? param.paramValue || null : null,
        valueFormat: param.valueType === 'STATIC' ? null : param.valueFormat || null,
        offsetUnit: param.valueType === 'STATIC' ? null : param.offsetUnit || null,
        offsetValue:
          param.valueType === 'STATIC' || !param.offsetUnit ? 0 : Number(param.offsetValue),

        repeatType,
        repeatUnit: repeatType === 'RANGE' ? param.repeatUnit : null,
        repeatStart: repeatType === 'RANGE' ? Number(param.repeatStart) : null,
        repeatEnd: repeatType === 'RANGE' ? Number(param.repeatEnd) : null,
        repeatStep: repeatType === 'RANGE' ? Number(param.repeatStep) : 1,
        repeatValues:
          repeatType === 'LIST'
            ? parseRepeatValues(param.repeatValuesText).map((value, index) => ({
                paramValue: value,
                sortOrder: index + 1,
              }))
            : [],

        requiredYn: param.requiredYn,
        sortOrder: param.sortOrder,
        description: param.description || null,
      }
    })

    // External API 파라미터를 수정한다.
    await updateExternalApiParams(route.params.externalApiId, requestParams)

    // 수정된 정보를 다시 조회한다.
    await fetchExternalApi()

    // 수정 성공 결과를 표시한다.
    toastStore.success('파라미터 수정 완료', '외부 API 파라미터가 수정되었습니다.')
  } catch (error) {
    console.error('External API 파라미터 수정 실패:', error)
    toastStore.error('파라미터 수정 실패', '외부 API 파라미터 수정에 실패했습니다.')
  } finally {
    processingAction.value = null
  }
}

const removePaging = async () => {
  // 다른 작업이 진행 중이면 중복 요청을 방지한다.
  if (processingAction.value !== null) {
    return
  }

  // 등록된 페이징 설정이 없으면 종료한다.
  if (!pagingConfigured.value) {
    toastStore.warning('삭제할 페이징 설정이 없습니다.')
    return
  }

  // 삭제 여부를 확인한다.
  if (!confirm('페이징 설정을 삭제하시겠습니까?')) {
    return
  }

  // 페이징 설정 삭제 상태를 설정한다.
  processingAction.value = 'deletePaging'

  try {
    // External API 페이징 설정을 삭제한다.
    await deleteExternalApiPaging(route.params.externalApiId)

    // 수정된 정보를 다시 조회한다.
    await fetchExternalApi()

    toastStore.success('페이징 설정 삭제 완료', '페이징 설정이 삭제되었습니다.')
  } catch (error) {
    console.error('External API 페이징 설정 삭제 실패:', error)
    toastStore.error('페이징 설정 삭제 실패', '페이징 설정 삭제에 실패했습니다.')
  } finally {
    processingAction.value = null
  }
}

// 자동 가공 규칙 추가
const addAutoConfig = () => {
  // 1. 아직 선택하지 않은 가공 규칙을 확인한다.
  const availableRule = transformRuleOptions.value.find(
    (rule) =>
      rule.enabled === 'Y' &&
      !autoConfigs.value.some((config) => config.transformRuleId === rule.transformRuleId),
  )

  // 2. 추가 가능한 규칙이 없으면 안내한다.
  if (!availableRule) {
    alert('추가할 수 있는 사용 중인 가공 규칙이 없습니다.')
    return
  }

  // 3. 선택 가능한 첫 번째 규칙을 추가한다.
  autoConfigs.value.push({
    transformRuleId: availableRule.transformRuleId,
    enabled: 'Y',
    analysisModelId: '',
  })

  autoConfigError.value = ''
}

// 자동 가공 규칙 연결 해제
const removeAutoConfig = (index) => {
  // 1. 선택한 연결을 화면 목록에서 제거한다.
  autoConfigs.value.splice(index, 1)
}

// 가공 규칙 선택 가능 여부
const isAutoRuleDisabled = (transformRuleId, currentIndex) => {
  // 1. 다른 연결 항목에서 이미 선택했는지 확인한다.
  return autoConfigs.value.some(
    (config, index) => index !== currentIndex && config.transformRuleId === transformRuleId,
  )
}

const isCompatibleAutoLoadModel = (ruleId, model) => {
  const rule = transformRuleOptions.value.find((item) => item.transformRuleId === ruleId)
  return (
    rule &&
    model.transformRuleId === rule.transformRuleId &&
    model.transformRuleVersionNo === rule.currentVersion
  )
}

const getAutoLoadModelMessage = (config) => {
  if (!config.analysisModelId) return ''
  const model = analysisModelOptions.value.find(
    (item) => item.analysisModelId === config.analysisModelId,
  )
  if (!model || model.enabled !== 'Y') return '적재 모델 사용 중지'
  if (!isCompatibleAutoLoadModel(config.transformRuleId, model)) return '가공 버전 불일치'
  return ''
}

// 자동 가공 규칙 연결 설정 저장
const saveAutoConfigs = async () => {
  // 다른 작업이 진행 중이면 중복 요청을 방지한다.
  if (processingAction.value !== null) {
    return
  }

  // 가공 규칙 중복 여부를 검증한다.
  const transformRuleIds = autoConfigs.value.map((config) => config.transformRuleId)

  if (new Set(transformRuleIds).size !== transformRuleIds.length) {
    autoConfigError.value = '동일한 가공 규칙을 중복으로 연결할 수 없습니다.'
    return
  }

  if (!confirm('자동 가공 및 적재 연결 설정을 저장하시겠습니까?')) {
    return
  }

  processingAction.value = 'autoConfig'
  autoConfigError.value = ''

  try {
    // 저장 요청 데이터를 구성한다.
    const configs = autoConfigs.value.map((config) => ({
      transformRuleId: config.transformRuleId,
      enabled: config.enabled,
      analysisModelId: config.analysisModelId || null,
    }))

    // 자동 가공 규칙 연결 설정을 저장한다.
    await updateTransformAutoConfigs(route.params.externalApiId, configs)

    // 저장된 연결 설정을 다시 조회한다.
    const response = await getTransformAutoConfigList(route.params.externalApiId)

    autoConfigs.value = Array.isArray(response.data)
      ? response.data.map((config) => ({
          transformRuleId: config.transformRuleId,
          enabled: config.enabled,
          analysisModelId: config.analysisModelId ?? '',
        }))
      : []

    toastStore.success('자동 처리 설정 저장 완료', '자동 가공 및 적재 연결 설정이 저장되었습니다.')
  } catch (error) {
    console.error('자동 가공 규칙 연결 설정 저장 실패:', error)

    autoConfigError.value =
      typeof error.response?.data === 'string'
        ? error.response.data
        : '자동 가공 규칙 연결 설정을 저장하지 못했습니다.'

    toastStore.error('자동 가공 설정 저장 실패', '자동 가공 규칙 연결 설정을 저장하지 못했습니다.')
  } finally {
    processingAction.value = null
  }
}

onMounted(() => {
  fetchExternalApi()
  loadExternalApiLimits()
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

    <template v-else>
      <!-- 기본 정보 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-5">
          <h3 class="text-base font-semibold text-gray-900">기본 정보</h3>
          <p class="mt-1 text-sm text-gray-500">External API의 기본 호출 정보를 수정합니다.</p>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700">
              API 이름
              <span class="text-red-500">*</span>
            </label>

            <input
              ref="apiNameInput"
              v-model="externalApi.apiName"
              type="text"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @input="errors.apiName = ''"
            />

            <p v-if="errors.apiName" class="mt-1 text-sm text-red-600">
              {{ errors.apiName }}
            </p>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700"> HTTP Method </label>

            <select
              v-model="externalApi.httpMethod"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="PATCH">PATCH</option>
              <option value="DELETE">DELETE</option>
            </select>
          </div>

          <div class="md:col-span-2">
            <label class="mb-1 block text-sm font-medium text-gray-700">
              API URL
              <span class="text-red-500">*</span>
            </label>

            <input
              ref="apiUrlInput"
              v-model="externalApi.apiUrl"
              type="text"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @input="errors.apiUrl = ''"
            />

            <p v-if="errors.apiUrl" class="mt-1 text-sm text-red-600">
              {{ errors.apiUrl }}
            </p>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700"> 사용 여부 </label>

            <select
              v-model="externalApi.enabled"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="Y">사용</option>
              <option value="N">미사용</option>
            </select>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700"> 재시도 사용 여부 </label>

            <select
              v-model="externalApi.retryEnabled"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="N">미사용</option>
              <option value="Y">사용</option>
            </select>
          </div>

          <div v-if="externalApi.retryEnabled === 'Y'">
            <label class="mb-1 block text-sm font-medium text-gray-700">
              최대 재시도 횟수
              <span class="text-red-500">*</span>
            </label>

            <select
              ref="maxRetryCountInput"
              v-model.number="externalApi.maxRetryCount"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @change="errors.maxRetryCount = ''"
            >
              <option value="">선택</option>
              <option :value="1">1회</option>
              <option :value="2">2회</option>
              <option :value="3">3회</option>
              <option :value="5">5회</option>
            </select>

            <p v-if="errors.maxRetryCount" class="mt-1 text-sm text-red-600">
              {{ errors.maxRetryCount }}
            </p>
          </div>

          <div v-if="externalApi.retryEnabled === 'Y'">
            <label class="mb-1 block text-sm font-medium text-gray-700">
              재시도 간격
              <span class="text-red-500">*</span>
            </label>

            <select
              ref="retryIntervalSecInput"
              v-model.number="externalApi.retryIntervalSec"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @change="errors.retryIntervalSec = ''"
            >
              <option value="">선택</option>
              <option :value="5">5초</option>
              <option :value="10">10초</option>
              <option :value="30">30초</option>
              <option :value="60">1분</option>
            </select>

            <p v-if="errors.retryIntervalSec" class="mt-1 text-sm text-red-600">
              {{ errors.retryIntervalSec }}
            </p>
          </div>

          <div class="md:col-span-2">
            <label class="mb-1 block text-sm font-medium text-gray-700"> 설명 </label>

            <input
              v-model="externalApi.description"
              type="text"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
            />
          </div>
        </div>

        <div class="mt-5 flex justify-end">
          <button
            type="button"
            :disabled="processingAction !== null"
            class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
            @click="saveBasicInfo"
          >
            <span class="inline-flex items-center gap-2">
              <span
                v-if="processingAction === 'basic'"
                class="h-4 w-4 animate-spin rounded-full border-2 border-gray-400 border-t-white"
                aria-hidden="true"
              ></span>

              {{ processingAction === 'basic' ? '저장 중...' : '기본 정보 저장' }}
            </span>
          </button>
        </div>
      </section>

      <!-- 인증 정보 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-5">
          <h3 class="text-base font-semibold text-gray-900">인증 정보</h3>
          <p class="mt-1 text-sm text-gray-500">API 호출에 사용할 인증 방식을 수정합니다.</p>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700"> 인증 방식 </label>

            <select
              v-model="externalApi.authType"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @change="changeAuthType"
            >
              <option value="NONE">인증 없음</option>
              <option value="API_KEY">API Key</option>
              <option value="BEARER">Bearer Token</option>
              <option value="BASIC">Basic Auth</option>
            </select>
          </div>

          <template v-if="externalApi.authType === 'API_KEY'">
            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700">
                전달 위치
                <span class="text-red-500">*</span>
              </label>

              <select
                ref="authLocationInput"
                v-model="externalApi.authLocation"
                class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
                @change="errors.authLocation = ''"
              >
                <option value="">선택</option>
                <option value="HEADER">HEADER</option>
                <option value="QUERY">QUERY</option>
              </select>

              <p v-if="errors.authLocation" class="mt-1 text-sm text-red-600">
                {{ errors.authLocation }}
              </p>
            </div>

            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700">
                Key 이름
                <span class="text-red-500">*</span>
              </label>

              <input
                ref="authKeyInput"
                v-model="externalApi.authKey"
                type="text"
                class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
                @input="errors.authKey = ''"
              />

              <p v-if="errors.authKey" class="mt-1 text-sm text-red-600">
                {{ errors.authKey }}
              </p>
            </div>

            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700">
                API Key
                <span v-if="!externalApi.authValueConfigured" class="text-red-500">*</span>
              </label>

              <input
                ref="authValueInput"
                v-model="externalApi.authValue"
                type="password"
                placeholder="변경할 경우에만 입력"
                class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
                @input="errors.authValue = ''"
              />

              <p v-if="errors.authValue" class="mt-1 text-sm text-red-600">
                {{ errors.authValue }}
              </p>

              <p
                v-if="externalApi.authType === savedAuthType && externalApi.authValueConfigured"
                class="mt-1 text-xs text-gray-500"
              >
                기존 API Key가 등록되어 있습니다. 변경할 경우에만 새 값을 입력하세요.
              </p>
            </div>
          </template>

          <template v-if="externalApi.authType === 'BEARER'">
            <div class="md:col-span-2">
              <label class="mb-1 block text-sm font-medium text-gray-700">
                Bearer Token
                <span v-if="!externalApi.authValueConfigured" class="text-red-500">*</span>
              </label>

              <input
                ref="authValueInput"
                v-model="externalApi.authValue"
                type="password"
                placeholder="변경할 경우에만 입력"
                class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
                @input="errors.authValue = ''"
              />

              <p v-if="errors.authValue" class="mt-1 text-sm text-red-600">
                {{ errors.authValue }}
              </p>

              <p
                v-if="externalApi.authType === savedAuthType && externalApi.authValueConfigured"
                class="mt-1 text-xs text-gray-500"
              >
                기존 Bearer Token이 등록되어 있습니다. 변경할 경우에만 새 값을 입력하세요.
              </p>
            </div>
          </template>

          <template v-if="externalApi.authType === 'BASIC'">
            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700">
                Username
                <span class="text-red-500">*</span>
              </label>

              <input
                ref="authUsernameInput"
                v-model="externalApi.authUsername"
                type="text"
                class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
                @input="errors.authUsername = ''"
              />

              <p v-if="errors.authUsername" class="mt-1 text-sm text-red-600">
                {{ errors.authUsername }}
              </p>
            </div>

            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700">
                Password
                <span v-if="!externalApi.authPasswordConfigured" class="text-red-500">*</span>
              </label>

              <input
                ref="authPasswordInput"
                v-model="externalApi.authPassword"
                type="password"
                placeholder="변경할 경우에만 입력"
                class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
                @input="errors.authPassword = ''"
              />

              <p v-if="errors.authPassword" class="mt-1 text-sm text-red-600">
                {{ errors.authPassword }}
              </p>

              <p
                v-if="externalApi.authType === savedAuthType && externalApi.authPasswordConfigured"
                class="mt-1 text-xs text-gray-500"
              >
                기존 Password가 등록되어 있습니다. 변경할 경우에만 새 값을 입력하세요.
              </p>
            </div>
          </template>
        </div>

        <div class="mt-5 flex justify-end">
          <button
            type="button"
            :disabled="processingAction !== null"
            class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
            @click="saveAuthInfo"
          >
            <span class="inline-flex items-center gap-2">
              <span
                v-if="processingAction === 'auth'"
                class="h-4 w-4 animate-spin rounded-full border-2 border-gray-400 border-t-white"
                aria-hidden="true"
              ></span>

              {{ processingAction === 'auth' ? '저장 중...' : '인증 정보 저장' }}
            </span>
          </button>
        </div>
      </section>

      <!-- 페이징 설정 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 class="text-base font-semibold text-gray-900">페이징 설정</h3>
            <p class="mt-1 text-sm text-gray-500">
              여러 페이지로 제공되는 API의 반복 호출 방식을 설정합니다.
            </p>
          </div>

          <span
            class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
            :class="pagingConfigured ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'"
          >
            {{ pagingConfigured ? '설정됨' : '미설정' }}
          </span>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700"> 페이징 방식 </label>

            <select
              v-model="paging.paginationType"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="PAGE">PAGE</option>
            </select>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700"> 종료 조건 </label>

            <select
              v-model="paging.terminationType"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="TOTAL_COUNT">TOTAL_COUNT</option>
            </select>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700">
              페이지 번호 전달 위치
            </label>

            <select
              v-model="paging.pageParamLocation"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="QUERY">QUERY</option>
              <option value="BODY">BODY</option>
            </select>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700">
              페이지 번호 파라미터명
              <span class="text-red-500">*</span>
            </label>

            <input
              ref="pageParamNameInput"
              v-model="paging.pageParamName"
              type="text"
              placeholder="예: pageNo"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @input="errors.pageParamName = ''"
            />

            <p v-if="errors.pageParamName" class="mt-1 text-sm text-red-600">
              {{ errors.pageParamName }}
            </p>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700">
              시작 페이지
              <span class="text-red-500">*</span>
            </label>

            <input
              ref="pageStartInput"
              v-model.number="paging.pageStart"
              type="number"
              min="0"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @input="errors.pageStart = ''"
            />

            <p v-if="errors.pageStart" class="mt-1 text-sm text-red-600">
              {{ errors.pageStart }}
            </p>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700">
              페이지 크기 전달 위치
            </label>

            <select
              v-model="paging.sizeParamLocation"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="QUERY">QUERY</option>
              <option value="BODY">BODY</option>
            </select>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700">
              페이지 크기 파라미터명
              <span class="text-red-500">*</span>
            </label>

            <input
              ref="sizeParamNameInput"
              v-model="paging.sizeParamName"
              type="text"
              placeholder="예: numOfRows"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @input="errors.sizeParamName = ''"
            />

            <p v-if="errors.sizeParamName" class="mt-1 text-sm text-red-600">
              {{ errors.sizeParamName }}
            </p>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700">
              페이지당 조회 건수
              <span class="text-red-500">*</span>
            </label>

            <input
              ref="pageSizeInput"
              v-model.number="paging.pageSize"
              type="number"
              min="1"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @input="errors.pageSize = ''"
            />

            <p v-if="errors.pageSize" class="mt-1 text-sm text-red-600">
              {{ errors.pageSize }}
            </p>
          </div>

          <div class="md:col-span-2">
            <label class="mb-1 block text-sm font-medium text-gray-700">
              전체 건수 경로
              <span class="text-red-500">*</span>
            </label>

            <input
              ref="totalCountPathInput"
              v-model="paging.totalCountPath"
              type="text"
              placeholder="예: response.body.totalCount"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @input="errors.totalCountPath = ''"
            />

            <p v-if="errors.totalCountPath" class="mt-1 text-sm text-red-600">
              {{ errors.totalCountPath }}
            </p>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700">
              최대 요청 횟수
              <span class="text-red-500">*</span>
            </label>

            <input
              ref="maxRequestCountInput"
              v-model.number="paging.maxRequestCount"
              type="number"
              min="1"
              class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              @input="errors.maxRequestCount = ''"
            />

            <p v-if="errors.maxRequestCount" class="mt-1 text-sm text-red-600">
              {{ errors.maxRequestCount }}
            </p>

            <p class="mt-1 text-xs text-gray-500">
              페이징 오류로 인한 과도한 API 호출을 방지하는 최대 요청 횟수입니다.
            </p>
          </div>
        </div>

        <div class="mt-5 flex justify-end gap-2">
          <button
            v-if="pagingConfigured"
            type="button"
            :disabled="processingAction !== null"
            class="rounded-md border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            @click="removePaging"
          >
            <span class="inline-flex items-center gap-2">
              <span
                v-if="processingAction === 'deletePaging'"
                class="h-4 w-4 animate-spin rounded-full border-2 border-red-200 border-t-red-600"
                aria-hidden="true"
              ></span>

              {{ processingAction === 'deletePaging' ? '삭제 중...' : '페이징 설정 삭제' }}
            </span>
          </button>

          <button
            type="button"
            :disabled="processingAction !== null"
            class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
            @click="savePaging"
          >
            <span class="inline-flex items-center gap-2">
              <span
                v-if="processingAction === 'paging'"
                class="h-4 w-4 animate-spin rounded-full border-2 border-gray-400 border-t-white"
                aria-hidden="true"
              ></span>

              {{ processingAction === 'paging' ? '저장 중...' : '페이징 설정 저장' }}
            </span>
          </button>
        </div>
      </section>

      <!-- 파라미터 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 class="text-base font-semibold text-gray-900">파라미터</h3>
            <p class="mt-1 text-sm text-gray-500">
              API 호출 시 전달할 Header, Query, Body 파라미터를 설정합니다.
            </p>
          </div>
        </div>

        <div
          v-if="params.length === 0"
          class="rounded-md border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center"
        >
          <p class="text-sm text-gray-500">등록된 파라미터가 없습니다.</p>
        </div>

        <div v-else class="space-y-3">
          <div
            v-for="(param, index) in params"
            :key="index"
            class="rounded-lg border border-gray-200 bg-gray-50 p-4"
          >
            <div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
              <div class="xl:col-span-2">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 위치 </label>

                <select
                  v-model="param.paramLocation"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                >
                  <option value="HEADER">HEADER</option>
                  <option value="QUERY">QUERY</option>
                  <option value="BODY">BODY</option>
                </select>
              </div>

              <div class="xl:col-span-2">
                <label class="mb-1 block text-sm font-medium text-gray-700">
                  이름
                  <span class="text-red-500">*</span>
                </label>

                <input
                  :ref="(el) => (paramNameInputs[index] = el)"
                  v-model="param.paramName"
                  type="text"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                  @input="errors.params[index] && (errors.params[index].paramName = '')"
                />

                <p v-if="errors.params[index]?.paramName" class="mt-1 text-xs text-red-600">
                  {{ errors.params[index].paramName }}
                </p>
              </div>

              <div class="xl:col-span-2">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 값 유형 </label>

                <select
                  v-model="param.valueType"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                  @change="changeParamValueType(param)"
                >
                  <option value="STATIC">STATIC</option>
                  <option value="CURRENT_DATE">CURRENT_DATE</option>
                  <option value="CURRENT_TIME">CURRENT_TIME</option>
                  <option value="CURRENT_DATETIME">CURRENT_DATETIME</option>
                </select>
              </div>

              <div class="xl:col-span-2">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 필수 여부 </label>

                <select
                  v-model="param.requiredYn"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                >
                  <option value="N">선택</option>
                  <option value="Y">필수</option>
                </select>
              </div>

              <!-- 반복 방식 -->
              <div class="xl:col-span-2">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 반복 방식 </label>

                <select
                  v-model="param.repeatType"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                  @change="changeRepeatType(param)"
                >
                  <option
                    v-for="option in getRepeatTypeOptions(param.valueType)"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </option>
                </select>
              </div>

              <div class="xl:col-span-2">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 정렬 순서 </label>

                <input
                  v-model.number="param.sortOrder"
                  type="number"
                  min="0"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                />
              </div>

              <div :class="param.valueType === 'STATIC' ? 'xl:col-span-4' : 'xl:col-span-2'">
                <label class="mb-1 block text-sm font-medium text-gray-700">
                  값
                  <span
                    v-if="
                      param.valueType === 'STATIC' &&
                      param.requiredYn === 'Y' &&
                      param.repeatType !== 'LIST'
                    "
                    class="text-red-500"
                  >
                    *
                  </span>
                </label>

                <input
                  :ref="(el) => (paramValueInputs[index] = el)"
                  v-model="param.paramValue"
                  type="text"
                  :disabled="param.valueType !== 'STATIC' || param.repeatType === 'LIST'"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500 disabled:bg-gray-100 disabled:text-gray-500"
                  @input="errors.params[index] && (errors.params[index].paramValue = '')"
                />

                <p v-if="errors.params[index]?.paramValue" class="mt-1 text-xs text-red-600">
                  {{ errors.params[index].paramValue }}
                </p>
              </div>

              <div class="xl:col-span-2">
                <label class="mb-1 block text-sm font-medium text-gray-700">
                  포맷
                  <span v-if="param.valueType !== 'STATIC'" class="text-red-500">*</span>
                </label>

                <input
                  :ref="(el) => (paramFormatInputs[index] = el)"
                  v-model="param.valueFormat"
                  type="text"
                  :disabled="param.valueType === 'STATIC'"
                  placeholder="예: yyyyMMdd"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500 disabled:bg-gray-100 disabled:text-gray-500"
                  @input="errors.params[index] && (errors.params[index].valueFormat = '')"
                />

                <p v-if="errors.params[index]?.valueFormat" class="mt-1 text-xs text-red-600">
                  {{ errors.params[index].valueFormat }}
                </p>
              </div>

              <!-- 날짜·시간 이동 단위 -->
              <div v-if="param.valueType !== 'STATIC'" class="xl:col-span-1">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 이동 단위 </label>

                <select
                  v-model="param.offsetUnit"
                  class="w-full rounded-md border border-gray-300 bg-white px-2 py-2 text-sm outline-none focus:border-gray-500"
                  @change="changeOffsetUnit(param)"
                >
                  <option value="">이동 없음</option>

                  <option
                    v-for="unit in getOffsetUnitOptions(param.valueType)"
                    :key="unit.value"
                    :value="unit.value"
                  >
                    {{ unit.label }}
                  </option>
                </select>
              </div>

              <!-- 날짜·시간 이동 값 -->
              <div v-if="param.valueType !== 'STATIC'" class="xl:col-span-1">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 이동 값 </label>

                <input
                  v-model.number="param.offsetValue"
                  type="number"
                  step="1"
                  min="-10000"
                  max="10000"
                  :disabled="!param.offsetUnit"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500 disabled:bg-gray-100 disabled:text-gray-500"
                  @input="errors.params[index] && (errors.params[index].offsetValue = '')"
                />

                <p v-if="errors.params[index]?.offsetValue" class="mt-1 text-xs text-red-600">
                  {{ errors.params[index].offsetValue }}
                </p>

                <p class="mt-1 whitespace-nowrap text-xs text-gray-500">음수:과거 / 양수:미래</p>
              </div>

              <div class="xl:col-span-4">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 설명 </label>

                <input
                  v-model="param.description"
                  type="text"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                />
              </div>

              <!-- 삭제 -->
              <div class="flex items-start justify-end xl:col-span-2 xl:pt-6">
                <button
                  type="button"
                  class="rounded-md px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50"
                  @click="removeParam(index)"
                >
                  삭제
                </button>
              </div>
            </div>

            <!-- 목록 반복 -->
            <div
              v-if="param.repeatType === 'LIST'"
              class="mt-4 rounded-md border border-gray-200 bg-white p-4"
            >
              <label class="mb-1 block text-sm font-medium text-gray-700">
                반복 목록
                <span class="text-red-500">*</span>
              </label>

              <textarea
                v-model="param.repeatValuesText"
                rows="4"
                placeholder="11500&#10;11680"
                class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                @input="errors.params[index] && (errors.params[index].repeat = '')"
              ></textarea>

              <p class="mt-1 text-xs text-gray-500">
                쉼표 또는 줄바꿈으로 구분합니다.
                <template v-if="maxTotalRequestCount !== null">
                  최대 {{ maxTotalRequestCount.toLocaleString() }}개까지 입력할 수 있습니다.
                </template>
              </p>

              <p class="mt-1 text-xs text-gray-500">
                입력된 반복값: {{ getRepeatValueCount(param) }}개
              </p>
            </div>

            <!-- 기간 반복 -->
            <div
              v-if="param.repeatType === 'RANGE'"
              class="mt-4 rounded-md border border-gray-200 bg-white p-4"
            >
              <p class="mb-3 text-sm font-medium text-gray-700">기간 반복 설정</p>

              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div>
                  <label class="mb-1 block text-sm text-gray-700"> 반복 단위 </label>

                  <select
                    v-model="param.repeatUnit"
                    class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                  >
                    <option value="">선택</option>
                    <option value="DAY">일</option>
                    <option value="MONTH">월</option>
                    <option value="YEAR">년</option>
                  </select>
                </div>

                <div>
                  <label class="mb-1 block text-sm text-gray-700"> 시작값 </label>

                  <input
                    v-model.number="param.repeatStart"
                    type="number"
                    step="1"
                    min="-10000"
                    max="10000"
                    placeholder="예: -2"
                    class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                  />
                </div>

                <div>
                  <label class="mb-1 block text-sm text-gray-700"> 종료값 </label>

                  <input
                    v-model.number="param.repeatEnd"
                    type="number"
                    step="1"
                    min="-10000"
                    max="10000"
                    placeholder="예: 0"
                    class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                  />
                </div>

                <div>
                  <label class="mb-1 block text-sm text-gray-700"> 반복 간격 </label>

                  <input
                    v-model.number="param.repeatStep"
                    type="number"
                    step="1"
                    min="1"
                    class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                  />
                </div>
              </div>

              <p class="mt-2 text-xs text-gray-500">음수: 과거 / 양수: 미래 / 0: 현재</p>

              <p class="mt-1 text-xs text-gray-500">
                생성될 반복값: {{ getRepeatValueCount(param) }}개
              </p>
            </div>

            <!-- 반복 설정 검증 오류 -->
            <p v-if="errors.params[index]?.repeat" class="mt-2 text-xs text-red-600">
              {{ errors.params[index].repeat }}
            </p>
          </div>
        </div>

        <!-- 전체 반복 조합 수 -->
        <div class="mt-4 text-sm text-gray-600">
          예상 반복 조합:
          <span
            class="font-semibold"
            :class="
              exceedsMaxTotalRequestCount(expectedCombinationCount)
                ? 'text-red-600'
                : 'text-gray-900'
            "
          >
            {{ expectedCombinationCount.toLocaleString() }}개
          </span>
          <template v-if="maxTotalRequestCount !== null">
            <span class="ml-1 text-gray-500"
              >(최대 {{ maxTotalRequestCount.toLocaleString() }}개)</span
            >
            <p class="mt-1 text-xs text-gray-500">
              페이징을 사용하면 페이지 요청까지 합쳐 실행 1회 최대
              {{ maxTotalRequestCount.toLocaleString() }}건까지 호출하며, 넘으면 실행이 중단됩니다.
            </p>
          </template>
        </div>

        <!-- 파라미터 추가 및 저장 -->
        <div class="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            @click="addParam"
          >
            파라미터 추가
          </button>

          <button
            type="button"
            :disabled="processingAction !== null"
            class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
            @click="saveParams"
          >
            <span class="inline-flex items-center gap-2">
              <span
                v-if="processingAction === 'params'"
                class="h-4 w-4 animate-spin rounded-full border-2 border-gray-400 border-t-white"
                aria-hidden="true"
              ></span>

              {{ processingAction === 'params' ? '저장 중...' : '파라미터 저장' }}
            </span>
          </button>
        </div>
      </section>

      <!-- 자동 가공 설정 -->
      <section class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="mb-5">
          <h3 class="text-base font-semibold text-gray-900">자동 가공 설정</h3>
          <p class="mt-1 text-sm text-gray-500">
            수집된 Raw Data에 적용할 가공 규칙과 가공 성공 후 연결할 적재 모델을 설정합니다.
          </p>
        </div>

        <!-- 조회 및 저장 오류 -->
        <div
          v-if="autoConfigError"
          class="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {{ autoConfigError }}
        </div>

        <!-- 연결된 규칙 없음 -->
        <div
          v-if="autoConfigs.length === 0"
          class="rounded-md border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center"
        >
          <p class="text-sm text-gray-500">연결된 자동 가공 규칙이 없습니다.</p>
        </div>

        <!-- 연결된 가공 규칙 -->
        <div v-else class="space-y-3">
          <div
            v-for="(config, index) in autoConfigs"
            :key="index"
            class="rounded-lg border border-gray-200 bg-gray-50 p-4"
          >
            <div class="grid grid-cols-1 items-end gap-4 md:grid-cols-12">
              <!-- 가공 규칙 선택 -->
              <div class="min-w-0 md:col-span-4">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 가공 규칙 </label>

                <select
                  v-model.number="config.transformRuleId"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                  @change="config.analysisModelId = ''"
                >
                  <option
                    v-for="rule in transformRuleOptions"
                    :key="rule.transformRuleId"
                    :value="rule.transformRuleId"
                    :disabled="
                      isAutoRuleDisabled(rule.transformRuleId, index) ||
                      (rule.enabled !== 'Y' && rule.transformRuleId !== config.transformRuleId)
                    "
                  >
                    {{ rule.ruleName }} (v{{ rule.currentVersion }})
                    {{ rule.enabled === 'N' ? '- 사용 중지' : '' }}
                  </option>
                </select>
              </div>

              <!-- 자동 가공 사용 여부 -->
              <div class="min-w-0 md:col-span-2">
                <label class="mb-1 block text-sm font-medium text-gray-700"> 자동 가공 </label>

                <select
                  v-model="config.enabled"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                >
                  <option value="Y">사용</option>
                  <option value="N">미사용</option>
                </select>
              </div>

              <div class="min-w-0 md:col-span-5">
                <label
                  :for="`auto-load-model-${index}`"
                  class="mb-1 block text-sm font-medium text-gray-700"
                >
                  자동 적재 모델
                </label>
                <select
                  :id="`auto-load-model-${index}`"
                  v-model="config.analysisModelId"
                  class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                >
                  <option value="">사용 안 함</option>
                  <template v-for="model in analysisModelOptions" :key="model.analysisModelId">
                    <option
                      v-if="
                        model.analysisModelId === config.analysisModelId ||
                        (model.enabled === 'Y' &&
                          isCompatibleAutoLoadModel(config.transformRuleId, model))
                      "
                      :value="model.analysisModelId"
                    >
                      {{ model.modelName }} (v{{ model.currentVersion }})
                    </option>
                  </template>
                </select>
              </div>

              <!-- 연결 해제 -->
              <div class="flex justify-end md:col-span-1">
                <button
                  type="button"
                  class="rounded-md px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                  @click="removeAutoConfig(index)"
                >
                  삭제
                </button>
              </div>
              <p
                v-if="getAutoLoadModelMessage(config)"
                class="text-xs text-amber-700 md:col-span-12"
              >
                자동 적재 중지 · {{ getAutoLoadModelMessage(config) }}
              </p>
            </div>
          </div>
        </div>

        <!-- 가공 규칙 추가 및 저장 -->
        <div class="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            :disabled="
              processingAction !== null ||
              !transformRuleOptions.some(
                (rule) =>
                  rule.enabled === 'Y' &&
                  !autoConfigs.some((config) => config.transformRuleId === rule.transformRuleId),
              )
            "
            class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            @click="addAutoConfig"
          >
            가공 규칙 추가
          </button>

          <button
            type="button"
            :disabled="processingAction !== null"
            class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
            @click="saveAutoConfigs"
          >
            <span class="inline-flex items-center gap-2">
              <span
                v-if="processingAction === 'autoConfig'"
                class="h-4 w-4 animate-spin rounded-full border-2 border-gray-400 border-t-white"
                aria-hidden="true"
              ></span>

              {{ processingAction === 'autoConfig' ? '저장 중...' : '자동 처리 설정 저장' }}
            </span>
          </button>
        </div>
      </section>

      <!-- 하단 이동 -->
      <div class="flex justify-end gap-2">
        <button
          type="button"
          :disabled="processingAction !== null"
          class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          @click="router.push('/externalApi')"
        >
          목록
        </button>

        <button
          type="button"
          :disabled="processingAction !== null"
          class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          @click="router.push(`/externalApi/${route.params.externalApiId}`)"
        >
          상세
        </button>
      </div>
    </template>
  </div>
</template>
