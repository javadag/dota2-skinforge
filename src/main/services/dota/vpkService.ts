import fs from 'fs'
import path from 'path'
export { packVpk } from './packVpk'

import { VPK_MAGIC, type VpkEntry, type VpkIndex, type VpkExtractResult, type VpkListResult } from './vpkFormat'
export type { VpkEntry, VpkIndex, VpkExtractResult, VpkListResult, VpkPackEntry, VpkPackResult } from './vpkFormat'

function readCString(buf: Buffer, pos: number): { value: string; next: number } {
  let end = pos
  while (end < buf.length && buf[end] !== 0) end++
  return { value: buf.toString('utf8', pos, end), next: end + 1 }
}

/** Verify that a packed `pak01_dir.vpk` carries a valid VPK v2 header. */
export function assertDirVpk(dirVpk: string): void {
  const header = Buffer.alloc(12)
  const fd = fs.openSync(dirVpk, 'r')
  let bytesRead: number
  try {
    bytesRead = fs.readSync(fd, header, 0, 12, 0)
  } finally {
    fs.closeSync(fd)
  }
  if (bytesRead < 12 || header.readUInt32LE(0) !== VPK_MAGIC || header.readUInt32LE(4) !== 2) {
    throw new Error(`Packed dir VPK failed its header check: ${dirVpk}`)
  }
}

/** Parse `pak01_dir.vpk` (index only). Prefer `getOrLoadVpkIndex` for repeated lookups. */
export function loadIndex(dirVpk: string): VpkIndex {
  const buf = fs.readFileSync(dirVpk)
  if (buf.length < 28) throw new Error(`truncated VPK header: ${dirVpk}`)
  if (buf.readUInt32LE(0) !== VPK_MAGIC) throw new Error(`not a VPK: ${dirVpk}`)
  const version = buf.readUInt32LE(4)
  if (version !== 2) throw new Error(`unsupported VPK version ${version}`)
  const treeSize = buf.readUInt32LE(8)
  // Valve's v2 header carries 12 extra bytes between the fixed header and the tree.
  const treeStart = 28
  const treeEnd = treeStart + treeSize
  if (treeEnd > buf.length) throw new Error(`truncated VPK directory tree: ${dirVpk}`)

  const entries = new Map<string, VpkEntry>()
  let pos = treeStart
  while (pos < treeEnd) {
    const ext = readCString(buf, pos)
    pos = ext.next
    if (ext.value === '') break
    while (pos < treeEnd) {
      const dir = readCString(buf, pos)
      pos = dir.next
      if (dir.value === '') break
      while (pos < treeEnd) {
        const file = readCString(buf, pos)
        pos = file.next
        if (file.value === '') break
        if (pos + 4 > treeEnd) throw new Error(`truncated VPK entry at ${pos}`)
        const crc = buf.readUInt32LE(pos)
        if (crc === 0xffffffff) {
          pos += 4
          continue
        }
        if (pos + 18 > treeEnd) throw new Error(`truncated VPK entry metadata at ${pos}`)
        const preloadBytes = buf.readUInt16LE(pos + 4)
        const archive = buf.readUInt16LE(pos + 6)
        const offset = buf.readUInt32LE(pos + 8)
        const length = buf.readUInt32LE(pos + 12)
        const terminator = buf.readUInt16LE(pos + 16)
        pos += 18
        if (terminator !== 0xffff) throw new Error(`bad entry terminator at ${pos - 2}`)
        if (pos + preloadBytes > treeEnd) throw new Error(`truncated VPK preload data at ${pos}`)
        const preload = Buffer.from(buf.subarray(pos, pos + preloadBytes))
        pos += preloadBytes
        const baseName = ext.value === ' ' ? file.value : `${file.value}.${ext.value}`
        const name = dir.value === ' ' ? baseName : `${dir.value}/${baseName}`
        entries.set(name, { archive, offset, length, preload })
      }
    }
  }

  const prefix = path.basename(dirVpk).replace(/_dir\.vpk$/i, '') || 'pak01'
  return { entries, dir: path.dirname(dirVpk), prefix }
}

const indexCache = new Map<string, { mtime: number; index: VpkIndex }>()

/** Get or load a cached `VpkIndex` invalidated by `mtimeMs`. */
export function getOrLoadVpkIndex(vpkPath: string): VpkIndex {
  const resolved = path.resolve(vpkPath)
  const stat = fs.statSync(resolved)
  const cached = indexCache.get(resolved)
  if (cached && cached.mtime === stat.mtimeMs) {
    return cached.index
  }
  const index = loadIndex(resolved)
  indexCache.set(resolved, { mtime: stat.mtimeMs, index })
  return index
}

/** Exact file bytes from a `VpkIndex`, or `null` when absent. */
export function readEntry(index: VpkIndex, name: string): Buffer | null {
  const entry = index.entries.get(name)
  if (!entry) return null
  if (entry.archive === 0x7fff) return Buffer.from(entry.preload)
  const prefix = index.prefix || 'pak01'
  const chunk = path.join(index.dir, `${prefix}_${String(entry.archive).padStart(3, '0')}.vpk`)
  const fd = fs.openSync(chunk, 'r')
  try {
    const out = Buffer.alloc(entry.preload.length + entry.length)
    entry.preload.copy(out, 0)
    let readTotal = 0
    while (readTotal < entry.length) {
      const n = fs.readSync(fd, out, entry.preload.length + readTotal, entry.length - readTotal, entry.offset + readTotal)
      if (n === 0) throw new Error(`Truncated VPK chunk "${chunk}" while reading "${name}"`)
      readTotal += n
    }
    return out
  } finally {
    fs.closeSync(fd)
  }
}

/** Read a VPK entry normalizing slashes, optionally falling back to `<path>_c`. */
export function readVpkEntry(index: VpkIndex, internalPath: string, options?: { fallbackCompiled?: boolean }): Buffer | null {
  const clean = internalPath.replace(/\\/g, '/').replace(/^\//, '')
  const exact = readEntry(index, clean)
  if (exact || !options?.fallbackCompiled || clean.endsWith('_c')) return exact
  return readEntry(index, `${clean}_c`)
}

export function extract(vpkPath: string, internalPath: string, outFilePath: string): VpkExtractResult {
  const resolvedOut = path.resolve(outFilePath)
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true })

  const index = getOrLoadVpkIndex(vpkPath)
  const bytes = readVpkEntry(index, internalPath, { fallbackCompiled: true })
  if (bytes) {
    fs.writeFileSync(resolvedOut, bytes)
    return { ok: true, files: [resolvedOut] }
  }

  throw new Error(`File "${internalPath}" not found in VPK "${vpkPath}"`)
}

export function list(vpkPath: string): VpkListResult {
  const index = getOrLoadVpkIndex(vpkPath)
  const entries: Array<{ path: string; len: number }> = []
  let totalBytes = 0
  for (const [filePath, entry] of index.entries.entries()) {
    entries.push({ path: filePath, len: entry.length })
    totalBytes += entry.length
  }
  return {
    ok: true,
    count: entries.length,
    totalBytes,
    entries
  }
}
