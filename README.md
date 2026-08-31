# hi-ox-app · 海鸥测绘 AI 客服前端（Vue 3 + TS）

对接自研 Agent Harness 后端（[hi-ox-service](../hi-ox-service)）的对话界面。
代码风格与规范对齐 `hi-sense-web`：**Vue 3 `<script setup>` + TypeScript + Vite + SCSS**，
移动优先（H5 430px 容器），桌面（≥1024px）自动切换为双栏布局。

## 启动

```bash
npm install          # .npmrc 已指向 npmmirror 镜像
npm run dev          # H5 效果直接缩窄浏览器窗口即可
npm run build        # vue-tsc 类型检查 + vite 构建
npm run lint         # ESLint + Stylelint（--fix）
npm run format       # Prettier
```

后端地址可用环境变量覆盖：`BACKEND_URL=http://x.x.x.x:8088 npm run dev`

## 双形态响应式

| 形态 | 布局 |
|---|---|
| **H5 / <1024px** | 430px 居中容器、页底 `#d0d0d0`；顶栏（菜单/标题/新建）+ 抽屉侧栏（支持触摸滑动开合、主区推开）；输入区为「键盘 / 按住说话」双模式，录音带全屏蓝色渐变遮罩+波形 |
| **Web / ≥1024px** | 保留本项目双栏布局：侧栏常驻卡片 + 主区圆角白卡（内容限宽 760px）；顶栏隐藏 |

视觉令牌全部来自 `src/styles/global.scss`（与 hi-sense-web 同源：`--primary #3268ff`、
气泡 `--radius-sm 8px`、聊天区 `#f6f7fb`、3px 滚动条、`.markdown-body` 等）。

## 结构

```
src/
├── api/index.ts          # axios 实例 + 会话/上传/反馈 + chatApi.streamChat（fetch 解析 SSE，可中止）
├── hooks/
│   ├── useStreamChat.ts  # AgentEvent 帧 → 消息状态机（waiting→searching→done 工具状态）
│   └── useAutoScroll.ts  # 自动滚动（用户上翻不打扰）
├── components/           # HeaderBar / Sidebar / MessageList / MessageItem / InputArea /
│                         # ProductCard / DocCard / ClarifyCard / SvgIcon / Toast
├── types/index.ts        # ChatMessage / AgentFrame / Attachment / Citation ...
├── utils/                # markdown.ts（marked+DOMPurify）、toast.ts
├── styles/global.scss    # 设计令牌 + markdown 排版 + 动画
└── assets/icons/         # SVG 雪碧图源（vite-plugin-svg-icons）
```

## 约定（与 hi-sense-web 一致）

- 组件统一 `<script setup lang="ts">`，props/emits 用类型字面量声明
- 图标走 `<SvgIcon name="xxx" />` 雪碧图（`assets/icons/*.svg`，`fill="currentColor"`）
- 样式为 scoped 普通 CSS/SCSS + 全局 CSS 变量，不用原子类框架
- Prettier：单引号 / 无分号 / 100 列 / es5 逗号；Stylelint 属性顺序由 `stylelint-order` 约束
- 提交信息遵循 Conventional Commits（commitlint）

> 注意：流式对话必须走 POST-SSE（`EventSource` 不支持 POST），故用
> fetch+ReadableStream 手工分帧；开发期由 Vite 代理 `/api`（已关闭 SSE 缓冲）。
