import { useSyncExternalStore } from 'react'
import { chosen, type Locale, languageTags, localeCookie, preferred } from '../../../shared/locale'

export type { Locale }
export const localeNames: Record<Locale, string> = { en: 'English', zh: '简体中文' }

const browser = typeof document !== 'undefined'
let current: Locale = browser ? (chosen(document.cookie) ?? preferred(navigator.languages)) : 'en'
const listeners = new Set<() => void>()

export const currentLocale = () => current
export const languageTag = () => languageTags[current]

export function setLocale(next: Locale) {
  current = next
  if (browser) {
    document.cookie = `${localeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`
    document.documentElement.lang = languageTags[next]
  }
  for (const listener of listeners) listener()
}

export function onLocaleChange(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useLocale = () => useSyncExternalStore(onLocaleChange, currentLocale, currentLocale)

export function defineMessages<T>(en: T, zh: NoInfer<T>) {
  return () => (current === 'zh' ? zh : en)
}

export const formatDate = (value: string | number | Date) => new Date(value).toLocaleDateString(languageTag())
export const formatDateTime = (value: string | number | Date) => new Date(value).toLocaleString(languageTag())
export const formatNumber = (value: number, options?: Intl.NumberFormatOptions) =>
  value.toLocaleString(languageTag(), options)
export const list = (items: string[]) => new Intl.ListFormat(languageTag(), { type: 'conjunction' }).format(items)
