import type { ValidationResult } from './compile.types'
import { isOpaqueBlock } from './schema'
import { getNode, getString, materializeDeep, parseVdf, type VdfDocument } from './vdf'

function countItemBlocks(doc: VdfDocument): number {
  const items = getNode(doc.root, 'items')
  return items && !items.opaque ? items.entries.length : 0
}

/**
 * Re-parse the generated schema and confirm it is still structurally sound and that
 * every rewritten item actually carries the expected model. A failure here aborts the
 * install rather than shipping a corrupt `items_game.txt`.
 */
export function validateCompiledItems(
  content: string,
  before: VdfDocument,
  expectedModel: Map<string, string | null>,
  warnings: string[]
): ValidationResult {
  const errors: string[] = []
  const itemCountBefore = countItemBlocks(before)

  let after: VdfDocument
  try {
    after = parseVdf(content, { opaque: isOpaqueBlock })
  } catch (error) {
    return {
      ok: false,
      itemCountBefore,
      itemCountAfter: 0,
      errors: [`Generated schema is not valid VDF: ${error instanceof Error ? error.message : String(error)}`]
    }
  }

  const itemCountAfter = countItemBlocks(after)
  if (itemCountAfter !== itemCountBefore) {
    errors.push(`Item block count changed: ${itemCountBefore} -> ${itemCountAfter}`)
  }

  const itemsNode = getNode(after.root, 'items')

  for (const [id, model] of expectedModel) {
    const entry = itemsNode && !itemsNode.opaque ? itemsNode.entries.find((candidate) => candidate.key === id) : undefined
    if (!entry || typeof entry.value === 'string') {
      errors.push(`Item ${id} is missing from the generated schema`)
      continue
    }
    materializeDeep(content, entry.value)
    const actual = getString(entry.value, 'model_player') ?? null
    if (model !== null && actual !== model) {
      errors.push(`Item ${id}: expected model_player "${model}" but found "${actual ?? '(none)'}"`)
    }
  }

  if (errors.length > 0) warnings.push(...errors)
  return { ok: errors.length === 0, itemCountBefore, itemCountAfter, errors }
}
