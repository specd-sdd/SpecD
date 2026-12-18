# Specs Compliance Report — `code-graph-indexing-memory-bounds`

- **Target**: Change `code-graph-indexing-memory-bounds`
- **Timestamp**: `20261218-135651`
- **Scope**: `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:indexer`
- **Global Specs Checked**: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/eslint`
- **Mode**: Read-only compliance audit (`full` verification)

---

## Executive Summary

| Metric                                    | Count |
| :---------------------------------------- | :---: |
| Audited Specs                             |   3   |
| Global Specs Checked                      |   6   |
| Requirements Audited (new/modified)       |   5   |
| Discrepancies — High                      |   1   |
| Discrepancies — Medium                    |   3   |
| Discrepancies — Low                       |   4   |
| **Total Discrepancies**                   | **8** |
| Missing Test Areas                        |   6   |
| Unlinked Modified Functional Source Files |   2   |

### Key Highlights

- **High (1)**: `SQLITE_TMPDIR` is not passed to the SQLite worker thread in `sqlite-worker-client.ts`, so SQLite `TEMP` staging tables use the OS default temp directory instead of `{configPath}/tmp` (`code-graph:sqlite-graph-store`).
- **Medium (3)**:
  1. `rebuildFtsIndexesInTransaction` uses 2000-row keyset pagination (`LIMIT 2000` with `.all()`) for `symbol_fts` instead of cursor `.iterate()` (which `better-sqlite3` rejects when interleaved with `INSERT` on the same connection); spec wording should reflect bounded keyset pagination.
  2. `InMemoryIndexSession` keeps `compactMemory` opt-in (default `false`; `IndexCodeGraph` passes `true`), and `toSessionSymbol` assigns `projectRelativePath: ''` and a frozen `EMPTY_SELECTION_RANGE` to satisfy `SymbolNode` typing.
  3. `code-graph:indexer` `verify.md` references a non-portable sibling directory (`../iccms`).
- **Low (4)**: `document_fts` deletion omitted on staged document removal when `rebuildSearchIndexes === false`; `CompatibilityIndexWriteSession.commit()` still calls `getAllFiles()`/`getAllDocuments()`; `PRAGMA temp_store = FILE` not restored after bulk session; 2 modified caller files (`code-graph-provider.ts`, `go-language-adapter.ts`) not linked in implementation links.
- **Missing Tests (6)**: Direct session-level incremental hydration deduplication check; `pass1-meta-*.json` content omission & multi-batch streaming check; multi-file `findSymbolSummaries({ filePaths })` & supplement field omission; `TEMP` lifecycle / no-cross-RPC-tx / commit-failure rollback; `symbol_fts` `> 2000` keyset pagination boundary; automated multi-workspace full-vs-incremental graph-content equivalence test.

---

## Detailed Findings

# Spec Compliance Audit — `code-graph` (`code-graph-indexing-memory-bounds`)

- **Change**: `code-graph-indexing-memory-bounds`
- **Audited Specs**:
  - `code-graph:graph-store`
  - `code-graph:sqlite-graph-store`
  - `code-graph:indexer`
- **Global Specs Checked**: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/eslint`
- **Mode**: Read-only compliance audit

---

## Requirements Summary

### 1. `code-graph:graph-store`

- **Added — Requirement: Metadata-only and lightweight summary queries**:
  - `GraphStore` declares explicit `abstract` summary methods: `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, `findSymbolSummaries(filter)`.
  - `FileSummary` (`path`, `projectRelativePath`, `language`, `contentHash`, `workspace`, `category`, `namespace`, `namespaceSeparator`) omits `content` and `description`.
  - `DocumentSummary` (`path`, `projectRelativePath`, `contentHash`, `workspace`) omits `content`.
  - `SpecSummary` (`specId`, `path`, `title`, `contentHash`, `workspace`) omits `content` and `description`.
  - `SymbolSummary` (`id`, `name`, `kind`, `filePath`, `parentId`, `line`, `column`, `endLine`, `endColumn`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`) omits persistence-only text fields (`comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, `projectRelativePath`).
  - Summary queries preserve filtering and deterministic ordering (`filePath`, `line`, `column`, `id`) of their full-node counterparts.
- **Modified — Requirement: Single-session bulk indexing**:
  - Backend implementations stage incoming chunks without retaining full generation payloads or raw contents in host/worker JS heap across chunks.
  - Post-commit search index rebuilds do not materialize full file/document/spec contents into JS memory.

### 2. `code-graph:sqlite-graph-store`

- **Modified — Requirement: Bulk indexing support**:
  - Staged chunks (files, documents, symbols, specs, reference facts, observations, relations, removals) are written directly into SQLite `TEMP` staging tables on the worker connection (using `{configPath}/tmp` for temporary storage) rather than accumulated in JS arrays in `WorkerBulkSession`.
  - Reference-fact chunks merge into `TEMP` staging tables across calls.
  - No SQLite write transaction on the main database spans multiple worker RPCs.
  - Commit transfers staged rows atomically in one transaction, preserves endpoint validation and cross-chunk relation deduplication, and drops `TEMP` tables before post-commit FTS rebuilds.
  - Rollback or worker error discards `TEMP` tables without mutating main tables.
  - Serializable progress stages emitted for cleanup, files, documents, symbols, specs, reference facts, observations, relations, and search indexes.
- **Added — Requirement: Bounded-memory FTS rebuild and summary queries**:
  - `rebuildFtsIndexesInTransaction` rebuilds `file_content_fts`, `document_fts`, and `spec_fts` via pure SQL `INSERT INTO ... SELECT ...`.
  - `rebuildFtsIndexesInTransaction` streams `symbol_fts` rows via cursor iteration (`.iterate()`) rather than materializing the full join via `.all()`.
  - `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, `findSymbolSummaries(filter)` execute targeted SQL `SELECT` projections omitting `content`, `description`, and persistence-only symbol columns.

### 3. `code-graph:indexer`

- **Modified — Requirement: Bounded analysis memory**:
  - **Metadata-only store reads**: Discovery, spec diffing, and unchanged-file hydration use `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, and `findSymbolSummaries`.
  - **No dead document or relation retention in `IndexSession`**: `IndexSession` does not retain full `DocumentNode` content or write-only relation/hierarchy copies beyond required resolution steps.
  - **Lightweight in-memory symbol projections**: Symbols in `IndexSession` omit persistence-only heavy fields; full `SymbolNode` records are written to Pass 1 staging chunks and read back chunk-by-chunk during bulk persistence.
  - **Disk-staged per-file analysis facts**: `IndexSession` retains only compact cross-file metadata (`reExports`, `allExport`, `packageName`, `namespace`); own-file Pass 2 facts are staged to disk per chunk and read back chunk-by-chunk; `FileAnalysis` omits `fileDescription` and unpacked `referenceFacts`.
  - **Disk-streamed file and document content**: Pass 1 staging JSON chunks (`pass1-meta-*.json`) omit raw `content`; bulk persistence streams file/document content from disk in bounded mini-batches directly into `writeSession.writeFiles` and `writeSession.writeDocuments`.
  - **Chunked bulk writes and intermediate cleanup**: `resolvedImportsByFile` and `importedSymbolByLocalName` are cleared immediately after consumption; `referenceFacts`, `observations`, `specs`, and final relations are written in bounded batches.
  - **No duplicate incremental hydration**: Unchanged files already hydrated via `hydratePersistedFile` are not re-fetched or re-registered.

---

## Implementation Status

| Spec                            | Requirement                                    | Status                     | Primary Implementation Files                                                                                                                                                                                                                                           |
| :------------------------------ | :--------------------------------------------- | :------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph:graph-store`        | Metadata-only and lightweight summary queries  | **Compliant**              | `packages/code-graph/src/domain/ports/graph-store.ts` (L9–L86, L885, L903, L915, L927)                                                                                                                                                                                 |
| `code-graph:graph-store`        | Single-session bulk indexing                   | **Compliant** (1 Low note) | `packages/code-graph/src/domain/ports/graph-store.ts` (L153–L166, L1036–L1250)                                                                                                                                                                                         |
| `code-graph:sqlite-graph-store` | Bulk indexing support (`TEMP` staging)         | **Partial** (High + Low)   | `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (L2972–L3720), `sqlite-worker.ts` (L68–L650), `sqlite-worker-client.ts` (L268–L273)                                                                                                           |
| `code-graph:sqlite-graph-store` | Bounded-memory FTS rebuild and summary queries | **Partial** (Medium)       | `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (L1272–L1388, L1661–L1791, L4704–L4808), `sqlite-graph-store.ts` (L622–L688), `sqlite-worker-protocol.ts` (L205–L212)                                                                         |
| `code-graph:indexer`            | Bounded analysis memory                        | **Partial** (2 Medium)     | `packages/code-graph/src/application/use-cases/in-memory-index-session.ts` (L35–L120, L278–L460, L694–L760), `packages/code-graph/src/application/use-cases/index-code-graph.ts` (L122–L126, L258–L306, L688–L690, L1015–L1037, L1398–L1690, L1960–L2095, L2316–L2688) |

### Implementation Links Audit

- `node packages/cli/dist/index.js changes implementation list code-graph-indexing-memory-bounds` reports **7 linked files** with **all 13 linked symbols resolved**:
  - `code-graph:graph-store` → `packages/code-graph/src/domain/ports/graph-store.ts` (`FileSummary`, `DocumentSummary`, `SpecSummary`, `SymbolSummary`, `GraphStore`)
  - `code-graph:sqlite-graph-store` → `sqlite-graph-database.ts`, `sqlite-worker-protocol.ts`, `sqlite-worker.ts`, `sqlite-graph-store.ts`
  - `code-graph:indexer` → `in-memory-index-session.ts`, `index-code-graph.ts`
- **Unlinked modified source files** (`tracked files: open` in `packages/code-graph/src/`):
  - `packages/code-graph/src/composition/code-graph-provider.ts` (L344–L345: migrated to `getAllFileSummaries()` / `getAllDocumentSummaries()`)
  - `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts` (L1033: migrated from `session.getAnalysis(peer)?.symbols` to `session.findSymbolsByFile(peer)`)
  - Barrel re-exports: `packages/code-graph/src/domain/index.ts`, `packages/code-graph/src/domain/ports/index.ts`, `packages/code-graph/src/index.ts`, `packages/code-graph/src/public.ts`

---

## Discrepancies

### High

#### 1. `code-graph:sqlite-graph-store` — SQLite `TEMP` tables do not use `{configPath}/tmp` (`SQLITE_TMPDIR` is never configured)

- **Spec Reference**: `code-graph:sqlite-graph-store`, Requirement: _Bulk indexing support_ — requires `TEMP` staging tables on the worker connection to use `{configPath}/tmp` for temporary storage and states _"Any scratch artifacts MUST remain under `{configPath}/tmp`."_
- **Code Reference**:
  - `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (L399, L403): sets `this.tmpDir = join(storagePath, 'tmp')` and calls `mkdirSync(this.tmpDir, { recursive: true })`, but `this.tmpDir` is never referenced again anywhere in the class.
  - `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (L2975): executes `db.pragma('temp_store = FILE')` in `beginBulkStagingSession()`.
  - `packages/code-graph/src/infrastructure/sqlite/sqlite-worker-client.ts` (L270–L272): spawns `new Worker(workerScriptPath, { execArgv: ... })` without setting `env: { ...process.env, SQLITE_TMPDIR: join(storagePath, 'tmp') }`.
- **Observed Gap**: Because neither `SQLITE_TMPDIR` nor a SQLite temp-directory setting is configured, SQLite writes `temp_store = FILE` backing files into the OS default temp directory rather than `{configPath}/tmp`.
- **Possibilities**:
  - _Implementation bug_: `this.tmpDir` was created in `open()` with the intention of hosting SQLite temp files, but wiring `SQLITE_TMPDIR` into the worker environment (or setting the temp directory before opening SQLite) was omitted.
  - _Spec drift_: If OS-managed temp files are acceptable for SQLite internal `TEMP` databases (since `PRAGMA temp_store_directory` is deprecated in SQLite), the spec may over-specify `{configPath}/tmp` for SQLite-managed `TEMP` tables.

---

### Medium

#### 2. `code-graph:sqlite-graph-store` — `symbol_fts` rebuild uses keyset-paginated `.all()` batches instead of cursor iteration (`.iterate()`)

- **Spec Reference**: `code-graph:sqlite-graph-store`, Requirement: _Bounded-memory FTS rebuild and summary queries_ (and `verify.md`) — requires `rebuildFtsIndexesInTransaction` to _"stream `symbol_fts` rows using cursor iteration (`.iterate()`) rather than materializing the full join result via `.all()`"_.
- **Code Reference**: `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (L4713–L4795).
  - `.iterate()` is used for `SELECT id, name, owner_id FROM logical_symbols` (L4714–L4716).
  - `symbol_fts` itself is rebuilt via keyset pagination in 2000-row chunks (`WHERE id > ? ORDER BY id ASC LIMIT 2000`) using `symbolBatchStmt.all(lastSymbolId)` (L4731–L4794).
  - `spec_fts`, `document_fts`, and `file_content_fts` use pure SQL `INSERT INTO ... SELECT ...` (L4798–L4807), matching the spec.
- **Possibilities**:
  - _Spec drift_: Keyset pagination (`LIMIT 2000`) bounds heap usage to 2000 rows per iteration while avoiding interleaved `INSERT` writes on the same connection while a `SELECT` cursor is open; the spec wording may reflect an earlier design before keyset pagination was chosen.
  - _Implementation bug_: If the spec intentionally mandates `.iterate()` streaming on the `symbol_fts` query rather than batched `.all()`, the implementation diverges from the stated mechanism.

#### 3. `code-graph:indexer` — `InMemoryIndexSession` compact mode is opt-in (`compactMemory` defaults to `false`) and `toSessionSymbol` zeroes rather than omits `projectRelativePath`/`selectionRange`

- **Spec Reference**: `code-graph:indexer`, Requirement: _Bounded analysis memory_ — states `IndexSession` _"MUST NOT accumulate write-only relation or hierarchy copies"_, _"Symbols stored in `IndexSession` MUST omit persistence-only heavy fields (`comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, `projectRelativePath`)"_, and _"MUST retain in memory only the compact cross-file metadata required across files (`reExports`, `allExport`, `packageName`, `namespace`)"_.
- **Code Reference**:
  - `packages/code-graph/src/application/use-cases/in-memory-index-session.ts` (L108, L117–L119): `compactMemory` defaults to `false`. Only when `compactMemory: true` is passed (which `IndexCodeGraph` does at `index-code-graph.ts` L1015) does `registerAnalysis` strip symbols/analyses (L371–L407) and `addRelations` skip `relationsList`/`hierarchyFactsByKey` (L714–L752). (`registerDocument` at L694 and `hydratePersistedFile` at L299 are unconditionally compact.)
  - `packages/code-graph/src/application/use-cases/in-memory-index-session.ts` (L50–L71): `toSessionSymbol()` omits `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, sets `comment: undefined`, sets `projectRelativePath: ''`, and assigns a frozen `EMPTY_SELECTION_RANGE` singleton (`{ startLine: 0, startColumn: 0, endLine: 0, endColumn: 0 }`) to satisfy the `SymbolNode` return type of `IndexSession`.
- **Possibilities**:
  - _Spec drift_: Keeping `compactMemory = false` as default preserves backward compatibility for direct `InMemoryIndexSession` unit tests while bounding production `IndexCodeGraph` runs, and emptying/sharing `projectRelativePath`/`selectionRange` avoids changing the `IndexSession` TypeScript interface; the spec could clarify these implementation boundaries.
  - _Implementation bug_: If `InMemoryIndexSession` itself must enforce bounded retention unconditionally and expose `SymbolSummary` without `projectRelativePath`/`selectionRange` properties, the opt-in flag and placeholder fields diverge from the literal spec.

#### 4. `code-graph:indexer` — Non-portable local path (`../iccms`) in `verify.md` scenario

- **Spec Reference**: `code-graph:indexer` `verify.md`, Requirement: _Bounded analysis memory_, Scenario: _Bounded-memory indexing produces exact graph-content equivalence_ — states `GIVEN a multi-workspace repository indexed before and after the memory-bounds optimization (including both this repository and ../iccms)`.
- **Global Spec Reference**: `default:_global/cross-platform` (Portability baseline) & `default:_global/testing` (Portable fixtures).
- **Possibilities**:
  - _Spec drift_: `../iccms` is a machine-local sibling directory from manual benchmarking that is unavailable in CI or other checkouts and should be replaced with a portable multi-workspace fixture description.
  - _Test gap_: No automated equivalence test currently verifies clean-rebuild vs incremental graph-content equivalence on a multi-workspace repository fixture.

---

### Low

#### 5. `code-graph:sqlite-graph-store` — `commitBulkStagingSession` does not delete removed documents from `document_fts` when `rebuildSearchIndexes === false`

- **Code Reference**: `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (L3461–L3470).
- **Observed Gap**: Staged file removals delete from `file_content_fts` (L3461) and staged spec removals delete from `spec_fts` (L3469), but staged document removals (L3464) only delete from `documents`. When `rebuildSearchIndexes` is `true` (default), `rebuildFtsIndexesInTransaction` masks this by rebuilding `document_fts`; when `rebuildSearchIndexes === false`, removed documents remain in `document_fts`.
- **Possibilities**:
  - _Implementation bug_: Missing `DELETE FROM document_fts WHERE path IN (SELECT id FROM temp.stage_removals WHERE kind = 'document')` statement alongside `file_content_fts` and `spec_fts` cleanup.
  - _Spec drift_: If `rebuildSearchIndexes: false` is only valid when no searchable documents were removed, the spec does not require per-removal FTS cleanup.

#### 6. `code-graph:graph-store` — `CompatibilityIndexWriteSession.commit()` still calls `getAllFiles()` and `getAllDocuments()`

- **Code Reference**: `packages/code-graph/src/domain/ports/graph-store.ts` (L1175–L1180).
- **Observed Gap**: When `replaceCodeGraph === true`, the fallback compatibility session loads full `FileNode[]` and `DocumentNode[]` only to read `.path`, instead of `getAllFileSummaries()` and `getAllDocumentSummaries()`.
- **Possibilities**:
  - _Implementation bug_: Minor missed callsite when adopting metadata-only summary queries.
  - _Spec drift_: Fallback-only path not used by `SQLiteGraphStore`.

#### 7. `code-graph:sqlite-graph-store` — `PRAGMA temp_store = FILE` not restored after bulk session; multi-chunk `stage_logical_symbols` lacks conflict handling

- **Code Reference**: `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (L2975, L3586–L3625, L3824).
- **Observed Gap**:
  - `configureDatabase` sets `temp_store = MEMORY` (L3824), `beginBulkStagingSession` switches to `temp_store = FILE` (L2975), and neither `commitBulkStagingSession` nor `rollbackBulkStagingSession` restores `temp_store = MEMORY`.
  - `commitBulkStagingSession` transfers `stage_logical_symbols` and other reference-fact staging tables with plain `INSERT INTO` (unlike `stage_files`/`stage_relations` which use `ON CONFLICT ... DO UPDATE`). `IndexCodeGraph` always slices disjoint chunks so it does not collide, but a direct caller staging overlapping reference-fact chunks would hit a `UNIQUE` constraint error.
- **Possibilities**:
  - _Implementation bug_: Defensive `INSERT OR REPLACE` / restoring `temp_store` would harden direct `IndexWriteSession` usage.
  - _Spec drift_: Spec requires merging reference-fact chunks across calls; disjoint chunks from `IndexCodeGraph` satisfy the primary workflow.

#### 8. Missing implementation links for 2 modified functional caller files

- **Code Reference**: `packages/code-graph/src/composition/code-graph-provider.ts` (L344–L345) and `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts` (L1033) are modified in git but not listed in `changes implementation list code-graph-indexing-memory-bounds` links.
- **Possibilities**:
  - _Process/link omission_: Linking `code-graph-provider.ts` and `go-language-adapter.ts` would complete traceability for all non-barrel source changes in this change.

---

## Test Coverage

### Existing Tests Audited

- `packages/code-graph/test/application/use-cases/index-memory-bounds.spec.ts` (2 tests):
  - Tests `InMemoryIndexSession({ compactMemory: true })`: strips `comment`, `declarationText`, `returnTypeText`, `throwsText`, omits `imports`/`fileDescription`/local `parserState` while keeping `reExports`, and `addRelations` does not populate `getRelations()`.
  - Tests `IndexCodeGraph` with `InMemoryGraphStore`: verifies `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries` are called (and `getAllFiles`, `getAllDocuments`, `getAllSpecs` are not), verifies persisted file/document content matches disk, and verifies incremental run calls `findSymbolSummaries`.
- `packages/code-graph/test/infrastructure/sqlite/sqlite-memory-bounds.spec.ts` (2 tests):
  - Tests `SQLiteGraphStore` summary queries (`getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries({ filePath })`, `findSymbolSummaries({ filePaths: [] })`): verifies metadata fields, ordering (`line`, `column`, `id`), and omission of `content`, `description`, `comment`, `declarationText`, `returnTypeText`, `throwsText`, `selectionRange`.
  - Tests multi-chunk `beginBulkIndexSession` with files, documents, symbols, specs, multi-chunk reference facts, observations, deduplicated relations, `search-indexes` progress stage, FTS search hits (`searchSymbols`, `searchSpecs`, `searchDocuments`, `searchSourceContentCandidates`), and `rollback()` preserving committed main tables.
- `packages/code-graph/test/helpers/in-memory-graph-store.ts`:
  - Implements all 4 new abstract summary methods (`findSymbolSummaries`, `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`) matching `GraphStore` contract and `findSymbols` ordering.

---

## Missing Tests

1. **Incremental hydration deduplication assertion checks `store`, not `session`** (`code-graph:indexer` `verify.md` — _Incremental hydration does not duplicate unchanged symbols in session lookups_):
   - `packages/code-graph/test/application/use-cases/index-memory-bounds.spec.ts` (L191–L192) asserts `await store.findSymbols({ name: 'greet' })` has length 1, which deduplicates by primary key in the store and would pass even if `session.symbolsByName` had duplicate entries. No test directly inspects `session.findSymbolsByName('greet')` or spies on `hydratePersistedFile` call count.
2. **No verification that `pass1-meta-*.json` staging files omit raw `content` or that mini-batch streaming splits large payloads** (`code-graph:indexer` `verify.md` — _File and document content is streamed from disk during bulk persistence without staging JSON duplication_):
   - No test inspects the generated `pass1-meta-*.json` staging files or exercises multi-batch `writeFiles`/`writeDocuments` calls when content exceeds `CONTENT_PERSIST_BATCH_BYTES`.
3. **No verification of `returnTypeSupplement`, `throwsSupplement`, `projectRelativePath`, or multi-file `findSymbolSummaries({ filePaths })` ordering** (`code-graph:graph-store` & `code-graph:sqlite-graph-store` `verify.md`):
   - `sqlite-memory-bounds.spec.ts` only tests single-file `findSymbolSummaries({ filePath })` and empty `{ filePaths: [] }`; multi-file `{ filePaths: [...] }` filtering and deterministic ordering across files are untested, and `returnTypeSupplement`/`throwsSupplement`/`projectRelativePath` omission is not explicitly asserted.
4. **No verification of `TEMP` table lifecycle, no-cross-RPC-transaction invariant, or `commit()` failure rollback** (`code-graph:sqlite-graph-store` `verify.md` — _Bulk session stages chunks directly into SQLite TEMP tables without cross-RPC transactions_ & _rollback discards TEMP staging tables_):
   - No test verifies concurrent read visibility during staging (proving no write transaction spans RPCs), that `temp.stage_*` tables are dropped before FTS rebuild, or that a failing `commit()` leaves main tables unchanged and drops `TEMP` tables.
5. **No test covering `symbol_fts` keyset pagination boundary (`> 2000` symbols)** (`code-graph:sqlite-graph-store` `verify.md` — _SQL-side FTS rebuild produces identical search results_):
   - `sqlite-memory-bounds.spec.ts` only inserts 2 symbols, never exercising the second page of the `LIMIT 2000` loop in `rebuildFtsIndexesInTransaction`.
6. **No automated graph-content equivalence test** (`code-graph:indexer` `verify.md` — _Bounded-memory indexing produces exact graph-content equivalence_):
   - No automated test verifies full vs incremental rebuild equivalence across files, documents, symbols, relations, specs, reference facts, coverage, and search results on a multi-workspace fixture.

---

## Global Spec Consistency

| Global Spec                      | Status                                   | Notes                                                                                                                                                                                                                                                                                                                |
| :------------------------------- | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture`   | **Compliant**                            | `GraphStore` remains a pure `abstract class` in `domain/ports/graph-store.ts` with zero I/O and explicit `abstract` summary methods; SQLite `TEMP` staging and FTS rebuild remain encapsulated in `infrastructure/sqlite/`; `application/use-cases/` has zero imports from `infrastructure/` or `composition/`.      |
| `default:_global/conventions`    | **Compliant**                            | Named exports only, strict TypeScript, no `any`, `kebab-case` filenames, explicit return types on public methods, `readonly` properties on all new summary interfaces, metadata-before-content lazy loading strengthened.                                                                                            |
| `default:_global/cross-platform` | **Partial**                              | Production code uses `node:path` (`join`, `resolve`), `os.tmpdir()` in tests, and LF-safe handling. However, `code-graph:indexer` `verify.md` references a non-portable local path `../iccms` (see Discrepancy #4), and SQLite `TEMP` files fall back to OS temp instead of `{configPath}/tmp` (see Discrepancy #1). |
| `default:_global/testing`        | **Compliant** (with Missing Tests above) | Vitest used, `*.spec.ts` under `test/`, `InMemoryGraphStore` is a full typed port implementation (no partial casts), temp dirs use `os.tmpdir()` and are cleaned in `afterEach`, no snapshot tests.                                                                                                                  |
| `default:_global/docs`           | **Compliant**                            | No misplaced documentation files added outside `docs/`.                                                                                                                                                                                                                                                              |
| `default:_global/eslint`         | **Compliant**                            | No explicit `any`, no default exports, JSDoc present on all new functions, methods, and interfaces, no hexagonal layer boundary violations.                                                                                                                                                                          |

---

## Summary Counts

| Category                                  | Count |
| :---------------------------------------- | :---: |
| Audited Specs                             |   3   |
| Global Specs Checked                      |   6   |
| Requirements Audited (new/modified)       |   5   |
| Discrepancies — High                      |   1   |
| Discrepancies — Medium                    |   3   |
| Discrepancies — Low                       |   4   |
| Total Discrepancies                       |   8   |
| Missing Test Areas                        |   6   |
| Unlinked Modified Functional Source Files |   2   |
