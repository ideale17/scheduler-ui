// 샘플 데이터에서 반복 대상 하위 원본 경로를 찾아 추출 필드 후보를 만든다.
// 경로 규칙은 백엔드 가공 엔진(TransformEngineService)과 같은 점(.) 구분 경로를 사용한다.

const INTEGER_PATTERN = /^-?(0|[1-9]\d*)$/
const DECIMAL_PATTERN = /^-?(0|[1-9]\d*)\.\d+$/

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
 * 추출 필드 후보에 경로를 추가한다.
 * 같은 경로는 한 번만 담고, 타입 추정에는 경로별로 처음 나온 비어 있지 않은 값을 사용한다.
 *
 * @param {Map<string, {path: string, value: *}>} candidates 찾은 경로를 담는 Map (이 함수가 값을 추가함)
 * @param {string} path 원본 경로 (예: properties.mag)
 * @param {*} value 경로의 샘플 값
 */
const addCandidate = (candidates, path, value) => {
  const candidate = candidates.get(path)
  const hasValue = value !== null && value !== undefined && value !== ''

  if (!candidate) {
    candidates.set(path, { path, value: hasValue ? value : null })
    return
  }

  if (candidate.value === null && hasValue) {
    candidate.value = value
  }
}

/**
 * JSON 객체의 하위 값을 점 경로로 펼쳐 추출 필드 후보에 추가한다.
 * 백엔드 경로 규칙에 배열 번호가 없으므로 배열은 안으로 들어가지 않고 하나의 값으로 본다.
 *
 * @param {object} item 펼칠 JSON 객체 (반복 대상 한 건 또는 그 하위 객체)
 * @param {string} parentPath 지금까지 내려온 경로, 반복 대상 바로 아래면 빈 문자열
 * @param {Map<string, {path: string, value: *}>} candidates 찾은 경로를 담는 Map (이 함수가 값을 추가함)
 */
const collectJsonPaths = (item, parentPath, candidates) => {
  for (const [key, value] of Object.entries(item)) {
    const path = parentPath ? `${parentPath}.${key}` : key

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      collectJsonPaths(value, path, candidates)
      continue
    }

    addCandidate(candidates, path, value)
  }
}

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
    if (!key || target === null || typeof target !== 'object' || Array.isArray(target)) {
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
 * XML 요소의 텍스트 값을 조회한다.
 *
 * @param {object} node parseXmlTree 결과의 element 노드
 * @returns {string} 요소 안의 텍스트, 없으면 빈 문자열
 */
const getElementText = (node) =>
  node.children
    .filter((child) => child.type === 'text')
    .map((child) => child.value)
    .join('')

/**
 * XML 샘플에서 반복 경로에 해당하는 요소를 찾는다.
 * 백엔드와 같이 경로의 첫 이름은 루트 요소 이름이어야 한다.
 *
 * @param {object} root parseXmlTree 결과의 루트 노드
 * @param {string} repeatPath 반복 경로 (예: response.body.items.item)
 * @returns {object[]} 반복 대상 element 노드 목록, 없으면 빈 배열
 */
const findXmlTargets = (root, repeatPath) => {
  const names = repeatPath.split('.')

  if (!names[0] || root.label !== names[0]) {
    return []
  }

  let current = [root]

  for (const name of names.slice(1)) {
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
 * XML 요소의 하위 요소를 점 경로로 펼쳐 추출 필드 후보에 추가한다.
 * 같은 이름의 요소가 여러 개면 백엔드에서 단일 값으로 추출할 수 없으므로 후보에서 제외한다.
 *
 * @param {object} node 펼칠 XML 노드 (parseXmlTree 결과의 element 노드)
 * @param {string} parentPath 지금까지 내려온 경로, 반복 대상 바로 아래면 빈 문자열
 * @param {Map<string, {path: string, value: *}>} candidates 찾은 경로를 담는 Map (이 함수가 값을 추가함)
 * @param {Set<string>} repeatedPaths 반복 요소라서 제외할 경로를 담는 Set (이 함수가 값을 추가함)
 */
const collectXmlPaths = (node, parentPath, candidates, repeatedPaths) => {
  const children = getElementChildren(node)
  const counts = new Map()

  for (const child of children) {
    counts.set(child.label, (counts.get(child.label) ?? 0) + 1)
  }

  for (const child of children) {
    const path = parentPath ? `${parentPath}.${child.label}` : child.label

    if (counts.get(child.label) > 1) {
      repeatedPaths.add(path)
      continue
    }

    if (getElementChildren(child).length > 0) {
      collectXmlPaths(child, path, candidates, repeatedPaths)
      continue
    }

    addCandidate(candidates, path, getElementText(child))
  }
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
  const candidates = new Map()

  if (dataFormat === 'JSON') {
    const targets = findJsonTargets(sample, repeatPath)

    if (!targets) {
      return { error: '반복 경로가 샘플 데이터의 JSON 배열을 가리키지 않습니다.', candidates: [] }
    }

    for (const item of targets) {
      if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
        collectJsonPaths(item, '', candidates)
      }
    }
  } else {
    const targets = findXmlTargets(sample, repeatPath)

    if (targets.length === 0) {
      return { error: '반복 경로에 해당하는 XML 요소가 샘플 데이터에 없습니다.', candidates: [] }
    }

    const repeatedPaths = new Set()

    for (const item of targets) {
      collectXmlPaths(item, '', candidates, repeatedPaths)
    }

    for (const path of repeatedPaths) {
      candidates.delete(path)
    }
  }

  if (candidates.size === 0) {
    return { error: '반복 대상 아래에서 추출할 값을 찾지 못했습니다.', candidates: [] }
  }

  return {
    error: '',
    candidates: Array.from(candidates.values()).map(({ path, value }) => ({
      path,
      dataType: guessDataType(value),
    })),
  }
}
