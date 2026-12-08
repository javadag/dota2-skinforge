import fs from 'fs'
import path from 'path'
import { ITEMS_GAME_VPK_PATH } from '../dota/vpkFormat'
import { readEntry, type VpkIndex } from '../dota/vpkService'
import * as modifier from '../modifier'

export interface CachedItemsSchema {
  key: string
  baseText: string
  parsedDoc: ReturnType<typeof modifier.parseVdf>
  schema: modifier.SchemaIndex
}

let cachedSchema: CachedItemsSchema | null = null

/**
 * Caches the parsed `items_game.txt` AST and schema index keyed by `pak01_dir.vpk`
 * path, mtime, and size so repeated applies skip re-parsing Valve's ~25 MB schema.
 */
export function getOrParseItemsSchema(dotaVpk: string, dotaVpkIndex: VpkIndex): CachedItemsSchema {
  const stat = fs.statSync(dotaVpk)
  const key = `${path.resolve(dotaVpk)}:${stat.mtimeMs}:${stat.size}`
  if (cachedSchema && cachedSchema.key === key) return cachedSchema
  const schemaBytes = readEntry(dotaVpkIndex, ITEMS_GAME_VPK_PATH)
  if (!schemaBytes) throw new Error(`Failed to extract items_game.txt from ${dotaVpk}`)
  const baseText = schemaBytes.toString('utf-8')
  const parsedDoc = modifier.parseVdf(baseText, { opaque: modifier.isOpaqueBlock })
  const schema = modifier.buildSchema(baseText, { document: parsedDoc })
  cachedSchema = { key, baseText, parsedDoc, schema }
  return cachedSchema
}
