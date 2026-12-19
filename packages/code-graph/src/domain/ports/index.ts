export {
  GraphStore,
  type FileSummary,
  type DocumentSummary,
  type SpecSummary,
  type SymbolSummary,
  type IncomingSymbolDependency,
} from './graph-store.js'
export { type AdapterRegistryPort } from './adapter-registry-port.js'
export {
  SymbolReferenceReader,
  type ExactPhysicalSymbolReader,
  type LogicalDeclaration,
  type LogicalSymbolLookup,
  type PublicBindingLookup,
  type LocalBindingLookup,
} from './symbol-reference-reader.js'
