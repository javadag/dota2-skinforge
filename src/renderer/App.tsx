import { Component, useEffect } from 'react'
import ConsoleFooter from './components/layout/ConsoleFooter'
import Sidebar from './components/layout/Sidebar'
import Topbar from './components/layout/Topbar'
import DialogModal from './components/ui/DialogModal'
import AboutView from './features/about/AboutView'
import ArmoryView from './features/armory/ArmoryView'
import CosmeticPickerModal from './features/armory/CosmeticPickerModal'
import GlobalSearchModal from './features/armory/GlobalSearchModal'
import BugReportModal from './features/bugReports/BugReportModal'
import LaunchView from './features/launch/LaunchView'
import PresetNameModal from './features/presets/PresetNameModal'
import PresetsView from './features/presets/PresetsView'
import SettingsView from './features/settings/SettingsView'
import UpdateModal from './features/updates/UpdateModal'
import WhatsNewModal from './features/updates/WhatsNewModal'
import { useAppStore } from './state/useAppStore'

class AppErrorBoundary extends Component<{ children: React.ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-bg-app p-8 text-center text-[#f8fafc] select-text">
          <h1 className="text-lg font-bold text-white">Something went wrong</h1>
          <p className="max-w-md text-xs text-slate-400">
            SkinForge encountered an unexpected UI error. Reloading usually recovers cleanly.
          </p>
          <pre className="max-w-lg overflow-auto rounded-lg border border-white/10 bg-black/40 p-3 text-left font-mono text-[11px] text-rose-300">
            {this.state.error.message}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-purple-600 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-500 cursor-pointer"
          >
            Reload App
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

const App = () => {
  const activeTab = useAppStore((s) => s.activeTab)
  const initApp = useAppStore((s) => s.initApp)

  useEffect(() => {
    void initApp()
  }, [initApp])

  useEffect(() => {
    const info = (typeof window !== 'undefined' && window.appInfo) || {
      name: 'Dota 2 SkinForge',
      tagline: 'Cosmetic Suite'
    }
    document.title = `${info.name} — ${info.tagline}`
  }, [])

  return (
    <AppErrorBoundary>
      <div className="flex w-screen h-screen relative overflow-hidden select-none bg-bg-app text-[#f8fafc]">
        <Sidebar />
        <div className="flex-1 flex flex-col overflow-hidden relative bg-bg-app">
          <Topbar />
          {activeTab === 'heroes' && <ArmoryView />}
          {activeTab === 'presets' && <PresetsView />}
          {activeTab === 'launch' && <LaunchView />}
          {activeTab === 'settings' && <SettingsView />}
          {activeTab === 'about' && <AboutView />}
          <ConsoleFooter />
        </div>
        <CosmeticPickerModal />
        <GlobalSearchModal />
        <PresetNameModal />
        <UpdateModal />
        <WhatsNewModal />
        <BugReportModal />
        <DialogModal />
      </div>
    </AppErrorBoundary>
  )
}

export default App
