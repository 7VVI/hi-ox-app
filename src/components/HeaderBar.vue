<script setup lang="ts">
import SvgIcon from '@/components/SvgIcon.vue'

defineProps<{
  subtitle: string
}>()

const emit = defineEmits<{
  toggleSidebar: []
  newChat: []
}>()
</script>

<template>
  <!-- 移动端顶栏；桌面端隐藏（桌面为侧栏常驻布局） -->
  <div class="header-bar">
    <button class="icon-btn" @click="emit('toggleSidebar')">
      <SvgIcon name="hamburger" :width="18" :height="18" color="#464555" />
    </button>
    <div class="header-title">
      <span class="title-main">小鸥</span>
      <span class="title-sub">{{ subtitle }}</span>
    </div>
    <button class="icon-btn" @click="emit('newChat')">
      <SvgIcon name="edit" :width="18" :height="18" color="#464555" />
    </button>
  </div>
</template>

<style scoped>
.header-bar {
  display: flex;
  flex-shrink: 0;
  justify-content: space-between;
  align-items: center;
  height: 48px;
  padding: 0 10px;
  background: #fff;
}

.header-title {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.2;
}

.title-main {
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 700;
}

.title-sub {
  max-width: 180px;
  overflow: hidden;
  color: var(--text-hint);
  font-size: 10.5px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
}

.icon-btn:hover {
  background: var(--bg-chat-dark);
}

@media (width >= 1024px) {
  .header-bar {
    display: none;
  }
}
</style>
