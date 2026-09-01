<script setup lang="ts">
import { computed } from 'vue'
import { renderMarkdown } from '@/utils/markdown'
import type { ChatMessage } from '@/types'
import ProductCard from '@/components/ProductCard.vue'
import DocCard from '@/components/DocCard.vue'
import ClarifyCard from '@/components/ClarifyCard.vue'
import SvgIcon from '@/components/SvgIcon.vue'

const props = defineProps<{
  message: ChatMessage
}>()

const emit = defineEmits<{
  clarify: [optionId: string]
  feedback: [rating: 'good' | 'bad']
  copy: [text: string]
  regenerate: [messageId: string]
}>()

const TOOL_LABEL: Record<string, string> = {
  knowledge_search: '知识检索',
  product_catalog: '产品目录',
  document_delivery: '文档检索',
  web_search: '联网搜索',
  ask_clarify: '澄清',
  transfer_human: '转人工',
  create_ticket: '建工单',
}

const mdHtml = computed(() => {
  if (!props.message.text) return ''
  let html = renderMarkdown(props.message.text)
  // 富媒体占位符【产品:P102】→ 标签（卡片由 attachment 事件独立渲染）
  html = html.replace(/【[^】]*】/g, (m: string) => `<span class="ph-tag">${m}</span>`)
  if (props.message.isStreaming) {
    html += '<span class="typing-cursor"></span>'
  }
  return html
})

function plainText(): string {
  const m = props.message
  const refs = m.citations?.map(c => `《${c.title}》`).join(' ') || ''
  return m.text + (refs ? `\n来源：${refs}` : '')
}
</script>

<template>
  <!-- 用户气泡 -->
  <div v-if="message.role === 'user'" class="user-row">
    <div class="msg-bubble">{{ message.text }}</div>
  </div>

  <!-- AI 消息 -->
  <div v-else class="ai-column msg-animate">
    <!-- 工具链 chips -->
    <div v-if="message.tools.length" class="tool-chips">
      <span v-for="(t, i) in message.tools" :key="i" class="tool-chip" :class="{ fail: t.state === 'failed' }">
        {{ TOOL_LABEL[t.tool] || t.tool }}
        <template v-if="t.state === 'started'">…</template>
        <template v-else-if="t.durationMs != null">· {{ t.durationMs }}ms</template>
      </span>
    </div>

    <!-- 等待首包：三点 -->
    <div v-if="message.toolStatus === 'waiting' && !message.text" class="loading-content">
      <div class="loading-dots">
        <div class="dot" />
        <div class="dot" />
        <div class="dot" />
      </div>
    </div>

    <!-- 工具执行中：正在检索 -->
    <div v-else-if="message.toolStatus === 'searching' && !message.text" class="loading-content searching">
      <span class="searching-text">正在检索</span>
      <div class="searching-dots">
        <span /><span /><span />
      </div>
    </div>

    <!-- 正文 -->
    <div v-if="message.text" class="ai-content markdown-body" v-html="mdHtml" />

    <!-- 富媒体卡片 -->
    <div v-if="message.attachments.length" class="cards-block">
      <div v-if="message.attachments.some(a => a.kind === 'PRODUCT_CARD')" class="cards-row">
        <ProductCard
          v-for="a in message.attachments.filter(a => a.kind === 'PRODUCT_CARD')"
          :key="a.assetRef"
          :item="a"
        />
      </div>
      <div v-if="message.attachments.some(a => a.kind === 'DOCUMENT')" class="doc-list">
        <DocCard
          v-for="a in message.attachments.filter(a => a.kind === 'DOCUMENT')"
          :key="a.assetRef"
          :item="a"
        />
      </div>
    </div>

    <!-- 引用溯源 -->
    <details v-if="message.citations?.length" class="cite-block">
      <summary>📚 知识来源（{{ message.citations.length }}）</summary>
      <ol>
        <li v-for="r in message.citations" :key="r.refIndex">
          《{{ r.title }}》<span v-if="r.page"> 第{{ r.page }}页</span>
          <blockquote v-if="r.snippet">{{ r.snippet }}</blockquote>
        </li>
      </ol>
    </details>

    <!-- 澄清 -->
    <ClarifyCard
      v-if="message.clarify"
      :clarify="message.clarify"
      @choose="id => emit('clarify', id)"
    />

    <!-- 降级 / 错误 -->
    <div v-if="message.degraded" class="state-banner warn">
      <img src="@/assets/icons/warn.svg" alt="" class="banner-ico" />
      {{ message.degraded.tip }}
    </div>
    <div v-if="message.error" class="state-banner err">❌ {{ message.error }}</div>

    <!-- 操作条（纯图标单色；顺序：复制 → 点赞 → 点踩 → 重新生成） -->
    <div v-if="!message.isStreaming" class="msg-actions">
      <button class="action-icon" title="复制" aria-label="复制" @click="emit('copy', plainText())">
        <SvgIcon name="copy" :width="16" :height="16" color="#555" />
      </button>
      <button class="action-icon" title="有帮助" aria-label="有帮助" @click="emit('feedback', 'good')">
        <SvgIcon name="thumb-up" :width="16" :height="16" color="#555" />
      </button>
      <button class="action-icon" title="没帮助" aria-label="没帮助" @click="emit('feedback', 'bad')">
        <SvgIcon name="thumb-down" :width="16" :height="16" color="#555" />
      </button>
      <button class="action-icon" title="重新生成回答" aria-label="重新生成回答" @click="emit('regenerate', props.message.id)">
        <SvgIcon name="refresh" :width="16" :height="16" color="#555" />
      </button>
    </div>
  </div>
</template>

<style scoped>
/* ===== 用户气泡 ===== */
.user-row {
  display: flex;
  justify-content: flex-end;
}

.msg-bubble {
  max-width: 80%;
  margin-bottom: 12px;
  padding: 12px 16px;
  border-radius: var(--radius-sm);
  background: #f3f3f3;
  color: var(--text-primary);
  font-size: 14px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  animation: msgIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}

/* ===== AI 消息 ===== */
.ai-column {
  width: 100%;
  margin-bottom: 12px;
  animation: msgIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}

.ai-content {
  margin: 4px 0 8px;
}

.tool-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
}

.tool-chip {
  padding: 3px 10px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-full);
  background: #fff;
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.tool-chip.fail {
  border-color: rgb(220 38 38 / 30%);
  background: rgb(220 38 38 / 6%);
  color: var(--danger);
}

/* 等待/检索状态 */
.loading-content {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 4px 0 8px;
}

.loading-dots {
  display: flex;
  gap: 4px;
}

.loading-dots .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #b8bfc9;
  animation: typing 1s infinite;
}

.loading-dots .dot:nth-child(2) {
  animation-delay: 0.2s;
}

.loading-dots .dot:nth-child(3) {
  animation-delay: 0.4s;
}

.searching-text {
  color: var(--text-secondary);
  font-size: 13px;
}

.searching-dots {
  display: inline-flex;
  gap: 3px;
}

.searching-dots span {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--primary);
  animation: typing 1s infinite;
}

.searching-dots span:nth-child(2) {
  animation-delay: 0.15s;
}

.searching-dots span:nth-child(3) {
  animation-delay: 0.3s;
}

/* 卡片与引用 */
.cards-block {
  margin: 8px 0;
}

.cards-row {
  display: flex;
  gap: 10px;
  margin-bottom: 10px;
  overflow-x: auto;
  scrollbar-width: none;
}

.cards-row::-webkit-scrollbar {
  display: none;
}

.doc-list {
  display: grid;
  gap: 8px;
  margin-bottom: 10px;
}

.cite-block {
  margin: 6px 0 8px;
  padding: 8px 12px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  background: var(--bg-chat-dark);
  color: var(--text-secondary);
  font-size: 12px;
}

.cite-block summary {
  font-weight: 600;
  cursor: pointer;
  user-select: none;
}

.cite-block ol {
  margin: 6px 0 0;
  padding-left: 18px;
}

.cite-block blockquote {
  margin-top: 2px;
  padding-left: 8px;
  border-left: 2px solid var(--border-normal);
  color: var(--text-hint);
  font-size: 11px;
}

/* 状态横幅 */
.state-banner {
  display: flex;
  gap: 6px;
  align-items: center;
  margin: 6px 0;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  font-size: 12.5px;
}

.state-banner.warn {
  background: rgb(249 171 0 / 10%);
  color: #8a6100;
}

.state-banner.err {
  background: rgb(220 38 38 / 8%);
  color: var(--danger);
}

.banner-ico {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}

/* 操作条（纯图标） */
.msg-actions {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-top: 2px;
}

.action-icon {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  transition: background 0.15s;
}

.action-icon:hover {
  background: var(--bg-chat-dark);
}

@media (width >= 1024px) {
  .msg-bubble {
    max-width: 68%;
    padding: 14px 18px;
    font-size: 15px;
    line-height: 1.6;
  }

  .ai-content {
    margin: 6px 0 10px;
    font-size: 15px;
  }

  .ai-column {
    margin-bottom: 16px;
  }
}
</style>
