// 샘플 데이터에서 반복 대상 하위 원본 경로를 찾아 추출 필드 후보를 만든다.
// 경로 규칙은 백엔드 가공 엔진(TransformEngineService)과 같은 점(.) 구분 경로를 사용한다.

const INTEGER_PATTERN = /^-?(0|[1-9]\d*)$/
const DECIMAL_PATTERN = /^-?(0|[1-9]\d*)\.\d+$/

// 샘플 값으로 데이터 타입을 추정한다.
// 0으로 시작하는 숫자(예: 지역 코드 01)는 앞자리 0이 사라지지 않도록 문자열로 둔다.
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

// 경로별 첫 번째 값이 있는 샘플을 기준으로 타입을 정한다.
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

// JSON 객체의 하위 값을 점 경로로 펼친다. 배열은 하나의 값으로 본다.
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

// XML 트리(parseXmlTree 결과)의 자식 요소만 조회한다.
const getElementChildren = (node) => node.children.filter((child) => child.type === 'element')

const getElementText = (node) =>
  node.children
    .filter((child) => child.type === 'text')
    .map((child) => child.value)
    .join('')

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

// XML 요소의 하위 요소를 점 경로로 펼친다.
// 같은 이름의 요소가 여러 개면 백엔드에서 단일 값으로 추출할 수 없으므로 제외한다.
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
