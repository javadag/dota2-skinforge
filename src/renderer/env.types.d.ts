/// <reference types="vite/client" />

import type { AppConfig } from '../shared/constants/appConfig'
import type { SkinforgeBridge } from '../shared/ipc/bridge.types'

declare global {
  interface Window {
    skinforge: SkinforgeBridge
    appInfo: AppConfig & { platform?: string }
  }
}
