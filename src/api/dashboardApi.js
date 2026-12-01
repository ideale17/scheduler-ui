import http from './http'

export const getDashboardInfo = (externalApiId) => {
  return http.get('/dashboard/info', { params: { externalApiId } })
}
