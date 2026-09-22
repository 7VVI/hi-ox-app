import { reactive } from 'vue'
import { chatApi, conversationApi, titleApi } from '@/api'
import type {
  AgentFrame,
  ChatMessage,
  ClarifyAnswer,
  QueuedMessage,
  SendMessageRequest,
  TimelineItem,
} from '@/types'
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
    turnId: m.turnId,
    turnSeq: m.turnSeq,
    feedback: m.feedback,
    timeline: m.timeline,
    timelineCollapsed: m.timelineCollapsed,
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
    timeline: [],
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
  /** 进行中的流：会话 id → 控制器。切换会话不打断，后台继续生成 */
  const activeStreams = new Map<string, AbortController>()
  /** 各会话独立的待发队列（state.queue 是「当前会话」的投影） */
  const pendingBySession = new Map<string, QueuedMessage[]>()
  /** 后台生成中的消息数组：切回该会话时恢复实时内容而非过期快照 */
  const liveMessages = new Map<string, ChatMessage[]>()

  /** state.isStreaming / state.queue 始终是「当前会话」的投影 */
  function syncDerived(): void {
    state.isStreaming = activeStreams.has(state.currentSessionId)
    state.queue = pendingBySession.get(state.currentSessionId) ?? []
  }

  // ---------- 会话簿 ----------

  function currentTitle(): string {
    return state.sessions.find(s => s.id === state.currentSessionId)?.title || '新对话'
  }

  /**
   * 新建对话：只回到空的新对话界面，不立即登记会话。
   * 会话簿仅在真正发出第一条消息（send → ensureNewSession）时才新增条目。
   * 原会话若有生成中的流，切换不打断，后台继续写回。
   */
  function newChat(): void {
    flushCurrent()
    state.currentSessionId = ''
    state.messages = []
    syncDerived()
  }

  function selectSession(sessionId: string): void {
    if (sessionId === state.currentSessionId) return
    flushCurrent()
    state.currentSessionId = sessionId
    // 生成中的会话恢复实时消息数组（而非本地过期快照）
    state.messages = liveMessages.get(sessionId) ?? loadMessages(sessionId)
    syncDerived()
  }

  function deleteSession(sessionId: string): void {
    state.sessions = state.sessions.filter(s => s.id !== sessionId)
    saveSessions(state.sessions)
    localStorage.removeItem(LS_MSG(sessionId))
    backendBySession.delete(sessionId)
    // 会话已删除：终止其进行中的生成并清理挂起数据
    activeStreams.get(sessionId)?.abort()
    activeStreams.delete(sessionId)
    liveMessages.delete(sessionId)
    pendingBySession.delete(sessionId)
    if (state.currentSessionId === sessionId) {
      if (state.sessions.length > 0) {
        state.currentSessionId = state.sessions[0]!.id
        state.messages =
          liveMessages.get(state.currentSessionId) ?? loadMessages(state.currentSessionId)
      } else {
        // 删掉最后一个会话：回到空的新对话界面，不自动新建
        state.currentSessionId = ''
        state.messages = []
      }
    }
    syncDerived()
  }

  /** 保存指定会话的消息并顺手更新标题（首条用户问题，12 字内；后端标题稍后异步接管） */
  function persistSession(sid: string, msgs: ChatMessage[]): void {
    if (!sid || msgs.length === 0) return
    persistMessages(sid, msgs)
    const firstUser = msgs.find(m => m.role === 'user')
    const title = firstUser
      ? firstUser.text.slice(0, 12) + (firstUser.text.length > 12 ? '…' : '')
      : '新对话'
    if (title !== '新对话') {
      const meta = state.sessions.find(s => s.id === sid)
      if (meta) {
        meta.title = title
        meta.updatedAt = Date.now()
        saveSessions(state.sessions)
      }
    }
  }

  function flushCurrent(): void {
    // 有生成中的流时，切走前登记实时消息数组——切回时 liveMessages 命中，
    // 恢复的是流的"活引用"（增量继续渲染），而不是切走瞬间的过期 localStorage 快照
    //（快照恢复会导致界面与后台数据流脱钩：正文永远停在切换时刻，表现为"卡死"）
    if (state.currentSessionId && activeStreams.has(state.currentSessionId)) {
      liveMessages.set(state.currentSessionId, state.messages)
    }
    persistSession(state.currentSessionId, state.messages)
  }

  /**
   * 拉取后端生成的会话标题（LLM 总结，≤12 字）。
   * 后端为"先截断兜底、再异步 LLM 升级"：立即拉一次拿兜底，
   * 延时 6s 再拉一次接住升级结果；失败静默（保留本地标题）。
   */
  function refreshBackendTitle(sessionId: string): void {
    const bid = backendBySession.get(sessionId)
    if (!bid) return
    const apply = (t: string) => {
      if (!t) return
      const meta = state.sessions.find(s => s.id === sessionId)
      if (meta && meta.title !== t) {
        meta.title = t
        saveSessions(state.sessions)
      }
    }
    titleApi
      .fetch(bid)
      .then(apply)
      .catch(() => {})
    setTimeout(() => {
      titleApi
        .fetch(bid)
        .then(apply)
        .catch(() => {})
    }, 6000)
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
      // 当前会话正在生成 → 入队（各会话队列独立，互不影响）
      const sid = state.currentSessionId
      const q = pendingBySession.get(sid) ?? []
      q.push({
        id: 'q_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        kind: message.kind,
        text: message.text,
        imageAssetIds: message.imageAssetIds,
        audioAssetId: message.audioAssetId,
        clarifyOptionId: message.clarifyOptionId,
        previewText: previewText ?? message.text ?? '🎤 [语音提问]',
      })
      pendingBySession.set(sid, q)
      syncDerived()
      showToast('已加入发送队列')
      return
    }
    ensureNewSession()
    await dispatch(message, previewText, state.currentSessionId)
  }

  /** 移除队列中的一条（用户删除待发消息） */
  function removeQueued(queuedId: string): void {
    const q = pendingBySession.get(state.currentSessionId)
    if (q) {
      pendingBySession.set(
        state.currentSessionId,
        q.filter(m => m.id !== queuedId),
      )
    }
    syncDerived()
  }

  /**
   * 实际发送一条并处理收尾；结束后自动出队本会话的下一条。
   * 支持跨会话后台生成：切换会话不打断流，完成结果写回来源会话。
   */
  async function dispatch(
    message: SendMessageRequest,
    previewText?: string,
    targetSessionId?: string,
  ): Promise<void> {
    const sid = targetSessionId ?? state.currentSessionId
    let bid: string
    try {
      bid = await ensureBackend(sid)
    } catch {
      showToast('无法连接服务器：请确认后端已在 8088 端口启动')
      return
    }

    const isDisplayed = sid === state.currentSessionId
    // 后台会话：加载其本地消息作为承载数组（完成/切回时写回）
    const msgs = isDisplayed ? state.messages : loadMessages(sid)
    if (!isDisplayed) {
      liveMessages.set(sid, msgs)
    }

    const display = previewText ?? message.text ?? '🎤 [语音提问]'
    // 普通消息绕过未确认的澄清直接发送：视为忽略该澄清，卡片锁定为"已忽略选项"
    if (message.kind !== 'CLARIFY_ANSWER') {
      const lastAi = [...msgs].reverse().find(m => m.role === 'assistant')
      const c = lastAi?.clarify
      if (c && c.chosen == null && !c.chosenText && !c.ignored) {
        c.ignored = true
      }
    }
    msgs.push(newUserMessage(display, message.imageAssetIds))
    // 必须 reactive() 包装后再 push：否则局部引用是裸对象，
    // 对它的变更绕过 proxy set 陷阱，界面永远不会更新
    const aiMsg = reactive(newAssistantMessage())
    msgs.push(aiMsg)

    const controller = new AbortController()
    activeStreams.set(sid, controller)
    syncDerived()

    try {
      await chatApi.streamChat(bid, message, frame => applyFrame(aiMsg, frame), controller.signal)
      aiMsg.isStreaming = false
      aiMsg.toolStatus = 'done'
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        // abort() 在文本为空时已即时写入过标记，这里去重避免出现两次"已停止生成"
        if (!aiMsg.text.includes('已停止生成')) {
          aiMsg.text += '\n\n*已停止生成*'
        }
      } else {
        aiMsg.error = (err as Error)?.message || '网络异常'
      }
      aiMsg.isStreaming = false
      aiMsg.toolStatus = 'done'
    } finally {
      activeStreams.delete(sid)
      liveMessages.delete(sid)
      // 会话若已被删除则不回写
      if (state.sessions.some(s => s.id === sid)) {
        persistSession(sid, msgs)
        refreshBackendTitle(sid) // 首轮后拉取后端标题（幂等，已有标题则无变化）
      } else {
        localStorage.removeItem(LS_MSG(sid))
      }
      // 本会话队列下一条（后台也照常发出并写回来源会话）。
      // 但回合以未确认的澄清收尾时挂起队列：此时自动发送会被当成新问题，
      // 在旧澄清下面又叠出一个新澄清，两张卡片都能点、语义错乱
      const clarifyAwaiting =
        aiMsg.finishReason === 'clarify' &&
        aiMsg.clarify != null &&
        aiMsg.clarify.chosen == null &&
        !aiMsg.clarify.chosenText
      const q = pendingBySession.get(sid)
      if (!clarifyAwaiting && q && q.length > 0) {
        const next = q.shift()!
        syncDerived()
        void dispatch(next, next.previewText, sid)
        return
      }
      syncDerived()
    }
  }

  function applyFrame(msg: ChatMessage, frame: AgentFrame): void {
    const ev = frame.payload?.type || frame.event
    const p = frame.payload

    switch (ev) {
      case 'turn.started':
        msg.turnId = p.turnId
        msg.toolStatus = 'waiting'
        break
      case 'delta.text':
        msg.text += p.text || ''
        if (msg.toolStatus === 'waiting' || msg.toolStatus === 'searching') {
          msg.toolStatus = 'done'
        }
        break
      case 'tool.status': {
        msg.tools.push({
          tool: p.tool,
          state: p.state,
          durationMs: p.durationMs ?? null,
          error: p.error ?? null,
        })
        const tl2 = msg.timeline ?? (msg.timeline = [])
        if (p.state === 'started') {
          tl2.push({ kind: 'tool', tool: p.tool, state: 'started', durationMs: null, error: null, query: p.query ?? null })
        } else {
          const open = [...tl2].reverse().find((x): x is Extract<TimelineItem, { kind: 'tool' }> => x.kind === 'tool' && x.tool === p.tool && x.state === 'started')
          if (open) {
            open.state = p.state
            open.durationMs = p.durationMs ?? null
            open.error = p.error ?? null
            open.result = p.result ?? null
            open.query = open.query || p.query || null
          } else {
            tl2.push({ kind: 'tool', tool: p.tool, state: p.state, durationMs: p.durationMs ?? null, error: p.error ?? null, query: p.query ?? null, result: p.result ?? null })
          }
        }
        break
      }
        if (p.state === 'started') msg.toolStatus = 'searching'
        break
      case 'attachment.pushed':
        for (const a of p.items || []) {
          if (!msg.attachments.some(x => x.assetRef === a.assetRef)) {
            // 记录推送时的文本偏移，渲染按此位置插入卡片（保持响应顺序）
            msg.attachments.push({ ...a, at: msg.text.length })
          }
        }
        break
      case 'citation.listed':
        msg.citations = p.refs || []
        break
      case 'reasoning.delta': {
        const delta = p.text || ''
        if (!delta) break
        const tl = msg.timeline ?? (msg.timeline = [])
        const lastItem = tl[tl.length - 1]
        if (lastItem && lastItem.kind === 'think') {
          lastItem.text += delta
          // 凑满一句（。！？.!?）即定稿一行，后续增量开新行
          const m2 = lastItem.text.match(/^([sS]*?[。！？.!?])([sS]*)$/)
          if (m2) {
            lastItem.text = m2[1]
            tl.push({ kind: 'think', text: m2[2] })
          }
        } else {
          tl.push({ kind: 'think', text: delta })
        }
        break
      }
      case 'loop.text': {
        const t2 = p.text || ''
        if (!t2) break
        const tl3 = msg.timeline ?? (msg.timeline = [])
        tl3.push({ kind: 'text', text: t2 })
        break
      }
      case 'clarify.requested':
        msg.clarify = { question: p.question, options: p.options || [], chosen: null, chosenText: null }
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
        msg.turnSeq = p.turnSeq ?? null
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

  /** 停止「当前会话」的生成；其它会话的后台生成不受影响 */
  function abort(): void {
    const sid = state.currentSessionId
    activeStreams.get(sid)?.abort()
    activeStreams.delete(sid)
    const last = state.messages[state.messages.length - 1]
    if (last?.role === 'assistant') {
      last.isStreaming = false
      last.toolStatus = 'done'
      if (!last.text) last.text = '*已停止生成*'
    }
    syncDerived()
  }

  /** 记录澄清作答：卡片立即锁定为已确认态（选项 id + 展示文案），且随消息持久化 */
  function answerClarify(msg: ChatMessage, answer: ClarifyAnswer): void {
    if (!msg.clarify) return
    msg.clarify.chosen = answer.optionId
    msg.clarify.chosenText = answer.display
  }

  /**
   * 点赞/点踩确认：乐观置位并随消息持久化（后端按轮次 first-wins 幂等，
   * 刷新后仍保持选中态）；已确认的轮次不可再次反馈。
   */
  function setFeedback(msg: ChatMessage, rating: 'good' | 'bad'): void {
    if (msg.feedback) return
    msg.feedback = rating
    if (state.currentSessionId) {
      persistSession(state.currentSessionId, state.messages)
    }
  }

  /** 启动时恢复最近会话；无历史会话则停留在空的新对话界面（发首条消息时才登记） */
  function ensureSession(): void {
    if (state.sessions.length > 0) {
      state.currentSessionId = state.sessions[0]!.id
      state.messages = liveMessages.get(state.currentSessionId) ?? loadMessages(state.currentSessionId)
    }
    syncDerived()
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
    // 截断该提问及其后续（含本条回答），同一问题重问；
    // 后端按 regenerate 标记丢弃其持久化的最后一轮，旧回答不再进入 LLM 上下文
    state.messages.splice(idx - 1)
    persistSession(state.currentSessionId, state.messages)
    void send({ kind: 'TEXT', text: question, regenerate: true })
  }

  return {
    state,
    send,
    abort,
    removeQueued,
    answerClarify,
    setFeedback,
    newChat,
    selectSession,
    deleteSession,
    ensureSession,
    currentTitle,
    currentBackendId,
    regenerateFrom,
  }
}