import type { AppSettings } from './appSettings'

export const CONFIG_BACKUP_VERSION = 1

/**
 * Renderer `localStorage` keys included in a full config backup.
 * Excludes `skinforge_last_applied_signature` because installed VPK state is machine-local.
 */
export const BACKUP_STORAGE_KEYS = [
  'skinforge_hero_slots',
  'skinforge_hero_stance_slots',
  'skinforge_hero_active_stance',
  'skinforge_hero_customizations',
  'skinforge_ability_icons',
  'skinforge_presets',
  'skinforge_hero_presets',
  'skinforge_favorite_heroes'
] as const

export type BackupStorageKey = (typeof BACKUP_STORAGE_KEYS)[number]

const ALLOWED_KEYS = new Set<string>(BACKUP_STORAGE_KEYS)

export interface ConfigBackupFile {
  app: 'dota2-skinforge'
  version: number
  exportedAt: string
  storage: Partial<Record<BackupStorageKey, unknown>>
  settings?: Partial<AppSettings>
}

export interface ConfigBackupSummary {
  equippedHeroes: number
  presets: number
  heroPresets: number
  favorites: number
  hasSettings: boolean
}

export type ParseConfigBackupResult = { ok: true; backup: ConfigBackupFile; summary: ConfigBackupSummary } | { ok: false; error: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function buildConfigBackup(
  storage: Partial<Record<BackupStorageKey, unknown>>,
  settings?: Partial<AppSettings>,
  exportedAt: string = new Date().toISOString()
): ConfigBackupFile {
  const cleanStorage: Partial<Record<BackupStorageKey, unknown>> = {}
  for (const key of BACKUP_STORAGE_KEYS) {
    if (storage[key] !== undefined) cleanStorage[key] = storage[key]
  }
  const backup: ConfigBackupFile = {
    app: 'dota2-skinforge',
    version: CONFIG_BACKUP_VERSION,
    exportedAt,
    storage: cleanStorage
  }
  if (settings && isRecord(settings)) {
    backup.settings = { ...settings }
  }
  return backup
}

export function summarizeConfigBackup(backup: ConfigBackupFile): ConfigBackupSummary {
  const slots = backup.storage.skinforge_hero_slots
  const presets = backup.storage.skinforge_presets
  const heroPresets = backup.storage.skinforge_hero_presets
  const favorites = backup.storage.skinforge_favorite_heroes
  return {
    equippedHeroes: isRecord(slots)
      ? Object.values(slots).filter((heroSlots) => isRecord(heroSlots) && Object.keys(heroSlots).length > 0).length
      : 0,
    presets: Array.isArray(presets) ? presets.length : 0,
    heroPresets: Array.isArray(heroPresets) ? heroPresets.length : 0,
    favorites: Array.isArray(favorites) ? favorites.length : 0,
    hasSettings: isRecord(backup.settings)
  }
}

export function parseConfigBackup(rawText: string): ParseConfigBackupResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { ok: false, error: 'The selected file is not valid JSON.' }
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'Invalid backup file format.' }
  }
  if (parsed.app !== 'dota2-skinforge') {
    return { ok: false, error: 'This file is not a Dota 2 SkinForge backup.' }
  }
  if (typeof parsed.version !== 'number' || parsed.version !== CONFIG_BACKUP_VERSION) {
    return { ok: false, error: `Unsupported backup version (${String(parsed.version)}).` }
  }
  if (!isRecord(parsed.storage)) {
    return { ok: false, error: 'Backup file is missing loadout data.' }
  }

  const cleanStorage: Partial<Record<BackupStorageKey, unknown>> = {}
  for (const [key, value] of Object.entries(parsed.storage)) {
    if (ALLOWED_KEYS.has(key)) {
      cleanStorage[key as BackupStorageKey] = value
    }
  }

  const backup: ConfigBackupFile = {
    app: 'dota2-skinforge',
    version: CONFIG_BACKUP_VERSION,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    storage: cleanStorage
  }
  if (isRecord(parsed.settings)) {
    backup.settings = parsed.settings as Partial<AppSettings>
  }

  return { ok: true, backup, summary: summarizeConfigBackup(backup) }
}
