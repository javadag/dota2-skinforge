export const IPC_CHANNELS = {
  systemGetInitialData: 'system:get-initial-data',
  systemGetCatalogData: 'system:get-catalog-data',
  systemOpenExternal: 'system:open-external',
  systemLaunchDota: 'system:launch-dota',

  modsCheckStatus: 'mods:check-status',
  modsGetHeroAbilityIcons: 'mods:get-hero-ability-icons',
  modsInstall: 'mods:install',
  modsCancelInstall: 'mods:cancel-install',
  modsUninstall: 'mods:uninstall',
  modsInstallProgress: 'mods:install-progress',
  modsStatusChanged: 'mods:status-changed',

  settingsSelectDotaDir: 'settings:select-dota-dir',
  settingsRead: 'settings:read',
  settingsWrite: 'settings:write',
  settingsGetIconPackStats: 'settings:get-icon-pack-stats',
  settingsResetIconPacks: 'settings:reset-icon-packs',
  settingsGetAssetCacheStats: 'settings:get-asset-cache-stats',
  settingsClearAssetCache: 'settings:clear-asset-cache',

  updateCheck: 'update:check',
  updateGetReleaseNotes: 'update:get-release-notes',
  updateDownload: 'update:download',
  updateInstall: 'update:install',
  updateDownloadProgress: 'update:download-progress',

  bugReportContext: 'bug-report:context',
  bugReportCaptureScreenshot: 'bug-report:capture-screenshot',
  bugReportPickScreenshot: 'bug-report:pick-screenshot',
  bugReportSubmit: 'bug-report:submit',
  bugReportList: 'bug-report:list',
  bugReportComment: 'bug-report:comment'
} as const
