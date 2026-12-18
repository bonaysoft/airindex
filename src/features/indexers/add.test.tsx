import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import type { Definition, Source } from '@/shared/api'
import { Dialog } from '@/shared/ui/dialog'
import { AddIndexer } from './add'
import { choices, enableBatch } from './choices'
import { MusicDirectory } from './music'
import { definitionRow } from './rows'

vi.mock('../../../shared/telegram-channels.json', () => ({
  default: ['movies1', 'movies2', 'movies3', 'movies4', 'saved1'],
}))

const definition = (id: string, name: string): Definition => ({
  id: 'bt:NabMux:1:' + id,
  name,
  type: 'site',
  browserSync: false,
  access: 'public',
  fields: [],
  required: false,
  importable: false,
  qualities: [],
})
const a = definition('knaben', 'Knaben'),
  b = definition('torrentscsv', 'Torrents.csv'),
  c = definition('anidex', 'Anidex')
const source = (d: Definition): Source => ({
  ...d,
  id: 'saved-' + d.id,
  platform: d.id,
  exit: 'direct',
  enabled: true,
  connected: false,
  search: true,
})
const host = document.createElement('div')
let root: ReturnType<typeof createRoot> | undefined
function mount(view: React.ReactNode) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  root = createRoot(host)
  act(() => root?.render(view))
}
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
function button(text: string) {
  const element = Array.from(host.querySelectorAll('button')).find((el) => el.textContent.includes(text))
  if (!element) throw Error('Missing button ' + text)
  return element
}
const click = (text: string) => act(() => button(text).click())
function search(text: string) {
  const input = host.querySelector('input[type=search]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
test('[spec: indexers/recommendations] select across searches, keep only failed items for retry', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  cache.setQueryData(['cardigann'], { sites: [] })
  const finish = vi.fn(),
    lock = vi.fn()
  const tests: string[] = []
  const saves: string[] = []
  const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const body = JSON.parse(String(options?.body))
    if (url === '/admin/indexer-tests') {
      tests.push(body.platform)
      if (body.platform === b.id && tests.length < 3) return Response.json({ detail: '测试失败' }, { status: 502 })
      return Response.json({ token: body.platform })
    }
    saves.push(body.token)
    return Response.json(source(body.token === a.id ? a : b), { status: 201 })
  })
  mount(
    <QueryClientProvider client={cache}>
      <Dialog open>
        <AddIndexer
          directory={[c, b, a]}
          routes={{}}
          sources={[]}
          exits={['direct']}
          synced={false}
          initial={{ kind: 'public', category: '', query: '' }}
          lock={lock}
          finish={finish}
          done={() => {}}
        />
      </Dialog>
    </QueryClientProvider>,
  )
  expect(host.querySelector('strong')?.textContent).toBe('Knaben')
  expect(host.querySelectorAll('input:checked')).toHaveLength(0)
  click('Select recommended')
  search('Knaben')
  expect(host.querySelectorAll('input:checked')).toHaveLength(1)
  click('Music')
  click('Public BT')
  expect(host.querySelectorAll('input:checked')).toHaveLength(2)
  expect(fetcher).not.toHaveBeenCalled()
  await act(async () => {
    button('Enable selected').click()
    await vi.waitFor(() => expect(lock).toHaveBeenCalledWith(false))
  })
  expect(host.textContent).toContain('测试失败')
  expect(host.querySelectorAll('input:checked')).toHaveLength(1)
  await act(async () => {
    button('Enable selected').click()
    await vi.waitFor(() => expect(finish).toHaveBeenCalledWith(1))
  })
  expect(saves).toEqual([a.id, b.id])
  expect(tests.filter((id) => id === a.id)).toHaveLength(1)
  cache.clear()
})
test('[spec: indexers/unique] resume a disabled tracker even when saved from a different catalog', async () => {
  const old = { ...source(a), platform: 'bt:Jackett:0:knaben', enabled: false, name: 'Saved' }
  const list = choices([definitionRow(a), definitionRow({ ...a, id: old.platform })], [old])
  expect(list).toHaveLength(1)
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ ...old, enabled: true }))
  const report = vi.fn()
  await enableBatch(list, report)
  expect(report).toHaveBeenCalledWith('knaben')
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher.mock.calls[0][1]?.method).toBe('PUT')
})
test('[spec: indexers/accounts] CookieCloud capability alone separates synced platforms from manual setup', () => {
  const sync: Definition = {
    ...a,
    type: 'music',
    id: 'netease',
    name: '网易云音乐',
    browserSync: true,
    signIn: 'https://music.163.com/',
    importable: true,
  }
  const manual: Definition = {
    ...sync,
    id: 'jamendo',
    name: 'Jamendo',
    browserSync: false,
    signIn: undefined,
    fields: ['clientId'],
    required: true,
  }
  const guest: Definition = { ...manual, id: 'audius', name: 'Audius', fields: [], required: false, importable: false }
  const add = vi.fn(),
    manage = vi.fn()
  const saved = { ...source(sync), account: 'Alice', connected: true }
  const cache = new QueryClient()
  mount(
    <QueryClientProvider client={cache}>
      <MusicDirectory
        platforms={[manual, guest, sync]}
        sources={[saved, { ...saved, id: 'second', account: 'Bob' }]}
        query=""
        synced
        manage={manage}
        add={add}
      />
    </QueryClientProvider>,
  )
  expect(host.querySelectorAll('section')).toHaveLength(3)
  expect(host.querySelectorAll('section')[1].textContent).toContain('2 accounts synced')
  expect(host.querySelector('section a[href="https://music.163.com/"]')).toBeTruthy()
  expect(host.querySelector('[aria-label="Add 网易云音乐 manually"]')).toBeNull()
  click('Alice')
  expect(manage).toHaveBeenCalledWith(saved)
  click('Add account')
  expect(add).toHaveBeenCalledWith(manual)
  expect(host.querySelector('section')?.textContent).toContain('No sign-in')
  expect(host.querySelector('section')?.textContent).not.toContain('ccount')
  expect(host.querySelector('section button')?.textContent).toBe('Enable')
  cache.clear()
})

test('[spec: indexers/public-music] activate a public source without opening account setup', async () => {
  const d: Definition = { ...a, type: 'music', id: 'audius', name: 'Audius' }
  const cache = new QueryClient()
  const add = vi.fn()
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ token: 'checked' }))
    .mockResolvedValueOnce(Response.json(source(d), { status: 201 }))
  mount(
    <QueryClientProvider client={cache}>
      <MusicDirectory platforms={[d]} sources={[]} query="" synced={false} add={add} manage={vi.fn()} />
    </QueryClientProvider>,
  )
  await act(async () => {
    button('Enable').click()
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  })
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
    platform: 'audius',
    exit: 'direct',
  })
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({ token: 'checked' })
  expect(add).not.toHaveBeenCalled()
  cache.clear()
})

test('[spec: telegram/configure] a channel needs a title and a fresh test after any edit', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  cache.setQueryData(['cardigann'], { sites: [] })
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ token: 'tested' }))
  mount(
    <QueryClientProvider client={cache}>
      <Dialog open>
        <AddIndexer
          directory={[]}
          routes={{}}
          sources={[]}
          exits={['direct']}
          synced={false}
          initial={{ kind: 'public', category: '', query: '' }}
          lock={vi.fn()}
          finish={vi.fn()}
          done={vi.fn()}
        />
      </Dialog>
    </QueryClientProvider>,
  )
  click('Telegram')
  click('Add manually')
  function enter(id: string, text: string) {
    const input = host.querySelector<HTMLInputElement>(`#indexer-${id}`)!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  enter('channel', '@My_Channel')
  expect(button('Test').disabled).toBe(true)
  enter('probe', '测试电影')
  enter('channel', '1invalid')
  expect(button('Test').disabled).toBe(true)
  enter('channel', '@My_Channel')
  expect(button('Test').disabled).toBe(false)
  await act(async () => {
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
  })
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
    platform: 'telegram:my_channel',
    exit: 'direct',
    probe: '测试电影',
  })
  expect(button('Save').disabled).toBe(false)
  enter('channel', 'second')
  expect(button('Test').disabled).toBe(false)
  expect(host.textContent).not.toContain('Test passed')
  cache.clear()
})

test('[spec: telegram/bulk] test the selection three at a time, skip existing channels and retry only failures', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  cache.setQueryData(['cardigann'], { sites: [] })
  const finish = vi.fn()
  const lock = vi.fn()
  const tests: string[] = []
  const saves: string[] = []
  const channels = (await import('../../../shared/telegram-channels.json')).default
  const saved = channels.slice(4).map((name) => ({ ...source(a), platform: 'telegram:' + name, enabled: false }))
  const ids = channels.slice(0, 4).map((name) => 'telegram:' + name)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const body = JSON.parse(String(options?.body))
    if (url === '/admin/indexer-tests') {
      expect(body).toEqual({ platform: expect.any(String), exit: 'direct' })
      tests.push(body.platform)
      await gate
      if (body.platform === ids[0] && tests.length <= 4)
        return Response.json({ detail: 'No verified link' }, { status: 502 })
      return Response.json({ token: body.platform })
    }
    saves.push(body.token)
    return Response.json({ ...source(a), platform: body.token }, { status: 201 })
  })
  mount(
    <QueryClientProvider client={cache}>
      <Dialog open>
        <AddIndexer
          directory={[]}
          routes={{}}
          sources={saved}
          exits={['direct']}
          synced={false}
          initial={{ kind: 'telegram', category: '', query: '' }}
          lock={lock}
          finish={finish}
          done={vi.fn()}
        />
      </Dialog>
    </QueryClientProvider>,
  )
  expect(host.textContent).toContain('PanSou')
  expect(host.querySelectorAll('input[type=checkbox]')).toHaveLength(4)
  click('Select all')
  expect(host.querySelectorAll('input:checked')).toHaveLength(4)
  await act(async () => {
    button('Add selected').click()
    await vi.waitFor(() => expect(tests).toEqual(ids.slice(0, 3)))
  })
  expect(button('Music').disabled).toBe(true)
  expect(host.textContent).toContain('Testing and enabling 0 / 4')
  await act(async () => {
    release()
    await vi.waitFor(() => expect(lock).toHaveBeenCalledWith(false))
  })
  expect(host.textContent).toContain('No verified link')
  expect(host.textContent).toContain('3 added · 1 failed')
  expect(host.querySelectorAll('input:checked')).toHaveLength(1)
  expect(saves).toEqual(ids.slice(1))
  await act(async () => {
    button('Retry selected').click()
    await vi.waitFor(() => expect(finish).toHaveBeenCalledWith(4, 'telegram'))
  })
  expect(tests).toEqual([...ids, ids[0]])
  expect(saves).toEqual([...ids.slice(1), ids[0]])
  cache.clear()
})
