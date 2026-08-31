<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  name: string
  class?: string | Record<string, boolean> | (string | Record<string, boolean>)[]
  width?: number | string
  height?: number | string
  color?: string
}>()

const symbolId = computed(() => `#icon-${props.name}`)

const style = computed(() => {
  const w = props.width
  const h = props.height
  const c = props.color
  const result: Record<string, string> = {}
  if (w) result.width = typeof w === 'number' ? `${w}px` : w
  if (h) result.height = typeof h === 'number' ? `${h}px` : h
  if (c) result.color = c
  return result
})
</script>

<template>
  <svg :class="['svg-icon', props.class]" :style="style" aria-hidden="true">
    <use :xlink:href="symbolId" />
  </svg>
</template>

<style scoped>
.svg-icon {
  display: inline-block;
  width: 1em;
  height: 1em;
  fill: currentcolor;
  vertical-align: middle;
}
</style>
