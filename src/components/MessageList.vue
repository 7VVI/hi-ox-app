<script setup lang="ts">
import { computed, ref } from 'vue'
import MessageItem from '@/components/MessageItem.vue'
import SvgIcon from '@/components/SvgIcon.vue'
import type { ChatMessage } from '@/types'

const props = defineProps<{
  messages: ChatMessage[]
  isStreaming: boolean
}>()

const emit = defineEmits<{
  quickSend: [text: string]
  clarify: [optionId: string]
  feedback: [rating: 'good' | 'bad', message: ChatMessage]
  copy: [text: string]
  regenerate: [messageId: string]
}>()

const suggestSets = [
  ['HT-2000的续航是什么水平？', 'RTK设备如何进行初始化？', '设备出现故障怎么办？'],
  ['如何检查 RTK 信号强度？', '基站与移动站如何配对？', '固件升级失败如何回滚？'],
  ['测量数据如何导出？', 'CORS 账号怎么申请？', '如何一键转人工客服？'],
]

const setIdx = ref(0)
const isRefreshing = ref(false)
const suggestions = computed(() => suggestSets[setIdx.value]!)

const presetColors = ['blue', 'green', 'orange']
const presetIcons = ['search', 'check', 'warn']

function refreshQuestions() {
  isRefreshing.value = true
  setIdx.value = (setIdx.value + 1) % suggestSets.length
  setTimeout(() => {
    isRefreshing.value = false
  }, 500)
}
</script>

<template>
  <div class="chat-area">
    <!-- 欢迎 + 常用建议 -->
    <div v-if="messages.length === 0" class="welcome-state">
      <div class="welcome-ai-message">
        <SvgIcon name="robot-avatar-ml" :width="64" :height="64" class="robot-avatar" />
        <div class="welcome-avatar-chin" />
        <div class="welcome-bubble">
          <div class="welcome-text">您好，欢迎使用海鸥测绘智能客服。请问有什么可以帮您？</div>
        </div>
      </div>

      <div class="preset-section-header">
        <span class="preset-section-label">常用建议</span>
        <button class="refresh-btn" :class="{ spinning: isRefreshing }" @click="refreshQuestions">
          <SvgIcon name="refresh" :width="12" :height="12" /> 换一换
        </button>
      </div>

      <div class="preset-questions">
        <button
          v-for="(q, i) in suggestions"
          :key="q"
          class="preset-card"
          @click="emit('quickSend', q)"
        >
          <div class="preset-icon" :class="presetColors[i % presetColors.length]">
            <SvgIcon :name="presetIcons[i % presetIcons.length]" :width="16" :height="16" />
          </div>
          <div class="preset-text">{{ q }}</div>
          <div class="preset-arrow">›</div>
        </button>
      </div>
    </div>

    <!-- 消息列表 -->
    <template v-else>
      <MessageItem
        v-for="msg in messages"
        :key="msg.id"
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

/* ===== 欢迎状态 ===== */
.welcome-state {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.welcome-ai-message {
  position: relative;
  margin-bottom: 4px;
}

.robot-avatar {
  display: block;
  width: 64px;
  height: 64px;
  margin-left: 8px;
}

.welcome-avatar-chin {
  position: absolute;
  top: 58px;
  left: 32px;
  z-index: 1;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--bg-white);
  transform: rotate(45deg);
}

.welcome-bubble {
  width: 100%;
  padding: 12px 14px;
  border: 1px solid #f0f0f0;
  border-radius: var(--radius-sm);
  background: var(--bg-white);
  box-shadow: 0 2px 12px rgb(15 31 58 / 4%);
}

.welcome-text {
  color: #333;
  font-size: 13px;
  line-height: 1.7;
}

/* ===== 常用建议 ===== */
.preset-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 14px;
  margin-bottom: 10px;
}

.preset-section-label {
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.refresh-btn {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 4px 12px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-full);
  background: #fff;
  color: var(--primary);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s;
}

.refresh-btn:hover {
  background: var(--bg-chat-dark);
}

.refresh-btn.spinning svg {
  animation: spin 0.5s linear infinite;
}

.preset-questions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.preset-card {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 14px 16px;
  border: 1px solid rgb(199 196 216 / 30%);
  border-radius: var(--radius-md);
  background: var(--bg-white);
  box-shadow: 0 1px 2px 0 rgb(0 0 0 / 5%);
  cursor: pointer;
  text-align: left;
  transition:
    background 0.15s,
    transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.preset-card:hover {
  transform: translateY(-2px);
}

.preset-card:active {
  transform: translateY(0) scale(0.99);
}

.preset-icon {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid var(--border-light);
  border-radius: 50%;
}

.preset-icon.blue {
  background: var(--icon-blue-bg);
  color: #4285f4;
}

.preset-icon.green {
  background: var(--icon-green-bg);
  color: var(--success);
}

.preset-icon.orange {
  background: var(--icon-orange-bg);
  color: var(--warning);
}

.preset-text {
  flex: 1;
  overflow: hidden;
  color: var(--text-primary);
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.preset-arrow {
  color: var(--text-hint);
  font-size: 18px;
}
</style>
