export class VdfParseError extends Error {
  constructor(
    message: string,
    readonly offset: number
  ) {
    super(`${message} (at offset ${offset})`)
    this.name = 'VdfParseError'
  }
}

export interface Cursor {
  pos: number
}

function isWhitespace(code: number): boolean {
  // 0xfeff is a UTF-8 BOM, which Valve's localization files begin with.
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 11 || code === 12 || code === 0xfeff
}

export function skipTrivia(text: string, c: Cursor): void {
  while (c.pos < text.length) {
    const code = text.charCodeAt(c.pos)
    if (isWhitespace(code)) {
      c.pos++
      continue
    }
    if (code === 47 /* / */) {
      const next = text.charCodeAt(c.pos + 1)
      if (next === 47) {
        while (c.pos < text.length && text[c.pos] !== '\n') c.pos++
        continue
      }
      if (next === 42 /* * */) {
        const close = text.indexOf('*/', c.pos + 2)
        c.pos = close === -1 ? text.length : close + 2
        continue
      }
    }
    return
  }
}

interface Token {
  value: string
  start: number
  end: number
}

export function readToken(text: string, c: Cursor): Token {
  const start = c.pos
  if (text[c.pos] === '"') {
    c.pos++
    let value = ''
    let simple = true
    while (c.pos < text.length) {
      const ch = text[c.pos]
      if (ch === '\\' && c.pos + 1 < text.length) {
        const next = text[c.pos + 1]
        if (next === '"' || next === '\\') {
          value += next
          simple = false
          c.pos += 2
          continue
        }
        value += ch
        simple = false
        c.pos++
        continue
      }
      if (ch === '"') {
        c.pos++
        // Fast path: no escapes, so the raw slice is the value.
        return simple ? { value: text.slice(start + 1, c.pos - 1), start, end: c.pos } : { value, start, end: c.pos }
      }
      value += ch
      c.pos++
    }
    return { value, start, end: c.pos }
  }

  while (c.pos < text.length) {
    const ch = text[c.pos]
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '{' || ch === '}' || ch === '"') break
    c.pos++
  }
  return { value: text.slice(start, c.pos), start, end: c.pos }
}

/** Advance past a balanced `{ ... }` block, respecting quoted strings and comments. */
export function skipBlock(text: string, c: Cursor): number {
  const start = c.pos
  c.pos++ // consume '{'
  let depth = 1
  while (c.pos < text.length) {
    const ch = text[c.pos]
    if (ch === '/' && text[c.pos + 1] === '/') {
      c.pos += 2
      while (c.pos < text.length && text[c.pos] !== '\n') c.pos++
      continue
    }
    if (ch === '/' && text[c.pos + 1] === '*') {
      c.pos += 2
      while (c.pos + 1 < text.length && !(text[c.pos] === '*' && text[c.pos + 1] === '/')) c.pos++
      c.pos = Math.min(text.length, c.pos + 2)
      continue
    }
    if (ch === '"') {
      c.pos++
      while (c.pos < text.length) {
        if (text[c.pos] === '\\') {
          c.pos += 2
          continue
        }
        if (text[c.pos] === '"') {
          c.pos++
          break
        }
        c.pos++
      }
      continue
    }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        c.pos++
        return c.pos
      }
    }
    c.pos++
  }
  throw new VdfParseError('Unterminated block', start)
}
