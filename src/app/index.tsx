import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, Languages, LogOut, Radar } from 'lucide-react'
import { ConsoleRoute, href, pageLabel, pages, readRoute } from '@/routes'
import { accountQuery, authMethodsQuery, login, logout, RequestError } from '@/shared/api'
import { brand, repository } from '@/shared/config'
import { type Locale, localeNames, setLocale, useLocale } from '@/shared/i18n'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu'
import { Loading, Problem } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { languageTags, locale as localeSchema } from '../../shared/locale'
import { messages } from './messages'

function Mark() {
  return (
    <a href="/" className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="bg-primary text-primary-foreground grid size-7 place-items-center rounded-md">
        <Radar className="size-4" aria-hidden />
      </span>
      {brand}
    </a>
  )
}

function SignIn() {
  const t = messages()
  const { data, error, refetch } = useQuery(authMethodsQuery)
  const submit = useMutation({ mutationFn: login, gcTime: 0, onSuccess: () => location.replace('/') })
  if (error) return <Problem error={error} retry={refetch} />
  if (!data) return <Loading />
  if (!data.oidc && !data.password)
    return (
      <div className="grid gap-2 text-sm">
        <p>{t.locked}</p>
        <a className="underline" href={repository + '#self-hosting'}>
          {t.setupGuide}
        </a>
      </div>
    )
  return (
    <>
      {data.password && (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            submit.mutate({ username: String(form.get('username')), password: String(form.get('password')) })
          }}
        >
          <label htmlFor="username" className="text-sm font-medium">
            {t.username}
          </label>
          <Input id="username" name="username" autoComplete="username" required />
          <label htmlFor="password" className="text-sm font-medium">
            {t.password}
          </label>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
          {submit.isError && (
            <p role="alert" className="text-destructive text-sm">
              {submit.error instanceof RequestError && submit.error.status === 401 ? t.wrongPassword : t.signInFailed}
            </p>
          )}
          <Button type="submit" size="lg" disabled={submit.isPending}>
            {submit.isPending ? t.signingIn : t.signIn} <ArrowRight aria-hidden />
          </Button>
        </form>
      )}
      {data.oidc && (
        <Button
          size="lg"
          variant={data.password ? 'outline' : 'default'}
          nativeButton={false}
          render={
            <a href="/auth/login">
              {t.oidc} <ArrowRight aria-hidden />
            </a>
          }
        />
      )}
    </>
  )
}

export function Gate({
  state,
  retry,
}: {
  state: 'signin' | 'denied' | 'loading' | { error: unknown }
  retry?: () => void
}) {
  const t = messages()
  return (
    <main className="grid flex-1 place-items-center px-4 py-16">
      <section className="bg-card grid w-full max-w-sm gap-6 rounded-xl border p-8">
        <Mark />
        {state === 'loading' ? (
          <Loading className="py-4" />
        ) : state === 'signin' ? (
          <>
            <div className="grid gap-2">
              <h1 className="text-xl font-semibold">{t.signInTitle}</h1>
              <p className="text-muted-foreground">{t.tagline}</p>
            </div>
            <SignIn />
          </>
        ) : state === 'denied' ? (
          <>
            <div className="grid gap-2">
              <h1 className="text-xl font-semibold">{t.deniedTitle}</h1>
              <p className="text-muted-foreground">{t.deniedBody}</p>
            </div>
            <Button
              size="lg"
              nativeButton={false}
              render={
                <a href="/auth/login?prompt=select_account">
                  {t.otherAccount}
                  <ArrowRight aria-hidden />
                </a>
              }
            />
            <a href="/" className="text-sm underline">
              {t.backToSignIn}
            </a>
          </>
        ) : (
          <Problem error={state.error} retry={retry} />
        )}
      </section>
    </main>
  )
}

function Footer() {
  return (
    <footer className="text-muted-foreground mx-auto w-full max-w-5xl px-4 py-6 text-xs sm:px-6">
      <a className="hover:text-foreground" href={repository} target="_blank" rel="noreferrer">
        {messages().source}
      </a>
    </footer>
  )
}

export function App() {
  const t = messages()
  const { data, error, refetch } = useQuery(accountQuery)
  const leave = useMutation({ mutationFn: logout, onSuccess: () => location.replace('/') })
  const route = readRoute(location.search)
  const locale = useLocale()
  if (!data) {
    const signedOut = error instanceof RequestError && error.status === 401
    return (
      <>
        <Gate
          state={signedOut ? (route.params.has('denied') ? 'denied' : 'signin') : error ? { error } : 'loading'}
          retry={refetch}
        />
        <Footer />
      </>
    )
  }
  return (
    <>
      <a
        className="bg-background sr-only z-10 rounded px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
        href="#main"
      >
        {t.skip}
      </a>
      <header className="bg-background/80 sticky top-0 z-10 border-b backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 px-4 sm:h-14 sm:flex-nowrap sm:px-6">
          <div className="flex h-14 items-center sm:contents">
            <Mark />
          </div>
          <nav
            aria-label={t.mainNav}
            className="order-last -mx-2 flex w-full min-w-0 gap-1 overflow-x-auto pb-2 sm:order-none sm:w-auto sm:flex-1 sm:pb-0"
          >
            {pages.map((id) => (
              <a
                key={id}
                href={href(id)}
                aria-current={route.page === id ? 'page' : undefined}
                className={cn(
                  'text-muted-foreground hover:text-foreground rounded-md px-2 py-1.5 text-sm whitespace-nowrap transition-colors',
                  route.page === id && 'bg-accent text-foreground font-medium',
                )}
              >
                {pageLabel(id)}
              </a>
            ))}
          </nav>
          <div className="ml-auto sm:ml-0">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="icon" aria-label={t.account(data.name)}>
                    <span className="bg-muted grid size-7 place-items-center rounded-full text-xs font-semibold">
                      {data.name.slice(0, 1).toUpperCase()}
                    </span>
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>{data.name}</DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <Languages aria-hidden className="mr-1.5 inline size-3.5" />
                    {t.language}
                  </DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={locale} onValueChange={(next) => setLocale(localeSchema.parse(next))}>
                    {(Object.keys(localeNames) as Locale[]).map((option) => (
                      <DropdownMenuRadioItem key={option} value={option} lang={languageTags[option]}>
                        {localeNames[option]}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => leave.mutate()} disabled={leave.isPending}>
                  <LogOut aria-hidden />
                  {t.signOut}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {leave.error && <Problem error={leave.error} />}
        <ConsoleRoute route={route} endpoint={data.endpoint} name={data.name} />
      </main>
      <Footer />
    </>
  )
}
