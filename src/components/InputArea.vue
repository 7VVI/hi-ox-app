<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import SvgIcon from '@/components/SvgIcon.vue'
import { assetApi } from '@/api'
import type { QueuedMessage } from '@/types'
import { showToast } from '@/utils/toast'

interface StagedAsset {
  assetId: string
  name: string
  kind: 'image'
}

const props = defineProps<{
  isStreaming: boolean
  canAbort?: boolean
  queue: QueuedMessage[]
}>()

const emit = defineEmits<{
  send: [text: string, imageAssetIds?: string[]]
  sendAudio: [assetId: string]
  abort: []
  removeQueued: [queuedId: string]
}>()

const inputText = ref('')
const isComposing = ref(false)
const inputEl = ref<HTMLTextAreaElement | null>(null)

/** 内容变化时自适应高度：单行贴底栏，超长换行撑大（CSS max-height 封顶后内部滚动） */
function autoResize(): void {
  const el = inputEl.value
  if (!el) return
  el.style.height = 'auto'
  const h = el.scrollHeight
  if (h > 0) {
    el.style.height = h + 'px'
  }
}

watch(inputText, () => {
  void nextTick(autoResize)
})

/** voice | keyboard —— 与 hi-sense 一致的底栏双模式 */
const chatKbMode = ref(true)

const hasText = () => inputText.value.trim().length > 0

/**
 * 右侧主按钮状态机：
 * - 有输入（或上传中）→ 发送（即使正在流式，点击即入队）
 * - 无输入且正在流式 → 暂停（中断当前回答）
 * - 无输入且空闲 → 麦克风（切语音）
 * - 转写中 → 加载圈
 */
const mainBtnState = computed<'send' | 'pause' | 'mic' | 'busy'>(() => {
  if (hasText() || uploading.value) return 'send'
  if (props.isStreaming) return 'pause'
  if (recordingState.value === 'transcribing') return 'busy'
  return 'mic'
})

function onMainBtnClick(): void {
  switch (mainBtnState.value) {
    case 'send':
      handleSend()
      break
    case 'pause':
      emit('abort')
      break
    case 'mic':
      switchToVoice()
      break
    default:
      break
  }
}

/* ================= 左侧＋号：添加上下文（图片/文件） ================= */
const plusOpen = ref(false)
const staged = ref<StagedAsset[]>([])
const uploading = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
let fileAccept: string = 'image/png,image/jpeg,image/webp'

function togglePlus(e: MouseEvent): void {
  e.stopPropagation()
  plusOpen.value = !plusOpen.value
}

function pickImages(): void {
  fileAccept = 'image/png,image/jpeg,image/webp'
  fileInputRef.value?.click()
  plusOpen.value = false
}

function pickFiles(): void {
  fileAccept = '.pdf,.doc,.docx,.xls,.xlsx,.txt,.md,.jpg,.jpeg,.png,.webp'
  fileInputRef.value?.click()
  plusOpen.value = false
}

async function onFilesChange(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const files = [...(input.files || [])].slice(0, 5 - staged.value.length)
  input.value = ''
  for (const f of files) {
    if (/^image\/(png|jpe?g|webp)$/.test(f.type)) {
      uploading.value = true
      try {
        const info = await assetApi.upload(f)
        staged.value.push({ assetId: info.assetId, name: f.name.slice(0, 16), kind: 'image' })
        showToast(`已添加：${f.name}`)
      } catch (err) {
        showToast((err as Error)?.message || '图片上传失败')
      } finally {
        uploading.value = false
      }
    } else {
      // 后端对话暂不支持文件消息，引导走知识库上传通道
      showToast(`「${f.name}」暂不支持直接发送，请用知识库上传（/admin/kb/documents）`)
    }
  }
  if (staged.value.length >= 5) {
    showToast('最多添加 5 个附件')
  }
}

function removeStaged(i: number): void {
  staged.value.splice(i, 1)
}

/** 切换语音模式并立即开始按住说话 */
function switchToVoice(): void {
  chatKbMode.value = false
  void onVoicePress()
}

// 点击面板外关闭
function onDocClick(e: MouseEvent): void {
  const target = e.target as HTMLElement
  if (!target.closest('.plus-panel') && !target.closest('#btnPlusEl')) {
    plusOpen.value = false
  }
}
document.addEventListener('click', onDocClick)
onUnmounted(() => document.removeEventListener('click', onDocClick))

/* ================= 发送 ================= */
function handleEnter(e: KeyboardEvent): void {
  if (e.isComposing || isComposing.value) return
  if (!e.shiftKey) {
    e.preventDefault()
    handleSend()
  }
}

function handleSend(): void {
  const text = inputText.value.trim()
  // 流式中允许发送：hook 会视状态入队或立即发送
  if ((!text && staged.value.length === 0) || uploading.value) return
  const images = staged.value.filter(s => s.kind === 'image')
  inputText.value = ''
  const ids = images.map(s => s.assetId)
  staged.value = []
  emit('send', text, ids.length > 0 ? ids : undefined)
}

/* ================= 语音：按住说话 → ogg/opus 上传转写 ================= */

/** idle / requesting / recording / transcribing */
const recordingState = ref<'idle' | 'requesting' | 'recording' | 'transcribing'>('idle')
const waveformHeights = ref<number[]>(Array.from({ length: 30 }, () => 6))

let mediaRecorder: MediaRecorder | null = null
let recorderStream: MediaStream | null = null
let waveTimer: ReturnType<typeof setInterval> | null = null
let heldTooShort = false

function animateWave(): void {
  waveTimer = setInterval(() => {
    waveformHeights.value = waveformHeights.value.map(() => 4 + Math.random() * 32)
  }, 100)
}

async function startRecording(): Promise<void> {
  if (props.isStreaming) return
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    showToast('当前浏览器不支持语音输入')
    return
  }
  recordingState.value = 'requesting'
  try {
    recorderStream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const mime = MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
      ? 'audio/ogg;codecs=opus'
      : 'audio/webm'
    mediaRecorder = new MediaRecorder(recorderStream, { mimeType: mime })
    const chunks: Blob[] = []
    mediaRecorder.ondataavailable = e => {
      if (e.data.size > 0) chunks.push(e.data)
    }
    mediaRecorder.onstop = () => {
      recorderStream?.getTracks().forEach(t => t.stop())
      recorderStream = null
      if (waveTimer) {
        clearInterval(waveTimer)
        waveTimer = null
      }
      recordingState.value = 'idle'
      if (heldTooShort) return // 短按取消

      const ext = mime.includes('ogg') ? 'ogg' : 'webm'
      const blob = new Blob(chunks, { type: mime.split(';')[0] })
      if (blob.size < 2048) {
        showToast('说话时间太短')
        return
      }
      void submitAudio(blob, ext)
    }
    mediaRecorder.start()
    recordingState.value = 'recording'
    animateWave()
  } catch {
    recordingState.value = 'idle'
    showToast('无法访问麦克风，请检查权限')
  }
}

async function submitAudio(blob: Blob, ext: string): Promise<void> {
  recordingState.value = 'transcribing'
  try {
    const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: blob.type })
    const info = await assetApi.upload(file)
    emit('sendAudio', info.assetId)
  } catch (err) {
    showToast((err as Error)?.message || '语音上传失败')
  } finally {
    recordingState.value = 'idle'
  }
}

function stopRecording(cancel = false): void {
  heldTooShort = cancel
  if (mediaRecorder?.state === 'recording') mediaRecorder.stop()
}

function onVoicePress(): void {
  heldTooShort = false
  void startRecording()
}

function onVoiceRelease(): void {
  if (recordingState.value === 'recording') {
    stopRecording(false)
  } else if (recordingState.value === 'requesting') {
    heldTooShort = true
  }
}
</script>

<template>
  <div class="chat-bottom-section">
    <!-- 录音遮罩 -->
    <div
      v-if="recordingState === 'recording' || recordingState === 'requesting'"
      class="recording-overlay"
    >
      <div class="recording-bg" />
      <div class="recording-panel">
        <template v-if="recordingState === 'requesting'">
          <SvgIcon name="loading-circle" :width="32" :height="32" color="#fff" />
          <div class="recording-hint">正在请求麦克风权限...</div>
        </template>
        <template v-else>
          <div class="waveform-container">
            <div
              v-for="(h, i) in waveformHeights"
              :key="i"
              class="waveform-bar"
              :style="{ height: h + 'px' }"
            />
          </div>
          <div class="recording-hint">松开发送</div>
        </template>
      </div>
    </div>

    <div class="input-wrap">
<!-- 待发送队列 chips（上一条回复结束后自动发出） -->
        <div v-if="queue.length" class="ctx-bar queue-bar">
          <span class="queue-label">待发送</span>
          <span v-for="(m, i) in queue" :key="m.id" class="ctx-chip queue-chip">
            <span class="queue-idx">{{ i + 1 }}</span>
            {{ m.previewText.slice(0, 14) }}{{ m.previewText.length > 14 ? '…' : '' }}
            <button class="ctx-rm" :title="'删除：' + m.previewText" @click="emit('removeQueued', m.id)">
              <SvgIcon name="close" :width="10" :height="10" color="#999" />
            </button>
          </span>
        </div>

        <!-- 已添加的附件 chips -->
        <div v-if="staged.length" class="ctx-bar">
        <span
          v-for="(c, i) in staged"
          :key="c.assetId"
          class="ctx-chip"
        >
          <SvgIcon name="image" :width="12" :height="12" color="#3268ff" />
          {{ c.name }}
          <button class="ctx-rm" @click="removeStaged(i)">
            <SvgIcon name="close" :width="10" :height="10" color="#999" />
          </button>
        </span>
        <span class="ctx-count">{{ staged.length }}/5</span>
      </div>

      <!-- 输入行 -->
      <div class="input-row">
        <!-- 左侧 ＋号（键盘模式） -->
        <button
          id="btnPlusEl"
          v-if="chatKbMode"
          class="plus-btn"
          title="添加上下文"
          @click="togglePlus"
        >
          <SvgIcon name="plus" :width="16" :height="16" color="#464555" />
        </button>

        <!-- ＋号弹出面板 -->
        <div v-if="plusOpen" class="plus-panel" @click.stop>
          <button class="plus-item" @click="pickImages">
            <span class="plus-icon blue">
              <SvgIcon name="image" :width="16" :height="16" color="#4285f4" />
            </span>
            <span class="plus-item-text">
              <span class="plus-item-title">添加图片</span>
              <span class="plus-item-sub">支持 JPG / PNG / WebP，自动识别</span>
            </span>
            <span class="plus-arrow">›</span>
          </button>
          <button class="plus-item" @click="pickFiles">
            <span class="plus-icon violet">
              <SvgIcon name="file" :width="16" :height="16" color="#7c3aed" />
            </span>
            <span class="plus-item-text">
              <span class="plus-item-title">添加文件</span>
              <span class="plus-item-sub">PDF / Word / TXT，其他格式走知识库</span>
            </span>
            <span class="plus-arrow">›</span>
          </button>
        </div>

        <!-- 键盘模式：输入框（流式期间也可输入，发送即入队）；textarea 自动换行撑高 -->
        <template v-if="chatKbMode">
          <textarea
            ref="inputEl"
            v-model="inputText"
            rows="1"
            class="input-field"
            placeholder="问我任何问题..."
            @input="autoResize"
            @keydown.enter="handleEnter"
            @compositionstart="isComposing = true"
            @compositionend="isComposing = false"
          ></textarea>
          <!-- 主按钮状态机：发送 / 暂停 / 麦克风 / 转写中 -->
          <button
            class="icon-button"
            :class="mainBtnState === 'pause' ? 'abort-btn' : mainBtnState === 'send' ? 'send-btn' : ''"
            :disabled="mainBtnState === 'busy'"
            :title="mainBtnState === 'pause' ? '暂停' : mainBtnState === 'send' ? '发送' : '语音提问'"
            @click="onMainBtnClick"
          >
            <template v-if="mainBtnState === 'send'">
              <SvgIcon name="send" :width="22" :height="22" color="currentColor" />
            </template>
            <template v-else-if="mainBtnState === 'pause'">
              <div class="dot-inner" />
            </template>
            <template v-else-if="mainBtnState === 'busy'">
              <SvgIcon name="loading-circle" :width="20" :height="20" color="currentColor" />
            </template>
            <template v-else>
              <SvgIcon name="mic" :width="22" :height="22" color="currentColor" />
            </template>
          </button>
        </template>

        <!-- 语音模式：按住说话 -->
        <template v-else>
          <button
            :class="['voice-btn', { recording: recordingState === 'recording' }]"
            :disabled="recordingState === 'transcribing' || isStreaming"
            @mousedown.prevent="onVoicePress"
            @mouseup.prevent="onVoiceRelease"
            @mouseleave="recordingState === 'recording' && onVoiceRelease()"
            @touchstart.prevent="onVoicePress"
            @touchend.prevent="onVoiceRelease"
            @touchcancel="onVoiceRelease"
          >
            <SvgIcon
              name="voice"
              :width="16"
              :height="16"
              :color="recordingState === 'recording' ? '#fff' : 'var(--primary)'"
            />
            {{
              recordingState === 'transcribing'
                ? '语音识别中...'
                : recordingState === 'recording'
                  ? '松开结束'
                  : '按住说话'
            }}
          </button>
          <button class="kb-toggle-btn icon-button" @click="chatKbMode = true">
            <SvgIcon name="keyboard" :width="24" :height="24" color="#464555" />
          </button>
        </template>

        <!-- 文件选择器（＋号面板复用） -->
        <input
          ref="fileInputRef"
          type="file"
          class="hidden-input"
          multiple
          :accept="fileAccept"
          @change="onFilesChange"
        />
      </div>
      <div class="input-tip">内容由AI生成，仅供参考</div>
    </div>
  </div>
</template>

<style scoped>
.chat-bottom-section {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  background: #fff;
  border-top: 1px solid var(--border-normal);
}

/* 录音遮罩 */
.recording-overlay {
  position: fixed;
  bottom: 0;
  left: 50%;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  width: 100%;
  height: 100vh;
  max-width: 430px;
  transform: translateX(-50%);
  pointer-events: none;
}

.recording-bg {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    to top,
    #4a90ff 0%,
    #63b1ff 30%,
    rgb(99 177 255 / 10%) 70%,
    transparent 100%
  );
  opacity: 0.9;
}

.recording-panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 24px;
  align-items: center;
  padding: 40px 0 60px;
}

.waveform-container {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 3px;
  width: 200px;
  height: 40px;
}

.waveform-bar {
  min-height: 4px;
  width: 3px;
  border-radius: 2px;
  background: #fff;
  opacity: 0.8;
}

.recording-hint {
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  text-shadow: 0 1px 3px rgb(0 0 0 / 20%);
  opacity: 0.9;
}

.input-wrap {
  position: relative;
  padding: 10px 12px 6px;
}

/* 附件 chips */
.ctx-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

/* 待发送队列 */
.queue-bar {
  padding: 6px 8px;
  border: 1px dashed rgb(50 104 255 / 30%);
  border-radius: var(--radius-sm);
  background: rgb(50 104 255 / 4%);
}

.queue-label {
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 700;
}

.queue-idx {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
}

.ctx-chip {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 4px 6px 4px 10px;
  border: 1px solid rgb(50 104 255 / 20%);
  border-radius: var(--radius-full);
  background: rgb(50 104 255 / 6%);
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 600;
}

.ctx-rm {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
}

.ctx-rm:hover {
  background: rgb(0 0 0 / 6%);
}

.ctx-count {
  color: var(--text-hint);
  font-size: 11px;
}

/* 输入行 */
.input-row {
  display: flex;
  gap: 6px;
  align-items: flex-end; /* 多行时按钮贴底 */
  padding: 4px 6px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-input);
  transition: border-color 0.15s;
}

.input-row:focus-within {
  border-color: var(--primary);
}

/* 左侧＋号 */
.plus-btn {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: #464555;
  cursor: pointer;
  transition: background 0.15s;
}

.plus-btn:hover {
  background: rgb(0 0 0 / 6%);
}

/* ＋号弹出面板 */
.plus-panel {
  position: absolute;
  bottom: calc(100% + 10px);
  left: 6px;
  z-index: 30;
  width: 300px;
  overflow: hidden;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: #fff;
  box-shadow: 0 12px 40px rgb(15 31 58 / 16%);
}

.plus-item {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  padding: 12px 14px;
  border: none;
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: background 0.15s;
}

.plus-item:hover {
  background: var(--bg-chat-dark);
}

.plus-icon {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
}

.plus-icon.blue {
  background: var(--icon-blue-bg);
}

.plus-icon.violet {
  background: rgb(124 58 237 / 10%);
}

.plus-item-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.plus-item-title {
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 700;
}

.plus-item-sub {
  color: var(--text-hint);
  font-size: 11px;
}

.plus-arrow {
  color: var(--text-hint);
  font-size: 16px;
}

.hidden-input {
  display: none;
}

.input-field {
  display: block;
  flex: 1;
  padding: 8px 10px;
  border: none;
  background: transparent;
  color: var(--text-primary);
  font-size: 14px;
  line-height: 20px;
  font-family: inherit;
  outline: none;
  resize: none;
  overflow-y: auto;
  max-height: 116px; /* 约 5 行，超出内部滚动 */
}

.icon-button {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: #464555;
  cursor: pointer;
  transition: background 0.15s;
}

/* 发送/暂停按钮：同款蓝色（暂停=方形暂停符号） */
.send-btn {
  background: var(--primary);
  color: #fff;
}

.abort-btn {
  background: var(--primary) !important;
  color: #fff;
}

.abort-btn .dot-inner {
  width: 12px;
  height: 12px;
  border-radius: 2px;
  background: #fff;
}

.icon-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* 语音模式按钮 */
.voice-btn {
  display: flex;
  flex: 1;
  justify-content: center;
  align-items: center;
  gap: 6px;
  height: 40px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-input);
  color: var(--primary);
  font-size: 14px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.15s;
  user-select: none;
}

.voice-btn.recording {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.voice-btn:disabled {
  opacity: 0.6;
}

.input-tip {
  margin-top: 5px;
  color: var(--text-hint);
  font-size: 11px;
  text-align: center;
}

/* 桌面全屏布局：输入区放大 */
@media (width >= 1024px) {
  .input-wrap {
    padding: 14px 16px 10px;
  }

  .input-row {
    padding: 6px 10px;
  }

  .input-field {
    padding: 12px 14px;
    font-size: 15px;
    line-height: 20px;
    max-height: 124px;
  }

  .plus-btn,
  .icon-button {
    width: 42px;
    height: 42px;
  }

  .input-tip {
    font-size: 12px;
  }
}
</style>