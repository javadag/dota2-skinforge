import { type KVLike } from '../../workers/bug-report/src/index'

export const diagnostics = {
  appName: 'Dota 2 SkinForge',
  appVersion: '1.3.2',
  packaged: true,
  platform: 'win32',
  osRelease: '10.0.22631',
  arch: 'x64',
  electron: '33.0.0',
  chrome: '130',
  node: '20',
  locale: 'en-US',
  totalMemoryMB: 16000
}

export const validBody = (over: Record<string, unknown> = {}) => ({
  title: 'Install fails after selecting Arcana',
  description: 'The install button errors out right after I pick an arcana.',
  steps: '1. Open heroes\n2. Equip',
  diagnostics,
  logs: '[10:00] [error] boom',
  errors: '',
  installId: 'install-1234-abcd',
  ...over
})

export class MemKV implements KVLike {
  store = new Map<string, string>()
  async get(k: string) {
    return this.store.get(k) ?? null
  }
  async put(k: string, v: string) {
    this.store.set(k, v)
  }
}
