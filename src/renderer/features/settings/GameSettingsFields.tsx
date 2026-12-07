import { isValidModFolder, isValidProxyUrl } from '../../../shared/constants/appConfig'
import Button from '../../components/ui/Button'
import ToggleSwitch from '../../components/ui/ToggleSwitch'
import { useAppStore } from '../../state/useAppStore'

function GameSettingsFields() {
  const dotaPath = useAppStore((s) => s.dotaPath)
  const settings = useAppStore((s) => s.settings)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const selectDotaDirectory = useAppStore((s) => s.selectDotaDirectory)

  return (
    <>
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
              onChange={(e) => updateSettings({ modFolder: e.target.value }, { persist: false })}
              onBlur={() => {
                const trimmed = settings.modFolder.trim()
                if (!trimmed || isValidModFolder(trimmed)) {
                  updateSettings({ modFolder: settings.modFolder })
                }
              }}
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
            <ToggleSwitch id="settingLaunchAfter" checked={settings.launchAfter} onChange={(val) => updateSettings({ launchAfter: val })} />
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
              onChange={(e) => updateSettings({ proxyUrl: e.target.value }, { persist: false })}
              onBlur={() => {
                const trimmed = (settings.proxyUrl ?? '').trim()
                if (!trimmed || isValidProxyUrl(trimmed)) {
                  updateSettings({ proxyUrl: settings.proxyUrl ?? '' })
                }
              }}
            />
            {(settings.proxyUrl ?? '').trim() && !isValidProxyUrl(settings.proxyUrl ?? '') ? (
              <span className="text-[11px] text-amber-400">
                Enter a valid proxy URL (http, https, socks4, or socks5, e.g. socks5://127.0.0.1:1080). Leave blank to use your system proxy
                or VPN.
              </span>
            ) : (
              <span className="text-[11px] text-slate-400">
                Optional. Leave blank to use your Windows system proxy or VPN. Useful if your ISP blocks or resets asset downloads.
              </span>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

export default GameSettingsFields
