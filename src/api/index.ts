import axios from 'axios'
import type { AgentFrame, AssetInfo, SendMessageRequest } from '@/types'

const http = axios.create({
  baseURL: '/api/v1',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// 响应拦截：错误统一收敛成 Error(message)
http.interceptors.response.use(
  response => response.data,
  error => {
    const detail =
      error?.response?.data?.message || error?.response?.data?.error || error?.message || '请求失败'
    return Promise.reject(new Error(detail))
  }
)

/** 创建会话 */
export async function createConversation(userId = 'web-user', channel = 'web'): Promise<string> {
  const data: { conversationId: string } = await http.post('/conversations', { userId, channel })
  return data.conversationId
}

/** 上传资产（图片/语音） */
export async function uploadAsset(file: File): Promise<AssetInfo> {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch('/api/v1/uploads', { method: 'POST', body: form })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const j = await res.json()
      if (j?.message) detail = j.message
    } catch {
      /* 非 JSON 错误体 */
    }
    throw new Error(`上传失败：${detail}`)
  }
  return res.json()
}

/** 反馈（fire-and-forget；一轮一评：携带轮次序号，后端按轮次幂等 first-wins） */
export function sendFeedback(
  conversationId: string,
  rating: 'good' | 'bad',
  turnSeq: number | null,
  turnId?: string
): void {
  http
    .post(`/conversations/${conversationId}/feedback`, { rating, turnSeq, turnId })
    .catch(() => {
      /* 反馈失败不打扰用户 */
    })
}

/** 会话标题（首个 turn 后后端异步生成：LLM 优先，兜底为首条消息截断） */
export async function fetchConversationTitle(conversationId: string): Promise<string> {
  const data: { title: string } = await http.get(`/conversations/${conversationId}/title`)
  return data.title || ''
}

function newMsgId(): string {
  return (
    (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2)) +
    '-' +
    Date.now().toString(36)
  )
}

/** 解析一帧 SSE */
function parseFrame(raw: string): AgentFrame | null {
  if (!raw) return null
  let event = 'message'
  let seq = ''
  let data = ''
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('id:')) seq = line.slice(3).trim()
    else if (line.startsWith('data:')) data += line.slice(5).trim()
  }
  if (!data) return null
  try {
    return { seq, event, payload: JSON.parse(data) }
  } catch {
    return null // 脏帧丢弃（与后端"无崩溃原则"对齐的前端容错）
  }
}

/**
 * 发送消息并逐帧回调（POST-SSE，fetch+ReadableStream 手工解析）。
 * 支持通过 AbortSignal 中断；服务端收流后 resolve。
 */
export async function streamChat(
  conversationId: string,
  message: SendMessageRequest,
  onFrame: (frame: AgentFrame) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`/api/v1/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json;charset=UTF-8' },
    body: JSON.stringify({ clientMsgId: newMsgId(), ...message }),
    signal,
  })

  if (!res.ok || !res.body) {
    let errText = `HTTP ${res.status}`
    try {
      const j = await res.json()
      if (j?.message) errText += ` ${j.message}`
    } catch {
      /* ignore */
    }
    onFrame({ seq: '', event: 'error', payload: { code: 'HTTP_ERROR', message: errText } })
    return
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    let sep: number
    while ((sep = buffer.indexOf('\n\n')) >= 0) {
      const raw = buffer.slice(0, sep).trim()
      buffer = buffer.slice(sep + 2)
      const frame = parseFrame(raw)
      if (frame) onFrame(frame)
    }
  }
}

export const conversationApi = { create: createConversation }
export const assetApi = { upload: uploadAsset }
export const feedbackApi = { send: sendFeedback }
export const titleApi = { fetch: fetchConversationTitle }
export const chatApi = { streamChat }
