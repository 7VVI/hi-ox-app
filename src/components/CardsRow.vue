<script setup>
import ProductCard from './ProductCard.vue'
import DocCard from './DocCard.vue'

defineProps({
  attachments: { type: Array, required: true },
  citations: { type: Array, default: null }
})
</script>

<template>
  <div v-if="attachments.length || citations?.length" class="mt-3 space-y-2.5">
    <!-- 产品卡片行 -->
    <div v-if="attachments.some(a => a.kind === 'PRODUCT_CARD')" class="flex gap-2.5 overflow-x-auto scrollbar-none pb-1">
      <ProductCard v-for="a in attachments.filter(a => a.kind === 'PRODUCT_CARD')"
                   :key="a.assetRef" :item="a" />
    </div>

    <!-- 文档下载列表 -->
    <div v-if="attachments.some(a => a.kind === 'DOCUMENT')"
         class="grid sm:grid-cols-2 gap-2">
      <DocCard v-for="a in attachments.filter(a => a.kind === 'DOCUMENT')"
               :key="a.assetRef" :item="a" />
    </div>

    <!-- 引用溯源 -->
    <details v-if="citations && citations.length"
             class="rounded-xl bg-card border border-line px-3 py-2.5">
      <summary class="cursor-pointer select-none text-[11.5px] font-black text-muted">
        📚 知识来源（{{ citations.length }}）
      </summary>
      <ol class="mt-2 space-y-1.5 list-decimal pl-4">
        <li v-for="r in citations" :key="r.refIndex" class="text-[11.5px] text-muted leading-relaxed">
          《{{ r.title }}》<span v-if="r.page"> 第{{ r.page }}页</span>
          <blockquote v-if="r.snippet"
                      class="mt-0.5 pl-2 border-l-2 border-slate-200 text-[11px] text-slate-400">
            {{ r.snippet }}
          </blockquote>
        </li>
      </ol>
    </details>
  </div>
</template>
