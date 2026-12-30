import http from './http'

export const getExternalApiCallHistory = (params) => {
  return http.get('/external-api/call-history', { params })
}

// 한 실행의 호출 시도 이력을 페이지 단위로 조회한다.
export const getExternalApiCallHistoryDetail = (params) => {
  return http.get('/external-api/call-history/detail', { params })
}

// 실패한 실행을 이어서 실행할 시작 조합과 남은 조합 수를 조회한다.
export const getExternalApiResumePoint = (executionId) => {
  return http.get('/external-api/call-history/resume-point', {
    params: { executionId },
  })
}

// 실행별 상태와 진행한 요청 수를 조회한다.
export const getExternalApiExecutionStatuses = (executionIds) => {
  return http.get('/external-api/call-history/status', {
    params: { executionIds: executionIds.join(',') },
  })
}

// HTTP 호출 시도 한 건의 요청 및 응답 상세 정보를 조회한다.
export const getExternalApiCallAttemptDetail = (apiCallLogId) => {
  return http.get('/external-api/call-history/attempt-detail', {
    params: { apiCallLogId },
  })
}
