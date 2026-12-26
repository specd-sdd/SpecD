import { type SymbolNode } from './symbol-node.js'

/** One ranked symbol search row. Preview fields exist only when requested. */
export interface SymbolSearchHit {
  readonly symbol: SymbolNode
  readonly score: number
  readonly snippet?: string
  readonly startLine?: number
  readonly endLine?: number
}
