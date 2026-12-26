# Proposal: graph-search-bounded-symbol-store

## Motivation

A single symbol search makes the SQLite worker load the full source content of every candidate file, once per candidate row, before it filters and truncates the result. On the project graph this adds hundreds of megabytes of memory per query; search memory and work must be bounded by the requested limit instead of by the number of candidates. The same applies to spec and document search, where match snippets are built and content is selected for candidates that are later discarded.

## Current behaviour

`SQLiteGraphDatabase.searchSymbols` selects `files.content` for every candidate, materialises all rows with `.all()`, applies the kind, path, workspace and exclusion filters in JavaScript, and only then slices to the limit. `searchSpecs` and `searchDocuments` share the same load-filter-slice pattern, build an FTS `snippet()` for every full-text match, and select persisted content in the statement that ranks the candidates.

Symbol hits always carry a preview snippet and a context-window line range (`startLine`, `endLine`) derived from file content, whether or not the caller asked for a preview. The unified search accepts `includeSnippet`, but the store never receives it.

Measured on the project graph before `graph-search-file-source-perf` landed (36,408 symbols, query `SearchCodeGraph`, 6,615 candidate rows): about 317 million JavaScript string characters materialised and a worker RSS delta of +571 MB; +18 MB with a bounded query without content. The code path is unchanged since, but the figures are indicative.

## Proposed solution

1. Apply every search filter in SQL, before `LIMIT`, in symbol, spec and document search. Filter semantics stay identical to the current ones, including the shared `--file` matching rule.
2. Read file content for symbol previews only for the rows retained after the store limit, and only when a preview is requested.
3. Split spec and document search in two steps: rank, filter and limit without content or snippets; then read content and build snippets only for the retained rows.
4. Make symbol preview options independent: `includeSnippet` and `includePreviewRange` on the store, the unified search input and the SDK input. When an option is off, its field is omitted rather than filled with a placeholder. When neither is requested, symbol search reads no file content.
5. Add `getFileSummariesByPaths` to the store and use it in the unified search, so classifying symbol hits and matching target surfaces loads neither file content nor the whole file table.
6. Export the `SymbolSearchHit` type, the return type of the public symbol search.
7. Keep the CLI flag surface unchanged: `--snippet` requests both the snippet and the preview range.

Result identity, ranking, grouping, the `4 × limit` store window and declaration and selection ranges stay as they are.

## Specs affected

### New specs

None.

### Modified specs

- `code-graph:graph-store`: search contract gains filter-then-limit bounded materialisation (no content read or snippet built for discarded rows), the `kinds` option name matching the code, a deterministic final tie-break, a content-free file summary lookup by paths, and optional symbol preview snippet and range with independent options.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:sqlite-graph-store`: SQLite must filter and limit in SQL, read content and build snippets only for retained rows (symbol, spec and document search), and serve file summaries by paths without selecting content.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:composition`: the unified search operation accepts a preview range preference in addition to the snippet preference, classifies symbol results without loading file content, and exports the symbol search hit type.
  - Depends on (added): none
  - Depends on (removed): none
- `sdk:run-graph-search`: input gains the preview range option; symbol hit projection omits preview fields that were not requested.
  - Depends on (added): none
  - Depends on (removed): none
- `cli:graph-search`: `--snippet` governs symbol preview ranges as well as snippet content; line-ending rules extend to symbol previews.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- `code-graph`: `infrastructure/sqlite/sqlite-graph-database.ts` (`searchSymbols`, `searchSpecs`, `searchDocuments`, driver interface), `sqlite-graph-store.ts`, `sqlite-worker.ts`, `sqlite-worker-protocol.ts`, `sqlite-worker.ts` (new summary operation), `domain/value-objects/search-options.ts`, `domain/ports/graph-store.ts`, `composition/code-graph-provider.ts`, `application/use-cases/search-code-graph.ts`, `test/helpers/in-memory-graph-store.ts`.
- `sdk`: `orchestration/run-graph-search.ts`.
- `cli`: `commands/graph/search.ts`, `commands/graph/compact-views.ts`.
- Docs: graph CLI and SDK documentation that describes search result fields.
- **Behaviour change:** without `--snippet`, `graph search --detailed` JSON and TOON symbol hits no longer carry `startLine` and `endLine`. Spec, document and file match locations are not affected.
- **Public surface:** `SymbolSearchHit` is exported by `@specd/code-graph`.
- **API change:** symbol hit `snippet`, `startLine` and `endLine` become optional for programmatic consumers. Allowed: the project is alpha and keeps no compatibility shims.
- **Blast radius:** file-level impact is CRITICAL (186 non-test dependent files for the SQLite database file and the two `code-graph` barrels) because they are hubs. The barrel edits are a type-only export.
- No SQLite schema version change and no reindex.

## Technical context

- The store already limits to the window the use case asks for (`4 × limit`), so moving filters before `LIMIT` is an equivalent transformation. SQL grouping by logical identity is not needed.
- A prototype registered a scalar function with `better-sqlite3` to reproduce the JavaScript predicate inside SQL; 35 query and filter combinations matched the previous output. It predates the current `--file` rule, so the predicate must now use `compileFilePattern` against both the canonical and the project-relative path.
- Rejected: SQL logical-group selection (not needed, and JavaScript locale ordering differs from SQLite binary collation); approximating globs with `GLOB` or `LIKE`; changing the worker or RPC topology; dropping partial matching.
- Spec and document snippets come from a second FTS query restricted to the retained identifiers, with the same `MATCH` expression, so results are unchanged. BM25 scoring still reads the index for every match; that is inherent to ranking.
- The lone-CR line rule stays a scoped exception in `cli:graph-search`.
- Preview snippets and ranges must be identical for LF and CRLF versions of a file.
- Memory acceptance is verified by counting materialised rows and content reads, not by RSS, which is too noisy in CI.
- Ordering with other changes: `graph-search-category-filter-before-limit` builds on the SQL filter mechanism introduced here and changes the `searchSymbols` return shape; that is out of scope here. `graph-search-indexed-identity` owns schema changes.
- The unified search also loaded full files only to read their category or relative path; this is part of the same memory problem.
- Exact `--file` selector resolution still loads the selected file in full; left unchanged.
- Out of scope: file-category filtering before the cap, the `4 × limit` window, ranking changes, and `specs search` multi-workspace post-filtering in the CLI.

## Open questions

None. Resolved with the user: `--snippet` requests both preview fields with no new CLI flag; spec and document search are included; proceed despite the CRITICAL blast radius and spec overlaps.
