import { ref } from 'vue'

/**
 * 自动滚动（带用户滚动检测）：用户向上翻阅时不打扰，回到底部附近才跟随。
 */
export function useAutoScroll(threshold = 80) {
  const containerRef = ref<HTMLElement | null>(null)
  const isUserScrolling = ref(false)
  let timer: ReturnType<typeof setTimeout> | null = null

  function onScroll() {
    const el = containerRef.value
    if (!el) return
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < threshold
    isUserScrolling.value = !nearBottom
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      isUserScrolling.value = false
    }, 3000)
  }

  function scrollToBottom(force = false) {
    const el = containerRef.value
    if (!el) return
    if (isUserScrolling.value && !force) return
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    })
  }

  function forceBottom() {
    isUserScrolling.value = false
    scrollToBottom(true)
  }

  return { containerRef, isUserScrolling, onScroll, scrollToBottom, forceBottom }
}
