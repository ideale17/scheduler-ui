<script setup>
import { computed } from 'vue'

const props = defineProps({
  months: { type: Array, required: true },
})

const formatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 })
const bounds = { left: 65, right: 542, top: 20, bottom: 142 }
const width = bounds.right - bounds.left

const charts = computed(() => {
  const step = width / Math.max(1, props.months.length)
  const tickStep = Math.ceil(props.months.length / 8)

  return [
    { key: 'tradeCount', title: '거래 건수', unit: '건' },
    { key: 'medianPricePerSquareMeter', title: '㎡당 거래가격 중앙값', unit: '만원/㎡' },
  ].map((chart) => {
    const isPrice = chart.key === 'medianPricePerSquareMeter'
    const values = props.months.map((month) => month[chart.key]).filter((value) => value != null)
    const maximum = Math.max(...values, 0)
    const minimum = isPrice && values.length ? Math.floor(Math.min(...values) * 0.95) : 0
    const scale = isPrice
      ? Math.max(1, Math.ceil((maximum * 1.05 - minimum) / 3))
      : Math.max(1, Math.ceil(maximum / 3))
    const y = (value) =>
      bounds.bottom - ((value - minimum) / (scale * 3)) * (bounds.bottom - bounds.top)

    const points = props.months.map((month, index) => {
      const value = month[chart.key]
      return {
        month: month.contractMonth.slice(0, 7),
        value,
        x: bounds.left + (index + 0.5) * step,
        y: value == null ? null : y(value),
        showLabel: index % tickStep === 0,
        provisional: month.provisional,
        smallSample: isPrice && value != null && month.priceSampleCount < 10,
      }
    })

    const segments = []
    if (isPrice) {
      for (let i = 1; i < points.length; i++) {
        const previous = points[i - 1]
        const current = points[i]
        const comparable = [previous, current].every(
          (point) => point.value != null && !point.provisional && !point.smallSample,
        )
        if (comparable) segments.push({ previous, current })
      }
    }

    const ticks = Array.from({ length: 4 }, (_, index) => minimum + index * scale)
    return {
      ...chart,
      isPrice,
      points,
      segments,
      ticks: ticks.map((value) => ({ value, y: y(value) })),
      barWidth: Math.min(step * 0.55, 38),
      hasValues: values.length > 0,
    }
  })
})
</script>

<template>
  <div>
    <div class="grid gap-4 xl:grid-cols-2">
      <section
        v-for="chart in charts"
        :key="chart.key"
        class="min-w-0 rounded-lg border border-gray-200 bg-white p-4"
      >
        <h3 class="text-sm font-semibold text-gray-900">
          {{ chart.title }}
          <span class="font-normal text-gray-500">({{ chart.unit }})</span>
        </h3>
        <div v-if="chart.hasValues" class="mt-2 overflow-x-auto">
          <svg
            viewBox="0 0 560 170"
            class="block w-full min-w-[360px]"
            role="img"
            :aria-label="
              chart.title + ' 월별 차트. 정확한 값은 월별 집계표에서 확인할 수 있습니다.'
            "
          >
            <g v-for="tick in chart.ticks" :key="tick.value">
              <line
                :x1="bounds.left"
                :x2="bounds.right"
                :y1="tick.y"
                :y2="tick.y"
                class="stroke-gray-200"
              />
              <text
                :x="bounds.left - 8"
                :y="tick.y + 4"
                text-anchor="end"
                class="fill-gray-600 text-[13px]"
              >
                {{ formatter.format(tick.value) }}
              </text>
            </g>
            <line
              v-for="{ previous, current } in chart.segments"
              :key="current.month"
              :x1="previous.x"
              :y1="previous.y"
              :x2="current.x"
              :y2="current.y"
              stroke-width="2"
              class="stroke-slate-700"
            />
            <g v-for="point in chart.points" :key="point.month">
              <template v-if="point.value != null">
                <title>{{ point.month }} {{ formatter.format(point.value) }}{{ chart.unit }}</title>
                <rect
                  v-if="!chart.isPrice && point.value > 0"
                  :x="point.x - chart.barWidth / 2"
                  :y="point.y"
                  :width="chart.barWidth"
                  :height="bounds.bottom - point.y"
                  rx="2"
                  :class="point.provisional ? 'fill-amber-400' : 'fill-slate-600'"
                />
                <circle
                  v-else
                  :cx="point.x"
                  :cy="point.y"
                  :r="point.smallSample ? 5 : 4"
                  :class="
                    point.provisional
                      ? 'fill-amber-400'
                      : point.smallSample
                        ? 'fill-white stroke-slate-700 stroke-2'
                        : 'fill-slate-700'
                  "
                />
              </template>
              <text
                v-if="point.showLabel"
                :x="point.x"
                y="162"
                text-anchor="middle"
                class="fill-gray-600 text-[13px]"
              >
                {{ point.month.slice(2).replace('-', '.') }}
              </text>
            </g>
          </svg>
        </div>
        <p v-else class="mt-5 text-sm text-gray-500">표시할 수치가 없습니다.</p>
      </section>
    </div>
    <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
      <span><span class="text-amber-700" aria-hidden="true">■</span> 잠정</span>
      <span><span aria-hidden="true">○</span> 가격 소표본</span>
    </div>
  </div>
</template>
