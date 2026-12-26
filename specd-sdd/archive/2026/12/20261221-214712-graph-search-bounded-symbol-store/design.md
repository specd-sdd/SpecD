# Design: graph-search-bounded-symbol-store

## Non-goals

- File-category (test/ignored) filtering before the cap; `SearchCodeGraph` keeps its `4 × limit` store window.
- Ranking changes, logical grouping in SQL, schema version or index changes.
- Reducing full-text matching or BM25 work: every match is still scored in the index.
- Changing the line-break rule: a lone CR stays inside its line for search previews, a rule scoped to graph search.
- `specs search` multi-workspace post-filtering in the CLI.

## Affected areas

All under `packages/`.

- `code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`
  - `SqliteDatabase` interface: add `function(name: string, implementation: (a: unknown, b: unknown, c: unknown) => unknown): unknown`.
  - `configureDatabase`: register SQL function `specd_search_accepts`.
  - `searchSymbols`, `searchSpecs`, `searchDocuments`: filter and limit in SQL.
  - `searchSpecs`, `searchDocuments`: the ranking statement selects no `content` and calls no `snippet()`; both are read afterwards for the retained rows only. Return types are unchanged.
- `code-graph/src/public.ts` and `code-graph/src/index.ts`: `export { type SymbolSearchHit } from './domain/value-objects/symbol-search-hit.js'`, next to the `SearchOptions` export. No runtime export changes.
- `code-graph/src/infrastructure/sqlite/sqlite-graph-store.ts`, `sqlite-worker-protocol.ts`, `composition/code-graph-provider.ts`, `domain/ports/graph-store.ts`: `searchSymbols` result type becomes `SymbolSearchHit[]`; JSDoc says previews are optional. `sqlite-worker.ts` forwards options unchanged.
- `code-graph/src/domain/value-objects/search-options.ts`: two new options.
- `code-graph/src/application/use-cases/search-code-graph.ts`: `ReferenceAwareSymbolHit` preview fields optional; `SearchCodeGraphInput.includePreviewRange`; `execute` forwards both options into the `SearchOptions` it builds.
- `sdk/src/orchestration/run-graph-search.ts`: input, `ProjectedSymbolHit`, projection, secondary search.
- `cli/src/commands/graph/search.ts`, `compact-views.ts`: pass the option; handle optional fields.
- `code-graph/test/helpers/in-memory-graph-store.ts`, `code-graph/test/domain/ports/graph-store.contract.ts`, SDK and CLI tests.
- `docs/cli/graph.md`, `docs/sdk/index.md`.

Risk: file-level impact is CRITICAL (186 non-test files depend on the database file and the two barrels) because they are hubs; the barrel edits add a type-only export; the changed behaviour is confined to three search methods and symbol preview fields. `CodeGraphProvider.searchSymbols` callers now get no preview unless requested (alpha, no shim).

## New constructs

```ts
// code-graph/src/domain/value-objects/symbol-search-hit.ts
import { type SymbolNode } from './symbol-node.js'

/** One ranked symbol search row. Preview fields exist only when requested. */
export interface SymbolSearchHit {
  readonly symbol: SymbolNode
  readonly score: number
  readonly snippet?: string
  readonly startLine?: number
  readonly endLine?: number
}
```

```ts
// code-graph/src/domain/services/build-symbol-preview.ts
/** Preview window around a declaration. Lines are 1-based and inclusive. */
export interface SymbolPreview {
  readonly snippet: string
  readonly startLine: number
  readonly endLine: number
}

/**
 * @param content - Persisted file content.
 * @param declarationLine - 1-based declaration line.
 */
export function buildSymbolPreview(content: string, declarationLine: number): SymbolPreview
```

Algorithm (moved unchanged from `searchSymbols`): `lines = content.split(/\r?\n/)`; `target = declarationLine - 1`; walk `start` up until two non-blank lines passed or index 0; walk `end` down until two non-blank lines passed or last index; trim blank lines at both edges while `start < end`; `snippet = lines.slice(start, end + 1).join('\n')`; `startLine = start + 1`; `endLine = end + 1`. LF and CRLF give identical results; a lone `\r` does not split.

## File summaries by path

`GraphStore` adds:

```ts
abstract getFileSummariesByPaths(paths: readonly string[]): Promise<FileSummary[]>
```

Same batch rules as `getFilesByPaths`: deduplicated, first-requested order, unknown omitted, empty input without backend work.

- `SQLiteGraphDatabase`: same chunked `WHERE path IN (...)` query as `getFilesByPaths` (`SQLITE_BATCH_PARAMETER_LIMIT`), selecting the `getAllFileSummaries` columns. Share the row-to-summary mapping between both methods.
- `sqlite-worker-protocol.ts`: `getFileSummariesByPaths: { payload: { filePaths: readonly string[] }; result: FileSummary[] }`; `sqlite-worker.ts` dispatches it; `SQLiteGraphStore` returns `[]` for empty input without RPC.
- `InMemoryGraphStore`: project stored files to summaries.
- `search-code-graph.ts`: `loadFileSummaries(store, paths)` calls the new method instead of filtering `getAllFileSummaries()`. It drops empty paths and returns a map by path.

Not added to the `CodeGraphProvider` facade. The exact-selector resolution in `resolveFileSelector` is unchanged.

## Data models & Contracts

`SearchOptions` adds:

```ts
/** Attach a preview snippet to symbol hits. Default false. Symbol search only. */
readonly includeSnippet?: boolean
/** Attach the preview line range to symbol hits. Default false. Symbol search only. */
readonly includePreviewRange?: boolean
```

- `SearchCodeGraphInput`: keeps `includeSnippet: boolean`, adds `readonly includePreviewRange?: boolean | undefined`.
- `ReferenceAwareSymbolHit`: `snippet?: string`, `startLine?: number`, `endLine?: number`.
- `RunGraphSearchInput`: adds `readonly includePreviewRange?: boolean`. Independent of `snippet`/`includeSnippet`.
- `ProjectedSymbolHit`: `startLine?: number | undefined`, `endLine?: number | undefined`.
- An unrequested field is absent from the object (conditional spread), never `''` or `1`.
- Spec and document result shapes do not change; they keep `snippet`, `startLine`, `endLine`. File match ranges do not change.

## Approach & Execution flow

### SQL predicate

`SQLiteGraphDatabase` holds `private searchPredicate: ((path: string, projectRelativePath: string | null, extra: string) => boolean) | undefined`. `configureDatabase` registers once:

```ts
db.function('specd_search_accepts', (path, projectRelativePath, extra) => {
  if (this.searchPredicate === undefined) return 1
  return this.searchPredicate(path as string, projectRelativePath as string | null, extra as string)
    ? 1
    : 0
})
```

A private helper `runFiltered<T>(predicate, run: () => T): T` sets the field, calls `run()`, and resets it in `finally`. Calls are synchronous inside one worker, so no two searches overlap. The function is not declared deterministic. This reuses `matchesFilePattern`, `matchesExclude` and `splitWorkspaceIdentity` exactly, so no glob translation exists.

Predicates (the current JavaScript filter bodies, moved):

- symbols (`extra` = kind): reject when `kinds` non-empty and lacks `extra`; `filePattern` set and `!matchesFilePattern(filePattern, path, projectRelativePath ?? undefined)`; `workspace` set and differs from `splitWorkspaceIdentity(path)?.workspace`; workspace of `path` is in `excludeWorkspaces`; `matchesExclude(path, excludePaths, excludeWorkspaces)`.
- specs (`extra` = workspace column; path = `s.path`, second argument SQL `NULL`): `workspace` mismatch; `extra` in `excludeWorkspaces`; `matchesExclude`. `filePattern` is ignored.
- documents (`extra` = workspace column): workspace mismatch; excluded workspace; `matchesExclude`; `filePattern` mismatch.

### Statements

Limit: `const raw = options.limit ?? 20; const limit = Number.isFinite(raw) ? Math.max(0, Math.trunc(raw)) : 0`, bound as last parameter.

- Symbols: remove `f.content AS file_content` and the `LEFT JOIN files`. Add `WHERE specd_search_accepts(s.file_path, s.project_relative_path, s.kind) = 1`; `ORDER BY` gains final `s.id ASC`; add `LIMIT ?`.
- Specs: `WHERE specd_search_accepts(s.path, NULL, s.workspace) = 1`; `ORDER BY ..., text_score DESC, s.spec_id ASC LIMIT ?`.
- Documents: `WHERE specd_search_accepts(d.path, d.project_relative_path, d.workspace) = 1`; `ORDER BY ..., text_score DESC, d.path ASC LIMIT ?`.

Parameter order: FTS query, identity candidate params, ranking params (in `SELECT`), limit. Remove the JavaScript `filter` and `slice`.

### Spec and document rows: rank first, hydrate afterwards

The ranking statement must not select `content` and must not call `snippet()`:

- `raw_candidates` keeps only the identifier and `text_score`: `(-bm25(spec_fts))` / `(-bm25(document_fts))` for the full-text lane, `0.0` for the identity lane. Remove the `snippet` column from both lanes and from `candidates` (`GROUP BY` identifier, `max(text_score)`).
- Specs select `s.spec_id`, the ranking columns and `c.text_score`. Documents select `d.path`, the ranking columns and `c.text_score`. Ranking expressions use only `spec_id`, `path` and `project_relative_path`, so their SQL and parameters are unchanged. The `specd_search_accepts` call, `ORDER BY` and `LIMIT ?` stay in this statement.

Then, when at least one row is retained:

1. Split the retained identifiers with `chunksOf(ids, SQLITE_BATCH_PARAMETER_LIMIT - 1)` (one parameter is taken by the `MATCH` expression).
2. Per chunk, read the node columns:
   - specs: `SELECT spec_id, path, title, description, content_hash, content, depends_on_json, workspace FROM specs WHERE spec_id IN (?, …)`
   - documents: `SELECT path, project_relative_path, content_hash, content, workspace FROM documents WHERE path IN (?, …)`
3. Per chunk, read the snippets with the same `MATCH` expression:
   - specs: `SELECT spec_id, snippet(spec_fts, 3, '', '', '...', 32) AS snippet FROM spec_fts WHERE spec_fts MATCH ? AND spec_id IN (?, …)`
   - documents: `SELECT path, snippet(document_fts, 2, '', '', '...', 32) AS snippet FROM document_fts WHERE document_fts MATCH ? AND path IN (?, …)`
4. Build results by walking the ranked identifiers in order. The score comes from the ranking row. The snippet is the one returned for the identifier, or `''` when the `MATCH` query did not return it (identity-only hit). The line range is `calculateLineRange(content, snippet)`, as today.

Each search index holds one row per spec or document, so this yields the same snippet the single statement produced. When no row is retained (no candidates, everything filtered out, or `limit <= 0`), steps 1 to 3 do not run. All statements run synchronously on the one worker connection, so no write can intervene.

### Symbol previews

1. `wantsPreview = options.includeSnippet === true || options.includePreviewRange === true`.
2. If false: map rows to `{ symbol, score }`; no content statement is prepared.
3. If true: prepare `SELECT content FROM files WHERE path = ?` once; cache results in a `Map<string, string | null>` keyed by `file_path`, so each distinct file is read once.
4. When content is `null` or the row is missing, return `{ symbol, score }`.
5. Otherwise `buildSymbolPreview(content, row.line)`; add `snippet` when `includeSnippet`, add `startLine`/`endLine` when `includePreviewRange`.

### Consumers

- `SearchCodeGraph.execute`: add `includeSnippet: input.includeSnippet` and `includePreviewRange: input.includePreviewRange ?? false` to `options`. `executeSymbols(options)` needs no logic change.
- SDK: `const includePreviewRange = input.includePreviewRange ?? false`; put it in `searchInput`; in the hit projection add `...(includePreviewRange && h.startLine !== undefined && h.endLine !== undefined ? { startLine: h.startLine, endLine: h.endLine } : {})`; the secondary `otherMatches` search sets `includeSnippet: false, includePreviewRange: false`.
- CLI `search.ts`: pass `includePreviewRange: opts.snippet === true` to `runGraphSearch`; detailed text renders a symbol block only when `snippet`, `startLine` and `endLine` are all present.
- CLI `compact-views.ts`: `preview(snippet, startLine: number | undefined, endLine: number | undefined)` adds `snippetRange` only when requested and both numbers exist. No new flag.

### In-memory store

Honours both options using `buildSymbolPreview` over its stored file content, omits fields otherwise, clamps `limit` with `Math.max(0, ...)`, and breaks score ties by id (symbols), `specId` (specs), path (documents).

## Error handling & Edge cases

- No new error classes. An exception thrown inside the SQL function propagates from `all()`; `finally` clears the predicate.
- Empty FTS query: return `[]` as today.
- `limit <= 0` or non-finite: empty result; `LIMIT -1` is never bound.
- File without persisted content: hit returned without preview fields.
- Selectors with regex or SQL metacharacters are literal; none can raise a syntax error.

## Key decisions

- **One registered function with a per-call predicate.** Alternative rejected: SQL `GLOB`/`LIKE` translation (cannot reproduce case folding and literal rules exactly); JSON-encoded filter argument (parsed per row).
- **Preview builder in `domain/services`.** Pure string logic shared by the SQLite and in-memory stores.
- **`--snippet` requests both preview fields.** No new CLI flag.
- **Spec and document search hydrate in follow-up statements.** Alternative rejected: an outer query around a limited subquery that joins the FTS table to call `snippet()` (depends on how the query planner flattens it, and cannot be asserted from the SQL text).
- **Content read after the limit by separate statement.** Alternative rejected: join in an outer query around a limited subquery (reads content once per row, not per file).

## Trade-offs

- [The predicate still runs once per candidate in SQLite] → no JavaScript row objects or content are retained; cost is string matching only.
- [Spec and document search evaluate the `MATCH` expression twice] → the second evaluation is restricted to the retained identifiers for snippet building; no timing claim is made.
- [Store window of `4 × limit` still precedes category filtering] → unchanged behaviour, handled by a separate change.

## Spec impact

The search options name the kind filter `kinds`, matching the code. `SymbolSearchHit` joins the public type surface of `@specd/code-graph`, because `CodeGraphProvider.searchSymbols` returns it; other backend candidate types stay internal. Adding an abstract method changes the `GraphStore` port; the SQLite and in-memory stores are its implementations (alpha, no shim). Requirements change in `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:composition`, `sdk:run-graph-search`, `cli:graph-search`. Other dependents of these specs do not rely on symbol preview fields or on unlimited filtering, so no further deltas.

## Dependency map

```mermaid
graph LR
  CLI[cli graph search] --> SDK[runGraphSearch] --> UC[SearchCodeGraph] --> Store[SQLiteGraphStore] --> Worker --> DB[SQLiteGraphDatabase]
  DB --> Preview[buildSymbolPreview]
  Fake[InMemoryGraphStore] --> Preview
```

```
cli search → runGraphSearch → SearchCodeGraph → SQLiteGraphStore → worker → SQLiteGraphDatabase → buildSymbolPreview
                                                                          InMemoryGraphStore ────┘
```

## Migration / Rollback

No data migration or reindex. Roll back by reverting the commit.

## Testing

Automated (Vitest):

- `code-graph/test/domain/services/build-symbol-preview.spec.ts`: window, blank-edge trimming, file start/end, LF vs CRLF equality, no `\r`, lone `\r` not splitting.
- `code-graph/test/domain/ports/graph-store.contract.ts` (both stores): four option combinations with identical ids/scores/selection ranges; missing content omits fields; filtered-out higher candidates do not consume the limit (symbols, specs, documents); `limit` 0 and -1 empty; LF/CRLF identical previews; tie resolved by id.
- `code-graph/test/infrastructure/sqlite/sqlite-search-bounds.spec.ts` (new): open `SQLiteGraphDatabase` on a temp dir and wrap `prepare` of its connection to record SQL and row counts. Assert: candidate statement lacks `files.content`; no `FROM files` statement without previews; one content read per distinct retained file; at most `limit` rows returned by each search statement; `filePattern` over names with `(`, `[`, `+`, `%`, `_` and a `projectRelativePath`-only match; a lower-ranked accepted row survives filtering.
- `code-graph/test/application/use-cases/search-code-graph.spec.ts`: preferences forwarded; preview range defaults off.
- `code-graph/test/infrastructure/sqlite/sqlite-search-preview-options.spec.ts` (new), preview combinations: run `SearchCodeGraph` over a real `SQLiteGraphStore` on a temporary directory, removed afterwards (application unit tests stay off the filesystem, and `InMemoryGraphStore` returns a fixed line range of 1 and an empty snippet for specs and documents, so it cannot prove this). Index one symbol, source file, spec, and document that match one query. Spec and document content has at least 60 non-matching lines before the matching line, so their match range does not start at line 1. Run `execute` with the four `includeSnippet` × `includePreviewRange` combinations. Assert: symbol hits carry exactly the requested preview fields; spec and document results satisfy `1 < startLine <= matching line <= endLine`; file match ranges point at the known line and column; symbol selection ranges equal the indexed ones; and all of these ranges are identical across the four runs.
- `sqlite-search-bounds.spec.ts`, spec and document hydration: with more matches than `limit: 2`, the ranking statement text contains neither `snippet(` nor a selected `content` column; each follow-up statement returns at most 2 rows; results keep ranking order, with non-empty snippets for full-text matches.
- `sqlite-search-bounds.spec.ts`, identity-only hit: a query matching a spec id and a document path only as a substring (for example `pository` against `…/repository`) returns the row with `snippet: ''`.
- `sqlite-search-bounds.spec.ts`, no retained row: a search whose candidates are all excluded runs only the ranking statement.
- The existing row-count assertion for spec and document search changes from one statement per search to ranking plus follow-up statements, each bounded by the limit.
- `sdk/test/orchestration/run-graph-search.spec.ts`: range independent from snippet; keys absent when unrequested; secondary search requests neither.
- `cli/test/commands/graph-search.spec.ts`: `--snippet` passes `includePreviewRange: true`; without it false.

Manual:

```bash
pnpm build && pnpm typecheck && pnpm test
node packages/cli/dist/index.js graph search SearchCodeGraph --symbols --detailed --format json
# symbol hits have no startLine/endLine/snippet
node packages/cli/dist/index.js graph search SearchCodeGraph --symbols --detailed --format json --snippet
# symbol hits have all three
```

Additional tests:

- Store contract: `getFileSummariesByPaths` batch rules and absence of `content`/`description`.
- `sqlite-search-bounds.spec.ts`: summary statement selects no content; kind, excluded-workspace and workspace filters, each with a rejected candidate that would otherwise rank first, so removing the filter fails the test.
- `search-code-graph.spec.ts`: neither `getFilesByPaths` nor `getAllFileSummaries` is called for symbol search with `filePattern`, including the exact-qualified-name lookup.

```bash
grep SymbolSearchHit packages/code-graph/dist/public.d.ts
# the type is listed in the public declarations after pnpm build
```

Documentation: the spec and document search change and the type export need no user documentation. In `docs/cli/graph.md` state that `--snippet` also controls symbol preview `startLine`/`endLine` in `--detailed` output; in `docs/sdk/index.md` document `includePreviewRange` and the optional fields.

## Open questions

None.
