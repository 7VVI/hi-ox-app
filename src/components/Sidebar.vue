<script setup lang="ts">
import { computed, ref } from 'vue'
import type { SessionMeta } from '@/hooks/useStreamChat'
import SvgIcon from '@/components/SvgIcon.vue'

const props = defineProps<{
  visible: boolean
  collapsed: boolean
  sessions: SessionMeta[]
  currentSessionId: string
}>()

const emit = defineEmits<{
  close: []
  'new-chat': []
  'select-session': [sessionId: string]
  'delete-session': [sessionId: string]
}>()

const searchText = ref('')
const filteredSessions = computed(() => {
  const k = searchText.value.trim()
  if (!k) return props.sessions
  return props.sessions.filter(s => s.title.includes(k))
})

/* ========== 删除确认弹窗 ========== */
const confirmVisible = ref(false)
const pendingDelete = ref<SessionMeta | null>(null)

function handleDeleteDirect(session: SessionMeta) {
  pendingDelete.value = session
  confirmVisible.value = true
}

function cancelDelete() {
  confirmVisible.value = false
  pendingDelete.value = null
}

function executeDelete() {
  if (pendingDelete.value) {
    emit('delete-session', pendingDelete.value.id)
  }
  confirmVisible.value = false
  pendingDelete.value = null
}

/* ========== 移动端长按删除 ========== */
let longPressTimer: ReturnType<typeof setTimeout> | null = null
let touchSession: SessionMeta | null = null

function onTouchStart(e: TouchEvent, session: SessionMeta) {
  touchSession = session
  longPressTimer = setTimeout(() => {
    if (touchSession) handleDeleteDirect(touchSession)
  }, 600)
  // 不阻止默认滚动；长按触发后由确认框接管
  void e
}

function onTouchEnd() {
  if (longPressTimer) {
    clearTimeout(longPressTimer)
    longPressTimer = null
  }
  touchSession = null
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) {
    return (
      String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
    )
  }
  return `${d.getMonth() + 1}月${d.getDate()}日`
}
</script>

<template>
  <!-- 遮罩 -->
  <Transition name="mask">
    <div v-if="visible" class="sidebar-overlay" @click="emit('close')" />
  </Transition>

  <!-- 侧边面板 -->
  <div :class="['sidebar-panel', { open: visible, collapsed }]">
    <!-- 搜索栏 -->
    <div class="sidebar-search">
      <div class="search-wrap">
        <SvgIcon name="search" class="search-icon" :width="14" :height="14" color="#bbb" />
        <input v-model="searchText" type="text" placeholder="搜索..." />
      </div>
      <button class="edit-btn" title="新建对话" @click="emit('new-chat')">
        <SvgIcon name="edit" :width="20" :height="20" color="#666" />
      </button>
    </div>

    <!-- 机器人头像 + 名称 -->
    <div class="sidebar-header">
      <div class="sidebar-avatar">
        <SvgIcon name="robot-avatar-sidebar" :width="36" :height="36" />
      </div>
      <div class="sidebar-title" @click="emit('new-chat')">小达</div>
    </div>

    <!-- 分隔线 -->
    <div class="sidebar-divider" />

    <!-- 会话列表 -->
    <div class="sidebar-list">
      <div v-if="filteredSessions.length === 0" class="sidebar-empty">
        <div class="sidebar-empty-text">
          {{ searchText ? '未找到匹配的对话' : '暂无对话记录' }}
        </div>
      </div>

      <div
        v-for="session in filteredSessions"
        :key="session.id"
        :class="['sidebar-item', { active: session.id === currentSessionId }]"
        @click="emit('select-session', session.id)"
        @touchstart="onTouchStart($event, session)"
        @touchend="onTouchEnd"
        @touchmove="onTouchEnd"
        @touchcancel="onTouchEnd"
      >
        <div class="sidebar-item-icon blue">
          <SvgIcon name="chat" :width="14" :height="14" color="#4285f4" />
        </div>
        <div class="sidebar-item-text">
          <span class="item-title">{{ session.title }}</span>
          <span class="item-time">{{ formatTime(session.updatedAt) }}</span>
        </div>
        <!-- 桌面悬浮删除按钮 -->
        <button class="sidebar-item-delete" title="删除会话" @click.stop="handleDeleteDirect(session)">
          <SvgIcon name="delete" :width="16" :height="16" color="#ff3b30" />
        </button>
      </div>
    </div>
  </div>

  <!-- 删除确认弹窗 -->
  <Transition name="mask">
    <div v-if="confirmVisible" class="confirm-overlay" @click="cancelDelete">
      <div class="confirm-dialog" @click.stop>
        <div class="confirm-title">确认删除</div>
        <div class="confirm-message">删除后，该对话将不可恢复</div>
        <div class="confirm-actions">
          <button class="confirm-btn cancel" @click="cancelDelete">取消</button>
          <button class="confirm-btn danger" @click="executeDelete">删除</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
/* 遮罩层 */
.sidebar-overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: rgb(0 0 0 / 30%);
}

/* 面板（H5：抽屉滑出） */
.sidebar-panel {
  position: fixed;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: 50;
  display: flex;
  flex-direction: column;
  width: 280px;
  background: #fff;
  transform: translateX(-100%);
  transition: transform 0.3s ease;
}

.sidebar-panel.open {
  transform: translateX(0);
}

/* 搜索 */
.sidebar-search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 24px 16px 4px;
}

.search-wrap {
  position: relative;
  flex: 1;
}

.search-icon {
  position: absolute;
  top: 50%;
  left: 12px;
  transform: translateY(-50%);
  pointer-events: none;
}

.search-wrap input {
  width: 100%;
  height: 36px;
  padding: 0 14px 0 36px;
  border: none;
  border-radius: var(--radius-lg);
  background: #edeeef;
  color: var(--text-primary);
  font-size: 14px;
  font-family: inherit;
  outline: none;
}

.search-wrap input::placeholder {
  color: #bbb;
}

.edit-btn {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
}

.edit-btn:active {
  background: var(--bg-chat-dark);
}

/* 头部 */
.sidebar-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 16px 12px;
}

.sidebar-avatar {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  overflow: hidden;
  border-radius: 50%;
}

.sidebar-title {
  flex: 1;
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  cursor: pointer;
  user-select: none;
}

/* 分隔线 */
.sidebar-divider {
  height: 1px;
  margin: 0 12px;
  background: linear-gradient(to right, transparent, #e0e0e0 15%, #e0e0e0 85%, transparent);
}

/* 列表 */
.sidebar-list {
  flex: 1;
  padding: 8px 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.sidebar-list::-webkit-scrollbar {
  width: 3px;
}

.sidebar-list::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: rgb(0 0 0 / 6%);
}

.sidebar-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  cursor: pointer;
  transition: background 0.15s;
}

.sidebar-item:active {
  background: var(--bg-chat-dark);
}

.sidebar-item.active {
  background: #e8f0fe;
}

.sidebar-item-icon {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 50%;
}

.sidebar-item-icon.blue {
  background: #e8f0fe;
}

.sidebar-item-text {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  gap: 2px;
}

.item-title {
  overflow: hidden;
  color: var(--text-primary);
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
  user-select: none;
}

.item-time {
  color: var(--text-hint);
  font-size: 11px;
}

/* 桌面端悬浮删除按钮 */
.sidebar-item-delete {
  position: absolute;
  right: 8px;
  display: flex;
  justify-content: center;
  align-items: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 50%;
  background: rgb(255 59 48 / 10%);
  cursor: pointer;
  opacity: 0;
  transition:
    opacity 0.15s,
    background 0.15s;
}

@media (hover: hover) and (pointer: fine) {
  .sidebar-item:hover .sidebar-item-delete {
    opacity: 1;
  }

  /* 删除按钮浮现时文字让位，避免标题与按钮重叠（ellipsis 自动重算） */
  .sidebar-item:hover .sidebar-item-text {
    padding-right: 36px;
  }
}

.sidebar-item-delete:hover {
  background: rgb(255 59 48 / 20%);
}

/* 空状态 */
.sidebar-empty {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 60px 20px;
}

.sidebar-empty-text {
  color: var(--text-hint);
  font-size: 13px;
  text-align: center;
}

/* 遮罩动画 */
.mask-enter-active,
.mask-leave-active {
  transition: opacity 0.3s ease;
}

.mask-enter-from,
.mask-leave-to {
  opacity: 0;
}

/* 确认弹窗 */
.confirm-overlay {
  position: fixed;
  inset: 0;
  z-index: 500;
  display: flex;
  justify-content: center;
  align-items: center;
  background: rgb(0 0 0 / 40%);
}

.confirm-dialog {
  width: min(280px, 80vw);
  padding: 20px;
  border-radius: var(--radius-md);
  background: #fff;
  text-align: center;
}

.confirm-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
}

.confirm-message {
  margin-top: 8px;
  color: var(--text-secondary);
  font-size: 13px;
}

.confirm-actions {
  display: flex;
  gap: 10px;
  margin-top: 18px;
}

.confirm-btn {
  flex: 1;
  height: 36px;
  border: none;
  border-radius: var(--radius-sm);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
}

.confirm-btn.cancel {
  background: var(--bg-chat-dark);
  color: var(--text-secondary);
}

.confirm-btn.danger {
  background: #ff3b30;
  color: #fff;
}

/* ===== 桌面（≥1024）：全高平板侧栏（全屏布局，无圆角卡片） ===== */
@media (width >= 1024px) {
  .sidebar-panel {
    position: static;
    flex-shrink: 0;
    min-width: 0;
    flex-basis: 280px;
    width: 280px;
    height: 100%;
    border: none;
    border-right: 1px solid var(--border-light);
    border-radius: 0;
    background: #fff;
    box-shadow: none;
    transform: none;
    transition:
      flex-basis 0.25s ease,
      opacity 0.18s ease;
  }

  /* 折叠：只收 flex-basis（保持 width 不变，否则与过渡一起用时动画会卡在展开宽度） */
  .sidebar-panel.collapsed {
    overflow: hidden;
    min-width: 0;
    flex-basis: 0;
    opacity: 0;
    border-right: none;
  }

  .sidebar-overlay {
    display: none;
  }

  .sidebar-search {
    padding-top: 20px;
  }
}
</style>