/**
 * Dota 2 SkinForge — VDF / KeyValues parser, span-preserving editor and serializer.
 *
 * Parsing is index-based over the raw string so every node and entry keeps its exact
 * source span, and KeyValues allows repeated keys (`visuals` holds many
 * `asset_modifier` blocks), so entries are stored as an ordered list rather than a map.
 *
 * items_game.txt is ~50 MB and most of it is portrait/camera data we never read.
 * `opaque` lets the parser record a nested block's span without materializing it, so
 * the index stays small; `materialize` fills a block in on demand when we actually
 * need to read or rewrite it.
 *
 * Edits are emitted as splices against the original text: each touched item block is
 * cloned, mutated and re-serialized over its own span. Untouched bytes are copied
 * verbatim, so untouched parts of the schema stay byte-identical.
 */
import { isNode } from './vdfNodes'
import { readToken, skipBlock, skipTrivia, VdfParseError, type Cursor } from './vdfTokens'

export type VdfValue = string | VdfNode

export interface VdfEntry {
  key: string
  value: VdfValue
  /** Span of the quoted key token. */
  keyStart: number
  keyEnd: number
  /** Span of the value: the quoted string token, or the `{ ... }` block. */
  valueStart: number
  valueEnd: number
}

export interface VdfNode {
  entries: VdfEntry[]
  /** Offset of the opening brace. */
  start: number
  /** Offset just past the closing brace. */
  end: number
  /** True when the block's contents were skipped and must be materialized first. */
  opaque?: boolean
}

/** Called for every nested block; return true to keep it as an unparsed span. */
export type OpaquePredicate = (key: string, depth: number) => boolean

export interface ParseOptions {
  opaque?: OpaquePredicate
}

export interface VdfDocument {
  /** Top-level key, e.g. `items_game`. */
  key: string
  /** Contents of the top-level block. */
  root: VdfNode
}

function parseNode(text: string, c: Cursor, depth: number, options: ParseOptions): VdfNode {
  const start = c.pos
  c.pos++ // consume '{'
  const entries: VdfEntry[] = []

  for (;;) {
    skipTrivia(text, c)
    if (c.pos >= text.length) {
      // A truncated items_game.txt must fail loudly rather than yield a partial tree.
      throw new VdfParseError('Unterminated block', start)
    }
    if (text[c.pos] === '}') {
      c.pos++
      break
    }
    if (text[c.pos] !== '"') {
      throw new VdfParseError(`Expected a quoted key but found ${JSON.stringify(text[c.pos])}`, c.pos)
    }

    const key = readToken(text, c)
    skipTrivia(text, c)

    let value: VdfValue
    let valueStart: number
    let valueEnd: number
    if (text[c.pos] === '{') {
      const childDepth = depth + 1
      if (options.opaque && options.opaque(key.value, childDepth)) {
        valueStart = c.pos
        valueEnd = skipBlock(text, c)
        value = { entries: [], start: valueStart, end: valueEnd, opaque: true }
      } else {
        const child = parseNode(text, c, childDepth, options)
        value = child
        valueStart = child.start
        valueEnd = child.end
      }
    } else {
      const scalar = readToken(text, c)
      value = scalar.value
      valueStart = scalar.start
      valueEnd = scalar.end
    }

    entries.push({ key: key.value, value, keyStart: key.start, keyEnd: key.end, valueStart, valueEnd })
  }

  return { entries, start, end: c.pos }
}

/** Parse a full VDF document such as `items_game.txt`. */
export function parseVdf(text: string, options: ParseOptions = {}): VdfDocument {
  const c: Cursor = { pos: 0 }
  skipTrivia(text, c)
  if (c.pos >= text.length) throw new VdfParseError('Empty document', 0)

  const key = readToken(text, c)
  skipTrivia(text, c)
  if (text[c.pos] !== '{') {
    throw new VdfParseError(`Expected "{" after top-level key "${key.value}"`, c.pos)
  }
  const root = parseNode(text, c, 0, options)

  skipTrivia(text, c)
  if (c.pos !== text.length) {
    throw new VdfParseError('Trailing content after top-level block', c.pos)
  }
  return { key: key.value, root }
}

/** Fill in a block that was left opaque by the initial parse. */
export function materialize(text: string, node: VdfNode): VdfNode {
  if (!node.opaque) return node
  if (text[node.start] !== '{') {
    throw new VdfParseError('Opaque node span does not start with "{"', node.start)
  }
  const c: Cursor = { pos: node.start }
  const parsed = parseNode(text, c, 0, {})
  if (parsed.end !== node.end) {
    throw new VdfParseError('Materialized block span does not match the recorded span', node.start)
  }
  node.entries = parsed.entries
  node.opaque = undefined
  return node
}

/**
 * Materialize a block and every opaque descendant. Required before cloning or
 * serializing a node, otherwise nested opaque blocks would serialize as `{}`.
 */
export function materializeDeep(text: string, node: VdfNode): VdfNode {
  materialize(text, node)
  for (const entry of node.entries) {
    if (isNode(entry.value)) materializeDeep(text, entry.value)
  }
  return node
}
