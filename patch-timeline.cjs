const fs = require('fs')
const p = 'src/components/StepTimeline.vue'
let s = fs.readFileSync(p, 'utf8')

const BT = String.fromCharCode(96) // 反引号
const oldScript = [
  "const running = computed(() => props.items.some(i => i.kind === 'tool' && i.state === 'started'))",
  '',
  "/** 折叠态摘要文案：进行中→「正在处理」，有检索→「检索完成」，否则「已完成 N 步」 */",
  'const summaryText = computed(() => {',
  "  if (running.value) return '正在处理…'",
  "  const search = props.items.find(i => i.kind === 'tool' && SEARCH_TOOLS.has(i.tool) && i.state !== 'started')",
  "  if (search) return '检索完成'",
  "  const tools = props.items.filter(i => i.kind === 'tool').length",
  '  return tools ? ' + BT + '已完成 ' + BT + '${tools} 步' + BT + " : '思考完成'",
  '})',
].join('\n')

const newScript = [
  "const running = computed(() => props.items.some(i => i.kind === 'tool' && i.state === 'started'))",
  '',
  '/** 是否进行中（整轮未结束且正文未开始输出）：头部显示实时活动文案并扫光 */',
  'const inProgress = computed(() => !props.done && !props.answerStarted)',
  '',
  '/** 进行中文案：随当前触发的步骤变化——工具运行→「正在知识检索…」；思考输出→「思考中…」 */',
  'const activityText = computed(() => {',
  '  const last = props.items[props.items.length - 1]',
  "  if (last?.kind === 'tool' && last.state === 'started') {",
  '    return ' + BT + '正在${labelOf(last)}…' + BT,
  '  }',
  "  if (last) return '思考中…'",
  "  return '正在处理…'",
  '})',
  '',
  '/** 头部文案：进行中显示实时活动（思考中…/正在知识检索…）；结束或正文开始显示结果摘要 */',
  'const summaryText = computed(() => {',
  '  if (inProgress.value) return activityText.value',
  "  const search = props.items.find(i => i.kind === 'tool' && SEARCH_TOOLS.has(i.tool) && i.state !== 'started')",
  "  if (search) return '检索完成'",
  "  const tools = props.items.filter(i => i.kind === 'tool').length",
  '  return tools ? ' + BT + '已完成 ' + BT + '${tools} 步' + BT + " : '思考完成'",
  '})',
].join('\n')

if (!s.includes(oldScript)) {
  console.error('SCRIPT NOT FOUND')
  process.exit(1)
}
s = s.replace(oldScript, newScript)

const oldHead = '<span class="head-text" :class="{ running }">{{ summaryText }}</span>'
const newHead = '<span class="head-text" :class="{ running: inProgress }">{{ summaryText }}</span>'
if (!s.includes(oldHead)) {
  console.error('HEAD NOT FOUND')
  process.exit(1)
}
s = s.replace(oldHead, newHead)

const oldCount = '<span class="head-count">{{ items.filter(i => i.kind === \'tool\').length }} 个步骤</span>'
const newCount = '<span v-if="!inProgress" class="head-count">{{ items.filter(i => i.kind === \'tool\').length }} 个步骤</span>'
if (!s.includes(oldCount)) {
  console.error('COUNT NOT FOUND')
  process.exit(1)
}
s = s.replace(oldCount, newCount)

fs.writeFileSync(p, s)
console.log('StepTimeline updated | inProgress:', /inProgress/.test(s), '| activityText:', /activityText/.test(s))
