<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ClarifyAnswer, ClarifyOption } from '@/types'

const props = defineProps<{
  clarify: {
    question: string
    options: ClarifyOption[]
    chosen: string | null
    chosenText?: string | null
    ignored?: boolean
  }
  /** 问题已作为助手正文（delta.text）显示时置 true：卡片不再重复展示问题 */
  hideQuestion?: boolean
}>()

const emit = defineEmits<{
  confirm: [answer: ClarifyAnswer]
}>()

/** 本地选择态：与自由输入互斥（选选项清空输入，输入清空选项） */
const selectedId = ref<string | null>(null)
const customText = ref('')

/** 已确认/已忽略：整卡只读，仅展示结果 */
const locked = computed(
  () => props.clarify.chosen != null || !!props.clarify.chosenText || !!props.clarify.ignored,
)
const chosenOption = computed(
  () => props.clarify.options.find(o => o.id === props.clarify.chosen) ?? null,
)
const customPicked = computed(() => !selectedId.value && customText.value.trim().length > 0)
const canConfirm = computed(() => !!selectedId.value || customPicked.value)

function pick(opt: ClarifyOption): void {
  if (locked.value) return
  selectedId.value = opt.id
  customText.value = ''
}

/** 点进输入框立即解除选项选中态（不等输入文字） */
function onCustomFocus(): void {
  if (locked.value) return
  selectedId.value = null
}

function confirm(): void {
  if (locked.value || !canConfirm.value) return
  const supplement = customText.value.trim()
  if (selectedId.value) {
    const opt = props.clarify.options.find(o => o.id === selectedId.value)
    emit('confirm', {
      optionId: selectedId.value,
      text: supplement,
      display: opt ? optLabel(opt) : supplement,
    })
    return
  }
  emit('confirm', { optionId: null, text: supplement, display: supplement })
}

function optLabel(opt: ClarifyOption): string {
  return opt.hint ? `${opt.label}（${opt.hint}）` : opt.label
}
</script>

<template>
  <div class="clarify-card">
    <div v-if="!props.hideQuestion" class="clarify-q">{{ clarify.question }}</div>

    <!-- 已确认/已忽略：只读展示结果，选项不可再点 -->
    <div v-if="locked" class="clarify-answer">
      <div class="opt-body stacked">
        <template v-if="props.clarify.ignored">
          <span class="opt-label opt-ignored">已忽略选项</span>
        </template>
        <template v-else>
          <span class="opt-label">{{ chosenOption ? chosenOption.label : clarify.chosenText }}</span>
          <span v-if="chosenOption?.hint" class="opt-hint">{{ chosenOption.hint }}</span>
        </template>
      </div>
      <span class="clarify-done-chip">{{ props.clarify.ignored ? '已忽略' : '已确认' }}</span>
    </div>

    <!-- 待确认：编号竖排选项 + 末行自由输入 + 确认按钮 -->
    <template v-else>
      <div class="clarify-opts">
        <button
          v-for="(o, i) in clarify.options"
          :key="o.id"
          class="clarify-row"
          :class="{ picked: selectedId === o.id }"
          type="button"
          @click="pick(o)"
        >
          <span class="opt-no">{{ i + 1 }}</span>
          <span class="opt-body">
            <span class="opt-label">{{ o.label }}</span>
            <span v-if="o.hint" class="opt-hint"> {{ o.hint }}</span>
          </span>
        </button>

        <div class="clarify-row custom-row" :class="{ filled: customPicked }">
          <span class="opt-no">{{ clarify.options.length + 1 }}</span>
          <input
            v-model="customText"
            class="custom-input"
            type="text"
            placeholder="输入你的回答..."
            @focus="onCustomFocus"
          />
        </div>
      </div>

      <div class="clarify-footer">
        <button class="clarify-confirm" :disabled="!canConfirm" type="button" @click="confirm">
          确认
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* 卡片：保持灰白底 + 蓝色虚线边框 */
.clarify-card {
  margin: 8px 0;
  padding: 12px 14px;
  border: 1px dashed var(--primary);
  border-radius: var(--radius-sm);
  background: var(--bg-chat-dark);
}

.clarify-q {
  margin-bottom: 10px;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
}

.clarify-opts {
  display: grid;
  gap: 8px;
}

/* 选项行：编号 + 加粗标签 + 灰色说明（同一行），蓝色边框 */
.clarify-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--primary);
  border-radius: var(--radius-sm);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition:
    background 0.15s,
    color 0.15s;
}

.clarify-row:hover {
  background: rgb(50 104 255 / 6%);
}

.clarify-row.picked {
  background: var(--primary);
}

.clarify-row.picked .opt-no,
.clarify-row.picked .opt-label {
  color: #fff;
}

.clarify-row.picked .opt-hint {
  color: rgb(255 255 255 / 75%);
}

.opt-no {
  flex-shrink: 0;
  min-width: 16px;
  color: var(--text-hint);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.opt-body {
  display: inline;
  line-height: 1.7;
}

.opt-body.stacked {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.opt-label {
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
}

.opt-ignored {
  color: var(--text-secondary);
  font-weight: 400;
}

.opt-body:not(.stacked) .opt-hint {
  /* 与前面选项文字保持约一个空格的距离，不依赖模板空白字符（会被压缩） */
  margin-left: 6px;
}

.opt-hint {
  color: var(--text-secondary);
  font-size: 12.5px;
  font-weight: 400;
}

/* 末行自由输入：聚焦/有内容时轻蓝底；序号转主色加粗（不用蓝底白字，保持可读） */
.custom-row {
  align-items: center;
  cursor: text;
}

.custom-row:focus-within,
.custom-row.filled {
  background: rgb(50 104 255 / 6%);
}

.custom-row:focus-within .opt-no,
.custom-row.filled .opt-no {
  color: var(--primary);
  font-weight: 600;
}

.custom-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text-primary);
  font-size: 13px;
}

.custom-input::placeholder {
  color: var(--text-hint);
}

/* 确认按钮：蓝色边框字体的幽灵按钮 */
.clarify-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}

.clarify-confirm {
  padding: 5px 24px;
  border: 1px solid var(--primary);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--primary);
  font-size: 12.5px;
  cursor: pointer;
  transition:
    background 0.15s,
    color 0.15s;
}

.clarify-confirm:hover:not(:disabled) {
  background: var(--primary);
  color: #fff;
}

.clarify-confirm:disabled {
  border-color: var(--border-normal);
  color: var(--text-hint);
  cursor: not-allowed;
}

/* 已确认态：与未选选项行同样的蓝色边框与内距（无底色、无序号），右侧留出徽标位 */
.clarify-answer {
  position: relative;
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 8px 64px 8px 12px;
  border: 1px solid var(--primary);
  border-radius: var(--radius-sm);
}

.clarify-done-chip {
  position: absolute;
  top: 50%;
  right: 10px;
  padding: 1px 8px;
  border: 1px solid var(--primary);
  border-radius: var(--radius-full);
  color: var(--primary);
  font-size: 10.5px;
  transform: translateY(-50%);
}
</style>
