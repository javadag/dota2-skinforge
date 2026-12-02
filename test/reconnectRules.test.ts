import assert from 'node:assert/strict'
import { test } from 'node:test'
import { retargetAttachedParticlesToParent } from '../src/main/services/pipeline/itemsGamePatcher'
import { reconnectPairRules, wearableMergeRules, type ReconnectRule } from '../src/shared/utils/reconnectRules'

test('grouping slots preserves interleaved carrier priorities and body merge order without mutating rules', () => {
  const rules: ReconnectRule[] = [
    {
      hero: 'example',
      slot: 'head',
      companions: [
        { set: 'first', slot: 'back', order: 0 },
        { set: 'last', slot: 'arms', order: 2 }
      ],
      merges: [
        {
          group: 'example',
          hostSlot: 'back',
          guestStyle: 1,
          bakedGuestSkin: '2',
          preserveGuestVisuals: true,
          order: 0
        },
        { group: 'example', hostModel: 'body.vmdl', order: 2 }
      ]
    },
    {
      hero: 'example',
      slot: 'misc',
      companions: [{ set: 'middle', slot: 'back', order: 1 }],
      merges: [
        {
          group: 'example',
          hostModel: 'body.vmdl',
          applyTime: {
            stockBodySha256: 'body',
            wearableSha256s: ['misc'],
            checkWeightedBind: 'near',
            additionalWearable: { model: 'water.vmdl', sha256: 'water' }
          },
          order: 1
        }
      ]
    }
  ]
  const before = structuredClone(rules)
  const pairs = reconnectPairRules(rules)
  assert.deepEqual(
    pairs.map((pair) => pair.set),
    ['first', 'middle', 'last']
  )
  assert.deepEqual(pairs[1], { hero: 'example', set: 'middle', dependentSlot: 'misc', requiredSlot: 'back' })
  const merges = wearableMergeRules(rules)
  assert.deepEqual(
    merges.map((merge) => merge.slot),
    ['head', 'misc', 'head']
  )
  assert.deepEqual(merges[0], {
    hero: 'example',
    slot: 'head',
    group: 'example',
    hostSlot: 'back',
    guestStyle: 1,
    bakedGuestSkin: '2',
    preserveGuestVisuals: true
  })
  assert.deepEqual(merges[1].applyTime, rules[1].merges![0].applyTime)
  assert.deepEqual(rules, before)
})

test('body-only rules do not force a companion and absent rules produce no routes', () => {
  const rules: ReconnectRule[] = [{ hero: 'example', slot: 'misc', merges: [{ group: 'example', hostModel: 'body.vmdl', order: 0 }] }]
  assert.deepEqual(reconnectPairRules(rules), [])
  assert.equal(wearableMergeRules(rules).length, 1)
  assert.deepEqual(reconnectPairRules([]), [])
  assert.deepEqual(wearableMergeRules([]), [])
})

test('one hero name supplies both UI companions and canonical schema merge routes', () => {
  const rules: ReconnectRule[] = [
    {
      hero: 'witch doctor',
      slot: 'back',
      companions: [{ set: 'outfit', slot: 'weapon', order: 0 }],
      merges: [{ group: 'witch_doctor', hostSlot: 'weapon', order: 0 }]
    }
  ]
  assert.equal(reconnectPairRules(rules)[0].hero, 'witch doctor')
  assert.equal(wearableMergeRules(rules)[0].hero, 'witch_doctor')
})

test('retargetAttachedParticlesToParent rewrites matching self-attached entries to parent without touching others', () => {
  const schema = [
    '"items_game"',
    '{',
    '\t"items"',
    '\t{',
    '\t\t"576"',
    '\t\t{',
    '\t\t\t"name"\t\t"Morphling\'s Arms"',
    '\t\t}',
    '\t}',
    '\t"attribute_controlled_attached_particles"',
    '\t{',
    '\t\t"236"',
    '\t\t{',
    '\t\t\t"system"\t\t"particles/econ/items/morphling/morphling_ethereal/morphling_ethereal_ambient.vpcf"',
    '\t\t\t"attach_type"\t\t"customorigin"',
    '\t\t\t"attach_entity"\t\t"self"',
    '\t\t\t"control_points"',
    '\t\t\t{',
    '\t\t\t\t"0"',
    '\t\t\t\t{',
    '\t\t\t\t\t"control_point_index"\t\t"0"',
    '\t\t\t\t\t"attach_type"\t\t"point_follow"',
    '\t\t\t\t\t"attachment"\t\t"attach_blade_r"',
    '\t\t\t\t}',
    '\t\t\t}',
    '\t\t}',
    '\t\t"661"',
    '\t\t{',
    '\t\t\t"system"\t\t"particles/econ/items/morphling/morphling_crown_of_tears/morphling_crown_ambient.vpcf"',
    '\t\t\t"attach_type"\t\t"customorigin"',
    '\t\t\t"attach_entity"\t\t"self"',
    '\t\t}',
    '\t}',
    '}'
  ].join('\n')

  const result = retargetAttachedParticlesToParent(
    schema,
    new Set(['particles/econ/items/morphling/morphling_ethereal/morphling_ethereal_ambient.vpcf'])
  )
  assert.equal(result.updated, 1)
  assert.deepEqual([...result.retargeted], ['particles/econ/items/morphling/morphling_ethereal/morphling_ethereal_ambient.vpcf'])
  assert.match(result.text, /"236"\s*\{[^}]*"attach_entity"\s+"parent"/s)
  assert.match(result.text, /"661"\s*\{[^}]*"attach_entity"\s+"self"/s)
})
