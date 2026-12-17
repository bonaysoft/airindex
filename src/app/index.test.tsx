import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { setLocale, useLocale } from '@/shared/i18n'
import { App } from '.'

function Localized() {
  return <App key={useLocale()} />
}

afterEach(() => {
  setLocale('en')
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)))

test('[spec: language/switch] the account menu opens and switches the console language', async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
    String(input) === '/admin/me'
      ? Response.json({ name: 'admin', endpoint: 'https://nabmux.invalid/api' })
      : Response.json({ detail: 'unavailable' }, { status: 503 }),
  )
  const errors: unknown[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () =>
    createRoot(host, { onUncaughtError: (error) => errors.push(error) }).render(
      <QueryClientProvider client={client}>
        <Localized />
      </QueryClientProvider>,
    ),
  )
  await settle()
  const nav = () => document.querySelector('nav')?.textContent
  expect(nav()).toContain('Overview')
  const trigger = document.querySelector<HTMLButtonElement>('button[aria-label="Account admin"]')!
  await act(async () => trigger.click())
  await settle()
  const menu = document.querySelector('[role="menu"]')
  expect(errors).toEqual([])
  expect(menu?.textContent).toContain('admin')
  expect(menu?.textContent).toContain('Sign out')
  const chinese = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find(
    (item) => item.textContent === '简体中文',
  )!
  expect(chinese.getAttribute('aria-checked')).toBe('false')
  await act(async () => chinese.click())
  await settle()
  expect(nav()).toContain('概览')
  expect(document.cookie).toContain('locale=zh')
  expect(document.documentElement.lang).toBe('zh-CN')
  expect(errors).toEqual([])
})
