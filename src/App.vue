<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import HeaderBar from '@/components/HeaderBar.vue'
import Sidebar from '@/components/Sidebar.vue'
import MessageList from '@/components/MessageList.vue'
import InputArea from '@/components/InputArea.vue'
import Toast from '@/components/Toast.vue'
import { useStreamChat } from '@/hooks/useStreamChat'
import { useAutoScroll } from '@/hooks/useAutoScroll'
import { feedbackApi } from '@/api'
import type { ChatMessage } from '@/types'
import { showToast } from '@/utils/toast'

const {
  state,
  send,
  abort,
  newChat,
  selectSession,
  deleteSession,
  ensureSession,
  currentTitle,
  currentBackendId,
  regenerateFrom,
} = useStreamChat()
const { containerRef, onScroll, scrollToBottom } = useAutoScroll()

const sidebarVisible = ref(false)

onMounted(() => {
  containerRef.value?.addEventListener('scroll', onScroll, { passive: true })
  ensureSession()
  scrollToBottom()
})

function handleNewChat(): void {
  newChat()
  sidebarVisible.value = false
  showToast('已新建对话')
  scrollToBottom(true)
}

function handleSelectSession(sessionId: string): void {
  selectSession(sessionId)
  sidebarVisible.value = false
  scrollToBottom(true)
}

function handleDeleteSession(sessionId: string): void {
  deleteSession(sessionId)
  scrollToBottom(true)
}

const currentSubtitle = computed(() => currentTitle())

// 新消息/流式内容变化时跟随滚动
watch(
  () => state.messages.map(m => m.text.length).reduce((a, b) => a + b, 0) + state.messages.length,
  () => scrollToBottom()
)

async function handleSend(text: string): Promise<void> {
  await send({ kind: 'TEXT', text })
  scrollToBottom()
}

async function handleSendAudio(assetId: string): Promise<void> {
  await send({ kind: 'AUDIO', audioAssetId: assetId }, '🎤 [语音提问]')
  scrollToBottom()
}

async function handleClarify(optionId: string): Promise<void> {
  await send({ kind: 'CLARIFY_ANSWER', clarifyOptionId: optionId }, '已选择选项')
  scrollToBottom()
}

function handleFeedback(rating: 'good' | 'bad', _msg: ChatMessage): void {
  showToast(rating === 'good' ? '感谢你的反馈' : '已记录，会持续优化')
  const cid = currentBackendId()
  if (cid) {
    feedbackApi.send(cid, rating)
  }
}

function handleCopy(text: string): void {
  navigator.clipboard
    .writeText(text)
    .then(() => showToast('已复制到剪贴板'))
    .catch(() => showToast('复制失败'))
}

/* 移动端：滑动打开/关闭抽屉 */
let touchStartX = 0
let touchStartY = 0
let touchMoved = false

function handleTouchStart(e: TouchEvent): void {
  touchStartX = e.touches[0]!.clientX
  touchStartY = e.touches[0]!.clientY
  touchMoved = false
}

function handleTouchMove(e: TouchEvent): void {
  const deltaX = e.touches[0]!.clientX - touchStartX
  const deltaY = e.touches[0]!.clientY - touchStartY
  if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 10) {
    touchMoved = true
  }
}

function handleTouchEnd(e: TouchEvent): void {
  if (!touchMoved) return
  const deltaX = e.changedTouches[0]!.clientX - touchStartX
  const threshold = 50
  if (deltaX > threshold && !sidebarVisible.value) {
    sidebarVisible.value = true
  } else if (deltaX < -threshold && sidebarVisible.value) {
    sidebarVisible.value = false
  }
}

onUnmounted(() => {
  document.removeEventListener('touchstart', handleTouchStart)
  document.removeEventListener('touchmove', handleTouchMove)
  document.removeEventListener('touchend', handleTouchEnd)
})
</script>

<template>
  <div class="app-shell">
    <Sidebar
      :visible="sidebarVisible"
      :sessions="state.sessions"
      :current-session-id="state.currentSessionId"
      @close="sidebarVisible = false"
      @new-chat="handleNewChat"
      @select-session="handleSelectSession"
      @delete-session="handleDeleteSession"
    />

    <div :class="['main-content', { pushed: sidebarVisible }]">
      <HeaderBar
        :subtitle="currentSubtitle"
        @toggle-sidebar="sidebarVisible = !sidebarVisible"
        @new-chat="handleNewChat"
      />

      <div ref="containerRef">
        <MessageList
          :messages="state.messages"
          :is-streaming="state.isStreaming"
          @quick-send="handleSend"
          @clarify="handleClarify"
          @feedback="handleFeedback"
          @copy="handleCopy"
          @regenerate="regenerateFrom"
        />
      </div>

      <InputArea
        :is-streaming="state.isStreaming"
        :can-abort="state.isStreaming"
        @send="handleSend"
        @send-audio="handleSendAudio"
        @abort="abort"
      />
    </div>

    <Toast />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  width: 100%;
  max-width: 430px;
  height: 100vh;
  height: 100dvh;
  margin: 0 auto;
  overflow: hidden;
  background: #fff;
}

.main-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  transition: transform 0.3s ease;
}

.main-content.pushed {
  transform: translateX(280px);
}

/* 滚动容器包裹消息区 */
.main-content > div:not(.chat-bottom-section):not(.header-bar) {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

/* ===== 桌面（≥1024）：保留双栏布局，视觉令牌为 hi-sense 体系 ===== */
@media (width >= 1024px) {
  .app-shell {
    gap: 16px;
    max-width: 1440px;
    padding: 16px;
    background: var(--bg-page);
  }

  .main-content {
    position: relative;
    overflow: hidden;
    border: 1px solid var(--border-light);
    border-radius: 20px;
    background: var(--bg-chat);
    box-shadow: 0 8px 32px rgb(15 31 58 / 6%);
  }

  .main-content :deep(.chat-area) {
    padding: 24px 40px;
  }

  .main-content :deep(.chat-area > *) {
    max-width: 760px;
    margin-left: auto;
    margin-right: auto;
    width: 100%;
  }

  .main-content :deep(.input-wrap) {
    max-width: 784px;
    margin: 0 auto;
    width: 100%;
  }
}
</style>