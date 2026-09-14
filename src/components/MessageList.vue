<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import MessageItem from '@/components/MessageItem.vue'
import type { ChatMessage, ClarifyAnswer } from '@/types'

const props = defineProps<{
  messages: ChatMessage[]
  isStreaming: boolean
}>()

const emit = defineEmits<{
  clarify: [answer: ClarifyAnswer, message: ChatMessage]
  feedback: [rating: 'good' | 'bad', message: ChatMessage]
  copy: [text: string]
  regenerate: [messageId: string]
  /** 是否贴底（false = 已上翻，外部据此显示"回到最新"按钮） */
  atBottomChange: [atBottom: boolean]
}>()

/* ========== 自动滚动：发送/流式时跟随到底部；用户上翻时不打扰 ========== */
const listEl = ref<HTMLElement | null>(null)
const userScrolledUp = ref(false)
/** 当前是否停在会话底部（上翻时 false：显示"回到最新"浮标） */
const atBottom = ref(true)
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
  if (atBottom.value !== nearBottom) {
    atBottom.value = nearBottom
    emit('atBottomChange', nearBottom)
  }
}

function scrollToBottom(force = false): void {
  const el = listEl.value
  if (!el) return
  if (userScrolledUp.value && !force) return
  nextTick(() => {
    programmaticGuard = true
    // 强制跳转（发送消息）与流式增量都用瞬时定位：smooth 动画期间内容持续增高，
    // 动画目标位置过期后，中途的滚动事件会被误判为"用户上翻"，导致跟随被锁死
    el.scrollTo({
      top: el.scrollHeight,
      behavior: props.isStreaming || force ? 'auto' : 'smooth',
    })
    setTimeout(() => {
      programmaticGuard = false
    }, 500)
  })
}

// 页面刷新/首次挂载：消息在挂载前已由 localStorage 恢复（App 先渲染空态，恢复后才切到本组件），
// watcher 只对"变化"生效，初始内容不会触发滚动 → 显式定位到最新消息
onMounted(() => {
  scrollToBottom(true)
  // 图片等富媒体晚于文本撑高内容时再校正一次
  setTimeout(() => scrollToBottom(true), 200)
})

// 整体替换消息数组（切换会话）＝换了一个语境：强制回到该会话最新位置
watch(
  () => props.messages,
  (nv, ov) => {
    if (nv !== ov) scrollToBottom(true)
  }
)

// 消息进入/流式增量/卡片与澄清插入/时间线增长 → 跟随滚动
// （覆盖文本、附件、引用、澄清、横幅，以及思考/说明/工具步骤等一切撑高内容的变化）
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
            // 时间线签名：项数 + 各行文本长度（思考/说明增量亦触发跟随，不再只等工具事件）
            (m.timeline ?? [])
              .map(t => (t.kind === 'think' || t.kind === 'text' ? t.text.length : 1))
              .join(','),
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

// 用户发消息：无论当前在不在底部，都强制跳到最新消息处（发送即表达"看最新"的意图）
watch(
  () => props.messages.filter(m => m.role === 'user').length,
  n => {
    if (n > priorUserCount) {
      priorUserCount = n
      scrollToBottom(true)
    } else if (n < priorUserCount) {
      // 切换到消息更少的会话：重置基线，否则该会话内发送消息时计数对比失效，不再触发滚动
      priorUserCount = n
    }
  }
)

/** 回到最新位置（外部浮标"回到最新"按钮调用）：强制滚到底部并恢复跟随 */
function backToBottom(): void {
  userScrolledUp.value = false
  atBottom.value = true
  emit('atBottomChange', true)
  scrollToBottom(true)
}

defineExpose({ backToBottom })
</script>

<template>
  <div ref="listEl" class="chat-area" @scroll="onChatScroll">
    <!-- 消息列表 -->
    <template v-for="(msg, i) in messages" :key="msg.id">
      <MessageItem
        :message="msg"
        :is-last="i === messages.length - 1"
        @clarify="(answer, m) => emit('clarify', answer, m)"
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
