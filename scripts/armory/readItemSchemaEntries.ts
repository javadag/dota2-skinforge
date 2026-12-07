import fs from 'fs'

export interface ItemNameIndexEntry {
  name: string
  /** Valve `item_slot` (head, weapon, back, ...), empty when the item has none. */
  slot: string
  /** Hero folder from `image_inventory` (`econ/items/<hero>/...`), empty for non-hero items. */
  hero: string
}

/** Like `readItemsGame`, but keeps the fields needed to match heroes and slots. */
export function readItemsGameEntries(filePath: string): Map<number, ItemNameIndexEntry> {
  const text = fs.readFileSync(filePath, 'utf8')
  let p = 0

  const isSpace = (c: number) => c === 32 || c === 9 || c === 10 || c === 13 || c === 11 || c === 12 || c === 0xfeff
  const skipWs = (): void => {
    while (p < text.length) {
      const c = text.charCodeAt(p)
      if (isSpace(c)) {
        p++
        continue
      }
      if (c === 47 && text.charCodeAt(p + 1) === 47) {
        while (p < text.length && text[p] !== '\n') p++
        continue
      }
      if (c === 47 && text.charCodeAt(p + 1) === 42) {
        const end = text.indexOf('*/', p + 2)
        p = end < 0 ? text.length : end + 2
        continue
      }
      break
    }
  }
  const readString = (): string => {
    skipWs()
    if (text[p] !== '"') throw new Error(`items_game: expected string at offset ${p}`)
    p++
    let out = ''
    while (p < text.length) {
      const ch = text[p]
      if (ch === '\\' && (text[p + 1] === '"' || text[p + 1] === '\\')) {
        out += text[p + 1]
        p += 2
        continue
      }
      if (ch === '"') {
        p++
        return out
      }
      out += ch
      p++
    }
    throw new Error('items_game: unterminated string')
  }
  const skipBlock = (): void => {
    skipWs()
    if (text[p] !== '{') throw new Error(`items_game: expected block at offset ${p}`)
    let depth = 0
    while (p < text.length) {
      const ch = text[p]
      if (ch === '"') {
        readString()
        continue
      }
      if (ch === '{') depth++
      else if (ch === '}' && --depth === 0) {
        p++
        return
      }
      p++
    }
    throw new Error('items_game: unterminated block')
  }
  const enter = (key: string): void => {
    if (readString() !== key) throw new Error(`items_game: expected "${key}"`)
    skipWs()
    if (text[p] !== '{') throw new Error(`items_game: expected block after "${key}"`)
    p++
  }

  enter('items_game')

  while (true) {
    const key = readString()
    skipWs()
    if (text[p] !== '{') {
      readString()
      continue
    }
    if (key === 'items') {
      p++
      break
    }
    skipBlock()
  }

  const items = new Map<number, ItemNameIndexEntry>()
  while (true) {
    skipWs()
    if (text[p] === '}') break
    const id = Number(readString())
    skipWs()
    if (text[p] !== '{') throw new Error(`items_game: expected item block at offset ${p}`)
    p++
    let name = ''
    let slot = ''
    let inventory = ''
    let model = ''
    while (true) {
      skipWs()
      if (text[p] === '}') {
        p++
        break
      }
      const key = readString()
      skipWs()
      if (text[p] === '{') skipBlock()
      else {
        const value = readString()
        if (key === 'name') name = value
        else if (key === 'item_slot') slot = value
        else if (key === 'image_inventory') inventory = value
        else if (key === 'model_player') model = value
      }
    }
    if (!name) continue
    const hero = /^econ\/items\/([^/]+)\//.exec(inventory)?.[1] ?? /^models\/items\/([^/]+)\//.exec(model)?.[1] ?? ''
    items.set(id, { name, slot, hero })
  }

  return items
}

export function readItemsGame(filePath: string): Map<number, string> {
  return new Map([...readItemsGameEntries(filePath)].map(([id, item]) => [id, item.name]))
}
