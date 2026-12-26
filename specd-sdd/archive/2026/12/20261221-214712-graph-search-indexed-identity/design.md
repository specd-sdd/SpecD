# Design: graph-search-indexed-identity

## Overview

This change eliminates the unconditional full-table `SCAN symbols` and repeated SQL expression recomputation in `SQLiteGraphDatabase.searchSymbols` by:

1. Bumping `SQLITE_SCHEMA_VERSION` from `17` to `18`.
2. Persisting two precomputed non-null columns on `symbols` (and `temp.stage_symbols`):
   - `name_lc TEXT NOT NULL`: ASCII-only lowercase of `name`, matching SQLite's built-in `lower()` identically for ASCII and non-ASCII identifiers.
   - `name_comp TEXT NOT NULL`: space-padded delimiter-normalized form of `name_lc` (`:` `/` `_` `.` `-` replaced by `' '`), matching `buildIdentityComponentsExpr`.
3. Adding a standalone trigram FTS5 virtual table `symbol_name_tri(id UNINDEXED, name_lc, tokenize = 'trigram')` and maintaining it across `upsertFile`, `removeFile`, `commitBulkIndex`, `commitBulkStaging`, `clearLogicalGeneration`, `recreate`, and pure-SQL `rebuildFtsIndexesInTransaction`.
4. Replacing the full-table scan identity lane in `searchSymbols` with:
   - a `symbol_name_tri MATCH ?` branch for expanded tokens of length ≥ 3 (omitted when none exist), and
   - a bounded fallback branch `instr(s.name_lc, ?) > 0` for expanded tokens of length 1–2 (omitted when none exist — never emitting a dead `WHERE 0` branch).
5. Passing `canonicalExpr: 's.name_lc'` and `canonicalComponentsExpr: 's.name_comp'` to `buildIdentityRankingSql` and omitting the redundant identical `alternateExpr` / `alternateComponentsExpr`.

All production changes remain inside `packages/code-graph/src/infrastructure/sqlite/`. No public ports (`GraphStore`), worker RPC DTOs, SDK, CLI, or `docs/` contracts change.

## Affected areas

### 1. `packages/code-graph/src/infrastructure/sqlite/schema.ts`

- **`SQLITE_SCHEMA_VERSION`**: change from `17` to `18`.
- **`SQLITE_SCHEMA_DDL`**:
  - In `CREATE TABLE IF NOT EXISTS symbols (...)`: add `name_lc TEXT NOT NULL,` and `name_comp TEXT NOT NULL,` immediately after `search_text TEXT NOT NULL` (or alongside `name` — placing after `search_text` keeps existing column positions stable; both are non-null `TEXT`).
  - Add standalone trigram virtual table alongside the existing FTS5 tables:
    ```sql
    CREATE VIRTUAL TABLE IF NOT EXISTS symbol_name_tri USING fts5(
      id UNINDEXED,
      name_lc,
      tokenize = 'trigram'
    );
    ```
- **`REQUIRED_COLUMNS`**: automatically updated at module load via `deriveRequiredColumns(SQLITE_SCHEMA_DDL)`, which causes post-open `PRAGMA table_info(symbols)` validation to require both `name_lc` and `name_comp`.
- **Callers / blast radius**: `SQLITE_SCHEMA_VERSION`, `SQLITE_SCHEMA_DDL`, and `REQUIRED_COLUMNS` are imported by `sqlite-graph-database.ts` and re-exported by `packages/code-graph/src/infrastructure/sqlite/index.ts`. Combined `specd graph impact` over `schema.ts` and `sqlite-graph-database.ts` reports `riskLevel: CRITICAL` (93 affected files, 465 direct dependents) because the SQLite store underpins all `@specd/code-graph`, `@specd/sdk`, and `@specd/cli` graph commands. Risk is mitigated by keeping all changes internal to the SQLite adapter and preserving exact observable search output.

### 2. `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`

- **`searchSymbols(queryText: string, options?: SearchOptions): SymbolSearchHit[]`**:
  - Partition `query.expandedTokens` into `trigramTokens` (`token.length >= 3`) and `shortTokens` (`token.length > 0 && token.length < 3`).
  - Build `raw_candidates` CTE branches dynamically:
    1. Always include the `symbol_fts MATCH ?` branch (`(-bm25(symbol_fts, 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)) AS text_score`).
    2. When `trigramTokens.length > 0`, append:
       ```sql
       UNION ALL
       SELECT id, 0.0 AS text_score
       FROM symbol_name_tri
       WHERE symbol_name_tri MATCH ?
       ```
       with parameter `buildTrigramOrQuery(trigramTokens)` (`trigramTokens.map((t) => '"' + t.replaceAll('"', '""') + '"').join(' OR ')`).
    3. When `shortTokens.length > 0`, append:
       ```sql
       UNION ALL
       SELECT s.id, 0.0 AS text_score
       FROM symbols s
       WHERE <shortTokens.map(() => 'instr(s.name_lc, ?) > 0').join(' OR ')>
       ```
       with parameters `...shortTokens`.
    4. Never emit a dead `WHERE 0` branch.
  - Build identity ranking via:
    ```ts
    const ranking = buildIdentityRankingSql({
      canonicalExpr: 's.name_lc',
      canonicalComponentsExpr: 's.name_comp',
      normalizedQuery: query.normalizedQuery,
      rawTokens: query.rawTokens,
      expandedTokens: query.expandedTokens,
    })
    ```
    Omitting `alternateExpr` and `alternateComponentsExpr` removes duplicate evaluation of identical `lower(s.name)` expressions while producing mathematically identical `identity_tier`, `identity_token_hits`, and `identity_match_strength`.
  - Keep `WHERE specd_search_accepts(s.file_path, s.project_relative_path, s.kind) = 1`, `ORDER BY ...`, `LIMIT ?`, and post-limit preview loading unchanged.
- **`beginBulkStaging()`**: add `name_lc TEXT NOT NULL` and `name_comp TEXT NOT NULL` to `CREATE TEMP TABLE stage_symbols (...)`.
- **`stageBulkSymbols(symbols: readonly SymbolNode[])`**: compute `nameLc = toSqliteAsciiLower(sym.name)` and `nameComp = toSymbolIdentityComponents(nameLc)` and bind them into `INSERT INTO temp.stage_symbols (..., name_lc, name_comp)`.
- **`commitBulkStaging(options, onProgress)`**:
  - In the cleanup step (before `DELETE FROM symbols WHERE file_path IN (...)`), delete trigram rows for removed files:
    ```sql
    DELETE FROM symbol_name_tri
    WHERE id IN (
      SELECT id FROM symbols
      WHERE file_path IN (SELECT id FROM temp.stage_removals WHERE kind = 'file')
    );
    ```
  - In the `symbols` upsert (`INSERT INTO symbols (...) SELECT ... FROM temp.stage_symbols ON CONFLICT(id) DO UPDATE SET ...`), include `name_lc` and `name_comp` in both the column list, `SELECT`, and `DO UPDATE SET`.
  - When `options.rebuildSearchIndexes === false`, synchronize staged symbols into `symbol_name_tri` inside the commit transaction:
    ```sql
    DELETE FROM symbol_name_tri WHERE id IN (SELECT id FROM temp.stage_symbols);
    INSERT INTO symbol_name_tri (id, name_lc)
    SELECT id, name_lc FROM temp.stage_symbols;
    ```
    (When `options.rebuildSearchIndexes !== false`, `rebuildFtsIndexesInTransaction(db)` rebuilds `symbol_name_tri` cleanly from `symbols`.)
- **`insertSymbols(db: SqliteDatabase, symbols: readonly SymbolNode[])`**:
  - Compute `nameLc = toSqliteAsciiLower(symbol.name)` and `nameComp = toSymbolIdentityComponents(nameLc)` for each symbol and include them in the `INSERT INTO symbols (..., name_lc, name_comp) ... ON CONFLICT(id) DO UPDATE SET ..., name_lc = excluded.name_lc, name_comp = excluded.name_comp`.
  - Synchronize `symbol_name_tri` for the upserted symbols (in bounded parameter chunks, delete any existing `symbol_name_tri` rows for those `symbol.id`s and insert `(symbol.id, nameLc)`), so incremental `upsertFile` and `commitBulkIndex` with `rebuildSearchIndexes: false` keep `symbol_name_tri` immediately consistent.
- **`deleteFileLocalState(db: SqliteDatabase, filePath: string)`**:
  - Before `DELETE FROM symbols WHERE file_path = ?`, run:
    ```sql
    DELETE FROM symbol_name_tri
    WHERE id IN (SELECT id FROM symbols WHERE file_path = ?)
    ```
    Notice parameter count is 1 (independent of symbol count, preserving the transactional mutation requirement).
- **`clearLogicalGeneration(db: SqliteDatabase)`**:
  - Add `db.prepare('DELETE FROM symbol_name_tri').run()` alongside `DELETE FROM symbol_fts`, `spec_fts`, `document_fts`, and `file_content_fts`.
- **`rebuildFtsIndexesInTransaction(db: SqliteDatabase)`**:
  - Add `db.prepare('DELETE FROM symbol_name_tri').run()` at the top alongside the other FTS `DELETE`s.
  - Add pure-SQL rebuild in the `db.exec(...)` block at the bottom (zero JS heap allocation):
    ```sql
    INSERT INTO symbol_name_tri (id, name_lc)
    SELECT id, name_lc FROM symbols;
    ```
- **Query normalization consistency**:
  - Ensure `query.normalizedQuery` and `query.expandedTokens` passed into `searchSymbols` match the ASCII-only lowercase rule used for `s.name_lc` when comparing in SQL (or note how `expandSearchQuery` lowercases: let's verify! Wait — in the existing code, `expandSearchQuery` uses `.toLowerCase()` on the query tokens, while `lower(s.name)` in SQLite uses ASCII-only lowercasing. Keeping `name_lc = toSqliteAsciiLower(name)` preserves 100% parity with SQLite's `lower(s.name)`!).

### 3. Existing Tests to Update for Schema v18

- `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts`:
  - Update explicit `SQLITE_SCHEMA_VERSION` assertions from `17` / `'17'` to `18` / `'18'` (lines ~1705, ~1953, ~3423) and add v17 rejection coverage.

## New constructs

### Internal Helper Functions in `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (or a co-located `symbol-identity-normalization.ts` helper in `packages/code-graph/src/infrastructure/sqlite/`)

Exported from a small co-located module `packages/code-graph/src/infrastructure/sqlite/symbol-identity-normalization.ts` (kebab-case, named exports, strict TS, full JSDoc, easily unit-testable in isolation):

```ts
/**
 * Converts ASCII uppercase characters (`A`-`Z`) to lowercase (`a`-`z`) while
 * leaving all non-ASCII code points unchanged, matching SQLite's built-in `lower()`.
 *
 * @param value - Input string to fold.
 * @returns ASCII-lowercased string identical to SQLite `lower(value)`.
 */
export function toSqliteAsciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32))
}

/**
 * Produces the space-padded, delimiter-normalized identity component string
 * matching SQLite's `buildIdentityComponentsExpr`: replaces `:`, `/`, `_`, `.`,
 * and `-` with a single space and wraps with leading and trailing spaces.
 *
 * @param nameLc - ASCII-lowercased symbol name.
 * @returns Space-padded component-normalized string.
 */
export function toSymbolIdentityComponents(nameLc: string): string {
  return ` ${nameLc.replace(/[:/_.-]/g, ' ')} `
}

/**
 * Builds an OR-combined FTS5 trigram `MATCH` query string from normalized
 * tokens of length >= 3, escaping embedded double quotes.
 *
 * @param tokens - Normalized tokens, each with length >= 3.
 * @returns FTS5 `MATCH` expression, or an empty string if `tokens` is empty.
 */
export function buildTrigramOrQuery(tokens: readonly string[]): string {
  return tokens.map((token) => `"${token.replaceAll('"', '""')}"`).join(' OR ')
}
```

**Invariants:**

- `toSqliteAsciiLower(name)` MUST equal SQLite `SELECT lower(?)` for every UTF-16 string (including `İ`, `Σ`, `Ä`, emoji, empty string, ASCII).
- `toSymbolIdentityComponents(toSqliteAsciiLower(name))` MUST equal SQLite `SELECT (' ' || replace(replace(replace(replace(replace(lower(?), ':', ' '), '/', ' '), '_', ' '), '.', ' '), '-', ' ') || ' ')` for every string.
- `buildTrigramOrQuery` escapes `"` as `""` and wraps each token in double quotes, matching `file_content_fts` querying.

## Data models & Contracts

### `symbols` Table (Schema v18)

Added columns (non-null, stored, computed in TypeScript):

- `name_lc TEXT NOT NULL` — `toSqliteAsciiLower(symbol.name)`
- `name_comp TEXT NOT NULL` — `toSymbolIdentityComponents(name_lc)`

### `temp.stage_symbols` Table (Bulk Staging)

Matches `symbols` by adding `name_lc TEXT NOT NULL` and `name_comp TEXT NOT NULL`.

### `symbol_name_tri` Virtual Table (Schema v18)

```sql
CREATE VIRTUAL TABLE IF NOT EXISTS symbol_name_tri USING fts5(
  id UNINDEXED,
  name_lc,
  tokenize = 'trigram'
);
```

- `id` is `UNINDEXED` and stores `symbols.id` (primary key).
- `name_lc` is indexed with SQLite's built-in `trigram` tokenizer (`case_sensitive=0` default, irrelevant since `name_lc` is already ASCII-lowercased, and trigram substring matching is a superset of exact/prefix/suffix/component/substring for tokens ≥ 3 chars).

### `SQLITE_SCHEMA_VERSION`

- Constant value: `18`.
- `meta` row: `key = 'schema_version'`, `value = '18'`.

## Approach & Execution flow

### Write Path — Incremental (`upsertFile` / `removeFile`)

1. `removeFile(filePath)` / `upsertFile(file, symbols, relations)` starts a single SQLite transaction.
2. `deleteFileLocalState(db, filePath)`:
   - Delete `relations` touching file symbols.
   - Delete `symbol_name_tri WHERE id IN (SELECT id FROM symbols WHERE file_path = ?)`.
   - Delete `symbols WHERE file_path = ?`.
   - Delete file relations, `file_content_fts`, and `files`.
3. `insertSymbols(db, symbols)` (for `upsertFile` and `commitBulkIndex`):
   - For each symbol, compute `nameLc = toSqliteAsciiLower(symbol.name)` and `nameComp = toSymbolIdentityComponents(nameLc)`.
   - Batch-upsert into `symbols` including `name_lc` and `name_comp`.
   - In bounded chunks (`getSqliteInputChunkSize(0)`), delete any existing `symbol_name_tri` rows for the batch's `symbol.id`s and batch-insert `(symbol.id, nameLc)` into `symbol_name_tri`.

### Write Path — Bulk Staging (`beginBulkStaging` → `stageBulkSymbols` → `commitBulkStaging`)

1. `stageBulkSymbols(symbols)` computes `nameLc` and `nameComp` per symbol and inserts into `temp.stage_symbols`.
2. `commitBulkStaging(options)` executes in one transaction:
   - Cleanup deletes `symbol_name_tri` rows for symbols belonging to `temp.stage_removals (kind = 'file')` before deleting `symbols`.
   - Symbols upsert copies `name_lc` and `name_comp` from `temp.stage_symbols` into `symbols`.
   - If `options.rebuildSearchIndexes === false`: deletes conflicting `symbol_name_tri` rows for `temp.stage_symbols.id` and inserts `(id, name_lc)` from `temp.stage_symbols`.
   - Drops all `TEMP` staging tables before post-commit FTS rebuild.
   - If `options.rebuildSearchIndexes !== false`: calls `rebuildFtsIndexesInTransaction(db)`, which runs `DELETE FROM symbol_name_tri` and pure-SQL `INSERT INTO symbol_name_tri (id, name_lc) SELECT id, name_lc FROM symbols`.

### Read Path — `searchSymbols(queryText, options)`

1. `const query = prepareExpandedSearchQuery(queryText)`. If `query.ftsQuery.length === 0`, return `[]`.
2. Partition `query.expandedTokens`:
   - `trigramTokens = query.expandedTokens.filter((token) => token.length >= 3)`
   - `shortTokens = query.expandedTokens.filter((token) => token.length > 0 && token.length < 3)`
3. Assemble `raw_candidates` CTE branches and bind parameters:
   - Branch 1 (always): `SELECT s.id, (-bm25(symbol_fts, 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)) AS text_score FROM symbol_fts INNER JOIN symbols s ON s.id = symbol_fts.id WHERE symbol_fts MATCH ?` → push `query.ftsQuery`.
   - Branch 2 (only if `trigramTokens.length > 0`): `SELECT id, 0.0 AS text_score FROM symbol_name_tri WHERE symbol_name_tri MATCH ?` → push `buildTrigramOrQuery(trigramTokens)`.
   - Branch 3 (only if `shortTokens.length > 0`): `SELECT s.id, 0.0 AS text_score FROM symbols s WHERE ${shortTokens.map(() => 'instr(s.name_lc, ?) > 0').join(' OR ')}` → push `...shortTokens`.
4. Build `ranking = buildIdentityRankingSql({ canonicalExpr: 's.name_lc', canonicalComponentsExpr: 's.name_comp', normalizedQuery: query.normalizedQuery, rawTokens: query.rawTokens, expandedTokens: query.expandedTokens })`.
5. Execute the bounded, filtered query (`WHERE specd_search_accepts(...) = 1 ORDER BY identity_tier DESC, identity_token_hits DESC, identity_match_strength DESC, text_score DESC, <kind_tier> DESC, s.name ASC, s.line ASC, s.id ASC LIMIT ?`) with `[...candidateParams, ...ranking.params, toSearchLimit(options.limit)]`.
6. Load optional previews post-limit exactly as today.

## Error handling & Edge cases

- **Schema v17 or older on `open()`**: `ensureSchemaVersion` detects mismatch before DDL and throws `GraphSchemaIncompatibleError` wrapped in `GraphStorageRecoveryRequiredError` with reason `SCHEMA_INCOMPATIBLE`, closing partial resources. `graph index` invokes `recreate()` (rotates `storage.epoch`) and rebuilds v18.
- **Corrupted v18 DB missing `name_lc` or `name_comp`**: `REQUIRED_COLUMNS['symbols']` includes `name_lc` and `name_comp`; post-open `PRAGMA table_info(symbols)` rejects with `GraphStorageRecoveryRequiredError` (`SCHEMA_INCOMPATIBLE`) after closing partial resources.
- **Empty / whitespace-only query**: `query.ftsQuery.length === 0` returns `[]` before executing SQL.
- **Only short tokens (e.g. `"a"`, `"id"`, `"x y"`)**: `trigramTokens` is empty → trigram branch omitted; `shortTokens` non-empty → fallback branch emitted (`instr(s.name_lc, ?) > 0`).
- **Only long tokens (e.g. `"SearchCodeGraph"`, `"pository"`, `"core:change"`)**: `shortTokens` is empty → fallback branch omitted (no `SCAN symbols`, no dead `WHERE 0`).
- **Mixed long + short tokens (e.g. `"id search"`)**: both branches emitted and deduplicated in `candidates` CTE (`GROUP BY id`).
- **Tokens containing double quotes or SQLite LIKE metacharacters (`%`, `_`, `\`)**: `buildTrigramOrQuery` escapes `"` as `""`; `instr()` treats all characters literally; `buildIdentityRankingSql` retains existing `ESCAPE '\'` LIKE escaping.
- **Non-ASCII identifiers (e.g. `İndex`, `Σymbol`)**: `toSqliteAsciiLower` folds only `A`–`Z`, matching SQLite `lower()` identically.
- **LF vs CRLF line endings**: symbol names contain no line breaks, and FTS rebuilds / trigram indexing do not depend on line endings; search results and rankings are identical across LF and CRLF sources.
- **Cross-platform paths & locks**: all DB/tmp paths remain under `{configPath}/graph` and `{configPath}/tmp` via `node:path`; tests use unique `os.tmpdir()` directories with cleanup.

## Key decisions

- **Decision**: Compute `name_lc` and `name_comp` in TypeScript as stored `TEXT NOT NULL` columns and bump schema v17 → v18 (destructive recreate-and-retry recovery).
  - **Alternatives rejected**: SQLite `VIRTUAL` generated columns (recomputed on read, losing the 4.8× ranking speedup); in-place `ALTER TABLE` migration (prohibited by `code-graph:sqlite-graph-store` schema versioning policy).
- **Decision**: Use standalone FTS5 table `symbol_name_tri(id UNINDEXED, name_lc, tokenize = 'trigram')`.
  - **Alternatives rejected**: External-content FTS5 (`content='symbols', content_rowid='rowid'`) — risks index corruption/desync on `ON CONFLICT(id) DO UPDATE` and file deletes unless every mutation emits manual FTS delete commands, and breaks consistency with the other four standalone FTS5 tables (`symbol_fts`, `spec_fts`, `document_fts`, `file_content_fts`).
- **Decision**: Keep `name_comp` as a stored column evaluated via `instr(s.name_comp, ?)` in ranking over the trigram candidate set.
  - **Alternatives rejected**: Dedicated inverted component postings table — unnecessary storage and write complexity once candidates are pruned by `symbol_name_tri`.
- **Decision**: Omit the short-token fallback branch when `shortTokens.length === 0` rather than emitting `WHERE 0`.
  - **Alternatives rejected**: Constant-false `WHERE 0` branch — SQLite's planner still showed `SCAN s USING COVERING INDEX` in `EXPLAIN QUERY PLAN`.
- **Decision**: Scope this change to symbols only (`searchSymbols`).
  - **Alternatives rejected**: Bundling `spec_fts`, `document_fts`, and `file_content_fts.path` trigram changes into this schema bump — kept as an explicit follow-up candidate to keep this change focused and low-risk.

## Trade-offs

- **Index storage overhead (~1.4 MB on ~36.8k symbols) and write-path cost (~+68 ms across 36.4k symbol inserts)** → Negligible relative to full indexing (~13 s) and offset by a 9–10× reduction in warm symbol search latency.
- **Schema version bump (v17 → v18) requires one-time graph reindex on upgrade** → Handled automatically by the existing `GRAPH_STORAGE_RECOVERY_REQUIRED` recovery path in `graph index`.
- **1–2 character tokens still use a scan fallback on `symbols.name_lc`** → Only triggered when short tokens are explicitly present in the query; avoids the maintenance/storage cost of unigram/bigram postings.

## Spec impact

Traced via `specd graph impact --spec code-graph:graph-store` and `code-graph:sqlite-graph-store` (24 direct/transitive dependent specs including `code-graph:composition`, `code-graph:indexer`, `code-graph:isolated-index-worker`, `code-graph:staleness-detection`, `sdk:run-graph-search`, `cli:graph-search`, `cli:graph-index`):

- **Direct & transitive dependent specs**: All remain valid with no requirement changes needed. `code-graph:graph-store` only strengthens symbol search non-scan guarantees while preserving exact observable results; `code-graph:sqlite-graph-store` schema v18 uses the existing `GRAPH_STORAGE_RECOVERY_REQUIRED` recovery contract already specified by `code-graph:staleness-detection`, `code-graph:indexer`, and `cli:graph-index`.
- **Documentation (`docs/`)**: No `docs/` files reference `SQLITE_SCHEMA_VERSION = 17` or internal SQLite FTS table names (`symbol_name_tri`), and no CLI/SDK/config surfaces change; therefore no `docs/` updates are required for this change.
- **Global specs compliance (`default:_global/*`)**:
  - `default:_global/architecture`: All changes stay inside `infrastructure/sqlite/`; domain ports remain storage-neutral.
  - `default:_global/conventions`: Strict TS, ESM `.js` imports, kebab-case filename, named exports, explicit return types, no `any`, JSDoc on all functions.
  - `default:_global/cross-platform` & `default:_global/testing`: Vitest `.spec.ts` under mirrored `test/`, unique `os.tmpdir()` dirs, LF/CRLF parity test, no platform-specific path assumptions.

## Dependency map

```mermaid
graph LR
  schema["schema.ts (v18 DDL + symbol_name_tri)"] -. imported by .-> db["SQLiteGraphDatabase"]
  norm["symbol-identity-normalization.ts"] -. imported by .-> db
  db -. owned by .-> worker["sqlite-worker.ts"]
  worker -. RPC .-> store["SQLiteGraphStore"]
  store -. implements .-> port["GraphStore (domain/ports)"]
  specSqlite["code-graph:sqlite-graph-store"] -. depends on .-> specPort["code-graph:graph-store"]
```

```
┌──────────────────────────────────┐   ┌────────────────────────────────────────┐
│ schema.ts (v18 + symbol_name_tri)│   │ symbol-identity-normalization.ts       │
│  [CRITICAL]                      │   │  toSqliteAsciiLower / Components / Tri │
└────────────────┬─────────────────┘   └───────────────────┬────────────────────┘
                 └──────────────────┬──────────────────────┘
                                    ▼
                 ┌──────────────────────────────────────┐
                 │ SQLiteGraphDatabase [CRITICAL]       │
                 │  searchSymbols / insertSymbols /     │
                 │  deleteFileLocalState / bulk / FTS   │
                 └──────────────────┬───────────────────┘
                                    ▼
                 ┌──────────────────────────────────────┐
                 │ sqlite-worker.ts ◀── SQLiteGraphStore│
                 └──────────────────┬───────────────────┘
                                    ▼
                 ┌──────────────────────────────────────┐
                 │ GraphStore port (code-graph:graph-store) │
                 └──────────────────────────────────────┘
```

## Migration / Rollback

- **Upgrade (v17 → v18)**: No in-place migration. Opening an existing v17 database raises `GraphStorageRecoveryRequiredError` (`SCHEMA_INCOMPATIBLE`). Running `specd graph index` recreates the SQLite database at v18, rotates `storage.epoch`, and rebuilds all FTS tables including `symbol_name_tri`.
- **Rollback**: Reverting to v17 code triggers the same `SCHEMA_INCOMPATIBLE` recovery path on a v18 database; running `specd graph index` recreates v17 cleanly.

## Testing

### Automated tests

1. **Unit tests — `packages/code-graph/test/infrastructure/sqlite/symbol-identity-normalization.spec.ts`**:
   - `toSqliteAsciiLower`: ASCII mixed case, empty string, digits/symbols, and non-ASCII uppercase (`İ`, `Σ`, `Ä`, `Ω`) remain unchanged — cross-checked directly against in-memory SQLite `SELECT lower(?)`.
   - `toSymbolIdentityComponents`: delimiter replacement (`:`, `/`, `_`, `.`, `-`) and leading/trailing spaces — cross-checked against SQLite `buildIdentityComponentsExpr`.
   - `buildTrigramOrQuery`: empty array, single token, multiple tokens, embedded double quotes.

2. **Integration tests — `packages/code-graph/test/infrastructure/sqlite/sqlite-indexed-symbol-identity.spec.ts`** (real `SQLiteGraphStore` / `SQLiteGraphDatabase` with unique `os.tmpdir()` directories and cleanup):
   - **Schema v18 & recovery**: `SQLITE_SCHEMA_VERSION === 18`, `PRAGMA table_info(symbols)` has stored `name_lc` and `name_comp` (not virtual), `symbol_name_tri` virtual table exists, opening a v17 DB rejects with `GraphStorageRecoveryRequiredError` (`SCHEMA_INCOMPATIBLE`), opening a v18 DB missing `name_lc` or `name_comp` rejects with `SCHEMA_INCOMPATIBLE`, and `recreate()` + `open()` recovers cleanly with rotated `storage.epoch`.
   - **Query plan (`EXPLAIN QUERY PLAN`)**: for queries with all tokens ≥ 3 chars (`SearchCodeGraph`, `CodeGraphProvider.search`, `core:change`, fragment-only `pository`, `figuration`), assert `EXPLAIN QUERY PLAN` uses `symbol_name_tri` and contains NO `SCAN symbols` (or `SCAN s`).
   - **Short-token fallback & no dead branch**: for 1–2 char queries (`a`, `id`, `ab`, mixed `id search`), assert matching symbols are found and ranked; for ≥ 3 char queries, assert the fallback branch is omitted.
   - **Non-ASCII parity**: insert symbols `İndexService`, `ΣymbolParser`, `ASCIIParser` via both `upsertFile` and bulk staging; assert `symbols.name_lc` equals SQLite `lower(symbols.name)` and `searchSymbols` returns expected hits/order.
   - **Exact equivalence matrix**: verify candidate sets, `identity_tier`, `identity_token_hits`, `identity_match_strength`, `text_score`, and ordering across exact, prefix, suffix, component (`core:change` vs `score`), fragment-only (`pository`, `figuration`), multi-token, comment-only, and filtered (`kinds`, `filePattern`, `workspace`, `excludePaths`, `excludeWorkspaces`, `limit`) queries.
   - **Maintenance lifecycle**: verify `symbol_name_tri` row set matches `symbols(id, name_lc)` after `upsertFile` (insert + update), `removeFile`, `IndexWriteSession` bulk commit (with additions, updates, removals, and `rebuildSearchIndexes: false` / `true`), `rebuildFtsIndexes()`, and `clear()`.
   - **LF vs CRLF parity**: index equivalent TypeScript source files with LF vs CRLF line endings into two v18 stores; assert identical `searchSymbols` IDs, scores, and ordering before and after `rebuildFtsIndexes()`.

3. **Existing test suite updates — `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts`**:
   - Update schema version expectations from `17` / `'17'` to `18` / `'18'` and verify v17 rejection.

### Manual / E2E verification

1. Build and run full test/typecheck/lint gates:
   ```bash
   pnpm build && pnpm typecheck && pnpm lint && pnpm --filter @specd/code-graph test
   ```
2. Rebuild the workspace code graph at v18 and verify search + timings on the real repository graph:
   ```bash
   node packages/cli/dist/index.js graph index --format toon
   node packages/cli/dist/index.js graph search "SearchCodeGraph" --symbols --format toon
   node packages/cli/dist/index.js graph search "pository" --symbols --format toon
   node packages/cli/dist/index.js graph search "core:change" --symbols --format toon
   ```

   - Expected: `graph index` recreates the graph cleanly at v18; `graph search` returns the exact expected symbols (including fragment-only `pository` matching `*Repository*` symbols) with no `SCAN symbols` in `EXPLAIN QUERY PLAN` and ~9–10× faster SQL execution.
