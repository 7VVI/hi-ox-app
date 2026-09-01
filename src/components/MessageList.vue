<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import MessageItem from '@/components/MessageItem.vue'
import type { ChatMessage } from '@/types'

const props = defineProps<{
  messages: ChatMessage[]
  isStreaming: boolean
}>()

const emit = defineEmits<{
  clarify: [optionId: string]
  feedback: [rating: 'good' | 'bad', message: ChatMessage]
  copy: [text: string]
  regenerate: [messageId: string]
}>()

/* ========== 自动滚动：发送/流式时跟随到底部；用户上翻时不打扰 ========== */
const listEl = ref<HTMLElement | null>(null)
const userScrolledUp = ref(false)
let programmaticGuard = false
let priorUserCount = 0
const NEAR_BOTTOM_PX = 80

function onChatScroll(): void {
  // 程序化滚动产生的事件（含 smooth 动画中间帧）一律忽略，
  // 否则会把“滚动到一半”误判为用户上翻，导致跟随被自己锁死
  if (programmaticGuard) return
  const el = listEl.value
  if (!el) return
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
  // 只有用户真的离开底部才标记“上翻”，回到底部立即恢复跟随
  userScrolledUp.value = !nearBottom
}

function scrollToBottom(force = false): void {
  const el = listEl.value
  if (!el) return
  if (userScrolledUp.value && !force) return
  nextTick(() => {
    programmaticGuard = true
    // 流式增量用瞬时跳转（稳稳钉在最新位置）；回合收尾用平滑动画
    el.scrollTo({
      top: el.scrollHeight,
      behavior: props.isStreaming ? 'auto' : 'smooth',
    })
    setTimeout(() => {
      programmaticGuard = false
    }, 500)
  })
}

// 消息进入/流式增量/卡片与澄清插入 → 跟随滚动（覆盖文本、附件、引用、澄清、横幅等一切撑高内容的变化）
watch(
  () =>
    props.messages
      .map(
        m =>
          [
            m.text.length,
            m.attachments.length,
            m.citations?.length ?? 0,
            m.tools.length,
            m.clarify ? 1 : 0,
            m.degraded ? 1 : 0,
            m.error ? 1 : 0,
            m.finishReason ?? '',
            m.isStreaming ? 1 : 0,
          ].join('|')
      )
      .join('#'),
  () => scrollToBottom()
)

// 用户发消息：无论当前在不在底部，都强制跳到最新消息处（发送即表达“看最新”的意图）
watch(
  () => props.messages.filter(m => m.role === 'user').length,
  n => {
    if (n > priorUserCount) {
      priorUserCount = n
      scrollToBottom(true)
    }
  }
)
</script>

<template>
  <div ref="listEl" class="chat-area" @scroll="onChatScroll">
    <!-- 消息列表 -->
    <template v-for="msg in messages" :key="msg.id">
      <MessageItem
        :message="msg"
        @clarify="id => emit('clarify', id)"
        @feedback="rating => emit('feedback', rating, msg)"
        @copy="text => emit('copy', text)"
        @regenerate="id => emit('regenerate', id)"
      />
    </template>
    <div class="chat-bottom-space" />
  </div>
</template>

<style scoped>
.chat-area {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  padding: 16px;
  overflow-y: auto;
  background: var(--bg-chat);
  -webkit-overflow-scrolling: touch;
}

.chat-area::-webkit-scrollbar {
  width: 3px;
}

.chat-area::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: rgb(0 0 0 / 6%);
}

.chat-bottom-space {
  height: 8px;
}
</style>
