<script setup lang="ts">
import { computed, ref } from 'vue'
import { renderMarkdown } from '@/utils/markdown'
import type { Attachment, ChatMessage, ClarifyAnswer } from '@/types'
import ProductCard from '@/components/ProductCard.vue'
import DocCard from '@/components/DocCard.vue'
import ClarifyCard from '@/components/ClarifyCard.vue'
import SvgIcon from '@/components/SvgIcon.vue'

const props = defineProps<{
  message: ChatMessage
  /** 是否为会话中最后一条消息（重新生成按钮只挂在最后一条上） */
  isLast?: boolean
}>()

const emit = defineEmits<{
  clarify: [answer: ClarifyAnswer, message: ChatMessage]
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

/**
 * 豆包式状态卡：仅工具执行中显示「正在X」。
 * 工具一结束即由下方常驻汇总行接管（与最终显示效果一致，无卡片背景）。
 */
const activeTool = computed<string | null>(() => {
  if (!props.message.isStreaming) return null
  const events = props.message.tools
  const last = events[events.length - 1]
  return last && last.state === 'started' ? TOOL_LABEL[last.tool] || last.tool : null
})

/** 已结束的工具调用（供汇总展开明细） */
const finishedTools = computed(() => props.message.tools.filter(t => t.state !== 'started'))

/** 汇总文案：去重后的工具名，如「联网搜索 · 知识检索 · 产品目录」 */
const toolSummary = computed(() => {
  const seen: string[] = []
  for (const t of props.message.tools) {
    const label = TOOL_LABEL[t.tool] || t.tool
    if (!seen.includes(label)) seen.push(label)
  }
  return seen.join(' · ')
})

const summaryExpanded = ref(false)

/** 反馈：已确认（feedback 置位）或轮次序号缺失（旧消息/降级轮）后锁定，不可再次反馈 */
const feedbackLocked = computed(() => !props.message.turnSeq || !!props.message.feedback)
/** 选中态：实心图标 + 浅灰圆角底（颜色与其他图标一致的深灰） */
const ratedGood = computed(() => props.message.feedback === 'good')
const ratedBad = computed(() => props.message.feedback === 'bad')

/** 工具已结束但结果文本还没开始输出：汇总行尾显示加载点，文本开始后变为 › */
const summaryLoading = computed(() => props.message.isStreaming && !props.message.text)

/**
 * 正文可见文本：澄清轮的助手正文就是澄清问题本身（后端会先把问题作为 delta.text 下发），
 * 该问题统一由澄清卡片在框内展示，正文不再重复渲染同一句；非澄清消息原样返回。
 */
const visibleText = computed(() => {
  const text = props.message.text || ''
  const question = props.message.clarify?.question
  return question && text.trim() === question.trim() ? '' : text
})

/** 有序内容块：按附件推送位置切分文本，保持后端响应顺序（文字→卡片→文字…） */
interface ContentBlock {
  kind: 'text' | 'cards'
  text: string
  items: Attachment[]
}

const contentBlocks = computed<ContentBlock[]>(() => {
  const text = visibleText.value
  const blocks: ContentBlock[] = []
  const atts = props.message.attachments
    .map((a, i) => ({ a, at: a.at ?? Number.MAX_SAFE_INTEGER, i }))
    .sort((x, y) => x.at - y.at || x.i - y.i)
  let cursor = 0
  for (const { a, at } of atts) {
    const pos = Math.min(at, text.length)
    if (pos > cursor) blocks.push({ kind: 'text', text: text.slice(cursor, pos), items: [] })
    const last = blocks[blocks.length - 1]
    // 同一位置推送的多张卡片合入同组（保持产品卡横排）
    if (last && last.kind === 'cards') last.items.push(a)
    else blocks.push({ kind: 'cards', text: '', items: [a] })
    cursor = Math.max(cursor, pos)
  }
  if (cursor < text.length || blocks.length === 0) {
    blocks.push({ kind: 'text', text: text.slice(cursor), items: [] })
  }
  return blocks
})

const lastTextIdx = computed(() => {
  let idx = -1
  contentBlocks.value.forEach((b, i) => {
    if (b.kind === 'text' && b.text) idx = i
  })
  return idx
})

function renderSegment(seg: string, isLastText: boolean): string {
  let html = renderMarkdown(seg)
  // 富媒体占位符【产品:P102】→ 标签（卡片由 attachment 事件按位置独立渲染）
  html = html.replace(/【[^】]*】/g, (m: string) => `<span class="ph-tag">${m}</span>`)
  if (props.message.isStreaming && isLastText) {
    html = appendCursor(html)
  }
  return html
}

/** 光标插进最后一个块级元素内部、紧跟文字（吞掉尾随 <br>），避免光标独占下一行 */
function appendCursor(html: string): string {
  const CURSOR = '<span class="typing-cursor"></span>'
  const blockTail = html.match(/((?:<br\s*\/?>)*)(\s*)(<\/(?:p|li|h[1-6]|blockquote|td|pre)>)\s*$/)
  if (blockTail && blockTail.index != null) {
    const at = blockTail.index
    return html.slice(0, at) + CURSOR + html.slice(at)
  }
  // 列表/表格收尾：光标要进到最后一个单元格内部（放外面会被浏览器另起一行）
  if (/<\/(ul|ol)>\s*$/.test(html)) {
    const li = html.lastIndexOf('</li>')
    if (li >= 0) {
      return html.slice(0, li) + CURSOR + html.slice(li)
    }
  }
  if (/<\/table>\s*$/.test(html)) {
    const td = html.lastIndexOf('</td>')
    if (td >= 0) {
      return html.slice(0, td) + CURSOR + html.slice(td)
    }
  }
  return html + CURSOR
}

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
    <!-- 等待首包：三点 -->
    <div v-if="message.toolStatus === 'waiting' && !message.text" class="loading-content">
      <div class="loading-dots">
        <div class="dot" />
        <div class="dot" />
        <div class="dot" />
      </div>
    </div>

    <!-- 工具调用状态卡：仅进行中显示「正在X」，结束即切换为常驻汇总行 -->
    <div v-else-if="activeTool" class="tool-status">
      <span class="tool-status-text">正在{{ activeTool }}</span>
      <span class="tool-status-dots"><span /><span /><span /></span>
    </div>

    <!-- 工具调用汇总（豆包式常驻小字，点击展开每次调用耗时）；
     文本未开始输出时尾部为加载点，文本开始后变为 › -->
    <div
      v-if="!activeTool && message.tools.length"
      class="tool-summary"
      @click="summaryExpanded = !summaryExpanded"
    >
      <span>{{ toolSummary }}</span>
      <span v-if="summaryLoading" class="tool-status-dots"><span /><span /><span /></span>
      <span v-else class="tool-summary-arrow" :class="{ open: summaryExpanded }">›</span>
    </div>
    <div v-if="summaryExpanded && finishedTools.length" class="tool-detail">
      <div v-for="(t, i) in finishedTools" :key="i" class="tool-detail-item">
        {{ TOOL_LABEL[t.tool] || t.tool }}<template v-if="t.durationMs != null"> · {{ t.durationMs }}ms</template><template v-else-if="t.state === 'failed'"> · 失败</template>
      </div>
    </div>

    <!-- 正文 + 富媒体卡片：按后端响应顺序交错渲染 -->
    <template v-for="(b, bi) in contentBlocks" :key="bi">
      <div
        v-if="b.kind === 'text' && b.text"
        class="ai-content markdown-body"
        v-html="renderSegment(b.text, bi === lastTextIdx)"
      />
      <div v-else-if="b.kind === 'cards' && b.items.length" class="cards-block">
        <div v-if="b.items.some(a => a.kind === 'PRODUCT_CARD')" class="cards-row">
          <ProductCard
            v-for="a in b.items.filter(a => a.kind === 'PRODUCT_CARD')"
            :key="a.assetRef"
            :item="a"
          />
        </div>
        <div v-if="b.items.some(a => a.kind === 'DOCUMENT')" class="doc-list">
          <DocCard v-for="a in b.items.filter(a => a.kind === 'DOCUMENT')" :key="a.assetRef" :item="a" />
        </div>
      </div>
    </template>

    <!-- 澄清 -->
    <ClarifyCard
      v-if="message.clarify"
      :clarify="message.clarify"
      @confirm="a => emit('clarify', a, props.message)"
    />

    <!-- 降级 / 错误 -->
    <div v-if="message.degraded" class="state-banner warn">
      <img src="@/assets/icons/warn.svg" alt="" class="banner-ico" />
      {{ message.degraded.tip }}
    </div>
    <div v-if="message.error" class="state-banner err">❌ {{ message.error }}</div>

    <!-- 操作条（纯图标单色；顺序：复制 → 点赞 → 点踩 → 重新生成）；澄清消息不展示。
       反馈确认后只显示被选中的那只图标（实心 + 浅灰圆角底），另一只隐藏 -->
    <div v-if="!message.isStreaming && !message.clarify" class="msg-actions">
      <button class="action-icon" title="复制" aria-label="复制" @click="emit('copy', plainText())">
        <SvgIcon name="copy" :width="16" :height="16" color="#555" />
      </button>
      <button
        v-if="!ratedBad"
        class="action-icon"
        :class="{ chosen: ratedGood }"
        title="有帮助"
        aria-label="有帮助"
        :disabled="feedbackLocked"
        @click="emit('feedback', 'good')"
      >
        <SvgIcon :name="ratedGood ? 'thumb-up-fill' : 'thumb-up'" :width="16" :height="16" color="#555" />
      </button>
      <button
        v-if="!ratedGood"
        class="action-icon"
        :class="{ chosen: ratedBad }"
        title="没帮助"
        aria-label="没帮助"
        :disabled="feedbackLocked"
        @click="emit('feedback', 'bad')"
      >
        <SvgIcon :name="ratedBad ? 'thumb-down-fill' : 'thumb-down'" :width="16" :height="16" color="#555" />
      </button>
      <button
        v-if="isLast"
        class="action-icon"
        title="重新生成回答"
        aria-label="重新生成回答"
        @click="emit('regenerate', props.message.id)"
      >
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
  margin: 0 0 8px;
}

/* 工具调用状态：与结束后的汇总行同款灰色小字（无卡片底、无蓝色加粗） */
.tool-status {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  margin: 2px 0 8px;
  color: #999;
  font-size: 12px;
  font-weight: 400;
}

.tool-status-text {
  white-space: nowrap;
}

.tool-status-dots {
  display: inline-flex;
  gap: 3px;
}

.tool-status-dots span {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #999;
  animation: typing 1s infinite;
}

.tool-status-dots span:nth-child(2) {
  animation-delay: 0.15s;
}

.tool-status-dots span:nth-child(3) {
  animation-delay: 0.3s;
}

/* 工具调用汇总：回答上方常驻小字，点击展开明细 */
.tool-summary {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  margin: 2px 0 8px;
  color: #999;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.tool-summary:hover {
  color: var(--text-secondary);
}

.tool-summary-arrow {
  display: inline-block;
  font-size: 14px;
  line-height: 1;
  transition: transform 0.15s;
}

.tool-summary-arrow.open {
  transform: rotate(90deg);
}

.tool-detail {
  margin: 0 0 8px;
  padding: 4px 10px;
  border-left: 2px solid var(--border-normal);
}

.tool-detail-item {
  color: var(--text-hint);
  font-size: 11.5px;
  line-height: 1.9;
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

/* 已确认的反馈：实心图标 + 浅灰圆角底块（参考 ChatGPT 反馈按钮样式），锁定不可再点 */
.action-icon.chosen,
.action-icon.chosen:disabled:hover {
  background: #f2f2f2;
  border-radius: 8px;
}

.action-icon:disabled {
  cursor: default;
}

.action-icon:disabled:hover {
  background: transparent;
}

@media (width >= 1024px) {
  .msg-bubble {
    max-width: 68%;
    padding: 14px 18px;
    font-size: 15px;
    line-height: 1.6;
  }

  .ai-content {
    margin: 0 0 10px;
    font-size: 15px;
  }

  .ai-column {
    margin-bottom: 16px;
  }
}
</style>
