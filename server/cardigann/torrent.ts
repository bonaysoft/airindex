type Value = number | Uint8Array | Value[] | Map<string, Value>
function invalid(): never {
  throw Error('Invalid metainfo')
}
export function validateTorrent(bytes: Uint8Array) {
  let pos = 0,
    nodes = 0
  const text = new TextDecoder()
  function number(end: number) {
    const start = pos
    while (pos < bytes.length && bytes[pos] !== end && pos - start < 17) pos++
    if (bytes[pos] !== end) invalid()
    const token = text.decode(bytes.subarray(start, pos++))
    if (!/^(?:0|-?[1-9]\d*)$/.test(token) || !Number.isSafeInteger(+token)) invalid()
    return +token
  }
  function string() {
    const length = number(58)
    if (length < 0 || pos + length > bytes.length) invalid()
    const value = bytes.subarray(pos, pos + length)
    pos += length
    return value
  }
  function read(depth: number): Value {
    if (depth > 32 || ++nodes > 50000) invalid()
    const token = bytes[pos++]
    if (token === 105) return number(101)
    if (token === 100) {
      const map = new Map<string, Value>()
      while (bytes[pos] !== 101) {
        const key = text.decode(string())
        if (map.has(key)) invalid()
        map.set(key, read(depth + 1))
      }
      pos++
      return map
    }
    if (token === 108) {
      const list: Value[] = []
      while (bytes[pos] !== 101) list.push(read(depth + 1))
      pos++
      return list
    }
    pos--
    return string()
  }
  const root = read(0)
  if (pos !== bytes.length || !(root instanceof Map)) invalid()
  const info = root.get('info')
  if (!(info instanceof Map)) invalid()
  function path(v: unknown) {
    return v instanceof Uint8Array && v.length > 0 && !/^(?:\.|\.\.)$|[\\/\0]/.test(text.decode(v))
  }
  const pieces = info.get('pieces'),
    size = info.get('piece length')
  if (!path(info.get('name')) || typeof size !== 'number' || size < 1 || !(pieces instanceof Uint8Array)) invalid()
  const files = info.get('files')
  let total = info.get('length')
  if (Array.isArray(files) && files.length && total === undefined) {
    total = 0
    for (const file of files) {
      if (!(file instanceof Map)) invalid()
      const parts = file.get('path'),
        length = file.get('length')
      if (!Array.isArray(parts) || !parts.length || !parts.every(path) || typeof length !== 'number' || length < 0)
        invalid()
      total += length
    }
  } else if (files !== undefined) invalid()
  if (
    typeof total !== 'number' ||
    total <= 0 ||
    !Number.isSafeInteger(total) ||
    Math.ceil(total / size) * 20 !== pieces.length
  )
    invalid()
}
