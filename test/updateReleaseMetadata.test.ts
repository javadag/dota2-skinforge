import test from 'node:test'
import assert from 'node:assert/strict'
import { isNewerVersion, parseChecksums, parseReleaseInfo } from '../src/main/services/updates'

test('isNewerVersion accurately handles semver comparison and prereleases', () => {
  assert.equal(isNewerVersion('1.3.0', '1.4.0'), true)
  assert.equal(isNewerVersion('v1.3.1', 'v1.3.2'), true)
  assert.equal(isNewerVersion('1.4.0', '1.3.9'), false)
  assert.equal(isNewerVersion('1.4.0', '1.4.0'), false)
  // Prerelease comparison: stable release is newer than prerelease of same version
  assert.equal(isNewerVersion('1.4.0-beta.1', '1.4.0'), true)
})

test('parseChecksums parses standard sha256sum output format', () => {
  const manifest = `
# Checksums for Release v1.3.3
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  Dota2SkinForge-Portable.exe
A1B2C3D4E5F678901234567890ABCDEF1234567890ABCDEF1234567890ABCDEF *Dota2SkinForge-Setup-v1.3.3.exe
`
  const map = parseChecksums(manifest)
  assert.equal(map['Dota2SkinForge-Portable.exe'], 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  assert.equal(map['Dota2SkinForge-Setup-v1.3.3.exe'], 'a1b2c3d4e5f678901234567890abcdef1234567890abcdef1234567890abcdef')
})

test('parseReleaseInfo associates checksums when SHA256SUMS asset exists or body has checksums', () => {
  const fakeRelease = {
    tag_name: 'v1.4.0',
    body: `### Release notes
SHA256:
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  Dota2SkinForge-Portable.exe`,
    assets: [
      {
        name: 'Dota2SkinForge-Portable.exe',
        size: 50000000,
        browser_download_url: 'https://example.com/Dota2SkinForge-Portable.exe'
      },
      {
        name: 'SHA256SUMS.txt',
        size: 200,
        browser_download_url: 'https://example.com/SHA256SUMS.txt'
      }
    ]
  }

  const info = parseReleaseInfo(fakeRelease, '1.3.2')
  assert.equal(info.updateAvailable, true)
  assert.ok(info.checksumsAsset)
  assert.equal(info.checksumsAsset.name, 'SHA256SUMS.txt')
  assert.equal(info.portableAsset?.sha256, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
})
