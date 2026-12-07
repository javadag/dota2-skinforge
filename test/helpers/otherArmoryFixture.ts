import type { SchemaItem, SchemaIndex } from '../../src/main/services/modifier/schema'

export function makeItem(overrides: Partial<SchemaItem> & { id: string; name: string; prefab: string }): SchemaItem {
  return {
    id: overrides.id,
    name: overrides.name,
    prefab: overrides.prefab,
    slot: overrides.slot ?? '',
    resolvedSlot: overrides.resolvedSlot ?? overrides.slot ?? '',
    slotSource: 'declared',
    rarity: overrides.rarity ?? 'mythical',
    heroes: overrides.heroes ?? [],
    model: '',
    particleFolder: '',
    image: overrides.image ?? `econ/items/test/${overrides.id}`,
    forcesDefaultSlots: [],
    forcesDefaultExceptions: [],
    entry: {} as SchemaItem['entry']
  }
}

export function makeSchema(items: SchemaItem[]): SchemaIndex {
  return {
    items: new Map(items.map((item) => [item.id, item])),
    byName: new Map(items.map((item) => [item.name.toLowerCase(), item])),
    defaults: new Map(),
    localization: new Map(),
    personaSelectors: new Map(),
    assetModifierBundles: new Map()
  }
}
