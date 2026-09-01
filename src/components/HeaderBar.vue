<script setup lang="ts">
import SvgIcon from '@/components/SvgIcon.vue'

defineProps<{
  subtitle: string
}>()

const emit = defineEmits<{
  toggleSidebar: []
}>()
</script>

<template>
  <div class="header-bar">
    <!-- H5：菜单按钮；桌面隐藏（占位保持标题绝对居中） -->
    <button class="icon-btn menu-btn" @click="emit('toggleSidebar')">
      <SvgIcon name="hamburger" :width="18" :height="18" color="#464555" />
    </button>

    <div class="header-title">
      <span class="title-sub">{{ subtitle }}</span>
    </div>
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
  flex: 1;
  justify-content: center;
  min-width: 0;
}

.title-sub {
  max-width: 220px;
  overflow: hidden;
  color: var(--text-primary);
  font-size: 14.5px;
  font-weight: 700;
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

/* ===== 桌面（≥1024）：全宽顶栏，标题居中，无品牌、无右侧入口 ===== */
@media (width >= 1024px) {
  .header-bar {
    height: 56px;
    padding: 0 20px;
    border-bottom: 1px solid var(--border-normal);
  }

  /* 桌面无需菜单/占位（无右侧按钮），标题在整条顶栏内绝对居中 */
  .menu-btn {
    display: none;
  }

  .title-sub {
    max-width: 480px;
    font-size: 15px;
    font-weight: 700;
  }
}
</style>