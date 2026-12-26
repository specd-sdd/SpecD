# Spec Compliance Audit Report — `graph-search-indexed-identity`

- **Mode:** `--change graph-search-indexed-identity`
- **Timestamp:** `2026-12-26 16:23:00`
- **Code Graph State:** `current` (`stale: false`, `schemaCompatible: true`, `generationCurrent: true`, 36,868 symbols)
- **Overall Verdict:** **PASS (0 discrepancies, 0 missing tests)**

## Executive Summary

| Metric                          |                                                         Count |
| ------------------------------- | ------------------------------------------------------------: |
| Change specs audited            | 2 (`code-graph:graph-store`, `code-graph:sqlite-graph-store`) |
| Direct dependency specs checked |                                                             6 |
| Global specs checked            |                                       8 (`default:_global/*`) |
| Blocking discrepancies          |                                                             0 |
| Warnings                        |                                                             0 |
| Informational notes             |                                                             1 |
| Missing tests                   |                                                             0 |

---

## Detailed Findings

## Batch Audit: `code-graph` (`graph-search-indexed-identity`)

### Audited Scope

- Change specs (merged preview):
  - `code-graph:graph-store`
  - `code-graph:sqlite-graph-store`
- Direct dependencies (depth 1): `code-graph:symbol-model`, `code-graph:staleness-detection`, `code-graph:document-model`, `code-graph:workspace-integration`, `core:config`, `default:_global/architecture`
- Project-wide global specs: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/eslint`, `default:_global/docs`, `default:_global/error-handling-conventions`, `default:_global/logging`

---

### 1. `code-graph:graph-store`

- **Requirements Summary (change-touched):**
  - `Requirement: Indexed symbol identity search`: substring-capable identity index for expanded tokens ≥ 3 chars (no unconditional full-corpus symbol scan); conditional bounded fallback for tokens < 3 chars; exact observable candidate sets, fragment matching, ranking, filter-before-limit, and deterministic tie-breaking; LF/CRLF parity.
- **Implementation Status:** **COMPLIANT**
  - `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (`SQLiteGraphDatabase.searchSymbols`) satisfies all four normative clauses via `symbol_name_tri` (≥ 3 chars), conditional `instr(s.name_lc, ?) > 0` (< 3 chars), and `s.name_lc` / `s.name_comp` ranking.
  - Abstract `GraphStore` port remains storage-neutral (no SQLite leakage).
- **Discrepancies:** None.
- **Test Coverage:** **ADEQUATE**
  - `packages/code-graph/test/infrastructure/sqlite/sqlite-indexed-symbol-identity.spec.ts` covers `EXPLAIN QUERY PLAN` (no `SCAN symbols` for ≥ 3 chars), short-token fallback, exact/prefix/suffix/component/fragment/filtered ranking equivalence, and LF vs CRLF parity.
- **Missing Tests:** None.
- **Spec Dependency Chain:** Conformant with `code-graph:symbol-model`, `default:_global/architecture`, `code-graph:staleness-detection`, `code-graph:document-model`.

---

### 2. `code-graph:sqlite-graph-store`

- **Requirements Summary (change-touched):**
  - `Requirement: Bounded-memory FTS rebuild and summary queries`: `rebuildFtsIndexesInTransaction` rebuilds `file_content_fts`, `document_fts`, `spec_fts`, and `symbol_name_tri` via pure SQL `INSERT INTO ... SELECT ...`.
  - `Requirement: Reference schema upgrade`: schema version bumped to `18` (`SQLITE_SCHEMA_VERSION = 18`); v17 and older trigger `GRAPH_STORAGE_RECOVERY_REQUIRED` (`SCHEMA_INCOMPATIBLE`); destructive recreate + `storage.epoch` rotation.
  - `Requirement: Indexed symbol identity schema v18 and trigram FTS`: stored `name_lc` / `name_comp` columns on `symbols` and `temp.stage_symbols`; ASCII-only lowercase parity with SQLite `lower()`; standalone `symbol_name_tri(id UNINDEXED, name_lc, tokenize = 'trigram')`; synchronized across `insertSymbols`/`upsertFile`, `deleteFileLocalState`/`removeFile`, bulk staging (`rebuildSearchIndexes` true/false + removals), `clearLogicalGeneration`, `recreate`, and `rebuildFtsIndexesInTransaction`; dynamic `searchSymbols` branches with no `WHERE 0` and no `SCAN symbols` for ≥ 3-char queries; deduplicated stored-column ranking; LF/CRLF parity.
- **Implementation Status:** **COMPLIANT**
  - `packages/code-graph/src/infrastructure/sqlite/symbol-identity-normalization.ts`: `toSqliteAsciiLower`, `toSymbolIdentityComponents`, `buildTrigramOrQuery`.
  - `packages/code-graph/src/infrastructure/sqlite/schema.ts`: `SQLITE_SCHEMA_VERSION = 18`, `symbols.name_lc`/`name_comp`, `symbol_name_tri`, automatic `REQUIRED_COLUMNS` derivation.
  - `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: all write, delete, bulk staging, clear, FTS rebuild, and `searchSymbols` paths verified.
- **Discrepancies:** None (0 blocking, 0 warning).
  - _Informational note (pre-existing historical wording):_ Older v15/v17 scenarios in `verify.md` (`SQLite schema 14 rebuilds safely as 17`, `Version 15 database is rejected after the bump`) still mention `version 17` in their legacy prose, while the new v18 scenario explicitly verifies `18` and v17 rejection. No functional conflict.
- **Test Coverage:** **ADEQUATE**
  - `packages/code-graph/test/infrastructure/sqlite/symbol-identity-normalization.spec.ts` (3/3 pass, cross-checked against live SQLite `lower()` and component expression).
  - `packages/code-graph/test/infrastructure/sqlite/sqlite-indexed-symbol-identity.spec.ts` (6/6 pass).
  - `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts` (220/220 pass, updated to v18).
- **Missing Tests:** None.
- **Global & Dependency Consistency:**
  - `default:_global/architecture`: All production code confined to `infrastructure/sqlite/`.
  - `default:_global/conventions` & `default:_global/eslint`: Strict TS, ESM `.js`, kebab-case, named exports, explicit return types, JSDoc — `pnpm typecheck` and `pnpm lint` exit 0.
  - `default:_global/cross-platform` & `default:_global/testing`: Unique `os.tmpdir()` dirs with cleanup, LF/CRLF parity verified, Vitest mirrored `test/`.

---

### Summary Counts

- Specs audited: 2 (change specs) + 6 direct dependencies + 8 global specs
- Blocking discrepancies: 0
- Warnings: 0
- Informational notes: 1
- Missing tests: 0
