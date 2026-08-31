<script setup lang="ts">
import { ref } from 'vue'
import SvgIcon from '@/components/SvgIcon.vue'
import { assetApi } from '@/api'
import { showToast } from '@/utils/toast'

const props = defineProps<{
  isStreaming: boolean
  canAbort?: boolean
}>()

const emit = defineEmits<{
  send: [text: string]
  sendAudio: [assetId: string]
  abort: []
}>()

const inputText = ref('')
const isComposing = ref(false)

/** voice | keyboard —— 与 hi-sense 一致的底栏双模式 */
const chatKbMode = ref(true)

/** idle / requesting / recording / transcribing */
const recordingState = ref<'idle' | 'requesting' | 'recording' | 'transcribing'>('idle')
const waveformHeights = ref<number[]>(Array.from({ length: 30 }, () => 6))

let mediaRecorder: MediaRecorder | null = null
let recorderStream: MediaStream | null = null
let waveTimer: ReturnType<typeof setInterval> | null = null
let heldTooShort = false

const hasText = () => inputText.value.trim().length > 0

function handleEnter(e: KeyboardEvent) {
  if (e.isComposing || isComposing.value) return
  if (!e.shiftKey) {
    e.preventDefault()
    handleSend()
  }
}

function handleSend() {
  const text = inputText.value.trim()
  if (!text || props.isStreaming) return
  inputText.value = ''
  emit('send', text)
}

/* ================= 语音：按住说话 → ogg/opus 上传转写 ================= */

function animateWave() {
  waveTimer = setInterval(() => {
    waveformHeights.value = waveformHeights.value.map(() => 4 + Math.random() * 32)
  }, 100)
}

async function startRecording() {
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
      submitAudio(blob, ext)
    }
    mediaRecorder.start()
    recordingState.value = 'recording'
    animateWave()
  } catch {
    recordingState.value = 'idle'
    showToast('无法访问麦克风，请检查权限')
  }
}

async function submitAudio(blob: Blob, ext: string) {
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

function stopRecording(cancel = false) {
  heldTooShort = cancel
  mediaRecorder?.state === 'recording' && mediaRecorder.stop()
}

/* 按住说话（兼容鼠标与触摸） */
function onVoicePress() {
  heldTooShort = false
  startRecording()
}

function onVoiceRelease() {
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
      <div class="input-row">
        <!-- 键盘模式 -->
        <template v-if="chatKbMode">
          <input
            v-model="inputText"
            class="input-field"
            placeholder="问我任何问题..."
            :disabled="isStreaming"
            @keydown.enter="handleEnter"
            @compositionstart="isComposing = true"
            @compositionend="isComposing = false"
          />
          <button v-if="hasText()" class="send-btn icon-button" @click="handleSend">
            <SvgIcon name="send" :width="22" :height="22" color="currentColor" />
          </button>
          <button
            v-else-if="recordingState !== 'transcribing'"
            class="mic-btn icon-button"
            @click="
              () => {
                chatKbMode = false
                onVoicePress()
              }
            "
          >
            <SvgIcon name="mic" :width="22" :height="22" color="currentColor" />
          </button>
          <button v-else class="send-btn icon-button" disabled>
            <SvgIcon name="loading-circle" :width="20" :height="20" color="currentColor" />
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

        <!-- 中断按钮 -->
        <button
          v-if="isStreaming"
          class="send-btn icon-button abort-btn"
          :disabled="!canAbort"
          @click="emit('abort')"
        >
          <div class="dot-inner" />
        </button>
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
  padding: 10px 12px 6px;
}

.input-row {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 4px 6px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-input);
  transition: border-color 0.15s;
}

.input-row:focus-within {
  border-color: var(--primary);
}

.input-field {
  flex: 1;
  height: 38px;
  padding: 0 12px;
  border: none;
  background: transparent;
  color: var(--text-primary);
  font-size: 14px;
  font-family: inherit;
  outline: none;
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

.icon-button:hover {
  background: rgb(0 0 0 / 5%);
}

.send-btn {
  background: var(--primary);
  color: #fff;
}

.send-btn:disabled {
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

/* 中断按钮 */
.abort-btn .dot-inner {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
}

.abort-btn {
  background: var(--danger) !important;
}

.input-tip {
  margin-top: 5px;
  color: var(--text-hint);
  font-size: 11px;
  text-align: center;
}
</style>
