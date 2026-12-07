import './helpers/loadCatalog'
import assert from 'node:assert/strict'
import test from 'node:test'
import { useAppStore } from '../src/renderer/state/useAppStore'
import { APP_CONFIG } from '../src/shared/constants/appConfig'
import type { AppSettingsPayload } from '../src/shared/settings/appSettings'

test('saving settings after startup retains the dismissed release version', async (t) => {
  const version = '1.7.0'
  const writes: AppSettingsPayload[] = []
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      appInfo: { version },
      skinforge: {
        getInitialData: async () => ({ dotaPath: 'detected-game', status: null }),
        readSettings: async () => ({ autoCheckUpdates: false, modFolder: 'custom-pack', lastSeenWhatsNewVersion: version }),
        getCacheStats: async () => ({ count: 0, bytes: 0, formattedSize: '0 B' }),
        writeSettings: async (settings: AppSettingsPayload) => {
          writes.push(settings)
        }
      }
    }
  })
  t.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  })

  await useAppStore.getState().initApp()
  assert.equal(useAppStore.getState().isWhatsNewOpen, false)
  assert.equal(await useAppStore.getState().saveSettings(), true)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].lastSeenWhatsNewVersion, version)
  assert.equal(writes[0].modFolder, 'custom-pack')
  assert.equal(writes[0].autoCheckUpdates, false)

  useAppStore.getState().resetSettings()
  assert.equal(writes.length, 2)
  assert.equal(writes[1].lastSeenWhatsNewVersion, version)
  assert.equal(writes[1].dotaPath, 'detected-game')
  assert.equal(writes[1].modFolder, APP_CONFIG.modFolder)
  assert.equal(writes[1].autoCheckUpdates, true)
})
