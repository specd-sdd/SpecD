# Proposal: graph-search-indexed-identity

## Motivation

`SQLiteGraphDatabase.searchSymbols` currently executes an unconditional full-table `SCAN symbols` in its identity candidate lane and recomputes `lower(s.name)` and 5-level nested `replace(...)` component expressions hundreds of times per query (generating ~14 KB of SQL with ~165 bound parameters for `SearchCodeGraph` and taking ~680–1,057 ms on the project graph of ~36.8k symbols). Following the already-landed sibling changes (`graph-search-file-source-perf` and `graph-search-bounded-symbol-store`), eliminating this full-corpus symbol scan is the final step needed to make symbol search fast without sacrificing partial/fragment discovery or identity-aware ranking.

## Current behaviour

In [sqlite-graph-database.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts):

1. `searchSymbols()` combines `symbol_fts MATCH ?` with a `UNION ALL` identity lane (`SELECT s.id, 0.0 AS text_score FROM symbols s WHERE <predicate>`) that scans every row in `symbols` evaluating `=`, `LIKE` prefix/suffix/substring, and `instr(replace(...))` per expanded token.
2. `searchSymbols()` passes identical `canonicalExpr: 'lower(s.name)'` and `alternateExpr: 'lower(s.name)'` (and identical component expressions) into both `buildIdentityCandidatePredicateSql` and `buildIdentityRankingSql`, evaluating every predicate and ranking expression twice per row.
3. Ranking (`identity_tier`, `identity_token_hits`, `identity_match_strength`) recomputes `lower(s.name)` and the nested component-normalization expression repeatedly inside `CASE`/`max()` for every candidate row.

## Proposed solution

Eliminate the unconditional full-table symbol scan and repeated SQL expression evaluation while preserving exact observable candidate sets, ranking scores, ordering, and cross-platform LF/CRLF equivalence:

1. **Stored normalized identity columns on `symbols` (SQLite schema v17 → v18):**
   - Add `name_lc TEXT NOT NULL` (ASCII-only lowercase matching SQLite's built-in `lower()`) and `name_comp TEXT NOT NULL` (space-padded delimiter-normalized form matching `buildIdentityComponentsExpr`) to `symbols` and `temp.stage_symbols`.
   - Compute both values in TypeScript at write time (`insertSymbols` and `stageBulkSymbols`), avoiding SQLite `VIRTUAL` generated columns (which recompute on read).
   - Bump `SQLITE_SCHEMA_VERSION` from `17` to `18`, following the established destructive recreate-and-retry recovery policy (`GraphStorageRecoveryRequiredError` with `SCHEMA_INCOMPATIBLE`; no `ALTER TABLE` or mixed-version rows).
2. **Standalone trigram FTS5 index `symbol_name_tri`:**
   - Add `CREATE VIRTUAL TABLE IF NOT EXISTS symbol_name_tri USING fts5(id UNINDEXED, name_lc, tokenize = 'trigram')` in `SQLITE_SCHEMA_DDL`, matching the standalone FTS5 pattern used by `symbol_fts`, `spec_fts`, `document_fts`, and `file_content_fts`.
   - Maintain `symbol_name_tri` across `insertSymbols`, `deleteFileLocalState`, `commitBulkStaging`, `clearLogicalGeneration`, and `rebuildFtsIndexesInTransaction` (pure SQL `INSERT INTO symbol_name_tri (id, name_lc) SELECT id, name_lc FROM symbols` with zero JS heap allocation).
3. **Indexed identity lane and deduplicated ranking in `searchSymbols`:**
   - Split expanded query tokens into trigram tokens (`length >= 3`) and short tokens (`1 <= length <= 2`).
   - Emit a trigram `UNION ALL` branch (`SELECT id, 0.0 AS text_score FROM symbol_name_tri WHERE symbol_name_tri MATCH ?`) only when trigram tokens exist, using OR-combined double-quoted trigram terms.
   - Emit a short-token fallback `UNION ALL` branch (`SELECT s.id, 0.0 AS text_score FROM symbols s WHERE ...` using `instr(s.name_lc, ?) > 0`) only when 1–2 char tokens exist, avoiding dead `WHERE 0` branches.
   - Pass `canonicalExpr: 's.name_lc'` and `canonicalComponentsExpr: 's.name_comp'` to `buildIdentityRankingSql`, omitting the redundant identical `alternateExpr`/`alternateComponentsExpr`.

## Specs affected

### New specs

None.

### Modified specs

- `code-graph:graph-store`: Document the storage-neutral requirement that symbol identity search avoids unconditional full-corpus scans for tokens of length ≥ 3 while preserving fragment/partial identity discovery, exact identity-aware ranking, and LF/CRLF equivalence (mirroring the existing source-content search contract).
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:sqlite-graph-store`: Bump SQLite schema from v17 to v18 (`symbols.name_lc`, `symbols.name_comp`, and standalone trigram FTS5 `symbol_name_tri`), specify ASCII-only lowercasing parity with SQLite `lower()`, specify the trigram identity lane (≥ 3 chars) + short-token fallback (< 3 chars) + stored-column ranking without duplicate canonical/alternate evaluation, and specify `symbol_name_tri` maintenance across incremental writes, bulk staging, clear, and pure-SQL FTS rebuilds.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- **Blast radius (`specd graph impact`):** Targeting `code-graph:src/infrastructure/sqlite/schema.ts` and `code-graph:src/infrastructure/sqlite/sqlite-graph-database.ts` reports `riskLevel: CRITICAL` (93 affected files, 465 direct dependents) because the SQLite store sits at the persistence foundation of `@specd/code-graph`, `@specd/sdk`, and `@specd/cli`.
- **Contained implementation surface:** All production code changes stay inside `packages/code-graph/src/infrastructure/sqlite/` (`schema.ts` and `sqlite-graph-database.ts`, plus a small ASCII-lowercase / component-normalization helper). No public ports (`GraphStore`), worker protocol DTOs, SDK, or CLI APIs change.
- **Schema bump impact:** Existing v17 SQLite databases will trigger the existing `GRAPH_STORAGE_RECOVERY_REQUIRED` (`SCHEMA_INCOMPATIBLE`) recovery path, and `specd graph index` will recreate v18 and rotate `storage.epoch`. Tests that assert `SQLITE_SCHEMA_VERSION === 17` or construct raw v17 fixtures will be updated to v18.
- **Write-path and storage footprint:** Measured at ~1.4 MB extra index size and ~+68 ms across 36.4k symbol inserts (~+0.07 s on a full index), while reducing warm symbol search latency by 9–10× (`SearchCodeGraph`: 681 ms → 78 ms; `CodeGraphProvider.search`: 1,057 ms → 98 ms; fragment-only `pository`: 85 ms → 0.5 ms).

## Technical context

- **Precomputed columns in TypeScript vs SQLite generated columns:** `ALTER TABLE ... ADD COLUMN` only supports `VIRTUAL` generated columns (recomputed on every read, losing the 4.8× ranking speedup). Storing `name_lc` and `name_comp` directly on `symbols` and bumping the schema to v18 aligns with the repo's no-`ALTER TABLE` schema-version policy.
- **ASCII-only `lower()` parity:** SQLite's built-in `lower()` only folds ASCII `A`–`Z` to `a`–`z`. Computing `name_lc` in TypeScript must use the same ASCII-only rule (not `String.prototype.toLowerCase()`) so non-ASCII symbol names (e.g. `İ`, `Σ`) produce identical candidate sets and rankings.
- **Standalone FTS5 vs external-content FTS5:** Standalone `symbol_name_tri(id UNINDEXED, name_lc, tokenize = 'trigram')` matches all four existing FTS5 tables (`symbol_fts`, `spec_fts`, `document_fts`, `file_content_fts`), avoids external-content rowid desynchronization on `ON CONFLICT(id) DO UPDATE` and file deletes, enables direct `SELECT id` without joining `symbols` in the CTE, and rebuilds via pure SQL (`INSERT INTO symbol_name_tri (id, name_lc) SELECT id, name_lc FROM symbols`) with zero JS heap allocation.
- **Rejected alternatives:** Covering index on `symbols` (still `SCAN ... USING COVERING INDEX`), dropping fragment matching (violates `code-graph:graph-store` and `code-graph:sqlite-graph-store` contracts), replacing `LIKE` with `instr()` alone (still full-table scan), and moving `name_comp` to an inverted postings table (unnecessary once candidates are pruned by trigram FTS).
- **Explicit non-goals (follow-up candidates):** Extending trigram identity indexing to `spec_fts`, `document_fts`, or path discovery (`file_content_fts.path`) is out of scope for this change and remains a separate follow-up candidate.

## Open questions

None. All design questions from exploration (v18 destructive recreate policy, standalone `symbol_name_tri` FTS5 table, ASCII-only `lower()` parity, 1–2 char short-token fallback, `name_comp` stored column, and scoping this change to symbols only) are settled by existing repository conventions and `code-graph:sqlite-graph-store` rules.
