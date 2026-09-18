<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TimelineItem } from '@/types'

/**
 * Agent 步骤时间线（对齐 hi-ox-agent 的 AgentTimeline 观感）：
 * - 顶部一行「折叠/展开」头：左侧文字随状态切换（进行中=扫光文案，完成=摘要），右侧箭头可点开合；
 * - 行内按发生顺序渲染：思考（灯泡图标，逐句）/ 说明（loop 解说词，气泡）/ 工具调用
 *   （检索=文档、其它=扳手、澄清=问号…），不同类型前缀图标不同；进行中的行文字扫光；
 * - 结论正文开始输出后自动折叠；整轮真正结束（done）才追加「完成」节点。
 */
const props = defineProps<{
  items: TimelineItem[]
  /** 结论正文是否已开始输出（正文开始即自动折叠） */
  answerStarted: boolean
  /** 整轮是否已真正结束（turn.completed）：只有结束后才显示「完成」节点 */
  done: boolean
  /** 折叠态（消息上持久化，undefined/null = 用户未手动设置过） */
  collapsedState?: boolean | null
}>()

const emit = defineEmits<{
  /** 折叠态变化：上层存到消息上，切换会话/刷新后保持 */
  collapseChange: [collapsed: boolean]
}>()

const TOOL_LABEL: Record<string, string> = {
  knowledge_search: '知识检索',
  product_catalog: '产品目录',
  document_delivery: '文档检索',
  web_search: '联网搜索',
  ask_clarify: '澄清',
  transfer_human: '转人工',
  create_ticket: '建工单',
  skill: '加载技能',
  read_skill_file: '读取技能文件',
}

/** 图标族：检索 / 工具 / 澄清 / 思考。 */
type IconKind = 'search' | 'tool' | 'ask' | 'think' | 'text'
const SEARCH_TOOLS = new Set(['knowledge_search', 'web_search', 'document_delivery'])

function iconOf(item: TimelineItem): IconKind {
  if (item.kind === 'think') return 'think'
  if (item.kind === 'text') return 'text'
  if (item.tool === 'ask_clarify' || item.tool === 'transfer_human') return 'ask'
  return SEARCH_TOOLS.has(item.tool) ? 'search' : 'tool'
}

function labelOf(item: TimelineItem): string {
  if (item.kind === 'think') return '思考'
  if (item.kind === 'text') return '说明'
  return TOOL_LABEL[item.tool] || item.tool
}

/** 工具行第一行：检索关键字（多个以 | 分割，两侧加「」）。 */
function keywordsOf(item: TimelineItem): string {
  return item.kind === 'tool' && item.query ? `「${item.query}」` : ''
}

/**
 * 工具行第二行：结果摘要（如「找到 4 个结果」）；进行中不展示。
 * 展示侧兜底规范：去掉历史数据里的「[工具名]」前缀、取首行、
 * 并把「找到 N 条证据」归一为「找到 N 个结果」。
 */
function resultOf(item: TimelineItem): string {
  if (item.kind !== 'tool' || item.state === 'started') return ''
  const raw = item.result || ''
  if (!raw) return ''
  const first = raw.replace(/^\[[^\]]+\]\s*/, '').split('\n')[0].trim()
  const found = first.match(/找到\s*(\d+)\s*条证据/)
  return found ? `找到 ${found[1]} 个结果` : first
}

/** 思考行展开态（按渲染下标）：点击展开全文，再点折叠 */
const expandedThink = ref(new Set<number>())

function toggleThink(i: number): void {
  const next = new Set(expandedThink.value)
  if (next.has(i)) {
    next.delete(i)
  } else {
    next.add(i)
  }
  expandedThink.value = next
}

const running = computed(() => props.items.some(i => i.kind === 'tool' && i.state === 'started'))

/** 是否进行中（整轮未结束且正文未开始输出）：头部显示实时活动文案并扫光 */
const inProgress = computed(() => !props.done && !props.answerStarted)

/** 进行中文案：随当前触发的步骤变化——工具运行→「正在知识检索…」；思考输出→「思考中…」 */
const activityText = computed(() => {
  const last = props.items[props.items.length - 1]
  if (last?.kind === 'tool' && last.state === 'started') {
    return `正在${labelOf(last)}…`
  }
  if (last) return '思考中…'
  return '正在处理…'
})

/** 头部文案：进行中显示实时活动；结束或正文开始显示结果摘要 */
const summaryText = computed(() => {
  if (inProgress.value) return activityText.value
  const search = props.items.find(i => i.kind === 'tool' && SEARCH_TOOLS.has(i.tool) && i.state !== 'started')
  if (search) return '检索完成'
  const tools = props.items.filter(i => i.kind === 'tool').length
  return tools ? `已完成 ${tools} 步` : '思考完成'
})

/**
 * 折叠态：优先取消息上持久化的用户选择（collapsedState），未设置时按 answerStarted 推断
 * （正文已输出=折叠）。任何变化都会 emit 回上层存到消息上——切换会话/刷新后保持原样。
 */
const collapsed = ref(props.collapsedState ?? props.answerStarted)

function setCollapsed(v: boolean): void {
  if (collapsed.value === v) {
    return
  }
  collapsed.value = v
  emit('collapseChange', v)
}

function toggleCollapsed(): void {
  setCollapsed(!collapsed.value)
}

// 外部（消息数据）变化时同步，保证与持久化状态一致
watch(
  () => props.collapsedState,
  v => {
    if (v != null && v !== collapsed.value) {
      collapsed.value = v
    }
  },
)

// 结论开始输出 → 自动折叠（实时流下同样生效）
watch(
  () => props.answerStarted,
  started => {
    if (started) setCollapsed(true)
  },
)

// 新一轮步骤进入且结论尚未开始输出 → 保持展开，让用户看到实时进度
watch(
  () => props.items.length,
  () => {
    if (!props.answerStarted) setCollapsed(false)
  },
)

// 整轮结束 → 收起时间线（结论已在正文区完整呈现）
watch(
  () => props.done,
  finished => {
    if (finished) setCollapsed(true)
  },
)

/** 有内容才显示（思考/工具都没有时不占位） */
const hasItems = computed(() => props.items.length > 0)

/** 顶部折叠头的右侧图标：折叠时朝下（可展开），展开时朝上（可收起） */
const showHeader = computed(() => hasItems.value)
</script>

<template>
  <div v-if="showHeader" class="step-timeline">
    <!-- 顶部：折叠/展开头（左侧状态文案 + 右侧箭头，整行可点） -->
    <button class="timeline-head" type="button" @click="toggleCollapsed">
      <span class="head-text" :class="{ running: inProgress }">{{ summaryText }}</span>
      <span v-if="!inProgress" class="head-count">{{ items.filter(i => i.kind === 'tool').length }} 个步骤</span>
      <svg class="head-arrow" :class="{ up: !collapsed }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
    </button>

    <!-- 步骤列表：思考 / 工具，按发生顺序 -->
    <div v-show="!collapsed" class="timeline-body">
      <div
        v-for="(item, i) in items"
        :key="i"
        class="step-row"
        :class="{ pending: item.kind === 'tool' && item.state === 'started', last: i === items.length - 1 }"
      >
        <!-- 前缀图标（按类型区分） -->
        <span class="step-icon" :class="'icon--' + iconOf(item)">
          <!-- 思考：灯泡 -->
          <svg v-if="iconOf(item) === 'text'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
          <svg v-else-if="iconOf(item) === 'think'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" /></svg>
          <!-- 检索：文档 -->
          <svg v-else-if="iconOf(item) === 'search'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>
          <!-- 澄清/转人工：问号圈 -->
          <svg v-else-if="iconOf(item) === 'ask'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
          <!-- 其它工具：扳手 -->
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" /></svg>
        </span>

        <div class="step-content">
          <!-- 思考行：一行摘要（标题 + 预览，超长省略）；点击展开全文，再点折叠 -->
          <div
            v-if="item.kind === 'think'"
            class="step-line think-line"
            :class="{ expanded: expandedThink.has(i) }"
            :title="expandedThink.has(i) ? '点击折叠思考' : '点击展开思考'"
            @click="toggleThink(i)"
          >
            <span class="step-title think">思考</span>
            <span class="step-think-preview">{{ item.text }}</span>
          </div>

          <template v-else>
            <div class="step-line">
              <span
                class="step-title"
                :class="{ running: item.kind === 'tool' && item.state === 'started', failed: item.kind === 'tool' && item.state === 'failed' }"
              >{{ labelOf(item) }}</span>
              <!-- 检索关键字紧随标题右侧（同一行，超长省略） -->
              <span
                v-if="item.kind === 'tool' && keywordsOf(item)"
                class="step-keywords-inline"
                :title="keywordsOf(item)"
              >{{ keywordsOf(item) }}</span>
              <span v-if="item.kind === 'tool' && item.state === 'failed'" class="step-failed">失败</span>
            </div>
            <!-- 说明正文 / 工具结果摘要（第二行） -->
            <div v-if="item.kind === 'text'" class="step-loop-text">{{ item.text }}</div>
            <template v-else-if="item.kind === 'tool'">
              <div v-if="resultOf(item)" class="step-result" :title="resultOf(item)">{{ resultOf(item) }}</div>
            </template>
          </template>
        </div>
      </div>

      <!-- 结束节点：仅整轮真正结束（turn.completed）后出现；未完成时不出 -->
      <div v-if="done && !running && items.length" class="step-row last done-row">
        <span class="step-icon icon--done">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
        </span>
        <span class="done-text">完成</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.step-timeline {
  --step-line: rgb(28 25 23 / 14%);
  --step-icon: #b0b8c4;
  --step-text: #4b5563;
  --step-hint: #9aa2ad;
  display: flex;
  flex-direction: column;
  margin: 2px 0 10px;
}

/* 顶部折叠头 */
.timeline-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 2px;
  border: none;
  background: none;
  cursor: pointer;
  text-align: left;
}

.head-text {
  font-size: 14.5px;
  line-height: 1.55;
  color: var(--step-text);
  font-weight: 500;
}

/* 进行中：文字扫光 */
.head-text.running {
  background-image: linear-gradient(100deg, #b9bfc9 0%, #b9bfc9 36%, #24292f 50%, #b9bfc9 64%, #b9bfc9 100%);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
  animation: step-shimmer 1.5s linear infinite;
}

.head-count {
  font-size: 12.5px;
  color: var(--step-hint);
}

.head-arrow {
  margin-left: auto;
  width: 16px;
  height: 16px;
  color: var(--step-hint);
  transition: transform 0.2s;
}

.head-arrow.up {
  transform: rotate(180deg);
}

.timeline-head:hover .head-arrow {
  color: #24292f;
}

/* 步骤行 */
.timeline-body {
  display: flex;
  flex-direction: column;
  padding-top: 4px;
}

.step-row {
  position: relative;
  display: flex;
  gap: 12px;
  padding-left: 2px;
  margin-bottom: 16px;
}

/* trunk 竖线（连接各步骤的图标） */
.step-row:not(.last)::before {
  content: '';
  position: absolute;
  left: 12px;
  top: 26px;
  bottom: -19px;
  width: 0;
  border-left: 1px solid var(--step-line);
}

/* 仅进行中的行有淡入动效；已完成静态呈现 */
.step-row.pending {
  animation: step-in 0.22s ease-out;
}

.step-row.last {
  margin-bottom: 0;
}

.step-icon {
  flex-shrink: 0;
  width: 25px;
  height: 25px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 1px;
}

.step-icon svg {
  width: 19px;
  height: 19px;
}

/* 不同类型图标配色 */
.icon--text {
  color: #7f8b99;
}

.icon--think {
  color: #d9a13b;
}

.icon--search {
  color: #6b9bd1;
}

.icon--tool {
  color: #8d7ac4;
}

.icon--ask {
  color: #5fb39b;
}

.icon--done {
  color: #34a853;
}

.step-content {
  flex: 1;
  min-width: 0;
}

.step-line {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 24px;
}

.step-title {
  font-size: 14.5px;
  line-height: 1.55;
  color: var(--step-text);
  white-space: nowrap;
}

.step-title.think {
  color: var(--step-hint);
}

/* 进行中：扫光（仅处理中） */
.step-title.running {
  background-image: linear-gradient(100deg, #b9bfc9 0%, #b9bfc9 36%, #24292f 50%, #b9bfc9 64%, #b9bfc9 100%);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
  animation: step-shimmer 1.5s linear infinite;
}

.step-title.failed {
  color: #dc2626;
}

.step-failed {
  font-size: 11.5px;
  color: #dc2626;
}

/* loop 解说词正文 */
.step-loop-text {
  margin-top: 4px;
  font-size: 13.5px;
  line-height: 1.75;
  color: #6b7280;
  white-space: pre-wrap;
  word-break: break-word;
}

/* 思考行：标题 + 单行预览（超长省略号）；点击展开全文，再点折叠 */
.think-line {
  cursor: pointer;
  user-select: none;
}

.think-line:hover .step-think-preview {
  color: #6b7280;
}

.think-line.expanded {
  align-items: flex-start;
}

.step-think-preview {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--step-hint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 展开：完整思考内容换行显示 */
.think-line.expanded .step-think-preview {
  white-space: pre-wrap;
  word-break: break-word;
}

/* 工具行：第一行「标题 + 检索关键字」（关键字紧随右侧、超长省略），第二行结果数量 */
.step-keywords-inline {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  line-height: 1.55;
  color: #6b7280;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.step-result {
  margin-top: 3px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--step-hint);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.done-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.done-text {
  font-size: 14px;
  color: var(--step-hint);
}

@keyframes step-in {
  from {
    opacity: 0;
    transform: translateY(5px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes step-shimmer {
  0% {
    background-position: 100% 50%;
  }

  100% {
    background-position: -100% 50%;
  }
}
</style>
