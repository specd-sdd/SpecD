import {
  GraphStore,
  type FileSummary,
  type DocumentSummary,
  type SpecSummary,
  type SymbolSummary,
  type IncomingSymbolDependency,
  type IndexWriteSession,
  type IndexWriteSessionMetadata,
  type ImpactFrontierQuery,
  type ImpactFrontierResult,
  type LocalBindingLookup,
  type LogicalDeclaration,
  type LogicalSymbolLookup,
  type PublicBindingLookup,
  type ReferenceFactsWrite,
  type StorageGenerationSnapshot,
} from '../../domain/ports/graph-store.js'
import { type SymbolSearchHit } from '../../domain/value-objects/symbol-search-hit.js'
import { type DocumentNode } from '../../domain/value-objects/document-node.js'
import { type FileCategory, type FileNode } from '../../domain/value-objects/file-node.js'
import { type GraphStatistics } from '../../domain/value-objects/graph-statistics.js'
import { type Relation } from '../../domain/value-objects/relation.js'
import { type RelationType } from '../../domain/value-objects/relation-type.js'
import { type SearchOptions } from '../../domain/value-objects/search-options.js'
import { type SpecNode } from '../../domain/value-objects/spec-node.js'
import { type SymbolNode } from '../../domain/value-objects/symbol-node.js'
import { type SymbolQuery } from '../../domain/value-objects/symbol-query.js'
import {
  type LocalBinding,
  type LogicalSymbol,
  type PublicBinding,
  type ResolutionStep,
} from '../../domain/value-objects/symbol-reference.js'
import { type IndexCoverage } from '../../domain/value-objects/index-session.js'
import {
  type SourceContentCandidatePage,
  type SourceContentCandidateQuery,
} from '../../domain/value-objects/source-search.js'
import {
  type FreshnessLatches,
  type IndexedInputObservation,
  type IndexedResourceKey,
  type MarkIndexedInputStaleInput,
  type UpdateIndexedInputObservationInput,
} from '../../domain/value-objects/indexed-input-freshness.js'
import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { SQLiteWorkerClient } from './sqlite-worker-client.js'
import { type InternalSQLiteGraphStoreOptions } from './sqlite-runtime-descriptor.js'
import { rotateStorageGenerationAsync, retryLockedAsync } from '../storage-generation.js'
import { StoreNotOpenError } from '../../domain/errors/store-not-open-error.js'
import { BulkSessionStateError } from '../../domain/errors/bulk-session-state-error.js'
import { GraphStoreRecreateRequiresClosedError } from '../../domain/errors/graph-store-recreate-requires-closed-error.js'

/** Default maximum number of entities staged per bulk staging RPC. */
const BULK_RPC_CHUNK_SIZE = 1000

/** Lifecycle states of a host-side bulk index write session. */
type BulkSessionState = 'active' | 'committing' | 'rolling-back' | 'finished'

/**
 * Splits a read-only array into bounded chunks for progressive worker staging.
 *
 * @param items - The entities to split.
 * @param size - Maximum number of entities per chunk.
 * @returns Array of chunks, each with at most `size` entities.
 */
function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

/**
 * Options for direct bulk load operation in SQLite graph store.
 */
export interface SqliteBulkLoadOptions {
  /** File nodes to bulk load. */
  readonly files: FileNode[]
  /** Optional document nodes to bulk load. */
  readonly documents?: DocumentNode[] | undefined
  /** Symbol nodes to bulk load. */
  readonly symbols: SymbolNode[]
  /** Spec nodes to bulk load. */
  readonly specs: SpecNode[]
  /** Relations to bulk load. */
  readonly relations: Relation[]
  /** Optional callback for stage progress. */
  readonly onProgress?: ((step: string) => void) | undefined
  /** Optional VCS ref identifier. */
  readonly vcsRef?: string | undefined
  /** Optional graph content fingerprint. */
  readonly graphFingerprint?: string | undefined
  /** Optional input observations. */
  readonly observations?: readonly IndexedInputObservation[] | undefined
  /** Optional indexed workspace list. */
  readonly indexedWorkspaces?: readonly string[] | undefined
  /** Whether to clear graph stale latch. */
  readonly clearGraphStaleLatch?: boolean | undefined
  /** Whether to rebuild search indexes. */
  readonly rebuildSearchIndexes?: boolean | undefined
}

/**
 * SQLite-backed GraphStore implementation.
 * Delegates all SQLite persistence, queries, transactions, and search indexing
 * to a dedicated persistent worker thread over asynchronous RPC.
 */
export class SQLiteGraphStore extends GraphStore {
  private readonly client = new SQLiteWorkerClient()
  private readonly options: InternalSQLiteGraphStoreOptions | undefined
  private activeBulkSessionId: string | undefined = undefined

  /**
   * Invalidates the active bulk session token. Called by every destructive or
   * lifecycle operation (`close`, `clear`, `recreate`) so the host and the
   * worker-side session map stay in sync.
   */
  private invalidateBulkSession(): void {
    this.activeBulkSessionId = undefined
  }

  /**
   * Creates a new SQLite-backed graph store under the provided storage root.
   *
   * @param storagePath - Root path owning `graph/` and `tmp/` directories.
   * @param options - Optional runtime configuration, max pending operations, and worker path override settings.
   */
  constructor(storagePath: string, options?: InternalSQLiteGraphStoreOptions) {
    super(storagePath)
    this.options = options
  }

  /**
   * Whether the underlying SQLite worker is open and ready.
   */
  get isOpen(): boolean {
    return this.client.isOpen
  }

  /**
   * Whether the underlying SQLite worker is in a faulted state.
   */
  get faulted(): boolean {
    return this.client.faulted
  }

  /**
   * Opens the graph store by spawning the worker thread and initializing SQLite.
   *
   * @returns Promise resolving when the store is open.
   */
  async open(): Promise<void> {
    await this.client.open(this.storagePath, this.options)
  }

  /**
   * Closes the graph store connection and terminates the worker thread.
   *
   * @returns Promise resolving when the store is closed.
   */
  async close(): Promise<void> {
    this.invalidateBulkSession()
    await this.client.close()
  }

  /**
   * Atomically upserts a file and replaces its associated symbols and relations.
   *
   * @param file - File node to persist.
   * @param symbols - Symbol nodes defined in the file.
   * @param relations - Outgoing relations originating from the file or its symbols.
   * @returns Promise resolving when the file is upserted.
   */
  async upsertFile(file: FileNode, symbols: SymbolNode[], relations: Relation[]): Promise<void> {
    await this.client.sendRequest('upsertFile', { file, symbols, relations })
  }

  /**
   * Removes a file and cascades deletion of its symbols and relations.
   *
   * @param filePath - Canonical path of the file to remove.
   * @returns Promise resolving when the file is removed.
   */
  async removeFile(filePath: string): Promise<void> {
    await this.client.sendRequest('removeFile', { filePath })
  }

  /**
   * Upserts a documentation node into the graph store.
   *
   * @param document - Document node to persist.
   * @returns Promise resolving when the document is upserted.
   */
  async upsertDocument(document: DocumentNode): Promise<void> {
    await this.client.sendRequest('upsertDocument', { document })
  }

  /**
   * Removes a document from the graph store.
   *
   * @param documentPath - Canonical path of the document to remove.
   * @returns Promise resolving when the document is removed.
   */
  async removeDocument(documentPath: string): Promise<void> {
    await this.client.sendRequest('removeDocument', { documentPath })
  }

  /**
   * Upserts a spec node and updates its spec-level relationships.
   *
   * @param spec - Spec node to persist.
   * @param relations - Outgoing relations from the spec.
   * @returns Promise resolving when the spec is upserted.
   */
  async upsertSpec(spec: SpecNode, relations: Relation[]): Promise<void> {
    await this.client.sendRequest('upsertSpec', { spec, relations })
  }

  /**
   * Removes a spec and its relations from the graph store.
   *
   * @param specId - Identifier of the spec to remove.
   * @returns Promise resolving when the spec is removed.
   */
  async removeSpec(specId: string): Promise<void> {
    await this.client.sendRequest('removeSpec', { specId })
  }

  /**
   * Removes multiple specs in a single operation.
   *
   * @param specIds - Array of spec IDs to remove.
   * @returns Promise resolving when the specs are removed.
   */
  async removeSpecs(specIds: readonly string[]): Promise<void> {
    await this.client.sendRequest('removeSpecs', { specIds })
  }

  /**
   * Adds relations to the graph store.
   *
   * @param relations - Relations to insert.
   * @returns Promise resolving when the relations are added.
   */
  async addRelations(relations: Relation[]): Promise<void> {
    await this.client.sendRequest('addRelations', { relations })
  }

  /**
   * Retrieves a file node by its canonical path.
   *
   * @param path - Canonical path of the file.
   * @returns Promise resolving to the file node, or undefined if not found.
   */
  async getFile(path: string): Promise<FileNode | undefined> {
    return this.client.sendRequest('getFile', { filePath: path })
  }

  /**
   * Retrieves a document node by its canonical path.
   *
   * @param path - Canonical path of the document.
   * @returns Promise resolving to the document node, or undefined if not found.
   */
  async getDocument(path: string): Promise<DocumentNode | undefined> {
    return this.client.sendRequest('getDocument', { documentId: path })
  }

  /**
   * Finds files matching a config-relative path.
   *
   * @param projectRelativePath - Project-relative path.
   * @returns Promise resolving to matching file nodes.
   */
  async findFilesByProjectRelativePath(projectRelativePath: string): Promise<FileNode[]> {
    return this.client.sendRequest('findFilesByProjectRelativePath', {
      projectRelativePath,
    })
  }

  /**
   * Finds documents matching a project-relative path.
   *
   * @param projectRelativePath - Project-relative path.
   * @returns Promise resolving to matching document nodes.
   */
  async findDocumentsByProjectRelativePath(projectRelativePath: string): Promise<DocumentNode[]> {
    return this.client.sendRequest('findDocumentsByProjectRelativePath', {
      projectRelativePath,
    })
  }

  /**
   * Retrieves a symbol node by its unique identifier.
   *
   * @param id - Unique symbol ID.
   * @returns Promise resolving to the symbol node, or undefined if not found.
   */
  async getSymbol(id: string): Promise<SymbolNode | undefined> {
    return this.client.sendRequest('getSymbol', { symbolId: id })
  }

  /**
   * Retrieves a logical batch of symbols through one worker request.
   * @param symbolIds - Symbol identifiers to retrieve.
   * @returns Existing symbols in deterministic requested-id order.
   */
  async getSymbolsByIds(symbolIds: readonly string[]): Promise<SymbolNode[]> {
    if (symbolIds.length === 0) return []
    return this.client.sendRequest('getSymbolsByIds', { symbolIds })
  }

  /**
   * Retrieves incoming traversal relations through one worker request.
   * @param symbolIds - Target symbol identifiers to match.
   * @param relationTypes - Relation types to include.
   * @returns Matching relations in deterministic order.
   */
  async getIncomingSymbolRelations(
    symbolIds: readonly string[],
    relationTypes: readonly RelationType[],
  ): Promise<Relation[]> {
    if (symbolIds.length === 0 || relationTypes.length === 0) return []
    return this.client.sendRequest('getIncomingSymbolRelations', { symbolIds, relationTypes })
  }

  /**
   * Retrieves outgoing traversal relations through one worker request.
   * @param symbolIds - Source symbol identifiers to match.
   * @param relationTypes - Relation types to include.
   * @returns Matching relations in deterministic order.
   */
  async getOutgoingSymbolRelations(
    symbolIds: readonly string[],
    relationTypes: readonly RelationType[],
  ): Promise<Relation[]> {
    if (symbolIds.length === 0 || relationTypes.length === 0) return []
    return this.client.sendRequest('getOutgoingSymbolRelations', { symbolIds, relationTypes })
  }

  /**
   * Retrieves an exact batch of files through one worker request.
   * @param paths - Canonical file paths to retrieve.
   * @returns Existing files in deterministic requested-path order.
   */
  async getFilesByPaths(paths: readonly string[]): Promise<FileNode[]> {
    if (paths.length === 0) return []
    return this.client.sendRequest('getFilesByPaths', { filePaths: paths })
  }

  /**
   * Retrieves an exact batch of content-free file summaries through one worker request.
   * @param paths - Canonical file paths to retrieve.
   * @returns Existing file summaries in deterministic requested-path order.
   */
  async getFileSummariesByPaths(paths: readonly string[]): Promise<FileSummary[]> {
    if (paths.length === 0) return []
    return this.client.sendRequest('getFileSummariesByPaths', { filePaths: paths })
  }

  /**
   * Retrieves an exact batch of documents through one worker request.
   * @param paths - Canonical document paths to retrieve.
   * @returns Existing documents in deterministic requested-path order.
   */
  async getDocumentsByPaths(paths: readonly string[]): Promise<DocumentNode[]> {
    if (paths.length === 0) return []
    return this.client.sendRequest('getDocumentsByPaths', { documentPaths: paths })
  }

  /**
   * Retrieves an exact batch of specs through one worker request.
   * @param specIds - Spec identifiers to retrieve.
   * @returns Existing specs in deterministic requested-id order.
   */
  async getSpecsByIds(specIds: readonly string[]): Promise<SpecNode[]> {
    if (specIds.length === 0) return []
    return this.client.sendRequest('getSpecsByIds', { specIds })
  }

  /**
   * Retrieves a spec node by its unique identifier.
   *
   * @param specId - Unique spec ID.
   * @returns Promise resolving to the spec node, or undefined if not found.
   */
  async getSpec(specId: string): Promise<SpecNode | undefined> {
    return this.client.sendRequest('getSpec', { specId })
  }

  /**
   * Retrieves incoming Call relations targeting the specified symbol.
   *
   * @param symbolId - Target symbol ID.
   * @returns Promise resolving to calling relations.
   */
  async getCallers(symbolId: string): Promise<Relation[]> {
    return this.client.sendRequest('getCallers', { symbolId })
  }

  /**
   * Retrieves outgoing Call relations originating from the specified symbol.
   *
   * @param symbolId - Source symbol ID.
   * @returns Promise resolving to callee relations.
   */
  async getCallees(symbolId: string): Promise<Relation[]> {
    return this.client.sendRequest('getCallees', { symbolId })
  }

  /**
   * Reads one filtered impact frontier through the SQLite worker.
   *
   * An empty frontier cannot have adjacent relations, so it avoids a worker
   * round-trip while retaining the complete deterministic result shape.
   *
   * @param input - Frontier resource, traversal orientation, and optional filters.
   * @returns Admitted relations and the requested hydrated resource categories.
   */
  async queryImpactFrontier(input: ImpactFrontierQuery): Promise<ImpactFrontierResult> {
    if (input.frontier.length === 0) {
      return { relations: [], symbols: [], files: [], specs: [] }
    }
    return this.client.sendRequest('queryImpactFrontier', { input })
  }

  /**
   * Retrieves incoming Import relations targeting the specified file.
   *
   * @param filePath - Target file path.
   * @returns Promise resolving to importing relations.
   */
  async getImporters(filePath: string): Promise<Relation[]> {
    return this.client.sendRequest('getImporters', { filePath })
  }

  /**
   * Retrieves outgoing Import relations from the specified file.
   *
   * @param filePath - Source file path.
   * @returns Promise resolving to imported relations.
   */
  async getImportees(filePath: string): Promise<Relation[]> {
    return this.client.sendRequest('getImportees', { filePath })
  }

  /**
   * Finds files directly affected by changes to the given files.
   *
   * @param filePaths - Changed file paths.
   * @returns Promise resolving to affected file paths.
   */
  override async findDirectlyAffectedFiles(filePaths: readonly string[]): Promise<string[]> {
    if (filePaths.length === 0) return []
    return this.client.sendRequest('findDirectlyAffectedFiles', { filePaths })
  }

  /**
   * Retrieves relations for symbols that extend the given symbol.
   *
   * @param symbolId - Extended target symbol ID.
   * @returns Promise resolving to extender relations.
   */
  async getExtenders(symbolId: string): Promise<Relation[]> {
    return this.client.sendRequest('getExtenders', { symbolId })
  }

  /**
   * Retrieves relations for symbols extended by the given symbol.
   *
   * @param symbolId - Source symbol ID.
   * @returns Promise resolving to extended target relations.
   */
  async getExtendedTargets(symbolId: string): Promise<Relation[]> {
    return this.client.sendRequest('getExtendedTargets', { symbolId })
  }

  /**
   * Retrieves relations for symbols that implement the given interface/type.
   *
   * @param symbolId - Implemented target symbol ID.
   * @returns Promise resolving to implementor relations.
   */
  async getImplementors(symbolId: string): Promise<Relation[]> {
    return this.client.sendRequest('getImplementors', { symbolId })
  }

  /**
   * Retrieves relations for interfaces implemented by the given symbol.
   *
   * @param symbolId - Source symbol ID.
   * @returns Promise resolving to implemented target relations.
   */
  async getImplementedTargets(symbolId: string): Promise<Relation[]> {
    return this.client.sendRequest('getImplementedTargets', { symbolId })
  }

  /**
   * Retrieves relations for methods that override the given symbol.
   *
   * @param symbolId - Overridden target symbol ID.
   * @returns Promise resolving to overrider relations.
   */
  async getOverriders(symbolId: string): Promise<Relation[]> {
    return this.client.sendRequest('getOverriders', { symbolId })
  }

  /**
   * Retrieves relations for methods overridden by the given symbol.
   *
   * @param symbolId - Source symbol ID.
   * @returns Promise resolving to overridden target relations.
   */
  async getOverriddenTargets(symbolId: string): Promise<Relation[]> {
    return this.client.sendRequest('getOverriddenTargets', { symbolId })
  }

  /**
   * Retrieves dependencies for a given spec.
   *
   * @param specId - Source spec ID.
   * @returns Promise resolving to dependency relations.
   */
  async getSpecDependencies(specId: string): Promise<Relation[]> {
    return this.client.sendRequest('getSpecDependencies', { specId })
  }

  /**
   * Retrieves dependents for a given spec.
   *
   * @param specId - Target spec ID.
   * @returns Promise resolving to dependent relations.
   */
  async getSpecDependents(specId: string): Promise<Relation[]> {
    return this.client.sendRequest('getSpecDependents', { specId })
  }

  /**
   * Retrieves files covered by the given spec.
   *
   * @param specId - Spec ID.
   * @returns Promise resolving to covered file relations.
   */
  async getCoveredFiles(specId: string): Promise<Relation[]> {
    return this.client.sendRequest('getCoveredFiles', { specId })
  }

  /**
   * Retrieves specs covering the given file.
   *
   * @param filePath - Canonical file path.
   * @returns Promise resolving to covering spec relations.
   */
  async getCoveringSpecsForFile(filePath: string): Promise<Relation[]> {
    return this.client.sendRequest('getCoveringSpecsForFile', { filePath })
  }

  /**
   * Retrieves specs covering any of the given files.
   *
   * @param filePaths - Canonical file paths.
   * @returns Promise resolving to covering spec relations.
   */
  async getCoveringSpecsForFiles(filePaths: readonly string[]): Promise<Relation[]> {
    if (filePaths.length === 0) return []
    return this.client.sendRequest('getCoveringSpecsForFiles', { filePaths })
  }

  /**
   * Retrieves symbols covered by the given spec.
   *
   * @param specId - Spec ID.
   * @returns Promise resolving to covered symbol relations.
   */
  async getCoveredSymbols(specId: string): Promise<Relation[]> {
    return this.client.sendRequest('getCoveredSymbols', { specId })
  }

  /**
   * Retrieves specs covering the given logical symbol.
   *
   * @param logicalSymbolId - Logical symbol ID.
   * @returns Promise resolving to covering spec relations.
   */
  async getCoveringSpecsForSymbol(logicalSymbolId: string): Promise<Relation[]> {
    return this.client.sendRequest('getCoveringSpecsForSymbol', { logicalSymbolId })
  }

  /**
   * Retrieves specs covering any of the given logical symbols.
   *
   * @param logicalSymbolIds - Logical symbol IDs.
   * @returns Promise resolving to covering spec relations.
   */
  async getCoveringSpecsForSymbols(logicalSymbolIds: readonly string[]): Promise<Relation[]> {
    if (logicalSymbolIds.length === 0) return []
    const deduped = [...new Set(logicalSymbolIds)]
    return this.client.sendRequest('getCoveringSpecsForSymbols', { logicalSymbolIds: deduped })
  }

  /**
   * Retrieves symbols exported by the given file.
   *
   * @param filePath - Canonical file path.
   * @returns Promise resolving to exported symbol nodes.
   */
  async getExportedSymbols(filePath: string): Promise<SymbolNode[]> {
    return this.client.sendRequest('getExportedSymbols', { filePath })
  }

  /**
   * Finds symbols matching query criteria.
   *
   * @param query - Symbol query criteria.
   * @returns Promise resolving to matching symbol nodes.
   */
  async findSymbols(query: SymbolQuery): Promise<SymbolNode[]> {
    return this.client.sendRequest('findSymbols', { query })
  }

  /**
   * Finds resolution-only symbol projections matching query criteria without loading
   * persistence-only heavy text columns.
   *
   * @param query - Symbol query criteria.
   * @returns Promise resolving to matching lightweight symbol summaries.
   */
  async findSymbolSummaries(query: SymbolQuery): Promise<SymbolSummary[]> {
    if (query.filePaths !== undefined && query.filePaths.length === 0) return []
    return this.client.sendRequest('findSymbolSummaries', { query })
  }

  /**
   * Returns aggregated graph statistics.
   *
   * @returns Promise resolving to graph statistics.
   */
  async getStatistics(): Promise<GraphStatistics> {
    return this.client.sendRequest('getStatistics', {})
  }

  /**
   * Retrieves all file nodes in the graph.
   *
   * @returns Promise resolving to all file nodes.
   */
  async getAllFiles(): Promise<FileNode[]> {
    return this.client.sendRequest('getAllFiles', {})
  }

  /**
   * Retrieves content-free metadata summaries for all files.
   *
   * @returns Promise resolving to all file summaries.
   */
  async getAllFileSummaries(): Promise<FileSummary[]> {
    return this.client.sendRequest('getAllFileSummaries', {})
  }

  /**
   * Retrieves all document nodes in the graph.
   *
   * @returns Promise resolving to all document nodes.
   */
  async getAllDocuments(): Promise<DocumentNode[]> {
    return this.client.sendRequest('getAllDocuments', {})
  }

  /**
   * Retrieves content-free metadata summaries for all documents.
   *
   * @returns Promise resolving to all document summaries.
   */
  async getAllDocumentSummaries(): Promise<DocumentSummary[]> {
    return this.client.sendRequest('getAllDocumentSummaries', {})
  }

  /**
   * Retrieves all spec nodes in the graph.
   *
   * @returns Promise resolving to all spec nodes.
   */
  async getAllSpecs(): Promise<SpecNode[]> {
    return this.client.sendRequest('getAllSpecs', {})
  }

  /**
   * Retrieves content-free metadata summaries for all specs.
   *
   * @returns Promise resolving to all spec summaries.
   */
  async getAllSpecSummaries(): Promise<SpecSummary[]> {
    return this.client.sendRequest('getAllSpecSummaries', {})
  }

  /**
   * Searches symbols using full-text search and ranking.
   *
   * @param options - Search options including query and limit.
   * @returns Promise resolving to ranked symbol search hits.
   */
  async searchSymbols(options: SearchOptions): Promise<SymbolSearchHit[]> {
    return this.client.sendRequest('searchSymbols', {
      query: options.query,
      options,
    })
  }

  /**
   * Searches specs using full-text search and ranking.
   *
   * @param options - Search options including query and limit.
   * @returns Promise resolving to ranked spec search hits.
   */
  async searchSpecs(
    options: SearchOptions,
  ): Promise<
    Array<{ spec: SpecNode; score: number; snippet: string; startLine: number; endLine: number }>
  > {
    return this.client.sendRequest('searchSpecs', {
      query: options.query,
      options,
    })
  }

  /**
   * Searches documents using full-text search and ranking.
   *
   * @param options - Search options including query and limit.
   * @returns Promise resolving to ranked document search hits.
   */
  async searchDocuments(options: SearchOptions): Promise<
    Array<{
      document: DocumentNode
      score: number
      snippet: string
      startLine: number
      endLine: number
    }>
  > {
    return this.client.sendRequest('searchDocuments', {
      query: options.query,
      options,
    })
  }

  /**
   * Searches source code occurrences for candidate substrings.
   *
   * @param query - Source content candidate query.
   * @returns Promise resolving to a page of source content candidates.
   */
  async searchSourceContentCandidates(
    query: SourceContentCandidateQuery,
  ): Promise<SourceContentCandidatePage> {
    return this.client.sendRequest('searchSourceCandidates', { query })
  }

  /**
   * Retrieves all incoming symbol dependencies across `SYMBOL_DEPENDENCY_RELATION_TYPES`.
   *
   * @returns Promise resolving to incoming symbol dependency rows.
   */
  async getIncomingSymbolDependencies(): Promise<IncomingSymbolDependency[]> {
    return this.client.sendRequest('getIncomingSymbolDependencies', {})
  }

  /**
   * Retrieves incoming importer counts per file.
   *
   * @param options - Optional category filtering options.
   * @param options.categories - Optional file categories to restrict importers to.
   * @returns Promise resolving to a map from file path to count.
   */
  async getFileImporterCounts(options?: {
    categories?: readonly FileCategory[]
  }): Promise<Map<string, number>> {
    return this.client.sendRequest('getFileImporterCounts', options ?? {})
  }

  /**
   * Clears all graph data while maintaining schema tables.
   *
   * @returns Promise resolving when data is cleared.
   */
  async clear(): Promise<void> {
    // The worker clears its bulk session map before executing database.clear(),
    // so the host token must be invalidated before the RPC. Even if the SQLite
    // clear fails, the staging session is already gone worker-side.
    this.invalidateBulkSession()
    await this.client.sendRequest('clear', {})
  }

  /**
   * Recreates the database schema destructively.
   *
   * @returns Promise resolving when recreation completes.
   */
  override async recreate(): Promise<void> {
    this.invalidateBulkSession()
    if (this.client.isOpen) {
      throw new GraphStoreRecreateRequiresClosedError()
    }
    const graphDir = join(this.storagePath, 'graph')
    const dbPath = join(graphDir, 'code-graph.sqlite')
    for (const suffix of ['', '-wal', '-shm']) {
      await retryLockedAsync(async () => {
        await rm(`${dbPath}${suffix}`, { force: true })
      })
    }
    await rotateStorageGenerationAsync(this.storagePath)
  }

  /**
   * Reads current storage generation snapshot.
   *
   * @returns Promise resolving to the generation snapshot.
   */
  async getStorageGeneration(): Promise<StorageGenerationSnapshot> {
    return this.client.sendRequest('readStorageGenerationSnapshot', {})
  }

  /**
   * Retrieves indexed input observations for given resource keys.
   *
   * @param resources - Resource keys to query.
   * @returns Promise resolving to observations.
   */
  override async getIndexedInputObservations(
    resources: readonly IndexedResourceKey[],
  ): Promise<readonly IndexedInputObservation[]> {
    return this.client.sendRequest('getIndexedInputObservations', { resources })
  }

  /**
   * Marks specified indexed inputs as stale.
   *
   * @param updates - Updates marking inputs stale.
   * @returns Promise resolving when updates are applied.
   */
  override async markIndexedInputsStale(
    updates: readonly MarkIndexedInputStaleInput[],
  ): Promise<void> {
    await this.client.sendRequest('markIndexedInputsStale', { updates })
  }

  /**
   * Updates observation records for indexed inputs.
   *
   * @param updates - Observations to record.
   * @returns Promise resolving when observations are updated.
   */
  override async updateIndexedInputObservations(
    updates: readonly UpdateIndexedInputObservationInput[],
  ): Promise<void> {
    await this.client.sendRequest('updateIndexedInputObservation', { updates })
  }

  /**
   * Reads freshness latches for specified workspaces.
   *
   * @param workspaces - Workspace names.
   * @returns Promise resolving to freshness latches.
   */
  override async getFreshnessLatches(workspaces: readonly string[]): Promise<FreshnessLatches> {
    return this.client.sendRequest('readFreshnessLatches', { workspaces })
  }

  /**
   * Marks workspaces and graph state stale since last index run.
   *
   * @param workspaces - Workspace names to mark.
   * @returns Promise resolving when marked stale.
   */
  override async markWorkspacesAndGraphStaleSinceLastIndex(
    workspaces: readonly string[],
  ): Promise<void> {
    await this.client.sendRequest('markWorkspacesAndGraphStaleSinceLastIndex', { workspaces })
  }

  /**
   * Replaces semantic reference facts in the store.
   *
   * @param facts - Reference facts payload to write.
   * @returns Promise resolving when facts are replaced.
   */
  override async replaceReferenceFacts(facts: ReferenceFactsWrite): Promise<void> {
    await this.client.sendRequest('replaceReferenceFacts', { facts })
  }

  /**
   * Looks up logical symbols matching specified lookups.
   *
   * @param lookups - Logical symbol lookup criteria.
   * @returns Promise resolving to matching logical symbols.
   */
  override async findLogicalSymbols(
    lookups: readonly LogicalSymbolLookup[],
  ): Promise<LogicalSymbol[]> {
    return this.client.sendRequest('findLogicalSymbols', { lookups })
  }

  /**
   * Looks up logical symbols by stored qualified spelling.
   * @param qualifiedNames - Generic dotted spellings.
   * @returns Promise resolving to every equal logical symbol.
   */
  override async findLogicalSymbolsByQualifiedNames(
    qualifiedNames: readonly string[],
  ): Promise<LogicalSymbol[]> {
    if (qualifiedNames.length === 0) return []
    return this.client.sendRequest('findLogicalSymbolsByQualifiedNames', { qualifiedNames })
  }

  /**
   * Retrieves all reference facts stored in the graph.
   *
   * @returns Promise resolving to all reference facts.
   */
  override async getAllReferenceFacts(): Promise<ReferenceFactsWrite> {
    return this.client.sendRequest('getAllReferenceFacts', {})
  }

  /**
   * Finds logical symbols by their unique IDs.
   *
   * @param ids - Logical symbol IDs.
   * @returns Promise resolving to found logical symbols.
   */
  override async findLogicalSymbolsByIds(ids: readonly string[]): Promise<LogicalSymbol[]> {
    if (ids.length === 0) return []
    return this.client.sendRequest('findLogicalSymbolsByIds', { ids })
  }

  /**
   * Finds declarations for specified logical symbol IDs.
   *
   * @param logicalSymbolIds - Logical symbol IDs.
   * @returns Promise resolving to declarations.
   */
  override async findDeclarations(
    logicalSymbolIds: readonly string[],
  ): Promise<LogicalDeclaration[]> {
    if (logicalSymbolIds.length === 0) return []
    const deduped = [...new Set(logicalSymbolIds)]
    return this.client.sendRequest('findDeclarations', { logicalSymbolIds: deduped })
  }

  /**
   * Finds logical declarations by physical declaration symbol IDs.
   *
   * @param declarationSymbolIds - Physical declaration symbol IDs.
   * @returns Promise resolving to logical declarations.
   */
  override async findLogicalDeclarationsByDeclarationIds(
    declarationSymbolIds: readonly string[],
  ): Promise<LogicalDeclaration[]> {
    if (declarationSymbolIds.length === 0) return []
    const deduped = [...new Set(declarationSymbolIds)]
    return this.client.sendRequest('findLogicalDeclarationsByDeclarationIds', {
      declarationSymbolIds: deduped,
    })
  }

  /**
   * Finds public bindings matching lookups.
   *
   * @param lookups - Public binding lookup criteria.
   * @returns Promise resolving to matching public bindings.
   */
  override async findPublicBindings(
    lookups: readonly PublicBindingLookup[],
  ): Promise<PublicBinding[]> {
    if (lookups.length === 0) return []
    return this.client.sendRequest('findPublicBindings', { lookups })
  }

  /**
   * Finds public bindings matching exported names.
   *
   * @param exportedNames - Exported binding names.
   * @returns Promise resolving to public bindings.
   */
  override async findPublicBindingsByExportedNames(
    exportedNames: readonly string[],
  ): Promise<PublicBinding[]> {
    if (exportedNames.length === 0) return []
    return this.client.sendRequest('findPublicBindingsByExportedNames', {
      exportedNames,
    })
  }

  /**
   * Finds local bindings matching lookups.
   *
   * @param lookups - Local binding lookup criteria.
   * @returns Promise resolving to local bindings.
   */
  override async findLocalBindings(
    lookups: readonly LocalBindingLookup[],
  ): Promise<LocalBinding[]> {
    return this.client.sendRequest('findLocalBindings', { lookups })
  }

  /**
   * Finds reference resolution steps from source IDs.
   *
   * @param fromIds - Source identifier list.
   * @returns Promise resolving to resolution steps.
   */
  override async findResolutionSteps(fromIds: readonly string[]): Promise<ResolutionStep[]> {
    if (fromIds.length === 0) return []
    return this.client.sendRequest('findResolutionSteps', { fromIds })
  }

  /**
   * Finds index coverage for specified file paths.
   *
   * @param filePaths - File paths to inspect.
   * @returns Promise resolving to index coverage records.
   */
  override async findIndexCoverage(filePaths: readonly string[]): Promise<IndexCoverage[]> {
    if (filePaths.length === 0) return []
    return this.client.sendRequest('findIndexCoverage', { filePaths })
  }

  /**
   * Retrieves index coverage for all indexed files.
   *
   * @returns Promise resolving to all index coverage records.
   */
  override async getAllIndexCoverage(): Promise<IndexCoverage[]> {
    return this.client.sendRequest('getAllIndexCoverage', {})
  }

  /**
   * Rebuilds full-text search indexes on the database.
   *
   * @returns Promise resolving when FTS indexes are rebuilt.
   */
  override async rebuildFtsIndexes(): Promise<void> {
    await this.client.sendRequest('rebuildFtsIndexes', {})
  }

  /**
   * Begins one indexing generation with host staging and atomic worker commit.
   *
   * @param metadata - Metadata committed with the indexed generation.
   * @returns An atomic write session staging items on the host and committing in worker.
   * @throws {StoreNotOpenError} When the graph store is not open.
   * @throws {BulkSessionStateError} When another bulk index session is already active.
   */
  override beginBulkIndexSession(metadata: IndexWriteSessionMetadata = {}): IndexWriteSession {
    if (!this.client.isOpen) {
      throw new StoreNotOpenError()
    }
    if (this.activeBulkSessionId !== undefined) {
      throw new BulkSessionStateError('A bulk index session is already active')
    }

    const sessionId = randomUUID()
    const sessionGeneration = this.client.lifecycleGeneration
    this.activeBulkSessionId = sessionId

    let state: BulkSessionState = 'active'
    let finished = false
    let readyPromise: Promise<void> | undefined

    const releaseSessionId = (): void => {
      if (this.activeBulkSessionId === sessionId) {
        this.activeBulkSessionId = undefined
      }
    }

    const assertNotFinished = (): void => {
      if (finished) throw new BulkSessionStateError('Bulk index session is already finished')
      if (
        this.activeBulkSessionId !== sessionId ||
        this.client.lifecycleGeneration !== sessionGeneration ||
        !this.client.isOpen
      ) {
        finished = true
        state = 'finished'
        throw new StoreNotOpenError()
      }
    }

    const assertWritable = (): void => {
      assertNotFinished()
      if (state !== 'active') {
        throw new BulkSessionStateError(
          `Bulk index session is "${state}"; writes, removals, and commit are only allowed while active`,
        )
      }
    }

    // Shares the single begin RPC across all session methods so a strict
    // maxPendingOperations (e.g. 1) is never overloaded by session staging.
    const ensureReady = async (): Promise<void> => {
      if (readyPromise === undefined) {
        readyPromise = this.client.sendRequest('beginBulkIndexSession', { sessionId })
      }
      try {
        await readyPromise
      } catch (error) {
        finished = true
        state = 'finished'
        releaseSessionId()
        throw error
      }
    }

    const finish = (): void => {
      finished = true
      state = 'finished'
      releaseSessionId()
    }

    return {
      writeFiles: async (chunk) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkFiles', { sessionId, files: [...chunk] })
      },
      writeDocuments: async (chunk) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkDocuments', { sessionId, documents: [...chunk] })
      },
      writeSymbols: async (chunk) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkSymbols', { sessionId, symbols: [...chunk] })
      },
      writeSpecs: async (chunk) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkSpecs', { sessionId, specs: [...chunk] })
      },
      writeReferenceFacts: async (chunk) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkReferenceFacts', { sessionId, facts: chunk })
      },
      writeObservations: async (chunk) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkObservations', {
          sessionId,
          observations: [...chunk],
        })
      },
      writeRelations: async (chunk) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkRelations', { sessionId, relations: [...chunk] })
      },
      replaceSpecCoverage: async (specIds) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkCoverageReplacement', {
          sessionId,
          specIds: [...specIds],
        })
      },
      removeFiles: async (paths) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkRemovals', { sessionId, filePaths: [...paths] })
      },
      removeDocuments: async (paths) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkRemovals', { sessionId, documentPaths: [...paths] })
      },
      removeSpecs: async (ids) => {
        assertWritable()
        await ensureReady()
        assertNotFinished()
        await this.client.sendRequest('stageBulkRemovals', { sessionId, specIds: [...ids] })
      },
      commit: async () => {
        assertWritable()
        state = 'committing'
        await ensureReady()
        assertNotFinished()
        try {
          const { onProgress, ...serializableMetadata } = metadata
          await this.client.sendRequest(
            'commitBulkIndex',
            { sessionId, metadata: serializableMetadata },
            onProgress,
          )
          finish()
        } catch (error) {
          finish()
          throw error
        }
      },
      rollback: async () => {
        assertWritable()
        state = 'rolling-back'
        await ensureReady()
        assertNotFinished()
        try {
          await this.client.sendRequest('rollbackBulkIndexSession', { sessionId })
        } catch {
          // Ignore rollback errors on closed worker
        } finally {
          finish()
        }
      },
    }
  }

  /**
   * Bulk loads graph entities into the SQLite worker through progressive
   * chunked staging and a single atomic commit.
   *
   * @param options - Bulk data payload and options.
   * @returns Promise resolving when the bulk load commits.
   */
  async bulkLoad(options: SqliteBulkLoadOptions): Promise<void> {
    const session = this.beginBulkIndexSession({
      ...(options.vcsRef === undefined ? {} : { vcsRef: options.vcsRef }),
      ...(options.graphFingerprint === undefined
        ? {}
        : { graphFingerprint: options.graphFingerprint }),
      ...(options.indexedWorkspaces === undefined
        ? {}
        : { indexedWorkspaces: options.indexedWorkspaces }),
      ...(options.clearGraphStaleLatch === undefined
        ? {}
        : { clearGraphStaleLatch: options.clearGraphStaleLatch }),
      ...(options.rebuildSearchIndexes === undefined
        ? {}
        : { rebuildSearchIndexes: options.rebuildSearchIndexes }),
      ...(options.onProgress === undefined ? {} : { onProgress: options.onProgress }),
    })
    try {
      for (const chunk of chunkArray(options.files, BULK_RPC_CHUNK_SIZE)) {
        await session.writeFiles(chunk)
      }
      if (options.documents !== undefined) {
        for (const chunk of chunkArray(options.documents, BULK_RPC_CHUNK_SIZE)) {
          await session.writeDocuments(chunk)
        }
      }
      for (const chunk of chunkArray(options.symbols, BULK_RPC_CHUNK_SIZE)) {
        await session.writeSymbols(chunk)
      }
      for (const chunk of chunkArray(options.specs, BULK_RPC_CHUNK_SIZE)) {
        await session.writeSpecs(chunk)
      }
      for (const chunk of chunkArray(options.relations, BULK_RPC_CHUNK_SIZE)) {
        await session.writeRelations(chunk)
      }
      if (options.observations !== undefined) {
        for (const chunk of chunkArray(options.observations, BULK_RPC_CHUNK_SIZE)) {
          await session.writeObservations(chunk)
        }
      }
      await session.commit()
    } catch (error) {
      await session.rollback().catch(() => {})
      throw error
    }
  }
}
