# Spec compliance: graph-search-bounded-symbol-store

Single audit batch. Full findings below.

## Detailed Findings

# Spec-compliance audit: graph-search-bounded-symbol-store

Scope: `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `cli:graph-search`, `sdk:run-graph-search`, `code-graph:composition` (merged spec previews), against the uncommitted working tree. Read-only audit.

Path shorthands: `CG` = `packages/code-graph`, `DB` = `CG/src/infrastructure/sqlite/sqlite-graph-database.ts`, `UC` = `CG/src/application/use-cases/search-code-graph.ts`.

## Verdict

No functional regression in search results was found, and every new scenario's main behaviour is implemented. Two findings (D1, D2) can be read as violating MUST text and need a decision: fix the code or narrow the wording. The rest is non-blocking (spec wording, docs, test strength).

## What was run

| Check                                                                              | Result                                                                    |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| code-graph: preview builder, search bounds, sqlite store, use case                 | 4 files, 267 tests passed                                                 |
| code-graph: `graph-store.contract.spec.ts` (in-memory)                             | 70 passed                                                                 |
| sdk: `run-graph-search.spec.ts`                                                    | 18 passed                                                                 |
| cli: `graph-search.spec.ts`                                                        | 44 passed                                                                 |
| `tsc --noEmit` (code-graph, sdk, cli), eslint on changed/new TS files              | clean                                                                     |
| `graph search SearchCodeGraph --symbols --detailed --format json`                  | symbol hits carry only `symbol, score`                                    |
| same with `--snippet`                                                              | hits carry `snippet, startLine, endLine`                                  |
| `--kind`, `--workspace`, `--exclude-workspace`, `--exclude-path` on the real graph | 5 symbol groups each, filters honoured (symbols only)                     |
| better-sqlite3 probe                                                               | a throwing SQL function rethrows from `.all()`; `LIMIT 0` returns nothing |

Not run: full `pnpm test` / `pnpm build` (tasks.md marks them done; not re-verified).

## Requirements summary and implementation status

| Spec               | Requirement (touched)                                                                            | Status                                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| graph-store        | Search with primary-identity prioritization (preview options, filters before limit, literal `*`) | Implemented. Wording notes D3                                                                                                                   |
| graph-store        | Bounded search result materialisation                                                            | Implemented for rows handed to the application. Strict reading of "materialise" disputed, D2                                                    |
| graph-store        | Optional symbol search previews                                                                  | Implemented in `searchSymbols`. D1, D4                                                                                                          |
| sqlite-graph-store | SQLite full-text search (requested previews)                                                     | Implemented                                                                                                                                     |
| sqlite-graph-store | SQLite filtered and limited search statements                                                    | Implemented: predicate before `ORDER BY`/`LIMIT ?`, no JS filter/slice, one content read per retained file, clamped limit, no schema change. D1 |
| composition        | Code Graph-orchestrated search surface                                                           | Implemented (`UC:183-187`); range defaults to `false`                                                                                           |
| sdk                | runGraphSearch orchestration                                                                     | Implemented; unrequested keys absent; secondary search requests neither                                                                         |
| cli                | Source line endings                                                                              | Implemented via `buildSymbolPreview` (`split(/\r?\n/)`, join `\n`)                                                                              |
| cli                | Output format                                                                                    | Implemented (`includePreviewRange: opts.snippet === true`); docs partial, D7                                                                    |

Implementation notes verified:

- **Filter semantics vs HEAD.** The symbol, spec and document predicates are the former JS filter bodies, unchanged apart from `projectRelativePath ?? undefined`. They reuse `matchesFilePattern` and `matchesExclude`, so there is no GLOB/LIKE translation. Both escape regex metacharacters before building the RegExp.
- **Ordering.** Only unique final tie-breaks were added (`s.id`, `s.spec_id`, `d.path`).
- **Preview algorithm.** Moved unchanged into `CG/src/domain/services/build-symbol-preview.ts`.
- **Optional fields.** All consumers found handle them: `UC`, SDK `run-graph-search.ts`, CLI `search.ts`, `compact-views.ts`, provider, port, store, worker protocol. No other `searchSymbols` consumer in `packages/*/src` reads preview fields.
- **Error handling.** `runFiltered` (`DB` ~2059) clears the predicate in `finally`. The worker's catch serialises errors (`sqlite-worker.ts` ~673). There is one connection-creation site, and it registers the function in `configureDatabase` (`DB:3912`).
- **Worker protocol.** `searchSymbols` result is `SymbolSearchHit[]`; options are forwarded unchanged.

## Discrepancies

### D1. Unified symbol search still loads file content when no preview is requested (Medium, decision needed)

- Evidence: `UC:225` calls `store.getFilesByPaths([...symbolFilePaths])` only to read `category`; its SELECT includes `content` (`DB:795-797`). With a `filePattern`, `loadSurfaceProjectRelativePaths` (`UC:137-145`) does the same for binding surfaces.
- Against: sqlite-graph-store says "When no preview is requested, symbol search MUST NOT select file content at all"; graph-store says "the search MUST NOT read any file content"; the proposal aims at memory bounded by the limit.
- Scope of the reads: they are **not** bounded by `limit`. `UC:225` covers every declaration and hit file of the `4 × limit` candidate window, before the category filter and final slice. The surface lookup covers all `publicBindings` surfaces before `executeSymbols` slices (`UC:347-353`), and `exactQualifiedTargets` calls it too. These are full `FileNode`s with `content`, crossing the worker boundary to the host.
- For: both specs can be read as scoped to the store's `searchSymbols`, which complies, and HEAD already did this.
- Also: the `GraphStore` port has no by-path summary query (`getFilesByPaths` returns full nodes, `getAllFileSummaries` is all-files), so a fix needs a new lookup.

### D2. Spec and document search touch content of candidates outside the retained rows (Medium-Low, decision needed)

- Evidence: `snippet(spec_fts, ...)` (`DB` ~2100) and `snippet(document_fts, ...)` (~2225) are computed in `raw_candidates`, under `max(snippet)`/`GROUP BY`, so for every FTS match before the predicate and `LIMIT`. The outer SELECT also lists `s.content`/`d.content` under `ORDER BY ... LIMIT`.
- Against: "The backend MUST NOT materialise the full candidate set, or content belonging to candidates outside the retained rows"; the scenario names all three searches.
- For: only `limit` rows cross to JavaScript, which is the proposal's stated acceptance measure; the CTE is preexisting. SQLite-internal work was not measured.

### D3. `SearchOptions` filters and naming (Low)

- "apply **every requested filter** before the result limit": `SearchOptions.categories`, `includeTests`, `includeIgnored` are ignored by the store. The enumerated filter list in the identity requirement omits them, and design/proposal list category filtering as a non-goal. Tighten the wording.
- The delta still documents `kind`; the code field is `kinds` (preexisting).

### D4. Lone CR contradicts a project-wide spec (Low, spec)

- graph-store delta: "A lone `\r` MUST NOT start a new line."
- `default:_global/cross-platform`, "Line endings and encoding": "Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent."
- `cli:graph-search` has an explicit scoped carve-out for source-content locations. graph-store has none and does not depend on the CLI spec. Reading for compliance: previews are built from persisted content, not at disk read. HEAD split on `/\r?\n/` too.

### D5. Non-finite `limit` differs by backend (Low)

- `toSearchLimit` (`DB` ~168) maps `Infinity`/`NaN` to 0. HEAD's `slice(0, Infinity)` returned all rows. The in-memory store (`Math.max(0, ...)`) still returns all for `Infinity`.
- The design states it ("non-finite: empty result"); the spec only says "zero or less". No in-repo caller passing `Infinity` was seen (CLI limits are validated positive integers).
- Related intended change: a negative limit used to return all but the last rows and now returns none.

### D6. Preview read is no longer in the same statement as the candidate query (Info)

`createPreviewContentReader` (`DB` ~2036) reads content in a separate statement without an explicit transaction. A concurrent index from another process could give a preview from newer content than the symbol row. HEAD joined in one statement. No spec requirement covers it.

### D7. CLI reference not updated (Low)

`docs/cli/graph.md:118` and `docs/sdk/index.md` were updated; `docs/cli/cli-reference.md` (~1412, ~1507) still describes `--snippet` as affecting only the snippet, not the removal of `startLine`/`endLine` from `--detailed` symbol hits. `default:_global/docs` asks for all affected docs in the same change.

### D8. Public type not exported (Info)

`CodeGraphProvider.searchSymbols` returns `SymbolSearchHit[]`, which `CG/src/public.ts` does not export. composition "Package exports" does not list it, so this is compliant; hosts cannot name the type.

## Test coverage

Covered:

- Preview builder: window, blank trimming, file edges, LF/CRLF, lone CR (`CG/test/domain/services/build-symbol-preview.spec.ts`).
- Contract (both stores): four option combinations, missing content, LF/CRLF, symbol tie by id, limit 1/0/-1 (`graph-store.contract.ts:67-155`).
- SQLite bounds: no content without preview, one read per file, row counts, literal `filePattern`, negative limit (`sqlite-search-bounds.spec.ts`).
- Use-case forwarding and default; SDK projection independence and absent keys; CLI option passing.

## Missing or weak tests

1. **Weak:** `sqlite-search-bounds.spec.ts:174` asserts only `toHaveLength(1)` with `limit: 1`. It would pass if `excludePaths` were ignored entirely. Assert the returned identity.
2. **Weak:** `:138` uses a `filePattern` leaving one file with exactly three symbols. Nothing is cut by the limit, so "files cut by the limit are not read" is untested.
3. **Weak:** `:154` checks only row counts for specs and documents. Nothing tests that no content of a candidate outside those rows is materialised for these two searches (ties to D2).
4. **Task mismatch:** task 4.3 and design say the store contract includes "limit after filters" for symbols, specs and documents. The new contract tests do not; it exists only in the SQLite bounds test, and only for `excludePaths`. Existing contract tests cover `filePattern` before the limit.
5. No search-level test was found for `kinds`, `excludeWorkspaces`, or spec/document `workspace` filtering in the new SQL predicate (one symbol `workspace` test at `sqlite-graph-store.spec.ts:2105`).
6. No tie-break test for specs (`specId`) or documents (path).
7. composition "Preview preferences are independent": only one forwarding assertion (`search-code-graph.spec.ts:137`); combinations and unchanged file/spec/document ranges are not asserted.
8. SDK secondary search: design says it requests neither, but no test asserts `includePreviewRange: false` on the second call. The `toHaveBeenLastCalledWith` at `run-graph-search.spec.ts:~499` hits a primary search.
9. CLI: nothing asserts JSON/TOON hits omit or include `startLine`/`endLine`, the text-render guard, `compact-views` with a missing range, or the CLI LF/CRLF symbol preview scenario.
10. No test for a throwing predicate (error propagation, predicate reset).
11. In-memory store ties use `localeCompare`; SQLite uses binary order. Mixed-case ids could order differently, and the contract fixtures do not exercise it.
12. `default:_global/testing` style note: the bounds test reaches into the private `database['db']`.

## Spec dependency chain

- `cli:graph-search` -> `cli:entrypoint`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `code-graph:graph-store`, `cli:graph-cli-context`, `code-graph:resolve-symbol-reference`, `sdk:run-graph-search`
- `sdk:run-graph-search` -> `sdk:host-context`, `sdk:with-open-graph-provider`, `core:config`, `code-graph:composition`, `code-graph:document-model`
- `code-graph:composition` -> `symbol-model`, `graph-store`, `indexer`, `traversal`, `default:_global/architecture`, health/index/coverage use-case specs, `resolve-symbol-reference`, `isolated-index-worker`
- `code-graph:sqlite-graph-store` -> `graph-store`, `core:config`, `symbol-model`, `workspace-integration`
- `code-graph:graph-store` -> `symbol-model`, `default:_global/architecture`, `staleness-detection`, `document-model`

Checked: project context globals, `cross-platform` line-ending text (D4), a spec search for preview-field assumptions, and a grep for `searchSymbols`/`searchReferenceSymbols` in canonical specs. The dependency specs' full texts were not read one by one.

## Not audited in depth

- **graph-store:** GraphStore port; Minimum graph semantics; Connection lifecycle; Store recreation; Complete logical clear; Storage generation tracking; Atomic file-level upsert; Additive relation insertion; File removal; Query methods; Filtered impact query contract; Batched symbol traversal reads; Exact batch node retrieval; Metadata-only and lightweight summary queries; Graph statistics; Spec upsert and removal; Bulk operations; Reference and coverage persistence; Logical and declaration batch lookup boundary; Member-semantics persistence; Logical-symbol coverage endpoints; Batched logical coverage lookup; Source-content search candidates; Incompatible store handling; Indexed-input freshness persistence; Single-session bulk indexing; Symbol contract and file description persistence; Incoming symbol dependencies query; Contract-aware symbol search; Shared semantic reference reader; Atomic scoped implementation coverage replacement. Also the unchanged ranking and token-expansion clauses of the identity requirement.
- **sqlite-graph-store:** everything except "SQLite full-text search" (preview and filter parts) and "SQLite filtered and limited search statements".
- **composition:** everything except "Code Graph-orchestrated search surface" (and the export list, for D8).
- **sdk:** Elimination of legacy path properties; Pure path projection; No presenter formatting; declarationText summary; Universal selector projection; Cross-category secondary matches (beyond preview options); Limit and truncation metadata.
- **cli:** Command signature; Search behaviour; Error cases; Command signature (filters); Reference-aware symbol results; Semantic-first candidate lanes; Declaration text; Compact default output (beyond preview handling); Cross-category otherMatches.

Outside scope but in the tree: modified `specs/*/spec-lock.json`, another change's manifest/proposal, and untracked `packages/schema-std/test/.gitkeep`. Check these are not swept into this change's commit.

## Summary counts

- Touched requirements audited in depth: 9 (graph-store 3, sqlite 2, composition 1, sdk 1, cli 2)
- Implemented: 9 (with D1/D2 interpretation caveats)
- Missing: 0
- Discrepancies: 8 (Medium 1, Medium-Low 1, Low 4, Info 2)
- Missing/weak test items: 12
