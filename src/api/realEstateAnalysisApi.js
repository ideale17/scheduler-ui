import http from './http'

export const getRealEstateSummary = (params, signal) => {
  return http.get('/ai-analysis/real-estate/summary', { params, signal })
}

export const explainRealEstateSummary = (request, signal) => {
  return http.post('/ai-analysis/real-estate/explain', request, { signal })
}
