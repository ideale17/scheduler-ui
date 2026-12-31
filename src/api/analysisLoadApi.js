import http from './http'

// 적재 모델 정보와 적재 대상 목록 조회
export const getAnalysisLoadList = (searchParams) => {
  return http.get('/analysis-load/list', {
    params: searchParams,
  })
}

// 선택한 가공 결과를 데이터 적재 대기 작업으로 등록
export const createAnalysisLoadSources = (requestData) => {
  return http.post('/analysis-load/add', requestData)
}

// 실패한 적재 작업을 적재 모델의 현재 버전으로 재적재
export const retryAnalysisLoad = (analysisLoadSourceId) => {
  return http.post('/analysis-load/retry', null, {
    params: { analysisLoadSourceId },
  })
}

// 적재 대상 테이블에 저장된 실제 데이터 조회
export const getAnalysisLoadResults = (searchParams) => {
  return http.get('/analysis-load/results', {
    params: searchParams,
  })
}

// 적재 작업 단위의 성공·실패 이력 조회
export const getAnalysisLoadHistory = (searchParams) => {
  return http.get('/analysis-load/history', {
    params: searchParams,
  })
}
