<script setup>
import { computed } from 'vue'

const MAX_VISIBLE_PAGES = 5

const props = defineProps({
  currentPage: { type: Number, required: true },
  totalPages: { type: Number, required: true },
  // 상세 영역처럼 좁은 곳에서는 작은 버튼을 사용한다.
  small: { type: Boolean, default: false },
  // 조회 중에는 모든 버튼을 막는다.
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['change'])

// 현재 페이지를 가운데에 두고 최대 5개의 페이지 번호를 표시한다.
const visiblePages = computed(() => {
  let startPage = Math.max(props.currentPage - Math.floor(MAX_VISIBLE_PAGES / 2), 1)
  let endPage = startPage + MAX_VISIBLE_PAGES - 1

  if (endPage > props.totalPages) {
    endPage = props.totalPages
    startPage = Math.max(endPage - MAX_VISIBLE_PAGES + 1, 1)
  }

  const pages = []

  for (let page = startPage; page <= endPage; page++) {
    pages.push(page)
  }

  return pages
})

// 모든 페이지 번호가 이미 보이면 처음과 마지막 버튼은 표시하지 않는다. 휴대폰에서는 폭이 좁아 숨긴다.
const showEdgeButtons = computed(() => props.totalPages > MAX_VISIBLE_PAGES)

const sizeClass = computed(() => (props.small ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'))
</script>

<template>
  <nav
    aria-label="페이지 이동"
    class="flex flex-wrap items-center justify-center"
    :class="small ? 'gap-1' : 'gap-2'"
  >
    <button
      v-if="showEdgeButtons"
      type="button"
      :disabled="disabled || currentPage <= 1"
      class="hidden rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 sm:block"
      :class="sizeClass"
      @click="emit('change', 1)"
    >
      처음
    </button>

    <button
      type="button"
      :disabled="disabled || currentPage <= 1"
      class="rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
      :class="sizeClass"
      @click="emit('change', currentPage - 1)"
    >
      이전
    </button>

    <button
      v-for="page in visiblePages"
      :key="page"
      type="button"
      :disabled="disabled"
      :aria-current="currentPage === page ? 'page' : undefined"
      class="rounded-md border disabled:cursor-not-allowed disabled:opacity-40"
      :class="[
        sizeClass,
        small ? 'min-w-8' : 'min-w-9',
        currentPage === page
          ? 'border-gray-900 bg-gray-900 text-white'
          : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50',
      ]"
      @click="emit('change', page)"
    >
      {{ page }}
    </button>

    <button
      type="button"
      :disabled="disabled || currentPage >= totalPages"
      class="rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
      :class="sizeClass"
      @click="emit('change', currentPage + 1)"
    >
      다음
    </button>

    <button
      v-if="showEdgeButtons"
      type="button"
      :disabled="disabled || currentPage >= totalPages"
      class="hidden rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 sm:block"
      :class="sizeClass"
      @click="emit('change', totalPages)"
    >
      마지막
    </button>
  </nav>
</template>
