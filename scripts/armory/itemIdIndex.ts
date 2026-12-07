export { type ItemNameIndexEntry, readItemsGameEntries, readItemsGame } from './readItemSchemaEntries'

export interface ItemIndex {
  byName: Map<string, number>
  byKey: Map<string, number>
  keyWords: Map<string, string[]>
}

const STOP_WORDS = new Set(['the', 'and', 'of', 'ft', 'feat', 'by', 'for', 'a'])

const NOISE_WORDS = new Set(['hud', 'announcer', 'music', 'pack', 'ward', 'cursor', 'screen', 'loading', 'style', 'level', 'bundle'])

/** Extra words the catalog omits but the schema keeps. */
const QUALIFIERS = new Set([
  'ft',
  'feat',
  'wayne',
  'june',
  '10th',
  'anniversary',
  'sand',
  'sands',
  'baby',
  'seasonal',
  'terrain',
  'interdimensional'
])

export function normalizeWords(value: string): string[] {
  const expanded = value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/megakills?/gi, 'mega kill')
    .replace(/killstreaks?/gi, 'kill streak')
    .replace(/versus\s*screen/gi, 'versus screen')
  return expanded
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((word) => word && !STOP_WORDS.has(word))
    .map((word) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word))
}

const keyOf = (value: string): string => normalizeWords(value).sort().join(' ')

export function buildItemIndex(items: Map<number, string>): ItemIndex {
  const byName = new Map<string, number>()
  const byKey = new Map<string, number>()
  const keyWords = new Map<string, string[]>()

  for (const [id, name] of items) {
    if (!byName.has(name)) byName.set(name, id)
    const key = keyOf(name)
    if (!byKey.has(key)) {
      byKey.set(key, id)
      keyWords.set(key, key.split(' '))
    }
  }

  return { byName, byKey, keyWords }
}

export function findItemId(rawName: string, index: ItemIndex, aliases: Record<string, string> = {}): number | null {
  const name = rawName.replace(/^terrain\s*[-–:]\s*/i, '')
  const alias = aliases[rawName] ?? aliases[name]
  const candidates = alias ? [alias] : [name]

  for (const candidate of candidates) {
    if (index.byName.has(candidate)) return index.byName.get(candidate)!
    if (index.byKey.has(keyOf(candidate))) return index.byKey.get(keyOf(candidate))!
  }

  // "Beaver Knight Style 1" -> "Beaver Knight"
  const styleBase = name.replace(/\s*(?:-\s*)?style\s*\d+$/i, '')
  if (styleBase !== name) {
    if (index.byName.has(styleBase)) return index.byName.get(styleBase)!
    if (index.byKey.has(keyOf(styleBase))) return index.byKey.get(keyOf(styleBase))!
  }

  // "Antiquity HUD" -> "Antiquity"
  const noiseStripped = normalizeWords(name)
    .filter((word) => !NOISE_WORDS.has(word))
    .join(' ')
  if (noiseStripped && index.byKey.has(noiseStripped)) return index.byKey.get(noiseStripped)!

  // Subset matches: the schema name carries qualifiers the catalog drops ("(ft. Wayne June)"),
  // or the catalog carries a category word the schema item omits ("Antiquity HUD").
  const words = normalizeWords(name)
  let best: { id: number; extra: number } | null = null
  for (const [key, schemaWords] of index.keyWords) {
    let extra: string[] | null = null
    if (schemaWords.length > words.length && schemaWords.length - words.length <= 4) {
      if (words.every((word) => schemaWords.includes(word))) extra = schemaWords.filter((word) => !words.includes(word))
    } else if (words.length > schemaWords.length && words.length >= 2) {
      if (schemaWords.every((word) => words.includes(word))) {
        const diff = words.filter((word) => !schemaWords.includes(word))
        if (diff.every((word) => NOISE_WORDS.has(word))) extra = diff
      }
    }
    if (!extra) continue
    const qualifiersOnly = schemaWords.length > words.length ? extra.every((word) => QUALIFIERS.has(word)) : true
    if (!qualifiersOnly) continue
    if (!best || extra.length < best.extra) best = { id: index.byKey.get(key)!, extra: extra.length }
  }

  return best?.id ?? null
}
