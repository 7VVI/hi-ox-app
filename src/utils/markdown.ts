import { marked } from 'marked'
import DOMPurify from 'dompurify'

// GFM（表格/删除线）+ 换行即 <br>（贴合客服对话短句排版）
marked.setOptions({ gfm: true, breaks: true })

// 外链一律新窗口打开
DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

const ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'br', 'hr', 'em', 'strong', 'del', 's',
  'ul', 'ol', 'li',
  'blockquote', 'code', 'pre',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'a', 'img', 'span', 'sup', 'sub',
]

/**
 * 模型回复 Markdown → 安全 HTML（DOMPurify 白名单消毒，可放心 v-html）。
 */
export function renderMarkdown(text: string): string {
  if (!text) return ''
  const raw = marked.parse(text, { async: false }) as string
  return DOMPurify.sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title'],
  })
}
