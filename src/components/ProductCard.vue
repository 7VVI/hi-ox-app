<script setup lang="ts">
import type { Attachment } from '@/types'

defineProps<{ item: Attachment }>()

const PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 72"><rect width="120" height="72" fill="#f6f8ff"/><text x="60" y="46" text-anchor="middle" font-size="24">🛰️</text></svg>'
  )

function onImgError(e: Event): void {
  ;(e.target as HTMLImageElement).src = PLACEHOLDER
}
</script>

<template>
  <a class="pcard" :href="item.meta?.detailUrl || item.url" target="_blank" rel="noopener noreferrer">
    <img :src="item.url" alt="" loading="lazy" @error="onImgError" />
    <div class="pcard-body">
      <div class="pcard-title">{{ item.title }}</div>
      <div class="pcard-specs">
        <span v-for="(v, k) in item.meta?.specs || {}" :key="k" class="pcard-spec">
          {{ k }} {{ v }}
        </span>
      </div>
    </div>
    <div class="pcard-cta">查看详情 ›</div>
  </a>
</template>

<style scoped>
.pcard {
  display: block;
  flex-shrink: 0;
  width: 180px;
  overflow: hidden;
  border: 1px solid rgb(199 196 216 / 30%);
  border-radius: var(--radius-md);
  background: var(--bg-white);
  box-shadow: 0 1px 2px 0 rgb(0 0 0 / 5%);
  text-decoration: none;
  transition: background 0.15s;
}

.pcard:hover {
  background: var(--bg-preset-card);
}

.pcard img {
  width: 100%;
  height: 88px;
  object-fit: contain;
  background: var(--bg-preset-card);
}

.pcard-body {
  padding: 8px 10px 6px;
}

.pcard-title {
  color: var(--text-primary);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
}

.pcard-specs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.pcard-spec {
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--bg-chat-dark);
  color: var(--text-secondary);
  font-size: 10.5px;
}

.pcard-cta {
  padding: 7px 0;
  border-top: 1px solid var(--border-light);
  color: var(--primary);
  font-size: 12px;
  font-weight: 600;
  text-align: center;
}
</style>
