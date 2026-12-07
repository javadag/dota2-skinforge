/**
 * Neutralizes non-persona (adult) wearable item blocks for heroes with an active Persona.
 *
 * Because a Persona replaces the hero's root `.vmdl_c` globally in the VPK, another player
 * picking the same hero with paid adult cosmetics (or the local player having adult items
 * equipped in Steam) would otherwise attach adult-sized meshes and visuals onto the Persona
 * skeleton.
 *
 * Crucial Source 2 precache rule: when a player has a paid wearable equipped in Steam, the
 * server only precaches THAT wearable's own `model_player` path — NOT the hero's default
 * slot model. Rewriting `model_player` to the default slot path causes "Attempting to set
 * nonresident model" errors (naked hero / pink ERROR on reconnect). Instead, we keep each
 * paid wearable's own `model_player` paths intact in `items_game.txt`, replace its visuals
 * with the default slot's visuals (with `skip_model_combine = "1"`), and return VPK model
 * overrides that stage the Persona's slot `.vmdl_c` (or `invisiblebox.vmdl_c`) at each paid
 * wearable's own `.vmdl_c` path. VPK chunk deduplication keeps the size cost near zero.
 */

import { isPersonaSlot, type SchemaIndex } from '../../modifier/schema'
import { cloneNode, detectEol, getNode, getString, parseVdf, removeKey, serializeValue, setEntry, type VdfNode } from '../../modifier/vdf'
import { applyItemBlocks, readItemsSection } from '../../modifier/itemBlocks'

const INVISIBLE_MODEL = 'models/development/invisiblebox.vmdl'

/** Slots whose assets do not attach adult clothing onto the hero's main body skeleton. */
const NON_BODY_SLOTS = new Set([
  'summon',
  'shapeshift',
  'voice',
  'taunt',
  'pet',
  'ability_effects',
  'ability1',
  'ability2',
  'ability3',
  'ability4',
  'ability_ultimate',
  'action_item',
  'ambient_effects',
  'weather',
  'cursor_pack',
  'loading_screen',
  'music',
  'courier',
  'ward'
])

interface DefaultSlotTemplate {
  modelPlayer?: string
  particleFolder?: string
  visuals?: VdfNode
}

export interface PersonaAdultModelOverride {
  /** Game-relative compiled `.vmdl_c` path of the paid adult wearable. */
  destPath: string
  /** Game-relative compiled `.vmdl_c` path to copy from (Persona's default slot model or invisiblebox). */
  sourcePath: string
}

function toCompiledModelPath(modelPath: string): string {
  const clean = modelPath.trim().replace(/\\/g, '/').replace(/^\/+/, '')
  return clean.endsWith('_c') ? clean : `${clean}_c`
}

function isSharedPlaceholderModel(modelPath: string): boolean {
  const lower = modelPath.toLowerCase()
  return lower.startsWith('models/development/') || lower.includes('prop_null.vmdl') || lower === 'models/error.vmdl_c'
}

export function neutralizePersonaAdultWearables(
  content: string,
  schema: SchemaIndex,
  personaHeroes: ReadonlySet<string>
): { content: string; targets: string[]; modelOverrides: PersonaAdultModelOverride[] } {
  if (!personaHeroes.size) return { content, targets: [], modelOverrides: [] }

  const { blocks } = readItemsSection(content)
  const eol = detectEol(content)

  // Snapshot each active persona hero's already-compiled default slot blocks so adult
  // wearables in the same slot mirror the exact Persona visuals and VPK slot model.
  const templates = new Map<string, DefaultSlotTemplate>()
  for (const hero of personaHeroes) {
    const heroDefaults = schema.defaults.get(hero)
    if (!heroDefaults) continue
    for (const [slot, defaultItem] of heroDefaults) {
      if (isPersonaSlot(slot) || NON_BODY_SLOTS.has(slot)) continue
      const span = blocks.get(defaultItem.id)
      if (!span) continue
      const root = parseVdf(content.slice(span.start, span.end)).root
      const visuals = getNode(root, 'visuals')
      templates.set(`${hero}/${slot}`, {
        modelPlayer: getString(root, 'model_player'),
        particleFolder: getString(root, 'particle_folder'),
        visuals: visuals && !visuals.opaque ? visuals : undefined
      })
    }
  }

  const changes = new Map<string, string>()
  const modelOverrides: PersonaAdultModelOverride[] = []
  const seenDest = new Set<string>()

  for (const item of schema.items.values()) {
    if (item.prefab !== 'wearable') continue
    if (item.heroes.length !== 1) continue
    const hero = item.heroes[0]
    if (!personaHeroes.has(hero)) continue
    if (!item.resolvedSlot || isPersonaSlot(item.resolvedSlot) || NON_BODY_SLOTS.has(item.resolvedSlot)) continue

    const span = blocks.get(item.id)
    if (!span) continue
    const root = parseVdf(content.slice(span.start, span.end)).root
    const template = templates.get(`${hero}/${item.resolvedSlot}`)
    const sourceModel = toCompiledModelPath(template?.modelPlayer || INVISIBLE_MODEL)

    // Keep the wearable's own `model_player` / `model_playerN` paths in `items_game.txt`
    // so the server-precached paths stay resident, and stage the Persona model at each path.
    for (const entry of root.entries) {
      if (typeof entry.value !== 'string') continue
      if (!/^model_player\d*$/i.test(entry.key)) continue
      const val = entry.value.trim()
      if (!val || !/\.vmdl(?:_c)?$/i.test(val)) continue
      const destPath = toCompiledModelPath(val)
      // Never overwrite shared Valve placeholder models (e.g. invisiblebox.vmdl used by
      // bare-fist items like Axe Unleashed), or every hero hiding a slot gets the Persona piece.
      if (isSharedPlaceholderModel(destPath)) continue
      const destKey = destPath.toLowerCase()
      if (destKey !== sourceModel.toLowerCase() && !seenDest.has(destKey)) {
        seenDest.add(destKey)
        modelOverrides.push({ destPath, sourcePath: sourceModel })
      }
    }

    removeKey(root, 'additional_wearable')

    if (template?.particleFolder) setEntry(root, 'particle_folder', template.particleFolder)
    else removeKey(root, 'particle_folder')

    if (template?.visuals) {
      const cloned = cloneNode(template.visuals)
      setEntry(cloned, 'skip_model_combine', '1')
      setEntry(root, 'visuals', cloned)
    } else {
      const vis: VdfNode = { entries: [], start: 0, end: 0 }
      setEntry(vis, 'skip_model_combine', '1')
      setEntry(root, 'visuals', vis)
    }

    changes.set(item.id, serializeValue(root, 2, eol))
  }

  if (!changes.size) return { content, targets: [], modelOverrides }
  return {
    content: applyItemBlocks(content, changes, { sanitize: false }).text,
    targets: [...changes.keys()],
    modelOverrides
  }
}
