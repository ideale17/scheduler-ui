// 샘플 데이터에서 반복 대상 하위의 원본 경로를 찾아 추출 필드 후보를 만든다.
// 경로 규칙은 백엔드 가공 엔진(TransformEngineService)과 같은 점(.) 구분 경로를 사용한다.
//
// 처리 순서 (findAutoMappingCandidates)
//   1. 반복 경로로 반복 대상을 찾는다. XML은 일반 객체로 바꿔서 JSON과 같은 형태로 맞춘다.
//   2. 반복 대상 안의 값을 점 경로로 펼친다.
//   3. 같은 경로를 하나로 합치고, 샘플 값으로 데이터 타입을 추정한다.
//
// 예시 (XML, 반복 경로: response.body.items.item)
//   <item><aptNm>래미안</aptNm><loc><lat>37.5</lat></loc></item>
//   → 객체 { aptNm: '래미안', loc: { lat: '37.5' } }
//   → 경로 [{ path: 'aptNm', value: '래미안' }, { path: 'loc.lat', value: '37.5' }]
//   → 후보 [{ path: 'aptNm', dataType: 'STRING' }, { path: 'loc.lat', dataType: 'DECIMAL' }]

const INTEGER_PATTERN = /^-?(0|[1-9]\d*)$/
const DECIMAL_PATTERN = /^-?(0|[1-9]\d*)\.\d+$/

/**
 * 일반 객체인지 확인한다. 배열과 null은 객체로 보지 않는다.
 *
 * @param {*} value 확인할 값
 * @returns {boolean} 일반 객체이면 true
 */
const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * 비어 있는 값인지 확인한다.
 *
 * @param {*} value 확인할 값
 * @returns {boolean} null, undefined, 빈 문자열이면 true
 */
const isEmptyValue = (value) => value === null || value === undefined || value === ''

/**
 * JSON 샘플에서 반복 경로가 가리키는 배열을 찾는다.
 * 백엔드와 같이 점으로 구분된 키로 객체만 따라 내려가며, 중간에 배열이 있으면 찾지 않는다.
 *
 * @param {*} root 파싱된 JSON 샘플 전체
 * @param {string} repeatPath 반복 경로 (예: features)
 * @returns {Array|null} 반복 대상 배열, 경로가 배열을 가리키지 않으면 null
 */
const findJsonTargets = (root, repeatPath) => {
  let target = root

  for (const key of repeatPath.split('.')) {
    if (!key || !isPlainObject(target)) {
      return null
    }

    target = target[key]
  }

  return Array.isArray(target) ? target : null
}

/**
 * XML 노드의 자식 중 요소(태그)만 조회한다. 텍스트, 속성, namespace 노드는 제외한다.
 *
 * @param {object} node parseXmlTree 결과의 노드
 * @returns {object[]} 자식 element 노드 목록
 */
const getElementChildren = (node) => node.children.filter((child) => child.type === 'element')

/**
 * XML 샘플에서 반복 경로에 해당하는 요소를 찾는다.
 * 백엔드와 같이 경로의 첫 이름은 루트 요소 이름이어야 한다.
 *
 * @param {object} root parseXmlTree 결과의 루트 노드
 * @param {string} repeatPath 반복 경로 (예: response.body.items.item)
 * @returns {object[]} 반복 대상 element 노드 목록, 없으면 빈 배열
 */
const findXmlTargets = (root, repeatPath) => {
  const [rootName, ...names] = repeatPath.split('.')

  if (!rootName || root.label !== rootName) {
    return []
  }

  let current = [root]

  for (const name of names) {
    if (!name) {
      return []
    }

    current = current.flatMap((node) =>
      getElementChildren(node).filter((child) => child.label === name),
    )
  }

  return current
}

/**
 * XML 요소를 JSON과 같은 일반 객체로 바꾼다.
 * 하위 요소가 없으면 텍스트 값(문자열)이 되고, 같은 이름의 요소가 여러 개면 배열이 된다.
 *
 * @param {object} node parseXmlTree 결과의 element 노드
 * @returns {string|object} 텍스트 값 또는 하위 요소를 담은 객체
 */
const xmlNodeToValue = (node) => {
  const elements = getElementChildren(node)

  if (elements.length === 0) {
    return node.children
      .filter((child) => child.type === 'text')
      .map((child) => child.value)
      .join('')
  }

  // 태그 이름이 __proto__ 같은 예약 이름이어도 안전하도록 프로토타입이 없는 객체를 쓴다.
  const result = Object.create(null)

  for (const element of elements) {
    const value = xmlNodeToValue(element)

    if (!Object.hasOwn(result, element.label)) {
      result[element.label] = value
      continue
    }

    if (!Array.isArray(result[element.label])) {
      result[element.label] = [result[element.label]]
    }

    result[element.label].push(value)
  }

  return result
}

/**
 * 객체 안의 값을 점 경로로 펼친다. 배열은 안으로 들어가지 않고 하나의 값으로 본다.
 *
 * @param {object} object 펼칠 객체
 * @param {string} [parentPath] 지금까지 내려온 경로, 맨 위에서는 빈 문자열
 * @returns {Array<{path: string, value: *}>} 경로와 샘플 값 목록
 */
const flattenObject = (object, parentPath = '') =>
  Object.entries(object).flatMap(([key, value]) => {
    const path = parentPath ? `${parentPath}.${key}` : key

    return isPlainObject(value) ? flattenObject(value, path) : [{ path, value }]
  })

/**
 * 샘플 값으로 데이터 타입을 추정한다.
 * 0으로 시작하는 숫자(예: 지역 코드 01)는 앞자리 0이 사라지지 않도록 문자열로 둔다.
 *
 * @param {*} value 샘플 값 (JSON 값 또는 XML 요소의 문자열)
 * @returns {'STRING'|'INTEGER'|'DECIMAL'|'BOOLEAN'} 추정한 데이터 타입
 */
const guessDataType = (value) => {
  if (typeof value === 'boolean') {
    return 'BOOLEAN'
  }

  if (typeof value === 'number') {
    return Number.isInteger(value) ? 'INTEGER' : 'DECIMAL'
  }

  if (typeof value !== 'string') {
    return 'STRING'
  }

  const text = value.trim()

  if (INTEGER_PATTERN.test(text) && Number.isSafeInteger(Number(text))) {
    return 'INTEGER'
  }

  if (DECIMAL_PATTERN.test(text)) {
    return 'DECIMAL'
  }

  if (text === 'true' || text === 'false') {
    return 'BOOLEAN'
  }

  return 'STRING'
}

/**
 * 샘플 데이터와 반복 경로로 추출 필드 후보를 만든다.
 *
 * @param {object} params
 * @param {'JSON'|'XML'} params.dataFormat 데이터 형식
 * @param {*} params.sample 파싱된 샘플 (JSON 값 또는 parseXmlTree 루트)
 * @param {string} params.repeatPath 반복 경로
 * @returns {{ error: string, candidates: Array<{ path: string, dataType: string }> }}
 */
export const findAutoMappingCandidates = ({ dataFormat, sample, repeatPath }) => {
  // 1. 반복 대상을 찾아 JSON과 같은 일반 객체 목록으로 맞춘다.
  let items

  if (dataFormat === 'JSON') {
    items = findJsonTargets(sample, repeatPath)

    if (!items) {
      return { error: '반복 경로가 샘플 데이터의 JSON 배열을 가리키지 않습니다.', candidates: [] }
    }
  } else {
    items = findXmlTargets(sample, repeatPath).map(xmlNodeToValue)

    if (items.length === 0) {
      return { error: '반복 경로에 해당하는 XML 요소가 샘플 데이터에 없습니다.', candidates: [] }
    }
  }

  // 2. 반복 대상 안의 값을 점 경로로 펼친다.
  let entries = items.filter(isPlainObject).flatMap((item) => flattenObject(item))

  // 백엔드는 XML에서 같은 이름의 요소가 여러 개인 경로를 단일 값으로 추출할 수 없으므로 제외한다.
  if (dataFormat !== 'JSON') {
    const repeatedPaths = new Set(
      entries.filter((entry) => Array.isArray(entry.value)).map((entry) => entry.path),
    )

    entries = entries.filter((entry) => !repeatedPaths.has(entry.path))
  }

  // 3. 같은 경로를 하나로 합친다. 타입 추정에는 경로별로 처음 나온 비어 있지 않은 값을 쓴다.
  const sampleValues = new Map()

  for (const { path, value } of entries) {
    if (!sampleValues.has(path) || (isEmptyValue(sampleValues.get(path)) && !isEmptyValue(value))) {
      sampleValues.set(path, value)
    }
  }

  if (sampleValues.size === 0) {
    return { error: '반복 대상 아래에서 추출할 값을 찾지 못했습니다.', candidates: [] }
  }

  return {
    error: '',
    candidates: Array.from(sampleValues, ([path, value]) => ({
      path,
      dataType: guessDataType(value),
    })),
  }
}
