import '@fontsource-variable/geist/index.css'
import './app/theme.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import { brand } from './shared/config'

class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="grid flex-1 place-items-center gap-4 p-8 text-center">
        <h1 className="text-xl font-semibold">页面出错了</h1>
        <a className="text-primary hover:underline" href="/">
          回到概览
        </a>
      </main>
    ) : (
      this.props.children
    )
  }
}
const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
document.title = brand
createRoot(document.getElementById('root')!).render(
  <Boundary>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </Boundary>,
)
