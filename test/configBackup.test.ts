import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildConfigBackup, CONFIG_BACKUP_VERSION, parseConfigBackup } from '../src/shared/settings/configBackup'

test('buildConfigBackup and parseConfigBackup roundtrip cleanly with accurate summary', () => {
  const backup = buildConfigBackup(
    {
      skinforge_hero_slots: {
        sniper: { back: 'Full-Bore Bonanza of the Crimson Witness' },
        morphling: { head: 'Fluid Frenzy - Head' },
        empty_hero: {}
      },
      skinforge_presets: [{ id: 'p1', name: 'Main' }],
      skinforge_hero_presets: [
        { id: 'hp1', name: 'Sniper', hero: 'sniper' },
        { id: 'hp2', name: 'Morph', hero: 'morphling' }
      ],
      skinforge_favorite_heroes: ['sniper', 'morphling', 'slardar']
    },
    { autoDetect: true, modFolder: 'skinforge' },
    '2026-12-09T00:00:00.000Z'
  )

  const parsed = parseConfigBackup(JSON.stringify(backup))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.backup.version, CONFIG_BACKUP_VERSION)
  assert.equal(parsed.backup.exportedAt, '2026-12-09T00:00:00.000Z')
  assert.deepEqual(parsed.summary, {
    equippedHeroes: 2,
    presets: 1,
    heroPresets: 2,
    favorites: 3,
    hasSettings: true
  })
  assert.deepEqual(parsed.backup.settings, { autoDetect: true, modFolder: 'skinforge' })
})

test('parseConfigBackup strips unknown storage keys and rejects invalid payloads', () => {
  const withExtra = JSON.stringify({
    app: 'dota2-skinforge',
    version: CONFIG_BACKUP_VERSION,
    exportedAt: '2026-12-09T00:00:00.000Z',
    storage: {
      skinforge_favorite_heroes: ['axe'],
      skinforge_last_applied_signature: 'should-be-dropped',
      arbitrary_injected_key: 'bad'
    }
  })
  const parsed = parseConfigBackup(withExtra)
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.deepEqual(Object.keys(parsed.backup.storage), ['skinforge_favorite_heroes'])
  assert.equal(parsed.summary.hasSettings, false)

  assert.equal(parseConfigBackup('not json').ok, false)
  assert.equal(parseConfigBackup(JSON.stringify({ app: 'other', version: 1, storage: {} })).ok, false)
  assert.equal(parseConfigBackup(JSON.stringify({ app: 'dota2-skinforge', version: 99, storage: {} })).ok, false)
  assert.equal(parseConfigBackup(JSON.stringify({ app: 'dota2-skinforge', version: 1 })).ok, false)
})
