import type { VdfNode, VdfValue } from './parseVdf'
import { isNode } from './vdfNodes'

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

export function escapeToken(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

export function serializeValue(value: VdfValue, indent: number, eol: string): string {
  if (!isNode(value)) return escapeToken(value)
  if (value.opaque) throw new Error('Cannot serialize an opaque node — materialize it first')
  const pad = '\t'.repeat(indent)
  if (value.entries.length === 0) return `{}`
  const inner = '\t'.repeat(indent + 1)
  const parts = value.entries.map((entry) => {
    const key = escapeToken(entry.key)
    if (isNode(entry.value)) return `${inner}${key}${eol}${serializeValue(entry.value, indent + 1, eol)}`
    return `${inner}${key}\t\t${escapeToken(entry.value)}`
  })
  return `{${eol}${parts.join(eol)}${eol}${pad}}`
}

// ---------------------------------------------------------------------------
// Splices — the only way this module writes into the source document
// ---------------------------------------------------------------------------

export interface Splice {
  start: number
  end: number
  text: string
}

/**
 * Re-serialize a whole node over its own span. Used for the item blocks we touch:
 * each item is replaced exactly once, so splices can never overlap.
 */
export function spliceNode(node: VdfNode, eol: string, indent: number): Splice {
  return { start: node.start, end: node.end, text: serializeValue(node, indent, eol) }
}

/** Single-pass splice application: O(source length), never O(splices x length). */
export function applySplices(text: string, splices: Splice[]): string {
  if (splices.length === 0) return text
  const ordered = [...splices].sort((a, b) => a.start - b.start)
  const parts: string[] = []
  let cursor = 0
  for (const splice of ordered) {
    if (splice.end < splice.start) throw new Error(`Invalid splice at ${splice.start}-${splice.end}`)
    if (splice.start < cursor) throw new Error(`Overlapping splice at ${splice.start}-${splice.end}`)
    parts.push(text.slice(cursor, splice.start), splice.text)
    cursor = splice.end
  }
  parts.push(text.slice(cursor))
  return parts.join('')
}

/** Detect the dominant line ending so generated text matches the source. */
export function detectEol(text: string): string {
  const lf = text.indexOf('\n')
  if (lf > 0 && text[lf - 1] === '\r') return '\r\n'
  return '\n'
}
