import { type SourceRange, type SymbolKind, type SymbolNode } from '@specd/code-graph'

/**
 * Explicit, flat, TOON-friendly stable symbol summary for hotspots and impact outputs.
 * Never exposes internal SymbolNode contract fields.
 */
export interface GraphSymbolSummary {
  readonly id: string
  readonly name: string
  readonly kind: SymbolKind
  readonly filePath: string
  readonly projectRelativePath: string
  readonly line: number
  readonly column: number
  readonly endLine: number
  readonly endColumn: number
  readonly selectionRange: SourceRange
  readonly parentId: string | undefined
  readonly comment: string | undefined
}

/**
 * Explicit, flat, TOON-friendly symbol summary for graph search hits (adds declarationText only).
 */
export interface GraphSearchSymbolSummary extends GraphSymbolSummary {
  readonly declarationText?: string | undefined
}

/**
 * Projects a SymbolNode into a stable GraphSymbolSummary without leaking contract fields.
 * @param symbol - Domain SymbolNode to project.
 * @param projectRelativePath - Optional repository-relative path override.
 * @returns Explicit flat symbol summary.
 */
export function projectGraphSymbolSummary(
  symbol: SymbolNode,
  projectRelativePath?: string,
): GraphSymbolSummary {
  return {
    id: symbol.id,
    name: symbol.name,
    kind: symbol.kind,
    filePath: symbol.filePath,
    projectRelativePath: projectRelativePath ?? symbol.projectRelativePath,
    line: symbol.line,
    column: symbol.column,
    endLine: symbol.endLine,
    endColumn: symbol.endColumn,
    selectionRange: symbol.selectionRange,
    parentId: symbol.parentId,
    comment: symbol.comment,
  }
}

/**
 * Projects a SymbolNode into a GraphSearchSymbolSummary including flat `declarationText`.
 * @param symbol - Domain SymbolNode to project.
 * @param projectRelativePath - Optional repository-relative path override.
 * @returns Explicit flat search symbol summary.
 */
export function projectGraphSearchSymbolSummary(
  symbol: SymbolNode,
  projectRelativePath?: string,
): GraphSearchSymbolSummary {
  return {
    ...projectGraphSymbolSummary(symbol, projectRelativePath),
    ...(symbol.declarationText !== undefined ? { declarationText: symbol.declarationText } : {}),
  }
}
