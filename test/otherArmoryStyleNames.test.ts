import assert from 'node:assert/strict'
import { test } from 'node:test'
import { styleVariantBaseName, getStyleOptionsByName, inferStyleIndex } from '../src/shared/armory/itemStyles'

test('legacy space-separated Style N names still resolve to their base item and style index', () => {
  assert.equal(styleVariantBaseName('Onibi Style 5'), 'Onibi')
  const options = getStyleOptionsByName('Onibi')
  assert.ok(options.length > 5)
  assert.equal(inferStyleIndex('Onibi Style 5', options), 4)
})
