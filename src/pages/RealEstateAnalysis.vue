<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { VueDatePicker } from '@vuepic/vue-datepicker'
import { ko } from 'date-fns/locale'
import '@vuepic/vue-datepicker/dist/main.css'
import { explainRealEstateSummary, getRealEstateSummary } from '@/api/realEstateAnalysisApi'
import RealEstateMonthlyCharts from '@/components/RealEstateMonthlyCharts.vue'
import regionData from '@/data/realEstateRegions.json'
import { useAuthStore } from '@/stores/authStore'

const authStore = useAuthStore()
const formatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 })
const monthFormats = { input: 'yyyy년 M월', month: 'M월', year: 'yyyy년' }
const monthPickerLabels = {
  menu: '계약월 선택',
  calendarIcon: '월 선택기 열기',
  clearInput: '선택한 월 지우기',
  nextMonth: '다음 달',
  prevMonth: '이전 달',
  nextYear: '다음 연도',
  prevYear: '이전 연도',
  openMonthsOverlay: '월 목록 열기',
  openYearsOverlay: '연도 목록 열기',
  toggleOverlay: '선택 목록 전환',
  monthPicker: () => '월 선택',
  yearPicker: () => '연도 선택',
}
const sidoOptions = [...new Set(regionData.regions.map((region) => region.sido))]
const regionByCode = new Map(regionData.regions.map((region) => [region.sggCd, region]))

const monthBefore = (months) => {
  const now = new Date()
  const date = new Date(now.getFullYear(), now.getMonth() - months, 1)
  return String(date.getFullYear()) + '-' + String(date.getMonth() + 1).padStart(2, '0')
}

const filters = ref({ sggCd: '', startMonth: monthBefore(6), endMonth: monthBefore(1) })
const selectedSido = ref('')
const useDirectCode = ref(false)
const summary = ref(null)
const explanation = ref(null)
const queryError = ref('')
const explanationError = ref('')
const isLoading = ref(false)
const isExplaining = ref(false)
const needsRefresh = ref(false)
let queryRequest
let explanationRequest

const sigunguOptions = computed(() =>
  regionData.regions.filter((region) => region.sido === selectedSido.value),
)

const selectSido = () => {
  const options = sigunguOptions.value
  filters.value.sggCd = options.length === 1 ? options[0].sggCd : ''
  queryError.value = ''
}

const toggleCodeMode = () => {
  useDirectCode.value = !useDirectCode.value
  selectedSido.value = ''
  filters.value.sggCd = ''
  queryError.value = ''
}

const formatRegion = (code) => {
  const region = regionByCode.get(code)
  if (!region) return '시군구 코드 ' + code
  return region.sido === region.sigungu ? region.sido : region.sido + ' ' + region.sigungu
}

const hasConfirmedMonths = computed(() =>
  summary.value?.months.some((month) => month.tradeCount != null),
)

const hasPendingFilters = computed(() => {
  const applied = summary.value?.filters
  return applied && Object.entries(filters.value).some(([key, value]) => value !== applied[key])
})

const canExplain = computed(
  () =>
    authStore.isAdmin &&
    hasConfirmedMonths.value &&
    !isLoading.value &&
    !isExplaining.value &&
    !hasPendingFilters.value &&
    !needsRefresh.value,
)

const monthIndex = (value) => {
  const match = /^([1-9]\d{3})-(0[1-9]|1[0-2])$/.exec(value)
  return match ? Number(match[1]) * 12 + Number(match[2]) : null
}

const formatValue = (value) => (value == null ? '—' : formatter.format(value))
const formatChange = (value) => (value > 0 ? '+' + formatValue(value) : formatValue(value))
const formatLoadedAt = (value) => (value ? value.replace('T', ' ').slice(0, 16) : '—')

const errorMessage = (error, fallback) =>
  typeof error.response?.data === 'string' && error.response.data.trim()
    ? error.response.data
    : fallback

const loadSummary = async () => {
  if (isLoading.value) return

  // 1. 입력 조건을 검증한다.
  queryError.value = ''
  const { sggCd, startMonth, endMonth } = filters.value
  const start = monthIndex(startMonth)
  const end = monthIndex(endMonth)
  if (!/^\d{5}$/.test(sggCd)) {
    queryError.value = useDirectCode.value
      ? '시군구 코드는 숫자 5자리로 입력해주세요.'
      : '시도와 시군구를 선택해주세요.'
    return
  }
  if (start == null || end == null || end < start || end - start >= 24) {
    queryError.value = '계약월은 시작월부터 종료월까지 최대 24개월을 조회할 수 있습니다.'
    return
  }

  // 2. 새 조회를 시작하면 이전 집계의 해설 요청을 취소한다.
  explanationRequest?.abort()
  explanation.value = null
  explanationError.value = ''
  needsRefresh.value = false
  summary.value = null
  isLoading.value = true
  const request = new AbortController()
  queryRequest = request

  try {
    const { data } = await getRealEstateSummary({ sggCd, startMonth, endMonth }, request.signal)
    if (!request.signal.aborted) summary.value = data
  } catch (error) {
    if (!request.signal.aborted) {
      queryError.value = errorMessage(error, '실거래 집계를 조회하지 못했습니다.')
    }
  } finally {
    if (queryRequest === request) isLoading.value = false
  }
}

const generateExplanation = async () => {
  if (!canExplain.value) return

  // 1. 화면의 집계와 같은 조건 및 집계 식별자로 요청한다.
  const request = new AbortController()
  explanationRequest = request
  explanationError.value = ''
  explanation.value = null
  isExplaining.value = true

  try {
    const { filters: appliedFilters, summaryKey } = summary.value
    const { data } = await explainRealEstateSummary(
      { filters: appliedFilters, summaryKey },
      request.signal,
    )
    if (!request.signal.aborted) explanation.value = data
  } catch (error) {
    if (request.signal.aborted) return

    needsRefresh.value = error.response?.status === 409
    explanationError.value = needsRefresh.value
      ? '집계 결과가 변경되었습니다. 위의 조회 버튼을 눌러 최신 결과를 확인해주세요.'
      : errorMessage(error, 'AI 해설을 생성하지 못했습니다. 다시 시도해주세요.')
  } finally {
    if (explanationRequest === request) isExplaining.value = false
  }
}

onBeforeUnmount(() => {
  queryRequest?.abort()
  explanationRequest?.abort()
})
</script>

<template>
  <div class="space-y-4">
    <section class="rounded-lg border border-gray-200 bg-white p-5">
      <h2 class="text-base font-semibold text-gray-900">아파트 매매 실거래</h2>

      <form class="mt-4 flex flex-wrap items-end gap-3" @submit.prevent="loadSummary">
        <template v-if="!useDirectCode">
          <div class="min-w-0 flex-[1_1_9rem]">
            <label for="real-estate-sido" class="mb-1 block text-sm font-medium text-gray-700">
              시도
            </label>
            <select
              id="real-estate-sido"
              v-model="selectedSido"
              :disabled="isLoading"
              class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
              @change="selectSido"
            >
              <option value="">시도 선택</option>
              <option v-for="sido in sidoOptions" :key="sido" :value="sido">{{ sido }}</option>
            </select>
          </div>
          <div class="min-w-0 flex-[1_1_9rem]">
            <label for="real-estate-sigungu" class="mb-1 block text-sm font-medium text-gray-700">
              시군구
            </label>
            <select
              id="real-estate-sigungu"
              v-model="filters.sggCd"
              :disabled="isLoading || !selectedSido"
              class="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500 disabled:bg-gray-50"
            >
              <option value="">{{ selectedSido ? '시군구 선택' : '시도를 먼저 선택' }}</option>
              <option v-for="region in sigunguOptions" :key="region.sggCd" :value="region.sggCd">
                {{ region.sigungu }}
              </option>
            </select>
          </div>
        </template>
        <div v-else class="min-w-0 flex-[1_1_9rem]">
          <label for="real-estate-sgg-cd" class="mb-1 block text-sm font-medium text-gray-700">
            시군구 코드
          </label>
          <input
            id="real-estate-sgg-cd"
            v-model.trim="filters.sggCd"
            type="text"
            inputmode="numeric"
            maxlength="5"
            placeholder="예: 11680"
            :disabled="isLoading"
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
          />
        </div>
        <div class="min-w-0 flex-[1_1_9rem]">
          <label for="real-estate-start-month" class="mb-1 block text-sm font-medium text-gray-700">
            시작 계약월
          </label>
          <VueDatePicker
            v-model="filters.startMonth"
            month-picker
            auto-apply
            model-type="yyyy-MM"
            :locale="ko"
            :formats="monthFormats"
            :input-attrs="{ id: 'real-estate-start-month' }"
            :aria-labels="{ ...monthPickerLabels, input: '시작 계약월' }"
            :disabled="isLoading"
          />
        </div>
        <div class="min-w-0 flex-[1_1_9rem]">
          <label for="real-estate-end-month" class="mb-1 block text-sm font-medium text-gray-700">
            종료 계약월
          </label>
          <VueDatePicker
            v-model="filters.endMonth"
            month-picker
            auto-apply
            model-type="yyyy-MM"
            :locale="ko"
            :formats="monthFormats"
            :input-attrs="{ id: 'real-estate-end-month' }"
            :aria-labels="{ ...monthPickerLabels, input: '종료 계약월' }"
            :disabled="isLoading"
          />
        </div>
        <button
          type="submit"
          :disabled="isLoading"
          class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
        >
          {{ isLoading ? '조회 중…' : '조회' }}
        </button>
      </form>
      <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
        <span>{{ useDirectCode ? '법정동 시군구 코드 5자리 · 최대 24개월' : '최대 24개월' }}</span>
        <button
          type="button"
          :disabled="isLoading"
          class="font-medium text-gray-700 underline underline-offset-2 disabled:opacity-50"
          @click="toggleCodeMode"
        >
          {{ useDirectCode ? '지역명으로 선택' : '코드로 조회' }}
        </button>
      </div>
    </section>

    <p
      v-if="queryError"
      role="alert"
      class="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {{ queryError }}
    </p>
    <p v-else-if="isLoading" role="status" class="px-1 py-3 text-sm text-gray-600">
      월별 실거래를 집계하고 있습니다.
    </p>
    <p v-else-if="!summary" class="px-1 py-3 text-sm text-gray-600">
      지역과 계약월을 지정한 뒤 조회하세요.
    </p>

    <template v-if="summary">
      <section class="space-y-3" aria-labelledby="real-estate-results-title">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="real-estate-results-title" class="text-base font-semibold text-gray-900">
            월별 실거래
          </h2>
          <p class="text-sm text-gray-600">
            {{ formatRegion(summary.filters.sggCd) }} · {{ summary.filters.startMonth }} ~
            {{ summary.filters.endMonth }}
          </p>
        </div>

        <p v-if="!hasConfirmedMonths" role="status" class="text-sm text-gray-600">
          선택한 기간에 적재된 데이터가 없습니다.
        </p>
        <RealEstateMonthlyCharts v-else :months="summary.months" />

        <div class="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table class="w-full whitespace-nowrap text-sm tabular-nums">
            <caption class="px-4 py-3 text-left font-semibold text-gray-900">
              월별 집계 근거
            </caption>
            <thead class="bg-gray-50 text-xs text-gray-600">
              <tr>
                <th scope="col" class="px-4 py-2 text-left">계약월</th>
                <th scope="col" class="px-4 py-2 text-right">거래 건수</th>
                <th scope="col" class="px-4 py-2 text-right">전월 대비 (건)</th>
                <th scope="col" class="px-4 py-2 text-right">가격 중앙값 (만원/㎡)</th>
                <th scope="col" class="px-4 py-2 text-right">전월 대비 (만원/㎡)</th>
                <th scope="col" class="px-4 py-2 text-right">가격 표본</th>
                <th scope="col" class="px-4 py-2 text-left">마지막 적재일시</th>
                <th scope="col" class="px-4 py-2 text-left">상태</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 text-gray-700">
              <tr v-for="month in summary.months" :key="month.contractMonth">
                <th scope="row" class="px-4 py-2 text-left font-medium">
                  {{ month.contractMonth.slice(0, 7) }}
                </th>
                <td class="px-4 py-2 text-right">{{ formatValue(month.tradeCount) }}</td>
                <td class="px-4 py-2 text-right">{{ formatChange(month.tradeCountChange) }}</td>
                <td class="px-4 py-2 text-right">
                  {{ formatValue(month.medianPricePerSquareMeter) }}
                </td>
                <td class="px-4 py-2 text-right">{{ formatChange(month.medianPriceChange) }}</td>
                <td class="px-4 py-2 text-right">{{ formatValue(month.priceSampleCount) }}</td>
                <td class="px-4 py-2">{{ formatLoadedAt(month.loadedAt) }}</td>
                <td class="space-x-2 px-4 py-2">
                  <span v-if="month.tradeCount == null" class="text-gray-500">데이터 미확인</span>
                  <template v-else>
                    <span v-if="month.provisional" class="text-amber-800">잠정</span>
                    <span
                      v-if="month.priceSampleCount > 0 && month.priceSampleCount < 10"
                      class="text-amber-800"
                    >
                      가격 소표본
                    </span>
                    <span v-else-if="!month.provisional" class="text-gray-500">—</span>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="authStore.isAdmin" class="rounded-lg border border-gray-200 bg-white p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-base font-semibold text-gray-900">AI 해설</h2>
          <button
            v-if="hasConfirmedMonths"
            type="button"
            :disabled="!canExplain"
            class="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
            @click="generateExplanation"
          >
            {{ isExplaining ? '생성 중…' : explanationError ? '해설 다시 시도' : '해설 생성' }}
          </button>
        </div>
        <p v-if="explanationError" role="alert" class="mt-3 text-sm text-red-700">
          {{ explanationError }}
        </p>
        <p v-else-if="isExplaining" role="status" class="mt-3 text-sm text-gray-600">
          월별 집계로 해설을 생성하고 있습니다.
        </p>
        <p v-else-if="hasPendingFilters" class="mt-3 text-sm text-gray-600">
          변경한 조건으로 조회한 뒤 해설을 생성할 수 있습니다.
        </p>
        <template v-else-if="explanation">
          <p class="mt-3 whitespace-pre-wrap break-words text-sm text-gray-800">
            {{ explanation.answer }}
          </p>
          <p class="mt-2 text-xs text-gray-500">{{ explanation.model }}</p>
        </template>
        <p v-else class="mt-3 text-sm text-gray-600">
          {{
            hasConfirmedMonths
              ? '현재 조회 결과로 해설을 생성합니다.'
              : '해설을 생성할 데이터가 없습니다.'
          }}
        </p>
      </section>
    </template>
  </div>
</template>
