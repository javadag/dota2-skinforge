import fs from 'fs'
import path from 'path'
import { normalizeIconPath, getIconFallback } from '../../../shared/armory/iconKeys'
import { getElectronApp, getStagingIconsPath, getItemIconPackDir, getAssetsPath, getAbilityIconPackDir } from '../app/appPaths'
import { ensureAbilityIconPack, ensureIconPack } from './iconPackCache'

export function registerIconScheme(): void {
  const { protocol } = require('electron') as typeof import('electron')
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'skinforge-icon',
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
    }
  ])
}

async function readLocalIcon(relativePath: string, packAvailable: boolean): Promise<Buffer | undefined> {
  const isPackaged = Boolean(getElectronApp()?.isPackaged)
  const candidates = [
    ...(!isPackaged ? [getStagingIconsPath(relativePath)] : []),
    ...(packAvailable ? [path.join(getItemIconPackDir(), relativePath)] : []),
    getAssetsPath(relativePath)
  ]
  for (const file of candidates) {
    try {
      const data = await fs.promises.readFile(file)
      if (data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return data
    } catch {
      // Try the next local source.
    }
  }
}

export function registerIconProtocol(): void {
  const { protocol } = require('electron') as typeof import('electron')
  protocol.handle('skinforge-icon', async (request) => {
    const relativePath = normalizeIconPath(request.url)
    if (!relativePath) return new Response(null, { status: 400 })

    if (relativePath.startsWith('spellicons/')) {
      try {
        await ensureAbilityIconPack()
        const data = await fs.promises.readFile(path.join(getAbilityIconPackDir(), relativePath))
        return new Response(new Uint8Array(data), { headers: { 'Content-Type': 'image/webp', 'Access-Control-Allow-Origin': '*' } })
      } catch {
        return new Response(null, { status: 404 })
      }
    }

    const packAvailable = await ensureIconPack()
    const fallback = getIconFallback(relativePath.slice(0, -'.webp'.length))
    const data =
      (await readLocalIcon(relativePath, packAvailable)) ?? (fallback ? await readLocalIcon(`${fallback}.webp`, packAvailable) : undefined)
    if (!data) return new Response(null, { status: 404 })

    return new Response(new Uint8Array(data), {
      headers: { 'Content-Type': 'image/webp', 'Access-Control-Allow-Origin': '*' }
    })
  })
}
