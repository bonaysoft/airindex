import { defineMessages } from '@/shared/i18n'

export const messages = defineMessages(
  {
    loading: 'Loading…',
    expired: 'Your session has expired.',
    failed: 'The request did not finish. Try again later.',
    signIn: 'Sign in again',
    retry: 'Retry',
    copied: 'Copied',
    copyManually: 'Copy it manually',
    copy: 'Copy',
    copyLabel: (label: string) => `Copy ${label}`,
  },
  {
    loading: '载入中…',
    expired: '登录已过期。',
    failed: '请求没有完成，请稍后重试。',
    signIn: '重新登录',
    retry: '重试',
    copied: '已复制',
    copyManually: '请手动复制',
    copy: '复制',
    copyLabel: (label) => `复制${label}`,
  },
)
