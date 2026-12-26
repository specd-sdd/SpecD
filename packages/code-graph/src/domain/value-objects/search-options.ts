import { type FileCategory } from './file-node.js'
import { type SymbolKind } from './symbol-kind.js'

/**
 * Options for full-text search across symbols and specs.
 * Filters are applied at the store level before LIMIT, not post-query.
 */
export interface SearchOptions {
  readonly query: string
  readonly limit?: number
  readonly kinds?: readonly SymbolKind[]
  readonly filePattern?: string
  readonly workspace?: string
  readonly excludePaths?: readonly string[]
  readonly excludeWorkspaces?: readonly string[]
  readonly categories?: readonly FileCategory[]
  readonly includeTests?: boolean
  readonly includeIgnored?: boolean
  /** Attach a preview snippet to symbol hits. Default false. Symbol search only. */
  readonly includeSnippet?: boolean
  /** Attach the preview line range to symbol hits. Default false. Symbol search only. */
  readonly includePreviewRange?: boolean
}
