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
} from '../../domain/services/reference-fact-order.js'
import { type SymbolSearchHit } from '../../domain/value-objects/symbol-search-hit.js'
import { buildSymbolPreview } from '../../domain/services/build-symbol-preview.js'
import { matchesFilePattern } from '../../domain/services/matches-file-pattern.js'
import { mkdirSync, rmSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { StoreNotOpenError } from '../../domain/errors/store-not-open-error.js'
import { GraphSchemaIncompatibleError } from '../../domain/errors/graph-schema-incompatible-error.js'
import {
  GraphStorageRecoveryRequiredError,
  type GraphStorageRecoveryReason,
} from '../../domain/errors/graph-storage-recovery-required-error.js'
import { GraphStoreRecreateRequiresClosedError } from '../../domain/errors/graph-store-recreate-requires-closed-error.js'
import { expandSearchQuery } from '../../domain/services/expand-search-query.js'
import { expandSymbolName } from '../../domain/services/expand-symbol-name.js'
import { matchesExclude } from '../../domain/services/matches-exclude.js'
import { splitWorkspaceIdentity } from '../../domain/services/split-workspace-identity.js'
import { createDocumentNode, type DocumentNode } from '../../domain/value-objects/document-node.js'
import {
  createFileNode,
  FILE_CATEGORIES,
  type FileNode,
  type FileCategory,
} from '../../domain/value-objects/file-node.js'
import { resolveAdmittedCategories } from '../../domain/value-objects/impact-result.js'
import { type GraphStatistics } from '../../domain/value-objects/graph-statistics.js'
import { createRelation, type Relation } from '../../domain/value-objects/relation.js'
import {
  RelationType,
  SYMBOL_DEPENDENCY_RELATION_TYPES,
  type RelationType as RelationTypeValue,
} from '../../domain/value-objects/relation-type.js'
import {
  type FileSummary,
  type DocumentSummary,
  type SpecSummary,
  type SymbolSummary,
  type IncomingSymbolDependency,
} from '../../domain/ports/graph-store.js'
import { type SymbolKind } from '../../domain/value-objects/symbol-kind.js'
import { type SearchOptions } from '../../domain/value-objects/search-options.js'
import { createSpecNode, type SpecNode } from '../../domain/value-objects/spec-node.js'
import { createSymbolNode, type SymbolNode } from '../../domain/value-objects/symbol-node.js'
import { type SymbolQuery } from '../../domain/value-objects/symbol-query.js'
import {
  MemberAccessor,
  MemberDispatch,
  MemberKind,
  type LocalBinding,
  type LogicalSymbol,
  type MemberSemantics,
  type PublicBinding,
  type ResolutionStep,
  DeclarationOccurrenceForm,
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
import {
  type ImpactFrontierQuery,
  type ImpactFrontierResult,
  type LocalBindingLookup,
  type LogicalDeclaration,
  type LogicalSymbolLookup,
  type PublicBindingLookup,
  type ReferenceFactsWrite,
  type StorageGenerationSnapshot,
} from '../../domain/ports/graph-store.js'
import { REQUIRED_COLUMNS, SQLITE_SCHEMA_DDL, SQLITE_SCHEMA_VERSION } from './schema.js'
import {
  buildTrigramOrQuery,
  toSqliteAsciiLower,
  toSymbolIdentityComponents,
} from './symbol-identity-normalization.js'
import {
  ensureStorageGeneration,
  readStorageGeneration,
  retryLocked,
  rotateStorageGeneration,
} from '../storage-generation.js'
import { type SqliteRuntimeDescriptor } from './sqlite-runtime-descriptor.js'
import { type BulkIndexPayload } from './sqlite-worker-protocol.js'

/**
 * Type representing sqlite bind value.
 */
type SqliteBindValue = unknown

/**
 * Represents sqlite statement.
 */
interface SqliteStatement {
  run(...params: SqliteBindValue[]): unknown
  get(...params: SqliteBindValue[]): unknown
  all(...params: SqliteBindValue[]): unknown[]
  iterate(...params: SqliteBindValue[]): IterableIterator<unknown>
}

/**
 * Commit metadata for a TEMP-table-backed bulk staging session.
 */
export interface BulkStagingCommitOptions {
  readonly replaceCodeGraph?: boolean
  readonly rebuildSearchIndexes?: boolean
  readonly vcsRef?: string
  readonly graphFingerprint?: string
  readonly indexedWorkspaces?: readonly string[]
  readonly clearGraphStaleLatch?: boolean
  readonly hasReferenceFacts?: boolean
  readonly hasObservations?: boolean
  readonly hasScopedCoverageReplacement?: boolean
}

const BULK_STAGE_TABLES = [
  'stage_removals',
  'stage_files',
  'stage_documents',
  'stage_symbols',
  'stage_specs',
  'stage_relations',
  'stage_logical_symbols',
  'stage_logical_declarations',
  'stage_public_bindings',
  'stage_local_bindings',
  'stage_resolution_steps',
  'stage_index_coverage',
  'stage_observations',
] as const

const SYMBOL_SUMMARY_ROW_COLUMNS =
  'id, name, kind, file_path, parent_id, line, column_number, end_line, end_column, return_principal_logical_id, return_principal_requires_unwrap'

/**
 * Represents sqlite database.
 */
interface SqliteDatabase {
  readonly open: boolean
  close(): void
  exec(sql: string): void
  function(name: string, implementation: (a: unknown, b: unknown, c: unknown) => unknown): unknown
  pragma(pragma: string): unknown
  prepare(sql: string): SqliteStatement
  transaction<TArgs extends unknown[]>(fn: (...args: TArgs) => void): (...args: TArgs) => void
}

/** Identifier and ranking columns of one retained spec or document search row. */
interface RankedSearchRow {
  readonly id: string
  readonly identity_tier: number
  readonly identity_token_hits: number
  readonly identity_match_strength: number
  readonly text_score: number
}

/** Persisted spec columns read for one retained search row. */
interface SpecSearchRow {
  readonly id: string
  readonly spec_id: string
  readonly path: string
  readonly title: string
  readonly description: string
  readonly content_hash: string
  readonly content: string
  readonly depends_on_json: string
  readonly workspace: string
}

/** Persisted document columns read for one retained search row. */
interface DocumentSearchRow {
  readonly id: string
  readonly path: string
  readonly project_relative_path: string
  readonly content_hash: string
  readonly content: string
  readonly workspace: string
}

/** Accept/reject rule applied by the `specd_search_accepts` SQL function. */
type SearchPredicate = (path: string, projectRelativePath: string | null, extra: string) => boolean

/**
 * Normalises a search limit so SQLite never receives a negative (unlimited) value.
 * @param limit - Requested limit.
 * @returns A non-negative integer.
 */
function toSearchLimit(limit: number | undefined): number {
  const requested = limit ?? 20
  return Number.isFinite(requested) ? Math.max(0, Math.trunc(requested)) : 0
}

/**
 * Represents sqlite database module.
 */
interface SqliteDatabaseModule {
  readonly default: new (path: string, options?: { readonly?: boolean | undefined }) => unknown
}

const SQLITE_BATCH_PARAMETER_LIMIT = 900

/**
 * Computes a positive SQLite batch chunk size from remaining bind slots.
 * @param fixedParameterCount - Bind positions not supplied by the primary values.
 * @param inputMultiplicity - Bind positions used by each primary value.
 * @returns A positive chunk size.
 * @throws {RangeError} When parameter accounting is invalid or exhausts the budget.
 */
function getSqliteInputChunkSize(fixedParameterCount: number, inputMultiplicity = 1): number {
  if (
    !Number.isInteger(fixedParameterCount) ||
    fixedParameterCount < 0 ||
    !Number.isInteger(inputMultiplicity) ||
    inputMultiplicity < 1
  ) {
    throw new RangeError('Invalid SQLite batch parameter accounting')
  }
  const chunkSize = Math.floor(
    (SQLITE_BATCH_PARAMETER_LIMIT - fixedParameterCount) / inputMultiplicity,
  )
  if (chunkSize < 1) throw new RangeError('SQLite batch parameter budget exhausted')
  return chunkSize
}
const SYMBOL_ROW_COLUMNS =
  'id, name, kind, file_path, project_relative_path, parent_id, line, column_number, end_line, end_column, selection_start_line, selection_start_column, selection_end_line, selection_end_column, comment, declaration_text, return_type_text, return_type_supplement, throws_text, throws_supplement, return_principal_logical_id, return_principal_requires_unwrap'

/**
 * Converts a SqliteRuntimeDescriptor modulePath into a dynamic-import target.
 * Absolute filesystem paths become `file:` URLs so Windows drive letters are not
 * misread as URL schemes. Package specifiers and already-qualified URLs pass through.
 * @param modulePath - Path or module specifier from the runtime descriptor.
 * @returns Specifier safe for `import()`.
 */
export function resolveSqliteModuleImportTarget(modulePath: string): string {
  const trimmed = modulePath.trim()
  if (trimmed.startsWith('file:') || trimmed.startsWith('data:') || trimmed.startsWith('node:')) {
    return trimmed
  }
  if (isAbsolute(trimmed)) {
    return pathToFileURL(trimmed).href
  }
  return trimmed
}

/** Raw SQLite row projected into a domain symbol. */
interface SymbolRow {
  readonly id: string
  readonly name: string
  readonly kind: string
  readonly file_path: string
  readonly project_relative_path: string
  readonly parent_id: string | null
  readonly line: number
  readonly column_number: number
  readonly end_line: number
  readonly end_column: number
  readonly selection_start_line: number
  readonly selection_start_column: number
  readonly selection_end_line: number
  readonly selection_end_column: number
  readonly comment: string | null
  readonly declaration_text?: string | null
  readonly return_type_text?: string | null
  readonly return_type_supplement?: string | null
  readonly throws_text?: string | null
  readonly throws_supplement?: string | null
  readonly return_principal_logical_id?: string | null
  readonly return_principal_requires_unwrap?: number | null
}

/**
 * Represents relation row.
 */
interface RelationRow {
  readonly source: string
  readonly target: string
  readonly type: string
  readonly metadata_json: string | null
}

/**
 * Represents logical symbol row.
 */
interface LogicalSymbolRow {
  readonly id: string
  readonly workspace: string
  readonly surface: string
  readonly name: string
  readonly space: LogicalSymbol['space']
  readonly owner_id: string | null
  readonly member_kind: string | null
  readonly member_dispatch: string | null
  readonly member_accessor: string | null
  readonly native_kind: string | null
  readonly qualified_name: string | null
}

/**
 * Represents logical declaration row.
 */
interface LogicalDeclarationRow {
  readonly logical_symbol_id: string
  readonly symbol_id: string
  readonly file_path: string
  readonly line: number
  readonly column_number: number
  readonly end_line: number | null
  readonly end_column: number | null
  readonly kind: LogicalDeclaration['declaration']['kind']
  readonly occurrence_form: string
}

/**
 * Represents public binding row.
 */
interface PublicBindingRow {
  readonly id: string
  readonly surface: string
  readonly exported_name: string
  readonly space: PublicBinding['space']
  readonly target_id: string | null
}

/**
 * Represents local binding row.
 */
interface LocalBindingRow {
  readonly id: string
  readonly file_path: string
  readonly scope_id: string
  readonly local_name: string
  readonly space: LocalBinding['space']
  readonly target_id: string | null
  readonly start_line: number
  readonly start_column: number
  readonly end_line: number
  readonly end_column: number
}

/**
 * Represents resolution step row.
 */
interface ResolutionStepRow {
  readonly from_id: string
  readonly to_id: string
  readonly kind: string
}

/**
 * Represents index coverage row.
 */
interface IndexCoverageRow {
  readonly file_path: string
  readonly content_hash: string | null
  readonly status: string
  readonly reason: string | null
  readonly capabilities_json: string
}

/**
 * Represents indexed input observation row.
 */
interface IndexedInputObservationRow {
  readonly workspace: string
  readonly resource_kind: IndexedInputObservation['resourceKind']
  readonly resource_id: string
  readonly input_kind: IndexedInputObservation['inputKind']
  readonly input_locator: string
  readonly indexed_content_hash: string
  readonly last_observed_mtime: number | null
  readonly last_observed_size: number | null
  readonly last_observed_revision: string | null
  readonly generation: string
  readonly stale: number
}

/**
 * Represents expanded identity search query.
 */
interface ExpandedIdentitySearchQuery {
  readonly normalizedQuery: string
  readonly rawTokens: readonly string[]
  readonly expandedTokens: readonly string[]
  readonly ftsQuery: string
}

/**
 * Represents identity ranking sql options.
 */
interface IdentityRankingSqlOptions {
  readonly canonicalExpr: string
  readonly canonicalComponentsExpr: string
  readonly alternateExpr?: string
  readonly alternateComponentsExpr?: string
  readonly normalizedQuery: string
  readonly rawTokens: readonly string[]
  readonly expandedTokens: readonly string[]
}

/**
 * Represents identity ranking sql.
 */
interface IdentityRankingSql {
  readonly selectSql: string
  readonly params: string[]
}

/**
 * Represents identity candidate predicate sql.
 */
interface IdentityCandidatePredicateSql {
  readonly sql: string
  readonly params: string[]
}

/**
 * Encapsulates synchronous SQLite database connection, statement cache,
 * schema lifecycle, queries, and atomic transactions.
 * Runs inside the dedicated Worker thread.
 */
export class SQLiteGraphDatabase {
  private static readonly SQLITE_BUSY_TIMEOUT_MS = 5000
  private db: SqliteDatabase | undefined
  private searchPredicate: SearchPredicate | undefined
  private _lastIndexedAt: string | undefined
  private _lastIndexedRef: string | null = null
  private _graphFingerprint: string | null = null
  private readonly preparedStatements = new Map<string, SqliteStatement>()

  private storagePath = ''
  private graphDir = ''
  private tmpDir = ''
  private dbPath = ''
  private runtime: SqliteRuntimeDescriptor | undefined

  /**
   * Executes open operation.
   *
   * @param storagePath - Storage path parameter.
   * @param runtime - Runtime parameter.
   */
  async open(storagePath: string, runtime?: SqliteRuntimeDescriptor): Promise<void> {
    if (this.db !== undefined) return
    this.storagePath = storagePath
    this.runtime = runtime
    this.graphDir = join(storagePath, 'graph')
    this.tmpDir = join(storagePath, 'tmp')
    this.dbPath = join(this.graphDir, 'code-graph.sqlite')

    mkdirSync(this.graphDir, { recursive: true })
    mkdirSync(this.tmpDir, { recursive: true })
    process.env.SQLITE_TMPDIR ??= this.tmpDir

    ensureStorageGeneration(this.storagePath)

    const DatabaseModule = (await this.loadDatabaseModule(runtime)).default
    let db: SqliteDatabase | undefined
    try {
      db = new DatabaseModule(this.dbPath) as SqliteDatabase
      this.assertExistingSchemaCompatible(db)
      this.configureDatabase(db)
      this.assertSchemaShape(db)
      this.db = db
      this.ensureSchemaVersion()
    } catch (error: unknown) {
      if (db?.open) db.close()
      this.db = undefined
      this.preparedStatements.clear()
      const recoveryReason = getStorageRecoveryReason(error)
      if (recoveryReason !== undefined) {
        throw new GraphStorageRecoveryRequiredError(
          error instanceof Error ? error.message : String(error),
          recoveryReason,
        )
      }
      throw error
    }
    this.loadMetadata()
  }

  /**
   * LoadDatabaseModule operation for load database module.
   *
   * @param runtime - Runtime parameter.
   * @returns Promise resolving to the result of load database module.
   */
  private async loadDatabaseModule(
    runtime?: SqliteRuntimeDescriptor,
  ): Promise<SqliteDatabaseModule> {
    if (runtime?.modulePath && runtime.modulePath.trim().length > 0) {
      const importTarget = resolveSqliteModuleImportTarget(runtime.modulePath)
      return (await import(importTarget)) as unknown as SqliteDatabaseModule
    }
    return (await import('better-sqlite3')) as unknown as SqliteDatabaseModule
  }

  /**
   * Executes close operation.
   *
   */
  close(): void {
    if (this.db === undefined) return
    this.db.close()
    this.db = undefined
    this.preparedStatements.clear()
  }

  /**
   * Executes recreate operation.
   * @returns A promise resolved after the closed database storage is removed.
   * @throws {GraphStoreRecreateRequiresClosedError} When the database remains open.
   */
  recreate(): Promise<void> {
    if (this.db !== undefined) {
      throw new GraphStoreRecreateRequiresClosedError()
    }
    const dbPath = join(this.graphDir, 'code-graph.sqlite')
    for (const suffix of ['', '-wal', '-shm']) {
      retryLocked(() => {
        rmSync(`${dbPath}${suffix}`, { force: true })
      })
    }
    rotateStorageGeneration(this.storagePath)
    this._lastIndexedAt = undefined
    this._lastIndexedRef = null
    this._graphFingerprint = null
    return Promise.resolve()
  }

  /**
   * Executes clear operation.
   *
   */
  clear(): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      this.clearLogicalGeneration(db)
    })()

    this._lastIndexedAt = undefined
    this._lastIndexedRef = null
    this._graphFingerprint = null
  }

  /**
   * Retrieves file.
   *
   * @param path - Path parameter.
   * @returns The result of get file.
   */
  getFile(path: string): FileNode | undefined {
    const row = this.statement(
      'SELECT path, project_relative_path, language, content_hash, workspace, category, description, content, namespace, namespace_separator FROM files WHERE path = ?',
    ).get(path) as
      | {
          path: string
          project_relative_path: string
          language: string
          content_hash: string
          workspace: string
          category?: string | null
          description: string | null
          content: string | null
          namespace?: string | null
          namespace_separator?: string | null
        }
      | undefined
    return row === undefined ? undefined : this.mapFileRow(row)
  }

  /**
   * Retrieves document.
   *
   * @param path - Path parameter.
   * @returns The result of get document.
   */
  getDocument(path: string): DocumentNode | undefined {
    const row = this.statement(
      'SELECT path, project_relative_path, content_hash, content, workspace FROM documents WHERE path = ?',
    ).get(path) as
      | {
          path: string
          project_relative_path: string
          content_hash: string
          content: string
          workspace: string
        }
      | undefined
    return row === undefined ? undefined : this.mapDocumentRow(row)
  }

  /**
   * Finds files by project relative path.
   *
   * @param projectRelativePath - Project relative path parameter.
   * @returns The result of find files by project relative path.
   */
  findFilesByProjectRelativePath(projectRelativePath: string): FileNode[] {
    const rows = this.statement(
      'SELECT path, project_relative_path, language, content_hash, workspace, category, description, content, namespace, namespace_separator FROM files WHERE project_relative_path = ?',
    ).all(projectRelativePath) as Array<{
      path: string
      project_relative_path: string
      language: string
      content_hash: string
      workspace: string
      category?: string | null
      description: string | null
      content: string | null
      namespace?: string | null
      namespace_separator?: string | null
    }>
    return rows.map((row) => this.mapFileRow(row))
  }

  /**
   * Finds documents by project relative path.
   *
   * @param projectRelativePath - Project relative path parameter.
   * @returns The result of find documents by project relative path.
   */
  findDocumentsByProjectRelativePath(projectRelativePath: string): DocumentNode[] {
    const rows = this.statement(
      'SELECT path, project_relative_path, content_hash, content, workspace FROM documents WHERE project_relative_path = ?',
    ).all(projectRelativePath) as Array<{
      path: string
      project_relative_path: string
      content_hash: string
      content: string
      workspace: string
    }>
    return rows.map((row) => this.mapDocumentRow(row))
  }

  /**
   * Retrieves symbol.
   *
   * @param id - Id parameter.
   * @returns The result of get symbol.
   */
  getSymbol(id: string): SymbolNode | undefined {
    const row = this.statement(`SELECT ${SYMBOL_ROW_COLUMNS} FROM symbols WHERE id = ?`).get(id) as
      | {
          id: string
          name: string
          kind: string
          file_path: string
          project_relative_path: string
          parent_id: string | null
          line: number
          column_number: number
          end_line: number
          end_column: number
          selection_start_line: number
          selection_start_column: number
          selection_end_line: number
          selection_end_column: number
          comment: string | null
          declaration_text?: string | null
          return_type_text?: string | null
          return_type_supplement?: string | null
          throws_text?: string | null
          throws_supplement?: string | null
          return_principal_logical_id?: string | null
          return_principal_requires_unwrap?: number | null
        }
      | undefined
    return row === undefined ? undefined : this.mapSymbolRow(row)
  }

  /**
   * Retrieves a deterministic logical batch of symbols.
   * @param symbolIds - Symbol identifiers to retrieve.
   * @returns Existing symbols in first requested-id order.
   */
  getSymbolsByIds(symbolIds: readonly string[]): SymbolNode[] {
    const uniqueIds = [...new Set(symbolIds)]
    if (uniqueIds.length === 0) return []

    const symbolsById = new Map<string, SymbolNode>()
    for (const ids of chunksOf(uniqueIds, SQLITE_BATCH_PARAMETER_LIMIT)) {
      const placeholders = ids.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT ${SYMBOL_ROW_COLUMNS} FROM symbols WHERE id IN (${placeholders})`,
      ).all(...ids) as SymbolRow[]
      for (const row of rows) symbolsById.set(row.id, this.mapSymbolRow(row))
    }

    return uniqueIds.flatMap((id) => {
      const symbol = symbolsById.get(id)
      return symbol === undefined ? [] : [symbol]
    })
  }

  /**
   * Retrieves traversal relations targeting a logical symbol batch.
   * @param symbolIds - Target symbol identifiers to match.
   * @param relationTypes - Relation types to include.
   * @returns Matching relations in deterministic order.
   */
  getIncomingSymbolRelations(
    symbolIds: readonly string[],
    relationTypes: readonly RelationTypeValue[],
  ): Relation[] {
    return this.getSymbolRelationsBatch('target', symbolIds, relationTypes)
  }

  /**
   * Retrieves traversal relations originating from a logical symbol batch.
   * @param symbolIds - Source symbol identifiers to match.
   * @param relationTypes - Relation types to include.
   * @returns Matching relations in deterministic order.
   */
  getOutgoingSymbolRelations(
    symbolIds: readonly string[],
    relationTypes: readonly RelationTypeValue[],
  ): Relation[] {
    return this.getSymbolRelationsBatch('source', symbolIds, relationTypes)
  }

  /**
   * Selects one filtered, deterministic impact frontier entirely in SQLite.
   *
   * Each relation is admitted only when its neighboring endpoint belongs to
   * the requested resource category and satisfies the optional kind and
   * workspace constraints. Result types control hydration, not relation
   * admission, so callers can still traverse and aggregate from the returned
   * relation evidence without receiving unrequested resource rows.
   *
   * @param input - Current traversal frontier, orientation, and filters.
   * @returns Admitted relations and only the requested hydrated resources.
   */
  queryImpactFrontier(input: ImpactFrontierQuery): ImpactFrontierResult {
    const frontier = [...new Set(input.frontier)].sort()
    const relationTypes = [...new Set(input.relationTypes)].sort()
    if (frontier.length === 0 || relationTypes.length === 0) {
      return { relations: [], symbols: [], files: [], specs: [] }
    }

    const relationRows = new Map<string, RelationRow>()
    const neighborIds = new Set<string>()
    const omittedTestFiles = new Set<string>()
    const omittedIgnoredFiles = new Set<string>()

    const directions =
      input.direction === 'both'
        ? (['upstream', 'downstream'] as const)
        : ([input.direction] as const)
    for (const direction of directions) {
      const { rows, omittedFiles } = this.queryImpactFrontierDirection(
        input,
        direction,
        frontier,
        relationTypes,
      )
      for (const row of rows) {
        relationRows.set(`${row.source}\u0000${row.type}\u0000${row.target}`, row)
        neighborIds.add(direction === 'upstream' ? row.source : row.target)
      }
      for (const omitted of omittedFiles) {
        if (omitted.category === 'test') {
          omittedTestFiles.add(omitted.path)
        } else if (omitted.category === 'ignored') {
          omittedIgnoredFiles.add(omitted.path)
        }
      }
    }

    const relations = this.readRelations([...relationRows.values()]).sort(compareRelations)
    const ids = [...neighborIds].sort()
    const types = input.filter?.types
    const materializes = (type: 'files' | 'symbols' | 'specs'): boolean =>
      types === undefined || types.length === 0 || types.includes(type)

    const result: ImpactFrontierResult = {
      relations,
      symbols:
        input.resource === 'symbol' && materializes('symbols') ? this.getSymbolsByIds(ids) : [],
      files: input.resource === 'file' && materializes('files') ? this.getFilesByPaths(ids) : [],
      specs: input.resource === 'spec' && materializes('specs') ? this.getSpecsByIds(ids) : [],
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
   * Retrieves a deterministic exact batch of files by canonical paths.
   * @param paths - Canonical file paths to retrieve.
   * @returns Existing files in first requested-path order.
   */
  getFilesByPaths(paths: readonly string[]): FileNode[] {
    const uniquePaths = [...new Set(paths)]
    if (uniquePaths.length === 0) return []

    const filesByPath = new Map<string, FileNode>()
    for (const chunk of chunksOf(uniquePaths, SQLITE_BATCH_PARAMETER_LIMIT)) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT path, project_relative_path, language, content_hash, workspace, category, description, content, namespace, namespace_separator FROM files WHERE path IN (${placeholders})`,
      ).all(...chunk) as Array<{
        path: string
        project_relative_path: string
        language: string
        content_hash: string
        workspace: string
        category?: string | null
        description: string | null
        content: string | null
        namespace?: string | null
        namespace_separator?: string | null
      }>
      for (const row of rows) filesByPath.set(row.path, this.mapFileRow(row))
    }

    return uniquePaths.flatMap((path) => {
      const file = filesByPath.get(path)
      return file === undefined ? [] : [file]
    })
  }

  /**
   * Retrieves a deterministic exact batch of content-free file summaries by canonical paths.
   * @param paths - Canonical file paths to retrieve.
   * @returns Existing file summaries in first requested-path order.
   */
  getFileSummariesByPaths(paths: readonly string[]): FileSummary[] {
    const uniquePaths = [...new Set(paths)]
    if (uniquePaths.length === 0) return []

    const summariesByPath = new Map<string, FileSummary>()
    for (const chunk of chunksOf(uniquePaths, SQLITE_BATCH_PARAMETER_LIMIT)) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT path, project_relative_path, language, content_hash, workspace, category, namespace, namespace_separator FROM files WHERE path IN (${placeholders})`,
      ).all(...chunk) as Array<{
        path: string
        project_relative_path: string
        language: string
        content_hash: string
        workspace: string
        category?: string | null
        namespace?: string | null
        namespace_separator?: string | null
      }>
      for (const row of rows) summariesByPath.set(row.path, this.mapFileSummaryRow(row))
    }

    return uniquePaths.flatMap((path) => {
      const summary = summariesByPath.get(path)
      return summary === undefined ? [] : [summary]
    })
  }

  /**
   * Retrieves a deterministic exact batch of documents by canonical paths.
   * @param paths - Canonical document paths to retrieve.
   * @returns Existing documents in first requested-path order.
   */
  getDocumentsByPaths(paths: readonly string[]): DocumentNode[] {
    const uniquePaths = [...new Set(paths)]
    if (uniquePaths.length === 0) return []

    const documentsByPath = new Map<string, DocumentNode>()
    for (const chunk of chunksOf(uniquePaths, SQLITE_BATCH_PARAMETER_LIMIT)) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT path, project_relative_path, content_hash, content, workspace FROM documents WHERE path IN (${placeholders})`,
      ).all(...chunk) as Array<{
        path: string
        project_relative_path: string
        content_hash: string
        content: string
        workspace: string
      }>
      for (const row of rows) documentsByPath.set(row.path, this.mapDocumentRow(row))
    }

    return uniquePaths.flatMap((path) => {
      const document = documentsByPath.get(path)
      return document === undefined ? [] : [document]
    })
  }

  /**
   * Retrieves a deterministic exact batch of specs by identifiers.
   * @param specIds - Spec identifiers to retrieve.
   * @returns Existing specs in first requested-id order.
   */
  getSpecsByIds(specIds: readonly string[]): SpecNode[] {
    const uniqueIds = [...new Set(specIds)]
    if (uniqueIds.length === 0) return []

    const specsById = new Map<string, SpecNode>()
    for (const chunk of chunksOf(uniqueIds, SQLITE_BATCH_PARAMETER_LIMIT)) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT spec_id, path, title, description, content_hash, content, depends_on_json, workspace FROM specs WHERE spec_id IN (${placeholders})`,
      ).all(...chunk) as Array<{
        spec_id: string
        path: string
        title: string
        description: string
        content_hash: string
        content: string
        depends_on_json: string
        workspace: string
      }>
      for (const row of rows) specsById.set(row.spec_id, this.mapSpecRow(row))
    }

    return uniqueIds.flatMap((specId) => {
      const spec = specsById.get(specId)
      return spec === undefined ? [] : [spec]
    })
  }

  /**
   * Retrieves spec.
   *
   * @param specId - Spec id parameter.
   * @returns The result of get spec.
   */
  getSpec(specId: string): SpecNode | undefined {
    const row = this.statement(
      'SELECT spec_id, path, title, description, content_hash, content, depends_on_json, workspace FROM specs WHERE spec_id = ?',
    ).get(specId) as
      | {
          spec_id: string
          path: string
          title: string
          description: string
          content_hash: string
          content: string
          depends_on_json: string
          workspace: string
        }
      | undefined
    return row === undefined ? undefined : this.mapSpecRow(row)
  }

  /**
   * Retrieves spec dependencies.
   *
   * @param specId - Spec id parameter.
   * @returns The result of get spec dependencies.
   */
  getSpecDependencies(specId: string): Relation[] {
    return this.getRelationsBySource(RelationType.DependsOn, specId)
  }

  /**
   * Retrieves spec dependents.
   *
   * @param specId - Spec id parameter.
   * @returns The result of get spec dependents.
   */
  getSpecDependents(specId: string): Relation[] {
    return this.getRelationsByTarget(RelationType.DependsOn, specId)
  }

  /**
   * Retrieves covered files.
   *
   * @param specId - Spec id parameter.
   * @returns The result of get covered files.
   */
  getCoveredFiles(specId: string): Relation[] {
    return this.getRelationsBySource(RelationType.CoversFile, specId)
  }

  /**
   * Retrieves covering specs for file.
   *
   * @param filePath - File path parameter.
   * @returns The result of get covering specs for file.
   */
  getCoveringSpecsForFile(filePath: string): Relation[] {
    return this.getRelationsByTarget(RelationType.CoversFile, filePath)
  }

  /**
   * Retrieves covering specs for files.
   *
   * @param filePaths - File paths parameter.
   * @returns The result of get covering specs for files.
   */
  getCoveringSpecsForFiles(filePaths: readonly string[]): Relation[] {
    return this.getRelationsByTargets(RelationType.CoversFile, filePaths)
  }

  /**
   * Retrieves covered symbols.
   *
   * @param specId - Spec id parameter.
   * @returns The result of get covered symbols.
   */
  getCoveredSymbols(specId: string): Relation[] {
    return this.getRelationsBySource(RelationType.CoversSymbol, specId)
  }

  /**
   * Retrieves covering specs for symbol.
   *
   * @param logicalSymbolId - Canonical logical symbol identifier.
   * @returns The result of get covering specs for symbol.
   */
  getCoveringSpecsForSymbol(logicalSymbolId: string): Relation[] {
    return this.readRelations(
      this.statement(
        'SELECT r.source, r.target, r.type, r.metadata_json FROM relations r JOIN logical_symbols ls ON r.target = ls.id WHERE r.type = ? AND r.target = ?',
      ).all(RelationType.CoversSymbol, logicalSymbolId) as RelationRow[],
    )
  }

  /**
   * Retrieves covering specs for symbols.
   *
   * @param logicalSymbolIds - Logical symbol ids parameter.
   * @returns The result of get covering specs for symbols.
   */
  getCoveringSpecsForSymbols(logicalSymbolIds: readonly string[]): Relation[] {
    const uniqueTargets = [...new Set(logicalSymbolIds)].sort()
    if (uniqueTargets.length === 0) return []
    const rowsByKey = new Map<string, RelationRow>()
    for (const chunk of chunksOf(uniqueTargets, getSqliteInputChunkSize(1))) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT r.source, r.target, r.type, r.metadata_json FROM relations r JOIN logical_symbols ls ON r.target = ls.id WHERE r.type = ? AND r.target IN (${placeholders}) ORDER BY r.source, r.type, r.target`,
      ).all(RelationType.CoversSymbol, ...chunk) as RelationRow[]
      for (const row of rows)
        rowsByKey.set(`${row.source}\u0000${row.type}\u0000${row.target}`, row)
    }
    return this.readRelations([...rowsByKey.values()]).sort(compareRelations)
  }

  /**
   * Retrieves callers.
   *
   * @param symbolId - Symbol id parameter.
   * @returns The result of get callers.
   */
  getCallers(symbolId: string): Relation[] {
    return this.getRelationsByTargetTypes(SYMBOL_DEPENDENCY_RELATION_TYPES, symbolId)
  }

  /**
   * Retrieves callees.
   *
   * @param symbolId - Symbol id parameter.
   * @returns The result of get callees.
   */
  getCallees(symbolId: string): Relation[] {
    return this.getRelationsBySourceTypes(SYMBOL_DEPENDENCY_RELATION_TYPES, symbolId)
  }

  /**
   * Retrieves importers.
   *
   * @param filePath - File path parameter.
   * @returns The result of get importers.
   */
  getImporters(filePath: string): Relation[] {
    return this.getRelationsByTarget(RelationType.Imports, filePath)
  }

  /**
   * Retrieves importees.
   *
   * @param filePath - File path parameter.
   * @returns The result of get importees.
   */
  getImportees(filePath: string): Relation[] {
    return this.getRelationsBySource(RelationType.Imports, filePath)
  }

  /**
   * Finds directly affected files.
   *
   * @param filePaths - File paths parameter.
   * @returns The result of find directly affected files.
   */
  findDirectlyAffectedFiles(filePaths: readonly string[]): string[] {
    const paths = [...new Set(filePaths)].sort()
    if (paths.length === 0) return []
    const dependencyTypes = [
      ...SYMBOL_DEPENDENCY_RELATION_TYPES,
      RelationType.Extends,
      RelationType.Implements,
      RelationType.Overrides,
    ]
    const typePlaceholders = dependencyTypes.map(() => '?').join(', ')
    const affectedPaths = new Set<string>()
    const chunkSize = getSqliteInputChunkSize(1 + dependencyTypes.length, 2)
    for (const chunk of chunksOf(paths, chunkSize)) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT DISTINCT affected_path FROM (
         SELECT r.source AS affected_path
         FROM relations r
         WHERE r.type = ? AND r.target IN (${placeholders})
         UNION
         SELECT source_symbol.file_path AS affected_path
         FROM relations r
         JOIN symbols target_symbol ON target_symbol.id = r.target
         JOIN symbols source_symbol ON source_symbol.id = r.source
         WHERE target_symbol.file_path IN (${placeholders})
           AND r.type IN (${typePlaceholders})
       ) ORDER BY affected_path`,
      ).all(RelationType.Imports, ...chunk, ...chunk, ...dependencyTypes) as Array<{
        affected_path: string
      }>
      for (const row of rows) affectedPaths.add(row.affected_path)
    }
    return [...affectedPaths].sort((left, right) => left.localeCompare(right))
  }

  /**
   * Retrieves extenders.
   *
   * @param symbolId - Symbol id parameter.
   * @returns The result of get extenders.
   */
  getExtenders(symbolId: string): Relation[] {
    return this.getRelationsByTarget(RelationType.Extends, symbolId)
  }

  /**
   * Retrieves extended targets.
   *
   * @param symbolId - Symbol id parameter.
   * @returns The result of get extended targets.
   */
  getExtendedTargets(symbolId: string): Relation[] {
    return this.getRelationsBySource(RelationType.Extends, symbolId)
  }

  /**
   * Retrieves implementors.
   *
   * @param symbolId - Symbol id parameter.
   * @returns The result of get implementors.
   */
  getImplementors(symbolId: string): Relation[] {
    return this.getRelationsByTarget(RelationType.Implements, symbolId)
  }

  /**
   * Retrieves implemented targets.
   *
   * @param symbolId - Symbol id parameter.
   * @returns The result of get implemented targets.
   */
  getImplementedTargets(symbolId: string): Relation[] {
    return this.getRelationsBySource(RelationType.Implements, symbolId)
  }

  /**
   * Retrieves overriders.
   *
   * @param symbolId - Symbol id parameter.
   * @returns The result of get overriders.
   */
  getOverriders(symbolId: string): Relation[] {
    return this.getRelationsByTarget(RelationType.Overrides, symbolId)
  }

  /**
   * Retrieves overridden targets.
   *
   * @param symbolId - Symbol id parameter.
   * @returns The result of get overridden targets.
   */
  getOverriddenTargets(symbolId: string): Relation[] {
    return this.getRelationsBySource(RelationType.Overrides, symbolId)
  }

  /**
   * Retrieves exported symbols.
   *
   * @param filePath - File path parameter.
   * @returns The result of get exported symbols.
   */
  getExportedSymbols(filePath: string): SymbolNode[] {
    const rows = this.statement(
      `
        SELECT
          s.id,
          s.name,
          s.kind,
          s.file_path,
          s.project_relative_path,
          s.parent_id,
          s.line,
          s.column_number,
          s.end_line,
          s.end_column,
          s.selection_start_line,
          s.selection_start_column,
          s.selection_end_line,
          s.selection_end_column,
          s.comment
        FROM symbols s
        INNER JOIN relations r
          ON r.target = s.id
        WHERE r.type = ? AND r.source = ?
      `,
    ).all(RelationType.Exports, filePath) as SymbolRow[]
    return rows.map((row) => this.mapSymbolRow(row))
  }

  /**
   * Retrieves incoming symbol dependencies across `SYMBOL_DEPENDENCY_RELATION_TYPES`.
   *
   * @returns Incoming symbol dependency rows with dependent physical and nullable logical ids.
   */
  getIncomingSymbolDependencies(): IncomingSymbolDependency[] {
    const placeholders = SYMBOL_DEPENDENCY_RELATION_TYPES.map(() => '?').join(', ')
    const rows = this.ensureOpen()
      .prepare(
        `
          SELECT
            target.id,
            target.name,
            target.kind,
            target.file_path,
            target.project_relative_path,
            target.parent_id,
            target.line,
            target.column_number,
            target.end_line,
            target.end_column,
            target.selection_start_line,
            target.selection_start_column,
            target.selection_end_line,
            target.selection_end_column,
            target.comment,
            target.declaration_text,
            target.return_type_text,
            target.return_type_supplement,
            target.throws_text,
            target.throws_supplement,
            target.return_principal_logical_id,
            target.return_principal_requires_unwrap,
            r.source AS dependent_symbol_id,
            ld.logical_symbol_id AS dependent_logical_id,
            caller.file_path AS dependent_file_path
          FROM relations r
          INNER JOIN symbols target ON target.id = r.target
          INNER JOIN symbols caller ON caller.id = r.source
          LEFT JOIN logical_declarations ld ON ld.symbol_id = r.source
          WHERE r.type IN (${placeholders})
        `,
      )
      .all(...SYMBOL_DEPENDENCY_RELATION_TYPES) as Array<
      SymbolRow & {
        dependent_symbol_id: string
        dependent_logical_id: string | null
        dependent_file_path: string
      }
    >

    return rows.map((row) => ({
      symbol: this.mapSymbolRow(row),
      dependentSymbolId: row.dependent_symbol_id,
      dependentLogicalId: row.dependent_logical_id ?? undefined,
      dependentFilePath: row.dependent_file_path,
    }))
  }

  /**
   * Retrieves file importer counts.
   *
   * @param options - Optional filtering options.
   * @param options.categories - Optional file categories to restrict importers to.
   * @returns The result of get file importer counts.
   */
  getFileImporterCounts(options?: { categories?: readonly FileCategory[] }): Map<string, number> {
    const admitted =
      options?.categories && options.categories.length > 0 ? options.categories : undefined
    if (admitted) {
      const placeholders = admitted.map(() => '?').join(', ')
      const rows = this.ensureOpen()
        .prepare(
          `
            SELECT r.target, COUNT(DISTINCT r.source) AS importer_count
            FROM relations r
            JOIN files f ON f.path = r.source
            WHERE r.type = ? AND f.category IN (${placeholders})
            GROUP BY r.target
          `,
        )
        .all(RelationType.Imports, ...admitted) as Array<{ target: string; importer_count: number }>
      return new Map(rows.map((row) => [row.target, row.importer_count]))
    }

    const rows = this.ensureOpen()
      .prepare(
        `
          SELECT target, COUNT(DISTINCT source) AS importer_count
          FROM relations
          WHERE type = ?
          GROUP BY target
        `,
      )
      .all(RelationType.Imports) as Array<{ target: string; importer_count: number }>

    return new Map(rows.map((row) => [row.target, row.importer_count]))
  }

  /**
   * Retrieves all files.
   *
   * @returns The result of get all files.
   */
  getAllFiles(): FileNode[] {
    const rows = this.ensureOpen()
      .prepare(
        'SELECT path, project_relative_path, language, content_hash, workspace, category, description, content, namespace, namespace_separator FROM files',
      )
      .all() as Array<{
      path: string
      project_relative_path: string
      language: string
      content_hash: string
      workspace: string
      category?: string | null
      description: string | null
      content: string | null
      namespace?: string | null
      namespace_separator?: string | null
    }>
    return rows.map((row) => this.mapFileRow(row))
  }

  /**
   * Retrieves content-free metadata summaries for all files.
   *
   * @returns File summaries without raw content or file descriptions.
   */
  getAllFileSummaries(): FileSummary[] {
    const rows = this.ensureOpen()
      .prepare(
        'SELECT path, project_relative_path, language, content_hash, workspace, category, namespace, namespace_separator FROM files',
      )
      .all() as Array<{
      path: string
      project_relative_path: string
      language: string
      content_hash: string
      workspace: string
      category?: string | null
      namespace?: string | null
      namespace_separator?: string | null
    }>
    return rows.map((row) => this.mapFileSummaryRow(row))
  }

  /**
   * Retrieves all documents.
   *
   * @returns The result of get all documents.
   */
  getAllDocuments(): DocumentNode[] {
    const rows = this.ensureOpen()
      .prepare(
        'SELECT path, project_relative_path, content_hash, content, workspace FROM documents',
      )
      .all() as Array<{
      path: string
      project_relative_path: string
      content_hash: string
      content: string
      workspace: string
    }>
    return rows.map((row) => this.mapDocumentRow(row))
  }

  /**
   * Retrieves content-free metadata summaries for all documents.
   *
   * @returns Document summaries without raw text content.
   */
  getAllDocumentSummaries(): DocumentSummary[] {
    const rows = this.ensureOpen()
      .prepare('SELECT path, project_relative_path, content_hash, workspace FROM documents')
      .all() as Array<{
      path: string
      project_relative_path: string
      content_hash: string
      workspace: string
    }>
    return rows.map((row) => ({
      path: row.path,
      projectRelativePath: row.project_relative_path,
      contentHash: row.content_hash,
      workspace: row.workspace,
    }))
  }

  /**
   * Retrieves all specs.
   *
   * @returns The result of get all specs.
   */
  getAllSpecs(): SpecNode[] {
    const rows = this.ensureOpen()
      .prepare(
        'SELECT spec_id, path, title, description, content_hash, content, depends_on_json, workspace FROM specs',
      )
      .all() as Array<{
      spec_id: string
      path: string
      title: string
      description: string
      content_hash: string
      content: string
      depends_on_json: string
      workspace: string
    }>
    return rows.map((row) => this.mapSpecRow(row))
  }

  /**
   * Retrieves content-free metadata summaries for all specs.
   *
   * @returns Spec summaries without full markdown content or descriptions.
   */
  getAllSpecSummaries(): SpecSummary[] {
    const rows = this.ensureOpen()
      .prepare('SELECT spec_id, path, title, content_hash, workspace FROM specs')
      .all() as Array<{
      spec_id: string
      path: string
      title: string
      content_hash: string
      workspace: string
    }>
    return rows.map((row) => ({
      specId: row.spec_id,
      path: row.path,
      title: row.title,
      contentHash: row.content_hash,
      workspace: row.workspace,
    }))
  }

  /**
   * Retrieves all reference facts.
   *
   * @returns The result of get all reference facts.
   */
  getAllReferenceFacts(): ReferenceFactsWrite {
    const logicalSymbols = (
      this.statement(
        'SELECT id, workspace, surface, name, space, owner_id, member_kind, member_dispatch, member_accessor, native_kind, qualified_name FROM logical_symbols',
      ).all() as LogicalSymbolRow[]
    )
      .map((row) => this.mapLogicalSymbolRow(row))
      .sort(compareLogicalSymbols)
    const declarations = (
      this.statement(
        'SELECT logical_symbol_id, symbol_id, file_path, line, column_number, end_line, end_column, kind, occurrence_form FROM logical_declarations',
      ).all() as LogicalDeclarationRow[]
    )
      .map((row) => this.mapLogicalDeclarationRow(row))
      .sort(compareLogicalDeclarations)
    const publicBindings = (
      this.statement(
        'SELECT id, surface, exported_name, space, target_id FROM public_bindings',
      ).all() as PublicBindingRow[]
    )
      .map((row) => this.mapPublicBindingRow(row))
      .sort(comparePublicBindings)
    const localBindings = (
      this.statement(
        'SELECT id, file_path, scope_id, local_name, space, target_id, start_line, start_column, end_line, end_column FROM local_bindings',
      ).all() as LocalBindingRow[]
    )
      .map((row) => this.mapLocalBindingRow(row))
      .sort(compareLocalBindings)
    const steps = (
      this.statement(
        'SELECT from_id, to_id, kind FROM resolution_steps',
      ).all() as ResolutionStepRow[]
    )
      .map((row) => ({ fromId: row.from_id, toId: row.to_id, kind: row.kind }))
      .sort(compareResolutionSteps)
    return {
      logicalSymbols,
      declarations,
      publicBindings,
      localBindings,
      steps,
      coverage: this.getAllIndexCoverage(),
    }
  }

  /**
   * Finds logical symbols by ids.
   *
   * @param ids - Ids parameter.
   * @returns The result of find logical symbols by ids.
   */
  findLogicalSymbolsByIds(ids: readonly string[]): LogicalSymbol[] {
    if (ids.length === 0) return []
    const rowsById = new Map<string, LogicalSymbolRow>()
    for (const chunk of chunksOf([...new Set(ids)].sort(), getSqliteInputChunkSize(0))) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT id, workspace, surface, name, space, owner_id, member_kind, member_dispatch, member_accessor, native_kind, qualified_name FROM logical_symbols WHERE id IN (${placeholders})`,
      ).all(...chunk) as LogicalSymbolRow[]
      for (const row of rows) rowsById.set(row.id, row)
    }
    return [...rowsById.values()]
      .map((row) => this.mapLogicalSymbolRow(row))
      .sort(compareLogicalSymbols)
  }

  /**
   * Finds declarations.
   *
   * @param logicalSymbolIds - Logical symbol ids parameter.
   * @returns The result of find declarations.
   */
  findDeclarations(logicalSymbolIds: readonly string[]): LogicalDeclaration[] {
    if (logicalSymbolIds.length === 0) return []
    const orderedIds = [...new Set(logicalSymbolIds)]
    const rowsByLogicalId = new Map<string, LogicalDeclarationRow[]>()
    for (const chunk of chunksOf(orderedIds, getSqliteInputChunkSize(0))) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT logical_symbol_id, symbol_id, file_path, line, column_number, end_line, end_column, kind, occurrence_form FROM logical_declarations WHERE logical_symbol_id IN (${placeholders})`,
      ).all(...chunk) as LogicalDeclarationRow[]
      for (const row of rows) {
        let list = rowsByLogicalId.get(row.logical_symbol_id)
        if (!list) {
          list = []
          rowsByLogicalId.set(row.logical_symbol_id, list)
        }
        list.push(row)
      }
    }
    const result: LogicalDeclaration[] = []
    for (const id of orderedIds) {
      const rows = rowsByLogicalId.get(id)
      if (!rows) continue
      const mapped = rows
        .map((row) => this.mapLogicalDeclarationRow(row))
        .sort(compareDeclarationsWithinTarget)
      result.push(...mapped)
    }
    return result
  }

  /**
   * Finds logical declarations by physical declaration symbol IDs.
   *
   * @param declarationSymbolIds - Physical declaration symbol identifiers to map.
   * @returns Logical declarations following requested order with unknowns omitted.
   */
  findLogicalDeclarationsByDeclarationIds(
    declarationSymbolIds: readonly string[],
  ): LogicalDeclaration[] {
    if (declarationSymbolIds.length === 0) return []
    const orderedIds = [...new Set(declarationSymbolIds)]
    const rowsBySymbolId = new Map<string, LogicalDeclaration>()
    for (const chunk of chunksOf(orderedIds, getSqliteInputChunkSize(0))) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT logical_symbol_id, symbol_id, file_path, line, column_number, end_line, end_column, kind, occurrence_form FROM logical_declarations WHERE symbol_id IN (${placeholders})`,
      ).all(...chunk) as LogicalDeclarationRow[]
      for (const row of rows) {
        const declaration = this.mapLogicalDeclarationRow(row)
        const existing = rowsBySymbolId.get(row.symbol_id)
        if (existing === undefined || compareLogicalDeclarations(declaration, existing) < 0) {
          rowsBySymbolId.set(row.symbol_id, declaration)
        }
      }
    }
    const result: LogicalDeclaration[] = []
    for (const id of orderedIds) {
      const row = rowsBySymbolId.get(id)
      if (row) {
        result.push(row)
      }
    }
    return result
  }

  /**
   * Finds public bindings by exported names.
   *
   * @param exportedNames - Exported names parameter.
   * @returns The result of find public bindings by exported names.
   */
  findPublicBindingsByExportedNames(exportedNames: readonly string[]): PublicBinding[] {
    const names = [...new Set(exportedNames)].sort()
    if (names.length === 0) return []
    const rowsById = new Map<string, PublicBindingRow>()
    for (const chunk of chunksOf(names, getSqliteInputChunkSize(0))) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT id, surface, exported_name, space, target_id FROM public_bindings WHERE exported_name IN (${placeholders})`,
      ).all(...chunk) as PublicBindingRow[]
      for (const row of rows) rowsById.set(row.id, row)
    }
    return [...rowsById.values()]
      .map((row) => this.mapPublicBindingRow(row))
      .sort(comparePublicBindings)
  }

  /**
   * Finds symbols.
   *
   * @param query - Query parameter.
   * @returns The result of find symbols.
   */
  findSymbols(query: SymbolQuery): SymbolNode[] {
    const conditions: string[] = []
    const params: unknown[] = []
    const needsFilePathPatternFilter = query.filePath !== undefined && query.filePath.includes('*')
    const needsNamePatternFilter = query.name !== undefined && query.name.includes('*')
    const caseSensitive = query.caseSensitive === true

    if (query.kind !== undefined) {
      conditions.push('kind = ?')
      params.push(query.kind)
    }

    if (query.filePath !== undefined && !needsFilePathPatternFilter) {
      conditions.push('file_path = ?')
      params.push(query.filePath)
    }

    const filePaths = query.filePaths === undefined ? [] : [...new Set(query.filePaths)].sort()

    if (query.parentSymbolId !== undefined) {
      conditions.push('parent_id = ?')
      params.push(query.parentSymbolId)
    }

    if (query.name !== undefined && !needsNamePatternFilter) {
      if (caseSensitive) {
        conditions.push('name = ?')
        params.push(query.name)
      } else {
        conditions.push('name = ? COLLATE NOCASE')
        params.push(query.name)
      }
    }

    if (query.comment !== undefined) {
      if (caseSensitive) {
        conditions.push("instr(COALESCE(comment, ''), ?) > 0")
        params.push(query.comment)
      } else {
        conditions.push("instr(lower(COALESCE(comment, '')), lower(?)) > 0")
        params.push(query.comment)
      }
    }

    if (query.categories !== undefined && query.categories.length > 0) {
      const placeholders = query.categories.map(() => '?').join(', ')
      conditions.push(`file_path IN (SELECT path FROM files WHERE category IN (${placeholders}))`)
      params.push(...query.categories)
    }

    const readRows = (extraCondition?: string, extraParams: readonly string[] = []) => {
      const whereConditions =
        extraCondition === undefined ? conditions : [...conditions, extraCondition]
      const where = whereConditions.length > 0 ? ` WHERE ${whereConditions.join(' AND ')}` : ''
      const orderBy =
        query.filePath !== undefined && !needsFilePathPatternFilter
          ? ' ORDER BY line ASC, column_number ASC, id ASC'
          : ''
      return this.statement(`SELECT ${SYMBOL_ROW_COLUMNS} FROM symbols${where}${orderBy}`).all(
        ...params,
        ...extraParams,
      ) as SymbolRow[]
    }
    const rows =
      filePaths.length === 0
        ? readRows()
        : chunksOf(filePaths, getSqliteInputChunkSize(params.length)).flatMap((chunk) =>
            readRows(`file_path IN (${chunk.map(() => '?').join(', ')})`, chunk),
          )

    let results = rows.map((row) => this.mapSymbolRow(row))
    const ci = !caseSensitive

    if (needsFilePathPatternFilter && query.filePath !== undefined) {
      if (query.filePath.includes('*')) {
        const pattern = new RegExp(
          '^' + query.filePath.replaceAll('.', '\\.').replaceAll('*', '.*') + '$',
        )
        results = results.filter((symbol) => pattern.test(symbol.filePath))
      }
    }

    if (needsNamePatternFilter && query.name !== undefined) {
      if (query.name.includes('*')) {
        const pattern = new RegExp(
          '^' + query.name.replaceAll('.', '\\.').replaceAll('*', '.*') + '$',
          ci ? 'i' : '',
        )
        results = results.filter((symbol) => pattern.test(symbol.name))
      }
    }

    return results.sort(compareSymbolNodes)
  }

  /**
   * Finds resolution-only symbol projections matching the given query without loading
   * persistence-only heavy text columns (`comment`, `declaration_text`, etc.).
   *
   * @param query - Symbol query criteria.
   * @returns Matching lightweight symbol summaries in deterministic order.
   */
  findSymbolSummaries(query: SymbolQuery): SymbolSummary[] {
    if (query.filePaths !== undefined && query.filePaths.length === 0) return []
    const conditions: string[] = []
    const params: unknown[] = []
    const needsFilePathPatternFilter = query.filePath !== undefined && query.filePath.includes('*')
    const needsNamePatternFilter = query.name !== undefined && query.name.includes('*')
    const caseSensitive = query.caseSensitive === true

    if (query.kind !== undefined) {
      conditions.push('kind = ?')
      params.push(query.kind)
    }

    if (query.filePath !== undefined && !needsFilePathPatternFilter) {
      conditions.push('file_path = ?')
      params.push(query.filePath)
    }

    const filePaths = query.filePaths === undefined ? [] : [...new Set(query.filePaths)].sort()

    if (query.parentSymbolId !== undefined) {
      conditions.push('parent_id = ?')
      params.push(query.parentSymbolId)
    }

    if (query.name !== undefined && !needsNamePatternFilter) {
      if (caseSensitive) {
        conditions.push('name = ?')
        params.push(query.name)
      } else {
        conditions.push('name = ? COLLATE NOCASE')
        params.push(query.name)
      }
    }

    if (query.comment !== undefined) {
      if (caseSensitive) {
        conditions.push("instr(COALESCE(comment, ''), ?) > 0")
        params.push(query.comment)
      } else {
        conditions.push("instr(lower(COALESCE(comment, '')), lower(?)) > 0")
        params.push(query.comment)
      }
    }

    if (query.categories !== undefined && query.categories.length > 0) {
      const placeholders = query.categories.map(() => '?').join(', ')
      conditions.push(`file_path IN (SELECT path FROM files WHERE category IN (${placeholders}))`)
      params.push(...query.categories)
    }

    /**
     * SQLite row projection for lightweight symbol summary queries.
     */
    interface SymbolSummaryRow {
      id: string
      name: string
      kind: string
      file_path: string
      parent_id: string | null
      line: number
      column_number: number
      end_line: number
      end_column: number
      return_principal_logical_id: string | null
      return_principal_requires_unwrap: number | null
    }

    const readRows = (extraCondition?: string, extraParams: readonly string[] = []) => {
      const whereConditions =
        extraCondition === undefined ? conditions : [...conditions, extraCondition]
      const where = whereConditions.length > 0 ? ` WHERE ${whereConditions.join(' AND ')}` : ''
      const orderBy =
        query.filePath !== undefined && !needsFilePathPatternFilter
          ? ' ORDER BY line ASC, column_number ASC, id ASC'
          : ''
      return this.statement(
        `SELECT ${SYMBOL_SUMMARY_ROW_COLUMNS} FROM symbols${where}${orderBy}`,
      ).all(...params, ...extraParams) as SymbolSummaryRow[]
    }

    const rows =
      filePaths.length === 0
        ? readRows()
        : chunksOf(filePaths, getSqliteInputChunkSize(params.length)).flatMap((chunk) =>
            readRows(`file_path IN (${chunk.map(() => '?').join(', ')})`, chunk),
          )

    let results: SymbolSummary[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      kind: row.kind as SymbolKind,
      filePath: row.file_path,
      ...(row.parent_id !== null ? { parentId: row.parent_id } : {}),
      line: row.line,
      column: row.column_number,
      endLine: row.end_line,
      endColumn: row.end_column,
      ...(row.return_principal_logical_id !== null
        ? { returnPrincipalLogicalId: row.return_principal_logical_id }
        : {}),
      ...(row.return_principal_requires_unwrap !== null
        ? { returnPrincipalRequiresUnwrap: row.return_principal_requires_unwrap === 1 }
        : {}),
    }))

    const ci = !caseSensitive

    if (needsFilePathPatternFilter && query.filePath !== undefined) {
      const pattern = new RegExp(
        '^' + query.filePath.replaceAll('.', '\\.').replaceAll('*', '.*') + '$',
      )
      results = results.filter((symbol) => pattern.test(symbol.filePath))
    }

    if (needsNamePatternFilter && query.name !== undefined) {
      const pattern = new RegExp(
        '^' + query.name.replaceAll('.', '\\.').replaceAll('*', '.*') + '$',
        ci ? 'i' : '',
      )
      results = results.filter((symbol) => pattern.test(symbol.name))
    }

    return results.sort(
      (left, right) =>
        left.filePath.localeCompare(right.filePath) ||
        left.line - right.line ||
        left.column - right.column ||
        left.id.localeCompare(right.id),
    )
  }

  /**
   * Retrieves statistics.
   *
   * @returns The result of get statistics.
   */
  getStatistics(): GraphStatistics {
    const db = this.ensureOpen()
    const fileCount = this.readCount(db, 'SELECT COUNT(*) AS count FROM files')
    const documentCount = this.readCount(db, 'SELECT COUNT(*) AS count FROM documents')
    const symbolCount = this.readCount(db, 'SELECT COUNT(*) AS count FROM symbols')
    const specCount = this.readCount(db, 'SELECT COUNT(*) AS count FROM specs')
    const languages = (
      db.prepare('SELECT DISTINCT language FROM files ORDER BY language').all() as Array<{
        language: string
      }>
    ).map((row) => row.language)

    const relationCounts = {} as Record<RelationTypeValue, number>
    for (const type of Object.values(RelationType)) {
      relationCounts[type] = this.readCount(
        db,
        'SELECT COUNT(DISTINCT source || char(31) || target || char(31) || type) AS count FROM relations WHERE type = ?',
        type,
      )
    }

    return {
      fileCount,
      documentCount,
      symbolCount,
      specCount,
      relationCounts,
      languages,
      lastIndexedAt: this._lastIndexedAt,
      lastIndexedRef: this._lastIndexedRef,
      graphFingerprint: this._graphFingerprint,
    }
  }

  /**
   * Searches symbols.
   *
   * @param queryText - Query text parameter.
   * @param options - Options parameter.
   * @returns The result of search symbols.
   */
  searchSymbols(
    queryText: string,
    options: SearchOptions = { query: queryText },
  ): SymbolSearchHit[] {
    const query = prepareExpandedSearchQuery(queryText)
    if (query.ftsQuery.length === 0) return []

    const ranking = buildIdentityRankingSql({
      canonicalExpr: 's.name_lc',
      canonicalComponentsExpr: 's.name_comp',
      normalizedQuery: query.normalizedQuery,
      rawTokens: query.rawTokens,
      expandedTokens: query.expandedTokens,
    })
    const trigramTokens = query.expandedTokens.filter((token) => token.length >= 3)
    const shortTokens = query.expandedTokens.filter((token) => token.length > 0 && token.length < 3)
    const candidateBranches: string[] = [
      `SELECT
              s.id,
              (-bm25(symbol_fts, 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)) AS text_score
            FROM symbol_fts
            INNER JOIN symbols s ON s.id = symbol_fts.id
            WHERE symbol_fts MATCH ?`,
    ]
    const candidateParams: unknown[] = [query.ftsQuery]
    if (trigramTokens.length > 0) {
      candidateBranches.push(
        `SELECT
              id,
              0.0 AS text_score
            FROM symbol_name_tri
            WHERE symbol_name_tri MATCH ?`,
      )
      candidateParams.push(buildTrigramOrQuery(trigramTokens))
    }
    if (shortTokens.length > 0) {
      const shortWhere = shortTokens.map(() => 'instr(s.name_lc, ?) > 0').join(' OR ')
      candidateBranches.push(
        `SELECT
              s.id,
              0.0 AS text_score
            FROM symbols s
            WHERE ${shortWhere}`,
      )
      candidateParams.push(...shortTokens)
    }
    const statement = this.ensureOpen().prepare(
      `
          WITH raw_candidates AS (
            ${candidateBranches.join('\n\n            UNION ALL\n\n            ')}
          ),
          candidates AS (
            SELECT id, max(text_score) AS text_score
            FROM raw_candidates
            GROUP BY id
          )
          SELECT
            s.id,
            s.name,
            s.kind,
            s.file_path,
            s.project_relative_path,
            s.parent_id,
            s.line,
            s.column_number,
            s.end_line,
            s.end_column,
            s.selection_start_line,
            s.selection_start_column,
            s.selection_end_line,
            s.selection_end_column,
            s.comment,
            s.declaration_text,
            s.return_type_text,
            s.return_type_supplement,
            s.throws_text,
            s.throws_supplement,
            s.return_principal_logical_id,
            s.return_principal_requires_unwrap,
            ${ranking.selectSql},
            c.text_score
          FROM candidates c
          INNER JOIN symbols s ON s.id = c.id
          WHERE specd_search_accepts(s.file_path, s.project_relative_path, s.kind) = 1
          ORDER BY identity_tier DESC, identity_token_hits DESC, identity_match_strength DESC, text_score DESC,
            CASE s.kind WHEN 'class' THEN 4 WHEN 'interface' THEN 4 WHEN 'function' THEN 3 WHEN 'method' THEN 3 WHEN 'type' THEN 2 WHEN 'enum' THEN 2 ELSE 1 END DESC,
            s.name ASC,
            s.line ASC,
            s.id ASC
          LIMIT ?
        `,
    )
    const accepts: SearchPredicate = (path, projectRelativePath, kind) => {
      if (options.kinds && options.kinds.length > 0 && !options.kinds.includes(kind as never)) {
        return false
      }
      if (
        options.filePattern !== undefined &&
        !matchesFilePattern(options.filePattern, path, projectRelativePath ?? undefined)
      ) {
        return false
      }
      const workspace = splitWorkspaceIdentity(path)?.workspace
      if (options.workspace !== undefined && workspace !== options.workspace) return false
      if (workspace !== undefined && options.excludeWorkspaces?.includes(workspace)) return false
      return !matchesExclude(path, options.excludePaths, options.excludeWorkspaces)
    }
    const rows = this.runFiltered(accepts, () =>
      statement.all(...candidateParams, ...ranking.params, toSearchLimit(options.limit)),
    ) as Array<{
      id: string
      name: string
      kind: string
      file_path: string
      project_relative_path: string
      parent_id: string | null
      line: number
      column_number: number
      end_line: number
      end_column: number
      selection_start_line: number
      selection_start_column: number
      selection_end_line: number
      selection_end_column: number
      comment: string | null
      declaration_text: string | null
      return_type_text: string | null
      return_type_supplement: string | null
      throws_text: string | null
      throws_supplement: string | null
      return_principal_logical_id: string | null
      return_principal_requires_unwrap: number | null
      identity_tier: number
      identity_token_hits: number
      identity_match_strength: number
      text_score: number
    }>

    const readPreviewContent = this.createPreviewContentReader(options)

    return rows.map((row) => {
      const hit = {
        symbol: this.mapSymbolRow(row),
        score: composeIdentitySearchScore(
          row.identity_tier,
          row.identity_token_hits,
          row.identity_match_strength,
          row.text_score,
        ),
      }
      const content = readPreviewContent?.(row.file_path) ?? null
      if (content === null) return hit
      const preview = buildSymbolPreview(content, row.line)
      return {
        ...hit,
        ...(options.includeSnippet === true ? { snippet: preview.snippet } : {}),
        ...(options.includePreviewRange === true
          ? { startLine: preview.startLine, endLine: preview.endLine }
          : {}),
      }
    })
  }

  /**
   * Creates a reader that loads each retained file's content once, or nothing when
   * no preview was requested.
   *
   * @param options - Search options carrying the preview preferences.
   * @returns Cached content reader, or undefined when no preview is wanted.
   */
  private createPreviewContentReader(
    options: SearchOptions,
  ): ((filePath: string) => string | null) | undefined {
    if (options.includeSnippet !== true && options.includePreviewRange !== true) return undefined
    const statement = this.ensureOpen().prepare('SELECT content FROM files WHERE path = ?')
    const cache = new Map<string, string | null>()
    return (filePath) => {
      const cached = cache.get(filePath)
      if (cached !== undefined) return cached
      const row = statement.get(filePath) as { content: string | null } | undefined
      const content = row?.content ?? null
      cache.set(filePath, content)
      return content
    }
  }

  /**
   * Runs one statement with the predicate backing `specd_search_accepts`.
   *
   * @param predicate - Accept/reject rule for this search.
   * @param run - Synchronous statement execution.
   * @returns The statement result.
   */
  private runFiltered<T>(predicate: SearchPredicate, run: () => T): T {
    this.searchPredicate = predicate
    try {
      return run()
    } finally {
      this.searchPredicate = undefined
    }
  }

  /**
   * Searches specs.
   *
   * @param queryText - Query text parameter.
   * @param options - Options parameter.
   * @returns The result of search specs.
   */
  searchSpecs(
    queryText: string,
    options: SearchOptions = { query: queryText },
  ): Array<{ spec: SpecNode; score: number; snippet: string; startLine: number; endLine: number }> {
    const query = prepareExpandedSearchQuery(queryText)
    if (query.ftsQuery.length === 0) return []

    const ranking = buildIdentityRankingSql({
      canonicalExpr: 'lower(s.spec_id)',
      canonicalComponentsExpr: buildIdentityComponentsExpr('lower(s.spec_id)'),
      normalizedQuery: query.normalizedQuery,
      rawTokens: query.rawTokens,
      expandedTokens: query.expandedTokens,
    })
    const identityCandidates = buildIdentityCandidatePredicateSql({
      canonicalExpr: 'lower(s.spec_id)',
      canonicalComponentsExpr: buildIdentityComponentsExpr('lower(s.spec_id)'),
      expandedTokens: query.expandedTokens,
    })
    const statement = this.ensureOpen().prepare(
      `
          WITH raw_candidates AS (
            SELECT
              s.spec_id,
              (-bm25(spec_fts)) AS text_score
            FROM spec_fts
            INNER JOIN specs s ON s.spec_id = spec_fts.spec_id
            WHERE spec_fts MATCH ?

            UNION ALL

            SELECT
              s.spec_id,
              0.0 AS text_score
            FROM specs s
            WHERE ${identityCandidates.sql}
          ),
          candidates AS (
            SELECT spec_id, max(text_score) AS text_score
            FROM raw_candidates
            GROUP BY spec_id
          )
          SELECT
            s.spec_id AS id,
            ${ranking.selectSql},
            c.text_score
          FROM candidates c
          INNER JOIN specs s ON s.spec_id = c.spec_id
          WHERE specd_search_accepts(s.path, NULL, s.workspace) = 1
          ORDER BY identity_tier DESC, identity_token_hits DESC, identity_match_strength DESC, text_score DESC, s.spec_id ASC
          LIMIT ?
        `,
    )
    const accepts: SearchPredicate = (path, _projectRelativePath, workspace) => {
      if (options.workspace !== undefined && workspace !== options.workspace) return false
      if (options.excludeWorkspaces?.includes(workspace)) return false
      return !matchesExclude(path, options.excludePaths, options.excludeWorkspaces)
    }
    const rows = this.runFiltered(accepts, () =>
      statement.all(
        query.ftsQuery,
        ...identityCandidates.params,
        ...ranking.params,
        toSearchLimit(options.limit),
      ),
    ) as RankedSearchRow[]

    return this.hydrateSearchRows<SpecSearchRow>(
      rows,
      query.ftsQuery,
      (placeholders) =>
        `SELECT spec_id AS id, spec_id, path, title, description, content_hash, content, depends_on_json, workspace FROM specs WHERE spec_id IN (${placeholders})`,
      (placeholders) =>
        `SELECT spec_id AS id, snippet(spec_fts, 3, '', '', '...', 32) AS snippet FROM spec_fts WHERE spec_fts MATCH ? AND spec_id IN (${placeholders})`,
    ).map(({ ranked, row, snippet }) => {
      const { startLine, endLine } = this.calculateLineRange(row.content, snippet)
      return {
        spec: this.mapSpecRow(row),
        score: composeIdentitySearchScore(
          ranked.identity_tier,
          ranked.identity_token_hits,
          ranked.identity_match_strength,
          ranked.text_score,
        ),
        snippet,
        startLine,
        endLine,
      }
    })
  }

  /**
   * Searches documents.
   *
   * @param queryText - Query text parameter.
   * @param options - Options parameter.
   * @returns The result of search documents.
   */
  searchDocuments(
    queryText: string,
    options: SearchOptions = { query: queryText },
  ): Array<{
    document: DocumentNode
    score: number
    snippet: string
    startLine: number
    endLine: number
  }> {
    const query = prepareExpandedSearchQuery(queryText)
    if (query.ftsQuery.length === 0) return []

    const ranking = buildIdentityRankingSql({
      canonicalExpr: 'lower(d.path)',
      canonicalComponentsExpr: buildIdentityComponentsExpr('lower(d.path)'),
      alternateExpr: 'lower(d.project_relative_path)',
      alternateComponentsExpr: buildIdentityComponentsExpr('lower(d.project_relative_path)'),
      normalizedQuery: query.normalizedQuery,
      rawTokens: query.rawTokens,
      expandedTokens: query.expandedTokens,
    })
    const identityCandidates = buildIdentityCandidatePredicateSql({
      canonicalExpr: 'lower(d.path)',
      canonicalComponentsExpr: buildIdentityComponentsExpr('lower(d.path)'),
      alternateExpr: 'lower(d.project_relative_path)',
      alternateComponentsExpr: buildIdentityComponentsExpr('lower(d.project_relative_path)'),
      expandedTokens: query.expandedTokens,
    })
    const statement = this.ensureOpen().prepare(
      `
          WITH raw_candidates AS (
            SELECT
              d.path,
              (-bm25(document_fts)) AS text_score
            FROM document_fts
            INNER JOIN documents d ON d.path = document_fts.path
            WHERE document_fts MATCH ?

            UNION ALL

            SELECT
              d.path,
              0.0 AS text_score
            FROM documents d
            WHERE ${identityCandidates.sql}
          ),
          candidates AS (
            SELECT path, max(text_score) AS text_score
            FROM raw_candidates
            GROUP BY path
          )
          SELECT
            d.path AS id,
            ${ranking.selectSql},
            c.text_score
          FROM candidates c
          INNER JOIN documents d ON d.path = c.path
          WHERE specd_search_accepts(d.path, d.project_relative_path, d.workspace) = 1
          ORDER BY identity_tier DESC, identity_token_hits DESC, identity_match_strength DESC, text_score DESC, d.path ASC
          LIMIT ?
        `,
    )
    const accepts: SearchPredicate = (path, projectRelativePath, workspace) => {
      if (options.workspace !== undefined && workspace !== options.workspace) return false
      if (options.excludeWorkspaces?.includes(workspace)) return false
      if (matchesExclude(path, options.excludePaths, options.excludeWorkspaces)) return false
      return (
        options.filePattern === undefined ||
        matchesFilePattern(options.filePattern, path, projectRelativePath ?? undefined)
      )
    }
    const rows = this.runFiltered(accepts, () =>
      statement.all(
        query.ftsQuery,
        ...identityCandidates.params,
        ...ranking.params,
        toSearchLimit(options.limit),
      ),
    ) as RankedSearchRow[]

    return this.hydrateSearchRows<DocumentSearchRow>(
      rows,
      query.ftsQuery,
      (placeholders) =>
        `SELECT path AS id, path, project_relative_path, content_hash, content, workspace FROM documents WHERE path IN (${placeholders})`,
      (placeholders) =>
        `SELECT path AS id, snippet(document_fts, 2, '', '', '...', 32) AS snippet FROM document_fts WHERE document_fts MATCH ? AND path IN (${placeholders})`,
    ).map(({ ranked, row, snippet }) => {
      const { startLine, endLine } = this.calculateLineRange(row.content, snippet)
      return {
        document: this.mapDocumentRow(row),
        score: composeIdentitySearchScore(
          ranked.identity_tier,
          ranked.identity_token_hits,
          ranked.identity_match_strength,
          ranked.text_score,
        ),
        snippet,
        startLine,
        endLine,
      }
    })
  }

  /**
   * Reads node columns and full-text snippets for the retained rows only, keeping
   * ranking order.
   *
   * @param ranked - Ranked and limited identifiers with their ranking columns.
   * @param ftsQuery - `MATCH` expression used to rank the rows.
   * @param selectRows - Builds the node query; it must alias the identifier as `id`.
   * @param selectSnippets - Builds the snippet query, taking the `MATCH` expression first.
   * @returns Retained rows with their snippet, empty when `MATCH` did not select them.
   */
  private hydrateSearchRows<TRow extends { readonly id: string }>(
    ranked: readonly RankedSearchRow[],
    ftsQuery: string,
    selectRows: (placeholders: string) => string,
    selectSnippets: (placeholders: string) => string,
  ): Array<{ ranked: RankedSearchRow; row: TRow; snippet: string }> {
    const rows = new Map<string, TRow>()
    const snippets = new Map<string, string>()
    // One bound parameter of each chunk is reserved for the MATCH expression.
    for (const chunk of chunksOf(
      ranked.map((item) => item.id),
      SQLITE_BATCH_PARAMETER_LIMIT - 1,
    )) {
      const placeholders = chunk.map(() => '?').join(', ')
      const db = this.ensureOpen()
      for (const row of db.prepare(selectRows(placeholders)).all(...chunk) as TRow[]) {
        rows.set(row.id, row)
      }
      for (const match of db
        .prepare(selectSnippets(placeholders))
        .all(ftsQuery, ...chunk) as Array<{
        id: string
        snippet: string
      }>) {
        snippets.set(match.id, match.snippet)
      }
    }

    return ranked.flatMap((item) => {
      const row = rows.get(item.id)
      return row === undefined ? [] : [{ ranked: item, row, snippet: snippets.get(item.id) ?? '' }]
    })
  }

  /**
   * Searches source candidates.
   *
   * @param query - Query parameter.
   * @returns The result of search source candidates.
   */
  searchSourceCandidates(query: SourceContentCandidateQuery): SourceContentCandidatePage {
    const db = this.ensureOpen()
    const terms = [...new Set([query.normalizedQuery, ...query.rawTerms, ...query.expandedTerms])]
      .map((term) => term.trim().toLowerCase())
      .filter((term) => term.length > 0)
    if (terms.length === 0 || query.limit <= 0) return { candidates: [] }

    const parsedOffset = Number.parseInt(query.cursor ?? '0', 10)
    const offset = Number.isFinite(parsedOffset) && parsedOffset >= 0 ? parsedOffset : 0
    const pageLimit = Math.min(query.limit, 512)
    const fetchLimit = pageLimit + 1
    const filters: string[] = []
    const filterParams: unknown[] = []
    if (query.workspace !== undefined) {
      filters.push('f.workspace = ?')
      filterParams.push(query.workspace)
    }
    if (query.excludeWorkspaces !== undefined && query.excludeWorkspaces.length > 0) {
      filters.push(`f.workspace NOT IN (${query.excludeWorkspaces.map(() => '?').join(', ')})`)
      filterParams.push(...query.excludeWorkspaces)
    }
    for (const pattern of query.excludePaths ?? []) {
      filters.push('lower(f.path) NOT GLOB lower(?)')
      filterParams.push(pattern)
    }
    if (query.filePattern !== undefined) {
      // `*` is the only wildcard: escape LIKE's own metacharacters, then translate `*`.
      const like = query.filePattern
        .replaceAll('\\', '/')
        .replace(/[%_]/g, '\\$&')
        .replaceAll('*', '%')
      filters.push(
        "(lower(f.path) LIKE lower(?) ESCAPE '\\' OR lower(f.project_relative_path) LIKE lower(?) ESCAPE '\\')",
      )
      filterParams.push(like, like)
    }
    const filterSql = filters.length === 0 ? '' : ` AND ${filters.join(' AND ')}`
    const longTerms = terms.filter((term) => term.length >= 3)
    const rows =
      longTerms.length > 0
        ? (db
            .prepare(
              `
                SELECT
                  f.path,
                  f.project_relative_path,
                  f.language,
                  f.content_hash,
                  f.workspace,
                  f.category,
                  f.description,
                  f.content,
                  f.namespace,
                  f.namespace_separator,
                  (-bm25(file_content_fts)) AS backend_score
                FROM file_content_fts
                INNER JOIN files f ON f.path = file_content_fts.path
                WHERE file_content_fts MATCH ?${filterSql}
                ORDER BY backend_score DESC, f.path ASC
                LIMIT ? OFFSET ?
              `,
            )
            .all(
              longTerms.map((term) => `"${term.replaceAll('"', '""')}"`).join(' OR '),
              ...filterParams,
              fetchLimit,
              offset,
            ) as Array<{
            path: string
            project_relative_path: string
            language: string
            content_hash: string
            workspace: string
            category?: string | null
            description: string | null
            content: string | null
            namespace?: string | null
            namespace_separator?: string | null
            backend_score: number
          }>)
        : (db
            .prepare(
              `
                SELECT
                  f.path,
                  f.project_relative_path,
                  f.language,
                  f.content_hash,
                  f.workspace,
                  f.category,
                  f.description,
                  f.content,
                  f.namespace,
                  f.namespace_separator,
                  1.0 AS backend_score
                FROM files f
                WHERE f.content IS NOT NULL
                  AND instr(lower(f.content), ?) > 0${filterSql}
                ORDER BY f.path ASC
                LIMIT ? OFFSET ?
              `,
            )
            .all(terms[0]!, ...filterParams, fetchLimit, offset) as Array<{
            path: string
            project_relative_path: string
            language: string
            content_hash: string
            workspace: string
            category?: string | null
            description: string | null
            content: string | null
            namespace?: string | null
            namespace_separator?: string | null
            backend_score: number
          }>)

    const hasNextPage = rows.length > pageLimit
    const pageRows = rows.slice(0, pageLimit)
    const nextOffset = offset + pageRows.length
    return {
      candidates: pageRows.map((row) => ({
        file: this.mapFileRow(row),
        backendScore: row.backend_score,
      })),
      ...(hasNextPage ? { nextCursor: String(nextOffset) } : {}),
    }
  }

  /**
   * Upserts file.
   *
   * @param file - File parameter.
   * @param symbols - Symbols parameter.
   * @param relations - Relations parameter.
   * @param referenceFacts - Reference facts parameter.
   */
  upsertFile(
    file: FileNode,
    symbols: SymbolNode[],
    relations: Relation[],
    referenceFacts?: ReferenceFactsWrite,
  ): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      this.deleteFileLocalState(db, file.path)
      this.insertFile(db, file)
      this.insertSymbols(db, symbols)
      this.insertRelations(db, relations)
      if (referenceFacts !== undefined) {
        this.replaceReferenceFactsInTransaction(db, referenceFacts)
      }
      this.refreshFileContentFtsEntry(db, file)
      this.touchIndexTimestamp(db)
    })()
  }

  /**
   * Removes file.
   *
   * @param filePath - File path parameter.
   */
  removeFile(filePath: string): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      this.deleteFileLocalState(db, filePath)
      this.touchIndexTimestamp(db)
    })()
  }

  /**
   * Upserts document.
   *
   * @param document - Document parameter.
   */
  upsertDocument(document: DocumentNode): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      this.insertDocument(db, document)
      this.touchIndexTimestamp(db)
    })()
  }

  /**
   * Removes document.
   *
   * @param documentPath - Document path parameter.
   */
  removeDocument(documentPath: string): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      db.prepare('DELETE FROM documents WHERE path = ?').run(documentPath)
      this.touchIndexTimestamp(db)
    })()
  }

  /**
   * Upserts spec.
   *
   * @param spec - Spec parameter.
   * @param relations - Relations parameter.
   */
  upsertSpec(spec: SpecNode, relations: Relation[]): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      db.prepare('DELETE FROM relations WHERE source = ? AND type = ?').run(
        spec.specId,
        RelationType.DependsOn,
      )
      this.insertSpec(db, spec)
      this.insertRelations(db, relations)
    })()
  }

  /**
   * Removes spec.
   *
   * @param specId - Spec id parameter.
   */
  removeSpec(specId: string): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      this.deleteSpecLocalState(db, specId)
    })()
  }

  /**
   * Removes specs.
   *
   * @param specIds - Spec ids parameter.
   */
  removeSpecs(specIds: readonly string[]): void {
    if (specIds.length === 0) return
    const db = this.ensureOpen()
    db.transaction(() => {
      for (const specId of specIds) {
        this.deleteSpecLocalState(db, specId)
      }
    })()
  }

  /**
   * Executes add relations operation.
   *
   * @param relations - Relations parameter.
   */
  addRelations(relations: Relation[]): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      this.insertRelations(db, relations)
    })()
  }

  /**
   * Executes read storage generation snapshot operation.
   *
   * @returns The result of read storage generation snapshot.
   */
  readStorageGenerationSnapshot(): StorageGenerationSnapshot {
    this.ensureOpen()
    return readStorageGeneration(this.storagePath)
  }

  /**
   * Executes rotate storage generation operation.
   *
   * @param _expectedGeneration - _expected generation parameter.
   */
  rotateStorageGeneration(_expectedGeneration?: string): void {
    void _expectedGeneration
    rotateStorageGeneration(this.storagePath)
  }

  /**
   * Retrieves indexed input observations.
   *
   * @param resources - Resources parameter.
   * @returns The result of get indexed input observations.
   */
  getIndexedInputObservations(
    resources: readonly IndexedResourceKey[],
  ): readonly IndexedInputObservation[] {
    if (resources.length === 0) return []
    const uniqueResources = [
      ...new Map(
        resources.map((resource) => [
          JSON.stringify([resource.workspace, resource.resourceKind, resource.resourceId]),
          resource,
        ]),
      ).values(),
    ]
    const rows: IndexedInputObservationRow[] = []
    for (let offset = 0; offset < uniqueResources.length; offset += 250) {
      const batch = uniqueResources.slice(offset, offset + 250)
      const clauses = batch.map(() => '(workspace = ? AND resource_kind = ? AND resource_id = ?)')
      const params = batch.flatMap((resource) => [
        resource.workspace,
        resource.resourceKind,
        resource.resourceId,
      ])
      rows.push(
        ...(this.statement(
          `SELECT * FROM indexed_input_observations WHERE ${clauses.join(' OR ')}`,
        ).all(...params) as IndexedInputObservationRow[]),
      )
    }
    return rows
      .map(toIndexedInputObservation)
      .sort((left, right) =>
        JSON.stringify([
          left.workspace,
          left.resourceKind,
          left.resourceId,
          left.inputKind,
          left.inputLocator,
        ]).localeCompare(
          JSON.stringify([
            right.workspace,
            right.resourceKind,
            right.resourceId,
            right.inputKind,
            right.inputLocator,
          ]),
        ),
      )
  }

  /**
   * Executes mark indexed inputs stale operation.
   *
   * @param updates - Updates parameter.
   */
  markIndexedInputsStale(updates: readonly MarkIndexedInputStaleInput[]): void {
    if (updates.length === 0) return
    const db = this.ensureOpen()
    const statement = db.prepare(
      `UPDATE indexed_input_observations SET stale = 1
       WHERE workspace = ? AND resource_kind = ? AND resource_id = ?
         AND input_kind = ? AND input_locator = ? AND indexed_content_hash = ?
         AND generation = ? AND COALESCE(last_observed_revision, '') = ?`,
    )
    db.transaction(() => {
      for (const update of updates) {
        statement.run(
          update.workspace,
          update.resourceKind,
          update.resourceId,
          update.inputKind,
          update.inputLocator,
          update.expectedIndexedContentHash,
          update.expectedGeneration,
          update.expectedRevision ?? '',
        )
      }
    })()
  }

  /**
   * Executes update indexed input observation operation.
   *
   * @param updates - Updates parameter.
   */
  updateIndexedInputObservation(updates: readonly UpdateIndexedInputObservationInput[]): void {
    if (updates.length === 0) return
    const db = this.ensureOpen()
    const statement = db.prepare(
      `UPDATE indexed_input_observations
       SET last_observed_mtime = ?, last_observed_size = ?
       WHERE workspace = ? AND resource_kind = ? AND resource_id = ?
         AND input_kind = ? AND input_locator = ? AND indexed_content_hash = ?
         AND generation = ? AND stale = 0 AND COALESCE(last_observed_revision, '') = ?`,
    )
    db.transaction(() => {
      for (const update of updates) {
        statement.run(
          update.lastObservedMtime,
          update.lastObservedSize,
          update.workspace,
          update.resourceKind,
          update.resourceId,
          update.inputKind,
          update.inputLocator,
          update.expectedIndexedContentHash,
          update.expectedGeneration,
          update.expectedRevision ?? '',
        )
      }
    })()
  }

  /**
   * Executes read freshness latches operation.
   *
   * @param workspaces - Workspaces parameter.
   * @returns The result of read freshness latches.
   */
  readFreshnessLatches(workspaces: readonly string[]): FreshnessLatches {
    const names = [...new Set(['__graph__', ...workspaces])].sort()
    const values = new Map<string, boolean>()
    for (const chunk of chunksOf(names, getSqliteInputChunkSize(0))) {
      const rows = this.statement(
        `SELECT workspace, known_stale FROM freshness_latches WHERE workspace IN (${chunk.map(() => '?').join(', ')})`,
      ).all(...chunk) as Array<{ workspace: string; known_stale: number }>
      for (const row of rows) values.set(row.workspace, row.known_stale === 1)
    }
    return {
      graph: values.get('__graph__') ?? false,
      workspaces: Object.fromEntries(
        workspaces.map((workspace) => [workspace, values.get(workspace) ?? false]),
      ),
    }
  }

  /**
   * Executes mark workspaces and graph stale since last index operation.
   *
   * @param workspaces - Workspaces parameter.
   */
  markWorkspacesAndGraphStaleSinceLastIndex(workspaces: readonly string[]): void {
    const db = this.ensureOpen()
    const statement = db.prepare(
      `INSERT INTO freshness_latches (workspace, known_stale)
       VALUES (?, 1)
       ON CONFLICT(workspace) DO UPDATE SET known_stale = 1`,
    )
    db.transaction(() => {
      statement.run('__graph__')
      for (const workspace of new Set(workspaces)) {
        statement.run(workspace)
      }
    })()
  }

  /**
   * Executes replace reference facts operation.
   *
   * @param facts - Facts parameter.
   */
  replaceReferenceFacts(facts: ReferenceFactsWrite): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      this.replaceReferenceFactsInTransaction(db, facts)
    })()
  }

  /**
   * Finds logical symbols.
   *
   * @param lookups - Lookups parameter.
   * @returns The result of find logical symbols.
   */
  findLogicalSymbols(lookups: readonly LogicalSymbolLookup[]): LogicalSymbol[] {
    if (lookups.length === 0) return []
    const rows = this.statement(
      `SELECT id, workspace, surface, name, space, owner_id, member_kind, member_dispatch, member_accessor, native_kind, qualified_name FROM logical_symbols
       WHERE workspace = ? AND name = ?
         AND (? IS NULL OR surface = ?)
         AND (? IS NULL OR space = ?)
         AND (? IS NULL OR owner_id = ?)
         AND (? IS NULL OR member_kind = ?)
         AND (? IS NULL OR member_dispatch = ?)
         AND (? IS NULL OR member_accessor = ?)
         AND (? IS NULL OR native_kind = ?)`,
    )
    const results = new Map<string, LogicalSymbol>()
    for (const lookup of lookups) {
      for (const row of rows.all(
        lookup.workspace,
        lookup.name,
        lookup.surface ?? null,
        lookup.surface ?? null,
        lookup.space ?? null,
        lookup.space ?? null,
        lookup.ownerId ?? null,
        lookup.ownerId ?? null,
        lookup.memberKind ?? null,
        lookup.memberKind ?? null,
        lookup.memberDispatch ?? null,
        lookup.memberDispatch ?? null,
        lookup.memberAccessor ?? null,
        lookup.memberAccessor ?? null,
        lookup.nativeKind ?? null,
        lookup.nativeKind ?? null,
      ) as LogicalSymbolRow[]) {
        const symbol = this.mapLogicalSymbolRow(row)
        results.set(symbol.id, symbol)
      }
    }
    return [...results.values()].sort(compareLogicalSymbols)
  }

  /**
   * Finds every logical symbol whose stored qualified spelling equals one of the names.
   * @param qualifiedNames - Generic dotted spellings such as `GetStatus.execute`.
   * @returns Matching logical symbols in deterministic order.
   */
  findLogicalSymbolsByQualifiedNames(qualifiedNames: readonly string[]): LogicalSymbol[] {
    const names = [...new Set(qualifiedNames.filter((name) => name.length > 0))].sort()
    if (names.length === 0) return []
    const results = new Map<string, LogicalSymbol>()
    for (const chunk of chunksOf(names, getSqliteInputChunkSize(0))) {
      const placeholders = chunk.map(() => '?').join(', ')
      for (const row of this.statement(
        `SELECT id, workspace, surface, name, space, owner_id, member_kind, member_dispatch, member_accessor, native_kind, qualified_name FROM logical_symbols WHERE qualified_name IN (${placeholders})`,
      ).all(...chunk) as LogicalSymbolRow[]) {
        const symbol = this.mapLogicalSymbolRow(row)
        results.set(symbol.id, symbol)
      }
    }
    return [...results.values()].sort(compareLogicalSymbols)
  }

  /**
   * Finds logical declarations.
   *
   * @param logicalSymbolIds - Logical symbol ids parameter.
   * @returns The result of find logical declarations.
   */
  findLogicalDeclarations(logicalSymbolIds: readonly string[]): LogicalDeclaration[] {
    if (logicalSymbolIds.length === 0) return []
    return this.findDeclarations(logicalSymbolIds)
  }

  /**
   * Finds public bindings.
   *
   * @param lookups - Lookups parameter.
   * @returns The result of find public bindings.
   */
  findPublicBindings(lookups: readonly PublicBindingLookup[]): PublicBinding[] {
    if (lookups.length === 0) return []
    const rows = this.statement(
      `SELECT id, surface, exported_name, space, target_id FROM public_bindings
       WHERE surface = ? AND exported_name = ? AND (? IS NULL OR space = ?)`,
    )
    const results = new Map<string, PublicBinding>()
    for (const lookup of lookups) {
      for (const row of rows.all(
        lookup.surface,
        lookup.exportedName,
        lookup.space ?? null,
        lookup.space ?? null,
      ) as PublicBindingRow[]) {
        const binding = this.mapPublicBindingRow(row)
        results.set(binding.id, binding)
      }
    }
    return [...results.values()].sort(comparePublicBindings)
  }

  /**
   * Finds local bindings.
   *
   * @param lookups - Lookups parameter.
   * @returns The result of find local bindings.
   */
  findLocalBindings(lookups: readonly LocalBindingLookup[]): LocalBinding[] {
    if (lookups.length === 0) return []
    const rows = this.statement(
      `SELECT id, file_path, scope_id, local_name, space, target_id, start_line, start_column, end_line, end_column FROM local_bindings
       WHERE file_path = ? AND local_name = ?
         AND (? IS NULL OR scope_id = ?)
         AND (? IS NULL OR space = ?)`,
    )
    const results = new Map<string, LocalBinding>()
    for (const lookup of lookups) {
      for (const row of rows.all(
        lookup.filePath,
        lookup.localName,
        lookup.scopeId ?? null,
        lookup.scopeId ?? null,
        lookup.space ?? null,
        lookup.space ?? null,
      ) as LocalBindingRow[]) {
        const binding = this.mapLocalBindingRow(row)
        results.set(binding.id, binding)
      }
    }
    return [...results.values()].sort(compareLocalBindings)
  }

  /**
   * Finds resolution steps.
   *
   * @param fromIds - From ids parameter.
   * @returns The result of find resolution steps.
   */
  findResolutionSteps(fromIds: readonly string[]): ResolutionStep[] {
    if (fromIds.length === 0) return []
    const ids = [...new Set(fromIds)].sort()
    const results = new Map<string, ResolutionStep>()
    for (const chunk of chunksOf(ids, getSqliteInputChunkSize(0))) {
      const rows = this.statement(
        `SELECT from_id, to_id, kind FROM resolution_steps WHERE from_id IN (${chunk.map(() => '?').join(', ')})`,
      ).all(...chunk) as ResolutionStepRow[]
      for (const row of rows)
        results.set(`${row.from_id}\u0000${row.to_id}\u0000${row.kind}`, {
          fromId: row.from_id,
          toId: row.to_id,
          kind: row.kind,
        })
    }
    return [...results.values()].sort(compareResolutionSteps)
  }

  /**
   * Finds index coverage for specific file paths.
   *
   * @param filePaths - Array of file paths to query coverage for.
   * @returns The index coverage records for the matching files.
   */
  findIndexCoverage(filePaths: readonly string[]): IndexCoverage[] {
    if (filePaths.length === 0) return []
    const paths = [...new Set(filePaths)].sort()
    const rowsByPath = new Map<string, IndexCoverageRow>()
    for (const chunk of chunksOf(paths, getSqliteInputChunkSize(0))) {
      const rows = this.statement(
        `SELECT file_path, content_hash, status, reason, capabilities_json FROM index_coverage WHERE file_path IN (${chunk.map(() => '?').join(', ')})`,
      ).all(...chunk) as IndexCoverageRow[]
      for (const row of rows) rowsByPath.set(row.file_path, row)
    }
    return [...rowsByPath.values()]
      .map((row) => ({
        filePath: row.file_path,
        contentHash: row.content_hash ?? undefined,
        status: row.status as IndexCoverage['status'],
        reason: row.reason ?? undefined,
        capabilities: JSON.parse(row.capabilities_json) as string[],
      }))
      .sort(compareIndexCoverage)
  }

  /**
   * Retrieves all index coverage records across all files.
   *
   * @returns Array of all index coverage records ordered by file path.
   */
  getAllIndexCoverage(): IndexCoverage[] {
    const rows = this.statement(
      'SELECT file_path, content_hash, status, reason, capabilities_json FROM index_coverage ORDER BY file_path',
    ).all() as IndexCoverageRow[]
    return rows
      .map((row) => ({
        filePath: row.file_path,
        contentHash: row.content_hash ?? undefined,
        status: row.status as IndexCoverage['status'],
        reason: row.reason ?? undefined,
        capabilities: JSON.parse(row.capabilities_json) as string[],
      }))
      .sort(compareIndexCoverage)
  }

  /**
   * Commits one entire staged bulk index generation inside a single atomic SQLite transaction.
   * Emits progress events for each stage.
   * @param payload - Bulk index payload containing staged entities and metadata.
   * @param onProgress - Optional callback for tracking indexing stages.
   */
  commitBulkIndex(payload: BulkIndexPayload, onProgress?: (stage: string) => void): void {
    const db = this.ensureOpen()
    const indexedAt = new Date().toISOString()

    db.transaction(() => {
      onProgress?.('cleanup')
      if (payload.replaceCodeGraph === true) {
        this.clearLogicalGeneration(db)
      }
      for (const path of payload.removedFilePaths ?? []) {
        this.deleteFileLocalState(db, path)
      }
      for (const path of payload.removedDocumentPaths ?? []) {
        db.prepare('DELETE FROM documents WHERE path = ?').run(path)
      }
      for (const id of payload.removedSpecIds ?? []) {
        this.deleteSpecLocalState(db, id)
      }

      onProgress?.('files')
      this.insertFiles(db, payload.files)

      onProgress?.('documents')
      this.insertDocuments(db, payload.documents ?? [])

      onProgress?.('symbols')
      this.insertSymbols(db, payload.symbols)

      onProgress?.('specs')
      this.insertSpecs(db, payload.specs)

      if (payload.referenceFacts !== undefined) {
        onProgress?.('reference-facts')
        this.replaceReferenceFactsInTransaction(db, payload.referenceFacts)
      }

      if (payload.indexedWorkspaces !== undefined || (payload.observations?.length ?? 0) > 0) {
        onProgress?.('observations')
        this.replaceIndexedInputObservations(
          db,
          payload.observations ?? [],
          payload.indexedWorkspaces ?? [],
          payload.clearGraphStaleLatch === true,
        )
      }

      onProgress?.('relations')
      this.insertRelations(db, payload.relations)

      this.setMeta(db, 'lastIndexedAt', indexedAt)
      if (payload.vcsRef !== undefined) {
        this.setMeta(db, 'lastIndexedRef', payload.vcsRef)
      }
      if (payload.graphFingerprint !== undefined) {
        this.setMeta(db, 'graphFingerprint', payload.graphFingerprint)
      }

      if (payload.rebuildSearchIndexes !== false) {
        onProgress?.('search-indexes')
        this.rebuildFtsIndexesInTransaction(db)
      }
    })()

    this._lastIndexedAt = indexedAt
    if (payload.vcsRef !== undefined) this._lastIndexedRef = payload.vcsRef
    if (payload.graphFingerprint !== undefined) {
      this._graphFingerprint = payload.graphFingerprint
    }
  }

  /**
   * Initializes SQLite TEMP staging tables for a streaming bulk-index session.
   * No main-database transaction is held open across RPCs.
   */
  beginBulkStagingSession(): void {
    const db = this.ensureOpen()
    this.dropBulkStagingTables(db)
    db.pragma('temp_store = FILE')
    db.exec(`
      CREATE TEMP TABLE stage_removals (
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        PRIMARY KEY (kind, id)
      );
      CREATE TEMP TABLE stage_files (
        path TEXT NOT NULL,
        project_relative_path TEXT NOT NULL,
        language TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        workspace TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT,
        content TEXT,
        namespace TEXT,
        namespace_separator TEXT
      );
      CREATE TEMP TABLE stage_documents (
        path TEXT NOT NULL,
        project_relative_path TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        content TEXT NOT NULL,
        workspace TEXT NOT NULL
      );
      CREATE TEMP TABLE stage_symbols (
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        file_path TEXT NOT NULL,
        project_relative_path TEXT NOT NULL,
        parent_id TEXT,
        line INTEGER NOT NULL,
        column_number INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        end_column INTEGER NOT NULL,
        selection_start_line INTEGER NOT NULL,
        selection_start_column INTEGER NOT NULL,
        selection_end_line INTEGER NOT NULL,
        selection_end_column INTEGER NOT NULL,
        comment TEXT,
        declaration_text TEXT,
        return_type_text TEXT,
        return_type_supplement TEXT,
        throws_text TEXT,
        throws_supplement TEXT,
        return_principal_logical_id TEXT,
        return_principal_requires_unwrap INTEGER,
        search_text TEXT NOT NULL,
        name_lc TEXT NOT NULL,
        name_comp TEXT NOT NULL
      );
      CREATE TEMP TABLE stage_specs (
        spec_id TEXT NOT NULL,
        path TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        content TEXT NOT NULL,
        depends_on_json TEXT NOT NULL,
        workspace TEXT NOT NULL
      );
      CREATE TEMP TABLE stage_relations (
        source TEXT NOT NULL,
        target TEXT NOT NULL,
        type TEXT NOT NULL,
        metadata_json TEXT
      );
      CREATE TEMP TABLE stage_logical_symbols (
        id TEXT NOT NULL,
        workspace TEXT NOT NULL,
        surface TEXT NOT NULL,
        name TEXT NOT NULL,
        space TEXT NOT NULL,
        owner_id TEXT,
        member_kind TEXT,
        member_dispatch TEXT,
        member_accessor TEXT,
        native_kind TEXT,
        qualified_name TEXT
      );
      CREATE TEMP TABLE stage_logical_declarations (
        logical_symbol_id TEXT NOT NULL,
        symbol_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        line INTEGER NOT NULL,
        column_number INTEGER NOT NULL,
        end_line INTEGER,
        end_column INTEGER,
        kind TEXT NOT NULL,
        occurrence_form TEXT NOT NULL
      );
      CREATE TEMP TABLE stage_public_bindings (
        id TEXT NOT NULL,
        surface TEXT NOT NULL,
        exported_name TEXT NOT NULL,
        space TEXT NOT NULL,
        target_id TEXT
      );
      CREATE TEMP TABLE stage_local_bindings (
        id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        local_name TEXT NOT NULL,
        space TEXT NOT NULL,
        target_id TEXT,
        start_line INTEGER NOT NULL,
        start_column INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        end_column INTEGER NOT NULL
      );
      CREATE TEMP TABLE stage_resolution_steps (
        from_id TEXT NOT NULL,
        to_id TEXT NOT NULL,
        kind TEXT NOT NULL
      );
      CREATE TEMP TABLE stage_index_coverage (
        file_path TEXT NOT NULL,
        content_hash TEXT,
        status TEXT NOT NULL,
        reason TEXT,
        capabilities_json TEXT NOT NULL
      );
      CREATE TEMP TABLE stage_observations (
        workspace TEXT NOT NULL,
        resource_kind TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        input_kind TEXT NOT NULL,
        input_locator TEXT NOT NULL,
        indexed_content_hash TEXT NOT NULL,
        last_observed_mtime REAL,
        last_observed_size INTEGER,
        last_observed_revision TEXT,
        generation TEXT NOT NULL,
        stale INTEGER NOT NULL
      );
    `)
  }

  /**
   * Stages a bounded chunk of files into `temp.stage_files`.
   * @param files - File nodes to stage.
   */
  stageBulkFiles(files: readonly FileNode[]): void {
    if (files.length === 0) return
    const db = this.ensureOpen()
    const stmt = db.prepare(
      `INSERT INTO temp.stage_files (
        path, project_relative_path, language, content_hash, workspace,
        category, description, content, namespace, namespace_separator
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    db.transaction(() => {
      for (const file of files) {
        stmt.run(
          file.path,
          file.projectRelativePath,
          file.language,
          file.contentHash,
          file.workspace,
          file.category,
          file.description ?? null,
          file.content ?? null,
          file.namespace ?? null,
          file.namespaceSeparator ?? null,
        )
      }
    })()
  }

  /**
   * Stages a bounded chunk of documents into `temp.stage_documents`.
   * @param documents - Document nodes to stage.
   */
  stageBulkDocuments(documents: readonly DocumentNode[]): void {
    if (documents.length === 0) return
    const db = this.ensureOpen()
    const stmt = db.prepare(
      `INSERT INTO temp.stage_documents (
        path, project_relative_path, content_hash, content, workspace
      ) VALUES (?, ?, ?, ?, ?)`,
    )
    db.transaction(() => {
      for (const doc of documents) {
        stmt.run(doc.path, doc.projectRelativePath, doc.contentHash, doc.content, doc.workspace)
      }
    })()
  }

  /**
   * Stages a bounded chunk of symbols into `temp.stage_symbols`.
   * @param symbols - Symbol nodes to stage.
   */
  stageBulkSymbols(symbols: readonly SymbolNode[]): void {
    if (symbols.length === 0) return
    const db = this.ensureOpen()
    const stmt = db.prepare(
      `INSERT INTO temp.stage_symbols (
        id, name, kind, file_path, project_relative_path, parent_id,
        line, column_number, end_line, end_column,
        selection_start_line, selection_start_column, selection_end_line, selection_end_column,
        comment, declaration_text, return_type_text, return_type_supplement,
        throws_text, throws_supplement, return_principal_logical_id,
        return_principal_requires_unwrap, search_text, name_lc, name_comp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    db.transaction(() => {
      for (const sym of symbols) {
        const nameLc = toSqliteAsciiLower(sym.name)
        stmt.run(
          sym.id,
          sym.name,
          sym.kind,
          sym.filePath,
          sym.projectRelativePath ?? '',
          sym.parentId ?? null,
          sym.line,
          sym.column,
          sym.endLine,
          sym.endColumn,
          sym.selectionRange.startLine,
          sym.selectionRange.startColumn,
          sym.selectionRange.endLine,
          sym.selectionRange.endColumn,
          sym.comment ?? null,
          sym.declarationText ?? null,
          sym.returnTypeText ?? null,
          sym.returnTypeSupplement ?? null,
          sym.throwsText ?? null,
          sym.throwsSupplement ?? null,
          sym.returnPrincipalLogicalId ?? null,
          sym.returnPrincipalRequiresUnwrap === undefined
            ? null
            : sym.returnPrincipalRequiresUnwrap
              ? 1
              : 0,
          expandSymbolName(sym.name),
          nameLc,
          toSymbolIdentityComponents(nameLc),
        )
      }
    })()
  }

  /**
   * Stages a bounded chunk of specs into `temp.stage_specs`.
   * @param specs - Spec nodes to stage.
   */
  stageBulkSpecs(specs: readonly SpecNode[]): void {
    if (specs.length === 0) return
    const db = this.ensureOpen()
    const stmt = db.prepare(
      `INSERT INTO temp.stage_specs (
        spec_id, path, title, description, content_hash, content, depends_on_json, workspace
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    db.transaction(() => {
      for (const spec of specs) {
        stmt.run(
          spec.specId,
          spec.path,
          spec.title,
          spec.description,
          spec.contentHash,
          spec.content,
          JSON.stringify(spec.dependsOn ?? []),
          spec.workspace,
        )
      }
    })()
  }

  /**
   * Stages a bounded chunk of relations into `temp.stage_relations`.
   * @param relations - Relations to stage.
   */
  stageBulkRelations(relations: readonly Relation[]): void {
    if (relations.length === 0) return
    const db = this.ensureOpen()
    const stmt = db.prepare(
      'INSERT INTO temp.stage_relations (source, target, type, metadata_json) VALUES (?, ?, ?, ?)',
    )
    db.transaction(() => {
      for (const rel of relations) {
        stmt.run(
          rel.source,
          rel.target,
          rel.type,
          rel.metadata === undefined ? null : JSON.stringify(rel.metadata),
        )
      }
    })()
  }

  /**
   * Stages a bounded chunk of reference facts into the `temp.stage_*` semantic tables.
   * Multiple calls merge additively into the same session staging tables.
   * @param facts - Reference-fact chunk to stage.
   */
  stageBulkReferenceFacts(facts: ReferenceFactsWrite): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      if (facts.logicalSymbols.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO temp.stage_logical_symbols (
            id, workspace, surface, name, space, owner_id,
            member_kind, member_dispatch, member_accessor, native_kind, qualified_name
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        for (const symbol of facts.logicalSymbols) {
          stmt.run(
            symbol.id,
            symbol.workspace,
            symbol.surface,
            symbol.name,
            symbol.space,
            symbol.ownerId ?? null,
            symbol.memberSemantics?.kind ?? null,
            symbol.memberSemantics?.dispatch ?? null,
            symbol.memberSemantics?.accessor ?? null,
            symbol.memberSemantics?.nativeKind ?? null,
            symbol.qualifiedName ?? null,
          )
        }
      }
      if (facts.declarations.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO temp.stage_logical_declarations (
            logical_symbol_id, symbol_id, file_path, line, column_number,
            end_line, end_column, kind, occurrence_form
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        for (const { logicalSymbolId, declaration } of facts.declarations) {
          stmt.run(
            logicalSymbolId,
            declaration.symbolId,
            declaration.location.filePath,
            declaration.location.line,
            declaration.location.column,
            declaration.location.endLine ?? null,
            declaration.location.endColumn ?? null,
            declaration.kind,
            declaration.form ?? declaration.occurrenceForm ?? DeclarationOccurrenceForm.Definition,
          )
        }
      }
      if (facts.publicBindings.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO temp.stage_public_bindings (id, surface, exported_name, space, target_id)
           VALUES (?, ?, ?, ?, ?)`,
        )
        for (const binding of facts.publicBindings) {
          stmt.run(
            binding.id,
            binding.surface,
            binding.exportedName,
            binding.space,
            binding.targetId ?? null,
          )
        }
      }
      if (facts.localBindings.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO temp.stage_local_bindings (
            id, file_path, scope_id, local_name, space, target_id,
            start_line, start_column, end_line, end_column
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        for (const binding of facts.localBindings) {
          stmt.run(
            binding.id,
            binding.filePath,
            binding.scopeId,
            binding.localName,
            binding.space,
            binding.targetId ?? null,
            binding.range.startLine,
            binding.range.startColumn,
            binding.range.endLine,
            binding.range.endColumn,
          )
        }
      }
      if (facts.steps.length > 0) {
        const stmt = db.prepare(
          'INSERT INTO temp.stage_resolution_steps (from_id, to_id, kind) VALUES (?, ?, ?)',
        )
        for (const step of facts.steps) {
          stmt.run(step.fromId, step.toId, step.kind)
        }
      }
      if (facts.coverage.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO temp.stage_index_coverage (
            file_path, content_hash, status, reason, capabilities_json
          ) VALUES (?, ?, ?, ?, ?)`,
        )
        for (const coverage of facts.coverage) {
          stmt.run(
            coverage.filePath,
            coverage.contentHash ?? null,
            coverage.status,
            coverage.reason ?? null,
            JSON.stringify(coverage.capabilities),
          )
        }
      }
    })()
  }

  /**
   * Stages a bounded chunk of indexed-input observations into `temp.stage_observations`.
   * @param observations - Observations to stage.
   */
  stageBulkObservations(observations: readonly IndexedInputObservation[]): void {
    if (observations.length === 0) return
    const db = this.ensureOpen()
    const stmt = db.prepare(
      `INSERT INTO temp.stage_observations (
        workspace, resource_kind, resource_id, input_kind, input_locator,
        indexed_content_hash, last_observed_mtime, last_observed_size,
        last_observed_revision, generation, stale
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    db.transaction(() => {
      for (const obs of observations) {
        stmt.run(
          obs.workspace,
          obs.resourceKind,
          obs.resourceId,
          obs.inputKind,
          obs.inputLocator,
          obs.indexedContentHash,
          obs.lastObservedMtime ?? null,
          obs.lastObservedSize ?? null,
          obs.lastObservedRevision ?? null,
          obs.generation,
          obs.stale ? 1 : 0,
        )
      }
    })()
  }

  /**
   * Stages removals into `temp.stage_removals`.
   * @param kind - Resource or coverage source kind.
   * @param ids - Identifiers to remove on commit.
   */
  stageBulkRemovals(kind: 'file' | 'document' | 'spec' | 'coverage', ids: readonly string[]): void {
    if (ids.length === 0) return
    const db = this.ensureOpen()
    const stmt = db.prepare('INSERT OR IGNORE INTO temp.stage_removals (kind, id) VALUES (?, ?)')
    db.transaction(() => {
      for (const id of ids) {
        stmt.run(kind, id)
      }
    })()
  }

  /**
   * Commits all rows staged in `temp.stage_*` into the main tables inside one atomic
   * SQLite transaction, dropping all `TEMP` staging tables before rebuilding FTS indexes.
   *
   * @param options - Commit metadata and flags.
   * @param onProgress - Optional stage progress callback.
   */
  commitBulkStagingSession(
    options: BulkStagingCommitOptions,
    onProgress?: (stage: string) => void,
  ): void {
    const db = this.ensureOpen()
    const indexedAt = new Date().toISOString()

    try {
      db.transaction(() => {
        onProgress?.('cleanup')
        if (options.replaceCodeGraph === true) {
          this.clearLogicalGeneration(db)
        }
        // Set-based removals for files, documents, and specs
        db.exec(`
          DELETE FROM relations
          WHERE source IN (
            SELECT id FROM symbols WHERE file_path IN (SELECT id FROM temp.stage_removals WHERE kind = 'file')
          ) OR target IN (
            SELECT id FROM symbols WHERE file_path IN (SELECT id FROM temp.stage_removals WHERE kind = 'file')
          );
          DELETE FROM symbol_name_tri
          WHERE id IN (
            SELECT id FROM symbols
            WHERE file_path IN (SELECT id FROM temp.stage_removals WHERE kind = 'file')
          );
          DELETE FROM symbols WHERE file_path IN (SELECT id FROM temp.stage_removals WHERE kind = 'file');
          DELETE FROM relations
          WHERE (source IN (SELECT id FROM temp.stage_removals WHERE kind = 'file')
             OR target IN (SELECT id FROM temp.stage_removals WHERE kind = 'file'))
             ${options.hasScopedCoverageReplacement === true ? "AND type NOT IN ('COVERS_FILE', 'COVERS_SYMBOL')" : ''};
          DELETE FROM file_content_fts WHERE path IN (SELECT id FROM temp.stage_removals WHERE kind = 'file');
          DELETE FROM files WHERE path IN (SELECT id FROM temp.stage_removals WHERE kind = 'file');

          DELETE FROM document_fts WHERE path IN (SELECT id FROM temp.stage_removals WHERE kind = 'document');
          DELETE FROM documents WHERE path IN (SELECT id FROM temp.stage_removals WHERE kind = 'document');

          DELETE FROM relations
          WHERE source IN (SELECT id FROM temp.stage_removals WHERE kind = 'spec')
             OR target IN (SELECT id FROM temp.stage_removals WHERE kind = 'spec');
          DELETE FROM spec_fts WHERE spec_id IN (SELECT id FROM temp.stage_removals WHERE kind = 'spec');
          DELETE FROM specs WHERE spec_id IN (SELECT id FROM temp.stage_removals WHERE kind = 'spec');
        `)

        onProgress?.('files')
        db.exec(`
          INSERT INTO files (
            path, project_relative_path, language, content_hash, workspace,
            category, description, content, namespace, namespace_separator
          )
          SELECT
            path, project_relative_path, language, content_hash, workspace,
            category, description, content, namespace, namespace_separator
          FROM temp.stage_files
          WHERE true
          ON CONFLICT(path) DO UPDATE SET
            project_relative_path = excluded.project_relative_path,
            language = excluded.language,
            content_hash = excluded.content_hash,
            workspace = excluded.workspace,
            category = excluded.category,
            description = excluded.description,
            content = excluded.content,
            namespace = excluded.namespace,
            namespace_separator = excluded.namespace_separator
        `)

        onProgress?.('documents')
        db.exec(`
          INSERT INTO documents (path, project_relative_path, content_hash, content, workspace)
          SELECT path, project_relative_path, content_hash, content, workspace
          FROM temp.stage_documents
          WHERE true
          ON CONFLICT(path) DO UPDATE SET
            project_relative_path = excluded.project_relative_path,
            content_hash = excluded.content_hash,
            content = excluded.content,
            workspace = excluded.workspace
        `)

        onProgress?.('symbols')
        db.exec(`
          INSERT INTO symbols (
            id, name, kind, file_path, project_relative_path, parent_id,
            line, column_number, end_line, end_column,
            selection_start_line, selection_start_column, selection_end_line, selection_end_column,
            comment, declaration_text, return_type_text, return_type_supplement,
            throws_text, throws_supplement, return_principal_logical_id,
            return_principal_requires_unwrap, search_text, name_lc, name_comp
          )
          SELECT
            id, name, kind, file_path, project_relative_path, parent_id,
            line, column_number, end_line, end_column,
            selection_start_line, selection_start_column, selection_end_line, selection_end_column,
            comment, declaration_text, return_type_text, return_type_supplement,
            throws_text, throws_supplement, return_principal_logical_id,
            return_principal_requires_unwrap, search_text, name_lc, name_comp
          FROM temp.stage_symbols
          WHERE true
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            kind = excluded.kind,
            file_path = excluded.file_path,
            project_relative_path = excluded.project_relative_path,
            parent_id = excluded.parent_id,
            line = excluded.line,
            column_number = excluded.column_number,
            end_line = excluded.end_line,
            end_column = excluded.end_column,
            selection_start_line = excluded.selection_start_line,
            selection_start_column = excluded.selection_start_column,
            selection_end_line = excluded.selection_end_line,
            selection_end_column = excluded.selection_end_column,
            comment = excluded.comment,
            declaration_text = excluded.declaration_text,
            return_type_text = excluded.return_type_text,
            return_type_supplement = excluded.return_type_supplement,
            throws_text = excluded.throws_text,
            throws_supplement = excluded.throws_supplement,
            return_principal_logical_id = excluded.return_principal_logical_id,
            return_principal_requires_unwrap = excluded.return_principal_requires_unwrap,
            search_text = excluded.search_text,
            name_lc = excluded.name_lc,
            name_comp = excluded.name_comp
        `)

        onProgress?.('specs')
        db.exec(`
          INSERT INTO specs (
            spec_id, path, title, description, content_hash, content, depends_on_json, workspace
          )
          SELECT
            spec_id, path, title, description, content_hash, content, depends_on_json, workspace
          FROM temp.stage_specs
          WHERE true
          ON CONFLICT(spec_id) DO UPDATE SET
            path = excluded.path,
            title = excluded.title,
            description = excluded.description,
            content_hash = excluded.content_hash,
            content = excluded.content,
            depends_on_json = excluded.depends_on_json,
            workspace = excluded.workspace
        `)

        if (options.hasScopedCoverageReplacement === true) {
          db.exec(`DELETE FROM relations
            WHERE type = 'DEPENDS_ON' AND source IN (SELECT spec_id FROM temp.stage_specs)`)
        }

        if (options.hasReferenceFacts === true) {
          onProgress?.('reference-facts')
          if (options.hasScopedCoverageReplacement !== true) {
            db.prepare('DELETE FROM relations WHERE type IN (?, ?)').run(
              RelationType.CoversFile,
              RelationType.CoversSymbol,
            )
          }
          db.exec(`
            DELETE FROM resolution_steps;
            DELETE FROM local_bindings;
            DELETE FROM public_bindings;
            DELETE FROM logical_declarations;
            DELETE FROM logical_symbols;
            DELETE FROM index_coverage;

            INSERT INTO logical_symbols (
              id, workspace, surface, name, space, owner_id,
              member_kind, member_dispatch, member_accessor, native_kind, qualified_name
            )
            SELECT
              id, workspace, surface, name, space, owner_id,
              member_kind, member_dispatch, member_accessor, native_kind, qualified_name
            FROM temp.stage_logical_symbols;

            INSERT INTO logical_declarations (
              logical_symbol_id, symbol_id, file_path, line, column_number,
              end_line, end_column, kind, occurrence_form
            )
            SELECT
              logical_symbol_id, symbol_id, file_path, line, column_number,
              end_line, end_column, kind, occurrence_form
            FROM temp.stage_logical_declarations;

            INSERT INTO public_bindings (id, surface, exported_name, space, target_id)
            SELECT id, surface, exported_name, space, target_id
            FROM temp.stage_public_bindings;

            INSERT INTO local_bindings (
              id, file_path, scope_id, local_name, space, target_id,
              start_line, start_column, end_line, end_column
            )
            SELECT
              id, file_path, scope_id, local_name, space, target_id,
              start_line, start_column, end_line, end_column
            FROM temp.stage_local_bindings;

            INSERT INTO resolution_steps (from_id, to_id, kind)
            SELECT from_id, to_id, kind
            FROM temp.stage_resolution_steps;

            INSERT INTO index_coverage (
              file_path, content_hash, status, reason, capabilities_json
            )
            SELECT file_path, content_hash, status, reason, capabilities_json
            FROM temp.stage_index_coverage;
          `)
        }

        if (options.indexedWorkspaces !== undefined || options.hasObservations === true) {
          onProgress?.('observations')
          const deleteWorkspace = db.prepare(
            'DELETE FROM indexed_input_observations WHERE workspace = ?',
          )
          const resetLatch = db.prepare(
            `INSERT INTO freshness_latches (workspace, known_stale) VALUES (?, 0)
             ON CONFLICT(workspace) DO UPDATE SET known_stale = 0`,
          )
          for (const workspace of new Set(options.indexedWorkspaces ?? [])) {
            deleteWorkspace.run(workspace)
            resetLatch.run(workspace)
          }
          if (options.clearGraphStaleLatch === true) {
            resetLatch.run('__graph__')
          }
          db.exec(`
            INSERT OR REPLACE INTO indexed_input_observations (
              workspace, resource_kind, resource_id, input_kind, input_locator,
              indexed_content_hash, last_observed_mtime, last_observed_size,
              last_observed_revision, generation, stale
            )
            SELECT
              workspace, resource_kind, resource_id, input_kind, input_locator,
              indexed_content_hash, last_observed_mtime, last_observed_size,
              last_observed_revision, generation, stale
            FROM temp.stage_observations
          `)
        }

        onProgress?.('relations')
        if (options.hasScopedCoverageReplacement === true) {
          db.exec(`
            DELETE FROM relations
            WHERE type IN ('COVERS_FILE', 'COVERS_SYMBOL')
              AND (source IN (SELECT id FROM temp.stage_removals WHERE kind = 'coverage')
                OR NOT EXISTS (SELECT 1 FROM specs WHERE spec_id = relations.source)
                OR (type = 'COVERS_FILE' AND NOT EXISTS (SELECT 1 FROM files WHERE path = relations.target))
                OR (type = 'COVERS_SYMBOL' AND NOT EXISTS (SELECT 1 FROM logical_symbols WHERE id = relations.target)));
          `)
        }
        db.exec(`
          INSERT INTO relations (source, target, type, metadata_json)
          SELECT r.source, r.target, r.type, r.metadata_json
          FROM temp.stage_relations r
          WHERE (
            (r.type = 'IMPORTS' AND EXISTS (SELECT 1 FROM files WHERE path = r.source) AND EXISTS (SELECT 1 FROM files WHERE path = r.target))
            OR (r.type IN ('DEFINES', 'EXPORTS') AND EXISTS (SELECT 1 FROM files WHERE path = r.source) AND EXISTS (SELECT 1 FROM symbols WHERE id = r.target))
            OR (r.type IN ('CALLS', 'CONSTRUCTS', 'USES_TYPE', 'RETURNS', 'THROWS') AND EXISTS (SELECT 1 FROM symbols WHERE id = r.source) AND (EXISTS (SELECT 1 FROM symbols WHERE id = r.target) OR EXISTS (SELECT 1 FROM public_bindings WHERE id = r.target)))
            OR (r.type IN ('EXTENDS', 'IMPLEMENTS', 'OVERRIDES') AND EXISTS (SELECT 1 FROM symbols WHERE id = r.source) AND EXISTS (SELECT 1 FROM symbols WHERE id = r.target))
            OR (r.type = 'DEPENDS_ON' AND EXISTS (SELECT 1 FROM specs WHERE spec_id = r.source) AND EXISTS (SELECT 1 FROM specs WHERE spec_id = r.target))
            OR (r.type = 'COVERS_FILE' AND EXISTS (SELECT 1 FROM specs WHERE spec_id = r.source) AND EXISTS (SELECT 1 FROM files WHERE path = r.target))
            OR (r.type = 'COVERS_SYMBOL' AND EXISTS (SELECT 1 FROM specs WHERE spec_id = r.source) AND EXISTS (SELECT 1 FROM logical_symbols WHERE id = r.target))
          )
          ON CONFLICT(source, target, type) DO UPDATE SET
            metadata_json = excluded.metadata_json
        `)

        this.setMeta(db, 'lastIndexedAt', indexedAt)
        if (options.vcsRef !== undefined) {
          this.setMeta(db, 'lastIndexedRef', options.vcsRef)
        }
        if (options.graphFingerprint !== undefined) {
          this.setMeta(db, 'graphFingerprint', options.graphFingerprint)
        }

        if (options.rebuildSearchIndexes === false) {
          db.exec(`
            DELETE FROM symbol_name_tri WHERE id IN (SELECT id FROM temp.stage_symbols);
            INSERT INTO symbol_name_tri (id, name_lc)
            SELECT id, name_lc FROM temp.stage_symbols;
          `)
        }

        // Release TEMP staging tables BEFORE rebuilding FTS indexes
        this.dropBulkStagingTables(db)

        if (options.rebuildSearchIndexes !== false) {
          onProgress?.('search-indexes')
          this.rebuildFtsIndexesInTransaction(db)
        }
      })()

      this._lastIndexedAt = indexedAt
      if (options.vcsRef !== undefined) this._lastIndexedRef = options.vcsRef
      if (options.graphFingerprint !== undefined) {
        this._graphFingerprint = options.graphFingerprint
      }
    } finally {
      this.dropBulkStagingTables(db)
      db.pragma('temp_store = MEMORY')
    }
  }

  /**
   * Discards all `temp.stage_*` tables for a rolled-back bulk session without mutating main tables.
   */
  rollbackBulkStagingSession(): void {
    const db = this.ensureOpen()
    this.dropBulkStagingTables(db)
    db.pragma('temp_store = MEMORY')
  }

  /**
   * Drops all session-scoped `temp.stage_*` staging tables if present.
   * @param db - Open SQLite database handle.
   */
  private dropBulkStagingTables(db: SqliteDatabase): void {
    for (const table of BULK_STAGE_TABLES) {
      db.exec(`DROP TABLE IF EXISTS temp.${table}`)
    }
  }

  /**
   * Rebuilds full-text search indexes for files, documents, symbols, and specs.
   */
  rebuildFtsIndexes(): void {
    const db = this.ensureOpen()
    db.transaction(() => {
      this.rebuildFtsIndexesInTransaction(db)
    })()
  }

  /**
   * Ensures the database connection is open and returns it.
   *
   * @returns The open SQLite database instance.
   * @throws {StoreNotOpenError} When the database is not open.
   */
  private ensureOpen(): SqliteDatabase {
    if (this.db === undefined) {
      throw new StoreNotOpenError()
    }
    return this.db
  }

  /**
   * Asserts that any existing schema version in the database is compatible with the expected version.
   *
   * @param db - The SQLite database instance to check.
   * @throws {GraphSchemaIncompatibleError} When the schema version is incompatible.
   */
  private assertExistingSchemaCompatible(db: SqliteDatabase): void {
    const metaTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'")
      .get() as { name: string } | undefined
    if (metaTable === undefined) return
    const current = db.prepare('SELECT value FROM meta WHERE key = ?').get('schemaVersion') as
      | { value: string }
      | undefined
    if (current !== undefined && Number(current.value) !== SQLITE_SCHEMA_VERSION) {
      throw new GraphSchemaIncompatibleError(
        `SQLite graph storage schema ${current.value} is incompatible with expected ${SQLITE_SCHEMA_VERSION}; reindex to recreate derived storage`,
      )
    }
  }

  /**
   * Asserts that every ordinary table exposes the columns the current DDL declares.
   * A same-version database created by an older build can lack columns that
   * `CREATE TABLE IF NOT EXISTS` never adds.
   *
   * @param db - The SQLite database instance to check after the DDL ran.
   * @throws {GraphSchemaIncompatibleError} When a required table or column is missing.
   */
  private assertSchemaShape(db: SqliteDatabase): void {
    for (const [table, required] of Object.entries(REQUIRED_COLUMNS)) {
      const present = new Set(
        (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
          (column) => column.name,
        ),
      )
      const missing = required.filter((column) => !present.has(column))
      if (missing.length > 0) {
        throw new GraphSchemaIncompatibleError(
          `SQLite graph storage table ${table} is missing columns ${missing.join(', ')}; reindex to recreate derived storage`,
        )
      }
    }
  }

  /**
   * Ensures the database schema version record exists and matches expected version.
   *
   * @throws {GraphSchemaIncompatibleError} When the schema version is incompatible.
   */
  private ensureSchemaVersion(): void {
    const db = this.ensureOpen()
    const current = db.prepare('SELECT value FROM meta WHERE key = ?').get('schemaVersion') as
      | { value: string }
      | undefined
    if (current === undefined) {
      this.setMeta(db, 'schemaVersion', String(SQLITE_SCHEMA_VERSION))
      return
    }
    if (Number(current.value) !== SQLITE_SCHEMA_VERSION) {
      db.close()
      this.db = undefined
      this.preparedStatements.clear()
      throw new GraphSchemaIncompatibleError(
        `SQLite graph storage schema ${current.value} is incompatible with expected ${SQLITE_SCHEMA_VERSION}; reindex to recreate derived storage`,
      )
    }
  }

  /**
   * Executes configure database operation.
   *
   * @param db - Db parameter.
   */
  private configureDatabase(db: SqliteDatabase): void {
    db.function('specd_search_accepts', (path, projectRelativePath, extra) => {
      const accepts = this.searchPredicate
      if (accepts === undefined) return 1
      return accepts(path as string, projectRelativePath as string | null, extra as string) ? 1 : 0
    })
    db.pragma('foreign_keys = ON')
    db.pragma('journal_mode = WAL')
    db.pragma(`busy_timeout = ${SQLiteGraphDatabase.SQLITE_BUSY_TIMEOUT_MS}`)
    db.pragma('synchronous = NORMAL')
    db.pragma('temp_store = MEMORY')
    db.exec(SQLITE_SCHEMA_DDL)
  }

  /**
   * LoadMetadata operation for load metadata.
   *
   */
  private loadMetadata(): void {
    const db = this.ensureOpen()
    const lastIndexedAt = db
      .prepare('SELECT value FROM meta WHERE key = ?')
      .get('lastIndexedAt') as { value: string } | undefined
    const lastIndexedRef = db
      .prepare('SELECT value FROM meta WHERE key = ?')
      .get('lastIndexedRef') as { value: string } | undefined
    const graphFingerprint = db
      .prepare('SELECT value FROM meta WHERE key = ?')
      .get('graphFingerprint') as { value: string } | undefined

    this._lastIndexedAt = lastIndexedAt?.value
    this._lastIndexedRef = lastIndexedRef?.value ?? null
    this._graphFingerprint = graphFingerprint?.value ?? null
  }

  /**
   * Executes set meta operation.
   *
   * @param db - Db parameter.
   * @param key - Key parameter.
   * @param value - Value parameter.
   */
  private setMeta(db: SqliteDatabase, key: string, value: string): void {
    db.prepare(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ).run(key, value)
  }

  /**
   * Executes touch index timestamp operation.
   *
   * @param db - Db parameter.
   */
  private touchIndexTimestamp(db: SqliteDatabase): void {
    this._lastIndexedAt = new Date().toISOString()
    this.setMeta(db, 'lastIndexedAt', this._lastIndexedAt)
  }

  /**
   * Executes insert file operation.
   *
   * @param db - Db parameter.
   * @param file - File parameter.
   */
  private insertFile(db: SqliteDatabase, file: FileNode): void {
    db.prepare(
      `
        INSERT INTO files (path, project_relative_path, language, content_hash, workspace, category, description, content, namespace, namespace_separator)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(path) DO UPDATE SET
          project_relative_path = excluded.project_relative_path,
          language = excluded.language,
          content_hash = excluded.content_hash,
          workspace = excluded.workspace,
          category = excluded.category,
          description = excluded.description,
          content = excluded.content,
          namespace = excluded.namespace,
          namespace_separator = excluded.namespace_separator
      `,
    ).run(
      file.path,
      file.projectRelativePath,
      file.language,
      file.contentHash,
      file.workspace,
      file.category,
      file.description ?? null,
      file.content ?? null,
      file.namespace ?? null,
      file.namespaceSeparator ?? null,
    )
  }

  /**
   * Executes insert files operation.
   *
   * @param db - Db parameter.
   * @param files - Files parameter.
   */
  private insertFiles(db: SqliteDatabase, files: readonly FileNode[]): void {
    executeBatchedInsert(
      db,
      'INSERT INTO files (path, project_relative_path, language, content_hash, workspace, category, description, content, namespace, namespace_separator)',
      files.map((file) => [
        file.path,
        file.projectRelativePath,
        file.language,
        file.contentHash,
        file.workspace,
        file.category,
        file.description ?? null,
        file.content ?? null,
        file.namespace ?? null,
        file.namespaceSeparator ?? null,
      ]),
      `ON CONFLICT(path) DO UPDATE SET
        project_relative_path = excluded.project_relative_path,
        language = excluded.language,
        content_hash = excluded.content_hash,
        workspace = excluded.workspace,
        category = excluded.category,
        description = excluded.description,
        content = excluded.content,
        namespace = excluded.namespace,
        namespace_separator = excluded.namespace_separator`,
    )
  }

  /**
   * Executes replace indexed input observations operation.
   *
   * @param db - Db parameter.
   * @param observations - Observations parameter.
   * @param indexedWorkspaces - Indexed workspaces parameter.
   * @param clearGraphLatch - Clear graph latch parameter.
   */
  private replaceIndexedInputObservations(
    db: SqliteDatabase,
    observations: readonly IndexedInputObservation[],
    indexedWorkspaces: readonly string[],
    clearGraphLatch: boolean,
  ): void {
    const deleteWorkspace = db.prepare('DELETE FROM indexed_input_observations WHERE workspace = ?')
    const resetLatch = db.prepare(
      `INSERT INTO freshness_latches (workspace, known_stale) VALUES (?, 0)
       ON CONFLICT(workspace) DO UPDATE SET known_stale = 0`,
    )
    for (const workspace of new Set(indexedWorkspaces)) {
      deleteWorkspace.run(workspace)
      resetLatch.run(workspace)
    }
    if (clearGraphLatch) resetLatch.run('__graph__')

    executeBatchedInsert(
      db,
      `INSERT INTO indexed_input_observations (
        workspace, resource_kind, resource_id, input_kind, input_locator,
        indexed_content_hash, last_observed_mtime, last_observed_size,
        last_observed_revision, generation, stale
      )`,
      observations.map((observation) => [
        observation.workspace,
        observation.resourceKind,
        observation.resourceId,
        observation.inputKind,
        observation.inputLocator,
        observation.indexedContentHash,
        observation.lastObservedMtime ?? null,
        observation.lastObservedSize ?? null,
        observation.lastObservedRevision ?? null,
        observation.generation,
        observation.stale ? 1 : 0,
      ]),
    )
  }

  /**
   * Executes insert document operation.
   *
   * @param db - Db parameter.
   * @param document - Document parameter.
   */
  private insertDocument(db: SqliteDatabase, document: DocumentNode): void {
    db.prepare(
      `
        INSERT INTO documents (path, project_relative_path, content_hash, content, workspace)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(path) DO UPDATE SET
          project_relative_path = excluded.project_relative_path,
          content_hash = excluded.content_hash,
          content = excluded.content,
          workspace = excluded.workspace
      `,
    ).run(
      document.path,
      document.projectRelativePath,
      document.contentHash,
      document.content,
      document.workspace,
    )
  }

  /**
   * Executes insert documents operation.
   *
   * @param db - Db parameter.
   * @param documents - Documents parameter.
   */
  private insertDocuments(db: SqliteDatabase, documents: readonly DocumentNode[]): void {
    executeBatchedInsert(
      db,
      'INSERT INTO documents (path, project_relative_path, content_hash, content, workspace)',
      documents.map((document) => [
        document.path,
        document.projectRelativePath,
        document.contentHash,
        document.content,
        document.workspace,
      ]),
      `ON CONFLICT(path) DO UPDATE SET
        project_relative_path = excluded.project_relative_path,
        content_hash = excluded.content_hash,
        content = excluded.content,
        workspace = excluded.workspace`,
    )
  }

  /**
   * Executes insert symbols operation.
   *
   * @param db - Db parameter.
   * @param symbols - Symbols parameter.
   */
  private insertSymbols(db: SqliteDatabase, symbols: readonly SymbolNode[]): void {
    if (symbols.length === 0) return
    const normalized = symbols.map((symbol) => {
      const nameLc = toSqliteAsciiLower(symbol.name)
      return {
        symbol,
        nameLc,
        nameComp: toSymbolIdentityComponents(nameLc),
      }
    })
    executeBatchedInsert(
      db,
      `INSERT INTO symbols (
        id, name, kind, file_path, project_relative_path, parent_id, line, column_number, end_line, end_column,
        selection_start_line, selection_start_column, selection_end_line, selection_end_column,
        comment, declaration_text, return_type_text, return_type_supplement, throws_text, throws_supplement,
        return_principal_logical_id, return_principal_requires_unwrap, search_text, name_lc, name_comp
      )`,
      normalized.map(({ symbol, nameLc, nameComp }) => [
        symbol.id,
        symbol.name,
        symbol.kind,
        symbol.filePath,
        symbol.projectRelativePath,
        symbol.parentId ?? null,
        symbol.line,
        symbol.column,
        symbol.endLine,
        symbol.endColumn,
        symbol.selectionRange.startLine,
        symbol.selectionRange.startColumn,
        symbol.selectionRange.endLine,
        symbol.selectionRange.endColumn,
        symbol.comment ?? null,
        symbol.declarationText ?? null,
        symbol.returnTypeText ?? null,
        symbol.returnTypeSupplement ?? null,
        symbol.throwsText ?? null,
        symbol.throwsSupplement ?? null,
        symbol.returnPrincipalLogicalId ?? null,
        symbol.returnPrincipalRequiresUnwrap === undefined
          ? null
          : symbol.returnPrincipalRequiresUnwrap
            ? 1
            : 0,
        expandSymbolName(symbol.name),
        nameLc,
        nameComp,
      ]),
      `ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        kind = excluded.kind,
        file_path = excluded.file_path,
        project_relative_path = excluded.project_relative_path,
        parent_id = excluded.parent_id,
        line = excluded.line,
        column_number = excluded.column_number,
        end_line = excluded.end_line,
        end_column = excluded.end_column,
        selection_start_line = excluded.selection_start_line,
        selection_start_column = excluded.selection_start_column,
        selection_end_line = excluded.selection_end_line,
        selection_end_column = excluded.selection_end_column,
        comment = excluded.comment,
        declaration_text = excluded.declaration_text,
        return_type_text = excluded.return_type_text,
        return_type_supplement = excluded.return_type_supplement,
        throws_text = excluded.throws_text,
        throws_supplement = excluded.throws_supplement,
        return_principal_logical_id = excluded.return_principal_logical_id,
        return_principal_requires_unwrap = excluded.return_principal_requires_unwrap,
        search_text = excluded.search_text,
        name_lc = excluded.name_lc,
        name_comp = excluded.name_comp`,
    )
    const symbolIds = normalized.map(({ symbol }) => symbol.id)
    for (const chunk of chunksOf(symbolIds, getSqliteInputChunkSize(0))) {
      db.prepare(
        `DELETE FROM symbol_name_tri WHERE id IN (${chunk.map(() => '?').join(', ')})`,
      ).run(...chunk)
    }
    executeBatchedInsert(
      db,
      'INSERT INTO symbol_name_tri (id, name_lc)',
      normalized.map(({ symbol, nameLc }) => [symbol.id, nameLc]),
    )
  }

  /**
   * Executes insert spec operation.
   *
   * @param db - Db parameter.
   * @param spec - Spec parameter.
   */
  private insertSpec(db: SqliteDatabase, spec: SpecNode): void {
    db.prepare(
      `
        INSERT INTO specs (
          spec_id, path, title, description, content_hash, content, depends_on_json, workspace
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(spec_id) DO UPDATE SET
          path = excluded.path,
          title = excluded.title,
          description = excluded.description,
          content_hash = excluded.content_hash,
          content = excluded.content,
          depends_on_json = excluded.depends_on_json,
          workspace = excluded.workspace
      `,
    ).run(
      spec.specId,
      spec.path,
      spec.title,
      spec.description,
      spec.contentHash,
      spec.content,
      JSON.stringify(spec.dependsOn),
      spec.workspace,
    )
  }

  /**
   * Executes insert specs operation.
   *
   * @param db - Db parameter.
   * @param specs - Specs parameter.
   */
  private insertSpecs(db: SqliteDatabase, specs: readonly SpecNode[]): void {
    executeBatchedInsert(
      db,
      `INSERT INTO specs (
        spec_id, path, title, description, content_hash, content, depends_on_json, workspace
      )`,
      specs.map((spec) => [
        spec.specId,
        spec.path,
        spec.title,
        spec.description,
        spec.contentHash,
        spec.content,
        JSON.stringify(spec.dependsOn),
        spec.workspace,
      ]),
      `ON CONFLICT(spec_id) DO UPDATE SET
        path = excluded.path,
        title = excluded.title,
        description = excluded.description,
        content_hash = excluded.content_hash,
        content = excluded.content,
        depends_on_json = excluded.depends_on_json,
        workspace = excluded.workspace`,
    )
  }

  /**
   * Executes insert relations operation.
   *
   * @param db - Db parameter.
   * @param relations - Relations parameter.
   */
  private insertRelations(db: SqliteDatabase, relations: readonly Relation[]): void {
    if (relations.length === 0) return
    const endpointIds = this.loadRelationEndpointIds(db, relations)
    executeBatchedInsert(
      db,
      'INSERT INTO relations (source, target, type, metadata_json)',
      relations
        .filter((relation) => relationEndpointsExist(relation, endpointIds))
        .map((relation) => [
          relation.source,
          relation.target,
          relation.type,
          relation.metadata === undefined ? null : JSON.stringify(relation.metadata),
        ]),
      `ON CONFLICT(source, target, type) DO UPDATE SET
        metadata_json = excluded.metadata_json`,
    )
  }

  /**
   * LoadRelationEndpointIds operation for load relation endpoint ids.
   *
   * @param db - Db parameter.
   * @param relations - Relations parameter.
   * @returns The result of load relation endpoint ids.
   */
  private loadRelationEndpointIds(
    db: SqliteDatabase,
    relations: readonly Relation[],
  ): RelationEndpointIds {
    const candidates = new Set(relations.flatMap((relation) => [relation.source, relation.target]))
    return {
      files: loadExistingIds(db, 'files', 'path', candidates),
      symbols: loadExistingIds(db, 'symbols', 'id', candidates),
      logicalSymbols: loadExistingIds(db, 'logical_symbols', 'id', candidates),
      publicBindings: loadExistingIds(db, 'public_bindings', 'id', candidates),
      specs: loadExistingIds(db, 'specs', 'spec_id', candidates),
    }
  }

  /**
   * Executes delete file local state operation.
   *
   * @param db - Db parameter.
   * @param filePath - File path parameter.
   */
  private deleteFileLocalState(db: SqliteDatabase, filePath: string): void {
    db.prepare(
      `DELETE FROM relations
       WHERE source IN (SELECT id FROM symbols WHERE file_path = ?)
          OR target IN (SELECT id FROM symbols WHERE file_path = ?)`,
    ).run(filePath, filePath)
    db.prepare(
      'DELETE FROM symbol_name_tri WHERE id IN (SELECT id FROM symbols WHERE file_path = ?)',
    ).run(filePath)
    db.prepare('DELETE FROM symbols WHERE file_path = ?').run(filePath)

    db.prepare('DELETE FROM relations WHERE source = ? OR target = ?').run(filePath, filePath)
    db.prepare('DELETE FROM file_content_fts WHERE path = ?').run(filePath)
    db.prepare('DELETE FROM files WHERE path = ?').run(filePath)
  }

  /**
   * Executes refresh file content fts entry operation.
   *
   * @param db - Db parameter.
   * @param file - File parameter.
   */
  private refreshFileContentFtsEntry(db: SqliteDatabase, file: FileNode): void {
    db.prepare('DELETE FROM file_content_fts WHERE path = ?').run(file.path)
    if (file.content !== undefined) {
      db.prepare('INSERT INTO file_content_fts (path, content) VALUES (?, ?)').run(
        file.path,
        file.content,
      )
    }
  }

  /**
   * Executes delete spec local state operation.
   *
   * @param db - Db parameter.
   * @param specId - Spec id parameter.
   */
  private deleteSpecLocalState(db: SqliteDatabase, specId: string): void {
    db.prepare('DELETE FROM relations WHERE source = ? OR target = ?').run(specId, specId)
    db.prepare('DELETE FROM specs WHERE spec_id = ?').run(specId)
  }

  /**
   * Removes every row that can influence or expose a logical graph generation.
   * @param db - Open SQLite database participating in the clear transaction.
   */
  private clearLogicalGeneration(db: SqliteDatabase): void {
    db.prepare('DELETE FROM relations').run()
    db.prepare('DELETE FROM resolution_steps').run()
    db.prepare('DELETE FROM local_bindings').run()
    db.prepare('DELETE FROM public_bindings').run()
    db.prepare('DELETE FROM logical_declarations').run()
    db.prepare('DELETE FROM logical_symbols').run()
    db.prepare('DELETE FROM index_coverage').run()
    db.prepare('DELETE FROM indexed_input_observations').run()
    db.prepare('DELETE FROM freshness_latches').run()
    db.prepare('DELETE FROM symbols').run()
    db.prepare('DELETE FROM specs').run()
    db.prepare('DELETE FROM documents').run()
    db.prepare('DELETE FROM files').run()
    db.prepare(
      "DELETE FROM meta WHERE key IN ('lastIndexedAt', 'lastIndexedRef', 'graphFingerprint')",
    ).run()
    db.prepare('DELETE FROM symbol_fts').run()
    db.prepare('DELETE FROM symbol_name_tri').run()
    db.prepare('DELETE FROM spec_fts').run()
    db.prepare('DELETE FROM document_fts').run()
    db.prepare('DELETE FROM file_content_fts').run()
  }

  /**
   * Reads one oriented, resource-filtered set of impact relations.
   *
   * SQL identifiers below are selected exclusively from the closed resource and
   * direction unions. Every value derived from the request is supplied through
   * a bound parameter.
   *
   * @param input - Full frontier request.
   * @param direction - One concrete relation orientation.
   * @param frontier - Canonical, non-empty frontier identifiers.
   * @param relationTypes - Canonical, non-empty relation types.
   * @returns Rows admitted by the resource and filter predicates.
   * @throws {RangeError} If fixed filter values exhaust SQLite's parameter budget.
   */
  private queryImpactFrontierDirection(
    input: ImpactFrontierQuery,
    direction: 'upstream' | 'downstream',
    frontier: readonly string[],
    relationTypes: readonly RelationTypeValue[],
  ): {
    readonly rows: RelationRow[]
    readonly omittedFiles: readonly { readonly path: string; readonly category: FileCategory }[]
  } {
    const endpoint = direction === 'upstream' ? 'r.source' : 'r.target'
    const frontierEndpoint = direction === 'upstream' ? 'r.target' : 'r.source'
    const joins: string[] = []
    const conditions: string[] = []
    const filterParams: unknown[] = []
    const filter = input.filter
    const admittedCategories = resolveAdmittedCategories(filter)

    let workspaceColumn: string
    let categoryColumn: string | undefined
    let filePathColumn: string | undefined

    // Spec -> symbol coverage targets canonical logical symbols; expose their physical declarations
    // so symbol admission (kind, workspace, category) applies to real source declarations.
    const coversLogicalSymbols =
      input.resource === 'symbol' &&
      direction === 'downstream' &&
      relationTypes.length === 1 &&
      relationTypes[0] === RelationType.CoversSymbol
    const selectedTarget = coversLogicalSymbols ? 'ld.symbol_id' : 'r.target'

    if (input.resource === 'symbol') {
      if (coversLogicalSymbols) {
        joins.push(
          'JOIN logical_declarations ld ON ld.logical_symbol_id = r.target',
          'JOIN symbols n ON n.id = ld.symbol_id',
        )
      } else {
        joins.push(`JOIN symbols n ON n.id = ${endpoint}`)
      }
      joins.push('JOIN files f ON f.path = n.file_path')
      workspaceColumn = 'f.workspace'
      categoryColumn = 'f.category'
      filePathColumn = 'f.path'
      const kinds = [...new Set(filter?.kinds ?? [])].sort()
      if (kinds.length > 0) {
        conditions.push(`n.kind IN (${kinds.map(() => '?').join(', ')})`)
        filterParams.push(...kinds)
      }
    } else if (input.resource === 'file') {
      joins.push(`JOIN files n ON n.path = ${endpoint}`)
      workspaceColumn = 'n.workspace'
      categoryColumn = 'n.category'
      filePathColumn = 'n.path'
    } else {
      joins.push(`JOIN specs n ON n.spec_id = ${endpoint}`)
      workspaceColumn = 'n.workspace'
    }

    if (categoryColumn !== undefined) {
      conditions.push(`${categoryColumn} IN (${admittedCategories.map(() => '?').join(', ')})`)
      filterParams.push(...admittedCategories)
    }

    const includedWorkspaces = [...new Set(filter?.workspaces ?? [])].sort()
    if (includedWorkspaces.length > 0) {
      conditions.push(`${workspaceColumn} IN (${includedWorkspaces.map(() => '?').join(', ')})`)
      filterParams.push(...includedWorkspaces)
    }
    const excludedWorkspaces = [...new Set(filter?.excludeWorkspaces ?? [])].sort()
    if (excludedWorkspaces.length > 0) {
      conditions.push(`${workspaceColumn} NOT IN (${excludedWorkspaces.map(() => '?').join(', ')})`)
      filterParams.push(...excludedWorkspaces)
    }

    const nonAdmittedCategories =
      categoryColumn === undefined
        ? []
        : FILE_CATEGORIES.filter((c) => !admittedCategories.includes(c))

    const fixedParameterCount = relationTypes.length + filterParams.length
    const frontierChunkSize = SQLITE_BATCH_PARAMETER_LIMIT - fixedParameterCount
    if (frontierChunkSize < 1) {
      throw new RangeError('impact frontier filters exceed the SQLite batch parameter limit')
    }

    const rows: RelationRow[] = []
    const omittedFiles: { path: string; category: FileCategory }[] = []
    const relationTypePlaceholders = relationTypes.map(() => '?').join(', ')

    for (const frontierChunk of chunksOf(frontier, frontierChunkSize)) {
      const frontierPlaceholders = frontierChunk.map(() => '?').join(', ')
      const predicateSql = [
        `${frontierEndpoint} IN (${frontierPlaceholders})`,
        `r.type IN (${relationTypePlaceholders})`,
        ...conditions,
      ].join(' AND ')
      rows.push(
        ...(this.statement(
          `SELECT r.source, ${selectedTarget} AS target, r.type, r.metadata_json
           FROM relations r
           ${joins.join('\n')}
           WHERE ${predicateSql}
           ORDER BY r.source, r.type, target`,
        ).all(...frontierChunk, ...relationTypes, ...filterParams) as RelationRow[]),
      )

      if (
        categoryColumn !== undefined &&
        filePathColumn !== undefined &&
        nonAdmittedCategories.length > 0
      ) {
        const otherConditions: string[] = []
        const otherParams: unknown[] = []
        if (input.resource === 'symbol' && filter?.kinds !== undefined && filter.kinds.length > 0) {
          const kinds = [...new Set(filter.kinds)].sort()
          otherConditions.push(`n.kind IN (${kinds.map(() => '?').join(', ')})`)
          otherParams.push(...kinds)
        }
        if (includedWorkspaces.length > 0) {
          otherConditions.push(
            `${workspaceColumn} IN (${includedWorkspaces.map(() => '?').join(', ')})`,
          )
          otherParams.push(...includedWorkspaces)
        }
        if (excludedWorkspaces.length > 0) {
          otherConditions.push(
            `${workspaceColumn} NOT IN (${excludedWorkspaces.map(() => '?').join(', ')})`,
          )
          otherParams.push(...excludedWorkspaces)
        }

        const nonAdmittedPlaceholders = nonAdmittedCategories.map(() => '?').join(', ')
        const omittedPredicateSql = [
          `${frontierEndpoint} IN (${frontierPlaceholders})`,
          `r.type IN (${relationTypePlaceholders})`,
          `${categoryColumn} IN (${nonAdmittedPlaceholders})`,
          ...otherConditions,
        ].join(' AND ')

        const omittedRows = this.statement(
          `SELECT DISTINCT ${filePathColumn} AS path, ${categoryColumn} AS category
           FROM relations r
           ${joins.join('\n')}
           WHERE ${omittedPredicateSql}`,
        ).all(
          ...frontierChunk,
          ...relationTypes,
          ...nonAdmittedCategories,
          ...otherParams,
        ) as Array<{
          path: string
          category: FileCategory
        }>
        omittedFiles.push(...omittedRows)
      }
    }
    return { rows, omittedFiles }
  }

  /**
   * Retrieves relations by source.
   *
   * @param type - Type parameter.
   * @param source - Source parameter.
   * @returns The result of get relations by source.
   */
  private getRelationsBySource(type: RelationTypeValue, source: string): Relation[] {
    return this.readRelations(
      this.statement(
        'SELECT source, target, type, metadata_json FROM relations WHERE type = ? AND source = ?',
      ).all(type, source) as RelationRow[],
    )
  }

  /**
   * Retrieves relations by target.
   *
   * @param type - Type parameter.
   * @param target - Target parameter.
   * @returns The result of get relations by target.
   */
  private getRelationsByTarget(type: RelationTypeValue, target: string): Relation[] {
    return this.readRelations(
      this.statement(
        'SELECT source, target, type, metadata_json FROM relations WHERE type = ? AND target = ?',
      ).all(type, target) as RelationRow[],
    )
  }

  /**
   * Retrieves relations by targets.
   *
   * @param type - Type parameter.
   * @param targets - Targets parameter.
   * @returns The result of get relations by targets.
   */
  private getRelationsByTargets(type: RelationTypeValue, targets: readonly string[]): Relation[] {
    const uniqueTargets = [...new Set(targets)].sort()
    if (uniqueTargets.length === 0) return []
    const rowsByKey = new Map<string, RelationRow>()
    for (const chunk of chunksOf(uniqueTargets, getSqliteInputChunkSize(1))) {
      const placeholders = chunk.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT source, target, type, metadata_json FROM relations WHERE type = ? AND target IN (${placeholders}) ORDER BY source, type, target`,
      ).all(type, ...chunk) as RelationRow[]
      for (const row of rows)
        rowsByKey.set(`${row.source}\u0000${row.type}\u0000${row.target}`, row)
    }
    return this.readRelations([...rowsByKey.values()]).sort(compareRelations)
  }

  /**
   * Retrieves relations by source types.
   *
   * @param types - Types parameter.
   * @param source - Source parameter.
   * @returns The result of get relations by source types.
   */
  private getRelationsBySourceTypes(
    types: readonly RelationTypeValue[],
    source: string,
  ): Relation[] {
    const placeholders = types.map(() => '?').join(', ')
    return this.readRelations(
      this.statement(
        `SELECT source, target, type, metadata_json FROM relations WHERE type IN (${placeholders}) AND source = ?`,
      ).all(...types, source) as RelationRow[],
    )
  }

  /**
   * Retrieves relations by target types.
   *
   * @param types - Types parameter.
   * @param target - Target parameter.
   * @returns The result of get relations by target types.
   */
  private getRelationsByTargetTypes(
    types: readonly RelationTypeValue[],
    target: string,
  ): Relation[] {
    const placeholders = types.map(() => '?').join(', ')
    return this.readRelations(
      this.statement(
        `SELECT source, target, type, metadata_json FROM relations WHERE type IN (${placeholders}) AND target = ?`,
      ).all(...types, target) as RelationRow[],
    )
  }

  /**
   * Executes a set-based traversal-relation lookup with bounded SQL parameters.
   * @param direction - Relation endpoint matched against the symbol ids.
   * @param symbolIds - Symbol identifiers to match.
   * @param relationTypes - Relation types to include.
   * @returns Deduplicated relations ordered by source, type, then target.
   * @throws {RangeError} If relation types consume the complete SQLite parameter budget.
   */
  private getSymbolRelationsBatch(
    direction: 'source' | 'target',
    symbolIds: readonly string[],
    relationTypes: readonly RelationTypeValue[],
  ): Relation[] {
    const uniqueIds = [...new Set(symbolIds)]
    const uniqueTypes = [...new Set(relationTypes)].sort()
    if (uniqueIds.length === 0 || uniqueTypes.length === 0) return []

    const idChunkSize = SQLITE_BATCH_PARAMETER_LIMIT - uniqueTypes.length
    if (idChunkSize < 1) {
      throw new RangeError('relationTypes exceed the SQLite batch parameter limit')
    }

    const relationRows = new Map<string, RelationRow>()
    const typePlaceholders = uniqueTypes.map(() => '?').join(', ')
    for (const ids of chunksOf(uniqueIds, idChunkSize)) {
      const idPlaceholders = ids.map(() => '?').join(', ')
      const rows = this.statement(
        `SELECT source, target, type, metadata_json FROM relations WHERE ${direction} IN (${idPlaceholders}) AND type IN (${typePlaceholders})`,
      ).all(...ids, ...uniqueTypes) as RelationRow[]
      for (const row of rows) {
        relationRows.set(`${row.source}\u0000${row.type}\u0000${row.target}`, row)
      }
    }

    return this.readRelations([...relationRows.values()]).sort(compareRelations)
  }

  /**
   * Executes replace reference facts in transaction operation.
   *
   * @param db - Db parameter.
   * @param facts - Facts parameter.
   */
  private replaceReferenceFactsInTransaction(db: SqliteDatabase, facts: ReferenceFactsWrite): void {
    db.prepare('DELETE FROM relations WHERE type IN (?, ?)').run(
      RelationType.CoversFile,
      RelationType.CoversSymbol,
    )
    db.prepare('DELETE FROM resolution_steps').run()
    db.prepare('DELETE FROM local_bindings').run()
    db.prepare('DELETE FROM public_bindings').run()
    db.prepare('DELETE FROM logical_declarations').run()
    db.prepare('DELETE FROM logical_symbols').run()
    db.prepare('DELETE FROM index_coverage').run()

    executeBatchedInsert(
      db,
      'INSERT INTO logical_symbols (id, workspace, surface, name, space, owner_id, member_kind, member_dispatch, member_accessor, native_kind, qualified_name)',
      facts.logicalSymbols.map((symbol) => [
        symbol.id,
        symbol.workspace,
        symbol.surface,
        symbol.name,
        symbol.space,
        symbol.ownerId ?? null,
        symbol.memberSemantics?.kind ?? null,
        symbol.memberSemantics?.dispatch ?? null,
        symbol.memberSemantics?.accessor ?? null,
        symbol.memberSemantics?.nativeKind ?? null,
        symbol.qualifiedName ?? null,
      ]),
    )

    executeBatchedInsert(
      db,
      `INSERT INTO logical_declarations (
        logical_symbol_id, symbol_id, file_path, line, column_number, end_line, end_column, kind, occurrence_form
      )`,
      facts.declarations.map(({ logicalSymbolId, declaration }) => [
        logicalSymbolId,
        declaration.symbolId,
        declaration.location.filePath,
        declaration.location.line,
        declaration.location.column,
        declaration.location.endLine ?? null,
        declaration.location.endColumn ?? null,
        declaration.kind,
        declaration.form ?? declaration.occurrenceForm ?? DeclarationOccurrenceForm.Definition,
      ]),
    )

    executeBatchedInsert(
      db,
      'INSERT INTO public_bindings (id, surface, exported_name, space, target_id)',
      facts.publicBindings.map((binding) => [
        binding.id,
        binding.surface,
        binding.exportedName,
        binding.space,
        binding.targetId ?? null,
      ]),
    )

    executeBatchedInsert(
      db,
      'INSERT INTO local_bindings (id, file_path, scope_id, local_name, space, target_id, start_line, start_column, end_line, end_column)',
      facts.localBindings.map((binding) => [
        binding.id,
        binding.filePath,
        binding.scopeId,
        binding.localName,
        binding.space,
        binding.targetId ?? null,
        binding.range.startLine,
        binding.range.startColumn,
        binding.range.endLine,
        binding.range.endColumn,
      ]),
    )

    executeBatchedInsert(
      db,
      'INSERT INTO resolution_steps (from_id, to_id, kind)',
      facts.steps.map((step) => [step.fromId, step.toId, step.kind]),
    )

    executeBatchedInsert(
      db,
      'INSERT INTO index_coverage (file_path, content_hash, status, reason, capabilities_json)',
      facts.coverage.map((coverage) => [
        coverage.filePath,
        coverage.contentHash ?? null,
        coverage.status,
        coverage.reason ?? null,
        JSON.stringify(coverage.capabilities),
      ]),
    )
  }

  /**
   * Executes rebuild fts indexes in transaction operation.
   *
   * @param db - Db parameter.
   */
  private rebuildFtsIndexesInTransaction(db: SqliteDatabase): void {
    db.prepare('DELETE FROM symbol_fts').run()
    db.prepare('DELETE FROM symbol_name_tri').run()
    db.prepare('DELETE FROM spec_fts').run()
    db.prepare('DELETE FROM document_fts').run()
    db.prepare('DELETE FROM file_content_fts').run()

    const symbolInsert = db.prepare(
      'INSERT INTO symbol_fts (id, search_text, declaration_text, comment, return_type_supplement, throws_supplement) VALUES (?, ?, ?, ?, ?, ?)',
    )
    const logicalNames = new Map<
      string,
      { readonly name: string; readonly owner_id: string | null }
    >()
    for (const logical of db
      .prepare('SELECT id, name, owner_id FROM logical_symbols')
      .iterate() as IterableIterator<{
      id: string
      name: string
      owner_id: string | null
    }>) {
      logicalNames.set(logical.id, { name: logical.name, owner_id: logical.owner_id })
    }
    const qualifiedPath = (id: string, seen = new Set<string>()): string => {
      const logical = logicalNames.get(id)
      if (logical === undefined || seen.has(id)) return ''
      seen.add(id)
      if (logical.owner_id === null) return logical.name
      const owner = qualifiedPath(logical.owner_id, seen)
      return owner.length === 0 ? logical.name : `${owner}.${logical.name}`
    }
    const symbolBatchStmt = db.prepare(
      `
        SELECT
          s.id,
          s.name,
          s.declaration_text,
          s.comment,
          s.return_type_supplement,
          s.throws_supplement,
          COALESCE(
            group_concat(DISTINCT (
              l.workspace || ' ' || l.surface || ' ' || l.name || ' ' ||
              COALESCE(l.owner_id, '') || ' ' || COALESCE(pb.exported_name, '') || ' ' ||
              COALESCE(lb.local_name, '')
            )),
            ''
          ) AS reference_search,
          COALESCE(group_concat(DISTINCT l.id), '') AS logical_ids
        FROM (
          SELECT id, name, declaration_text, comment, return_type_supplement, throws_supplement
          FROM symbols
          WHERE id > ?
          ORDER BY id ASC
          LIMIT 2000
        ) s
        LEFT JOIN logical_declarations ld ON ld.symbol_id = s.id
        LEFT JOIN logical_symbols l ON l.id = ld.logical_symbol_id
        LEFT JOIN public_bindings pb ON pb.target_id = l.id
        LEFT JOIN local_bindings lb ON lb.target_id = l.id
        GROUP BY s.id, s.name, s.declaration_text, s.comment, s.return_type_supplement, s.throws_supplement
        ORDER BY s.id ASC
      `,
    )
    let lastSymbolId = ''
    for (;;) {
      const batch = symbolBatchStmt.all(lastSymbolId) as Array<{
        id: string
        name: string
        declaration_text: string | null
        comment: string | null
        return_type_supplement: string | null
        throws_supplement: string | null
        reference_search: string
        logical_ids: string
      }>
      if (batch.length === 0) break
      for (const row of batch) {
        const qualified = row.logical_ids
          .split(',')
          .map((id) => qualifiedPath(id))
          .filter((value) => value.length > 0)
          .join(' ')
        symbolInsert.run(
          row.id,
          expandSymbolName(`${row.name} ${row.reference_search} ${qualified}`),
          row.declaration_text ?? '',
          row.comment ?? '',
          row.return_type_supplement ?? '',
          row.throws_supplement ?? '',
        )
      }
      lastSymbolId = batch[batch.length - 1]!.id
      if (batch.length < 2000) break
    }
    logicalNames.clear()

    // Pure SQL FTS rebuilds for specs, documents, and file contents (zero JS heap allocation)
    db.exec(`
      INSERT INTO spec_fts (spec_id, title, description, content)
      SELECT spec_id, title, description, content FROM specs;

      INSERT INTO document_fts (path, project_relative_path, content)
      SELECT path, project_relative_path, content FROM documents;

      INSERT INTO file_content_fts (path, content)
      SELECT path, content FROM files WHERE content IS NOT NULL;

      INSERT INTO symbol_name_tri (id, name_lc)
      SELECT id, name_lc FROM symbols;
    `)
  }

  /**
   * Executes read relations operation.
   *
   * @param rows - Rows parameter.
   * @returns The result of read relations.
   */
  private readRelations(rows: readonly RelationRow[]): Relation[] {
    return rows.map((row) =>
      createRelation({
        source: row.source,
        target: row.target,
        type: row.type,
        ...(row.metadata_json !== null
          ? { metadata: JSON.parse(row.metadata_json) as Record<string, unknown> }
          : {}),
      }),
    )
  }

  /**
   * Executes read count operation.
   *
   * @param db - Db parameter.
   * @param sql - Sql parameter.
   * @param params - Params parameter.
   * @returns The result of read count.
   */
  private readCount(db: SqliteDatabase, sql: string, ...params: readonly unknown[]): number {
    const row = this.statement(sql).get(...(params as unknown[])) as { count: number }
    return Number(row.count)
  }

  /**
   * Executes statement operation.
   *
   * @param sql - Sql parameter.
   * @returns The result of statement.
   */
  private statement(sql: string): SqliteStatement {
    const existing = this.preparedStatements.get(sql)
    if (existing !== undefined) {
      return existing
    }

    const prepared = this.ensureOpen().prepare(sql)
    this.preparedStatements.set(sql, prepared)
    return prepared
  }

  /**
   * Executes calculate line range operation.
   *
   * @param content - Content parameter.
   * @param snippet - Snippet parameter.
   * @returns The result of calculate line range.
   */
  private calculateLineRange(
    content: string,
    snippet: string,
  ): { startLine: number; endLine: number } {
    const cleanSnippet =
      snippet
        .split('...')
        .find((part) => part.trim().length > 0)
        ?.trim() ?? ''
    if (cleanSnippet.length === 0) return { startLine: 1, endLine: 1 }

    const index = content.indexOf(cleanSnippet)
    if (index === -1) return { startLine: 1, endLine: 1 }

    const linesBefore = content.substring(0, index).split(/\r?\n/).length
    const snippetLines = snippet.split(/\r?\n/).length

    return {
      startLine: linesBefore,
      endLine: linesBefore + snippetLines - 1,
    }
  }

  /**
   * Maps a content-free files row onto a {@link FileSummary}.
   *
   * @param row - Persisted file summary columns.
   * @param row.path - Canonical file path.
   * @param row.project_relative_path - Project-relative file path.
   * @param row.language - Detected language identifier.
   * @param row.content_hash - Indexed content hash.
   * @param row.workspace - Owning workspace name.
   * @param row.category - Optional file category.
   * @param row.namespace - Optional enclosing namespace.
   * @param row.namespace_separator - Optional namespace separator.
   * @returns The mapped file summary without content or description.
   */
  private mapFileSummaryRow(row: {
    path: string
    project_relative_path: string
    language: string
    content_hash: string
    workspace: string
    category?: string | null
    namespace?: string | null
    namespace_separator?: string | null
  }): FileSummary {
    return {
      path: row.path,
      projectRelativePath: row.project_relative_path,
      language: row.language,
      contentHash: row.content_hash,
      workspace: row.workspace,
      category: (row.category ?? 'source') as FileCategory,
      ...(row.namespace != null ? { namespace: row.namespace } : {}),
      ...(row.namespace_separator != null ? { namespaceSeparator: row.namespace_separator } : {}),
    }
  }

  /**
   * Executes map file row operation.
   *
   * @param row - Row parameter.
   * @param row.path - The path value.
   * @param row.project_relative_path - The project relative path value.
   * @param row.language - The language value.
   * @param row.content_hash - The content hash value.
   * @param row.workspace - The workspace value.
   * @param row.description - The description value.
   * @param row.content - The content value.
   * @param row.category - The category value.
   * @param row.namespace - The namespace value.
   * @param row.namespace_separator - The namespace separator value.
   * @returns The result of map file row.
   */
  private mapFileRow(row: {
    path: string
    project_relative_path: string
    language: string
    content_hash: string
    workspace: string
    category?: string | null
    description: string | null
    content: string | null
    namespace?: string | null
    namespace_separator?: string | null
  }): FileNode {
    return createFileNode({
      path: row.path,
      projectRelativePath: row.project_relative_path,
      language: row.language,
      contentHash: row.content_hash,
      workspace: row.workspace,
      category: (row.category as FileCategory | undefined) ?? 'source',
      ...(row.description !== null ? { description: row.description } : {}),
      ...(row.content !== null ? { content: row.content } : {}),
      ...(row.namespace !== null && row.namespace !== undefined
        ? {
            namespace: row.namespace,
            ...(row.namespace_separator !== null && row.namespace_separator !== undefined
              ? { namespaceSeparator: row.namespace_separator }
              : {}),
          }
        : {}),
    })
  }

  /**
   * Executes map document row operation.
   *
   * @param row - Row parameter.
   * @param row.path - The path value.
   * @param row.project_relative_path - The project relative path value.
   * @param row.content_hash - The content hash value.
   * @param row.content - The content value.
   * @param row.workspace - The workspace value.
   * @returns The result of map document row.
   */
  private mapDocumentRow(row: {
    path: string
    project_relative_path: string
    content_hash: string
    content: string
    workspace: string
  }): DocumentNode {
    return createDocumentNode({
      path: row.path,
      projectRelativePath: row.project_relative_path,
      contentHash: row.content_hash,
      content: row.content,
      workspace: row.workspace,
    })
  }

  /**
   * Executes map symbol row operation.
   *
   * @param row - Row parameter.
   * @param row.id - The id value.
   * @param row.name - The name value.
   * @param row.kind - The kind value.
   * @param row.file_path - The file path value.
   * @param row.project_relative_path - The project-relative path value.
   * @param row.parent_id - The parent id value.
   * @param row.line - The line value.
   * @param row.column_number - The column number value.
   * @param row.end_line - The end line value.
   * @param row.end_column - The end column value.
   * @param row.selection_start_line - The selection start line value.
   * @param row.selection_start_column - The selection start column value.
   * @param row.selection_end_line - The selection end line value.
   * @param row.selection_end_column - The selection end column value.
   * @param row.comment - The comment value.
   * @param row.declaration_text - Canonical declaration text for the symbol contract.
   * @param row.return_type_text - Canonical return type text for the symbol contract.
   * @param row.return_type_supplement - Supplemental return type text (e.g. doc-only).
   * @param row.throws_text - Canonical throws contract text.
   * @param row.throws_supplement - Supplemental throws contract text (e.g. doc-only).
   * @param row.return_principal_logical_id - Logical id of the return principal type.
   * @param row.return_principal_requires_unwrap - Whether the return principal requires unwrap (0/1).
   * @returns The result of map symbol row.
   */
  private mapSymbolRow(row: {
    id: string
    name: string
    kind: string
    file_path: string
    project_relative_path?: string
    parent_id: string | null
    line: number
    column_number: number
    end_line: number
    end_column: number
    selection_start_line: number
    selection_start_column: number
    selection_end_line: number
    selection_end_column: number
    comment: string | null
    declaration_text?: string | null
    return_type_text?: string | null
    return_type_supplement?: string | null
    throws_text?: string | null
    throws_supplement?: string | null
    return_principal_logical_id?: string | null
    return_principal_requires_unwrap?: number | null
  }): SymbolNode {
    return createSymbolNode({
      name: row.name,
      kind: row.kind,
      filePath: row.file_path,
      projectRelativePath: row.project_relative_path ?? row.file_path,
      line: row.line,
      column: row.column_number,
      endLine: row.end_line,
      endColumn: row.end_column,
      selectionRange: {
        startLine: row.selection_start_line,
        startColumn: row.selection_start_column,
        endLine: row.selection_end_line,
        endColumn: row.selection_end_column,
      },
      parentId: row.parent_id ?? undefined,
      ...(row.comment !== null ? { comment: row.comment } : {}),
      ...(row.declaration_text != null ? { declarationText: row.declaration_text } : {}),
      ...(row.return_type_text != null ? { returnTypeText: row.return_type_text } : {}),
      ...(row.return_type_supplement != null
        ? { returnTypeSupplement: row.return_type_supplement }
        : {}),
      ...(row.throws_text != null ? { throwsText: row.throws_text } : {}),
      ...(row.throws_supplement != null ? { throwsSupplement: row.throws_supplement } : {}),
      ...(row.return_principal_logical_id != null
        ? { returnPrincipalLogicalId: row.return_principal_logical_id }
        : {}),
      ...(row.return_principal_requires_unwrap != null
        ? { returnPrincipalRequiresUnwrap: row.return_principal_requires_unwrap !== 0 }
        : {}),
    })
  }

  /**
   * Executes map logical symbol row operation.
   *
   * @param row - Row parameter.
   * @returns The result of map logical symbol row.
   */
  private mapLogicalSymbolRow(row: LogicalSymbolRow): LogicalSymbol {
    return normalizeLogicalSymbol({
      id: row.id,
      workspace: row.workspace,
      surface: row.surface,
      name: row.name,
      space: row.space,
      ownerId: row.owner_id ?? undefined,
      memberSemantics: memberSemanticsFromRow(row),
      ...(row.qualified_name == null || row.qualified_name === ''
        ? {}
        : { qualifiedName: row.qualified_name }),
    })
  }

  /**
   * Executes map logical declaration row operation.
   *
   * @param row - Row parameter.
   * @returns The result of map logical declaration row.
   */
  private mapLogicalDeclarationRow(row: LogicalDeclarationRow): LogicalDeclaration {
    return normalizeLogicalDeclaration({
      logicalSymbolId: row.logical_symbol_id,
      declaration: {
        logicalId: row.logical_symbol_id,
        symbolId: row.symbol_id,
        location: {
          filePath: row.file_path,
          line: row.line,
          column: row.column_number,
          endLine: row.end_line ?? row.line,
          endColumn: row.end_column ?? row.column_number,
        },
        kind: row.kind,
        form:
          (row.occurrence_form as DeclarationOccurrenceForm) ??
          DeclarationOccurrenceForm.Definition,
        occurrenceForm:
          (row.occurrence_form as DeclarationOccurrenceForm) ??
          DeclarationOccurrenceForm.Definition,
      },
    })
  }

  /**
   * Executes map public binding row operation.
   *
   * @param row - Row parameter.
   * @returns The result of map public binding row.
   */
  private mapPublicBindingRow(row: PublicBindingRow): PublicBinding {
    return normalizePublicBinding({
      id: row.id,
      surface: row.surface,
      exportedName: row.exported_name,
      space: row.space,
      targetId: row.target_id ?? undefined,
    })
  }

  /**
   * Executes map local binding row operation.
   *
   * @param row - Row parameter.
   * @returns The result of map local binding row.
   */
  private mapLocalBindingRow(row: LocalBindingRow): LocalBinding {
    return normalizeLocalBinding({
      id: row.id,
      filePath: row.file_path,
      scopeId: row.scope_id,
      localName: row.local_name,
      space: row.space,
      targetId: row.target_id ?? undefined,
      range: {
        startLine: row.start_line,
        startColumn: row.start_column,
        endLine: row.end_line,
        endColumn: row.end_column,
      },
    })
  }

  /**
   * Executes map spec row operation.
   *
   * @param row - Row parameter.
   * @param row.spec_id - The spec id value.
   * @param row.path - The path value.
   * @param row.title - The title value.
   * @param row.description - The description value.
   * @param row.content_hash - The content hash value.
   * @param row.content - The content value.
   * @param row.depends_on_json - The depends on json value.
   * @param row.workspace - The workspace value.
   * @returns The result of map spec row.
   */
  private mapSpecRow(row: {
    spec_id: string
    path: string
    title: string
    description: string
    content_hash: string
    content: string
    depends_on_json: string
    workspace: string
  }): SpecNode {
    return createSpecNode({
      specId: row.spec_id,
      path: row.path,
      title: row.title,
      description: row.description,
      contentHash: row.content_hash,
      content: row.content,
      dependsOn: JSON.parse(row.depends_on_json) as readonly string[],
      workspace: row.workspace,
    })
  }
}

/**
 * Executes to indexed input observation operation.
 *
 * @param row - Row parameter.
 * @returns The result of to indexed input observation.
 */
function toIndexedInputObservation(row: IndexedInputObservationRow): IndexedInputObservation {
  return {
    workspace: row.workspace,
    resourceKind: row.resource_kind,
    resourceId: row.resource_id,
    inputKind: row.input_kind,
    inputLocator: row.input_locator,
    indexedContentHash: row.indexed_content_hash,
    ...(row.last_observed_mtime !== null ? { lastObservedMtime: row.last_observed_mtime } : {}),
    ...(row.last_observed_size !== null ? { lastObservedSize: row.last_observed_size } : {}),
    ...(row.last_observed_revision !== null
      ? { lastObservedRevision: row.last_observed_revision }
      : {}),
    generation: row.generation,
    stale: row.stale === 1,
  }
}

/**
 * Rebuilds member semantics from the four nullable columns.
 * @param row - Logical-symbol table row.
 * @returns Member semantics, or undefined when the kind column is empty.
 */
function memberSemanticsFromRow(row: LogicalSymbolRow): MemberSemantics | undefined {
  if (row.member_kind == null || !isMemberKindValue(row.member_kind)) return undefined
  const dispatch =
    row.member_dispatch != null && isMemberDispatchValue(row.member_dispatch)
      ? row.member_dispatch
      : undefined
  const accessor =
    row.member_accessor != null && isMemberAccessorValue(row.member_accessor)
      ? row.member_accessor
      : undefined
  return {
    kind: row.member_kind,
    ...(dispatch === undefined ? {} : { dispatch }),
    ...(accessor === undefined ? {} : { accessor }),
    ...(row.native_kind == null || row.native_kind === '' ? {} : { nativeKind: row.native_kind }),
  }
}

/**
 * Checks whether a stored column is a member kind.
 * @param value - Column text.
 * @returns Whether the value is a member kind.
 */
function isMemberKindValue(value: string): value is MemberSemantics['kind'] {
  return Object.values(MemberKind).includes(value as MemberSemantics['kind'])
}

/**
 * Checks whether a stored column is a member dispatch.
 * @param value - Column text.
 * @returns Whether the value is a member dispatch.
 */
function isMemberDispatchValue(value: string): value is NonNullable<MemberSemantics['dispatch']> {
  return Object.values(MemberDispatch).includes(value as NonNullable<MemberSemantics['dispatch']>)
}

/**
 * Checks whether a stored column is a member accessor.
 * @param value - Column text.
 * @returns Whether the value is a member accessor.
 */
function isMemberAccessorValue(value: string): value is NonNullable<MemberSemantics['accessor']> {
  return Object.values(MemberAccessor).includes(value as NonNullable<MemberSemantics['accessor']>)
}

/**
 * Orders symbols deterministically by location and identifier.
 * @param left - First symbol.
 * @param right - Second symbol.
 * @returns Comparison result.
 */
function compareSymbolNodes(left: SymbolNode, right: SymbolNode): number {
  return (
    left.filePath.localeCompare(right.filePath) ||
    left.line - right.line ||
    left.column - right.column ||
    left.id.localeCompare(right.id)
  )
}

/**
 * PrepareExpandedSearchQuery operation for prepare expanded search query.
 *
 * @param rawQuery - Raw query parameter.
 * @returns The result of prepare expanded search query.
 */
function prepareExpandedSearchQuery(rawQuery: string): ExpandedIdentitySearchQuery {
  const query = expandSearchQuery(rawQuery)
  return {
    ...query,
    ftsQuery: sanitizeFtsQuery(query.expandedTokens),
  }
}

/**
 * BuildIdentityRankingSql operation for build identity ranking sql.
 *
 * @param options - Options parameter.
 * @returns The result of build identity ranking sql.
 */
function buildIdentityRankingSql(options: IdentityRankingSqlOptions): IdentityRankingSql {
  const baseTierParams: string[] = []
  const baseTierClauses: string[] = [`WHEN ${options.canonicalExpr} = ? THEN 5`]
  baseTierParams.push(options.normalizedQuery)

  if (options.alternateExpr !== undefined) {
    baseTierClauses.push(`WHEN ${options.alternateExpr} = ? THEN 4`)
    baseTierParams.push(options.normalizedQuery)
  }

  if (options.rawTokens.length === 1 && options.normalizedQuery.length > 0) {
    const prefixChecks = [`${options.canonicalExpr} LIKE ? ESCAPE '\\'`]
    baseTierParams.push(toPrefixLikePattern(options.normalizedQuery))
    if (options.alternateExpr !== undefined) {
      prefixChecks.push(`${options.alternateExpr} LIKE ? ESCAPE '\\'`)
      baseTierParams.push(toPrefixLikePattern(options.normalizedQuery))
    }
    baseTierClauses.push(`WHEN ${prefixChecks.join(' OR ')} THEN 3`)
  }

  const baseTierSql = `CASE ${baseTierClauses.join(' ')} ELSE 1 END`

  const tierTokenHits = buildTokenHitsSql(options)
  const scoreTokenHits = buildTokenHitsSql(options)
  const matchStrength = buildMatchStrengthSql(options)

  return {
    selectSql: `
      max(${baseTierSql}, CASE WHEN ${tierTokenHits.sql} > 0 THEN 2 ELSE 1 END) AS identity_tier,
      ${scoreTokenHits.sql} AS identity_token_hits,
      ${matchStrength.sql} AS identity_match_strength
    `,
    params: [
      ...baseTierParams,
      ...tierTokenHits.params,
      ...scoreTokenHits.params,
      ...matchStrength.params,
    ],
  }
}

/**
 * BuildIdentityCandidatePredicateSql operation for build identity candidate predicate sql.
 *
 * @param options - Options parameter.
 * @param options.canonicalExpr - The canonicalExpr value.
 * @param options.canonicalComponentsExpr - The canonicalComponentsExpr value.
 * @param options.alternateExpr - The alternateExpr value.
 * @param options.alternateComponentsExpr - The alternateComponentsExpr value.
 * @param options.expandedTokens - The expandedTokens value.
 * @returns The result of build identity candidate predicate sql.
 */
function buildIdentityCandidatePredicateSql(options: {
  canonicalExpr: string
  canonicalComponentsExpr: string
  alternateExpr?: string
  alternateComponentsExpr?: string
  expandedTokens: readonly string[]
}): IdentityCandidatePredicateSql {
  if (options.expandedTokens.length === 0) {
    return { sql: '0', params: [] }
  }

  const clauses: string[] = []
  const params: string[] = []
  for (const token of options.expandedTokens) {
    const predicate = buildIdentityCandidatePredicateForTokenSql(token, options)
    clauses.push(`(${predicate.sql})`)
    params.push(...predicate.params)
  }

  return {
    sql: clauses.join(' OR '),
    params,
  }
}

/**
 * BuildIdentityCandidatePredicateForTokenSql operation for build identity candidate predicate for token sql.
 *
 * @param token - Token parameter.
 * @param options - Options parameter.
 * @param options.canonicalExpr - The canonicalExpr value.
 * @param options.canonicalComponentsExpr - The canonicalComponentsExpr value.
 * @param options.alternateExpr - The alternateExpr value.
 * @param options.alternateComponentsExpr - The alternateComponentsExpr value.
 * @returns The result of build identity candidate predicate for token sql.
 */
function buildIdentityCandidatePredicateForTokenSql(
  token: string,
  options: {
    canonicalExpr: string
    canonicalComponentsExpr: string
    alternateExpr?: string
    alternateComponentsExpr?: string
  },
): IdentityCandidatePredicateSql {
  const canonical = buildIdentityCandidatePredicateForIdentitySql(
    token,
    options.canonicalExpr,
    options.canonicalComponentsExpr,
  )
  if (options.alternateExpr === undefined || options.alternateComponentsExpr === undefined) {
    return canonical
  }

  const alternate = buildIdentityCandidatePredicateForIdentitySql(
    token,
    options.alternateExpr,
    options.alternateComponentsExpr,
  )
  return {
    sql: `${canonical.sql} OR ${alternate.sql}`,
    params: [...canonical.params, ...alternate.params],
  }
}

/**
 * BuildIdentityCandidatePredicateForIdentitySql operation for build identity candidate predicate for identity sql.
 *
 * @param token - Token parameter.
 * @param identityExpr - Identity expr parameter.
 * @param componentExpr - Component expr parameter.
 * @returns The result of build identity candidate predicate for identity sql.
 */
function buildIdentityCandidatePredicateForIdentitySql(
  token: string,
  identityExpr: string,
  componentExpr: string,
): IdentityCandidatePredicateSql {
  return {
    sql: `
      ${identityExpr} = ?
      OR ${identityExpr} LIKE ? ESCAPE '\\'
      OR ${identityExpr} LIKE ? ESCAPE '\\'
      OR instr(${componentExpr}, ?) > 0
      OR ${identityExpr} LIKE ? ESCAPE '\\'
    `,
    params: [
      token,
      toPrefixLikePattern(token),
      toSuffixLikePattern(token),
      toComponentNeedle(token),
      toSubstringLikePattern(token),
    ],
  }
}

/**
 * BuildTokenHitsSql operation for build token hits sql.
 *
 * @param options - Options parameter.
 * @returns The result of build token hits sql.
 */
function buildTokenHitsSql(options: IdentityRankingSqlOptions): { sql: string; params: string[] } {
  if (options.expandedTokens.length === 0) {
    return { sql: '0', params: [] }
  }

  const parts: string[] = []
  const params: string[] = []
  for (const token of options.expandedTokens) {
    const strength = buildTokenStrengthSql(token, options)
    parts.push(`CASE WHEN ${strength.sql} > 0 THEN 1 ELSE 0 END`)
    params.push(...strength.params)
  }

  return {
    sql: parts.join(' + '),
    params,
  }
}

/**
 * BuildMatchStrengthSql operation for build match strength sql.
 *
 * @param options - Options parameter.
 * @returns The result of build match strength sql.
 */
function buildMatchStrengthSql(options: IdentityRankingSqlOptions): {
  sql: string
  params: string[]
} {
  if (options.expandedTokens.length === 0) {
    return { sql: '0', params: [] }
  }

  const parts: string[] = []
  const params: string[] = []
  for (const token of options.expandedTokens) {
    const strength = buildTokenStrengthSql(token, options)
    parts.push(strength.sql)
    params.push(...strength.params)
  }

  return {
    sql: parts.join(' + '),
    params,
  }
}

/**
 * BuildTokenStrengthSql operation for build token strength sql.
 *
 * @param token - Token parameter.
 * @param options - Options parameter.
 * @returns The result of build token strength sql.
 */
function buildTokenStrengthSql(
  token: string,
  options: IdentityRankingSqlOptions,
): { sql: string; params: string[] } {
  const canonical = buildTokenStrengthForIdentitySql(
    token,
    options.canonicalExpr,
    options.canonicalComponentsExpr,
  )
  if (options.alternateExpr === undefined || options.alternateComponentsExpr === undefined) {
    return canonical
  }

  const alternate = buildTokenStrengthForIdentitySql(
    token,
    options.alternateExpr,
    options.alternateComponentsExpr,
  )
  return {
    sql: `max(${canonical.sql}, ${alternate.sql})`,
    params: [...canonical.params, ...alternate.params],
  }
}

/**
 * BuildTokenStrengthForIdentitySql operation for build token strength for identity sql.
 *
 * @param token - Token parameter.
 * @param identityExpr - Identity expr parameter.
 * @param componentExpr - Component expr parameter.
 * @returns The result of build token strength for identity sql.
 */
function buildTokenStrengthForIdentitySql(
  token: string,
  identityExpr: string,
  componentExpr: string,
): { sql: string; params: string[] } {
  return {
    sql: `
      CASE
        WHEN ${identityExpr} = ? THEN 40
        WHEN ${identityExpr} LIKE ? ESCAPE '\\' THEN 30
        WHEN ${identityExpr} LIKE ? ESCAPE '\\' THEN 20
        WHEN instr(${componentExpr}, ?) > 0 THEN 15
        WHEN ${identityExpr} LIKE ? ESCAPE '\\' THEN 10
        ELSE 0
      END
    `,
    params: [
      token,
      toPrefixLikePattern(token),
      toSuffixLikePattern(token),
      toComponentNeedle(token),
      toSubstringLikePattern(token),
    ],
  }
}

/**
 * BuildIdentityComponentsExpr operation for build identity components expr.
 *
 * @param identityExpr - Identity expr parameter.
 * @returns The result of build identity components expr.
 */
function buildIdentityComponentsExpr(identityExpr: string): string {
  return `(' ' || replace(replace(replace(replace(replace(${identityExpr}, ':', ' '), '/', ' '), '_', ' '), '.', ' '), '-', ' ') || ' ')`
}

/**
 * Executes compose identity search score operation.
 *
 * @param identityTier - Identity tier parameter.
 * @param tokenHits - Token hits parameter.
 * @param matchStrength - Match strength parameter.
 * @param textScore - Text score parameter.
 * @returns The result of compose identity search score.
 */
function composeIdentitySearchScore(
  identityTier: number,
  tokenHits: number,
  matchStrength: number,
  textScore: number,
): number {
  return identityTier * 1_000_000 + tokenHits * 10_000 + matchStrength * 100 + textScore
}

/**
 * Executes normalize search tokens operation.
 *
 * @param query - Query parameter.
 * @returns The result of normalize search tokens.
 */
function normalizeSearchTokens(query: string | readonly string[]): readonly string[] {
  if (typeof query !== 'string') {
    const tokens: string[] = []
    for (const token of query) {
      if (token.trim().length > 0) {
        tokens.push(token)
      }
    }
    return tokens
  }

  const normalized = query.trim()
  if (normalized.length === 0) {
    return []
  }
  return normalized.split(/\s+/)
}

/**
 * Executes sanitize fts query operation.
 *
 * @param query - Query parameter.
 * @returns The result of sanitize fts query.
 */
function sanitizeFtsQuery(query: string | readonly string[]): string {
  const tokens = normalizeSearchTokens(query)
  if (tokens.length === 0) return ''
  return tokens.map((token) => '"' + token.replaceAll('"', '""') + '"').join(' OR ')
}

/**
 * Executes to prefix like pattern operation.
 *
 * @param value - Value parameter.
 * @returns The result of to prefix like pattern.
 */
function toPrefixLikePattern(value: string): string {
  return `${escapeLikePattern(value)}%`
}

/**
 * Executes to suffix like pattern operation.
 *
 * @param value - Value parameter.
 * @returns The result of to suffix like pattern.
 */
function toSuffixLikePattern(value: string): string {
  return `%${escapeLikePattern(value)}`
}

/**
 * Executes to substring like pattern operation.
 *
 * @param value - Value parameter.
 * @returns The result of to substring like pattern.
 */
function toSubstringLikePattern(value: string): string {
  return `%${escapeLikePattern(value)}%`
}

/**
 * Executes to component needle operation.
 *
 * @param value - Value parameter.
 * @returns The result of to component needle.
 */
function toComponentNeedle(value: string): string {
  return ` ${value} `
}

/**
 * Executes escape like pattern operation.
 *
 * @param value - Value parameter.
 * @returns The result of escape like pattern.
 */
function escapeLikePattern(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

/**
 * Splits a readonly list into non-empty bounded chunks.
 * @param values - Values to split.
 * @param size - Maximum values per chunk.
 * @returns Ordered non-empty chunks.
 */
function chunksOf<T>(values: readonly T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let offset = 0; offset < values.length; offset += size) {
    chunks.push(values.slice(offset, offset + size))
  }
  return chunks
}

/**
 * Orders relations by their stable storage-neutral identity.
 * @param left - Left relation.
 * @param right - Right relation.
 * @returns Negative, zero, or positive comparison result.
 */
function compareRelations(left: Relation, right: Relation): number {
  return (
    left.source.localeCompare(right.source) ||
    left.type.localeCompare(right.type) ||
    left.target.localeCompare(right.target)
  )
}

/**
 * Represents relation endpoint ids.
 */
interface RelationEndpointIds {
  readonly files: ReadonlySet<string>
  readonly symbols: ReadonlySet<string>
  readonly logicalSymbols: ReadonlySet<string>
  readonly publicBindings: ReadonlySet<string>
  readonly specs: ReadonlySet<string>
}

/**
 * Executes execute batched insert operation.
 *
 * @param db - Db parameter.
 * @param insertPrefix - Insert prefix parameter.
 * @param rows - Rows parameter.
 * @param suffix - Suffix parameter.
 */
function executeBatchedInsert(
  db: SqliteDatabase,
  insertPrefix: string,
  rows: readonly (readonly SqliteBindValue[])[],
  suffix = '',
): void {
  if (rows.length === 0) return
  const width = rows[0]!.length
  const batchSize = Math.max(1, Math.floor(900 / width))
  const valueGroup = `(${Array.from({ length: width }, () => '?').join(', ')})`
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize)
    const values = Array.from({ length: batch.length }, () => valueGroup).join(', ')
    db.prepare(`${insertPrefix} VALUES ${values} ${suffix}`).run(...batch.flat())
  }
}

/**
 * LoadExistingIds operation for load existing ids.
 *
 * @param db - Db parameter.
 * @param table - Table parameter.
 * @param column - Column parameter.
 * @param candidates - Candidates parameter.
 * @returns The result of load existing ids.
 */
function loadExistingIds(
  db: SqliteDatabase,
  table: 'files' | 'symbols' | 'logical_symbols' | 'public_bindings' | 'specs',
  column: 'path' | 'id' | 'spec_id',
  candidates: ReadonlySet<string>,
): Set<string> {
  const values = [...candidates]
  const result = new Set<string>()
  const chunkSize = 500
  for (let offset = 0; offset < values.length; offset += chunkSize) {
    const chunk = values.slice(offset, offset + chunkSize)
    const placeholders = chunk.map(() => '?').join(', ')
    const rows = db
      .prepare(`SELECT ${column} AS id FROM ${table} WHERE ${column} IN (${placeholders})`)
      .all(...chunk) as Array<{ id: string }>
    for (const row of rows) result.add(row.id)
  }
  return result
}

/**
 * Executes relation endpoints exist operation.
 *
 * @param relation - Relation parameter.
 * @param ids - Ids parameter.
 * @returns True if condition matches, false otherwise.
 */
function relationEndpointsExist(relation: Relation, ids: RelationEndpointIds): boolean {
  switch (relation.type) {
    case RelationType.Imports:
      return ids.files.has(relation.source) && ids.files.has(relation.target)
    case RelationType.Defines:
    case RelationType.Exports:
      return ids.files.has(relation.source) && ids.symbols.has(relation.target)
    case RelationType.Calls:
    case RelationType.Constructs:
    case RelationType.UsesType:
    case RelationType.Returns:
    case RelationType.Throws:
      return (
        ids.symbols.has(relation.source) &&
        (ids.symbols.has(relation.target) || ids.publicBindings.has(relation.target))
      )
    case RelationType.Extends:
    case RelationType.Implements:
    case RelationType.Overrides:
      return ids.symbols.has(relation.source) && ids.symbols.has(relation.target)
    case RelationType.DependsOn:
      return ids.specs.has(relation.source) && ids.specs.has(relation.target)
    case RelationType.CoversFile:
      return ids.specs.has(relation.source) && ids.files.has(relation.target)
    case RelationType.CoversSymbol:
      // Coverage targets are canonical logical symbols; a physical declaration ID is rejected.
      return ids.specs.has(relation.source) && ids.logicalSymbols.has(relation.target)
    default:
      return false
  }
}

/**
 * Limits destructive recovery eligibility to known derived-storage failures.
 * @param error - Error raised while opening the SQLite database.
 * @returns Recoverable classification, if the storage may be rebuilt safely.
 */
function getStorageRecoveryReason(error: unknown): GraphStorageRecoveryReason | undefined {
  if (error instanceof GraphSchemaIncompatibleError) {
    return 'SCHEMA_INCOMPATIBLE'
  }
  const record = error as { code?: unknown; message?: unknown }
  const code = typeof record?.code === 'string' ? record.code : ''
  const message = typeof record?.message === 'string' ? record.message : String(error)
  if (
    code === 'SQLITE_CORRUPT' ||
    code === 'SQLITE_NOTADB' ||
    /database disk image is malformed|file is not a database|database corrupt/i.test(message)
  ) {
    return 'CORRUPT'
  }
  return undefined
}
