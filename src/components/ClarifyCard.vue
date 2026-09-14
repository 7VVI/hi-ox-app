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
    <div class="clarify-q">{{ clarify.question }}</div>

    <!-- 已确认/已忽略：只读展示结果，选项不可再点 -->
    <div v-if="locked" class="clarify-answer">
      <span class="opt-no done-mark">✓</span>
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

    <!-- 待确认：圆形编号选项（标题 + 说明两行）+ 末行自由输入 + 确认 -->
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
          <span class="opt-body stacked">
            <span class="opt-label">{{ o.label }}</span>
            <span v-if="o.hint" class="opt-hint">{{ o.hint }}</span>
          </span>
        </button>

        <div class="clarify-row custom-row" :class="{ filled: customPicked }">
          <span class="opt-no">{{ clarify.options.length + 1 }}</span>
          <span class="opt-body stacked custom-body">
            <input
              v-model="customText"
              class="custom-input"
              type="text"
              placeholder="输入你的回答..."
              @focus="onCustomFocus"
            />
            <span class="opt-hint custom-hint">如果以上都不符，或需要其他信息，您可以在这里输入</span>
          </span>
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
/* 澄清卡片：白底融入消息区，选项之间以极浅分隔线区隔（无外框） */
.clarify-card {
  margin: 10px 0 12px;
}

.clarify-q {
  margin-bottom: 6px;
  padding: 0 10px;
  color: #1a1f36;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.6;
}

.clarify-opts {
  display: block;
}

/* 选项行：圆形编号徽标 + 标题/说明两行；行间一条浅分隔线 */
.clarify-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  width: 100%;
  padding: 12px 10px;
  border: none;
  border-bottom: 1px solid #eef2f8;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition:
    background 0.15s,
    box-shadow 0.15s;
}

.clarify-row:first-child {
  border-top: 1px solid #eef2f8;
}

/* 悬停/选中：淡蓝底 + 内描边（即参考图中的高亮态） */
.clarify-row:hover,
.clarify-row.picked {
  background: #f3f7fe;
  box-shadow: inset 0 0 0 1px #a9c8fd;
}

/* 圆形编号徽标 */
.opt-no {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: #e5edfb;
  color: #576182;
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  transition:
    background 0.15s,
    color 0.15s;
}

.clarify-row:hover .opt-no,
.clarify-row.picked .opt-no {
  background: #3d8afe;
  color: #fff;
}

/* 标题 + 说明两行 */
.opt-body {
  display: inline;
  line-height: 1.6;
}

.opt-body.stacked {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.opt-label {
  color: #1a1f36;
  font-size: 14px;
  font-weight: 600;
}

.opt-ignored {
  color: #6b7798;
  font-weight: 400;
}

.opt-hint {
  color: #6b7798;
  font-size: 12.5px;
  font-weight: 400;
  line-height: 1.5;
}

/* 末行自由输入：徽标 + 全宽输入 + 说明 */
.custom-row {
  cursor: text;
}

.custom-body {
  flex: 1;
}

.custom-input {
  width: 100%;
  padding: 0;
  border: none;
  outline: none;
  background: transparent;
  color: #1a1f36;
  font-family: inherit;
  font-size: 14px;
  line-height: 1.6;
}

.custom-input::placeholder {
  color: #5a6484;
}

.custom-hint {
  color: #9093aa;
}

/* 确认按钮：实心蓝胶囊 */
.clarify-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
  padding: 0 10px;
}

.clarify-confirm {
  padding: 7px 26px;
  border: none;
  border-radius: 9999px;
  background: var(--primary);
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background 0.15s,
    color 0.15s;
}

.clarify-confirm:hover:not(:disabled) {
  background: #2456e0;
}

.clarify-confirm:disabled {
  background: #eef1f6;
  color: #a8b0bd;
  cursor: not-allowed;
}

/* 已确认态：淡蓝底 + 内描边，右侧「已确认」徽标 */
.clarify-answer {
  position: relative;
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 12px 64px 12px 10px;
  border-radius: 10px;
  background: #f3f7fe;
  box-shadow: inset 0 0 0 1px #cfe0fd;
}

.done-mark {
  background: #3d8afe;
  color: #fff;
  font-size: 12px;
}

.clarify-done-chip {
  position: absolute;
  top: 50%;
  right: 10px;
  padding: 2px 10px;
  border-radius: 9999px;
  background: #e5edfb;
  color: #3d8afe;
  font-size: 10.5px;
  font-weight: 500;
  transform: translateY(-50%);
}
</style>
