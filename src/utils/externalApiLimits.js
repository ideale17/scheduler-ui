import { ref } from 'vue'
import { getExternalApiLimits } from '@/api/externalApi'

// 서버 설정(external-api.max-total-request-count)의 실행 1회 최대 요청 수를 불러온다.
// 반복값 개수와 반복 조합 수도 이 값을 넘을 수 없다.
// 조회 전이거나 조회에 실패하면 null이며, 이때 화면 검사는 건너뛰고 저장 시 서버 검증에 맡긴다.
export const useExternalApiLimits = () => {
  const maxTotalRequestCount = ref(null)

  const loadExternalApiLimits = async () => {
    try {
      const response = await getExternalApiLimits()
      maxTotalRequestCount.value = response.data?.maxTotalRequestCount ?? null
    } catch {
      maxTotalRequestCount.value = null
    }
  }

  const exceedsMaxTotalRequestCount = (count) =>
    maxTotalRequestCount.value !== null && count > maxTotalRequestCount.value

  return { maxTotalRequestCount, loadExternalApiLimits, exceedsMaxTotalRequestCount }
}
