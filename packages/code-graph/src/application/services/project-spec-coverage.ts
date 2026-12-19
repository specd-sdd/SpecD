import { type SpecRepository } from '@specd/core'
import { splitWorkspaceIdentity } from '../../domain/services/split-workspace-identity.js'
import { compareCodeUnits } from '../../domain/services/reference-fact-order.js'
import { type SymbolResolutionResult } from '../../domain/value-objects/symbol-reference.js'
import { type SemanticSymbolReferenceInput } from '../use-cases/resolve-symbol-reference.js'
import { createRelation, type Relation } from '../../domain/value-objects/relation.js'
import { RelationType } from '../../domain/value-objects/relation-type.js'
import {
  type IndexCoverageDiagnostic,
  type IndexCoverageDiagnosticReason,
} from '../../domain/value-objects/index-result.js'

/** Persisted repository state used to derive canonical implementation links. */
type PersistedSpecState = Awaited<ReturnType<SpecRepository['readPersistedState']>>

/** Canonical implementation-link shape exposed by the Core repository port. */
export type PersistedImplementationLink = NonNullable<PersistedSpecState>['implementation'][number]

/** Lightweight physical evidence used only to classify failed semantic matches. */
export interface CoveragePhysicalEvidence {
  readonly filePath: string
  readonly id: string
  readonly name: string
  readonly logicalId: string | undefined
}

/** Inputs required to deterministically project canonical persisted implementation links. */
export interface ProjectSpecCoverageInput {
  readonly specs: readonly {
    readonly specId: string
    readonly implementation: readonly PersistedImplementationLink[]
  }[]
  readonly indexedFilePaths: ReadonlySet<string>
  readonly resolveSymbolsBatch: (
    requests: readonly SemanticSymbolReferenceInput[],
  ) => Promise<readonly SymbolResolutionResult[]>
  readonly readPhysicalEvidence: (
    filePaths: readonly string[],
  ) => Promise<readonly CoveragePhysicalEvidence[]>
  readonly onProgress?: (completed: number, total: number) => void
}

/** Relations, diagnostics and request counts produced by one coverage projection. */
export interface ProjectSpecCoverageResult {
  readonly relations: readonly Relation[]
  readonly diagnostics: readonly IndexCoverageDiagnostic[]
  readonly totalReferences: number
  readonly uniqueReferences: number
}

const COVERAGE_REFERENCE_BATCH_SIZE = 256

/** A unique semantic request and all source specs that contributed it. */
interface CoverageRequest {
  readonly request: SemanticSymbolReferenceInput
  readonly specIds: string[]
}

/**
 * Projects canonical persisted implementation links against one complete semantic generation.
 * @param input - Prepared specs and complete semantic lookup state.
 * @returns Deterministically sorted coverage relations, diagnostics and counters.
 */
export async function projectSpecCoverage(
  input: ProjectSpecCoverageInput,
): Promise<ProjectSpecCoverageResult> {
  const relations = new Map<string, Relation>()
  const diagnostics: IndexCoverageDiagnostic[] = []
  const requestsByKey = new Map<string, CoverageRequest>()
  let totalReferences = 0

  const addDiagnostic = (
    specId: string,
    filePath: string,
    symbolName: string | undefined,
    reason: IndexCoverageDiagnosticReason,
  ): void => {
    diagnostics.push({
      specId,
      filePath,
      ...(symbolName === undefined ? {} : { symbolName }),
      reason,
    })
  }

  const addRelation = (
    source: string,
    target: string,
    type: typeof RelationType.CoversFile | typeof RelationType.CoversSymbol,
  ): void => {
    const relation = createRelation({ source, target, type })
    relations.set(JSON.stringify([source, type, target]), relation)
  }

  for (const spec of input.specs) {
    for (const link of spec.implementation) {
      const fileIndexed = input.indexedFilePaths.has(link.file)
      if (link.symbols === undefined || link.symbols.length === 0) {
        if (fileIndexed) addRelation(spec.specId, link.file, RelationType.CoversFile)
        else addDiagnostic(spec.specId, link.file, undefined, 'FILE_NOT_INDEXED')
        continue
      }
      totalReferences += link.symbols.length
      for (const symbolName of link.symbols) {
        if (!fileIndexed) {
          addDiagnostic(spec.specId, link.file, symbolName, 'FILE_NOT_INDEXED')
          continue
        }
        const workspace = splitWorkspaceIdentity(link.file)?.workspace ?? ''
        const key = JSON.stringify([workspace, symbolName, link.file, link.file])
        let entry = requestsByKey.get(key)
        if (!entry) {
          entry = {
            request: {
              workspace,
              requested: symbolName,
              filePath: link.file,
              publicSurface: link.file,
            },
            specIds: [],
          }
          requestsByKey.set(key, entry)
        }
        entry.specIds.push(spec.specId)
      }
    }
  }

  const requests = [...requestsByKey.values()]
  const failures: { entry: CoverageRequest; result: SymbolResolutionResult }[] = []
  input.onProgress?.(0, requests.length)
  for (let offset = 0; offset < requests.length; offset += COVERAGE_REFERENCE_BATCH_SIZE) {
    const batch = requests.slice(offset, offset + COVERAGE_REFERENCE_BATCH_SIZE)
    const results = await input.resolveSymbolsBatch(batch.map(({ request }) => request))
    if (results.length !== batch.length) {
      throw new Error('Coverage resolver returned a different number of results than requests')
    }
    for (let index = 0; index < batch.length; index++) {
      const entry = batch[index]!
      const result = results[index]!
      if (result.status === 'resolved' && result.target !== null) {
        for (const specId of entry.specIds) {
          addRelation(specId, result.target.id, RelationType.CoversSymbol)
        }
      } else {
        failures.push({ entry, result })
      }
    }
    input.onProgress?.(offset + batch.length, requests.length)
  }

  const failedPaths = [...new Set(failures.map(({ entry }) => entry.request.filePath!))]
  const evidenceByKey = new Map<string, CoveragePhysicalEvidence[]>()
  for (let offset = 0; offset < failedPaths.length; offset += COVERAGE_REFERENCE_BATCH_SIZE) {
    const evidence = await input.readPhysicalEvidence(
      failedPaths.slice(offset, offset + COVERAGE_REFERENCE_BATCH_SIZE),
    )
    for (const symbol of evidence) {
      const key = JSON.stringify([symbol.filePath, symbol.name])
      const matches = evidenceByKey.get(key) ?? []
      matches.push(symbol)
      evidenceByKey.set(key, matches)
    }
  }
  for (const { entry, result } of failures) {
    const filePath = entry.request.filePath!
    const symbolName = entry.request.requested
    const matches = evidenceByKey.get(JSON.stringify([filePath, symbolName])) ?? []
    const onlyPhysical =
      matches.length > 0 && matches.every((symbol) => symbol.logicalId === undefined)
    const reason =
      result.status === 'ambiguous'
        ? 'SYMBOL_AMBIGUOUS'
        : onlyPhysical
          ? 'COVERAGE_NOT_APPLICABLE'
          : 'SYMBOL_NOT_FOUND'
    for (const specId of entry.specIds) addDiagnostic(specId, filePath, symbolName, reason)
  }

  return {
    relations: [...relations.values()].sort(
      (left, right) =>
        compareCodeUnits(left.source, right.source) ||
        compareCodeUnits(left.type, right.type) ||
        compareCodeUnits(left.target, right.target),
    ),
    diagnostics: diagnostics.sort(
      (left, right) =>
        compareCodeUnits(left.specId, right.specId) ||
        compareCodeUnits(left.filePath, right.filePath) ||
        compareCodeUnits(left.symbolName ?? '', right.symbolName ?? '') ||
        compareCodeUnits(left.reason, right.reason),
    ),
    totalReferences,
    uniqueReferences: requests.length,
  }
}
