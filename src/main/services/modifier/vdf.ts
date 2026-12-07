export {
  materialize,
  materializeDeep,
  parseVdf,
  type OpaquePredicate,
  type ParseOptions,
  type VdfDocument,
  type VdfEntry,
  type VdfNode,
  type VdfValue
} from './parseVdf'
export { VdfParseError } from './vdfTokens'
export { cloneNode, find, findAll, getNode, getString, isNode, removeEntries, removeKey, setEntry } from './vdfNodes'
export { applySplices, detectEol, escapeToken, serializeValue, spliceNode, type Splice } from './serializeVdf'
