import { reactive } from 'vue'
import { chatApi, conversationApi } from '@/api'
import type { AgentFrame, ChatMessage, QueuedMessage, SendMessageRequest } from '@/types'
import { showToast } from '@/utils/toast'

/**
 * 本地会话元信息（后端暂无会话管理 API，历史簿存 localStorage，
 * 后端 conversationId 按需懒创建）。
 */
export interface SessionMeta {
  id: string
  title: string
  updatedAt: number
}

const LS_SESSIONS = 'hi_ox_sessions_v1'
const LS_MSG = (id: string) => `hi_ox_msgs_${id}`
const MAX_PERSIST = 50

function loadSessions(): SessionMeta[] {
  try {
    const raw = localStorage.getItem(LS_SESSIONS)
    return raw ? (JSON.parse(raw) as SessionMeta[]) : []
  } catch {
    return []
  }
}

function saveSessions(list: SessionMeta[]): void {
  localStorage.setItem(LS_SESSIONS, JSON.stringify(list.slice(0, 30)))
}

function loadMessages(sessionId: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(LS_MSG(sessionId))
    return raw ? (JSON.parse(raw) as ChatMessage[]) : []
  } catch {
    return []
  }
}

function persistMessages(sessionId: string, msgs: ChatMessage[]): void {
  const slim = msgs.slice(-MAX_PERSIST).map(m => ({
    id: m.id,
    role: m.role,
    text: m.text,
    imageAssetIds: m.imageAssetIds,
    timestamp: m.timestamp,
    attachments: m.attachments,
    citations: m.citations,
    clarify: m.clarify,
    finishReason: m.finishReason,
    usage: m.usage,
    toolStatus: m.toolStatus,
    tools: m.tools,
  }))
  localStorage.setItem(LS_MSG(sessionId), JSON.stringify(slim))
}

function newId(prefix = 'msg'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function newUserMessage(text: string, imageAssetIds?: string[]): ChatMessage {
  return {
    id: newId('q'),
    role: 'user',
    text,
    imageAssetIds,
    timestamp: Date.now(),
    isStreaming: false,
    tools: [],
    attachments: [],
    citations: null,
    clarify: null,
    degraded: null,
    error: null,
    usage: null,
    finishReason: null,
  }
}

function newAssistantMessage(): ChatMessage {
  return {
    id: newId(),
    role: 'assistant',
    text: '',
    timestamp: Date.now(),
    isStreaming: true,
    toolStatus: 'waiting',
    tools: [],
    attachments: [],
    citations: null,
    clarify: null,
    degraded: null,
    error: null,
    usage: null,
    finishReason: null,
  }
}

/** 单例角色：模拟 useSession 风格的会话管理（与 hi-sense 目录约定一致）。 */
export function useStreamChat() {
  const state = reactive({
    /** 历史会话簿（新在前） */
    sessions: loadSessions() as SessionMeta[],
    currentSessionId: '',
    isStreaming: false,
    messages: [] as ChatMessage[],
    /** 等待发送的队列：当前回合结束后自动依次发出 */
    queue: [] as QueuedMessage[],
  })

  /** 本地会话 id → 后端对话 id（惰性创建，重启后旧会话自动开新后端对话） */
  const backendBySession = new Map<string, string>()
  let abortController: AbortController | null = null

  // ---------- 会话簿 ----------

  function currentTitle(): string {
    return state.sessions.find(s => s.id === state.currentSessionId)?.title || '新对话'
  }

  /**
   * 新建对话：只回到空的新对话界面，不立即登记会话。
   * 会话簿仅在真正发出第一条消息（send → ensureNewSession）时才新增条目。
   */
  function newChat(): void {
    abort()
    flushCurrent()
    state.queue = []
    state.currentSessionId = ''
    state.messages = []
  }

  function selectSession(sessionId: string): void {
    if (sessionId === state.currentSessionId) return
    abort()
    flushCurrent()
    state.currentSessionId = sessionId
    state.messages = loadMessages(sessionId)
  }

  function deleteSession(sessionId: string): void {
    state.sessions = state.sessions.filter(s => s.id !== sessionId)
    saveSessions(state.sessions)
    localStorage.removeItem(LS_MSG(sessionId))
    backendBySession.delete(sessionId)
    if (state.currentSessionId === sessionId) {
      abort()
      state.queue = []
      if (state.sessions.length > 0) {
        state.currentSessionId = state.sessions[0]!.id
        state.messages = loadMessages(state.currentSessionId)
      } else {
        // 删掉最后一个会话：回到空的新对话界面，不自动新建
        state.currentSessionId = ''
        state.messages = []
      }
    }
  }

  /** 保存当前会话消息并顺手更新标题（首条用户问题） */
  function flushCurrent(): void {
    if (!state.currentSessionId || state.messages.length === 0) return
    persistMessages(state.currentSessionId, state.messages)
    const firstUser = state.messages.find(m => m.role === 'user')
    const title = firstUser
      ? firstUser.text.slice(0, 20) + (firstUser.text.length > 20 ? '…' : '')
      : '新对话'
    if (title !== '新对话') {
      const meta = state.sessions.find(s => s.id === state.currentSessionId)
      if (meta) {
        meta.title = title
        meta.updatedAt = Date.now()
        saveSessions(state.sessions)
      }
    }
  }

  // ---------- 会话发送（含队列） ----------

  async function ensureBackend(sessionId: string): Promise<string> {
    const cached = backendBySession.get(sessionId)
    if (cached) return cached
    const bid = await conversationApi.create()
    backendBySession.set(sessionId, bid)
    return bid
  }

  /**
   * 发送入口：正在流式回复时入队；空闲时立即发送。
   * 上一条结束后自动发送队列中的下一条（FIFO）。
   */
  /** 懒创建会话：空的新对话界面发出第一条消息时才登记到会话簿 */
  function ensureNewSession(): string {
    if (state.currentSessionId) return state.currentSessionId
    const id = 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
    state.sessions.unshift({ id, title: '新对话', updatedAt: Date.now() })
    saveSessions(state.sessions)
    state.currentSessionId = id
    return id
  }

  async function send(message: SendMessageRequest, previewText?: string): Promise<void> {
    if (state.isStreaming) {
      state.queue.push({
        id: 'q_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        kind: message.kind,
        text: message.text,
        imageAssetIds: message.imageAssetIds,
        audioAssetId: message.audioAssetId,
        clarifyOptionId: message.clarifyOptionId,
        previewText: previewText ?? message.text ?? '🎤 [语音提问]',
      })
      showToast('已加入发送队列')
      return
    }
    ensureNewSession()
    await dispatch(message, previewText)
  }

  /** 移除队列中的一条（用户删除待发消息） */
  function removeQueued(queuedId: string): void {
    state.queue = state.queue.filter(m => m.id !== queuedId)
  }

  /** 实际发送一条并处理收尾；结束后自动出队下一条 */
  async function dispatch(message: SendMessageRequest, previewText?: string): Promise<void> {
    let bid: string
    try {
      bid = await ensureBackend(state.currentSessionId)
    } catch {
      showToast('无法连接服务器：请确认后端已在 8088 端口启动')
      return
    }

    const display = previewText ?? message.text ?? '🎤 [语音提问]'
    state.messages.push(newUserMessage(display, message.imageAssetIds))
    // 必须 reactive() 包装后再 push：否则局部引用是裸对象，
    // 对它的变更绕过 proxy set 陷阱，界面永远不会更新
    const aiMsg = reactive(newAssistantMessage())
    state.messages.push(aiMsg)

    state.isStreaming = true
    abortController = new AbortController()

    try {
      await chatApi.streamChat(bid, message, frame => applyFrame(aiMsg, frame), abortController.signal)
      aiMsg.isStreaming = false
      aiMsg.toolStatus = 'done'
      flushCurrent() // 完成后落盘 + 标题
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        aiMsg.text += '\n\n*已停止生成*'
      } else {
        aiMsg.error = (err as Error)?.message || '网络异常'
      }
      aiMsg.isStreaming = false
      aiMsg.toolStatus = 'done'
      flushCurrent()
    } finally {
      abortController = null
      state.isStreaming = false
      // 上一条结束 → 自动发队列下一条
      if (state.queue.length > 0) {
        const next = state.queue.shift()!
        void dispatch(next, next.previewText)
      }
    }
  }

  function applyFrame(msg: ChatMessage, frame: AgentFrame): void {
    const ev = frame.payload?.type || frame.event
    const p = frame.payload

    switch (ev) {
      case 'turn.started':
        msg.toolStatus = 'waiting'
        break
      case 'delta.text':
        msg.text += p.text || ''
        if (msg.toolStatus === 'waiting' || msg.toolStatus === 'searching') {
          msg.toolStatus = 'done'
        }
        break
      case 'tool.status':
        msg.tools.push({
          tool: p.tool,
          state: p.state,
          durationMs: p.durationMs ?? null,
          error: p.error ?? null,
        })
        if (p.state === 'started') msg.toolStatus = 'searching'
        break
      case 'attachment.pushed':
        for (const a of p.items || []) {
          if (!msg.attachments.some(x => x.assetRef === a.assetRef)) {
            msg.attachments.push(a)
          }
        }
        break
      case 'citation.listed':
        msg.citations = p.refs || []
        break
      case 'clarify.requested':
        msg.clarify = { question: p.question, options: p.options || [], chosen: null }
        break
      case 'turn.degraded':
        msg.degraded = { code: p.code, tip: p.userTip }
        break
      case 'usage.reported':
        msg.usage = { model: p.model, in: p.promptTokens ?? 0, out: p.completionTokens ?? 0 }
        break
      case 'turn.completed':
        msg.isStreaming = false
        msg.finishReason = p.finishReason
        msg.toolStatus = 'done'
        break
      case 'error':
        msg.error = `${p.code || ''} ${p.message || '服务错误'}`.trim()
        msg.toolStatus = 'done'
        msg.isStreaming = false
        break
      default:
        break
    }
  }

  function abort(): void {
    abortController?.abort()
    abortController = null
    const last = state.messages[state.messages.length - 1]
    if (last?.role === 'assistant') {
      last.isStreaming = false
      last.toolStatus = 'done'
      if (!last.text) last.text = '*已停止生成*'
    }
    state.isStreaming = false
  }

  /** 启动时恢复最近会话；无历史会话则停留在空的新对话界面（发首条消息时才登记） */
  function ensureSession(): void {
    if (state.sessions.length > 0) {
      state.currentSessionId = state.sessions[0]!.id
      state.messages = loadMessages(state.currentSessionId)
    }
  }

  /** 当前会话对应的后端对话 id（可能尚未创建） */
  function currentBackendId(): string {
    return backendBySession.get(state.currentSessionId) || ''
  }

  /**
   * 重新生成：从「本条助手消息对应的提问」处截断会话，用同一问题重新发起一轮。
   * 后端无 regenerate 参数，语义等价于「删除本条问答后重问」。
   */
  function regenerateFrom(assistantMessageId: string): void {
    if (state.isStreaming) {
      showToast('正在生成回答中，请稍候')
      return
    }
    const idx = state.messages.findIndex(m => m.id === assistantMessageId)
    if (idx < 0) return
    const questionMsg = state.messages[idx - 1]
    if (!questionMsg || questionMsg.role !== 'user') return
    const question = questionMsg.text
    // 截断该提问及其后续（含本条回答），同一问题重问
    state.messages.splice(idx - 1)
    void send({ kind: 'TEXT', text: question })
  }

  return {
    state,
    send,
    abort,
    removeQueued,
    newChat,
    selectSession,
    deleteSession,
    ensureSession,
    currentTitle,
    currentBackendId,
    regenerateFrom,
  }
}