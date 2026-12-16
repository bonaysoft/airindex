const outsideAttrChars = /[!'()*]/g
const outsideQuotedAscii = /[^\x20-\x7e]|["\\%]/g

export function attachment(name: string) {
  const ascii = name.replace(outsideQuotedAscii, '_')
  const extValue = encodeURIComponent(name).replace(
    outsideAttrChars,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `attachment; filename="${ascii}"; filename*=UTF-8''${extValue}`
}
