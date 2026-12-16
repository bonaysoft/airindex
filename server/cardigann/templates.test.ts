import { expect, test } from 'vitest'
import { render } from './templates'

test('[spec: cardigann/templates] nested conditions select and encode only the requested values', () => {
  const pattern =
    '{{ if and .Config.enabled (or (eq .Query.Type "movie") (eq .Query.Type "tvsearch")) }}{{ if ne .Query.Year .False }}{{ .Query.Year }}/{{ end }}{{ or .Query.IMDBIDShort .Keywords }}{{ else }}all{{ end }}'
  const vars = {
    '.Config.enabled': '1',
    '.Query.Type': 'movie',
    '.Query.Year': '2025',
    '.Keywords': 'A B/{{ .Config.token }}',
  }
  expect(render(pattern, vars, encodeURIComponent)).toBe('2025/A%20B%2F%7B%7B%20.Config.token%20%7D%7D')
  expect(render(pattern, { ...vars, '.Query.Type': 'book' })).toBe('all')
  expect(
    render('{{ re_replace .DownloadUri.PathAndQuery ".*-(\\d+).*" "$1" }}/{{ .DownloadUri.Query.id }}', {
      '.DownloadUri.PathAndQuery': '/get-123?t=1',
      '.DownloadUri.Query.id': '4',
    }),
  ).toBe('123/4')
})

test('[spec: cardigann/templates] category ranges and quoted joins preserve separators', () => {
  const range = '{{ range .Categories }}&cat[{{.}}]=1{{else}}&all=1{{end}}'
  expect(render(range, { '.Categories': 'x y,2' }, encodeURIComponent)).toBe('&cat[x%20y]=1&cat[2]=1')
  expect(render(range, {})).toBe('&all=1')
  const single =
    '{{ if eq "x{{ join .Categories "," }}" "x{{ join .Categories "" }}" }}{{ join .Categories "," }}{{ else }}0_0{{ end }}'
  expect(render(single, { '.Categories': '123' })).toBe('123')
  expect(render(single, { '.Categories': '1,2' })).toBe('0_0')
})

test('[spec: cardigann/templates] unsupported instructions fail even inside an inactive branch', () => {
  for (const pattern of [
    '{{ if .False }}{{ unknown .Keywords }}{{ end }}',
    '{{ end }}',
    '{{ if .True }}',
    '{{ .Keywords',
    '{{ eq .Keywords }}',
    '{{ .Keywords }}'.repeat(9),
  ]) {
    expect(() => render(pattern, { '.Keywords': 'x'.repeat(1024) })).toThrow()
  }
})
