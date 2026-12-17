import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ExitChoice } from './manage'
import { directMediaHint } from './model'

test('[spec: music/egress] retain an unbound exit and warn without silently selecting direct', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ExitChoice
        source={{ id: 'qqmusic', name: 'QQ 音乐', exit: 'office' }}
        exits={['direct', 'home']}
        allowed={['direct', 'home']}
        done={() => {}}
      />
    </QueryClientProvider>,
  )
  expect(html).toContain('office (unavailable)')
  expect(html).toContain('will not switch to direct')
  expect(html).toMatch(/<option[^>]*value="office"[^>]*selected/)
  expect(html).not.toMatch(/<option[^>]*value="direct"[^>]*selected/)
})

test('[spec: music/egress] a source whose recordings bypass the exit says so beside its exit', () => {
  const render = (directMedia?: boolean) =>
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <ExitChoice
          source={{ id: 'netease', name: '网易云音乐', exit: 'zjk', directMedia }}
          exits={['direct', 'zjk']}
          allowed={['direct', 'zjk']}
          done={() => {}}
        />
      </QueryClientProvider>,
    )
  expect(render(true)).toContain(directMediaHint())
  expect(render()).not.toContain(directMediaHint())
})
