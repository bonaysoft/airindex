import '@fontsource-variable/geist/index.css'
import './app/theme.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import { messages } from './app/messages'
import { brand } from './shared/config'
import { languageTag, onLocaleChange, useLocale } from './shared/i18n'

class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="grid flex-1 place-items-center gap-4 p-8 text-center">
        <h1 className="text-xl font-semibold">{messages().crashed}</h1>
        <a className="text-primary hover:underline" href="/">
          {messages().home}
        </a>
      </main>
    ) : (
      this.props.children
    )
  }
}
const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
document.title = brand
document.documentElement.lang = languageTag()

onLocaleChange(() => client.invalidateQueries())

function Localized() {
  return <App key={useLocale()} />
}

createRoot(document.getElementById('root')!).render(
  <Boundary>
    <QueryClientProvider client={client}>
      <Localized />
    </QueryClientProvider>
  </Boundary>,
)
