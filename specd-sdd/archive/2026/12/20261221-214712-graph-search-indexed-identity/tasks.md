# Tasks: graph-search-indexed-identity

## 1. Identity Normalization Helpers

- [x] 1.1 Create symbol identity normalization helper module
      `packages/code-graph/src/infrastructure/sqlite/symbol-identity-normalization.ts`: `toSqliteAsciiLower`, `toSymbolIdentityComponents`, `buildTrigramOrQuery` — add pure TypeScript helpers matching SQLite `lower()`, `buildIdentityComponentsExpr`, and trigram FTS5 OR quoting
      Approach: implement `toSqliteAsciiLower(value)` replacing only `/[A-Z]/g` via `String.fromCharCode(ch.charCodeAt(0) + 32)` (leaving non-ASCII unchanged), `toSymbolIdentityComponents(nameLc)` returning `` ` ${nameLc.replace(/[:/_.-]/g, ' ')} ` ``, and `buildTrigramOrQuery(tokens)` escaping `"` as `""` and joining `"token"` with `' OR '`; include full JSDoc and explicit return types
      (Req: Indexed symbol identity schema v18 and trigram FTS)

## 2. SQLite Schema v18

- [x] 2.1 Bump `SQLITE_SCHEMA_VERSION` and extend `symbols` DDL with stored identity columns
      `packages/code-graph/src/infrastructure/sqlite/schema.ts`: `SQLITE_SCHEMA_VERSION`, `SQLITE_SCHEMA_DDL` — bump version from `17` to `18` and add `name_lc TEXT NOT NULL` and `name_comp TEXT NOT NULL` to `CREATE TABLE IF NOT EXISTS symbols`
      Approach: declare both as ordinary stored columns (NOT `VIRTUAL` generated columns) so `deriveRequiredColumns(SQLITE_SCHEMA_DDL)` automatically adds them to `REQUIRED_COLUMNS['symbols']` for post-open `PRAGMA table_info` validation
      (Req: Reference schema upgrade, Indexed symbol identity schema v18 and trigram FTS)
- [x] 2.2 Add standalone trigram FTS5 table `symbol_name_tri` to `SQLITE_SCHEMA_DDL`
      `packages/code-graph/src/infrastructure/sqlite/schema.ts`: `SQLITE_SCHEMA_DDL` — declare `CREATE VIRTUAL TABLE IF NOT EXISTS symbol_name_tri USING fts5(id UNINDEXED, name_lc, tokenize = 'trigram');` alongside the existing FTS5 virtual tables
      Approach: use standalone FTS5 matching `symbol_fts`, `spec_fts`, `document_fts`, and `file_content_fts` so deletes, upserts, and pure-SQL rebuilds work without external-content rowid desync
      (Req: Indexed symbol identity schema v18 and trigram FTS)

## 3. SQLite Write, Bulk Staging, and FTS Maintenance

- [x] 3.1 Update `insertSymbols` to persist `name_lc`, `name_comp`, and synchronize `symbol_name_tri`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `SQLiteGraphDatabase.insertSymbols` — compute `nameLc = toSqliteAsciiLower(symbol.name)` and `nameComp = toSymbolIdentityComponents(nameLc)`, include both in `INSERT INTO symbols ... ON CONFLICT(id) DO UPDATE SET ...`, and synchronize `symbol_name_tri`
      Approach: after batch-upserting `symbols`, delete existing `symbol_name_tri` rows for the batch's `symbol.id`s in bounded chunks (`getSqliteInputChunkSize(0)`) and batch-insert `(symbol.id, nameLc)` into `symbol_name_tri` so incremental `upsertFile` and `commitBulkIndex` keep the trigram index live
      (Req: Indexed symbol identity schema v18 and trigram FTS)
- [x] 3.2 Update `deleteFileLocalState` and `clearLogicalGeneration` to remove `symbol_name_tri` entries
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `SQLiteGraphDatabase.deleteFileLocalState`, `SQLiteGraphDatabase.clearLogicalGeneration` — delete trigram entries for removed file symbols and on full logical clear
      Approach: in `deleteFileLocalState`, run `DELETE FROM symbol_name_tri WHERE id IN (SELECT id FROM symbols WHERE file_path = ?)` BEFORE `DELETE FROM symbols WHERE file_path = ?` (1 bound parameter, independent of symbol count); in `clearLogicalGeneration`, add `db.prepare('DELETE FROM symbol_name_tri').run()`
      (Req: Indexed symbol identity schema v18 and trigram FTS)
- [x] 3.3 Update bulk staging (`beginBulkStaging`, `stageBulkSymbols`, `commitBulkStaging`) for `name_lc`, `name_comp`, and `symbol_name_tri`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `SQLiteGraphDatabase.beginBulkStaging`, `SQLiteGraphDatabase.stageBulkSymbols`, `SQLiteGraphDatabase.commitBulkStaging` — add `name_lc` and `name_comp` to `temp.stage_symbols`, compute them in `stageBulkSymbols`, copy them into `symbols` on commit, and keep `symbol_name_tri` consistent on staged removals and commits
      Approach: in `commitBulkStaging` cleanup, delete `symbol_name_tri` rows for symbols of removed files before deleting `symbols`; copy `name_lc` and `name_comp` in `INSERT INTO symbols ... SELECT ... FROM temp.stage_symbols ON CONFLICT(id) DO UPDATE SET ...`; when `options.rebuildSearchIndexes === false`, sync staged rows into `symbol_name_tri` inside the commit transaction
      (Req: Indexed symbol identity schema v18 and trigram FTS)
- [x] 3.4 Update `rebuildFtsIndexesInTransaction` to rebuild `symbol_name_tri` in pure SQL
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `SQLiteGraphDatabase.rebuildFtsIndexesInTransaction` — clear and repopulate `symbol_name_tri` via pure SQL without loading symbol rows into worker JS heap
      Approach: add `db.prepare('DELETE FROM symbol_name_tri').run()` at the start and add `INSERT INTO symbol_name_tri (id, name_lc) SELECT id, name_lc FROM symbols;` to the pure-SQL `db.exec(...)` block alongside `spec_fts`, `document_fts`, and `file_content_fts`
      (Req: Bounded-memory FTS rebuild and summary queries, Indexed symbol identity schema v18 and trigram FTS)

## 4. Indexed Symbol Identity Query & Ranking

- [x] 4.1 Replace the `searchSymbols` identity scan lane with `symbol_name_tri` and conditional short-token fallback
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `SQLiteGraphDatabase.searchSymbols` — partition `query.expandedTokens` into `trigramTokens` (`length >= 3`) and `shortTokens` (`1 <= length <= 2`), emit `symbol_name_tri MATCH ?` only when `trigramTokens.length > 0`, and emit `symbols s WHERE instr(s.name_lc, ?) > 0 ...` only when `shortTokens.length > 0`
      Approach: build the `raw_candidates` `UNION ALL` branches dynamically so no dead `WHERE 0` branch is ever emitted; bind `buildTrigramOrQuery(trigramTokens)` for the trigram branch and `...shortTokens` for the short-token branch; keep `specd_search_accepts`, `ORDER BY`, `LIMIT ?`, and post-limit previews intact
      (Req: Indexed symbol identity search, Indexed symbol identity schema v18 and trigram FTS)
- [x] 4.2 Switch `searchSymbols` ranking to stored `s.name_lc` / `s.name_comp` and remove duplicate alternate expressions
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `SQLiteGraphDatabase.searchSymbols` — pass `canonicalExpr: 's.name_lc'` and `canonicalComponentsExpr: 's.name_comp'` to `buildIdentityRankingSql` and omit `alternateExpr` / `alternateComponentsExpr`
      Approach: remove the redundant identical `alternateExpr` and `alternateComponentsExpr` options so `buildIdentityRankingSql` evaluates each token once against the precomputed columns while preserving identical `identity_tier`, `identity_token_hits`, and `identity_match_strength`
      (Req: Indexed symbol identity search, Indexed symbol identity schema v18 and trigram FTS)

## 5. Automated Tests

- [x] 5.1 Add unit tests for symbol identity normalization helpers
      `packages/code-graph/test/infrastructure/sqlite/symbol-identity-normalization.spec.ts`: new test suite — verify `toSqliteAsciiLower`, `toSymbolIdentityComponents`, and `buildTrigramOrQuery`
      Approach: cross-check `toSqliteAsciiLower` against in-memory SQLite `SELECT lower(?)` for ASCII and non-ASCII characters (`İ`, `Σ`, `Ä`, `Ω`), cross-check `toSymbolIdentityComponents` against SQLite's 5-delimiter `replace(...)` expression, and test `buildTrigramOrQuery` with empty, single, multi-token, and embedded-quote inputs
      (Req: Indexed symbol identity schema v18 and trigram FTS)
- [x] 5.2 Update existing schema version assertions in `sqlite-graph-store.spec.ts`
      `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts`: schema version tests — update hardcoded `17` / `'17'` assertions to `18` / `'18'` and verify v17 rejection
      Approach: update `expect(SQLITE_SCHEMA_VERSION).toBe(18)` and `meta` schema version assertions (`'18'`), and assert opening a v17 store raises `GraphStorageRecoveryRequiredError` with `SCHEMA_INCOMPATIBLE`
      (Req: Reference schema upgrade, Indexed symbol identity schema v18 and trigram FTS)
- [x] 5.3 Add integration tests for v18 schema shape, query plans, ranking equivalence, maintenance, non-ASCII, and LF/CRLF parity
      `packages/code-graph/test/infrastructure/sqlite/sqlite-indexed-symbol-identity.spec.ts`: new integration test suite — verify all `verify.md` scenarios against real `SQLiteGraphDatabase` / `SQLiteGraphStore` in unique `os.tmpdir()` directories
      Approach: cover (1) v18 `symbols.name_lc`/`name_comp` stored columns, `symbol_name_tri` existence, v17 rejection, and missing-column `SCHEMA_INCOMPATIBLE` recovery; (2) `EXPLAIN QUERY PLAN` showing `symbol_name_tri` usage and no `SCAN symbols` for ≥ 3 char queries (`SearchCodeGraph`, `CodeGraphProvider.search`, `core:change`, `pository`, `figuration`); (3) short-token 1–2 char fallback (`a`, `id`, `ab`, mixed `id search`) and omitted branch for ≥ 3 char queries; (4) non-ASCII symbol parity (`İndexService`, `ΣymbolParser`); (5) exact candidate/score/ordering equivalence across exact, prefix, suffix, component, fragment-only, multi-token, comment-only, and filtered queries; (6) `symbol_name_tri` synchronization across `upsertFile`, `removeFile`, bulk staging (`rebuildSearchIndexes` true/false), `rebuildFtsIndexes()`, and `clear()`; (7) LF vs CRLF indexed source parity before and after `rebuildFtsIndexes()`
      (Req: Indexed symbol identity search, Indexed symbol identity schema v18 and trigram FTS)

## 6. Verification & Quality Gates

- [x] 6.1 Run build, typecheck, lint, and full `@specd/code-graph` test suite
      Workspace root: `pnpm build && pnpm typecheck && pnpm lint && pnpm --filter @specd/code-graph test` — verify zero build, type, lint, or test regressions
      Approach: fix any strict-TS (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), ESLint, or JSDoc findings before proceeding
      (Req: Indexed symbol identity search, Indexed symbol identity schema v18 and trigram FTS)
- [x] 6.2 Run E2E graph index recovery and search verification on the workspace graph
      Workspace root: `node packages/cli/dist/index.js graph index --format toon` followed by `graph search` for `SearchCodeGraph`, `pository`, and `core:change` — confirm clean v18 recreation, fragment discovery, and no `SCAN symbols` in query plans
      Approach: verify `graph index` recreates derived storage at v18 cleanly and all three queries return expected ranked symbol hits
      (Req: Reference schema upgrade, Indexed symbol identity search, Indexed symbol identity schema v18 and trigram FTS)
