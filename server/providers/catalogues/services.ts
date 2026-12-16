import { origins } from './hosts'
import { type Catalogue, clean, endpoint, field, json, rows, song } from './request'

export const services: Catalogue[] = [
  {
    id: 'apple',
    name: 'Apple Music',
    ...origins.apple,
    async search(q) {
      const data = await json(endpoint(this.host, '/search', { term: q, entity: 'song', limit: '30' }))
      return rows(data, 'results').map((t) =>
        song(t.trackId, t.trackName, t.artistName, t.collectionName, Number(t.trackTimeMillis) / 1000),
      )
    },
  },
  {
    id: 'spotify',
    name: 'Spotify',
    ...origins.spotify,
    credentials: ['token'],
    async search(q, { token }) {
      const data = await json(endpoint(this.host, '/v1/search', { q, type: 'track', limit: '10' }), {
        Authorization: `Bearer ${token}`,
      })
      return rows(data, 'tracks.items').map((t) =>
        song(t.id, t.name, t.artists, field(t, 'album.name'), Number(t.duration_ms) / 1000),
      )
    },
  },
  {
    id: 'deezer',
    name: 'Deezer',
    ...origins.deezer,
    async search(q) {
      return rows(await json(endpoint(this.host, '/search/track', { q })), 'data').map((t) =>
        song(t.id, t.title, field(t, 'artist.name'), field(t, 'album.title'), t.duration),
      )
    },
  },
  {
    id: 'qobuz',
    name: 'Qobuz',
    ...origins.qobuz,
    credentials: ['appId'],
    async search(q, { appId }) {
      const data = await json(
        endpoint(this.host, '/api.json/0.2/catalog/search', { query: q, type: 'tracks', limit: '30' }),
        { 'X-App-Id': appId },
      )
      return rows(data, 'tracks.items').map((t) =>
        song(t.id, t.title, field(t, 'performer.name'), field(t, 'album.title'), t.duration),
      )
    },
  },
  {
    id: 'tidal',
    name: 'TIDAL',
    ...origins.tidal,
    credentials: ['token', 'countryCode'],
    async search(q, { token, countryCode }) {
      const data = await json(
        endpoint(this.host, `/v2/searchResults/${encodeURIComponent(q)}/relationships/tracks`, {
          countryCode,
          include: 'tracks',
        }),
        { Authorization: `Bearer ${token}`, Accept: 'application/vnd.api+json' },
      )
      const included = new Map(rows(data, 'included').map((t) => [t.id, t]))
      return rows(data, 'data').map(({ id }) => {
        const t = included.get(id)
        return song(id, field(t, 'attributes.title'), field(t, 'attributes.artists'))
      })
    },
  },
  {
    id: 'suno',
    name: 'Suno',
    ...origins.suno,
    credentials: ['token'],
    async search(q, { token }) {
      const data = await json(
        endpoint(this.host, '/api/unified/feed'),
        { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        { feed_id: 'omnisearch_songs', page_size: 30, request_metadata: { term: q } },
      )
      return rows(data, 'feed.items')
        .filter((r) => r.content_type === 'clip')
        .map(({ content_item: t }) =>
          song(field(t, 'id'), field(t, 'title'), field(t, 'display_name'), undefined, field(t, 'metadata.duration')),
        )
    },
  },
  {
    id: 'youtube',
    name: 'YouTube',
    ...origins.youtube,
    credentials: ['apiKey'],
    async search(q, { apiKey }) {
      const data = await json(
        endpoint(this.host, '/youtube/v3/search', {
          q,
          part: 'snippet',
          type: 'video',
          videoCategoryId: '10',
          maxResults: '30',
        }),
        { 'X-Goog-Api-Key': apiKey },
      )
      return rows(data, 'items').map((t) =>
        song(field(t, 'id.videoId'), field(t, 'snippet.title'), field(t, 'snippet.channelTitle')),
      )
    },
  },
  {
    id: 'soundcloud',
    name: 'SoundCloud',
    ...origins.soundcloud,
    fileHeaders: ({ token }) => ({ Authorization: `OAuth ${token}` }),
    credentials: ['token'],
    async search(q, { token }) {
      const data = await json(endpoint(this.host, '/tracks', { q, limit: '30' }), { Authorization: `OAuth ${token}` })
      return rows(data).map((t) =>
        song(
          t.id,
          t.title,
          field(t, 'user.username'),
          undefined,
          Number(t.duration) / 1000,
          t.downloadable === true && t.access === 'playable'
            ? endpoint(this.host, `/tracks/${encodeURIComponent(clean(t.id))}/download`)
            : undefined,
        ),
      )
    },
  },
]
