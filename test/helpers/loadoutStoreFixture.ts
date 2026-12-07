import './loadCatalog'
import { type TestContext } from 'node:test'
import { createStore } from 'zustand/vanilla'
import { createLoadoutSlice } from '../../src/renderer/features/armory/state/loadoutSlice'
import { createPresetsSlice } from '../../src/renderer/features/presets/state/presetsSlice'
import { createNavigationSlice } from '../../src/renderer/state/slices/navigationSlice'
import type { AppStoreState } from '../../src/renderer/state/useAppStore'

export function createTestStore(t: TestContext, values = new Map<string, string>()) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key)
    }
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  return () =>
    createStore<AppStoreState>()((set, get, store) => {
      const state: Partial<AppStoreState> = {
        ...createNavigationSlice(set, get, store),
        ...createLoadoutSlice(set, get, store),
        ...createPresetsSlice(set, get, store),
        addLog: () => {}
      }
      return state as AppStoreState
    }).getState
}
