import { baseModelForHero } from '../modifier/heroBaseModels'
import { type SchemaIndex, buildSchema, type SchemaItem, defaultFor } from '../modifier/schema'
import { materializeDeep, getNode, isNode, getString } from '../modifier/vdf'
import { assetModifiers, staticSocketModifiers } from '../modifier/visuals'
import { type ReceiptOptions, readerFor, LEAF_ASSET_KINDS, kindOf, refsInside } from './readAssetDependencies'
export { type ReceiptOptions } from './readAssetDependencies'

export interface AssetFile {
  /** Path inside the pack. */
  dest: string
  /** Where the bytes come from in Valve's archive, or null when nothing provides them. */
  source: string | null
  kind: 'model' | 'effect' | 'material' | 'texture' | 'sound' | 'soundevent' | 'snapshot'
  /** What pulled it in. */
  via: string
}

export interface SpawnEffect {
  modifier: string
  present: boolean
}

export interface AssetReceipt {
  item: { id: string; name: string; hero: string; slot: string }
  target: { id: string; name: string; model: string | null }
  /**
   * How this item has to reach the game.
   *
   * `swap`     its own model exists in the game; copy it onto the slot path.
   * `prepared` it swaps the hero's whole body, so the model has to be authored (mesh merged
   *            onto the hero's skeleton, with the item's own animations). Nothing in the
   *            game can be copied into place, and a straight copy animates as a T-pose.
   * `data`     no model at all; item data only.
   */
  kind: 'swap' | 'prepared' | 'data'
  files: AssetFile[]
  /** Effects that create something new, so they have no vanilla file to replace. */
  spawns: SpawnEffect[]
  missing: string[]
}

export function receiptFor(schemaText: string, itemId: string, options: ReceiptOptions, prebuilt?: SchemaIndex): AssetReceipt | null {
  const schema = prebuilt ?? buildSchema(schemaText)
  const item: SchemaItem | undefined = schema.items.get(itemId)
  if (!item) return null

  const { exists: existsInValve, read: readValveFile } = readerFor(options)
  const hero = item.heroes[0] ?? ''
  const slot = item.resolvedSlot || item.slot
  const target = hero && slot ? defaultFor(schema, hero, slot) : undefined

  const node = item.entry.value
  if (typeof node === 'string') return null
  materializeDeep(schemaText, node)
  const visuals = getNode(node, 'visuals')

  const files = new Map<string, AssetFile>()
  const spawns: SpawnEffect[] = []

  const follow = (start: string, depth: number): void => {
    if (depth < 0 || LEAF_ASSET_KINDS.has(kindOf(start))) return
    const bytes = readValveFile(start)
    if (!bytes) return
    for (const ref of refsInside(bytes)) {
      if (files.has(ref)) continue
      const kind = kindOf(ref)
      files.set(ref, { dest: ref, source: existsInValve(ref) ? ref : null, kind, via: start })
      if (!LEAF_ASSET_KINDS.has(kind)) follow(ref, depth - 1)
    }
  }

  const vanillaModel = target ? (target.model ?? null) : null
  const cosmeticModel = item.model ?? null
  if (cosmeticModel) {
    const dest = vanillaModel && vanillaModel !== cosmeticModel ? vanillaModel : cosmeticModel
    files.set(dest, { dest, source: existsInValve(cosmeticModel) ? cosmeticModel : null, kind: 'model', via: 'model_player' })
    follow(cosmeticModel, 2)
  }

  let bodySwap = false
  if (slot === 'hero_base') {
    // An arcana that changes the body through a model skin still needs an authored model:
    // the skin selects a mesh variant, but the arcana's animations and weapon attachment
    // are not in the game's base model. Verified in game — skin 1 alone gives the right
    // look in the armory and the default stance with a detached weapon in a match.
    if (visuals && !visuals.opaque && assetModifiers(visuals).some((e) => isNode(e.value) && getString(e.value, 'type') === 'model_skin')) {
      bodySwap = true
    }
  }

  const modifierNodes = [
    ...(visuals && !visuals.opaque ? assetModifiers(visuals).map((entry) => entry.value) : []),
    ...staticSocketModifiers(schema, node).modifiers
  ]
  for (const modValue of modifierNodes) {
    if (!isNode(modValue)) continue
    const modifier = getString(modValue, 'modifier')
    if (!modifier || !/\.(vpcf|vsnd|vsndevts|vsnap|vmdl)$/.test(modifier)) continue
    const asset = getString(modValue, 'asset')
    const type = getString(modValue, 'type') ?? ''

    // A body swap: the modifier is the arcana body, delivered at the hero's own model path.
    if (type === 'entity_model' && asset?.startsWith('npc_dota_hero_')) {
      const dest = baseModelForHero(asset.slice('npc_dota_hero_'.length))
      if (modifier !== dest) bodySwap = true
      if (!files.has(dest)) {
        files.set(dest, { dest, source: existsInValve(modifier) ? modifier : null, kind: 'model', via: modifier })
        follow(modifier, 2)
      }
      continue
    }

    // `asset` is a file path only for `particle`/`model` style entries. For the rest it is
    // an entity name, so the file keeps its own path.
    const assetIsPath = asset !== undefined && /^(materials|models|particles|sounds|soundevents)\//.test(asset)
    if (!assetIsPath) {
      spawns.push({ modifier, present: existsInValve(modifier) })
      follow(modifier, 2)
      continue
    }
    if (!files.has(asset)) {
      files.set(asset, { dest: asset, source: existsInValve(modifier) ? modifier : null, kind: kindOf(asset), via: modifier })
      follow(modifier, 2)
    }
  }

  const all = [...files.values()]
  return {
    item: { id: itemId, name: item.name, hero, slot },
    target: { id: target?.id ?? '-', name: target?.name ?? '-', model: vanillaModel },
    kind: bodySwap ? 'prepared' : cosmeticModel ? 'swap' : 'data',
    files: all,
    spawns,
    missing: all.filter((f) => !f.source).map((f) => f.dest)
  }
}
