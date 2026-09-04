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

/** 消息角色 */
export type MessageRole = 'user' | 'assistant'

/** 工具链状态展示 */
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

  /** ==== assistant 专属 ==== */
  isStreaming?: boolean
  /** 派生工具状态：waiting(等首包) / searching(工具执行中) / done */
  toolStatus?: 'waiting' | 'searching' | 'done'
  tools: ToolStatusItem[]
  attachments: Attachment[]
  citations: Citation[] | null
  clarify: { question: string; options: ClarifyOption[]; chosen: string | null } | null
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
