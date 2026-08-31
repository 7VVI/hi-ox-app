<script setup lang="ts">
import type { ClarifyOption } from '@/types'

defineProps<{
  clarify: { question: string; options: ClarifyOption[]; chosen: string | null }
}>()

const emit = defineEmits<{
  choose: [optionId: string]
}>()

function choose(opt: ClarifyOption, chosen: string | null | undefined) {
  if (chosen) return
  emit('choose', opt.id)
}
</script>

<template>
  <div class="clarify-card">
    <div class="clarify-q">{{ clarify.question }}</div>
    <div class="clarify-opts">
      <button
        v-for="o in clarify.options"
        :key="o.id"
        class="clarify-btn"
        :class="{ picked: clarify.chosen === o.id }"
        :disabled="!!clarify.chosen"
        @click="choose(o, clarify.chosen)"
      >
        {{ o.label }}<small v-if="o.hint">（{{ o.hint }}）</small>
      </button>
    </div>
    <div v-if="clarify.chosen" class="clarify-done">已选择，等待回答…</div>
  </div>
</template>

<style scoped>
.clarify-card {
  margin: 8px 0;
  padding: 12px 14px;
  border: 1px dashed var(--primary);
  border-radius: var(--radius-sm);
  background: var(--bg-chat-dark);
}

.clarify-q {
  margin-bottom: 8px;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
}

.clarify-opts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.clarify-btn {
  padding: 6px 14px;
  border: 1px solid var(--primary);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--primary);
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.15s;
}

.clarify-btn:hover:not(:disabled) {
  background: var(--primary);
  color: #fff;
}

.clarify-btn.picked {
  background: var(--primary);
  color: #fff;
  font-weight: 600;
}

.clarify-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.clarify-done {
  margin-top: 6px;
  color: var(--text-secondary);
  font-size: 11px;
}
</style>
