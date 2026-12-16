export type Vars = Record<string, string>

export function regex(source: string) {
  const flags = new Set('g')
  const pattern = source.replace(/\(\?([ims]+)\)/g, (_, modifiers: string) => {
    for (const flag of modifiers) flags.add(flag)
    return ''
  })
  return new RegExp(pattern, [...flags].join(''))
}

function expression(code: string, vars: Vars): string {
  const tokens = code.match(/"(?:{{\s*join\s+\.Categories\s+"[^"]*"\s*}}|\\.|[^"\\])*"|[()]|[^\s()"]+|"/g) ?? []
  let i = 0
  function read(depth: number): string {
    const t = tokens[i++]
    if (!t || depth > 32 || t === ')' || t === '"') throw Error('Invalid expression')
    if (t === '(') {
      const value = read(depth + 1)
      if (tokens[i++] !== ')') throw Error('Invalid group')
      return value
    }
    if (t.startsWith('"')) {
      const literal = t.slice(1, -1).replace(/\\"/g, '"')
      return literal.includes('{{') ? render(literal, vars) : literal
    }
    if (
      /^\.(?:Keywords|Today\.Year|False|True|Categories|(?:Result|Config|Query|DownloadUri)\.[\w-]+|DownloadUri\.Query\.[\w-]+)?$/.test(
        t,
      )
    )
      return vars[t] ?? (t === '.True' ? '1' : '')
    if (/^-?\d+(\.\d+)?$/.test(t)) return t
    const args: string[] = []
    while (i < tokens.length && tokens[i] !== ')') args.push(read(depth + 1))
    const [a, b, c] = args
    if (!args.length) throw Error('Missing operand')
    switch (t) {
      case 'and':
        return args.every(Boolean) ? '1' : ''
      case 'or':
        return args.find(Boolean) ?? ''
      case 'not':
        if (args.length === 1) return a ? '' : '1'
        break
      case 'eq':
        if (args.length >= 2) return args.slice(1).includes(a) ? '1' : ''
        break
      case 'ne':
        if (args.length === 2) return a !== b ? '1' : ''
        break
      case 'join':
        if (args.length === 2) return a.split(',').join(b)
        break
      case 're_replace':
        if (args.length === 3) return a.replace(regex(b), c)
    }
    throw Error('Unsupported expression')
  }
  const result = read(0)
  if (i !== tokens.length) throw Error('Unexpected token')
  return result
}

export function render(pattern: string, vars: Vars, encode = (s: string) => s) {
  if (!pattern.includes('{{')) {
    if (pattern.length > 8192) throw Error('Invalid template')
    return pattern
  }
  const parts = pattern.split(/({{(?:{{[^{}]*}}|[^{}]|{(?!{)|}(?!}))*}})/)
  let output = ''
  let steps = 0
  function append(value: string) {
    if (output.length + value.length > 8192) throw Error('Invalid template')
    output += value
  }
  function block(start: number, context: Vars, active: boolean, depth: number): number {
    if (depth > 32) throw Error('Template nesting limit')
    for (let i = start; i < parts.length; i++) {
      if (++steps > 32768) throw Error('Template work limit')
      const part = parts[i]
      if (i % 2 === 0) {
        if (part.includes('{{')) throw Error('Invalid template')
        if (active) append(part)
        continue
      }
      const code = part.slice(2, -2).trim()
      if (code === 'else' || code === 'end') return i
      const control = /^(if|range)\s+(.+)$/s.exec(code)
      if (!control) {
        const value = expression(code, context)
        if (active) append(encode(value))
        continue
      }
      const value = expression(control[2], context)
      const from = i + 1
      if (control[1] === 'range') {
        if (control[2] !== '.Categories') throw Error('Invalid range')
        const ids = active && value ? value.split(',') : []
        if (!ids.length) i = block(from, context, false, depth + 1)
        for (const id of ids) i = block(from, { ...context, '.': id }, true, depth + 1)
      } else i = block(from, context, active && !!value, depth + 1)
      if (parts[i]?.slice(2, -2).trim() === 'else') i = block(i + 1, context, active && !value, depth + 1)
      if (parts[i]?.slice(2, -2).trim() !== 'end') throw Error('Missing end')
    }
    return parts.length
  }
  if (block(0, vars, true, 0) !== parts.length) throw Error('Unexpected template control')
  return output
}

export const balancedGroup = String.raw`\(((?>[^()]+|(?<o>)\(|(?<-o>)\))*(?(o)(?!)))(?<!\bHONE)(?<=\s*- [\w]+)\)$`
export function unwrapGroup(text: string) {
  if (!/- \w+\)$/.test(text) || /\bHONE\)$/.test(text)) return text
  let depth = 0
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ')') depth++
    if (text[i] === '(' && --depth === 0) return text.slice(0, i) + text.slice(i + 1, -1)
  }
  return text
}
