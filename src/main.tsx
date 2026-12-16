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
      <main className="gate">
        <h1>无法加载页面</h1>
        <a className="btn primary" href="/">
          返回首页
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
