export function archiveMirror(base: string, next: URL | null) {
  return base === 'https://archive.org/' &&
    next &&
    /^https:\/\/(?:ia|dn)\d+\.[a-z]{2}\.archive\.org\/\d+\/items\/[\w.-]+\/[\w.-]+_archive\.torrent$/.test(next.href)
    ? next.href
    : undefined
}
