# Tasks: graph-search-bounded-symbol-store

## 1. Domain

- [x] 1.1 Add `buildSymbolPreview`
      `packages/code-graph/src/domain/services/build-symbol-preview.ts`: move the window algorithm from `searchSymbols`; export `SymbolPreview`.
      (Req: Optional symbol search previews)
- [x] 1.2 Add `SymbolSearchHit`
      `packages/code-graph/src/domain/value-objects/symbol-search-hit.ts`: optional `snippet`, `startLine`, `endLine`.
      (Req: Optional symbol search previews)
- [x] 1.3 Add preview options to `SearchOptions`
      `domain/value-objects/search-options.ts`: `includeSnippet?`, `includePreviewRange?`.
      (Req: Search with primary-identity prioritization)
- [x] 1.4 Use `SymbolSearchHit` in search signatures
      `domain/ports/graph-store.ts`, `sqlite-graph-store.ts`, `sqlite-worker-protocol.ts`, `composition/code-graph-provider.ts`.
      (Req: Optional symbol search previews)

## 2. SQLite

- [x] 2.1 Register `specd_search_accepts` and add `runFiltered`
      `sqlite-graph-database.ts`: `SqliteDatabase.function`, `configureDatabase`, private predicate field reset in `finally`.
      (Req: SQLite filtered and limited search statements)
- [x] 2.2 Bound `searchSymbols`
      No content or files join; SQL predicate; `s.id ASC`; `LIMIT ?` with clamped value; remove JS filter/slice.
      (Req: Bounded search result materialisation)
- [x] 2.3 Read symbol previews after the limit
      One read per distinct file, only when a preview option is true; omit unrequested fields.
      (Req: Optional symbol search previews; SQLite full-text search)
- [x] 2.4 Bound `searchSpecs`
      SQL predicate, `s.spec_id ASC`, `LIMIT ?`.
      (Req: Bounded search result materialisation)
- [x] 2.5 Bound `searchDocuments`
      SQL predicate, `d.path ASC`, `LIMIT ?`.
      (Req: Bounded search result materialisation)

## 3. Use case and hosts

- [x] 3.1 Forward preview preferences in `SearchCodeGraph`
      `search-code-graph.ts`: `includePreviewRange?` input, optional hit fields, options forwarding.
      (Req: Code Graph-orchestrated search surface)
- [x] 3.2 Add `includePreviewRange` to `runGraphSearch`
      `sdk/src/orchestration/run-graph-search.ts`: input, optional projected fields, secondary search requests neither.
      (Req: runGraphSearch orchestration)
- [x] 3.3 Request preview range from `--snippet`
      `cli/src/commands/graph/search.ts`: pass option; guard detailed text rendering.
      (Req: Output format)
- [x] 3.4 Accept optional ranges in compact views
      `cli/src/commands/graph/compact-views.ts`: `preview` helper.
      (Req: Source line endings; Output format)

## 4. Tests

- [x] 4.1 Update `InMemoryGraphStore`
      `code-graph/test/helpers/in-memory-graph-store.ts`: options, omission, limit clamp, tie-breaks.
- [x] 4.2 Add preview builder tests
      `code-graph/test/domain/services/build-symbol-preview.spec.ts`.
- [x] 4.3 Add store contract scenarios
      `code-graph/test/domain/ports/graph-store.contract.ts`: option matrix, limit after filters, non-positive limit, LF/CRLF.
- [x] 4.4 Add SQLite bounds tests
      `code-graph/test/infrastructure/sqlite/sqlite-search-bounds.spec.ts`: statements, row counts, content reads, literal selectors.
- [x] 4.5 Add use-case forwarding test
      `code-graph/test/application/use-cases/search-code-graph.spec.ts`.
- [x] 4.6 Add SDK projection tests
      `sdk/test/orchestration/run-graph-search.spec.ts`.
- [x] 4.7 Add CLI option test
      `cli/test/commands/graph-search.spec.ts`.

## 5. Docs and verification

- [x] 5.1 Update `docs/cli/graph.md` for `--snippet` and preview range
- [x] 5.2 Update `docs/sdk/index.md` with `includePreviewRange`
- [x] 5.3 Run `pnpm build`, `pnpm typecheck`, `pnpm test`, lint
- [x] 5.4 Manual CLI check with and without `--snippet`

## 6. File summaries by path

- [x] 6.1 Add `getFileSummariesByPaths` to the store port and implementations
      `domain/ports/graph-store.ts`, `sqlite-graph-database.ts`, `sqlite-graph-store.ts`, `sqlite-worker-protocol.ts`, `sqlite-worker.ts`, `test/helpers/in-memory-graph-store.ts`.
      (Req: Exact batch node retrieval; Worker-backed exact batch node lookups)
- [x] 6.2 Use it in the unified search
      `search-code-graph.ts`: `loadFileSummaries`.
      (Req: Code Graph-orchestrated search surface)
- [x] 6.3 Add contract and SQLite tests for the summary batch
      `graph-store.contract.ts`, `sqlite-search-bounds.spec.ts`.
- [x] 6.4 Make filter tests fail without their filter
      `sqlite-search-bounds.spec.ts`: kinds, excluded workspaces, workspace.
- [x] 6.5 Cover the exact-qualified-name lookup
      `search-code-graph.spec.ts`: no full file load and no unfiltered summary read.
- [x] 6.6 Run build, typecheck, tests, lint

## 7. Review follow-up: bounded spec and document search

- [x] 7.1 Rank spec search without content or snippets
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `searchSpecs`.
      Approach: drop the `snippet` column from both candidate lanes and `candidates`; select only `s.spec_id`, ranking columns, `text_score`; keep predicate, `ORDER BY`, `LIMIT ?`.
      (Req: Bounded search result materialisation; SQLite filtered and limited search statements)
- [x] 7.2 Hydrate retained specs
      `sqlite-graph-database.ts`: `searchSpecs`.
      Approach: skip when empty; chunk ids by `SQLITE_BATCH_PARAMETER_LIMIT - 1`; read node columns from `specs` and `snippet(spec_fts, 3, ...)` with `MATCH ? AND spec_id IN (...)`; keep ranking order; `''` when unmatched; `calculateLineRange` as before.
      (Req: SQLite filtered and limited search statements)
- [x] 7.3 Rank document search without content or snippets
      `sqlite-graph-database.ts`: `searchDocuments`.
      Approach: same as 7.1 with `d.path`; predicate still receives path, project-relative path and workspace.
      (Req: Bounded search result materialisation)
- [x] 7.4 Hydrate retained documents
      `sqlite-graph-database.ts`: `searchDocuments`.
      Approach: same as 7.2 with `documents` and `snippet(document_fts, 2, ...)`, `path IN (...)`.
      (Req: SQLite filtered and limited search statements)
- [x] 7.5 Test spec and document hydration bounds
      `packages/code-graph/test/infrastructure/sqlite/sqlite-search-bounds.spec.ts`.
      Approach: `limit: 2`; ranking SQL has no `snippet(` and no selected `content`; follow-up statements return at most 2 rows; order and snippets preserved; update the existing row-count assertion.
      (Req: Bounded search result materialisation)
- [x] 7.6 Test identity-only and empty-result cases
      `sqlite-search-bounds.spec.ts`.
      Approach: substring-only id/path match returns `snippet: ''`; all-excluded search runs only the ranking statement.
      (Req: SQLite filtered and limited search statements)

## 8. Review follow-up: coverage and public type

- [x] 8.1 Test the four preview combinations in the unified search
      `packages/code-graph/test/infrastructure/sqlite/sqlite-search-preview-options.spec.ts` (new).
      Approach: `SearchCodeGraph` over a real `SQLiteGraphStore` in a temp dir; spec and document match after 60+ lines; assert requested symbol fields only, concrete spec, document, file and selection ranges, and equality across the four runs.
      (Req: Code Graph-orchestrated search surface)
- [x] 8.2 Export `SymbolSearchHit`
      `packages/code-graph/src/public.ts`, `packages/code-graph/src/index.ts`.
      Approach: `export { type SymbolSearchHit } from './domain/value-objects/symbol-search-hit.js'` next to `SearchOptions`.
      (Req: Package exports)
- [x] 8.3 Run build, typecheck, tests, lint and check the public declaration
      Approach: `pnpm build && pnpm typecheck && pnpm test`, lint, then `grep SymbolSearchHit packages/code-graph/dist/public.d.ts`.
