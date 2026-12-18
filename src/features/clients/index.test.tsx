import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, test, vi } from 'vitest'
import { Clients } from '.'

test('[spec: telegram/clients] opt in to shares and require at least one protocol', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  cache.setQueryData(['keys'], { keys: [] })
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    act(() =>
      root.render(
        <QueryClientProvider client={cache}>
          <Clients endpoint="https://example.org/api" />
        </QueryClientProvider>,
      ),
    )
    const create = (area: Element) => [...area.querySelectorAll('button')].find((b) => b.textContent === 'Create key')!
    await act(async () => create(host).click())
    const dialog = document.querySelector('[role="dialog"]')!
    const boxes = [...dialog.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
    expect(boxes.map((b) => b.checked)).toEqual([true, true, false])
    act(() => boxes[0].click())
    act(() => boxes[1].click())
    expect(create(dialog).disabled).toBe(true)
    act(() => boxes[2].click())
    expect(create(dialog).disabled).toBe(false)
  } finally {
    act(() => root.unmount())
    host.remove()
    cache.clear()
    vi.unstubAllGlobals()
  }
})
