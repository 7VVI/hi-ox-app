<script setup lang="ts">
import SvgIcon from '@/components/SvgIcon.vue'
import type { Attachment } from '@/types'

defineProps<{ item: Attachment }>()
</script>

<template>
  <a class="dcard" :href="item.url" download target="_blank" rel="noopener noreferrer">
    <span class="dcard-icon">
      <SvgIcon name="file" :width="16" :height="16" color="#3268ff" />
    </span>
    <span class="dcard-info">
      <span class="dcard-title">{{ item.title }}</span>
      <span class="dcard-sub">
        {{ item.assetRef }}<template v-if="item.meta?.size"> · {{ item.meta.size }}</template>
      </span>
    </span>
    <span class="dcard-cta">下载</span>
  </a>
</template>

<style scoped>
.dcard {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  max-width: 340px;
  padding: 10px 14px;
  border: 1px solid rgb(199 196 216 / 30%);
  border-radius: var(--radius-md);
  background: var(--bg-white);
  box-shadow: 0 1px 2px 0 rgb(0 0 0 / 5%);
  color: inherit;
  text-decoration: none;
  transition: background 0.15s;
}

.dcard:hover {
  background: var(--bg-preset-card);
}

.dcard-icon {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
  background: var(--icon-blue-bg);
}

.dcard-ico-img {
  width: 16px;
  height: 16px;
  filter: hue-rotate(210deg) saturate(3);
}

.dcard-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.dcard-title {
  overflow: hidden;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.dcard-sub {
  margin-top: 2px;
  color: var(--text-secondary);
  font-size: 11px;
}

.dcard-cta {
  flex-shrink: 0;
  padding: 5px 12px;
  border-radius: var(--radius-sm);
  background: var(--primary);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}
</style>
