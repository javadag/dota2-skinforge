import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { crc32 } from './crc32'
import { type VpkPackEntry, type VpkPackResult, VPK_MAGIC } from './vpkFormat'

interface FileEntry {
  ext: string
  dir: string
  base: string
  size: number
  source: string | Buffer
  crc?: number
  offset?: number
}

/**
 * Source 2 multi-chunk VPK packer (`pak01_dir.vpk` + `pak01_000.vpk`).
 * Supports both directory walking and direct in-memory virtual VPK entry arrays.
 */
export function packVpk(src: string | VpkPackEntry[], outDirVpkPath: string): VpkPackResult {
  const resolvedDirVpk = path.resolve(outDirVpkPath)
  const vpkDir = path.dirname(resolvedDirVpk)
  fs.mkdirSync(vpkDir, { recursive: true })

  const basePrefix = path.basename(resolvedDirVpk).replace(/_dir\.vpk$/i, '')
  const outChunkVpkPath = path.join(vpkDir, `${basePrefix}_000.vpk`)

  const fileEntries: FileEntry[] = []

  if (typeof src === 'string') {
    const items = fs.readdirSync(src, { recursive: true, withFileTypes: true })
    for (const item of items) {
      if (!item.isFile()) continue
      const full = path.join(item.parentPath, item.name)
      const rel = path.relative(src, full).replace(/\\/g, '/')
      const ext = path.extname(item.name).replace(/^\./, '').toLowerCase() || ' '
      const base = path.basename(item.name, path.extname(item.name)).toLowerCase()
      const dirName = path.dirname(rel).replace(/\\/g, '/').toLowerCase()
      const dir = dirName === '.' ? ' ' : dirName
      fileEntries.push({
        ext,
        dir,
        base,
        size: fs.statSync(full).size,
        source: full
      })
    }
  } else {
    for (const entry of src) {
      const cleanPath = entry.vpkPath.replace(/\\/g, '/').replace(/^\//, '')
      const ext = path.extname(cleanPath).replace(/^\./, '').toLowerCase() || ' '
      const base = path.basename(cleanPath, path.extname(cleanPath)).toLowerCase()
      const dirName = path.dirname(cleanPath).replace(/\\/g, '/').toLowerCase()
      const dir = dirName === '.' ? ' ' : dirName
      const size = Buffer.isBuffer(entry.source) ? entry.source.length : fs.statSync(entry.source).size
      fileEntries.push({ ext, dir, base, size, source: entry.source })
    }
  }

  fileEntries.sort((a, b) => {
    if (a.ext !== b.ext) return a.ext.localeCompare(b.ext)
    if (a.dir !== b.dir) return a.dir.localeCompare(b.dir)
    return a.base.localeCompare(b.base)
  })

  const chunkFd = fs.openSync(outChunkVpkPath, 'w')
  try {
    // Deduplicate identical file payloads inside pak01_000.vpk so multiple VPK paths
    // (e.g. neutralized adult wearables sharing a persona slot model) share one chunk slice.
    const written = new Map<string, { offset: number; size: number; crc: number }>()
    let currentOffset = 0
    for (const entry of fileEntries) {
      const buf = Buffer.isBuffer(entry.source) ? entry.source : fs.readFileSync(entry.source)
      const hash = crypto.createHash('sha256').update(buf).digest('hex')
      const existing = written.get(hash)
      if (existing) {
        entry.size = existing.size
        entry.crc = existing.crc
        entry.offset = existing.offset
      } else {
        entry.size = buf.length
        entry.crc = crc32(buf)
        entry.offset = currentOffset
        fs.writeSync(chunkFd, buf, 0, buf.length, currentOffset)
        currentOffset += buf.length
        written.set(hash, { offset: entry.offset, size: entry.size, crc: entry.crc })
      }
    }
  } finally {
    fs.closeSync(chunkFd)
  }

  const treeChunks: Buffer[] = []
  const byExt = new Map<string, Map<string, FileEntry[]>>()
  for (const e of fileEntries) {
    if (!byExt.has(e.ext)) byExt.set(e.ext, new Map())
    const byDir = byExt.get(e.ext)!
    if (!byDir.has(e.dir)) byDir.set(e.dir, [])
    byDir.get(e.dir)!.push(e)
  }

  for (const [ext, dirs] of byExt.entries()) {
    treeChunks.push(Buffer.from(ext + '\0', 'utf-8'))
    for (const [dir, files] of dirs.entries()) {
      treeChunks.push(Buffer.from(dir + '\0', 'utf-8'))
      for (const f of files) {
        treeChunks.push(Buffer.from(f.base + '\0', 'utf-8'))
        const entryBuf = Buffer.alloc(18)
        entryBuf.writeUInt32LE(f.crc || 0, 0)
        entryBuf.writeUInt16LE(0, 4)
        entryBuf.writeUInt16LE(0, 6)
        entryBuf.writeUInt32LE(f.offset || 0, 8)
        entryBuf.writeUInt32LE(f.size, 12)
        entryBuf.writeUInt16LE(0xffff, 16)
        treeChunks.push(entryBuf)
      }
      treeChunks.push(Buffer.from([0]))
    }
    treeChunks.push(Buffer.from([0]))
  }
  treeChunks.push(Buffer.from([0]))

  const treeBuffer = Buffer.concat(treeChunks)

  const header = Buffer.alloc(28)
  header.writeUInt32LE(VPK_MAGIC, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(treeBuffer.length, 8)
  header.writeUInt32LE(0, 12)
  header.writeUInt32LE(0, 16)
  header.writeUInt32LE(48, 20)
  header.writeUInt32LE(0, 24)

  const treeMD5 = crypto.createHash('md5').update(treeBuffer).digest()
  const archiveMD5 = crypto.createHash('md5').update(Buffer.alloc(0)).digest()
  const partialBuf = Buffer.concat([header, treeBuffer, treeMD5, archiveMD5])
  const wholeMD5 = crypto.createHash('md5').update(partialBuf).digest()
  const footer = Buffer.concat([treeMD5, archiveMD5, wholeMD5])

  fs.writeFileSync(resolvedDirVpk, Buffer.concat([header, treeBuffer, footer]))

  return {
    ok: true,
    filesCount: fileEntries.length,
    dirVpk: resolvedDirVpk,
    chunkVpk: outChunkVpkPath
  }
}
