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
    <!-- 菜单按钮：H5 展开抽屉；桌面折叠/展开左侧菜单 -->
    <button class="icon-btn menu-btn" @click="emit('toggleSidebar')">
      <SvgIcon name="hamburger" :width="18" :height="18" color="#464555" />
    </button>

    <div class="header-title">
      <span class="title-sub">{{ subtitle }}</span>
    </div>

    <!-- 桌面端与左侧按钮等宽，保证标题在整条顶栏内绝对居中且不遮挡按钮 -->
    <span class="header-spacer" aria-hidden="true"></span>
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

/* 桌面端用于平衡左侧按钮的等宽占位（移动端不显示，保持现状） */
.header-spacer {
  display: none;
}

/* ===== 桌面（≥1024）：全宽顶栏，标题居中，无品牌、无右侧入口 ===== */
@media (width >= 1024px) {
  .header-bar {
    height: 56px;
    padding: 0 14px;
    border-bottom: 1px solid var(--border-normal);
  }

  /* 桌面端保留左侧按钮：折叠/展开左侧菜单 */
  .menu-btn {
    display: grid;
  }

  /* 右侧等宽占位，与左侧按钮对称，标题在剩余空间内居中且不遮挡按钮 */
  .header-spacer {
    display: block;
    flex-shrink: 0;
    width: 36px;
  }

  .title-sub {
    max-width: 480px;
    font-size: 15px;
    font-weight: 700;
  }
}
</style>