import { z } from 'zod'

export const locale = z.enum(['en', 'zh'])
export type Locale = z.infer<typeof locale>
export const localeCookie = 'locale'
export const languageTags: Record<Locale, string> = { en: 'en', zh: 'zh-CN' }

export function preferred(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.split(';')[0].trim().split('-')[0].toLowerCase()
    const match = locale.safeParse(base)
    if (match.success) return match.data
  }
  return 'en'
}

export function chosen(cookies: string | undefined) {
  for (const cookie of (cookies ?? '').split(';')) {
    const [name, value] = cookie.trim().split('=')
    if (name === localeCookie) return locale.safeParse(value).data
  }
}

export const requestLocale = (cookies: string | undefined, acceptLanguage: string | undefined) =>
  chosen(cookies) ?? preferred((acceptLanguage ?? '').split(','))
