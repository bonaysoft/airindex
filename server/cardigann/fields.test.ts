import { expect, test, vi } from 'vitest'
import { extract, filter, readers } from './fields'

test('[spec: cardigann/ratios] NexusPHP promotion cases match the selected element or its descendants', () => {
  const [free, ordinary] = readers(
    '<table><tr><td><img class="pro_free2up"></td></tr><tr><td>ordinary</td></tr></table>',
    'table > tbody > tr',
    'html',
    {},
  )
  const down = { filters: [], case: { 'img.pro_free2up': '0', 'img.pro_50pctdown': '0.5', '*': '1' } }
  const up = { selector: 'img', filters: [], case: { 'img.pro_free2up': '{{ .Config.up }}', '*': '1' } }
  expect(extract(down, free, {})).toBe('0')
  expect(extract(up, free, { '.Config.up': '2' })).toBe('2')
  expect(extract(down, ordinary, {})).toBe('1')
  expect(extract(up, ordinary, {})).toBe('1')
})

test('[spec: cardigann/ratios] JSON cases distinguish zero, boolean and percentage factors', () => {
  const [read] = readers(
    '{"data":[{"attributes":{"freeleech":"75%","double_upload":true,"factor":0,"internal":false}}]}',
    'data',
    'json',
    {},
    [],
    false,
    'attributes',
  )
  expect(read({ selector: 'freeleech', case: { '75%': '0.25', '*': '1' }, filters: [] })).toBe('0.25')
  expect(read({ selector: 'double_upload', case: { true: '2', false: '1' }, filters: [] })).toBe('2')
  expect(read({ selector: 'double_upload', case: { True: 'yes', False: 'no' }, filters: [] })).toBe('yes')
  expect(read({ selector: 'double_upload', filters: [] })).toBe('True')
  expect(read({ selector: 'internal', case: { false: '{{ .False }}', true: '{{ .True }}' }, filters: [] })).toBe('')
  expect(extract({ selector: 'factor', default: '1', filters: [] }, read, {})).toBe('0')
})

test('[spec: cardigann/templates] JSON array rows keep parent fields, indexed values and row conditions', () => {
  const data = {
    movies: [{ title: 'Parent', torrents: [{ files: [{ name: 'one' }] }, { files: [{ name: 'two' }] }] }, {}],
  }
  const rows = readers(JSON.stringify(data), 'movies', 'json', {}, [], false, 'torrents', true, true)
  expect(rows.map((read) => read({ selector: 'files[0].name', filters: [] }))).toEqual(['one', 'two'])
  expect(rows[1]({ selector: '..title', filters: [] })).toBe('Parent')
  expect(rows[1]({ selector: 'files[0].name:not(:contains("two"))', filters: [] })).toBe('')
  const query =
    'data.data{{ if .Config.freeleech }}:not(promotion_info.down_multiplier:contains(1)):not(promotion_info.down_multiplier:contains(.)){{ end }}'
  const body = JSON.stringify({
    data: { data: [1, 0.5, 0].map((down_multiplier) => ({ promotion_info: { down_multiplier } })) },
  })
  const selected = readers(body, query, 'json', { '.Config.freeleech': '1' })
  expect(selected.map((read) => read({ selector: 'promotion_info.down_multiplier', filters: [] }))).toEqual(['0'])
})

test('[spec: cardigann/templates] grouped HTML rows retain dates and render defaults after empty captures', () => {
  const body =
    '<table><tr><td><b>Monday 02 Dec 2024</b></td></tr><tr class="hit"><td><a href="/id?x=7">A<i>!</i></a></td></tr><tr><td></td></tr><tr><td class="end">last</td></tr></table>'
  const [read] = readers(body, 'tr.hit', 'html', {}, [], 2, undefined, false, false, {
    selector: 'td > b',
    filters: [{ name: 'dateparse', args: 'dddd dd MMM yyyy' }],
  })
  expect(
    extract({ selector: '.missing', default: '{{ .Result.name }}', filters: [{ name: 'append', args: ' HD' }] }, read, {
      '.Result.name': 'Film',
    }),
  ).toBe('Film HD')
  expect(read.date).toBe('2024-12-02T00:00:00.000Z')
  expect(read({ selector: '.end', filters: [] })).toBe('last')
  expect(read({ selector: 'a', remove: 'i', filters: [] })).toBe('A')
  expect(read({ selector: 'a', filters: [] })).toBe('A!')
  expect(extract({ selector: 'a', attribute: 'href', filters: [{ name: 'querystring', args: 'x' }] }, read, {})).toBe(
    '7',
  )
  expect(
    extract(
      { selector: 'a', filters: [{ name: 'regexp', args: '(missing)' }], default: '{{ .Result.title_default }}' },
      read,
      { '.Result.title_default': 'Other' },
    ),
  ).toBe('Other')
})

test('[spec: cardigann/templates] chained filters decode text and apply time offsets', () => {
  expect(filter('&lt;b&gt; A&amp;B', [{ name: 'htmldecode' }], {})).toBe('<b> A&B')
  expect(filter('Action, junk, Comedy', [{ name: 'validate', args: 'Action, Comedy' }], {})).toBe('Action, Comedy')
  expect(filter('2024-12-0209:00:00 +08:00', [{ name: 'dateparse', args: 'yyyy-MM-ddHH:mm:ss zzz' }], {})).toBe(
    '2024-12-02T01:00:00.000Z',
  )
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2024-12-02T13:00:00Z'))
    expect(filter('09:30 +08:00', [{ name: 'timeparse', args: 'HH:mm zzz' }], {})).toBe('2024-12-02T01:30:00.000Z')
    expect(filter('Yesterday at 10:02 PM', [{ name: 'fuzzytime' }], {})).toBe('2024-12-01T22:02:00.000Z')
    expect(filter('Friday at 10:02', [{ name: 'fuzzytime' }], {})).toBe('2024-11-29T10:02:00.000Z')
    expect(filter('1 hour 30 minutes ago', [{ name: 'timeago' }], {})).toBe('2024-12-02T11:30:00.000Z')
    vi.setSystemTime(new Date('2024-12-02T19:00:00Z'))
    expect(filter('01:30 +08:00', [{ name: 'timeparse', args: 'HH:mm zzz' }], {})).toBe('2024-12-02T17:30:00.000Z')
  } finally {
    vi.useRealTimers()
  }
})
