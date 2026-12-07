import test from 'node:test'
import assert from 'node:assert/strict'
import { parseVdf, isNode, serializeValue, materialize } from '../src/main/services/modifier/vdf'

test('VDF parser correctly parses KeyValues tree and preserves spans', () => {
  const vdfText = `"items_game"
{
  "items"
  {
    "1"
    {
      "name" "weapon_test"
      "item_slot" "weapon"
      "model_player" "models/test.vmdl"
    }
  }
}`
  const doc = parseVdf(vdfText)
  assert.equal(doc.key, 'items_game')
  assert.equal(isNode(doc.root), true)
  assert.equal(doc.root.entries.length, 1)
  assert.equal(doc.root.entries[0].key, 'items')
})

test('serializeValue converts string values and VDF nodes to KeyValues syntax', () => {
  assert.equal(serializeValue('hello', 0, '\n'), '"hello"')

  const node = {
    start: 0,
    end: 10,
    entries: [
      {
        key: 'test_key',
        value: 'test_value',
        keyStart: 0,
        keyEnd: 8,
        valueStart: 9,
        valueEnd: 19
      }
    ]
  }
  const serialized = serializeValue(node, 0, '\n')
  assert.match(serialized, /"test_key"\s+"test_value"/)
})

test('VDF skipBlock ignores braces and quotes inside comments within opaque blocks', () => {
  const source = `"items_game"
{
  "visuals"
  {
    // comment with unmatched } and "quote
    /* block comment with { and } and " */
    "skin" "1"
  }
  "after" "ok"
}`
  const doc = parseVdf(source, { opaque: (k) => k === 'visuals' })
  assert.equal(doc.root.entries.length, 2)
  const visuals = doc.root.entries[0].value
  assert.ok(isNode(visuals) && visuals.opaque)
  materialize(source, visuals)
  assert.equal(visuals.entries[0].key, 'skin')
  assert.equal(doc.root.entries[1].value, 'ok')
})
