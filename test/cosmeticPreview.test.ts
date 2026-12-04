import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clampPanOffset,
  clampPreviewIndex,
  formatSlotLabel,
  stepPreviewIndex,
  stepPreviewZoom
} from '../src/renderer/utils/cosmeticPreview'

test('stepPreviewIndex wraps cleanly in both directions', () => {
  assert.equal(stepPreviewIndex(0, 1, 5), 1)
  assert.equal(stepPreviewIndex(4, 1, 5), 0)
  assert.equal(stepPreviewIndex(0, -1, 5), 4)
  assert.equal(stepPreviewIndex(2, -1, 5), 1)
  assert.equal(stepPreviewIndex(0, 1, 1), 0)
  assert.equal(stepPreviewIndex(0, -1, 1), 0)
  assert.equal(stepPreviewIndex(0, 1, 0), -1)
})

test('clampPreviewIndex bounds indices safely when filtered list changes', () => {
  assert.equal(clampPreviewIndex(null, 5), null)
  assert.equal(clampPreviewIndex(2, 0), null)
  assert.equal(clampPreviewIndex(2, 5), 2)
  assert.equal(clampPreviewIndex(7, 3), 2)
  assert.equal(clampPreviewIndex(-2, 3), 0)
})

test('formatSlotLabel turns raw slot ids into title-cased labels', () => {
  assert.equal(formatSlotLabel('weapon'), 'Weapon')
  assert.equal(formatSlotLabel('persona_head'), 'Persona Head')
  assert.equal(formatSlotLabel('offhand_weapon'), 'Offhand Weapon')
  assert.equal(formatSlotLabel(''), '')
})

test('stepPreviewZoom steps through preset levels and clamps at ends', () => {
  assert.equal(stepPreviewZoom(1, -1), 1)
  assert.equal(stepPreviewZoom(1, 1), 1.25)
  assert.equal(stepPreviewZoom(1.25, 1), 1.5)
  assert.equal(stepPreviewZoom(1.5, 1), 2)
  assert.equal(stepPreviewZoom(2, 1), 2.5)
  assert.equal(stepPreviewZoom(2.5, 1), 2.5)
  assert.equal(stepPreviewZoom(2.5, -1), 2)
})

test('clampPanOffset keeps zoomed artwork within viewport bounds', () => {
  assert.equal(clampPanOffset(50, 600, 1), 0)
  assert.equal(clampPanOffset(50, 600, 2), 50)
  assert.equal(clampPanOffset(500, 600, 2), 300)
  assert.equal(clampPanOffset(-500, 600, 2), -300)
  assert.equal(clampPanOffset(100, 0, 2), 0)
})
