import heroesArmoryData from '../../data/heroes_armory.json'
import otherArmoryData from '../../data/other_armory.json'
import reconnectRulesData from '../../data/reconnect-rules.json'
import { initArmoryCatalog } from '../../src/shared/armory/armoryCatalog'
import type { ArmoryEntry, RawCategoryEntry } from '../../src/shared/armory/armory.types'
import { initHeroSets } from '../../src/shared/armory/heroSets'
import type { ReconnectRule } from '../../src/shared/armory/reconnectRules'

initArmoryCatalog(
  heroesArmoryData as unknown as Record<string, ArmoryEntry>,
  otherArmoryData as unknown as Record<string, RawCategoryEntry>
)
initHeroSets(reconnectRulesData.reconnectRules as ReconnectRule[], reconnectRulesData.setExcludedItems)
