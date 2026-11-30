import { type GraphStore } from '../ports/graph-store.js'
import { type FileCategory } from '../value-objects/file-node.js'
import { resolveAdmittedCategories } from '../value-objects/impact-result.js'
import { RelationType } from '../value-objects/relation-type.js'
import {
  DEFAULT_HOTSPOT_KINDS,
  type HotspotEntry,
  type HotspotOptions,
  type HotspotResult,
} from '../value-objects/hotspot-result.js'
import { computeRiskLevel, RISK_ORDER } from '../value-objects/risk-level.js'
import { type SymbolNode } from '../value-objects/symbol-node.js'
import { matchesExclude } from './matches-exclude.js'
import { isDriveLetterPath, splitWorkspaceIdentity } from './split-workspace-identity.js'

/**
 * Extracts the workspace prefix from a colon-separated file path (workspace:relative-path).
 * @param filePath - A workspace-prefixed file path (e.g. "core:src/foo.ts").
 * @returns The workspace name, or the entire path if no colon is present.
 */
function extractWorkspace(filePath: string): string {
  if (isDriveLetterPath(filePath)) return ''
  return splitWorkspaceIdentity(filePath)?.workspace ?? filePath
}

/**
 * Returns whether a symbol has any direct caller evidence.
 * @param sameWs - Same-workspace caller count.
 * @param crossWs - Cross-workspace caller count.
 * @returns True when the symbol has at least one direct caller.
 */
function hasDirectCallerEvidence(sameWs: number, crossWs: number): boolean {
  return sameWs + crossWs > 0
}

/**
 * Resolves effective hotspot defaults field by field.
 * @param options - Optional hotspot filters.
 * @returns Effective ranking defaults and whether importer-only entries are allowed.
 */
function resolveEffectiveHotspotDefaults(options?: HotspotOptions): {
  kinds: readonly string[]
  minScore: number
  minRisk: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  limit: number
  includeImporterOnly: boolean
} {
  const minScore = options?.minScore ?? 1
  return {
    kinds: options?.kinds ?? DEFAULT_HOTSPOT_KINDS,
    minScore,
    minRisk: options?.minRisk ?? 'MEDIUM',
    limit: options?.limit ?? 20,
    includeImporterOnly: options?.includeImporterOnly === true,
  }
}

/**
 * Structural hierarchy counts that contribute to hotspot scoring.
 */
interface HierarchySignal {
  readonly extenders: number
  readonly implementors: number
  readonly overriders: number
}

/**
 * Collects hierarchy-dependent counts for all candidate hotspot symbols using
 * one logical batch relation lookup.
 * @param store - The graph store to query.
 * @param symbols - Candidate symbols to score.
 * @param fileCategories - Map from file path to category.
 * @param admittedCategories - Set of admitted file categories.
 * @param allSymbolsById - Map from symbol id to SymbolNode.
 * @returns Per-symbol hierarchy counts.
 */
async function collectHierarchySignals(
  store: GraphStore,
  symbols: readonly SymbolNode[],
  fileCategories: Map<string, FileCategory>,
  admittedCategories: Set<FileCategory>,
  allSymbolsById: Map<string, SymbolNode>,
): Promise<Map<string, HierarchySignal>> {
  const candidateIds = symbols.map((symbol) => symbol.id)
  if (candidateIds.length === 0) return new Map()

  const relations = await store.getIncomingSymbolRelations(candidateIds, [
    RelationType.Extends,
    RelationType.Implements,
    RelationType.Overrides,
  ])

  const hierarchyByTarget = new Map<
    string,
    { extenders: number; implementors: number; overriders: number }
  >()
  for (const relation of relations) {
    const sourceSymbol = allSymbolsById.get(relation.source)
    if (sourceSymbol) {
      const sourceCategory = fileCategories.get(sourceSymbol.filePath) ?? 'source'
      if (!admittedCategories.has(sourceCategory)) {
        continue
      }
    }
    let entry = hierarchyByTarget.get(relation.target)
    if (entry === undefined) {
      entry = { extenders: 0, implementors: 0, overriders: 0 }
      hierarchyByTarget.set(relation.target, entry)
    }
    if (relation.type === RelationType.Extends) entry.extenders++
    else if (relation.type === RelationType.Implements) entry.implementors++
    else if (relation.type === RelationType.Overrides) entry.overriders++
  }

  const entries = symbols.map((symbol) => {
    const counts = hierarchyByTarget.get(symbol.id)
    return [
      symbol.id,
      {
        extenders: counts?.extenders ?? 0,
        implementors: counts?.implementors ?? 0,
        overriders: counts?.overriders ?? 0,
      } satisfies HierarchySignal,
    ] as const
  })

  return new Map(entries)
}

/**
 * Computes hotspot scores for all symbols in the graph using batch queries.
 * Scores reflect how much would break if a symbol changed, weighting
 * cross-workspace callers more heavily than same-workspace callers.
 *
 * @param store - The graph store to query (read-only).
 * @param options - Optional filtering and limiting options.
 * @returns The hotspot result with ranked entries and total symbol count.
 */
export async function computeHotspots(
  store: GraphStore,
  options?: HotspotOptions,
): Promise<HotspotResult> {
  const admittedCategories = new Set(resolveAdmittedCategories(options))
  const [dependencyRows, importerCounts, allSymbols, allFiles] = await Promise.all([
    store.getIncomingSymbolDependencies(),
    store.getFileImporterCounts({ categories: [...admittedCategories] }),
    store.findSymbols({}),
    store.getAllFiles(),
  ])

  const fileCategories = new Map(allFiles.map((file) => [file.path, file.category]))

  // Calculate omittedCounts across all indexed files
  let omittedTests = 0
  let omittedIgnored = 0
  for (const file of allFiles) {
    if (file.category === 'test' && !admittedCategories.has('test')) {
      omittedTests++
    } else if (file.category === 'ignored' && !admittedCategories.has('ignored')) {
      omittedIgnored++
    }
  }

  const allSymbolsById = new Map(allSymbols.map((symbol) => [symbol.id, symbol]))
  const hierarchySignals = await collectHierarchySignals(
    store,
    allSymbols,
    fileCategories,
    admittedCategories,
    allSymbolsById,
  )

  // Group incoming dependencies by target symbol id, deduplicating dependents by semantic
  // risk-unit key (`dependentLogicalId ?? dependentSymbolId`) so each dependent counts once.
  const symbolRiskUnits = new Map<
    string,
    { symbol: SymbolNode; dependents: Map<string, { isCrossWorkspace: boolean }> }
  >()

  for (const {
    symbol,
    dependentSymbolId,
    dependentLogicalId,
    dependentFilePath,
  } of dependencyRows) {
    const dependentCategory = fileCategories.get(dependentFilePath) ?? 'source'
    if (!admittedCategories.has(dependentCategory)) {
      continue
    }

    const symbolCategory = fileCategories.get(symbol.filePath) ?? 'source'
    if (!admittedCategories.has(symbolCategory)) {
      continue
    }

    let entry = symbolRiskUnits.get(symbol.id)
    if (!entry) {
      entry = { symbol, dependents: new Map() }
      symbolRiskUnits.set(symbol.id, entry)
    }

    const riskUnitKey = dependentLogicalId ?? dependentSymbolId
    const symbolWs = extractWorkspace(symbol.filePath)
    const dependentWs = extractWorkspace(dependentFilePath)
    const isCross = symbolWs !== dependentWs

    const existing = entry.dependents.get(riskUnitKey)
    if (existing === undefined) {
      entry.dependents.set(riskUnitKey, { isCrossWorkspace: isCross })
    } else if (isCross) {
      existing.isCrossWorkspace = true
    }
  }

  const symbolMap = new Map<string, { symbol: SymbolNode; sameWs: number; crossWs: number }>()
  for (const [symbolId, entry] of symbolRiskUnits) {
    let sameWs = 0
    let crossWs = 0
    for (const dependent of entry.dependents.values()) {
      if (dependent.isCrossWorkspace) {
        crossWs++
      } else {
        sameWs++
      }
    }
    symbolMap.set(symbolId, { symbol: entry.symbol, sameWs, crossWs })
  }

  // Get total symbol count for the result
  const stats = await store.getStatistics()
  const totalSymbols = stats.symbolCount

  const {
    kinds: effectiveKinds,
    minScore,
    minRisk,
    limit,
    includeImporterOnly,
  } = resolveEffectiveHotspotDefaults(options)
  const minRiskOrder = RISK_ORDER[minRisk]

  // Build entries for all symbols in admitted categories that have callers, hierarchy dependents, or importers.
  const entries: HotspotEntry[] = []

  for (const symbol of allSymbolsById.values()) {
    const symbolCategory = fileCategories.get(symbol.filePath) ?? 'source'
    if (!admittedCategories.has(symbolCategory)) {
      continue
    }

    const callerEntry = symbolMap.get(symbol.id)
    const sameWs = callerEntry?.sameWs ?? 0
    const crossWs = callerEntry?.crossWs ?? 0
    const fileImporters = importerCounts.get(symbol.filePath) ?? 0
    const hierarchy = hierarchySignals.get(symbol.id) ?? {
      extenders: 0,
      implementors: 0,
      overriders: 0,
    }
    const totalCallers = sameWs + crossWs
    const hasDirectEvidence = hasDirectCallerEvidence(sameWs, crossWs)
    const hierarchyWeight =
      hierarchy.extenders * 3 + hierarchy.implementors * 4 + hierarchy.overriders * 2
    const hasHierarchyEvidence = hierarchyWeight > 0
    if (
      !hasDirectEvidence &&
      !hasHierarchyEvidence &&
      (!includeImporterOnly || fileImporters === 0)
    ) {
      continue
    }

    const importerContribution =
      !hasDirectEvidence && !hasHierarchyEvidence
        ? fileImporters
        : Math.min(fileImporters, Math.max(totalCallers, 1))
    const score = sameWs * 2 + crossWs * 4 + importerContribution + hierarchyWeight
    const riskLevel = computeRiskLevel(
      totalCallers + hierarchy.extenders + hierarchy.implementors,
      totalCallers + fileImporters + hierarchyWeight,
      0,
    )

    // directCallers tracks same-workspace callers; crossWorkspaceCallers tracks
    // callers from other workspaces (weighted higher in the score formula above).
    entries.push({
      symbol,
      score,
      directCallers: sameWs,
      crossWorkspaceCallers: crossWs,
      fileImporters,
      riskLevel,
    })
  }

  // Apply filters
  let filtered = entries.filter((e) => {
    if (e.score < minScore) return false
    if (RISK_ORDER[e.riskLevel] < minRiskOrder) return false
    if (
      options?.workspace &&
      splitWorkspaceIdentity(e.symbol.filePath)?.workspace !== options.workspace
    )
      return false
    if (
      effectiveKinds !== undefined &&
      effectiveKinds.length > 0 &&
      !effectiveKinds.includes(e.symbol.kind)
    )
      return false
    if (options?.filePath && e.symbol.filePath !== options.filePath) return false
    if (matchesExclude(e.symbol.filePath, options?.excludePaths, options?.excludeWorkspaces))
      return false
    return true
  })

  // Sort by score descending
  filtered.sort((a, b) => b.score - a.score)

  // Apply limit
  if (Number.isFinite(limit)) {
    filtered = filtered.slice(0, limit)
  }

  return {
    entries: filtered,
    totalSymbols,
    omittedCounts: { tests: omittedTests, ignored: omittedIgnored },
  }
}
