import { type ReferenceFactsWrite } from '../../domain/ports/graph-store.js'
import {
  SymbolReferenceReader,
  type LocalBindingLookup,
  type LogicalDeclaration,
  type LogicalSymbolLookup,
  type PublicBindingLookup,
} from '../../domain/ports/symbol-reference-reader.js'
import {
  compareDeclarationsWithinTarget,
  compareIndexCoverage,
  compareLocalBindings,
  compareLogicalDeclarations,
  compareLogicalSymbols,
  comparePublicBindings,
  compareResolutionSteps,
} from '../../domain/services/reference-fact-order.js'
import { type IndexCoverage } from '../../domain/value-objects/index-session.js'
import {
  type LocalBinding,
  type LogicalSymbol,
  type PublicBinding,
  type ResolutionStep,
} from '../../domain/value-objects/symbol-reference.js'

/** Read-only indexed view over a normalized, effective semantic generation. */
export class SessionReferenceStore extends SymbolReferenceReader {
  private readonly symbolsById: ReadonlyMap<string, LogicalSymbol>
  private readonly symbolsByName: ReadonlyMap<string, LogicalSymbol[]>
  private readonly symbolsBySurfaceName: ReadonlyMap<string, LogicalSymbol[]>
  private readonly symbolsByOwnerName: ReadonlyMap<string, LogicalSymbol[]>
  private readonly symbolsByQualifiedName: ReadonlyMap<string, LogicalSymbol[]>
  private readonly publicByName: ReadonlyMap<string, PublicBinding[]>
  private readonly localByName: ReadonlyMap<string, LocalBinding[]>
  private readonly stepsBySource: ReadonlyMap<string, ResolutionStep[]>
  private readonly declarationsByLogicalId: ReadonlyMap<string, LogicalDeclaration[]>
  private readonly declarationsBySymbolId: ReadonlyMap<string, LogicalDeclaration>
  private readonly coverageByFile: ReadonlyMap<string, IndexCoverage>

  /**
   * Indexes the normalized facts once. Query results share immutable fact rows.
   * @param facts - Effective reference facts prepared for persistence.
   */
  constructor(facts: ReferenceFactsWrite) {
    super()
    this.symbolsById = new Map(facts.logicalSymbols.map((row) => [row.id, row]))
    const symbols = [...this.symbolsById.values()]
    this.symbolsByName = groupBy(symbols, (row) => key(row.workspace, row.name))
    this.symbolsBySurfaceName = groupBy(symbols, (row) => key(row.workspace, row.surface, row.name))
    this.symbolsByOwnerName = groupBy(symbols, (row) => key(row.workspace, row.ownerId, row.name))
    this.symbolsByQualifiedName = groupBy(
      [...this.symbolsById.values()].filter((row) => row.qualifiedName !== undefined),
      (row) => row.qualifiedName!,
    )
    this.publicByName = groupBy(facts.publicBindings, (row) => key(row.surface, row.exportedName))
    this.localByName = groupBy(facts.localBindings, (row) => key(row.filePath, row.localName))
    this.stepsBySource = groupBy(facts.steps, (row) => row.fromId)
    const declarationsBySymbolId = new Map<string, LogicalDeclaration>()
    for (const row of facts.declarations) {
      const existing = declarationsBySymbolId.get(row.declaration.symbolId)
      if (existing === undefined || compareLogicalDeclarations(row, existing) < 0) {
        declarationsBySymbolId.set(row.declaration.symbolId, row)
      }
    }
    this.declarationsBySymbolId = declarationsBySymbolId
    this.declarationsByLogicalId = groupBy(facts.declarations, (row) => row.logicalSymbolId)
    for (const declarations of this.declarationsByLogicalId.values()) {
      declarations.sort(compareDeclarationsWithinTarget)
    }
    this.coverageByFile = new Map(facts.coverage.map((row) => [row.filePath, row]))
  }

  /** @inheritdoc */
  override findLogicalSymbols(lookups: readonly LogicalSymbolLookup[]): Promise<LogicalSymbol[]> {
    const rows = new Map<string, LogicalSymbol>()
    for (const lookup of lookups) {
      const candidates =
        lookup.surface !== undefined
          ? this.symbolsBySurfaceName.get(key(lookup.workspace, lookup.surface, lookup.name))
          : lookup.ownerId !== undefined
            ? this.symbolsByOwnerName.get(key(lookup.workspace, lookup.ownerId, lookup.name))
            : this.symbolsByName.get(key(lookup.workspace, lookup.name))
      for (const symbol of candidates ?? []) {
        if (matchesLogical(symbol, lookup)) rows.set(symbol.id, symbol)
      }
    }
    return Promise.resolve([...rows.values()].sort(compareLogicalSymbols))
  }

  /** @inheritdoc */
  override findLogicalSymbolsByIds(ids: readonly string[]): Promise<LogicalSymbol[]> {
    return Promise.resolve(findValues(this.symbolsById, ids).sort(compareLogicalSymbols))
  }

  /** @inheritdoc */
  override findLogicalSymbolsByQualifiedNames(names: readonly string[]): Promise<LogicalSymbol[]> {
    const matches = [...new Set(names)].flatMap(
      (name) => this.symbolsByQualifiedName.get(name) ?? [],
    )
    return Promise.resolve(matches.sort(compareLogicalSymbols))
  }

  /** @inheritdoc */
  override findPublicBindings(lookups: readonly PublicBindingLookup[]): Promise<PublicBinding[]> {
    const rows = new Map<string, PublicBinding>()
    for (const lookup of lookups) {
      for (const binding of this.publicByName.get(key(lookup.surface, lookup.exportedName)) ?? []) {
        if (lookup.space === undefined || binding.space === lookup.space)
          rows.set(binding.id, binding)
      }
    }
    return Promise.resolve([...rows.values()].sort(comparePublicBindings))
  }

  /** @inheritdoc */
  override findLocalBindings(lookups: readonly LocalBindingLookup[]): Promise<LocalBinding[]> {
    const rows = new Map<string, LocalBinding>()
    for (const lookup of lookups) {
      for (const binding of this.localByName.get(key(lookup.filePath, lookup.localName)) ?? []) {
        if (
          (lookup.scopeId === undefined || binding.scopeId === lookup.scopeId) &&
          (lookup.space === undefined || binding.space === lookup.space)
        )
          rows.set(binding.id, binding)
      }
    }
    return Promise.resolve([...rows.values()].sort(compareLocalBindings))
  }

  /** @inheritdoc */
  override findResolutionSteps(sources: readonly string[]): Promise<ResolutionStep[]> {
    const rows = new Map<string, ResolutionStep>()
    for (const source of new Set(sources)) {
      for (const step of this.stepsBySource.get(source) ?? []) {
        rows.set(key(step.fromId, step.toId, step.kind), step)
      }
    }
    return Promise.resolve([...rows.values()].sort(compareResolutionSteps))
  }

  /** @inheritdoc */
  override findDeclarations(logicalIds: readonly string[]): Promise<LogicalDeclaration[]> {
    return Promise.resolve(
      [...new Set(logicalIds)].flatMap((id) => this.declarationsByLogicalId.get(id) ?? []),
    )
  }

  /** @inheritdoc */
  override findLogicalDeclarationsByDeclarationIds(
    ids: readonly string[],
  ): Promise<LogicalDeclaration[]> {
    return Promise.resolve(findValues(this.declarationsBySymbolId, ids))
  }

  /** @inheritdoc */
  override findIndexCoverage(filePaths: readonly string[]): Promise<IndexCoverage[]> {
    return Promise.resolve(findValues(this.coverageByFile, filePaths).sort(compareIndexCoverage))
  }
}

/**
 * Groups rows by one lookup key.
 * @param rows - Fact rows.
 * @param identify - Lookup key producer.
 * @returns Grouped rows.
 */
function groupBy<T>(rows: readonly T[], identify: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const id = identify(row)
    const group = groups.get(id)
    if (group === undefined) groups.set(id, [row])
    else group.push(row)
  }
  return groups
}

/**
 * Retrieves matching unique rows in first-request order.
 * @param rows - Indexed fact rows.
 * @param ids - Requested identifiers.
 * @returns Matching rows.
 */
function findValues<T>(rows: ReadonlyMap<string, T>, ids: readonly string[]): T[] {
  return [...new Set(ids)].flatMap((id) => {
    const row = rows.get(id)
    return row === undefined ? [] : [row]
  })
}

/**
 * Encodes a collision-free lookup tuple.
 * @param parts - Identity fields.
 * @returns Lookup key.
 */
function key(...parts: Array<string | undefined>): string {
  return JSON.stringify(parts)
}

/**
 * Tests a candidate against the optional structured lookup axes.
 * @param symbol - Stored logical symbol.
 * @param lookup - Requested lookup.
 * @returns Whether the symbol satisfies the lookup.
 */
function matchesLogical(symbol: LogicalSymbol, lookup: LogicalSymbolLookup): boolean {
  return (
    (lookup.surface === undefined || symbol.surface === lookup.surface) &&
    (lookup.space === undefined || symbol.space === lookup.space) &&
    (lookup.ownerId === undefined || symbol.ownerId === lookup.ownerId) &&
    (lookup.memberKind === undefined || symbol.memberSemantics?.kind === lookup.memberKind) &&
    (lookup.memberDispatch === undefined ||
      symbol.memberSemantics?.dispatch === lookup.memberDispatch) &&
    (lookup.memberAccessor === undefined ||
      symbol.memberSemantics?.accessor === lookup.memberAccessor) &&
    (lookup.nativeKind === undefined || symbol.memberSemantics?.nativeKind === lookup.nativeKind)
  )
}
