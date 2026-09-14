<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import HeaderBar from '@/components/HeaderBar.vue'
import Sidebar from '@/components/Sidebar.vue'
import MessageList from '@/components/MessageList.vue'
import InputArea from '@/components/InputArea.vue'
import Toast from '@/components/Toast.vue'
import SvgIcon from '@/components/SvgIcon.vue'
import { useStreamChat } from '@/hooks/useStreamChat'
import { feedbackApi } from '@/api'
import type { ChatMessage, ClarifyAnswer } from '@/types'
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
  removeQueued,
  answerClarify,
  setFeedback,
} = useStreamChat()

const sidebarVisible = ref(false)

/** 会话滚动位置：是否停在底部（false 时显示"回到最新"浮标） */
const listRef = ref<InstanceType<typeof MessageList> | null>(null)
const atBottom = ref(true)

function backToBottom(): void {
  listRef.value?.backToBottom()
  atBottom.value = true
}
/** 桌面（≥1024）：左侧菜单折叠状态；移动端由抽屉 sidebarVisible 控制 */
const desktopSidebarCollapsed = ref(false)
const isDesktop = ref(false)
let mq: MediaQueryList | null = null

function onMqChange(e: MediaQueryListEvent): void {
  isDesktop.value = e.matches
}

onMounted(() => {
  mq = window.matchMedia('(min-width: 1024px)')
  isDesktop.value = mq.matches
  mq.addEventListener('change', onMqChange)
  ensureSession()
})

/** 顶部栏左侧按钮：桌面折叠/展开左侧菜单，移动端开关抽屉 */
function handleToggleSidebar(): void {
  if (isDesktop.value) {
    desktopSidebarCollapsed.value = !desktopSidebarCollapsed.value
  } else {
    sidebarVisible.value = !sidebarVisible.value
  }
}

function handleNewChat(): void {
  newChat()
  sidebarVisible.value = false
}

function handleSelectSession(sessionId: string): void {
  selectSession(sessionId)
  sidebarVisible.value = false
}

function handleDeleteSession(sessionId: string): void {
  deleteSession(sessionId)
}

const currentSubtitle = computed(() => currentTitle())

async function handleSend(text: string, imageAssetIds?: string[]): Promise<void> {
  await send(
    imageAssetIds && imageAssetIds.length > 0
      ? { kind: 'IMAGE', text, imageAssetIds }
      : { kind: 'TEXT', text }
  )
}

async function handleSendAudio(assetId: string): Promise<void> {
  await send({ kind: 'AUDIO', audioAssetId: assetId }, '🎤 [语音提问]')
}

/** 澄清作答：卡片先锁定为已确认态，再以 CLARIFY_ANSWER 发送（用户气泡展示所选/所补文案） */
async function handleClarify(answer: ClarifyAnswer, message: ChatMessage): Promise<void> {
  answerClarify(message, answer)
  await send(
    {
      kind: 'CLARIFY_ANSWER',
      clarifyOptionId: answer.optionId ?? undefined,
      text: answer.text || undefined,
    },
    answer.display,
  )
}

/** 点赞/点踩：先本地锁定选中态并持久化，再异步上报（按轮次，后端幂等 first-wins）；不打扰用户 */
function handleFeedback(rating: 'good' | 'bad', msg: ChatMessage): void {
  if (msg.feedback || msg.turnSeq == null) return
  setFeedback(msg, rating)
  const cid = currentBackendId()
  if (cid) {
    feedbackApi.send(cid, rating, msg.turnSeq, msg.turnId)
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
  mq?.removeEventListener('change', onMqChange)
  document.removeEventListener('touchstart', handleTouchStart)
  document.removeEventListener('touchmove', handleTouchMove)
  document.removeEventListener('touchend', handleTouchEnd)
})
</script>

<template>
  <div :class="['app-shell', { collapsed: desktopSidebarCollapsed }]">
    <Sidebar
      :visible="sidebarVisible"
      :collapsed="desktopSidebarCollapsed"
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
        @toggle-sidebar="handleToggleSidebar"
      />

      <!-- 空态：问候语（无卡片）直接置于输入框上方，整体居中 -->
      <div v-if="!state.messages.length" class="empty-layout">
        <div class="empty-center">
          <div class="empty-composer">
            <div class="welcome-row">
              <SvgIcon name="robot-avatar-ml" :width="64" :height="64" />
              <p class="welcome-text">Hi，我是小达，有什么可以帮您？</p>
            </div>

            <InputArea
              :is-streaming="state.isStreaming"
              :can-abort="state.isStreaming"
              :queue="state.queue"
              @send="handleSend"
              @send-audio="handleSendAudio"
              @abort="abort"
              @remove-queued="removeQueued"
            />
          </div>
        </div>
      </div>

      <template v-else>
        <MessageList
          ref="listRef"
          :messages="state.messages"
          :is-streaming="state.isStreaming"
          @clarify="handleClarify"
          @feedback="handleFeedback"
          @copy="handleCopy"
          @regenerate="regenerateFrom"
          @at-bottom-change="v => (atBottom = v)"
        />

        <!-- 上翻离开底部时：浮标回到最新位置（点击平滑回到底部并恢复跟随） -->
        <button
          v-if="!atBottom"
          class="back-to-bottom"
          title="回到最新"
          aria-label="回到最新"
          @click="backToBottom"
        >
          <SvgIcon name="arrow-down" :width="18" :height="18" color="#464555" />
        </button>

        <InputArea
          :is-streaming="state.isStreaming"
          :can-abort="state.isStreaming"
          :queue="state.queue"
          @send="handleSend"
          @send-audio="handleSendAudio"
          @abort="abort"
          @remove-queued="removeQueued"
        />
      </template>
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
  position: relative; /* "回到最新"浮标的定位基准 */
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

/* ===== 回到最新位置浮标：上翻离开底部时出现，悬于输入区上方居中 ===== */
.back-to-bottom {
  position: absolute;
  bottom: 132px; /* 输入区高度之上 */
  left: 50%;
  z-index: 20;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid rgb(0 0 0 / 6%);
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 4px 14px rgb(28 25 23 / 12%);
  cursor: pointer;
  transform: translateX(-50%);
  transition:
    box-shadow 0.15s,
    transform 0.15s;
  animation: back-to-bottom-in 0.18s ease-out;
}

.back-to-bottom:hover {
  box-shadow: 0 6px 18px rgb(28 25 23 / 18%);
  transform: translateX(-50%) translateY(-1px);
}

@keyframes back-to-bottom-in {
  from {
    opacity: 0;
    transform: translateX(-50%) translateY(4px);
  }

  to {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
}

/* ===== 空态布局：问候语（无卡片）置于输入框上方，输入框居中 ===== */
.empty-layout {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  padding: 24px 16px 16px;
}

.empty-center {
  display: flex;
  flex: 1;
  justify-content: center;
  align-items: center;
  min-height: 0;
}

.empty-composer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
  width: min(760px, 100%);
  margin-top: -96px; /* 抵消问候语占位，让输入框贴近屏幕正中 */
}

.welcome-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.welcome-text {
  color: var(--text-primary);
  font-size: 26px;
  font-weight: 600;
  line-height: 1.45;
  letter-spacing: 0.2px;
  text-align: center;
}

.empty-composer :deep(.chat-bottom-section) {
  width: 100%;
  border-top: none;
}

/* ===== 起始对话框：放大 + 细灰描边（仅空态；会话中的输入条保持紧凑） ===== */
.empty-composer :deep(.input-row) {
  /* 空态输入框加高后按钮需垂直居中（会话中多行输入保持贴底） */
  align-items: center;
  border: 1px solid #d9d9d9;
  border-radius: 18px;
  padding: 10px 12px;
  background: #fff;
  box-shadow: 0 2px 10px rgb(28 25 23 / 4%);
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.empty-composer :deep(.input-row:focus-within) {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgb(50 104 255 / 8%);
}

.empty-composer :deep(.input-field) {
  min-height: 52px;
  padding: 12px;
  font-size: 16px;
  line-height: 26px;
  max-height: 168px;
}

.empty-composer :deep(.icon-button) {
  width: 40px;
  height: 40px;
}

/* 窄屏（H5）：字号与对话框等比收敛，避免标题溢出 */
@media (width <= 600px) {
  .empty-composer {
    gap: 18px;
  }

  .welcome-row :deep(svg) {
    width: 40px;
    height: 40px;
  }

  .welcome-text {
    font-size: 20px;
  }

  .empty-composer :deep(.input-field) {
    min-height: 46px;
    font-size: 15px;
    line-height: 24px;
  }
}

/* ===== 桌面（≥1024）：全屏布局（无边距、无圆角卡片），顶栏 + 全高侧栏 + 主区放大 ===== */
@media (width >= 1024px) {
  .app-shell {
    max-width: none;
    padding: 0;
    background: var(--bg-chat);
  }

  .main-content {
    position: relative;
    overflow: hidden;
    border: none;
    border-left: 1px solid var(--border-light);
    border-radius: 0;
    background: var(--bg-chat);
    box-shadow: none;
  }

  /* 侧栏折叠后主区贴边，去掉左边线 */
  .app-shell.collapsed .main-content {
    border-left: none;
  }

  .main-content :deep(.chat-area) {
    padding: 32px 48px 24px;
  }

  .main-content :deep(.chat-area > *) {
    max-width: 860px;
    margin-left: auto;
    margin-right: auto;
    width: 100%;
  }

  .main-content :deep(.input-wrap) {
    max-width: 928px;
    margin: 0 auto;
    width: 100%;
  }
}
</style>