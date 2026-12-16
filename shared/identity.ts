export function identity(source: string, id: string) {
  return [source, 'track', id].map(encodeURIComponent).join(':')
}
