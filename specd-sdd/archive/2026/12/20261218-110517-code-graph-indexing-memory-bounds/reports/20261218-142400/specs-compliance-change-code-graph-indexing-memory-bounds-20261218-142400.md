# Specs Compliance Report — `code-graph-indexing-memory-bounds` (Round 2)

- **Target**: Change `code-graph-indexing-memory-bounds`
- **Timestamp**: `20261218-142400`
- **Scope**: `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:indexer`
- **Global Specs Checked**: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/eslint`
- **Mode**: Read-only compliance re-audit (`full` verification, post round-1 fixes)

---

## Executive Summary

| Metric                                    | Count |
| :---------------------------------------- | :---: |
| Audited Specs                             |   3   |
| Global Specs Checked                      |   6   |
| Requirements Audited (new/modified)       |   5   |
| Discrepancies — High                      |   0   |
| Discrepancies — Medium                    |   0   |
| Discrepancies — Low                       |   0   |
| **Total Discrepancies**                   | **0** |
| Missing Test Areas                        |   0   |
| Unlinked Modified Functional Source Files |   0   |

All round-1 discrepancies (1 High, 3 Medium, 4 Low) and all 6 missing test areas have been resolved. All 17 verification scenarios pass (**17 PASS / 0 PARTIAL / 0 FAIL**), all 6 global specs are **Compliant**, and all 10 modified functional source files are linked.

---

## Detailed Findings

# Spec Compliance Audit (Re-Audit) — `code-graph` (`code-graph-indexing-memory-bounds`)

- **Change**: `code-graph-indexing-memory-bounds`
- **Audited Specs**:
  - `code-graph:graph-store`
  - `code-graph:sqlite-graph-store`
  - `code-graph:indexer`
- **Global Specs Checked**: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/eslint`
- **Mode**: Read-only compliance re-audit (post round-1 fixes)

---

## Requirements Summary

### 1. `code-graph:graph-store`

- **Added — Requirement: Metadata-only and lightweight summary queries**:
  - `GraphStore` declares explicit `abstract` summary query methods: `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, `findSymbolSummaries(filter)`.
  - `FileSummary` (`path`, `projectRelativePath`, `language`, `contentHash`, `workspace`, `category`, `namespace`, `namespaceSeparator`) omits `content` and `description`.
  - `DocumentSummary` (`path`, `projectRelativePath`, `contentHash`, `workspace`) omits `content`.
  - `SpecSummary` (`specId`, `path`, `title`, `contentHash`, `workspace`) omits `content` and full `description` prose.
  - `SymbolSummary` (`id`, `name`, `kind`, `filePath`, `parentId`, `line`, `column`, `endLine`, `endColumn`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`) omits persistence-only text fields (`comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, `projectRelativePath`).
  - Summary queries preserve filtering and deterministic ordering (`filePath`, `line`, `column`, `id`) of their full-node counterparts.
- **Modified — Requirement: Single-session bulk indexing**:
  - Backend implementations stage incoming chunks without retaining full generation payloads or raw contents in host/worker JS heap across chunks.
  - Post-commit search index rebuilds do not materialize full file/document/spec contents into JS memory.

### 2. `code-graph:sqlite-graph-store`

- **Modified — Requirement: Bulk indexing support**:
  - Staged chunks (files, documents, symbols, specs, reference facts, observations, relations, removals) are persisted directly into SQLite `TEMP` staging tables on the worker connection (using `{configPath}/tmp` via `SQLITE_TMPDIR`) rather than accumulated in unbounded JS arrays in `WorkerBulkSession`.
  - Reference-fact chunks merge into `TEMP` staging tables across calls.
  - No SQLite write transaction on the main database spans multiple worker RPCs.
  - Commit transfers staged rows atomically in one transaction, preserves endpoint validation and cross-chunk relation deduplication, and drops `TEMP` tables before post-commit FTS rebuilds.
  - Rollback or worker error discards `TEMP` tables without mutating main tables.
  - Serializable progress stages are emitted for cleanup, files, documents, symbols, specs, reference facts, observations, relations, and search indexes.
- **Added — Requirement: Bounded-memory FTS rebuild and summary queries**:
  - `rebuildFtsIndexesInTransaction` rebuilds `file_content_fts`, `document_fts`, and `spec_fts` using pure SQL `INSERT INTO ... SELECT ...`.
  - `rebuildFtsIndexesInTransaction` processes `symbol_fts` rows in bounded keyset-paginated batches (`WHERE id > ? ORDER BY id ASC LIMIT N`) rather than materializing the full join result via an unbounded `.all()`, using `.iterate()` for read-only lookup queries such as `logical_symbols`.
  - `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, and `findSymbolSummaries(filter)` execute targeted SQL `SELECT` projections omitting `content`, `description`, and persistence-only symbol columns.

### 3. `code-graph:indexer`

- **Modified — Requirement: Bounded analysis memory**:
  - **Metadata-only store reads**: Discovery, spec diffing, and unchanged-file hydration use `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, and `findSymbolSummaries`.
  - **No dead document or relation retention in `IndexSession`**: During `IndexCodeGraph` runs (with compact memory mode enabled on `IndexSession`), `IndexSession` does not retain full `DocumentNode` content or write-only relation/hierarchy copies beyond required resolution steps.
  - **Lightweight in-memory symbol projections**: Symbols in `IndexSession` omit persistence-only heavy fields (`comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`) and avoid retaining per-symbol `projectRelativePath` strings or unique `selectionRange` objects (using empty/shared placeholders where required by `SymbolNode` typing); full `SymbolNode` records are staged to Pass 1 chunks and read back chunk-by-chunk during bulk persistence.
  - **Disk-staged per-file analysis facts**: `IndexSession` retains only compact cross-file metadata (`reExports`, `allExport`, `packageName`, `namespace`); own-file Pass 2 facts are staged to disk per chunk and read back chunk-by-chunk; `FileAnalysis` omits `fileDescription` and unpacked `referenceFacts`.
  - **Disk-streamed file and document content**: Pass 1 staging JSON chunks omit raw `content`; bulk persistence streams file/document content from disk in bounded mini-batches directly into `writeSession.writeFiles` and `writeSession.writeDocuments`.
  - **Chunked bulk writes and intermediate cleanup**: Pass 2 intermediate maps are cleared immediately after consumption; `referenceFacts`, `observations`, `specs`, and final relations are written in bounded batches.
  - **No duplicate incremental hydration**: Unchanged files already hydrated via `hydratePersistedFile` are not re-fetched or re-registered.

---

## Implementation Status

| Spec                            | Requirement                                    | Status        | Primary Implementation Files                                                                                                                                                                                       |
| :------------------------------ | :--------------------------------------------- | :------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph:graph-store`        | Metadata-only and lightweight summary queries  | **Compliant** | `packages/code-graph/src/domain/ports/graph-store.ts`                                                                                                                                                              |
| `code-graph:graph-store`        | Single-session bulk indexing                   | **Compliant** | `packages/code-graph/src/domain/ports/graph-store.ts` (`CompatibilityIndexWriteSession.commit()` L1175–L1180 uses `getAllFileSummaries()` / `getAllDocumentSummaries()`)                                           |
| `code-graph:sqlite-graph-store` | Bulk indexing support (`TEMP` staging)         | **Compliant** | `packages/code-graph/src/infrastructure/sqlite/sqlite-worker-client.ts` (L272–L280), `sqlite-graph-database.ts` (L399–L404, L2973–L3724), `sqlite-worker.ts`, `sqlite-worker-protocol.ts`                          |
| `code-graph:sqlite-graph-store` | Bounded-memory FTS rebuild and summary queries | **Compliant** | `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (L4708–L4812), `sqlite-graph-store.ts`                                                                                                    |
| `code-graph:indexer`            | Bounded analysis memory                        | **Compliant** | `packages/code-graph/src/application/use-cases/in-memory-index-session.ts` (L35–L120, L278–L407), `index-code-graph.ts`, `composition/code-graph-provider.ts`, `infrastructure/tree-sitter/go-language-adapter.ts` |

### Round-1 Fix Verification

- **`SQLITE_TMPDIR` wiring**: `packages/code-graph/src/infrastructure/sqlite/sqlite-worker-client.ts` (L272–L280) creates `join(storagePath, 'tmp')` and passes `env: { ...process.env, SQLITE_TMPDIR: sqliteTmpDir }` to `new Worker(...)`; `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (L399, L403–L404) sets `process.env.SQLITE_TMPDIR ??= this.tmpDir` before opening SQLite.
- **`document_fts` cleanup & `PRAGMA temp_store = MEMORY` restoration**: `sqlite-graph-database.ts` (L3465) deletes removed documents from `document_fts` during `commitBulkStagingSession()`; both `commitBulkStagingSession()` (`finally`, L3701–L3704) and `rollbackBulkStagingSession()` (L3710–L3714) drop all `temp.stage_*` tables and restore `PRAGMA temp_store = MEMORY`.
- **`symbol_fts` keyset pagination**: `sqlite-graph-database.ts` (L4717–L4811) uses `.iterate()` on `logical_symbols`, keyset-paginated 2000-row batches (`WHERE id > ? ORDER BY id ASC LIMIT 2000`) for `symbol_fts`, and pure SQL `INSERT INTO ... SELECT ...` for `spec_fts`, `document_fts`, and `file_content_fts` — matching updated `spec.md.delta.yaml` and `verify.md.delta.yaml`.
- **`InMemoryIndexSession` `compactMemory` mode**: `in-memory-index-session.ts` (L35–L90, L108–L119, L299–L306, L371–L407) matches updated `spec.md.delta.yaml` and `verify.md.delta.yaml` (compact mode enabled during `IndexCodeGraph` runs; persistence-only symbol text omitted; empty `projectRelativePath` and shared frozen `EMPTY_SELECTION_RANGE` singleton used).
- **`CompatibilityIndexWriteSession.commit()`**: `graph-store.ts` (L1175–L1180) migrated from `getAllFiles()` / `getAllDocuments()` to `getAllFileSummaries()` / `getAllDocumentSummaries()`.
- **`verify.md` portability**: `deltas/code-graph/indexer/verify.md.delta.yaml` (L51) uses a portable multi-workspace repository fixture with no machine-local `../iccms` path.

### Implementation Links Audit

- `node packages/cli/dist/index.js changes implementation list code-graph-indexing-memory-bounds` reports **10 linked files** covering all modified functional source files across the 3 specs:
  - `code-graph:graph-store` → `packages/code-graph/src/domain/ports/graph-store.ts` (`FileSummary`, `DocumentSummary`, `SpecSummary`, `SymbolSummary`, `GraphStore`)
  - `code-graph:sqlite-graph-store` → `sqlite-graph-database.ts` (`BulkStagingCommitOptions`, `SQLiteGraphDatabase`), `sqlite-worker-protocol.ts` (`SQLiteWorkerOperationMap`), `sqlite-worker.ts` (`handleMessage`), `sqlite-graph-store.ts` (`SQLiteGraphStore`), `sqlite-worker-client.ts` (explicit file link)
  - `code-graph:indexer` → `in-memory-index-session.ts` (`InMemoryIndexSession`), `index-code-graph.ts` (`IndexCodeGraph`), `composition/code-graph-provider.ts` (explicit file link), `infrastructure/tree-sitter/go-language-adapter.ts` (explicit file link)
- Only barrel re-export files (`domain/index.ts`, `domain/ports/index.ts`, `index.ts`, `public.ts`) remain unlinked, which is expected.
- _Informational note_: `graphHealth` reports `CONTENT_DIRTY` for the `code-graph` workspace due to the recent round-1 fix edits; symbols in `graph-store.ts` and `sqlite-graph-database.ts` report `INPUT_KNOWN_STALE` until `node packages/cli/dist/index.js graph index` is re-run.

---

## Discrepancies

### High

None.

### Medium

None.

### Low

None.

---

## Test Coverage

All 7 tests in both memory-bounds test suites pass (`pnpm --filter @specd/code-graph exec vitest run test/infrastructure/sqlite/sqlite-memory-bounds.spec.ts test/application/use-cases/index-memory-bounds.spec.ts`):

- `packages/code-graph/test/infrastructure/sqlite/sqlite-memory-bounds.spec.ts` (**3 tests passing**):
  1. **Summary queries & omission**: Verifies `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, and `findSymbolSummaries` (`{ filePath }`, multi-file `{ filePaths }` deterministic `(filePath, line, column, id)` ordering, and `{ filePaths: [] }`), explicitly asserting omission of `content`, `description`, `comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, and `projectRelativePath`.
  2. **Multi-chunk `TEMP` staging, atomicity, rollback, and FTS**: Verifies multi-chunk staging across all entity types, concurrent read visibility during staging (confirming no cross-RPC write transaction blocks readers and `TEMP` rows are isolated), deduplicated relations, `search-indexes` progress stage, FTS search hits across `searchSymbols`/`searchSpecs`/`searchDocuments`/`searchSourceContentCandidates`, explicit `rollback()` preserving main tables, failing `commit()` rolling back atomically and dropping `TEMP` tables, and staged document removal cleaning `document_fts` even when `rebuildSearchIndexes: false`.
  3. **Keyset-paginated `symbol_fts` rebuild (>2000 symbols)**: Inserts 2,050 symbols across 2 chunks and verifies FTS search hits from both the first (`keysetNeedleSym0005`) and second (`keysetNeedleSym2045`) keyset pages.
- `packages/code-graph/test/application/use-cases/index-memory-bounds.spec.ts` (**4 tests passing**):
  1. **`InMemoryIndexSession({ compactMemory: true })`**: Verifies full own-file data returned for disk staging while retained session symbols strip `comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, use `projectRelativePath: ''` and frozen `EMPTY_SELECTION_RANGE`, retain only cross-file `parserState` (`reExports`) without `imports`/`fileDescription`/`declarations`, and skip write-only relation accumulation (`getRelations()` empty).
  2. **Summary store reads & incremental hydration deduplication**: Spies on `getAllFileSummaries`/`getAllDocumentSummaries`/`getAllSpecSummaries`/`findSymbolSummaries` (called) vs `getAllFiles`/`getAllDocuments`/`getAllSpecs` (not called), verifies disk-streamed content persistence, and spies directly on `InMemoryIndexSession.prototype.hydratePersistedFile` to verify unchanged `a.ts` is hydrated once with `this.findSymbolsByName('greet').length === 1`.
  3. **Pass 1 staging JSON content omission & mini-batch streaming**: Inspects live `pass1-meta-*.json` files under `{storagePath}/tmp` during `writeFiles`, verifies `'content' in entry === false` for all staged files/documents, asserts `writeFilesCalls >= 2` for payloads exceeding the mini-batch byte budget, and verifies persisted file/document contents match disk.
  4. **Clean full rebuild vs incremental rebuild graph-content equivalence**: Runs on a multi-workspace (`shared` + `app`) `SQLiteGraphStore` fixture with cross-workspace imports/calls and documents, asserting equality of `getAllFiles`, `getAllDocuments`, `findSymbols`, `getImporters`/`getImportees`, `getCallers`/`getCallees`, `getFileImporterCounts`, `getIncomingSymbolDependencies`, `getStatistics` (excluding `lastIndexedAt`), `getAllSpecs`, `getAllReferenceFacts`, `searchSymbols`, and `searchDocuments`.

---

## Missing Tests

None. Every scenario across `code-graph:graph-store`, `code-graph:sqlite-graph-store`, and `code-graph:indexer` `verify.md` deltas is covered by automated tests.

---

## Global Spec Consistency

| Global Spec                      | Status        | Notes                                                                                                                                                                                                                                                                            |
| :------------------------------- | :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture`   | **Compliant** | `GraphStore` remains a pure `abstract class` in `domain/ports/graph-store.ts`; SQLite worker `SQLITE_TMPDIR`, `TEMP` staging, and FTS rebuild stay encapsulated in `infrastructure/sqlite/`; `application/use-cases/` has zero imports from `infrastructure/` or `composition/`. |
| `default:_global/conventions`    | **Compliant** | Named exports only, strict TypeScript, no `any`, `kebab-case` filenames, explicit return types on public methods, `readonly` summary interfaces, metadata-before-content lazy loading enforced across all callers including `CompatibilityIndexWriteSession`.                    |
| `default:_global/cross-platform` | **Compliant** | Uses `node:path` (`join`), `os.tmpdir()` in tests, configures `SQLITE_TMPDIR` to `{storagePath}/tmp`, and `verify.md` uses a portable multi-workspace fixture with no machine-local paths.                                                                                       |
| `default:_global/testing`        | **Compliant** | Vitest with `*.spec.ts` under `test/`, full typed `InMemoryGraphStore` (no partial casts), temp directories created via `os.tmpdir()` and cleaned in `afterEach`, no snapshot tests; 7/7 tests pass.                                                                             |
| `default:_global/docs`           | **Compliant** | No misplaced documentation files added outside `docs/`.                                                                                                                                                                                                                          |
| `default:_global/eslint`         | **Compliant** | No explicit `any`, no default exports, JSDoc present on all new/updated functions, methods, and interfaces, no hexagonal layer boundary violations.                                                                                                                              |

---

## Summary Counts

| Category                                  | Count |
| :---------------------------------------- | :---: |
| Audited Specs                             |   3   |
| Global Specs Checked                      |   6   |
| Requirements Audited (new/modified)       |   5   |
| Discrepancies — High                      |   0   |
| Discrepancies — Medium                    |   0   |
| Discrepancies — Low                       |   0   |
| Total Discrepancies                       |   0   |
| Missing Test Areas                        |   0   |
| Unlinked Modified Functional Source Files |   0   |
