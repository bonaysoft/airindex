import { useMutation, useQuery } from '@tanstack/react-query'
import { AudioLines, Cloud, Download, LoaderCircle, Magnet, Search as SearchIcon } from 'lucide-react'
import { useState } from 'react'
import { type Quality, quality, resolveTrack, type Source, searchQuery, sourcesQuery, type Track } from '@/shared/api'
import { formatDate, formatDateTime, formatNumber, list } from '@/shared/i18n'
import { instanceLabel } from '@/shared/lib/instance'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Empty, Loading, PageHeader, Problem } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { messages } from './messages'

function duration(ms?: number | null) {
  if (!ms || ms <= 0) return null
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function shareSize(bytes: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB']
  let unit = 0
  let size = bytes
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit++
  }
  return `${formatNumber(size, { maximumFractionDigits: 1 })} ${units[unit]}`
}

export function releaseFacts(track: Track) {
  const t = messages()
  const share = track.delivery === 'cloudshare'
  const { downloadVolumeFactor: down, uploadVolumeFactor: up } = track
  return [
    share && (t.providers[track.provider] ?? track.provider),
    share && track.shareKind && t.shareKinds[track.shareKind],
    share && track.files !== undefined && t.files(track.files),
    track.size !== undefined &&
      (share ? shareSize(track.size) : `${formatNumber(track.size / 1048576, { maximumFractionDigits: 1 })} MiB`),
    track.seeders !== undefined && t.seeders(track.seeders),
    track.leechers !== undefined && t.leechers(track.leechers),
    down === 0 && t.free,
    up === 2 && t.doubleUpload,
    share && track.passcode && t.passcode(track.passcode),
    track.resolution,
    track.published && formatDate(track.published),
    share && track.verifiedAt && t.verifiedAt(formatDateTime(track.verifiedAt)),
    share && track.expiresAt && t.expiresAt(formatDateTime(track.expiresAt)),
  ].filter((fact): fact is string => !!fact)
}

function Release({ track, source }: { track: Track; source: string }) {
  const t = messages()
  const share = track.delivery === 'cloudshare'
  const Icon = share ? Cloud : Magnet
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <strong className="block truncate font-medium">
          {track.details ? (
            <a className="hover:underline" href={track.details} target="_blank" rel="noreferrer">
              {track.title}
            </a>
          ) : (
            track.title
          )}
        </strong>
        {share && track.shareName && track.shareName !== track.title && (
          <p className="text-muted-foreground truncate text-xs" title={track.shareName}>
            {track.shareName}
          </p>
        )}
        <p className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
          <span>{source}</span>
          {releaseFacts(track).map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </p>
      </div>
      {track.url && (
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={
            <a href={track.url} target={share ? '_blank' : undefined} rel="noreferrer">
              {share
                ? t.openShare
                : track.requiresAction
                  ? t.confirmFirst
                  : track.delivery === 'magnet'
                    ? t.magnet
                    : t.torrent}
            </a>
          }
        />
      )}
    </li>
  )
}

function Recording({ track, source, selected }: { track: Track; source: string; selected: Quality }) {
  const t = messages()
  const download = useMutation({
    mutationFn: () => resolveTrack(track, selected),
    gcTime: 0,
    onSuccess: ({ url }) => {
      const link = document.createElement('a')
      link.href = url
      link.download = ''
      link.click()
    },
  })
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <AudioLines className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <strong className="block truncate font-medium">{track.title}</strong>
        <p className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
          <span>{source}</span>
          <span>{track.artists.join(' / ')}</span>
          {track.album && <span>{track.album}</span>}
          {duration(track.durationMs) && <span className="tabular-nums">{duration(track.durationMs)}</span>}
        </p>
      </div>
      {track.url ? (
        <>
          <Badge variant="secondary">{t.qualities[selected]}</Badge>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t.download(track.title)}
            disabled={download.isPending}
            onClick={() => download.mutate()}
          >
            {download.isPending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Download aria-hidden />}
          </Button>
        </>
      ) : (
        <span className="text-muted-foreground text-xs">{t.noFile}</span>
      )}
      {download.error && (
        <div className="basis-full">
          <Problem error={download.error} />
        </div>
      )}
    </li>
  )
}

function Results({
  q,
  sources,
  selected,
  filter,
}: {
  q: string
  sources: Source[]
  selected: Quality
  filter: string
}) {
  const t = messages()
  const { data, error, refetch, isFetching } = useQuery(searchQuery(q, filter))
  const name = (id: string) => {
    const source = sources.find((s) => s.id === id)
    return source ? instanceLabel(source) : id
  }
  if (error) return <Problem error={error} retry={refetch} />
  if (!data || isFetching) return <Loading label={t.searching} />
  return (
    <section className="grid gap-3">
      <p className="text-muted-foreground text-xs">{t.results(data.items.length)}</p>
      {data.failed.length > 0 && (
        <p role="status" className="text-warning text-xs">
          {t.failed(
            list(
              data.failed.map((id) =>
                data.expired.includes(id)
                  ? t.expired(name(id))
                  : data.tunnelFailures.includes(id)
                    ? t.tunnel(name(id))
                    : name(id),
              ),
            ),
          )}
        </p>
      )}
      {data.items.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center">{t.none}</p>
      ) : (
        <ul className="bg-card divide-y rounded-xl border">
          {data.items.map((track) =>
            track.category ? (
              <Release key={`${track.source}/${track.id}`} track={track} source={name(track.source)} />
            ) : (
              <Recording
                key={`${track.source}/${track.id}/${selected}`}
                track={track}
                source={name(track.source)}
                selected={track.qualities.length === 1 ? track.qualities[0] : selected}
              />
            ),
          )}
        </ul>
      )}
    </section>
  )
}

function replaceParam(key: string, value: string) {
  const url = new URL(location.href)
  if (value) url.searchParams.set(key, value)
  else url.searchParams.delete(key)
  history.replaceState(history.state, '', url)
}

export function SearchPage({
  q,
  initialSource,
  initialQuality,
}: {
  q: string
  initialSource: string
  initialQuality: Quality
}) {
  const t = messages()
  const [filter, setFilter] = useState(initialSource)
  const [selected, setSelected] = useState<Quality>(initialQuality)
  const { data, error, refetch } = useQuery(sourcesQuery)
  const searchable = data?.sources.filter((s) => s.search) ?? []
  const scoped = searchable.filter((s) => !filter || s.id === filter)
  const offered = quality.options.filter((v) => scoped.some((s) => s.qualities.includes(v)))
  function changeQuality(value: string) {
    const next = quality.parse(value)
    replaceParam('quality', next)
    setSelected(next)
  }
  return (
    <div className="grid gap-6">
      <PageHeader title={t.title} description={t.description} />
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : !searchable.length ? (
        <Empty title={t.nothing}>
          <Button nativeButton={false} render={<a href="/?page=indexers">{t.addIndexer}</a>} />
        </Empty>
      ) : (
        <>
          <search className="grid gap-3">
            <form action="/" method="get" className="flex gap-2">
              <input type="hidden" name="page" value="search" />
              {filter && <input type="hidden" name="source" value={filter} />}
              <input type="hidden" name="quality" value={selected} />
              <div className="relative flex-1">
                <SearchIcon
                  className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden
                />
                <Input
                  type="search"
                  name="q"
                  className="h-10 pl-9"
                  aria-label={t.keywords}
                  placeholder={t.placeholder}
                  maxLength={160}
                  required
                  autoComplete="off"
                  defaultValue={q}
                />
              </div>
              <Button type="submit" size="lg">
                {t.search}
              </Button>
            </form>
            <div className="flex flex-wrap gap-4">
              <div className="flex items-center gap-2">
                <Label htmlFor="search-indexer" className="text-muted-foreground font-normal">
                  {t.indexer}
                </Label>
                <NativeSelect
                  id="search-indexer"
                  size="sm"
                  value={filter}
                  onChange={(e) => {
                    replaceParam('source', e.currentTarget.value)
                    setFilter(e.currentTarget.value)
                  }}
                >
                  <NativeSelectOption value="">{t.all}</NativeSelectOption>
                  {searchable.map((s) => (
                    <NativeSelectOption key={s.id} value={s.id}>
                      {instanceLabel(s)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              {offered.length > 0 && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="search-quality" className="text-muted-foreground font-normal">
                    {t.quality}
                  </Label>
                  <NativeSelect
                    id="search-quality"
                    size="sm"
                    value={offered.includes(selected) ? selected : offered[0]}
                    onChange={(e) => changeQuality(e.currentTarget.value)}
                  >
                    {offered.map((v) => (
                      <NativeSelectOption key={v} value={v}>
                        {t.qualities[v]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              )}
            </div>
          </search>
          {q && (
            <Results
              filter={filter}
              q={q}
              sources={data.sources}
              selected={offered.includes(selected) ? selected : (offered[0] ?? selected)}
            />
          )}
        </>
      )}
    </div>
  )
}
