import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createSvgIconsPlugin } from 'vite-plugin-svg-icons'
import path from 'path'

const backend = process.env.BACKEND_URL || 'http://localhost:8088'
const dirname = import.meta.dirname

export default defineConfig({
  plugins: [
    vue(),
    createSvgIconsPlugin({
      iconDirs: [path.resolve(dirname, './src/assets/icons')],
      symbolId: 'icon-[name]',
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: true,
        // SSE 流式响应需要关闭代理缓冲
        configure: proxy => {
          // SSE 接口移除 Accept-Encoding，防止后端返回压缩数据
          proxy.on('proxyReq', proxyReq => {
            if (proxyReq.path?.includes('/messages')) {
              proxyReq.setHeader('Accept-Encoding', 'identity')
            }
          })
          // 确保流式响应不被缓冲
          proxy.on('proxyRes', proxyRes => {
            if (proxyRes.headers['content-type']?.includes('text/event-stream')) {
              proxyRes.headers['cache-control'] = 'no-cache'
              proxyRes.headers['connection'] = 'keep-alive'
              proxyRes.headers['x-accel-buffering'] = 'no'
              delete proxyRes.headers['content-encoding']
            }
          })
        },
      },
    },
  },
})
