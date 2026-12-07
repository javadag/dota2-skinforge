import type { AppStoreState } from '../../../state/useAppStore'
import { buildLaunchArgsString } from '../../../../shared/settings/launchOptions'

export async function launchDota(state: AppStoreState): Promise<void> {
  const launchArgs = buildLaunchArgsString(state.settings.launchOptions)
  state.addLog(`Launching Dota 2 via Steam (${launchArgs || 'no flags'})...`, 'info')

  try {
    if (window.skinforge && typeof window.skinforge.launchDota === 'function') {
      const res = await window.skinforge.launchDota(launchArgs)
      if (res && !res.success && res.error) {
        state.addLog(`Launch warning: ${res.error}`, 'warn')
      }
    } else if (window.skinforge && typeof window.skinforge.openExternal === 'function') {
      const url = launchArgs ? `steam://run/570//${encodeURIComponent(launchArgs)}/` : 'steam://run/570'
      await window.skinforge.openExternal(url)
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    state.addLog(`Failed to launch Dota 2: ${msg}`, 'error')
  }
}
