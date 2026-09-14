/** 富媒体附件（PRODUCT_CARD/DOCUMENT/LINK/IMAGE） */
export interface Attachment {
  kind: 'PRODUCT_CARD' | 'DOCUMENT' | 'LINK' | 'IMAGE'
  title: string
  /** 稳定业务引用，如 product:P102 / doc:D55 */
  assetRef: string
  url: string
  /** 推送时的文本偏移：渲染按此位置插入卡片，保持后端响应顺序 */
  at?: number
  meta: {
    detailUrl?: string
    specs?: Record<string, string>
    format?: string
    size?: string
  }
}

/** 知识引用 */
export interface Citation {
  refIndex: number
  docId: string
  title: string
  page?: number
  snippet: string
}

/** 澄清选项 */
export interface ClarifyOption {
  id: string
  label: string
  hint?: string
}

/** 澄清作答：选项 id（自由输入为 null）+ 补充/自定义文本 + 用户气泡展示文案 */
export interface ClarifyAnswer {
  optionId: string | null
  text: string
  display: string
}

/** 消息角色 */
export type MessageRole = 'user' | 'assistant'

/** 工具链状态展示 */
export type TimelineItem =
  | { kind: 'think'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; tool: string; state: string; durationMs?: number | null; error?: string | null; query?: string | null; result?: string | null }

export interface ToolStatusItem {
  tool: string
  state: 'started' | 'finished' | 'failed'
  durationMs?: number | null
  error?: string | null
}

/** 会话消息（前端渲染模型） */
export interface ChatMessage {
  id: string
  role: MessageRole
  /** 文本内容（assistant 为流式聚合） */
  text: string
  /** 用户消息携带的图片 assetId */
  imageAssetIds?: string[]
  timestamp: number
  /** 后端轮次 id（turn.started 帧携带；旧消息为空） */
  turnId?: string
  /** 后端轮次序号（turn.completed 帧携带，对齐历史表 turn_seq；null = 无法反馈的轮次） */
  turnSeq?: number | null
  /** 点赞/点踩结果：确认后锁定，不可再次反馈 */
  feedback?: 'good' | 'bad' | null
  /** Agent 步骤时间线：思考 / 工具调用按发生顺序（新协议才有，旧消息为空） */
  timeline?: TimelineItem[]
  /** 时间线折叠态（用户手动设置后持久化：切换会话/刷新保持） */
  timelineCollapsed?: boolean

  /** ==== assistant 专属 ==== */
  isStreaming?: boolean
  /** 派生工具状态：waiting(等首包) / searching(工具执行中) / done */
  toolStatus?: 'waiting' | 'searching' | 'done'
  tools: ToolStatusItem[]
  attachments: Attachment[]
  citations: Citation[] | null
  clarify: {
    question: string
    options: ClarifyOption[]
    /** 已确认的选项 id（自由输入为 null）；null=未确认 */
    chosen: string | null
    /** 已确认答案的展示文案（选项文案或用户补充的文本）；确认后选项锁定不可再点 */
    chosenText?: string | null
    /** 未作答澄清却被后续普通消息跳过：卡片锁定并显示"已忽略选项" */
    ignored?: boolean
  } | null
  degraded: { code: string; tip: string } | null
  error: string | null
  usage: { model: string; in: number; out: number } | null
  finishReason: string | null
}

/** 后端 SSE 帧（event 名与 data payload 同构） */
export interface AgentFrame {
  seq: string
  event: string
  payload: Record<string, any> & { type?: string }
}

/** 发送消息请求体 */
export interface SendMessageRequest {
  kind: 'TEXT' | 'IMAGE' | 'AUDIO' | 'CLARIFY_ANSWER'
  text?: string
  imageAssetIds?: string[]
  audioAssetId?: string
  clarifyOptionId?: string
  /** 重新生成标记：后端先丢弃最后一轮问答，旧回答不进入 LLM 上下文 */
  regenerate?: boolean
}

/** 资产上传返回 */
export interface AssetInfo {
  assetId: string
  kind: string
  contentType: string
  bytes: number
}

/** 排队等待发送的消息（当前回合结束后自动发出） */
export interface QueuedMessage {
  id: string
  kind: 'TEXT' | 'IMAGE' | 'AUDIO' | 'CLARIFY_ANSWER'
  text?: string
  imageAssetIds?: string[]
  audioAssetId?: string
  clarifyOptionId?: string
  /** 队列 chip 展示文案 */
  previewText: string
}
