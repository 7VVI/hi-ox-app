import { reactive } from 'vue'

const state = reactive({ show: false, msg: '' })
let timer: ReturnType<typeof setTimeout> | null = null

export function showToast(msg: string): void {
  state.msg = msg
  state.show = true
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    state.show = false
  }, 2200)
}

export function useToast() {
  return state
}
