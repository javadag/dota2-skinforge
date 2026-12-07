import type { ArmorySlot, CatalogEntry } from './armory.types'
import { formatCatalogName, resolveArmoryEntry } from './armoryCatalog'
import { getHeroSets, getSetEffectiveRarity } from './heroSets'
import { SPECIAL_SLOTS } from '../constants/dotaConstants'

export interface GlobalSearchResult {
  id: string
  kind: 'entry' | 'set' | 'item'
  entry: CatalogEntry
  title: string
  subtitle: string
  rarity?: string
  slot?: ArmorySlot
  searchPrefill?: string
}

function matchScore(haystack: string, query: string): number {
  const lower = haystack.toLowerCase()
  if (lower === query) return 3
  if (lower.startsWith(query)) return 2
  if (lower.includes(query)) return 1
  return 0
}

export function searchGlobalArmory(rawQuery: string, heroes: CatalogEntry[], categories: CatalogEntry[], limit = 40): GlobalSearchResult[] {
  const query = rawQuery.trim().toLowerCase()
  const allEntries = [...heroes, ...categories]

  if (!query) {
    return allEntries.slice(0, Math.min(limit, 16)).map((entry) => ({
      id: `entry:${entry.tag}`,
      kind: 'entry',
      entry,
      title: entry.name ?? formatCatalogName(entry.tag),
      subtitle: entry.group ? `Category · ${entry.group}` : 'Hero'
    }))
  }

  const scored: { score: number; result: GlobalSearchResult }[] = []

  for (const entry of allEntries) {
    const entryName = entry.name ?? formatCatalogName(entry.tag)
    const entryScore = Math.max(
      matchScore(entryName, query),
      matchScore(entry.tag, query),
      ...(entry.alias ?? []).map((a) => matchScore(a, query))
    )
    if (entryScore > 0) {
      scored.push({
        score: entryScore + 10,
        result: {
          id: `entry:${entry.tag}`,
          kind: 'entry',
          entry,
          title: entryName,
          subtitle: entry.group ? `Category · ${entry.group}` : 'Hero'
        }
      })
    }

    if (query.length < 2) continue

    if (!entry.group) {
      for (const set of getHeroSets(entry.tag)) {
        const s = matchScore(set.name, query)
        if (s > 0) {
          scored.push({
            score: s + 5,
            result: {
              id: `set:${entry.tag}:${set.id}`,
              kind: 'set',
              entry,
              title: set.name,
              subtitle: `${entryName} · Complete Set`,
              rarity: getSetEffectiveRarity(set),
              slot: { slot: SPECIAL_SLOTS.COMPLETE_SET, title: 'Complete Set', mods: [] },
              searchPrefill: set.name
            }
          })
        }
      }
    }

    const armory = resolveArmoryEntry(entry.tag, entry)
    if (!armory) continue
    for (const slot of armory.slots) {
      for (const mod of slot.mods) {
        const s = matchScore(mod.name, query)
        if (s > 0) {
          scored.push({
            score: s,
            result: {
              id: `item:${entry.tag}:${slot.slot}:${mod.name}`,
              kind: 'item',
              entry,
              title: mod.name,
              subtitle: `${entryName} · ${slot.title}`,
              rarity: mod.rarity,
              slot,
              searchPrefill: mod.name
            }
          })
        }
      }
    }
  }

  scored.sort((a, b) => b.score - a.score || a.result.title.localeCompare(b.result.title))
  return scored.slice(0, limit).map((item) => item.result)
}
