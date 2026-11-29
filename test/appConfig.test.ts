import test from 'node:test'
import assert from 'node:assert/strict'
import { APP_CONFIG, isValidModFolder, isValidProxyUrl, normalizeProxyUrl, sanitizeModFolder } from '../src/shared/constants/appConfig'
import pkg from '../package.json'

test('appConfig syncs seamlessly with package.json single source of truth', () => {
  assert.equal(APP_CONFIG.version, pkg.version)
  assert.equal(APP_CONFIG.displayVersion, `v${pkg.version}`)
  assert.equal(APP_CONFIG.name, pkg.productName)
  assert.equal(APP_CONFIG.shortName, pkg.shortName)
  assert.equal(APP_CONFIG.modFolder, pkg.modFolder)
  assert.equal(APP_CONFIG.tagline, pkg.tagline)
  assert.equal(APP_CONFIG.description, pkg.description)
})

test('sanitizeModFolder rejects path traversal, reserved Dota dirs, and invalid characters', () => {
  assert.equal(isValidModFolder('skinforge'), true)
  assert.equal(isValidModFolder('my_custom-mod2'), true)
  for (const bad of [
    '',
    ' ',
    '.',
    '..',
    '../dota',
    'a/b',
    'a\\b',
    'dota',
    'DOTA',
    'core',
    'bin',
    'dota_core',
    'CON',
    'nul',
    'has space',
    'line\nbreak'
  ]) {
    assert.equal(isValidModFolder(bad), false, `expected "${bad}" to be invalid`)
    assert.equal(sanitizeModFolder(bad), APP_CONFIG.modFolder)
  }
  assert.equal(sanitizeModFolder('  custom_pack  '), 'custom_pack')
})

test('normalizeProxyUrl validates and normalizes HTTP/HTTPS/SOCKS proxy URLs', () => {
  assert.equal(normalizeProxyUrl(''), '')
  assert.equal(normalizeProxyUrl('   '), '')
  assert.equal(normalizeProxyUrl(undefined), '')
  assert.equal(normalizeProxyUrl('http://127.0.0.1:7890'), 'http://127.0.0.1:7890')
  assert.equal(normalizeProxyUrl('https://proxy.example.com:8443/'), 'https://proxy.example.com:8443')
  assert.equal(normalizeProxyUrl('socks5://127.0.0.1:1080'), 'socks5://127.0.0.1:1080')
  assert.equal(normalizeProxyUrl('socks5h://127.0.0.1:1080'), 'socks5://127.0.0.1:1080')
  assert.equal(normalizeProxyUrl('socks4://127.0.0.1:1080'), 'socks4://127.0.0.1:1080')
  assert.equal(normalizeProxyUrl('127.0.0.1:7890'), 'http://127.0.0.1:7890')
  assert.equal(isValidProxyUrl('socks5://127.0.0.1:1080'), true)

  for (const bad of [
    'http',
    'socks5',
    'ftp://127.0.0.1:21',
    'http://user:pass@127.0.0.1:8080',
    'http://127.0.0.1:7890/path',
    'http://127.0.0.1:7890;DIRECT',
    'http://127.0.0.1:7890 bad',
    'not-a-host-or-port'
  ]) {
    assert.equal(normalizeProxyUrl(bad), null, `expected "${bad}" to be rejected`)
    assert.equal(isValidProxyUrl(bad), false, `expected "${bad}" to be invalid`)
  }
})
