import fs from 'fs'
import { getOrLoadVpkIndex, readVpkEntry, type VpkIndex } from '../dota/vpkService'
import type { ApplyOverlayOptions, DirAlias, OverlayResult, PathMapping } from './overlay.types'
import { resolveFile } from './overlayManifest'

export function createOverlayAssetWriter(options: ApplyOverlayOptions, result: OverlayResult) {
  let vpkIdx: VpkIndex | null = options.vpkIndex ?? null

  const getVpkIndex = (): VpkIndex | null => {
    if (vpkIdx) return vpkIdx
    if (options.dotaVpk && fs.existsSync(options.dotaVpk)) {
      try {
        vpkIdx = getOrLoadVpkIndex(options.dotaVpk)
      } catch {
        vpkIdx = null
      }
    }
    return vpkIdx
  }

  const copyGroupFile = (group: string, rel: string): boolean => {
    const source = resolveFile(group, rel)
    if (!source) {
      result.missing.push(rel)
      return false
    }
    const cleanRel = rel.replace(/\\/g, '/')
    result.entries.push({ vpkPath: cleanRel, source })
    result.copied++
    result.bytes += fs.statSync(source).size
    return true
  }

  const copyAlias = (group: string, mapping: PathMapping): void => {
    const cleanSrc = mapping.src.replace(/\\/g, '/').toLowerCase()
    let existing: { vpkPath: string; source: string | Buffer } | undefined
    for (let i = result.entries.length - 1; i >= 0; i--) {
      if (result.entries[i].vpkPath.toLowerCase() === cleanSrc) {
        existing = result.entries[i]
        break
      }
    }
    const source = existing ? existing.source : resolveFile(group, mapping.src)
    if (!source) {
      result.missing.push(mapping.dst)
      return
    }
    const cleanDst = mapping.dst.replace(/\\/g, '/')
    result.entries.push({ vpkPath: cleanDst, source })
    result.copied++
    result.bytes += Buffer.isBuffer(source) ? source.length : fs.statSync(source).size
  }

  const copyDirAliases = (group: string, dirAliases?: DirAlias[]): void => {
    for (const dir of dirAliases ?? []) {
      const srcDir = dir.srcDir.replace(/\/+$/, '')
      const dstDir = dir.dstDir.replace(/\/+$/, '')
      for (const file of dir.files) {
        copyAlias(group, { src: `${srcDir}/${file}`, dst: `${dstDir}/${file}` })
      }
    }
  }

  const copyFromValve = (mapping: PathMapping): void => {
    const idx = getVpkIndex()
    if (!idx) {
      result.missing.push(mapping.dst)
      return
    }
    const bytes = readVpkEntry(idx, mapping.src, { fallbackCompiled: true })
    if (!bytes) {
      result.missing.push(mapping.dst)
      return
    }
    const cleanDst = mapping.dst.replace(/\\/g, '/')
    result.entries.push({ vpkPath: cleanDst, source: bytes })
    result.copied++
    result.bytes += bytes.length
  }

  return { copyGroupFile, copyAlias, copyDirAliases, copyFromValve, getVpkIndex }
}
