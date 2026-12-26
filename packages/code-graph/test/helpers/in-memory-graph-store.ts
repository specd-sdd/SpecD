import {
  compareLogicalSymbols,
  compareLogicalDeclarations,
  compareDeclarationsWithinTarget,
  comparePublicBindings,
  compareLocalBindings,
  compareResolutionSteps,
  compareIndexCoverage,
  normalizeLogicalSymbol,
  normalizeLogicalDeclaration,
  normalizePublicBinding,
  normalizeLocalBinding,
} from '../../src/domain/services/reference-fact-order.js'
import { buildSymbolPreview } from '../../src/domain/services/build-symbol-preview.js'
import { type SymbolSearchHit } from '../../src/domain/value-objects/symbol-search-hit.js'
import { matchesFilePattern } from '../../src/domain/services/matches-file-pattern.js'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  GraphStore,
  type IndexWriteSession,
  type IndexWriteSessionMetadata,
  type FileSummary,
  type DocumentSummary,
  type SpecSummary,
  type SymbolSummary,
  type IncomingSymbolDependency,
  type ImpactFrontierQuery,
  type ImpactFrontierResult,
  type LocalBindingLookup,
  type LogicalDeclaration,
  type LogicalSymbolLookup,
  type PublicBindingLookup,
  type ReferenceFactsWrite,
  type StorageGenerationSnapshot,
} from '../../src/domain/ports/graph-store.js'
import { type DocumentNode } from '../../src/domain/value-objects/document-node.js'
import { type FileNode, type FileCategory } from '../../src/domain/value-objects/file-node.js'
import { resolveAdmittedCategories } from '../../src/domain/value-objects/impact-result.js'
import { type SymbolNode } from '../../src/domain/value-objects/symbol-node.js'
import { type SpecNode } from '../../src/domain/value-objects/spec-node.js'
import { type Relation } from '../../src/domain/value-objects/relation.js'
import { type SymbolQuery } from '../../src/domain/value-objects/symbol-query.js'
import { type GraphStatistics } from '../../src/domain/value-objects/graph-statistics.js'
import {
  RelationType,
  SYMBOL_DEPENDENCY_RELATION_TYPES,
} from '../../src/domain/value-objects/relation-type.js'
import { type SearchOptions } from '../../src/domain/value-objects/search-options.js'
import { BulkSessionStateError } from '../../src/domain/errors/bulk-session-state-error.js'
import { StoreNotOpenError } from '../../src/domain/errors/store-not-open-error.js'
import { GraphStoreRecreateRequiresClosedError } from '../../src/domain/errors/graph-store-recreate-requires-closed-error.js'
import { expandSearchQuery } from '../../src/domain/services/expand-search-query.js'
import { expandSymbolName } from '../../src/domain/services/expand-symbol-name.js'
import { matchesExclude } from '../../src/domain/services/matches-exclude.js'
import {
  type LocalBinding,
  type LogicalSymbol,
  type PublicBinding,
  type ResolutionStep,
} from '../../src/domain/value-objects/symbol-reference.js'
import { type IndexCoverage } from '../../src/domain/value-objects/index-session.js'
import {
  type SourceContentCandidatePage,
  type SourceContentCandidateQuery,
} from '../../src/domain/value-objects/source-search.js'
import {
  type FreshnessLatches,
  type IndexedInputObservation,
  type IndexedResourceKey,
  type MarkIndexedInputStaleInput,
  type UpdateIndexedInputObservationInput,
} from '../../src/domain/value-objects/indexed-input-freshness.js'

/**
 * Returns whether a relation type is a symbol-level dependency edge.
 * @param relationType - Relation type to inspect.
 * @returns True for CALLS, CONSTRUCTS, USES_TYPE, RETURNS, and THROWS.
 */
function isSymbolDependencyRelationType(relationType: RelationType): boolean {
  return SYMBOL_DEPENDENCY_RELATION_TYPES.some((type) => type === relationType)
}

function compareRelations(left: Relation, right: Relation): number {
  return (
    left.source.localeCompare(right.source) ||
    left.type.localeCompare(right.type) ||
    left.target.localeCompare(right.target)
  )
}

function resourceKey(resource: IndexedResourceKey): string {
  return JSON.stringify([resource.workspace, resource.resourceKind, resource.resourceId])
}

function observationKey(
  observation: Pick<
    IndexedInputObservation,
    'workspace' | 'resourceKind' | 'resourceId' | 'inputKind' | 'inputLocator'
  >,
): string {
  return JSON.stringify([
    observation.workspace,
    observation.resourceKind,
    observation.resourceId,
    observation.inputKind,
    observation.inputLocator,
  ])
}

function matchesExpectedObservation(
  observation: IndexedInputObservation,
  update: MarkIndexedInputStaleInput,
): boolean {
  return (
    observation.indexedContentHash === update.expectedIndexedContentHash &&
    observation.generation === update.expectedGeneration &&
    observation.lastObservedRevision === update.expectedRevision
  )
}

/** Returns the compatibility writer's bound staging operations. */
function sessionMethods(session: IndexWriteSession): IndexWriteSession {
  return {
    writeFiles: session.writeFiles.bind(session),
    writeDocuments: session.writeDocuments.bind(session),
    writeSymbols: session.writeSymbols.bind(session),
    writeSpecs: session.writeSpecs.bind(session),
    writeReferenceFacts: session.writeReferenceFacts.bind(session),
    writeObservations: session.writeObservations.bind(session),
    writeRelations: session.writeRelations.bind(session),
    removeFiles: session.removeFiles.bind(session),
    removeDocuments: session.removeDocuments.bind(session),
    removeSpecs: session.removeSpecs.bind(session),
    commit: session.commit.bind(session),
    rollback: session.rollback.bind(session),
  }
}

/** Returns true for implementation coverage edges. */
function isImplementationCoverage(relation: Relation): boolean {
  return relation.type === RelationType.CoversFile || relation.type === RelationType.CoversSymbol
}

export class InMemoryGraphStore extends GraphStore {
  private _isOpen = false
  private _generation = 0
  private files = new Map<string, FileNode>()
  private documents = new Map<string, DocumentNode>()
  private symbols = new Map<string, SymbolNode>()
  private specs = new Map<string, SpecNode>()
  private relations: Relation[] = []
  private logicalSymbols = new Map<string, LogicalSymbol>()
  private declarationsByLogicalSymbol = new Map<string, LogicalDeclaration[]>()
  private declarationsByPhysicalSymbol = new Map<string, LogicalDeclaration>()
  private publicBindings = new Map<string, PublicBinding>()
  private localBindings = new Map<string, LocalBinding>()
  private resolutionStepsBySource = new Map<string, ResolutionStep[]>()
  private coverageByFilePath = new Map<string, IndexCoverage>()
  private indexedInputObservations = new Map<string, IndexedInputObservation>()
  private freshnessLatches = new Map<string, boolean>()
  private _lastIndexedAt: string | undefined
  private _lastIndexedRef: string | null = null
  private _graphFingerprint: string | null = null

  /**
   * @param storagePath - Real filesystem root for lock and index staging.
   *   Graph payload stays in memory; this path must not be a sentinel like `:memory:`.
   *   Defaults to a unique directory under `os.tmpdir()`.
   */
  constructor(storagePath: string = mkdtempSync(join(tmpdir(), 'specd-inmem-graph-'))) {
    super(storagePath)
  }

  /**
   * Returns all relations of a specific type where the source matches the provided id.
   * @param relationType - The relation type to filter by.
   * @param source - The source identifier to match.
   * @returns Matching relations originating from the source.
   */
  private getRelationsBySource(relationType: RelationType, source: string): Relation[] {
    return this.relations.filter((r) => r.type === relationType && r.source === source)
  }

  /**
   * Returns all relations of a specific type where the target matches the provided id.
   * @param relationType - The relation type to filter by.
   * @param target - The target identifier to match.
   * @returns Matching relations targeting the symbol.
   */
  private getRelationsByTarget(relationType: RelationType, target: string): Relation[] {
    return this.relations.filter((r) => r.type === relationType && r.target === target)
  }

  /**
   * Returns all symbol dependency relations where the target matches the provided id.
   * @param target - The target symbol identifier to match.
   * @returns Matching dependency relations targeting the symbol.
   */
  private getSymbolDependencyRelationsByTarget(target: string): Relation[] {
    return this.relations.filter(
      (r) => isSymbolDependencyRelationType(r.type) && r.target === target,
    )
  }

  /**
   * Returns all symbol dependency relations where the source matches the provided id.
   * @param source - The source symbol identifier to match.
   * @returns Matching dependency relations originating from the source.
   */
  private getSymbolDependencyRelationsBySource(source: string): Relation[] {
    return this.relations.filter(
      (r) => isSymbolDependencyRelationType(r.type) && r.source === source,
    )
  }

  private ensureOpen(): void {
    if (!this._isOpen) {
      throw new StoreNotOpenError()
    }
  }

  async open(): Promise<void> {
    this._isOpen = true
  }

  async close(): Promise<void> {
    this._isOpen = false
  }

  async upsertFile(file: FileNode, symbols: SymbolNode[], relations: Relation[]): Promise<void> {
    this.ensureOpen()
    await this.removeFile(file.path)
    this.files.set(file.path, file)
    for (const symbol of symbols) {
      this.symbols.set(symbol.id, symbol)
    }
    this.relations.push(...relations)
    this._lastIndexedAt = new Date().toISOString()
  }

  async removeFile(filePath: string): Promise<void> {
    this.ensureOpen()
    this.files.delete(filePath)

    const symbolIds = new Set<string>()
    for (const [id, symbol] of this.symbols) {
      if (symbol.filePath === filePath) {
        symbolIds.add(id)
        this.symbols.delete(id)
      }
    }

    this.relations = this.relations.filter(
      (r) =>
        r.source !== filePath &&
        r.target !== filePath &&
        !symbolIds.has(r.source) &&
        !symbolIds.has(r.target),
    )
  }

  async upsertDocument(document: DocumentNode): Promise<void> {
    this.ensureOpen()
    this.documents.set(document.path, document)
    this._lastIndexedAt = new Date().toISOString()
  }

  async removeDocument(documentPath: string): Promise<void> {
    this.ensureOpen()
    this.documents.delete(documentPath)
  }

  async addRelations(relations: Relation[]): Promise<void> {
    this.ensureOpen()
    this.relations.push(...relations.filter((relation) => !this.isPhysicalCoverageTarget(relation)))
  }

  /**
   * Mirrors persistent stores: symbol coverage targets logical symbols only.
   * @param relation - Candidate relation.
   * @returns True when the relation covers a physical declaration symbol.
   */
  private isPhysicalCoverageTarget(relation: Relation): boolean {
    return relation.type === RelationType.CoversSymbol && this.symbols.has(relation.target)
  }

  async bulkLoad(data: {
    files: FileNode[]
    documents?: DocumentNode[]
    symbols: SymbolNode[]
    specs: SpecNode[]
    relations: Relation[]
    onProgress?: (step: string) => void
    vcsRef?: string
    graphFingerprint?: string
    observations?: readonly IndexedInputObservation[]
    indexedWorkspaces?: readonly string[]
    clearGraphStaleLatch?: boolean
    rebuildSearchIndexes?: boolean
  }): Promise<void> {
    this.ensureOpen()
    for (const f of data.files) this.files.set(f.path, f)
    for (const d of data.documents ?? []) this.documents.set(d.path, d)
    for (const s of data.symbols) this.symbols.set(s.id, s)
    for (const sp of data.specs) this.specs.set(sp.specId, sp)
    this.relations.push(
      ...data.relations.filter((relation) => !this.isPhysicalCoverageTarget(relation)),
    )
    this._lastIndexedAt = new Date().toISOString()
    if (data.vcsRef !== undefined) {
      this._lastIndexedRef = data.vcsRef
    }
    if (data.graphFingerprint !== undefined) {
      this._graphFingerprint = data.graphFingerprint
    }
    if (data.observations !== undefined) {
      for (const workspace of new Set(data.indexedWorkspaces ?? [])) {
        for (const [key, observation] of this.indexedInputObservations) {
          if (observation.workspace === workspace) this.indexedInputObservations.delete(key)
        }
        this.freshnessLatches.set(workspace, false)
      }
      if (data.clearGraphStaleLatch === true) this.freshnessLatches.set('__graph__', false)
      for (const observation of data.observations) {
        this.indexedInputObservations.set(observationKey(observation), observation)
      }
    }
  }

  /** Creates a shadow generation and publishes only after all staged operations succeed. */
  override beginBulkIndexSession(metadata: IndexWriteSessionMetadata = {}): IndexWriteSession {
    this.ensureOpen()
    const shadow = new InMemoryGraphStore(this.storagePath)
    shadow._isOpen = true
    shadow.copyGraphStateFrom(this)
    // Preserve failure-injection overrides and spies used by indexer tests while
    // invoking them on the shadow state rather than mutating the committed state.
    shadow.bulkLoad = this.bulkLoad
    shadow.replaceReferenceFacts = this.replaceReferenceFacts
    const session = GraphStore.prototype.beginBulkIndexSession.call(shadow, metadata)
    const scoped = new Set<string>()
    const updatedSpecs = new Set<string>()
    const removedSpecs = new Set<string>()
    const stagedCoverage: Relation[] = []
    let scopedMode = false
    let finished = false
    const assertActive = (): void => {
      if (finished) throw new BulkSessionStateError('Bulk index session is already finished')
    }
    return {
      ...sessionMethods(session),
      replaceSpecCoverage: async (specIds) => {
        assertActive()
        scopedMode = true
        for (const id of specIds) scoped.add(id)
      },
      writeSpecs: async (specs) => {
        assertActive()
        await session.writeSpecs(specs)
        for (const spec of specs) updatedSpecs.add(spec.specId)
      },
      removeSpecs: async (ids) => {
        assertActive()
        await session.removeSpecs(ids)
        for (const id of ids) removedSpecs.add(id)
      },
      writeRelations: async (relations) => {
        assertActive()
        await session.writeRelations(relations)
        stagedCoverage.push(...relations.filter(isImplementationCoverage))
      },
      commit: async () => {
        assertActive()
        finished = true
        const retainedCoverage =
          scopedMode && metadata.replaceCodeGraph !== true
            ? shadow.relations.filter(
                (relation) =>
                  isImplementationCoverage(relation) &&
                  !scoped.has(relation.source) &&
                  !removedSpecs.has(relation.source),
              )
            : []
        if (scopedMode) {
          shadow.relations = shadow.relations.filter(
            (relation) =>
              !isImplementationCoverage(relation) &&
              !(relation.type === RelationType.DependsOn && updatedSpecs.has(relation.source)),
          )
        }
        await session.commit()
        if (scopedMode) {
          const validCoverage = [...retainedCoverage, ...stagedCoverage].filter(
            (relation) =>
              shadow.specs.has(relation.source) &&
              (relation.type === RelationType.CoversFile
                ? shadow.files.has(relation.target)
                : shadow.logicalSymbols.has(relation.target)),
          )
          const unique = new Map(
            validCoverage.map((relation) => [
              JSON.stringify([relation.source, relation.target, relation.type]),
              relation,
            ]),
          )
          shadow.relations = [
            ...shadow.relations.filter((relation) => !isImplementationCoverage(relation)),
            ...unique.values(),
          ]
        }
        this.ensureOpen()
        this.copyGraphStateFrom(shadow)
      },
      rollback: async () => {
        assertActive()
        finished = true
        await session.rollback()
      },
    }
  }

  /** Copies mutable generation containers without sharing their map/array state. */
  private copyGraphStateFrom(source: InMemoryGraphStore): void {
    this.files = new Map(source.files)
    this.documents = new Map(source.documents)
    this.symbols = new Map(source.symbols)
    this.specs = new Map(source.specs)
    this.relations = [...source.relations]
    this.logicalSymbols = new Map(source.logicalSymbols)
    this.declarationsByLogicalSymbol = new Map(source.declarationsByLogicalSymbol)
    this.declarationsByPhysicalSymbol = new Map(source.declarationsByPhysicalSymbol)
    this.publicBindings = new Map(source.publicBindings)
    this.localBindings = new Map(source.localBindings)
    this.resolutionStepsBySource = new Map(source.resolutionStepsBySource)
    this.coverageByFilePath = new Map(source.coverageByFilePath)
    this.indexedInputObservations = new Map(source.indexedInputObservations)
    this.freshnessLatches = new Map(source.freshnessLatches)
    this._lastIndexedAt = source._lastIndexedAt
    this._lastIndexedRef = source._lastIndexedRef
    this._graphFingerprint = source._graphFingerprint
  }

  async getIndexedInputObservations(
    resources: readonly IndexedResourceKey[],
  ): Promise<readonly IndexedInputObservation[]> {
    this.ensureOpen()
    const keys = new Set(resources.map(resourceKey))
    return [...this.indexedInputObservations.values()]
      .filter((observation) => keys.has(resourceKey(observation)))
      .sort((left, right) => observationKey(left).localeCompare(observationKey(right)))
  }

  async markIndexedInputsStale(updates: readonly MarkIndexedInputStaleInput[]): Promise<void> {
    this.ensureOpen()
    for (const update of updates) {
      const key = observationKey(update)
      const current = this.indexedInputObservations.get(key)
      if (current === undefined || !matchesExpectedObservation(current, update)) continue
      this.indexedInputObservations.set(key, { ...current, stale: true })
    }
  }

  async updateIndexedInputObservations(
    updates: readonly UpdateIndexedInputObservationInput[],
  ): Promise<void> {
    this.ensureOpen()
    for (const update of updates) {
      const key = observationKey(update)
      const current = this.indexedInputObservations.get(key)
      if (current === undefined || current.stale || !matchesExpectedObservation(current, update)) {
        continue
      }
      this.indexedInputObservations.set(key, {
        ...current,
        lastObservedMtime: update.lastObservedMtime,
        lastObservedSize: update.lastObservedSize,
      })
    }
  }

  async getFreshnessLatches(workspaces: readonly string[]): Promise<FreshnessLatches> {
    this.ensureOpen()
    return {
      graph: this.freshnessLatches.get('__graph__') ?? false,
      workspaces: Object.fromEntries(
        workspaces.map((workspace) => [workspace, this.freshnessLatches.get(workspace) ?? false]),
      ),
    }
  }

  async markWorkspacesAndGraphStaleSinceLastIndex(workspaces: readonly string[]): Promise<void> {
    this.ensureOpen()
    this.freshnessLatches.set('__graph__', true)
    for (const workspace of new Set(workspaces)) this.freshnessLatches.set(workspace, true)
  }

  async replaceReferenceFacts(facts: ReferenceFactsWrite): Promise<void> {
    this.ensureOpen()
    this.relations = this.relations.filter(
      (relation) =>
        relation.type !== RelationType.CoversFile && relation.type !== RelationType.CoversSymbol,
    )

    const logicalSymbols = new Map(
      facts.logicalSymbols.map((symbol) => [symbol.id, normalizeLogicalSymbol(symbol)]),
    )
    const declarationsByLogicalSymbol = new Map<string, LogicalDeclaration[]>()
    const declarationsByPhysicalSymbol = new Map<string, LogicalDeclaration>()
    for (const rawDeclaration of facts.declarations) {
      const declaration = normalizeLogicalDeclaration(rawDeclaration)
      const existing = declarationsByLogicalSymbol.get(declaration.logicalSymbolId) ?? []
      existing.push(declaration)
      declarationsByLogicalSymbol.set(declaration.logicalSymbolId, existing)
      const previous = declarationsByPhysicalSymbol.get(declaration.declaration.symbolId)
      if (previous === undefined || compareLogicalDeclarations(declaration, previous) < 0) {
        declarationsByPhysicalSymbol.set(declaration.declaration.symbolId, declaration)
      }
    }
    const resolutionStepsBySource = new Map<string, ResolutionStep[]>()
    for (const step of facts.steps) {
      const existing = resolutionStepsBySource.get(step.fromId) ?? []
      existing.push(step)
      resolutionStepsBySource.set(step.fromId, existing)
    }

    this.logicalSymbols = logicalSymbols
    this.declarationsByLogicalSymbol = declarationsByLogicalSymbol
    this.declarationsByPhysicalSymbol = declarationsByPhysicalSymbol
    this.publicBindings = new Map(
      facts.publicBindings.map((binding) => [binding.id, normalizePublicBinding(binding)]),
    )
    this.localBindings = new Map(
      facts.localBindings.map((binding) => [binding.id, normalizeLocalBinding(binding)]),
    )
    this.resolutionStepsBySource = resolutionStepsBySource
    this.coverageByFilePath = new Map(
      facts.coverage.map((coverage) => [coverage.filePath, coverage]),
    )
  }

  /**
   * Returns every stored relation in deterministic order, for semantic-state comparisons in tests.
   * @returns Stored relations.
   */
  allRelationsForTest(): Relation[] {
    return [...this.relations].sort(compareRelations)
  }

  async getAllReferenceFacts(): Promise<ReferenceFactsWrite> {
    this.ensureOpen()
    return {
      logicalSymbols: [...this.logicalSymbols.values()].sort(compareLogicalSymbols),
      declarations: [...this.declarationsByLogicalSymbol.values()]
        .flat()
        .sort(compareLogicalDeclarations),
      publicBindings: [...this.publicBindings.values()].sort(comparePublicBindings),
      localBindings: [...this.localBindings.values()].sort(compareLocalBindings),
      steps: [...this.resolutionStepsBySource.values()].flat().sort(compareResolutionSteps),
      coverage: await this.getAllIndexCoverage(),
    }
  }

  async findLogicalSymbols(lookups: readonly LogicalSymbolLookup[]): Promise<LogicalSymbol[]> {
    this.ensureOpen()
    return [...this.logicalSymbols.values()]
      .filter((symbol) => lookups.some((lookup) => matchesLogicalSymbolLookup(symbol, lookup)))
      .sort(compareLogicalSymbols)
  }

  async findLogicalSymbolsByIds(ids: readonly string[]): Promise<LogicalSymbol[]> {
    this.ensureOpen()
    return [...new Set(ids)]
      .map((id) => this.logicalSymbols.get(id))
      .filter((symbol): symbol is LogicalSymbol => symbol !== undefined)
      .sort(compareLogicalSymbols)
  }

  async findLogicalSymbolsByQualifiedNames(
    qualifiedNames: readonly string[],
  ): Promise<LogicalSymbol[]> {
    this.ensureOpen()
    const names = new Set(qualifiedNames)
    return [...this.logicalSymbols.values()]
      .flatMap((symbol) => {
        const spelling = symbol.qualifiedName
        if (spelling === undefined || !names.has(spelling)) return []
        return [symbol.qualifiedName === spelling ? symbol : { ...symbol, qualifiedName: spelling }]
      })
      .sort(compareLogicalSymbols)
  }

  async findDeclarations(logicalSymbolIds: readonly string[]): Promise<LogicalDeclaration[]> {
    this.ensureOpen()
    const results: LogicalDeclaration[] = []
    const seen = new Set<string>()
    for (const logicalSymbolId of logicalSymbolIds) {
      if (seen.has(logicalSymbolId)) continue
      seen.add(logicalSymbolId)
      const declarations = (this.declarationsByLogicalSymbol.get(logicalSymbolId) ?? []).slice()
      declarations.sort(compareDeclarationsWithinTarget)
      results.push(...declarations)
    }
    return results
  }

  async findLogicalDeclarationsByDeclarationIds(
    declarationSymbolIds: readonly string[],
  ): Promise<LogicalDeclaration[]> {
    this.ensureOpen()
    const results: LogicalDeclaration[] = []
    const seen = new Set<string>()
    for (const declarationSymbolId of declarationSymbolIds) {
      if (seen.has(declarationSymbolId)) continue
      seen.add(declarationSymbolId)
      const declaration = this.declarationsByPhysicalSymbol.get(declarationSymbolId)
      if (declaration !== undefined) {
        results.push(declaration)
      }
    }
    return results
  }

  async findPublicBindings(lookups: readonly PublicBindingLookup[]): Promise<PublicBinding[]> {
    this.ensureOpen()
    return [...this.publicBindings.values()]
      .filter((binding) => lookups.some((lookup) => matchesPublicBindingLookup(binding, lookup)))
      .sort(comparePublicBindings)
  }

  async findPublicBindingsByExportedNames(
    exportedNames: readonly string[],
  ): Promise<PublicBinding[]> {
    this.ensureOpen()
    const names = new Set(exportedNames)
    return [...this.publicBindings.values()]
      .filter((binding) => names.has(binding.exportedName))
      .sort(comparePublicBindings)
  }

  async findLocalBindings(lookups: readonly LocalBindingLookup[]): Promise<LocalBinding[]> {
    this.ensureOpen()
    return [...this.localBindings.values()]
      .filter((binding) => lookups.some((lookup) => matchesLocalBindingLookup(binding, lookup)))
      .sort(compareLocalBindings)
  }

  async findResolutionSteps(fromIds: readonly string[]): Promise<ResolutionStep[]> {
    this.ensureOpen()
    const results: ResolutionStep[] = []
    for (const fromId of new Set(fromIds)) {
      results.push(...(this.resolutionStepsBySource.get(fromId) ?? []))
    }
    return results.sort(compareResolutionSteps)
  }

  async findIndexCoverage(filePaths: readonly string[]): Promise<IndexCoverage[]> {
    this.ensureOpen()
    return [...new Set(filePaths)]
      .map((filePath) => this.coverageByFilePath.get(filePath))
      .filter((coverage): coverage is IndexCoverage => coverage !== undefined)
      .sort(compareIndexCoverage)
  }

  async getAllIndexCoverage(): Promise<IndexCoverage[]> {
    this.ensureOpen()
    return [...this.coverageByFilePath.values()].sort(compareIndexCoverage)
  }

  async upsertSpec(spec: SpecNode, relations: Relation[]): Promise<void> {
    this.ensureOpen()
    this.relations = this.relations.filter(
      (relation) => relation.source !== spec.specId || relation.type !== RelationType.DependsOn,
    )
    this.specs.set(spec.specId, spec)
    this.relations.push(...relations)
  }

  async removeSpec(specId: string): Promise<void> {
    this.ensureOpen()
    this.specs.delete(specId)
    this.relations = this.relations.filter(
      (r) =>
        !(
          (r.type === RelationType.DependsOn && (r.source === specId || r.target === specId)) ||
          ((r.type === RelationType.CoversFile || r.type === RelationType.CoversSymbol) &&
            r.source === specId)
        ),
    )
  }

  async removeSpecs(specIds: readonly string[]): Promise<void> {
    this.ensureOpen()
    const ids = new Set(specIds)
    for (const specId of ids) {
      this.specs.delete(specId)
    }
    this.relations = this.relations.filter(
      (r) =>
        !(
          (r.type === RelationType.DependsOn && (ids.has(r.source) || ids.has(r.target))) ||
          ((r.type === RelationType.CoversFile || r.type === RelationType.CoversSymbol) &&
            ids.has(r.source))
        ),
    )
  }

  async getFile(path: string): Promise<FileNode | undefined> {
    this.ensureOpen()
    return this.files.get(path)
  }

  async getDocument(path: string): Promise<DocumentNode | undefined> {
    this.ensureOpen()
    return this.documents.get(path)
  }

  async findFilesByProjectRelativePath(projectRelativePath: string): Promise<FileNode[]> {
    this.ensureOpen()
    const results: FileNode[] = []
    for (const file of this.files.values()) {
      if (file.projectRelativePath === projectRelativePath) {
        results.push(file)
      }
    }
    return results
  }

  async findDocumentsByProjectRelativePath(projectRelativePath: string): Promise<DocumentNode[]> {
    this.ensureOpen()
    const results: DocumentNode[] = []
    for (const document of this.documents.values()) {
      if (document.projectRelativePath === projectRelativePath) {
        results.push(document)
      }
    }
    return results
  }

  async getSymbol(id: string): Promise<SymbolNode | undefined> {
    this.ensureOpen()
    return this.symbols.get(id)
  }

  async getSymbolsByIds(symbolIds: readonly string[]): Promise<SymbolNode[]> {
    this.ensureOpen()
    const results: SymbolNode[] = []
    for (const symbolId of new Set(symbolIds)) {
      const symbol = this.symbols.get(symbolId)
      if (symbol !== undefined) results.push(symbol)
    }
    return results
  }

  /**
   * Selects one filtered, deterministic impact frontier from the in-memory graph.
   *
   * This test-double implementation mirrors the graph-store contract in memory:
   * relation admission is constrained by the neighboring resource, while result
   * types control only which admitted resource rows are materialized.
   * @param input - The current traversal frontier and optional impact filter.
   * @returns Admitted relations and the requested, hydrated neighboring resources.
   */
  async queryImpactFrontier(input: ImpactFrontierQuery): Promise<ImpactFrontierResult> {
    this.ensureOpen()
    if (input.frontier.length === 0 || input.relationTypes.length === 0) {
      return { relations: [], symbols: [], files: [], specs: [] }
    }

    const frontier = new Set(input.frontier)
    const relationTypes = new Set(input.relationTypes)
    const admittedRelations = new Map<string, Relation>()
    const neighboringIds = new Set<string>()
    const omittedTestFiles = new Set<string>()
    const omittedIgnoredFiles = new Set<string>()

    for (const relation of this.relations) {
      if (!relationTypes.has(relation.type)) continue

      const neighbors: string[] = []
      if (
        (input.direction === 'upstream' || input.direction === 'both') &&
        frontier.has(relation.target)
      ) {
        neighbors.push(relation.source)
      }
      if (
        (input.direction === 'downstream' || input.direction === 'both') &&
        frontier.has(relation.source)
      ) {
        neighbors.push(relation.target)
      }

      // Downstream spec -> symbol coverage targets logical symbols; expose their declarations.
      const expandsLogicalCoverage =
        input.resource === 'symbol' &&
        input.direction === 'downstream' &&
        relation.type === RelationType.CoversSymbol

      for (const neighbor of neighbors) {
        if (expandsLogicalCoverage) {
          for (const declaration of this.declarationsByLogicalSymbol.get(neighbor) ?? []) {
            const declarationId = declaration.declaration.symbolId
            const declarationEvaluation = this.evaluateImpactResource(input, declarationId)
            if (declarationEvaluation.status === 'admitted') {
              const expanded = { ...relation, target: declarationId }
              admittedRelations.set(
                `${expanded.source}\u0000${expanded.type}\u0000${expanded.target}`,
                expanded,
              )
              neighboringIds.add(declarationId)
            }
          }
          continue
        }
        const evaluation = this.evaluateImpactResource(input, neighbor)
        if (evaluation.status === 'admitted') {
          admittedRelations.set(
            `${relation.source}\u0000${relation.type}\u0000${relation.target}`,
            relation,
          )
          neighboringIds.add(neighbor)
        } else if (evaluation.status === 'omitted-by-category') {
          if (evaluation.category === 'test') {
            omittedTestFiles.add(evaluation.filePath)
          } else if (evaluation.category === 'ignored') {
            omittedIgnoredFiles.add(evaluation.filePath)
          }
        }
      }
    }

    const types = input.filter?.types
    const materializes = (type: 'files' | 'symbols' | 'specs'): boolean =>
      types === undefined || types.length === 0 || types.includes(type)

    const result: ImpactFrontierResult = {
      relations: [...admittedRelations.values()].sort(compareRelations),
      symbols: materializes('symbols')
        ? [...neighboringIds]
            .map((id) => this.symbols.get(id))
            .filter((symbol): symbol is SymbolNode => symbol !== undefined)
            .sort((left, right) => left.id.localeCompare(right.id))
        : [],
      files: materializes('files')
        ? [...neighboringIds]
            .map((id) => this.files.get(id))
            .filter((file): file is FileNode => file !== undefined)
            .sort((left, right) => left.path.localeCompare(right.path))
        : [],
      specs: materializes('specs')
        ? [...neighboringIds]
            .map((id) => this.specs.get(id))
            .filter((spec): spec is SpecNode => spec !== undefined)
            .sort((left, right) => left.specId.localeCompare(right.specId))
        : [],
    }

    if (omittedTestFiles.size > 0 || omittedIgnoredFiles.size > 0) {
      return {
        ...result,
        omittedCounts: {
          tests: omittedTestFiles.size,
          ignored: omittedIgnoredFiles.size,
        },
        omittedFiles: {
          tests: [...omittedTestFiles].sort(),
          ignored: [...omittedIgnoredFiles].sort(),
        },
      }
    }

    return result
  }

  /**
   * Evaluates whether one neighboring identifier satisfies the filter predicates.
   * Distinguishes category omissions from workspace/kind rejections.
   */
  private evaluateImpactResource(
    input: ImpactFrontierQuery,
    id: string,
  ):
    | { status: 'admitted' }
    | { status: 'rejected' }
    | { status: 'omitted-by-category'; filePath: string; category: FileCategory } {
    const filter = input.filter
    const admittedCategories = resolveAdmittedCategories(filter)
    let workspace: string | undefined
    let filePath: string | undefined
    let category: FileCategory | undefined

    if (input.resource === 'symbol') {
      const symbol = this.symbols.get(id)
      if (symbol === undefined) return { status: 'rejected' }
      if (
        filter?.kinds !== undefined &&
        filter.kinds.length > 0 &&
        !filter.kinds.includes(symbol.kind)
      ) {
        return { status: 'rejected' }
      }
      const file = this.files.get(symbol.filePath)
      workspace = file?.workspace
      filePath = symbol.filePath
      category = file?.category ?? 'source'
    } else if (input.resource === 'file') {
      const file = this.files.get(id)
      if (file === undefined) return { status: 'rejected' }
      workspace = file.workspace
      filePath = file.path
      category = file.category ?? 'source'
    } else {
      const spec = this.specs.get(id)
      if (spec === undefined) return { status: 'rejected' }
      workspace = spec.workspace
    }

    const excluded = new Set(filter?.excludeWorkspaces ?? [])
    if (workspace !== undefined && excluded.has(workspace)) return { status: 'rejected' }

    const included = filter?.workspaces
    if (
      included !== undefined &&
      included.length > 0 &&
      (workspace === undefined || !included.includes(workspace))
    ) {
      return { status: 'rejected' }
    }

    if (
      category !== undefined &&
      filePath !== undefined &&
      !admittedCategories.includes(category)
    ) {
      return { status: 'omitted-by-category', filePath, category }
    }

    return { status: 'admitted' }
  }

  /**
   * Checks whether one neighboring identifier belongs to the requested resource
   * category and satisfies the filter predicates that admit traversal.
   * @param input - The frontier request carrying category and filter constraints.
   * @param id - Canonical neighboring resource identifier.
   * @returns Whether the resource admits its relation into the frontier result.
   */
  private matchesImpactResource(input: ImpactFrontierQuery, id: string): boolean {
    return this.evaluateImpactResource(input, id).status === 'admitted'
  }

  async getIncomingSymbolRelations(
    symbolIds: readonly string[],
    relationTypes: readonly RelationType[],
  ): Promise<Relation[]> {
    this.ensureOpen()
    if (symbolIds.length === 0 || relationTypes.length === 0) return []
    const targets = new Set(symbolIds)
    const types = new Set(relationTypes)
    return this.relations
      .filter((relation) => targets.has(relation.target) && types.has(relation.type))
      .sort(compareRelations)
  }

  async getOutgoingSymbolRelations(
    symbolIds: readonly string[],
    relationTypes: readonly RelationType[],
  ): Promise<Relation[]> {
    this.ensureOpen()
    if (symbolIds.length === 0 || relationTypes.length === 0) return []
    const sources = new Set(symbolIds)
    const types = new Set(relationTypes)
    return this.relations
      .filter((relation) => sources.has(relation.source) && types.has(relation.type))
      .sort(compareRelations)
  }

  async getSpec(specId: string): Promise<SpecNode | undefined> {
    this.ensureOpen()
    return this.specs.get(specId)
  }

  async getFilesByPaths(paths: readonly string[]): Promise<FileNode[]> {
    this.ensureOpen()
    const results: FileNode[] = []
    for (const path of new Set(paths)) {
      const file = this.files.get(path)
      if (file !== undefined) results.push(file)
    }
    return results
  }

  async getFileSummariesByPaths(paths: readonly string[]): Promise<FileSummary[]> {
    this.ensureOpen()
    const results: FileSummary[] = []
    for (const path of new Set(paths)) {
      const file = this.files.get(path)
      if (file === undefined) continue
      results.push({
        path: file.path,
        projectRelativePath: file.projectRelativePath,
        language: file.language,
        contentHash: file.contentHash,
        workspace: file.workspace,
        category: file.category,
        ...(file.namespace !== undefined ? { namespace: file.namespace } : {}),
        ...(file.namespaceSeparator !== undefined
          ? { namespaceSeparator: file.namespaceSeparator }
          : {}),
      })
    }
    return results
  }

  async getDocumentsByPaths(paths: readonly string[]): Promise<DocumentNode[]> {
    this.ensureOpen()
    const results: DocumentNode[] = []
    for (const path of new Set(paths)) {
      const document = this.documents.get(path)
      if (document !== undefined) results.push(document)
    }
    return results
  }

  async getSpecsByIds(specIds: readonly string[]): Promise<SpecNode[]> {
    this.ensureOpen()
    const results: SpecNode[] = []
    for (const specId of new Set(specIds)) {
      const spec = this.specs.get(specId)
      if (spec !== undefined) results.push(spec)
    }
    return results
  }

  async getCallers(symbolId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getSymbolDependencyRelationsByTarget(symbolId)
  }

  async getCallees(symbolId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getSymbolDependencyRelationsBySource(symbolId)
  }

  async getImporters(filePath: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsByTarget(RelationType.Imports, filePath)
  }

  async getImportees(filePath: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsBySource(RelationType.Imports, filePath)
  }

  async findDirectlyAffectedFiles(filePaths: readonly string[]): Promise<string[]> {
    this.ensureOpen()
    const targets = new Set(filePaths)
    const targetSymbolIds = new Set(
      [...this.symbols.values()]
        .filter((symbol) => targets.has(symbol.filePath))
        .map((symbol) => symbol.id),
    )
    const affected = new Set<string>()
    for (const relation of this.relations) {
      if (relation.type === RelationType.Imports && targets.has(relation.target)) {
        affected.add(relation.source)
        continue
      }
      if (!targetSymbolIds.has(relation.target)) continue
      const source = this.symbols.get(relation.source)
      if (source !== undefined) affected.add(source.filePath)
    }
    return [...affected].sort()
  }

  async getExtenders(symbolId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsByTarget(RelationType.Extends, symbolId)
  }

  async getExtendedTargets(symbolId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsBySource(RelationType.Extends, symbolId)
  }

  async getImplementors(symbolId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsByTarget(RelationType.Implements, symbolId)
  }

  async getImplementedTargets(symbolId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsBySource(RelationType.Implements, symbolId)
  }

  async getOverriders(symbolId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsByTarget(RelationType.Overrides, symbolId)
  }

  async getOverriddenTargets(symbolId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsBySource(RelationType.Overrides, symbolId)
  }

  async getExportedSymbols(filePath: string): Promise<SymbolNode[]> {
    this.ensureOpen()
    const exportRels = this.relations.filter(
      (r) => r.type === RelationType.Exports && r.source === filePath,
    )
    const exportedIds = new Set(exportRels.map((r) => r.target))
    return [...this.symbols.values()].filter((s) => exportedIds.has(s.id))
  }

  async getSpecDependencies(specId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsBySource(RelationType.DependsOn, specId)
  }

  async getSpecDependents(specId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsByTarget(RelationType.DependsOn, specId)
  }

  async getCoveredFiles(specId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsBySource(RelationType.CoversFile, specId)
  }

  async getCoveringSpecsForFile(filePath: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsByTarget(RelationType.CoversFile, filePath)
  }

  async getCoveringSpecsForFiles(filePaths: readonly string[]): Promise<Relation[]> {
    this.ensureOpen()
    if (filePaths.length === 0) return []
    const targets = new Set(filePaths)
    return this.relations
      .filter(
        (relation) => relation.type === RelationType.CoversFile && targets.has(relation.target),
      )
      .sort(compareRelations)
  }

  async getCoveredSymbols(specId: string): Promise<Relation[]> {
    this.ensureOpen()
    return this.getRelationsBySource(RelationType.CoversSymbol, specId)
  }

  async getCoveringSpecsForSymbol(symbolId: string): Promise<Relation[]> {
    this.ensureOpen()
    if (this.logicalSymbols.size > 0 && !this.logicalSymbols.has(symbolId)) return []
    return this.getRelationsByTarget(RelationType.CoversSymbol, symbolId)
  }

  async getCoveringSpecsForSymbols(symbolIds: readonly string[]): Promise<Relation[]> {
    this.ensureOpen()
    if (symbolIds.length === 0) return []
    const targets =
      this.logicalSymbols.size > 0
        ? new Set(symbolIds.filter((id) => this.logicalSymbols.has(id)))
        : new Set(symbolIds)
    if (targets.size === 0) return []
    return this.relations
      .filter(
        (relation) => relation.type === RelationType.CoversSymbol && targets.has(relation.target),
      )
      .sort(compareRelations)
  }

  async findSymbols(query: SymbolQuery): Promise<SymbolNode[]> {
    this.ensureOpen()
    let results = [...this.symbols.values()]
    const ci = query.caseSensitive !== true

    if (query.kind !== undefined) {
      results = results.filter((s) => s.kind === query.kind)
    }

    if (query.filePath !== undefined) {
      if (query.filePath.includes('*')) {
        const pattern = new RegExp(
          '^' + query.filePath.replaceAll('.', '\\.').replaceAll('*', '.*') + '$',
        )
        results = results.filter((s) => pattern.test(s.filePath))
      } else {
        results = results.filter((s) => s.filePath === query.filePath)
      }
    }

    if (query.filePaths !== undefined && query.filePaths.length > 0) {
      const paths = new Set(query.filePaths)
      results = results.filter((s) => paths.has(s.filePath))
    }

    if (query.parentSymbolId !== undefined) {
      results = results.filter((s) => s.parentId === query.parentSymbolId)
    }

    if (query.name !== undefined) {
      if (query.name.includes('*')) {
        const flags = ci ? 'i' : ''
        const pattern = new RegExp(
          '^' + query.name.replaceAll('.', '\\.').replaceAll('*', '.*') + '$',
          flags,
        )
        results = results.filter((s) => pattern.test(s.name))
      } else if (ci) {
        const lower = query.name.toLowerCase()
        results = results.filter((s) => s.name.toLowerCase() === lower)
      } else {
        results = results.filter((s) => s.name === query.name)
      }
    }

    if (query.comment !== undefined) {
      if (ci) {
        const lower = query.comment.toLowerCase()
        results = results.filter(
          (s) => s.comment !== undefined && s.comment.toLowerCase().includes(lower),
        )
      } else {
        results = results.filter(
          (s) => s.comment !== undefined && s.comment.includes(query.comment!),
        )
      }
    }

    if (query.categories !== undefined && query.categories.length > 0) {
      const cats = new Set(query.categories)
      results = results.filter((s) => {
        const file = this.files.get(s.filePath)
        const cat = file?.category ?? 'source'
        return cats.has(cat)
      })
    }

    if (query.filePath !== undefined && !query.filePath.includes('*')) {
      results.sort(
        (left, right) =>
          left.line - right.line || left.column - right.column || left.id.localeCompare(right.id),
      )
    }

    return results
  }

  async findSymbolSummaries(query: SymbolQuery): Promise<SymbolSummary[]> {
    const full = await this.findSymbols(query)
    return full.map((sym) => ({
      id: sym.id,
      name: sym.name,
      kind: sym.kind,
      filePath: sym.filePath,
      ...(sym.parentId !== undefined ? { parentId: sym.parentId } : {}),
      line: sym.line,
      column: sym.column,
      endLine: sym.endLine,
      endColumn: sym.endColumn,
      ...(sym.returnPrincipalLogicalId !== undefined
        ? { returnPrincipalLogicalId: sym.returnPrincipalLogicalId }
        : {}),
      ...(sym.returnPrincipalRequiresUnwrap !== undefined
        ? { returnPrincipalRequiresUnwrap: sym.returnPrincipalRequiresUnwrap }
        : {}),
    }))
  }

  async getStatistics(): Promise<GraphStatistics> {
    this.ensureOpen()
    const relationCounts = {} as Record<string, number>
    for (const type of Object.values(RelationType)) {
      relationCounts[type] = this.relations.filter((r) => r.type === type).length
    }

    const languages = [...new Set([...this.files.values()].map((f) => f.language))]

    return {
      fileCount: this.files.size,
      documentCount: this.documents.size,
      symbolCount: this.symbols.size,
      specCount: this.specs.size,
      relationCounts: relationCounts as Record<
        (typeof RelationType)[keyof typeof RelationType],
        number
      >,
      languages,
      lastIndexedAt: this._lastIndexedAt,
      lastIndexedRef: this._lastIndexedRef,
      graphFingerprint: this._graphFingerprint,
    }
  }

  async getAllFiles(): Promise<FileNode[]> {
    this.ensureOpen()
    return [...this.files.values()]
  }

  async getAllFileSummaries(): Promise<FileSummary[]> {
    this.ensureOpen()
    return [...this.files.values()].map((file) => ({
      path: file.path,
      projectRelativePath: file.projectRelativePath,
      language: file.language,
      contentHash: file.contentHash,
      workspace: file.workspace,
      category: file.category,
      ...(file.namespace !== undefined ? { namespace: file.namespace } : {}),
      ...(file.namespaceSeparator !== undefined
        ? { namespaceSeparator: file.namespaceSeparator }
        : {}),
    }))
  }

  async getAllDocuments(): Promise<DocumentNode[]> {
    this.ensureOpen()
    return [...this.documents.values()]
  }

  async getAllDocumentSummaries(): Promise<DocumentSummary[]> {
    this.ensureOpen()
    return [...this.documents.values()].map((doc) => ({
      path: doc.path,
      projectRelativePath: doc.projectRelativePath,
      contentHash: doc.contentHash,
      workspace: doc.workspace,
    }))
  }

  async getAllSpecs(): Promise<SpecNode[]> {
    this.ensureOpen()
    return [...this.specs.values()]
  }

  async getAllSpecSummaries(): Promise<SpecSummary[]> {
    this.ensureOpen()
    return [...this.specs.values()].map((spec) => ({
      specId: spec.specId,
      path: spec.path,
      title: spec.title,
      contentHash: spec.contentHash,
      workspace: spec.workspace,
    }))
  }

  async searchSymbols(options: SearchOptions): Promise<SymbolSearchHit[]> {
    this.ensureOpen()
    const query = expandSearchQuery(options.query)
    const results: SymbolSearchHit[] = []
    for (const sym of this.symbols.values()) {
      const text = `${expandSymbolName(sym.name)} ${sym.comment ?? ''}`.toLowerCase()
      const contentScore = countContentTokenHits(text, query.expandedTokens)
      if (contentScore === 0) continue
      if (options.kinds && options.kinds.length > 0 && !options.kinds.includes(sym.kind)) continue
      if (
        options.filePattern &&
        !matchesFilePattern(options.filePattern, sym.filePath, sym.projectRelativePath)
      ) {
        continue
      }
      if (options.workspace && !sym.filePath.startsWith(options.workspace + ':')) continue
      if (matchesExclude(sym.filePath, options.excludePaths, options.excludeWorkspaces)) continue
      const ranking = rankIdentityMatch({
        normalizedQuery: query.normalizedQuery,
        rawTokens: query.rawTokens,
        expandedTokens: query.expandedTokens,
        canonicalIdentity: sym.id,
        alternateIdentity: sym.name,
        contentScore,
      })
      const score = composeRankingScore(ranking)
      const wantsPreview = options.includeSnippet === true || options.includePreviewRange === true
      const content = wantsPreview ? this.files.get(sym.filePath)?.content : undefined
      const preview = content === undefined ? undefined : buildSymbolPreview(content, sym.line)
      results.push({
        symbol: sym,
        score,
        ...(options.includeSnippet === true && preview !== undefined
          ? { snippet: preview.snippet }
          : {}),
        ...(options.includePreviewRange === true && preview !== undefined
          ? { startLine: preview.startLine, endLine: preview.endLine }
          : {}),
      })
    }
    return results
      .sort((a, b) => b.score - a.score || a.symbol.id.localeCompare(b.symbol.id))
      .slice(0, Math.max(0, options.limit ?? 20))
  }

  async searchSpecs(
    options: SearchOptions,
  ): Promise<
    Array<{ spec: SpecNode; score: number; snippet: string; startLine: number; endLine: number }>
  > {
    this.ensureOpen()
    const query = expandSearchQuery(options.query)
    const results: Array<{
      spec: SpecNode
      score: number
      snippet: string
      startLine: number
      endLine: number
    }> = []
    for (const spec of this.specs.values()) {
      const text = `${spec.specId} ${spec.title} ${spec.description} ${spec.content}`.toLowerCase()
      const contentScore = countContentTokenHits(text, query.expandedTokens)
      if (contentScore === 0) continue
      if (options.workspace && spec.workspace !== options.workspace) continue
      if (matchesExclude(spec.path, options.excludePaths, options.excludeWorkspaces)) continue
      if (options.excludeWorkspaces && options.excludeWorkspaces.includes(spec.workspace)) continue
      const ranking = rankIdentityMatch({
        normalizedQuery: query.normalizedQuery,
        rawTokens: query.rawTokens,
        expandedTokens: query.expandedTokens,
        canonicalIdentity: spec.specId,
        contentScore,
      })
      const score = composeRankingScore(ranking)
      results.push({ spec, score, snippet: '', startLine: 1, endLine: 1 })
    }
    return results
      .sort((a, b) => b.score - a.score || a.spec.specId.localeCompare(b.spec.specId))
      .slice(0, Math.max(0, options.limit ?? 20))
  }

  async searchDocuments(options: SearchOptions): Promise<
    Array<{
      document: DocumentNode
      score: number
      snippet: string
      startLine: number
      endLine: number
    }>
  > {
    this.ensureOpen()
    const query = expandSearchQuery(options.query)
    const results: Array<{
      document: DocumentNode
      score: number
      snippet: string
      startLine: number
      endLine: number
    }> = []
    for (const document of this.documents.values()) {
      const text =
        `${document.path} ${document.projectRelativePath} ${document.content}`.toLowerCase()
      const contentScore = countContentTokenHits(text, query.expandedTokens)
      if (contentScore === 0) continue
      if (options.workspace && document.workspace !== options.workspace) continue
      if (matchesExclude(document.path, options.excludePaths, options.excludeWorkspaces)) continue
      if (options.excludeWorkspaces && options.excludeWorkspaces.includes(document.workspace)) {
        continue
      }
      if (
        options.filePattern !== undefined &&
        !matchesFilePattern(options.filePattern, document.path, document.projectRelativePath)
      ) {
        continue
      }
      const ranking = rankIdentityMatch({
        normalizedQuery: query.normalizedQuery,
        rawTokens: query.rawTokens,
        expandedTokens: query.expandedTokens,
        canonicalIdentity: document.path,
        alternateIdentity: document.projectRelativePath,
        contentScore,
      })
      const score = composeRankingScore(ranking)
      results.push({ document, score, snippet: '', startLine: 1, endLine: 1 })
    }
    return results
      .sort((a, b) => b.score - a.score || a.document.path.localeCompare(b.document.path))
      .slice(0, Math.max(0, options.limit ?? 20))
  }

  async searchSourceContentCandidates(
    query: SourceContentCandidateQuery,
  ): Promise<SourceContentCandidatePage> {
    this.ensureOpen()
    const terms = [...new Set([query.normalizedQuery, ...query.rawTerms, ...query.expandedTerms])]
      .filter((term) => term.length > 0)
      .map((term) => term.toLowerCase())
    const ranked = [...this.files.values()]
      .filter((file) => file.content !== undefined)
      .filter((file) => query.workspace === undefined || file.workspace === query.workspace)
      .filter(
        (file) =>
          query.filePattern === undefined ||
          matchesFilePattern(query.filePattern, file.path, file.projectRelativePath),
      )
      .filter((file) => !matchesExclude(file.path, query.excludePaths, query.excludeWorkspaces))
      .flatMap((file) => {
        const content = file.content!.toLowerCase()
        const hits = terms.reduce(
          (total, term) => total + (content.includes(term) ? Math.max(1, term.length) : 0),
          0,
        )
        return hits === 0 ? [] : [{ file, backendScore: hits }]
      })
      .sort(
        (left, right) =>
          right.backendScore - left.backendScore || left.file.path.localeCompare(right.file.path),
      )
    const offset = Number.parseInt(query.cursor ?? '0', 10)
    const start = Number.isFinite(offset) && offset >= 0 ? offset : 0
    const candidates = ranked.slice(start, start + query.limit)
    const nextOffset = start + candidates.length
    return {
      candidates,
      ...(nextOffset < ranked.length ? { nextCursor: String(nextOffset) } : {}),
    }
  }

  async rebuildFtsIndexes(): Promise<void> {
    this.ensureOpen()
    // No-op for in-memory store — search is always live
  }

  async getIncomingSymbolDependencies(): Promise<IncomingSymbolDependency[]> {
    this.ensureOpen()
    const logicalBySymbolId = new Map<string, string>()
    for (const decl of this.declarationsByPhysicalSymbol.values()) {
      logicalBySymbolId.set(decl.declaration.symbolId, decl.logicalSymbolId)
    }
    const results: IncomingSymbolDependency[] = []
    for (const rel of this.relations) {
      if (isSymbolDependencyRelationType(rel.type)) {
        const targetSymbol = this.symbols.get(rel.target)
        const callerSymbol = this.symbols.get(rel.source)
        if (targetSymbol && callerSymbol) {
          results.push({
            symbol: targetSymbol,
            dependentSymbolId: callerSymbol.id,
            dependentLogicalId: logicalBySymbolId.get(callerSymbol.id),
            dependentFilePath: callerSymbol.filePath,
          })
        }
      }
    }
    return results
  }

  async getFileImporterCounts(options?: {
    categories?: readonly FileCategory[]
  }): Promise<Map<string, number>> {
    this.ensureOpen()
    const admitted =
      options?.categories && options.categories.length > 0 ? new Set(options.categories) : undefined
    const counts = new Map<string, number>()
    for (const rel of this.relations) {
      if (rel.type === RelationType.Imports) {
        if (admitted) {
          const sourceFile = this.files.get(rel.source)
          const category = sourceFile?.category ?? 'source'
          if (!admitted.has(category)) continue
        }
        counts.set(rel.target, (counts.get(rel.target) ?? 0) + 1)
      }
    }
    return counts
  }

  async clear(): Promise<void> {
    this.ensureOpen()
    this.files.clear()
    this.documents.clear()
    this.symbols.clear()
    this.specs.clear()
    this.relations = []
    this.logicalSymbols.clear()
    this.declarationsByLogicalSymbol.clear()
    this.declarationsByPhysicalSymbol.clear()
    this.publicBindings.clear()
    this.localBindings.clear()
    this.resolutionStepsBySource.clear()
    this.coverageByFilePath.clear()
    this.indexedInputObservations.clear()
    this.freshnessLatches.clear()
    this._lastIndexedAt = undefined
    this._lastIndexedRef = null
    this._graphFingerprint = null
  }

  async recreate(): Promise<void> {
    if (this._isOpen) {
      throw new GraphStoreRecreateRequiresClosedError()
    }
    this.files.clear()
    this.documents.clear()
    this.symbols.clear()
    this.specs.clear()
    this.relations = []
    this.logicalSymbols.clear()
    this.declarationsByLogicalSymbol.clear()
    this.declarationsByPhysicalSymbol.clear()
    this.publicBindings.clear()
    this.localBindings.clear()
    this.resolutionStepsBySource.clear()
    this.coverageByFilePath.clear()
    this.indexedInputObservations.clear()
    this.freshnessLatches.clear()
    this._lastIndexedAt = undefined
    this._lastIndexedRef = null
    this._graphFingerprint = null
    this._generation += 1
  }

  async getStorageGeneration(): Promise<StorageGenerationSnapshot> {
    this.ensureOpen()
    return {
      token: `memory-${String(this._generation)}`,
      mtimeMs: this._generation,
    }
  }
}

interface IdentityRankingInput {
  readonly normalizedQuery: string
  readonly rawTokens: readonly string[]
  readonly expandedTokens: readonly string[]
  readonly canonicalIdentity: string
  readonly alternateIdentity?: string
  readonly contentScore: number
}

interface IdentityRanking {
  readonly tier: number
  readonly tokenHits: number
  readonly matchStrength: number
  readonly contentScore: number
}

function composeRankingScore(ranking: IdentityRanking): number {
  return (
    ranking.tier * 1_000_000 +
    ranking.tokenHits * 10_000 +
    ranking.matchStrength * 100 +
    ranking.contentScore
  )
}

function rankIdentityMatch(input: IdentityRankingInput): IdentityRanking {
  const canonical = input.canonicalIdentity.toLowerCase()
  const alternate = input.alternateIdentity?.toLowerCase()

  let tier = 1
  if (canonical === input.normalizedQuery) {
    tier = 5
  } else if (alternate === input.normalizedQuery) {
    tier = 4
  } else if (
    input.rawTokens.length === 1 &&
    (canonical.startsWith(input.normalizedQuery) ||
      alternate?.startsWith(input.normalizedQuery) === true)
  ) {
    tier = 3
  }

  let tokenHits = 0
  let matchStrength = 0
  for (const token of input.expandedTokens) {
    const tokenStrength = Math.max(
      strongestTokenMatch(token, canonical),
      alternate === undefined ? 0 : strongestTokenMatch(token, alternate),
    )
    if (tokenStrength > 0) {
      tokenHits++
      matchStrength += tokenStrength
      if (tier < 2) {
        tier = 2
      }
    }
  }

  return {
    tier,
    tokenHits,
    matchStrength,
    contentScore: input.contentScore,
  }
}

function strongestTokenMatch(token: string, identity: string): number {
  if (identity === token) {
    return 40
  }
  if (identity.startsWith(token)) {
    return 30
  }
  if (identity.endsWith(token)) {
    return 20
  }

  const components = splitIdentityComponents(identity)
  if (components.includes(token)) {
    return 15
  }

  if (identity.includes(token)) {
    return 10
  }

  return 0
}

function splitIdentityComponents(identity: string): string[] {
  return identity
    .split(/[:/_.-]+/)
    .map((component) => component.trim())
    .filter((component) => component.length > 0)
}

function countContentTokenHits(text: string, tokens: readonly string[]): number {
  let hits = 0
  for (const token of tokens) {
    if (text.includes(token)) {
      hits++
    }
  }
  return hits
}

function matchesLogicalSymbolLookup(symbol: LogicalSymbol, lookup: LogicalSymbolLookup): boolean {
  return (
    symbol.workspace === lookup.workspace &&
    symbol.name === lookup.name &&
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

function matchesPublicBindingLookup(binding: PublicBinding, lookup: PublicBindingLookup): boolean {
  return (
    binding.surface === lookup.surface &&
    binding.exportedName === lookup.exportedName &&
    (lookup.space === undefined || binding.space === lookup.space)
  )
}

function matchesLocalBindingLookup(binding: LocalBinding, lookup: LocalBindingLookup): boolean {
  return (
    binding.filePath === lookup.filePath &&
    binding.localName === lookup.localName &&
    (lookup.scopeId === undefined || binding.scopeId === lookup.scopeId) &&
    (lookup.space === undefined || binding.space === lookup.space)
  )
}
