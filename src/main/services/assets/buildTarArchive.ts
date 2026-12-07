import fs from 'fs'
import path from 'path'
import zlib from 'zlib'

function writeOctal(buf: Buffer, val: number, offset: number, length: number): void {
  const str = val.toString(8).padStart(length - 1, '0') + ' '
  buf.write(str, offset, length, 'utf8')
}

function createTarHeader(name: string, size: number, mode = 0o644, mtime = Math.floor(Date.now() / 1000), typeFlag = '0'): Buffer {
  const header = Buffer.alloc(512)
  header.write(name.slice(0, 100), 0, 100, 'utf8')
  writeOctal(header, mode, 100, 8)
  writeOctal(header, 0, 108, 8)
  writeOctal(header, 0, 116, 8)
  writeOctal(header, size, 124, 12)
  writeOctal(header, mtime, 136, 12)
  header.fill(32, 148, 156)
  header.write(typeFlag, 156, 1, 'utf8')
  header.write('ustar\0', 257, 6, 'utf8')
  header.write('00', 263, 2, 'utf8')

  let chk = 0
  for (let i = 0; i < 512; i++) chk += header[i]
  header.write(chk.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'utf8')
  return header
}

/**
 * Creates an uncompressed TAR Buffer from a list of local files relative to baseDir.
 */
export function buildTarBuffer(baseDir: string, files: string[]): Buffer {
  const chunks: Buffer[] = []

  for (const fullPath of files) {
    const rel = path.relative(baseDir, fullPath).replace(/\\/g, '/')
    const stat = fs.statSync(fullPath)
    const content = fs.readFileSync(fullPath)

    if (Buffer.byteLength(rel, 'utf8') > 100) {
      const nameBuf = Buffer.from(rel, 'utf8')
      chunks.push(createTarHeader('././@LongLink', nameBuf.length + 1, 0o644, 0, 'L'))
      const paddedName = Buffer.alloc(Math.ceil((nameBuf.length + 1) / 512) * 512)
      nameBuf.copy(paddedName, 0)
      chunks.push(paddedName)
    }

    chunks.push(createTarHeader(rel, content.length, stat.mode & 0o777, Math.floor(stat.mtimeMs / 1000), '0'))
    chunks.push(content)

    const pad = (512 - (content.length % 512)) % 512
    if (pad > 0) chunks.push(Buffer.alloc(pad))
  }

  chunks.push(Buffer.alloc(1024))
  return Buffer.concat(chunks)
}

/**
 * Creates a `.tar.br` (Tar compressed with Brotli) archive from a local directory.
 */
export async function createTarBrotliFromDir(
  sourceDir: string,
  outTarBrPath: string,
  brotliQuality = 9
): Promise<{ size: number; fileCount: number }> {
  const entries = fs.readdirSync(sourceDir, { recursive: true, withFileTypes: true })
  const files = entries
    .filter((item) => item.isFile())
    .map((item) => path.join(item.parentPath, item.name))
    .sort((a, b) => {
      const relA = path.relative(sourceDir, a).replace(/\\/g, '/')
      const relB = path.relative(sourceDir, b).replace(/\\/g, '/')
      return relA.localeCompare(relB)
    })

  const tarBuffer = buildTarBuffer(sourceDir, files)
  const compressed = zlib.brotliCompressSync(tarBuffer, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: brotliQuality,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: tarBuffer.length
    }
  })

  await fs.promises.mkdir(path.dirname(outTarBrPath), { recursive: true })
  await fs.promises.writeFile(outTarBrPath, compressed)
  return { size: compressed.length, fileCount: files.length }
}
