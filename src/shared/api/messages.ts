import { defineMessages } from '@/shared/i18n'

export const messages = defineMessages(
  {
    failed: 'The request failed. Try again.',
    unreadable: 'Could not read the server response. Refresh and try again.',
    noDownload: 'No authorized download yet.',
  },
  {
    failed: '请求失败，请重试。',
    unreadable: '无法读取服务器响应。请刷新后重试。',
    noDownload: '暂无授权下载。',
  },
)
