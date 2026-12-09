// 실행 1회에서 허용하는 최대 요청 수.
// 반복값 개수와 반복 조합 수도 이 값을 넘을 수 없다.
// 백엔드(spring-quartz-scheduler ExternalApiLimits.MAX_TOTAL_REQUEST_COUNT)와 같은 값을 유지한다.
export const MAX_TOTAL_REQUEST_COUNT = 3000
