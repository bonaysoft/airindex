import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ExitChoice } from './manage'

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
  expect(html).toContain('office（不可用）')
  expect(html).toContain('不会改用直连')
  expect(html).toMatch(/<option[^>]*value="office"[^>]*selected/)
  expect(html).not.toMatch(/<option[^>]*value="direct"[^>]*selected/)
})
