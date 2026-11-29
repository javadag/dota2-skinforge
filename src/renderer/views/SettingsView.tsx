import React, { useState } from 'react'
import { APP_CONFIG, isValidModFolder, isValidProxyUrl } from '../../shared/constants/appConfig'
import { Button } from '../components/ui/Button'
import { ToggleSwitch } from '../components/ui/ToggleSwitch'
import { useAppStore } from '../state/useAppStore'

export const SettingsView: React.FC = () => {
  const dotaPath = useAppStore((s) => s.dotaPath)
  const settings = useAppStore((s) => s.settings)
  const cacheStats = useAppStore((s) => s.cacheStats)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const saveSettings = useAppStore((s) => s.saveSettings)
  const resetSettings = useAppStore((s) => s.resetSettings)
  const selectDotaDirectory = useAppStore((s) => s.selectDotaDirectory)
  const clearIconCache = useAppStore((s) => s.clearIconCache)
  const clearAllPresets = useAppStore((s) => s.clearAllPresets)
  const checkForUpdates = useAppStore((s) => s.checkForUpdates)
  const updateStatus = useAppStore((s) => s.updateStatus)
  const updateInfo = useAppStore((s) => s.updateInfo)
  const setUpdateModalOpen = useAppStore((s) => s.setUpdateModalOpen)
  const openConfirm = useAppStore((s) => s.openConfirm)

  const appInfo = typeof window !== 'undefined' ? window.appInfo : null

  const [savedSuccess, setSavedSuccess] = useState(false)

  const handleSave = async () => {
    const ok = await saveSettings()
    if (ok) {
      setSavedSuccess(true)
      setTimeout(() => setSavedSuccess(false), 2500)
    }
  }

  const handleClearPresets = async () => {
    if (
      await openConfirm({
        title: 'Clear Saved Presets',
        message: 'Clear all saved presets? This cannot be undone.',
        confirmText: 'Clear Presets',
        danger: true
      })
    ) {
      clearAllPresets()
    }
  }

  const handleResetDefaults = async () => {
    if (
      await openConfirm({
        title: 'Reset Settings',
        message: 'Reset all settings to default values?',
        confirmText: 'Reset',
        danger: true
      })
    ) {
      resetSettings()
    }
  }

  const handleClearCache = async () => {
    if (
      await openConfirm({
        title: 'Clear Icon Cache',
        message: 'Clear the extracted icon cache? Skinforge can restore it from the bundled icon pack.',
        confirmText: 'Clear Cache',
        danger: true
      })
    ) {
      await clearIconCache()
    }
  }

  const cacheCount = cacheStats?.count ?? 0
  const cacheSize = cacheStats?.formattedSize ?? '0 B'

  return (
    <section id="tabSettings" className="flex-1 h-full overflow-y-auto p-8">
      <div className="max-w-4xl mx-auto flex flex-col gap-6">
        <div>
          <h3 className="text-xl font-extrabold text-white">Settings</h3>
          <p className="text-xs text-slate-400 mt-1">
            Configure <span data-app-name>Dota 2 SkinForge</span> preferences and Dota 2 path
          </p>
        </div>

        {/* Installation */}
        <div className="p-5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-4">
          <div className="text-xs font-bold uppercase tracking-wider text-purple-400">Dota 2 Installation</div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-white/5">
            <div className="text-xs font-semibold text-white min-w-45">Game Directory</div>
            <div className="flex-1 flex items-center gap-2.5">
              <code
                id="settingsDotaPath"
                className="px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 font-mono text-xs text-slate-300 flex-1 truncate"
              >
                {dotaPath || 'Not detected'}
              </code>
              <Button id="btnChangePathSettings" variant="ghost" size="sm" onClick={selectDotaDirectory}>
                Browse...
              </Button>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
            <div className="text-xs font-semibold text-white min-w-45">Mod Folder Name</div>
            <div className="flex-1 flex flex-col gap-1">
              <input
                type="text"
                id="settingsModFolder"
                className="w-full max-w-xs bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-400 outline-none focus:border-purple-500/50"
                value={settings.modFolder}
                placeholder="skinforge"
                onChange={(e) => updateSettings({ modFolder: e.target.value })}
              />
              {settings.modFolder.trim() && !isValidModFolder(settings.modFolder) ? (
                <span className="text-[11px] text-amber-400">
                  Use 1–64 letters, numbers, hyphens, or underscores (not a core Dota folder). Invalid names fall back to skinforge.
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Folder created inside the game directory. Letters, numbers, hyphens, and underscores only.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Behavior */}
        <div className="p-5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-4">
          <div className="text-xs font-bold uppercase tracking-wider text-purple-400">Behavior</div>
          <div className="flex items-center justify-between gap-4 py-2 border-b border-white/5">
            <div>
              <div className="text-xs font-semibold text-white">Auto-detect game updates</div>
              <span className="text-[11px] text-slate-400 block mt-0.5">Show banner when Steam resets your mod files</span>
            </div>
            <div>
              <ToggleSwitch id="settingAutoDetect" checked={settings.autoDetect} onChange={(val) => updateSettings({ autoDetect: val })} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 py-2 border-b border-white/5">
            <div>
              <div className="text-xs font-semibold text-white">Launch Dota 2 after applying</div>
              <span className="text-[11px] text-slate-400 block mt-0.5">Automatically launch Dota 2 once mods are applied</span>
            </div>
            <div>
              <ToggleSwitch
                id="settingLaunchAfter"
                checked={settings.launchAfter}
                onChange={(val) => updateSettings({ launchAfter: val })}
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 py-2 border-b border-white/5">
            <div>
              <div className="text-xs font-semibold text-white">Confirm before restore</div>
              <span className="text-[11px] text-slate-400 block mt-0.5">Ask for confirmation before removing mods</span>
            </div>
            <div>
              <ToggleSwitch
                id="settingConfirmRestore"
                checked={settings.confirmRestore}
                onChange={(val) => updateSettings({ confirmRestore: val })}
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 py-2">
            <div>
              <div className="text-xs font-semibold text-white">Auto-check for app updates</div>
              <span className="text-[11px] text-slate-400 block mt-0.5">Check for new releases of SkinForge at launch</span>
            </div>
            <div>
              <ToggleSwitch
                id="settingAutoCheckUpdates"
                checked={settings.autoCheckUpdates}
                onChange={(val) => updateSettings({ autoCheckUpdates: val })}
              />
            </div>
          </div>
        </div>

        {/* Network */}
        <div className="p-5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-4">
          <div className="text-xs font-bold uppercase tracking-wider text-purple-400">Network</div>
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 py-2">
            <div className="text-xs font-semibold text-white min-w-45 pt-1.5">Proxy URL</div>
            <div className="flex-1 flex flex-col gap-1">
              <input
                type="text"
                id="settingsProxyUrl"
                className="w-full max-w-md bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-400 outline-none focus:border-purple-500/50 font-mono"
                value={settings.proxyUrl ?? ''}
                placeholder="socks5://127.0.0.1:1080 or http://127.0.0.1:7890"
                onChange={(e) => updateSettings({ proxyUrl: e.target.value })}
              />
              {(settings.proxyUrl ?? '').trim() && !isValidProxyUrl(settings.proxyUrl ?? '') ? (
                <span className="text-[11px] text-amber-400">
                  Enter a valid proxy URL (http, https, socks4, or socks5, e.g. socks5://127.0.0.1:1080). Leave blank to use your system
                  proxy or VPN.
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Optional. Leave blank to use your Windows system proxy or VPN. Useful if your ISP blocks or resets asset downloads.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Assets & Cache */}
        <div className="p-5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-4">
          <div className="text-xs font-bold uppercase tracking-wider text-purple-400">Assets & Icon Cache</div>
          <div className="flex items-center justify-between gap-4 py-2">
            <div>
              <div className="text-xs font-semibold text-white">Local Icon Cache</div>
              <span id="iconCacheStatsLabel" className="text-[11px] text-slate-400 block mt-0.5">
                {cacheCount} items cached ({cacheSize})
              </span>
            </div>
            <div>
              <Button id="btnClearIconCache" variant="secondary" size="sm" onClick={handleClearCache}>
                Clear Cache
              </Button>
            </div>
          </div>
        </div>

        {/* Updates */}
        <div className="p-5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-4">
          <div className="text-xs font-bold uppercase tracking-wider text-purple-400">Application Updates</div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
            <div>
              <div className="text-xs font-semibold text-white flex items-center gap-2">
                <span>SkinForge Version</span>
                <span className="font-mono text-purple-300 font-bold">{appInfo?.displayVersion || APP_CONFIG.displayVersion}</span>
                {updateStatus === 'up-to-date' && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                    Up to date
                  </span>
                )}
                {(updateStatus === 'available' || updateStatus === 'downloaded') && updateInfo?.displayVersion && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300 font-semibold">
                    {updateStatus === 'downloaded' ? `Ready: ${updateInfo.displayVersion}` : `New: ${updateInfo.displayVersion}`}
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-400 block mt-0.5">
                {updateStatus === 'checking'
                  ? 'Checking GitHub for new releases...'
                  : updateStatus === 'downloading'
                    ? 'Downloading update...'
                    : updateStatus === 'downloaded'
                      ? `Update ${updateInfo?.displayVersion ?? ''} is downloaded and ready to install.`
                      : updateStatus === 'available'
                        ? `A newer version (${updateInfo?.displayVersion}) is ready to download.`
                        : updateStatus === 'error'
                          ? 'Could not connect to GitHub releases.'
                          : 'Checks the official GitHub repository for new releases.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {(updateStatus === 'available' || updateStatus === 'downloaded') && (
                <Button id="btnViewUpdate" variant="primary" size="sm" onClick={() => setUpdateModalOpen(true)}>
                  {updateStatus === 'downloaded' ? 'Install Update' : 'View Update'}
                </Button>
              )}
              <Button
                id="btnCheckUpdates"
                variant="secondary"
                size="sm"
                onClick={() => checkForUpdates(true)}
                disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
              >
                {updateStatus === 'checking' ? 'Checking...' : 'Check for Updates'}
              </Button>
            </div>
          </div>
        </div>

        {/* Danger Zone */}
        <div className="p-5 rounded-xl bg-rose-500/5 border border-rose-500/20 flex flex-col gap-4">
          <div className="text-xs font-bold uppercase tracking-wider text-rose-400">Danger Zone</div>
          <div className="flex items-center justify-between gap-4 py-2 border-b border-rose-500/10">
            <div className="text-xs font-semibold text-white">Clear all saved presets</div>
            <div>
              <Button id="btnClearPresets" variant="danger" size="sm" onClick={handleClearPresets}>
                Clear Presets
              </Button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 py-2">
            <div className="text-xs font-semibold text-white">Reset all settings to default</div>
            <div>
              <Button id="btnResetSettings" variant="danger" size="sm" onClick={handleResetDefaults}>
                Reset Settings
              </Button>
            </div>
          </div>
        </div>

        {/* Save Row */}
        <div className="flex items-center gap-3 pt-2">
          <Button id="btnSaveSettings" variant="primary" onClick={handleSave}>
            Save Settings
          </Button>
          <span id="settingsSavedMsg" className={`text-xs font-semibold text-emerald-400 ${savedSuccess ? '' : 'hidden'}`}>
            ✅ Saved!
          </span>
        </div>
      </div>
    </section>
  )
}
