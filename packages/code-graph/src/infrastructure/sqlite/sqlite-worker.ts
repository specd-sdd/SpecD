import { parentPort } from 'node:worker_threads'
import { SQLiteGraphDatabase } from './sqlite-graph-database.js'
import {
  type OpenWorkerPayload,
  type SerializableIndexWriteSessionMetadata,
  type SerializedErrorPayload,
  type SQLiteWorkerProgressEvent,
  type SQLiteWorkerRequest,
  type SQLiteWorkerResponse,
} from './sqlite-worker-protocol.js'
import { type FileCategory, type FileNode } from '../../domain/value-objects/file-node.js'
import { type DocumentNode } from '../../domain/value-objects/document-node.js'
import { type SymbolNode } from '../../domain/value-objects/symbol-node.js'
import { type SpecNode } from '../../domain/value-objects/spec-node.js'
import { type Relation } from '../../domain/value-objects/relation.js'
import { type RelationType } from '../../domain/value-objects/relation-type.js'
import { type SymbolQuery } from '../../domain/value-objects/symbol-query.js'
import { type SearchOptions } from '../../domain/value-objects/search-options.js'
import { type SourceContentCandidateQuery } from '../../domain/value-objects/source-search.js'
import { SpecNotFoundError } from '../../domain/errors/spec-not-found-error.js'
import { BulkSessionStateError } from '../../domain/errors/bulk-session-state-error.js'
import { GraphStorageRecoveryRequiredError } from '../../domain/errors/graph-storage-recovery-required-error.js'
import {
  type IndexedInputObservation,
  type IndexedResourceKey,
  type MarkIndexedInputStaleInput,
  type UpdateIndexedInputObservationInput,
} from '../../domain/value-objects/indexed-input-freshness.js'
import {
  type ImpactFrontierQuery,
  type LocalBindingLookup,
  type LogicalSymbolLookup,
  type PublicBindingLookup,
  type ReferenceFactsWrite,
} from '../../domain/ports/graph-store.js'

/**
 * Serializes an error or thrown value into a transferable structured error payload.
 *
 * @param error - The caught error or thrown value.
 * @returns Serialized error payload with error name, message, stack, and codes.
 */
export function serializeError(error: unknown): SerializedErrorPayload {
  if (error instanceof Error) {
    const err = error as Error & { code?: string; sqliteCode?: string }
    const details: Record<string, unknown> = {}
    if (error instanceof SpecNotFoundError && typeof error.specId === 'string') {
      details.specId = error.specId
    } else if (error instanceof GraphStorageRecoveryRequiredError) {
      details.recoveryReason = error.reason
    }
    return {
      name: err.name || 'Error',
      message: err.message,
      stack: err.stack,
      code: typeof err.code === 'string' ? err.code : undefined,
      sqliteCode: typeof err.sqliteCode === 'string' ? err.sqliteCode : undefined,
      ...(Object.keys(details).length > 0 ? { details } : {}),
    }
  }
  return {
    name: 'Error',
    message: String(error),
  }
}

/**
 * Worker-side metadata for a TEMP-table-backed bulk index session.
 * All staged rows live in SQLite TEMP tables rather than worker JS arrays.
 */
interface WorkerBulkSession {
  hasReferenceFacts: boolean
  hasObservations: boolean
  hasScopedCoverageReplacement: boolean
}

const bulkSessions = new Map<string, WorkerBulkSession>()

/**
 * Creates a new worker-side bulk staging session. Only `beginBulkIndexSession`
 * is allowed to create a session; staging operations must target an existing one.
 *
 * @param sessionId - Unique identifier of the bulk index session.
 * @returns The freshly created bulk session state.
 * @throws {BulkSessionStateError} When a session with the same id already exists.
 */
function createBulkSession(sessionId: string): WorkerBulkSession {
  const session: WorkerBulkSession = {
    hasReferenceFacts: false,
    hasObservations: false,
    hasScopedCoverageReplacement: false,
  }
  bulkSessions.set(sessionId, session)
  return session
}

/**
 * Requires an existing worker-side bulk staging session. A session removed by
 * commit, rollback, close, clear, or recreate can never be resurrected by a
 * staging operation.
 *
 * @param sessionId - Unique identifier of the bulk index session.
 * @returns The staged bulk session metadata for the given id.
 * @throws {BulkSessionStateError} When no session with the given id exists.
 */
function requireBulkSession(sessionId: string): WorkerBulkSession {
  const session = bulkSessions.get(sessionId)
  if (!session) {
    throw new BulkSessionStateError(`Bulk index session "${sessionId}" not found or expired`)
  }
  return session
}

/**
 * Dispatches and handles an incoming SQLite worker request on the given database instance.
 *
 * @param database - The synchronous SQLiteGraphDatabase instance owned by the worker.
 * @param message - The worker request message received from the host.
 * @param postMessage - The callback to post the response back to the parent thread.
 * @returns Promise resolving when the message has been dispatched and response sent.
 */
export async function handleMessage(
  database: SQLiteGraphDatabase,
  message: SQLiteWorkerRequest,
  postMessage: (response: SQLiteWorkerResponse) => void,
): Promise<void> {
  const { id, op, payload } = message
  try {
    let result: unknown = undefined
    switch (op) {
      case 'open': {
        const p = payload as OpenWorkerPayload
        await database.open(p.storagePath, p.runtime)
        break
      }
      case 'close': {
        bulkSessions.clear()
        database.close()
        break
      }
      case 'recreate': {
        bulkSessions.clear()
        await database.recreate()
        break
      }
      case 'clear': {
        if (bulkSessions.size > 0) {
          bulkSessions.clear()
          try {
            database.rollbackBulkStagingSession()
          } catch {
            // ignore if db not open
          }
        }
        database.clear()
        break
      }
      case 'queryImpactFrontier': {
        const p = payload as { input: ImpactFrontierQuery }
        result = database.queryImpactFrontier(p.input)
        break
      }
      case 'getFile': {
        const p = payload as { filePath: string }
        result = database.getFile(p.filePath)
        break
      }
      case 'findFilesByProjectRelativePath': {
        const p = payload as { projectRelativePath: string }
        result = database.findFilesByProjectRelativePath(p.projectRelativePath)
        break
      }
      case 'getDocument': {
        const p = payload as { documentId: string }
        result = database.getDocument(p.documentId)
        break
      }
      case 'findDocumentsByProjectRelativePath': {
        const p = payload as { projectRelativePath: string }
        result = database.findDocumentsByProjectRelativePath(p.projectRelativePath)
        break
      }
      case 'getSymbol': {
        const p = payload as { symbolId: string }
        result = database.getSymbol(p.symbolId)
        break
      }
      case 'getSymbolsByIds': {
        const p = payload as { symbolIds: readonly string[] }
        result = database.getSymbolsByIds(p.symbolIds)
        break
      }
      case 'getIncomingSymbolRelations': {
        const p = payload as {
          symbolIds: readonly string[]
          relationTypes: readonly RelationType[]
        }
        result = database.getIncomingSymbolRelations(p.symbolIds, p.relationTypes)
        break
      }
      case 'getOutgoingSymbolRelations': {
        const p = payload as {
          symbolIds: readonly string[]
          relationTypes: readonly RelationType[]
        }
        result = database.getOutgoingSymbolRelations(p.symbolIds, p.relationTypes)
        break
      }
      case 'getFilesByPaths': {
        const p = payload as { filePaths: readonly string[] }
        result = database.getFilesByPaths(p.filePaths)
        break
      }
      case 'getFileSummariesByPaths': {
        const p = payload as { filePaths: readonly string[] }
        result = database.getFileSummariesByPaths(p.filePaths)
        break
      }
      case 'getDocumentsByPaths': {
        const p = payload as { documentPaths: readonly string[] }
        result = database.getDocumentsByPaths(p.documentPaths)
        break
      }
      case 'getSpecsByIds': {
        const p = payload as { specIds: readonly string[] }
        result = database.getSpecsByIds(p.specIds)
        break
      }
      case 'findSymbols': {
        const p = payload as { query: SymbolQuery }
        result = database.findSymbols(p.query)
        break
      }
      case 'getSpec': {
        const p = payload as { specId: string }
        result = database.getSpec(p.specId)
        break
      }
      case 'getSpecDependencies': {
        const p = payload as { specId: string }
        result = database.getSpecDependencies(p.specId)
        break
      }
      case 'getSpecDependents': {
        const p = payload as { specId: string }
        result = database.getSpecDependents(p.specId)
        break
      }
      case 'getCoveredFiles': {
        const p = payload as { specId: string }
        result = database.getCoveredFiles(p.specId)
        break
      }
      case 'getCoveringSpecsForFile': {
        const p = payload as { filePath: string }
        result = database.getCoveringSpecsForFile(p.filePath)
        break
      }
      case 'getCoveringSpecsForFiles': {
        const p = payload as { filePaths: readonly string[] }
        result = database.getCoveringSpecsForFiles(p.filePaths)
        break
      }
      case 'getCoveredSymbols': {
        const p = payload as { specId: string }
        result = database.getCoveredSymbols(p.specId)
        break
      }
      case 'getCoveringSpecsForSymbol': {
        const p = payload as { logicalSymbolId: string }
        result = database.getCoveringSpecsForSymbol(p.logicalSymbolId)
        break
      }
      case 'getCoveringSpecsForSymbols': {
        const p = payload as { logicalSymbolIds: readonly string[] }
        result = database.getCoveringSpecsForSymbols(p.logicalSymbolIds)
        break
      }
      case 'getCallers': {
        const p = payload as { symbolId: string }
        result = database.getCallers(p.symbolId)
        break
      }
      case 'getCallees': {
        const p = payload as { symbolId: string }
        result = database.getCallees(p.symbolId)
        break
      }
      case 'getImporters': {
        const p = payload as { filePath: string }
        result = database.getImporters(p.filePath)
        break
      }
      case 'getImportees': {
        const p = payload as { filePath: string }
        result = database.getImportees(p.filePath)
        break
      }
      case 'findDirectlyAffectedFiles': {
        const p = payload as { filePaths: readonly string[] }
        result = database.findDirectlyAffectedFiles(p.filePaths)
        break
      }
      case 'getExtenders': {
        const p = payload as { symbolId: string }
        result = database.getExtenders(p.symbolId)
        break
      }
      case 'getExtendedTargets': {
        const p = payload as { symbolId: string }
        result = database.getExtendedTargets(p.symbolId)
        break
      }
      case 'getImplementors': {
        const p = payload as { symbolId: string }
        result = database.getImplementors(p.symbolId)
        break
      }
      case 'getImplementedTargets': {
        const p = payload as { symbolId: string }
        result = database.getImplementedTargets(p.symbolId)
        break
      }
      case 'getOverriders': {
        const p = payload as { symbolId: string }
        result = database.getOverriders(p.symbolId)
        break
      }
      case 'getOverriddenTargets': {
        const p = payload as { symbolId: string }
        result = database.getOverriddenTargets(p.symbolId)
        break
      }
      case 'getExportedSymbols': {
        const p = payload as { filePath: string }
        result = database.getExportedSymbols(p.filePath)
        break
      }
      case 'getIncomingSymbolDependencies': {
        result = database.getIncomingSymbolDependencies()
        break
      }
      case 'getFileImporterCounts': {
        const p = payload as { categories?: readonly FileCategory[] }
        result = database.getFileImporterCounts(p)
        break
      }
      case 'getAllFiles': {
        result = database.getAllFiles()
        break
      }
      case 'getAllDocuments': {
        result = database.getAllDocuments()
        break
      }
      case 'getAllSpecs': {
        result = database.getAllSpecs()
        break
      }
      case 'getAllFileSummaries': {
        result = database.getAllFileSummaries()
        break
      }
      case 'getAllDocumentSummaries': {
        result = database.getAllDocumentSummaries()
        break
      }
      case 'getAllSpecSummaries': {
        result = database.getAllSpecSummaries()
        break
      }
      case 'findSymbolSummaries': {
        const p = payload as { query: SymbolQuery }
        result = database.findSymbolSummaries(p.query)
        break
      }
      case 'getAllReferenceFacts': {
        result = database.getAllReferenceFacts()
        break
      }
      case 'findLogicalSymbolsByIds': {
        const p = payload as { ids: readonly string[] }
        result = database.findLogicalSymbolsByIds(p.ids)
        break
      }
      case 'findDeclarations': {
        const p = payload as { logicalSymbolIds: readonly string[] }
        result = database.findDeclarations(p.logicalSymbolIds)
        break
      }
      case 'findLogicalDeclarationsByDeclarationIds': {
        const p = payload as { declarationSymbolIds: readonly string[] }
        result = database.findLogicalDeclarationsByDeclarationIds(p.declarationSymbolIds)
        break
      }
      case 'findPublicBindingsByExportedNames': {
        const p = payload as { exportedNames: readonly string[] }
        result = database.findPublicBindingsByExportedNames(p.exportedNames)
        break
      }
      case 'getStatistics': {
        result = database.getStatistics()
        break
      }
      case 'searchSymbols': {
        const p = payload as { query: string; options: SearchOptions }
        result = database.searchSymbols(p.query, p.options)
        break
      }
      case 'searchSpecs': {
        const p = payload as { query: string; options: SearchOptions }
        result = database.searchSpecs(p.query, p.options)
        break
      }
      case 'searchDocuments': {
        const p = payload as { query: string; options: SearchOptions }
        result = database.searchDocuments(p.query, p.options)
        break
      }
      case 'searchSourceCandidates': {
        const p = payload as { query: SourceContentCandidateQuery }
        result = database.searchSourceCandidates(p.query)
        break
      }
      case 'upsertFile': {
        const p = payload as {
          file: FileNode
          symbols: SymbolNode[]
          relations: Relation[]
          referenceFacts?: ReferenceFactsWrite | undefined
        }
        database.upsertFile(p.file, p.symbols, p.relations, p.referenceFacts)
        break
      }
      case 'removeFile': {
        const p = payload as { filePath: string }
        database.removeFile(p.filePath)
        break
      }
      case 'upsertDocument': {
        const p = payload as { document: DocumentNode }
        database.upsertDocument(p.document)
        break
      }
      case 'removeDocument': {
        const p = payload as { documentPath: string }
        database.removeDocument(p.documentPath)
        break
      }
      case 'upsertSpec': {
        const p = payload as { spec: SpecNode; relations: Relation[] }
        database.upsertSpec(p.spec, p.relations)
        break
      }
      case 'removeSpec': {
        const p = payload as { specId: string }
        database.removeSpec(p.specId)
        break
      }
      case 'removeSpecs': {
        const p = payload as { specIds: readonly string[] }
        database.removeSpecs(p.specIds)
        break
      }
      case 'addRelations': {
        const p = payload as { relations: Relation[] }
        database.addRelations(p.relations)
        break
      }
      case 'readStorageGenerationSnapshot': {
        result = database.readStorageGenerationSnapshot()
        break
      }
      case 'rotateStorageGeneration': {
        const p = payload as { expectedGeneration: string }
        result = database.rotateStorageGeneration(p.expectedGeneration)
        break
      }
      case 'getIndexedInputObservations': {
        const p = payload as { resources: readonly IndexedResourceKey[] }
        result = database.getIndexedInputObservations(p.resources)
        break
      }
      case 'markIndexedInputsStale': {
        const p = payload as { updates: readonly MarkIndexedInputStaleInput[] }
        database.markIndexedInputsStale(p.updates)
        break
      }
      case 'updateIndexedInputObservation': {
        const p = payload as { updates: readonly UpdateIndexedInputObservationInput[] }
        database.updateIndexedInputObservation(p.updates)
        break
      }
      case 'readFreshnessLatches': {
        const p = payload as { workspaces: readonly string[] }
        result = database.readFreshnessLatches(p.workspaces)
        break
      }
      case 'markWorkspacesAndGraphStaleSinceLastIndex': {
        const p = payload as { workspaces: readonly string[] }
        database.markWorkspacesAndGraphStaleSinceLastIndex(p.workspaces)
        break
      }
      case 'replaceReferenceFacts': {
        const p = payload as { facts: ReferenceFactsWrite }
        database.replaceReferenceFacts(p.facts)
        break
      }
      case 'findLogicalSymbols': {
        const p = payload as { lookups: readonly LogicalSymbolLookup[] }
        result = database.findLogicalSymbols(p.lookups)
        break
      }
      case 'findLogicalSymbolsByQualifiedNames': {
        const p = payload as { qualifiedNames: readonly string[] }
        result = database.findLogicalSymbolsByQualifiedNames(p.qualifiedNames)
        break
      }
      case 'findLogicalDeclarations': {
        const p = payload as { logicalSymbolIds: readonly string[] }
        result = database.findLogicalDeclarations(p.logicalSymbolIds)
        break
      }
      case 'findPublicBindings': {
        const p = payload as { lookups: readonly PublicBindingLookup[] }
        result = database.findPublicBindings(p.lookups)
        break
      }
      case 'findLocalBindings': {
        const p = payload as { lookups: readonly LocalBindingLookup[] }
        result = database.findLocalBindings(p.lookups)
        break
      }
      case 'findResolutionSteps': {
        const p = payload as { fromIds: readonly string[] }
        result = database.findResolutionSteps(p.fromIds)
        break
      }
      case 'findIndexCoverage': {
        const p = payload as { filePaths: readonly string[] }
        result = database.findIndexCoverage(p.filePaths)
        break
      }
      case 'getAllIndexCoverage': {
        result = database.getAllIndexCoverage()
        break
      }
      case 'rebuildFtsIndexes': {
        database.rebuildFtsIndexes()
        break
      }
      case 'beginBulkIndexSession': {
        const p = payload as { sessionId: string }
        if (bulkSessions.has(p.sessionId)) {
          throw new BulkSessionStateError(`Bulk index session "${p.sessionId}" already exists`)
        }
        if (bulkSessions.size > 0) {
          throw new BulkSessionStateError(
            'Another bulk index session is already active on this SQLite worker',
          )
        }
        database.beginBulkStagingSession()
        createBulkSession(p.sessionId)
        break
      }
      case 'stageBulkFiles': {
        const p = payload as { sessionId: string; files: FileNode[] }
        requireBulkSession(p.sessionId)
        database.stageBulkFiles(p.files)
        break
      }
      case 'stageBulkDocuments': {
        const p = payload as { sessionId: string; documents: DocumentNode[] }
        requireBulkSession(p.sessionId)
        database.stageBulkDocuments(p.documents)
        break
      }
      case 'stageBulkSymbols': {
        const p = payload as { sessionId: string; symbols: SymbolNode[] }
        requireBulkSession(p.sessionId)
        database.stageBulkSymbols(p.symbols)
        break
      }
      case 'stageBulkSpecs': {
        const p = payload as { sessionId: string; specs: SpecNode[] }
        requireBulkSession(p.sessionId)
        database.stageBulkSpecs(p.specs)
        break
      }
      case 'stageBulkRelations': {
        const p = payload as { sessionId: string; relations: Relation[] }
        requireBulkSession(p.sessionId)
        database.stageBulkRelations(p.relations)
        break
      }
      case 'stageBulkReferenceFacts': {
        const p = payload as { sessionId: string; facts: ReferenceFactsWrite }
        const session = requireBulkSession(p.sessionId)
        session.hasReferenceFacts = true
        database.stageBulkReferenceFacts(p.facts)
        break
      }
      case 'stageBulkObservations': {
        const p = payload as { sessionId: string; observations: IndexedInputObservation[] }
        const session = requireBulkSession(p.sessionId)
        if (p.observations.length > 0) session.hasObservations = true
        database.stageBulkObservations(p.observations)
        break
      }
      case 'stageBulkCoverageReplacement': {
        const p = payload as { sessionId: string; specIds: string[] }
        const session = requireBulkSession(p.sessionId)
        database.stageBulkRemovals('coverage', p.specIds)
        session.hasScopedCoverageReplacement = true
        break
      }
      case 'stageBulkRemovals': {
        const p = payload as {
          sessionId: string
          filePaths?: string[]
          documentPaths?: string[]
          specIds?: string[]
        }
        requireBulkSession(p.sessionId)
        if (p.filePaths?.length) database.stageBulkRemovals('file', p.filePaths)
        if (p.documentPaths?.length) database.stageBulkRemovals('document', p.documentPaths)
        if (p.specIds?.length) database.stageBulkRemovals('spec', p.specIds)
        break
      }
      case 'commitBulkIndex': {
        const p = payload as {
          sessionId: string
          metadata?: SerializableIndexWriteSessionMetadata
        }
        const session = requireBulkSession(p.sessionId)
        try {
          database.commitBulkStagingSession(
            {
              ...(p.metadata ?? {}),
              hasReferenceFacts: session.hasReferenceFacts,
              hasObservations: session.hasObservations,
              hasScopedCoverageReplacement: session.hasScopedCoverageReplacement,
            },
            (stage: string) => {
              const progressEvent: SQLiteWorkerProgressEvent = {
                id,
                type: 'progress',
                stage,
              }
              postMessage(progressEvent)
            },
          )
        } finally {
          bulkSessions.delete(p.sessionId)
        }
        break
      }
      case 'rollbackBulkIndexSession': {
        const p = payload as { sessionId: string }
        requireBulkSession(p.sessionId)
        try {
          database.rollbackBulkStagingSession()
        } finally {
          bulkSessions.delete(p.sessionId)
        }
        break
      }
      default: {
        throw new Error(`Unknown SQLite worker operation: ${String(op)}`)
      }
    }

    postMessage({
      id,
      type: 'result',
      result,
    })
  } catch (error) {
    postMessage({
      id,
      type: 'error',
      error: serializeError(error),
    })
  }
}

// If executing inside a real Worker thread
if (parentPort !== null) {
  const database = new SQLiteGraphDatabase()
  let dispatchQueue: Promise<void> = Promise.resolve()

  parentPort.on('message', (message: SQLiteWorkerRequest) => {
    dispatchQueue = dispatchQueue
      .then(() =>
        handleMessage(database, message, (response) => {
          parentPort?.postMessage(response)
        }),
      )
      .then(() => {
        // Closing the port releases the worker's final event-loop handle after
        // the close acknowledgement has been queued. This lets native SQLite
        // tear down cooperatively instead of being interrupted by terminate().
        if (message.op === 'close') {
          parentPort?.removeAllListeners('message')
          parentPort?.close()
          parentPort?.unref()
        }
      })
      .catch((error) => {
        parentPort?.postMessage({
          id: message.id,
          type: 'error',
          error: serializeError(error),
        })
      })
  })
}
