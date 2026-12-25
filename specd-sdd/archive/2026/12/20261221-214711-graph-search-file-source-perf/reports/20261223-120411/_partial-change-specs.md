# Partial audit: change specs

Change: `graph-search-file-source-perf`  
Batch: `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`, `code-graph:composition`, `code-graph:document-model`  
Mode: read-only `--change`. Specs loaded via `changes spec-preview` (merged). Graph `stale: false`, `contentFresh: true`, `lastIndexedAt: 2026-12-23T10:54:51.744Z`.  
Neither spec nor code is treated as automatically correct.

## Known-fact verification

| Fact                                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SearchCodeGraph.searchFiles` uses 512-row pages and exhausts the cursor                       | **Confirmed.** `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512` in `packages/code-graph/src/application/use-cases/search-code-graph.ts`. The `do/while` continues until `nextCursor` is absent; a repeated cursor is consumed once then stopped. Tests: page-size spy (`limit: 512`), later-page ranking, repeated-cursor guard.                                                                  |
| `LineIndex` treats only LF/CRLF as breaks; lone CR stays in-line                               | **Confirmed.** `createLineIndex` pushes a new line start only on `\n` (char 10). A preceding `\r` decrements the column. `lines()` matches `split(/\r?\n/)`. Tests cover LF/CRLF identity, `ab\rneedle` at line 1 `startColumn` 2, snippet CR retention, and the archived range oracle.                                                                                                     |
| `--file` filters symbols (declaration/hit/public-binding surface), source files, and documents | **Confirmed for canonical / rewritten exact selectors.** `executeSymbols` keeps a group when a declaration path, hit path, or public-binding surface matches. Source candidates receive `filePattern`. Documents match canonical `path` or `projectRelativePath`. **Gap:** wildcard selectors are not rewritten and are matched against canonical graph paths for symbols and source files. |
| SQLite and in-memory `searchDocuments` honour `filePattern` before limit                       | **Confirmed.** SQLite `searchDocuments` filters `path` or `project_relative_path` then `slice(0, limit)`. In-memory helper uses the same keep rule before `slice`. Contract and SQLite tests assert a matching document beyond an unfiltered top-1 still returns when `limit: 1`.                                                                                                           |
| Unique document selector rewrites to canonical path without `exactFile`                        | **Confirmed.** `CodeGraphProviderImpl.search` rewrites a unique document to `canonicalPath` and does not set `exactFile`. Unique files still set `exactFile: true`. Test: `normalizes a unique exact document selector without setting exactFile`.                                                                                                                                          |
| Compact JSON uses `omitted` and MAY omit empty `omitted`                                       | **Confirmed.** `projectCompactSearch` adds `omitted` only when tests/ignored counts or `expandCommand` exist. Compact JSON with non-zero counts is tested. Absence of empty `omitted` is implemented and documented; no CLI test asserts the MAY-omit case.                                                                                                                                 |
| Docs: `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md`             | **Confirmed for the named search contract.** All three list `--file` for symbols, source files, and documents; compact `line`/`col`/`text`; LF/CRLF plus lone-CR non-break; compact `omitted` / detailed `omittedCounts`. `docs/cli/graph.md` search options still omit `--exclude-path`, `--exclude-workspace`, and `--spec-content`.                                                      |

---

## Spec: cli:graph-search

Preview status: **merged**.

### Requirements Summary

1. **Command signature** — `specd graph search <query>` with category, snippet, kind, file, workspace, exclusion, limit, category-admission, spec-content, config/path, and format flags. `--files` is source-content; `--file` is a path filter for symbols, source files, and documents. Exact selectors accept canonical, config/project-relative, and absolute forms. Wildcards stay case-insensitive. CLI sends one unified request and must not pre-limit, merge, rerank, or deduplicate.
2. **Search behaviour** — Resolve graph CLI context, obtain SDK types, delegate once to unified Code Graph search. Code Graph owns expansion, lanes, suppression, ranking, grouping, and limits. File search consumes every candidate page before the file-category limit. Occurrence ranking, ten-match cap, exact-file exhaustive source order, indexed-content-only matching, no host pre-open lock probe.
3. **Source line endings** — LF and CRLF are equivalent line breaks; a CRLF `\r` does not increment the column; lone CR stays inside the line; snippets split with the same rule and join with `\n`; ranges remain without `--snippet`; LF/CRLF copies keep identical ranking and counts.
4. **Output format** — Delegate to `sdk:run-graph-search`. Compact default vs `--detailed`. Compact JSON/TOON uses `omitted`, omits zero counts, and MAY omit empty `omitted`. Compact empty text is `No results found for "<query>"`. Detailed empty text is `No results found.`. Detailed JSON/TOON includes `omittedCounts`.
5. **Error cases** — Provider open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE` exit 3.
6. **Command signature (filters)** — Store-level kind/file/workspace/exclusion/category flags. `--file` constrains every symbol lane, source files, documents, and `otherMatches` symbol/document entries. A grouped symbol remains when a declaration path, hit path, or public-binding surface matches. Returned source-file and document paths MUST match.
7. **Reference-aware symbol results** — Logical target, declarations, bindings, matched bindings, grouping without losing aliases, `--kind` unchanged.
8. **Semantic-first candidate lanes** — Independent semantic and full-text lanes, merge before limit, qualified-token exact lookup, exact logical identity, deterministic tiers, filters remain authoritative.
9. **Declaration text in search output** — Compact `declarationText` only on `exactSymbols`, truncated to 120; detailed full text; help and the three docs files document compact schema, `otherMatches`, `--detailed`, `--docs`, universal selectors, compact `omitted`, detailed `omittedCounts`, and `--file` as a path filter for symbols, source files, and documents.
10. **Compact default output and `--detailed` flag** — Compact rows, omitted empty categories, always `meta`, `omitted` omitting zeros / MAY omit when empty, `--docs`, `--detailed` full SDK payload.
11. **Cross-category otherMatches in filtered search** — Strict subset of categories renders SDK `otherMatches` (up to 5 per other category) in text/json/toon.

Constraints: CLI has no search-plan/ranking logic; `--file` is a Code Graph path filter; busy/stale are provider-owned; success returns after provider close and must not call `process.exit(0)`.

### Implementation Status

| Requirement                                    | Status      | Evidence                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command signature                              | implemented | `packages/cli/src/commands/graph/search.ts` registers the listed flags. `--file` help is `filter symbols, source files, and documents by file path (supports * wildcards)`. Categories default to all four. Limit default is 10 and is passed through.                                                                                   |
| Search behaviour                               | implemented | CLI resolves `resolveGraphCliContext`, opens via `withProvider`, calls `runGraphSearch` once. `searchFiles` pages at 512, exhausts the cursor, ranks after all pages, caps general matches at 10, keeps exact-file matches exhaustive and source-ordered. Matching uses persisted `FileNode.content`. No host lock probe in `search.ts`. |
| Source line endings                            | implemented | `createLineIndex` / `findSourceMatches` / `buildSnippet`. Tests in `search-code-graph.spec.ts`.                                                                                                                                                                                                                                          |
| Output format                                  | implemented | Compact vs detailed rendering matches required strings and keys. Compact JSON omits `omitted` when empty. Detailed JSON includes `omittedCounts`. Compact empty text includes the query.                                                                                                                                                 |
| Error cases                                    | implemented | Open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE` exit 3 via `handle-error.ts`. CLI tests cover all three.                                                                                                                                                                                                                          |
| Command signature (filters)                    | partial     | `--file` is forwarded and applied to symbol lanes, source candidates, and documents. Exact unique selectors are rewritten by the provider. Wildcard selectors are not rewritten. Symbol and source-file matchers compare canonical graph paths only. Documents also match `projectRelativePath`.                                         |
| Reference-aware symbol results                 | implemented | `SearchCodeGraph.executeSymbols` groups by logical target and retains bindings / matched bindings. CLI detailed JSON test asserts `publicBindings` and `matchedPublicBindings`.                                                                                                                                                          |
| Semantic-first candidate lanes                 | implemented | Full-query `searchSymbols` plus qualified/logical-id lookups; CLI does not parse member syntax. Covered by `search-code-graph.spec.ts`.                                                                                                                                                                                                  |
| Declaration text in search output              | implemented | Compact truncation and related-symbol omission are implemented and tested. Help and the three named docs describe the compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted` / `omittedCounts`, and `--file`.                                                                                                      |
| Compact default output and `--detailed` flag   | implemented | Compact rows, empty-category omission, `meta`, optional empty `omitted`, `--docs`, and `--detailed` payload.                                                                                                                                                                                                                             |
| Cross-category otherMatches in filtered search | implemented | SDK populates `otherMatches`; CLI compact and detailed renderers emit them. Secondary SDK search reuses `filePattern`.                                                                                                                                                                                                                   |

Constraints: implemented. No `process.exit(0)` in graph search. Success path returns after `withProvider`.

### Discrepancies

1. **Wildcard `--file` vs project-relative paths for symbols and source files**
   - Spec (`cli:graph-search` command signature and filters): `--file` filters symbols, source files, and documents. Exact selectors accept canonical, config/project-relative, and absolute forms. Wildcards retain case-insensitive pattern semantics. Returned source-file paths MUST match the selector.
   - Code: `CodeGraphProviderImpl.search` rewrites only non-wildcard selectors that uniquely resolve. Wildcard `--file "packages/sdk/**"` stays as typed. `executeSymbols` / `matchesSearchFilePattern` compare canonical `filePath` / `surface`. SQLite `searchSourceCandidates` applies `lower(f.path) GLOB lower(?)` and does not test `project_relative_path`. Document search matches both canonical path and `projectRelativePath`.
   - Docs: `docs/cli/cli-reference.md` shows `specd graph search "implementation review" --files --file "packages/sdk/**"`.
   - Possibility A: implementation bug; project-relative wildcards should match `projectRelativePath` the same way documents do, otherwise the documented `--files --file "packages/sdk/**"` example can return no source hits.
   - Possibility B: spec only requires exact selectors to accept project-relative forms (satisfied by rewrite) and leaves wildcard dialect as canonical-path glob. Docs example would then be stale.
   - Evidence: `packages/code-graph/src/composition/code-graph-provider.ts` (`hasWildcard` short-circuit); `packages/code-graph/src/application/use-cases/search-code-graph.ts` (`matchesSearchFilePattern`); `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (`searchSourceCandidates` GLOB on `f.path`; `searchDocuments` tests both path forms).

2. **Qualified-token `--file` keep vs public-binding surface**
   - Spec: a grouped symbol remains when a declaration path, hit path, or public-binding surface matches. `--file` constrains qualified-token lookups.
   - Code: `executeSymbols` applies that keep rule after grouping. `exactQualifiedTargets` keeps a proven target only when a declaration path or `target.surface` matches, not when a distinct barrel `publicBindings[].surface` matches. For query `Change`, the unfiltered exported-name lookup can reintroduce the target and the later keep rule saves the barrel group (covered by the barrel test). For a qualified query such as `Owner.execute`, exported-name lookup uses the full query string and may miss the barrel export; if `exactQualifiedTargets` also drops the target, the group can disappear even though a public-binding surface matches `--file`.
   - Possibility A: implementation bug relative to the keep rule.
   - Possibility B: design intentionally limited `exactQualifiedTargets` to declaration/`surface` and relies on other lanes; spec keep rule still applies to the grouped result.
   - Evidence: `search-code-graph.ts` `exactQualifiedTargets` and `executeSymbols`; barrel test uses query `Change`, not a qualified spelling.

3. **“Exactly one Code Graph search call” vs SDK `otherMatches`**
   - Spec search behaviour / verify: CLI delegates exactly once to unified Code Graph search and does not combine category responses.
   - Code: CLI calls `runGraphSearch` once. When categories are a strict subset, SDK `runGraphSearch` calls `provider.search` a second time for `otherMatches`, reusing `filePattern`.
   - Possibility A: CLI spec is stricter than the later `otherMatches` requirement; the second call is SDK-owned and allowed.
   - Possibility B: CLI/SDK specs disagree on call count for filtered searches.
   - This tension predates the document `--file` work; the change relies on the second call so `otherMatches` inherit `filePattern`.

4. **`docs/cli/graph.md` search options omit some command flags**
   - Spec command signature lists `--exclude-path`, `--exclude-workspace`, and `--spec-content`.
   - `docs/cli/graph.md` search options table lists `--file`, `--snippet`, `--kind`, `--documents`, and the category flags, but not those three. `docs/cli/cli-reference.md` does list them.
   - Possibility A: docs drift. Possibility B: declaration-text requirement only names compact schema / `--file` / omission fields, so the missing rows are outside that requirement. Command signature itself does not require every flag in `graph.md`.

### Test Coverage

- CLI command tests in `packages/cli/test/commands/graph-search.spec.ts` cover default four-category delegation, `--files` vs `--file` forwarding, invalid kind, `--spec-content` text rejection, compact vs detailed omission keys, unique no-results token, compact `Excluded:` / detailed `Excluded from results:`, help schema and `--file` documents wording, `otherMatches` rendering, document JSON without `configRelativePath`, exit 3, and no `process.exit(0)`.
- Use-case tests cover LF/CRLF identity, lone CR, snippets, 512 page size, later-page ranking, wildcard/exact symbol `--file`, barrel surface keep, and document `--file`.
- Most CLI tests mock `provider.search`, so they prove forwarding and rendering, not live `--file` filtering.

### Missing Tests

- CLI or provider-level coverage that canonical, project-relative, and absolute `--file` forms select the same source file and constrain symbols (verify: “Exact file selector accepts every supported path form”).
- CLI coverage that `--file` actually drops out-of-selector documents and `otherMatches` document/symbol paths (SDK only asserts the secondary request still carries `filePattern`).
- CLI coverage that compact JSON/TOON MAY omit `omitted` when every count is zero and there is no `expandCommand`.
- Automated read of `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` for the declaration-text scenario (current `documentation-coverage.spec.ts` does not assert those search sentences).
- Wildcard project-relative `--file` for `--files` / `--symbols` (for example `packages/sdk/**` or `packages/code-graph/src/composition/*`).
- Qualified query plus barrel `--file` keep.

### Spec Dependency Chain

- `cli:entrypoint` — CLI conventions (exit codes, structured errors). This change also touched global error handling; those specs are outside this batch.
- `core:config` — graph configuration.
- `code-graph:composition` — provider search surface, exact selector rewrite, document `filePattern`.
- `code-graph:document-model` — document results and document path filter.
- `code-graph:graph-store` — indexed search, candidate pages, document `filePattern`.
- `cli:graph-cli-context` — lifecycle and selectors.
- `code-graph:resolve-symbol-reference` — canonical reference semantics.
- `sdk:run-graph-search` — SDK orchestration and path projection.

No contradiction found between this merged spec and the other four change specs in this batch on `--file`, lone CR, compact `omitted`, or document filtering. The remaining tension is CLI “one search call” vs SDK `otherMatches`.

### Summary counts

- requirements: 11
- implemented: 10
- partial: 1
- missing: 0
- discrepancies: 4
- missing tests: 6

---

## Spec: sdk:run-graph-search

Preview status: **no-op delta, showing original**.

### Requirements Summary

1. **runGraphSearch orchestration** — Accept the full search option set, open a transient provider or use a caller-owned one, forward options to `provider.search`, project canonical paths to `projectRelativePath`, return category-grouped results plus `omittedCounts`.
2. **Elimination of legacy path properties** — No `configRelativePath` or `displayPath`.
3. **Pure path projection** — Projection uses project/workspace configuration only; no graph store reads.
4. **No presenter formatting** — Structured data only.
5. **Explicit symbol summary with declarationText** — Flat hit summary includes `declarationText`; other contract fields stay hidden.
6. **Universal selector projection** — Deterministic `<projectRelativePath>:<kind>:<qualifiedIdentifier>` selectors without extra store queries.
7. **Cross-category secondary matches** — Strict category subset queries remaining categories with cap 5, deduplicates against primary symbol declaration lines, omits empty categories; unfiltered search leaves `otherMatches` unset.
8. **Limit and truncation metadata** — `meta.limit` and `meta.hasMore`.

### Implementation Status

| Requirement                                  | Status      | Evidence                                                                                                                                                                                                                                             |
| -------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| runGraphSearch orchestration                 | implemented | `packages/sdk/src/orchestration/run-graph-search.ts` maps `file`/`filePattern` and `snippet`/`includeSnippet`, forwards filters including `exactFile`, projects paths, returns grouped results. Transient vs caller-owned provider covered in tests. |
| Elimination of legacy path properties        | implemented | Projected file/document objects expose `path` and `projectRelativePath` only. Tests assert `'configRelativePath' in …` is false.                                                                                                                     |
| Pure path projection                         | implemented | `toProjectRelativePath(config, …)` uses config; no store reads in the projection helpers.                                                                                                                                                            |
| No presenter formatting                      | implemented | Returns structured arrays/counts; CLI owns ANSI/text layout.                                                                                                                                                                                         |
| Explicit symbol summary with declarationText | implemented | Hit projection copies `declarationText` and omits the other contract fields. Test covers leak absence.                                                                                                                                               |
| Universal selector projection                | implemented | `formatUniversalSelector` on groups and hits. Tests cover root and member selectors.                                                                                                                                                                 |
| Cross-category secondary matches             | implemented | Second `provider.search` with remaining categories, limit 5, declaration-line dedup, omit empty. Secondary call reuses `searchInput`, including `filePattern`.                                                                                       |
| Limit and truncation metadata                | implemented | `meta: { limit, hasMore }`. Test asserts `hasMore` when a category hits the limit.                                                                                                                                                                   |

The no-op is consistent with current code: `file` / `filePattern` already flow into `provider.search`, and `otherMatches` inherit that filter after document search honours it.

### Discrepancies

None found against the merged SDK requirements. Document `--file` behaviour is owned by Code Graph; the SDK forwards the selector and therefore inherits store/use-case filtering.

### Test Coverage

`packages/sdk/test/orchestration/run-graph-search.spec.ts` covers path projection, transient/caller-owned provider, option forwarding, aliases, snippet retention, file-match payload, `declarationText`, selectors, `otherMatches` cap/dedup, secondary `filePattern`, unfiltered `otherMatches` omission, and `meta.hasMore`.

### Missing Tests

- Explicit assertion that result objects do not contain `displayPath` (verify scenario exists; tests check `configRelativePath` only).
- Assertion that path/selector projection issues no graph store reads.
- `specContent` forwarding is not named in the SDK test list inspected here.

### Spec Dependency Chain

- `sdk:host-context`
- `sdk:with-open-graph-provider`
- `core:config`
- `code-graph:composition`
- `code-graph:document-model`

SDK forwarding of `filePattern` is consistent with composition, graph-store, document-model, and CLI `--file` requirements.

### Summary counts

- requirements: 8
- implemented: 8
- partial: 0
- missing: 0
- discrepancies: 0
- missing tests: 3

---

## Spec: code-graph:graph-store

Preview status: **merged**.

### Requirements Summary

The merged spec defines the abstract `GraphStore` port and 32 requirements covering persistence, lifecycle, query/search, source-content candidates, document `filePattern`, reference/coverage, bulk indexing, and freshness. Change-touched contracts in this audit:

- **Search with primary-identity prioritization** — `searchDocuments` honours `filePattern` against canonical path and `projectRelativePath`; all filters apply before the result limit.
- **Source-content search candidates** — bounded page size independent of caller category limit; SQLite clamps to 512; candidate query carries no snippet preference.

Unchanged requirements remain in scope because this batch audits the full merged change specs.

### Implementation Status

| Requirement                                       | Status      | Evidence                                                                                                                                                                                                    |
| ------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphStore port                                   | implemented | Abstract class in `packages/code-graph/src/domain/ports/graph-store.ts` with `storagePath`.                                                                                                                 |
| Minimum graph semantics                           | implemented | File/symbol/spec/document nodes, relation families, content and category persistence. Contract suite round-trips these.                                                                                     |
| Connection lifecycle                              | implemented | Explicit `open()` / idempotent `close()`; recoverable open errors.                                                                                                                                          |
| Store recreation                                  | implemented | Closed-only `recreate()`; `clear()` preserves generation.                                                                                                                                                   |
| Complete logical clear                            | implemented | Contract “Clear removes every prior indexing authority”.                                                                                                                                                    |
| Storage generation tracking                       | implemented | Generation marker rotated by recreate.                                                                                                                                                                      |
| Atomic file-level upsert                          | implemented | `upsertFile` transactional replace.                                                                                                                                                                         |
| Additive relation insertion                       | implemented | `addRelations`.                                                                                                                                                                                             |
| File removal                                      | implemented | `removeFile` atomic cleanup.                                                                                                                                                                                |
| Query methods                                     | implemented | Listed getters, `findSymbols`, `findFilesByProjectRelativePath`.                                                                                                                                            |
| Filtered impact query contract                    | implemented | Store-level impact predicates; SQLite/worker coverage in store tests.                                                                                                                                       |
| Batched symbol traversal reads                    | implemented | `getSymbolsByIds` and incoming/outgoing batches.                                                                                                                                                            |
| Exact batch node retrieval                        | implemented | `getFilesByPaths` / `getDocumentsByPaths` / `getSpecsByIds`.                                                                                                                                                |
| Metadata-only and lightweight summary queries     | implemented | Summary APIs omit content.                                                                                                                                                                                  |
| Graph statistics                                  | implemented | `getStatistics` fields including fingerprint.                                                                                                                                                               |
| Spec upsert and removal                           | implemented | `upsertSpec` / `removeSpec`.                                                                                                                                                                                |
| Search with primary-identity prioritization       | implemented | Identity ranking retained. SQLite and in-memory `searchDocuments` apply `filePattern` to `path` or `projectRelativePath` before `limit`. Port JSDoc now lists `filePattern` on `searchDocuments`.           |
| Bulk operations                                   | implemented | `clear`, `getAllFiles`, `getAllSpecs`.                                                                                                                                                                      |
| Reference and coverage persistence                | implemented | Structured identity lookups; contract coverage.                                                                                                                                                             |
| Logical and declaration batch lookup boundary     | implemented | Batch declaration/logical mapping.                                                                                                                                                                          |
| Member-semantics persistence                      | implemented | Equality lookups; qualified-name equality.                                                                                                                                                                  |
| Logical-symbol coverage endpoints                 | implemented | `COVERS_SYMBOL` targets logical IDs.                                                                                                                                                                        |
| Batched logical coverage lookup                   | implemented | Batch reverse coverage.                                                                                                                                                                                     |
| Source-content search candidates                  | implemented | `SourceContentCandidateQuery` has page `limit`, cursor, path/workspace/exclusion filters, and no snippet field. SQLite `searchSourceCandidates` uses `Math.min(query.limit, 512)` and returns `nextCursor`. |
| Incompatible store handling                       | implemented | Incompatible schema rejects ordinary reads.                                                                                                                                                                 |
| Indexed-input freshness persistence               | implemented | Observation records and stale latches.                                                                                                                                                                      |
| Single-session bulk indexing                      | implemented | Bulk session commit and index rebuild.                                                                                                                                                                      |
| Symbol contract and file description persistence  | implemented | Contract fields round-trip; `findSymbols({ filePath })` order.                                                                                                                                              |
| Incoming symbol dependencies query                | implemented | `getIncomingSymbolDependencies`.                                                                                                                                                                            |
| Contract-aware symbol search                      | implemented | Declaration/supplement FTS; name ranks ahead of signature-only hits.                                                                                                                                        |
| Shared semantic reference reader                  | implemented | Shared reader contract tests.                                                                                                                                                                               |
| Atomic scoped implementation coverage replacement | implemented | Scoped coverage replacement contract tests.                                                                                                                                                                 |

Change-related store facts verified in source: document `filePattern` before limit; candidate page clamp 512; candidate query has no snippet preference.

### Discrepancies

1. **Source-content `filePattern` dialect and path identity differ from document/symbol filters**
   - Spec: `SearchOptions.filePattern` filters symbols and documents by file path glob (`*` wildcards, case-insensitive), applied before limit. Source-content candidate input carries path filters. Document search SHALL honour `filePattern` against canonical path and `projectRelativePath`.
   - Code: SQLite `searchSymbols` and `searchDocuments` use an anchored case-insensitive regex (`*` → `.*`) and, for documents, test both path forms. SQLite `searchSourceCandidates` uses `GLOB` on canonical `f.path` only. In-memory source candidates likewise test `file.path` only. GLOB also treats `?` as a single-character wildcard; the regex dialect does not.
   - Possibility A: implementation bug; source-content filters should use the same glob and path identities as document search.
   - Possibility B: source-content candidate filters were specified as store path filters without requiring `projectRelativePath`; exact CLI selectors are rewritten to canonical paths before they reach the store, so only unre-written wildcards are affected.
   - Evidence: `sqlite-graph-database.ts` `searchSymbols` ~1976, `searchDocuments` ~2243, `searchSourceCandidates` ~2293; `in-memory-graph-store.ts` `searchSourceContentCandidates`.

2. **`searchDocuments` JSDoc vs “no post-query filtering”**
   - Port comment: filters are applied before LIMIT, “no post-query filtering needed.”
   - SQLite loads ranked document rows, then filters workspace/excludes/`filePattern` in TypeScript, then slices to the limit. Observable “filter before limit” holds. Spec does not require SQL-side filtering for documents (unlike filtered impact).
   - Possibility A: comment overclaims. Possibility B: acceptable because the spec only requires filter-before-limit, not physical SQL predicates.
   - This is a comment/implementation mismatch, not a failed observable search contract.

Unchanged graph-store requirements were checked against the port, SQLite adapter, and the shared `graphStoreContractTests` suite run by both in-memory and SQLite stores. No additional change-caused contradiction was found in those contracts.

### Test Coverage

- `packages/code-graph/test/domain/ports/graph-store.contract.ts` includes `honours document filePattern before the result limit` and is executed for in-memory and SQLite stores.
- `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts` repeats the document `filePattern` case and clamps a 513-limit candidate request to 512 with `nextCursor`.
- Existing contract/SQLite tests cover identity ranking, snippets, filters-before-limit for symbols, candidate bounds, and the broader store port.

### Missing Tests

- Source-content candidate `filePattern` using a project-relative wildcard (documents have this coverage; source candidates do not).
- Explicit assertion that SQLite/in-memory source-content `filePattern` is case-insensitive and `*`-based in the same dialect as `searchDocuments`.
- Short-query bounded fallback is specified; this audit did not find a dedicated change test for the one- or two-character path (pre-existing coverage may exist outside the files inspected).

### Spec Dependency Chain

- `code-graph:symbol-model`
- `default:_global/architecture`
- `code-graph:staleness-detection`
- `code-graph:document-model`

Document-model now requires document search to honour `filePattern`; the store spec’s `searchDocuments` honouring rule matches that. Composition unified search forwards `filePattern` into the store.

### Summary counts

- requirements: 32
- implemented: 31
- partial: 1
- missing: 0
- discrepancies: 2
- missing tests: 3

Partial: **Source-content search candidates** — page size, clamp, cursor, and no-snippet contract are implemented; path-filter identity/dialect for source candidates is weaker than document `filePattern`.

---

## Spec: code-graph:composition

Preview status: **merged**.

### Requirements Summary

The merged spec defines the provider facade, factory, package exports, lifecycle, host use cases, reference/impact surfaces, and:

- **Code Graph-orchestrated search surface** — one multi-category search; shared filters include `filePattern` for symbols, source files, and documents; exact selectors normalize to one graph file or one document when unique; wildcards remain patterns; application use case owns expansion, suppression, ranking, grouping, and limits.

### Implementation Status

| Requirement                              | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CodeGraphProvider facade                 | implemented | `CodeGraphProviderImpl` delegates query/index/lifecycle operations.                                                                                                                                                                                                                                                                                            |
| Pass 1 chunk analyzer wiring             | implemented | Default child-process analyzer; internals stay off the public barrel.                                                                                                                                                                                                                                                                                          |
| Filtered-impact provider surface         | implemented | Facade forwards typed impact filters.                                                                                                                                                                                                                                                                                                                          |
| Factory function                         | implemented | `createCodeGraphProvider` registry, sqlite default, collision/unknown-id errors.                                                                                                                                                                                                                                                                               |
| Package exports                          | implemented | Public barrel exports unified search types (`SearchCodeGraphInput`/`Result`, `SourceContentMatch`, …) and keeps backend candidate helpers internal.                                                                                                                                                                                                            |
| Public and internal entry points         | implemented | `"."` and `"./internal"` exports.                                                                                                                                                                                                                                                                                                                              |
| Lifecycle management                     | implemented | Explicit open/close; methods before open fail.                                                                                                                                                                                                                                                                                                                 |
| Dependency on @specd/core                | implemented | Runtime dependency and `SpecdConfig` factory input.                                                                                                                                                                                                                                                                                                            |
| Host use cases                           | implemented | Health/index/coverage factories exported.                                                                                                                                                                                                                                                                                                                      |
| Symbol-reference provider surface        | implemented | Resolver delegation and typed selector errors.                                                                                                                                                                                                                                                                                                                 |
| Resolution-aware impact provider surface | implemented | Discriminated resolution passed through.                                                                                                                                                                                                                                                                                                                       |
| Adapter-backed reference normalization   | implemented | Shared adapter registry.                                                                                                                                                                                                                                                                                                                                       |
| Code Graph-orchestrated search surface   | partial     | `provider.search` is the unified entry. Unique exact file selectors rewrite to canonical path and set `exactFile: true`. Unique exact document selectors rewrite to canonical path without `exactFile`. Wildcards skip rewrite. Document `filePattern` is honoured downstream. Wildcard project-relative selectors are not normalized to canonical identities. |

### Discrepancies

1. **Exact vs wildcard selector normalization**
   - Spec: normalize an exact file filter from canonical, config/project-relative, or absolute form to one graph file or one document when unique; wildcard filters remain patterns. Shared filters include `filePattern` for symbols, source files, and documents.
   - Code: unique exact rewrite works for files and documents (`resolveFileSelector` looks up canonical identity, then project-relative files and documents, including absolute-to-project-relative conversion when `projectRoot` is set). Wildcards remain patterns and are matched downstream against canonical paths for files/symbols.
   - Verify: “canonical, config-relative, and absolute selectors identify one source file or one document” and “wildcard search keeps its pattern and per-file cap.”
   - Possibility A: composition meets the written exact-selector rule; wildcard project-relative matching is a downstream store/use-case issue.
   - Possibility B: “shared filters include filePattern for symbols, source files, and documents” plus CLI exact/wildcard wording implies project-relative wildcards should still constrain those categories.
   - Evidence: `code-graph-provider.ts` `search`; `resolve-graph-selector.ts` `resolveFileSelector` / `resolveDirectPath`; provider tests for config-relative file exact search and project-relative document rewrite.

2. **Document exact-selector tests cover only the project-relative form**
   - Not an implementation discrepancy by itself; recorded under missing tests. Canonical document identity `root:docs/cli/search.md` would resolve via `getDocument`. Absolute form depends on `projectRoot` being present on the provider.

### Test Coverage

- `packages/code-graph/test/composition/code-graph-provider.spec.ts`: config-relative exact file search keeps every occurrence; unique project-relative document selector rewrites to canonical path and leaves `exactFile` unset.
- Use-case and CLI tests cover unified search ownership and CLI single `runGraphSearch` delegation.
- Broader composition tests cover factory, lifecycle, exports, impact, and resolution surfaces.

### Missing Tests

- Exact document selector in canonical and absolute forms (verify lists all three forms for file or document).
- Exact source-file selector in canonical and absolute forms at the provider (config-relative file form is tested).
- Unified search with a project-relative wildcard `filePattern` against documents and source files.
- Ambiguous selector that matches both a file and a document should keep pattern semantics (design edge case; no test found).

### Spec Dependency Chain

- `code-graph:symbol-model`
- `code-graph:graph-store`
- `code-graph:indexer`
- `code-graph:traversal`
- `default:_global/architecture`
- `code-graph:get-graph-health`
- `code-graph:index-project-graph`
- `code-graph:get-spec-coverage`
- `code-graph:get-change-spec-coverage`
- `code-graph:resolve-symbol-reference`
- `code-graph:isolated-index-worker`

Search-surface wording is consistent with graph-store document `filePattern` and document-model search category. Wildcard path identity remains the open cross-spec question.

### Summary counts

- requirements: 13
- implemented: 12
- partial: 1
- missing: 0
- discrepancies: 1
- missing tests: 4

---

## Spec: code-graph:document-model

Preview status: **merged**.

### Requirements Summary

1. **DocumentNode properties** — `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`.
2. **Reserved root namespace** — `root:<project-relative-path>` for project-global includePaths not owned by a workspace.
3. **Textual classification fallback** — adapter-less textual files become documents; binary files skipped; filesystem-backed spec roots excluded; workspace-owned files are not duplicated as `root:` documents.
4. **Search category** — documents are a first-class search category; unified search `filePattern` keeps documents whose canonical `path` or `projectRelativePath` matches; wildcards stay case-insensitive; exact selectors accept canonical, config/project-relative, and absolute forms.

Constraints: documents produce no symbols/structural code relations by default; document `path` must not collide with a `FileNode` path in the same workspace; `root` is reserved; workspace `codeRoot` files are not also `root:` documents.

### Implementation Status

| Requirement                     | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties         | implemented | `packages/code-graph/src/domain/value-objects/document-node.ts` requires those fields; `createDocumentNode` normalizes paths.                                                                                                                                                                                                                               |
| Reserved root namespace         | implemented | Indexing assigns `root:` identities for global includePaths.                                                                                                                                                                                                                                                                                                |
| Textual classification fallback | implemented | Indexer classifies adapter-less text as documents, skips binary, excludes spec roots. `workspace-indexing.spec.ts` asserts spec-root files are not documents and workspace-owned docs are not duplicated as `root:`.                                                                                                                                        |
| Search category                 | implemented | `--documents` / `categories: ['documents']` is a first-class lane. `SearchCodeGraph.execute` forwards `filePattern` to `searchDocuments` and keeps hits whose `path` or `projectRelativePath` matches. SQLite/in-memory stores filter before limit. Provider rewrites a unique exact document selector to canonical path. Wildcard `docs/cli/*` is covered. |

### Discrepancies

1. **Exact document selector forms vs test/provider coverage**
   - Spec: an exact selector SHALL accept canonical, config/project-relative, and absolute path forms.
   - Code: unique exact rewrite uses `resolveFileSelector`, which accepts canonical `getDocument`, project-relative lookup, and absolute paths when `projectRoot` is set. The provider test uses only `docs/cli/search.md`.
   - Possibility A: implementation is complete; tests are incomplete.
   - Possibility B: absolute rewrite fails when the provider was constructed without `projectRoot` (legacy `storagePath` factory). Composition allows that legacy path; search callers from CLI normally have project config.
   - Evidence: provider `search` rewrite; `resolveFileSelector`; provider test at `code-graph-provider.spec.ts`.

No implementation contradiction found for document `filePattern` matching `path` or `projectRelativePath`. Document search is the category that already honours project-relative wildcards.

### Test Coverage

- Document node path normalization: `document-node.spec.ts`.
- Spec-root exclusion and workspace vs `root:` duplication: `workspace-indexing.spec.ts`.
- Document `filePattern`: use-case test, store contract, SQLite store test.
- Unique exact document rewrite: provider test.
- Document search ranking/snippets: existing store/search tests.

### Missing Tests

- Exact document selector in canonical and absolute forms.
- Case-insensitive document wildcard beyond the `docs/cli/*` fixture (requirement says wildcards retain case-insensitive semantics).
- Binary skip and “text file with no adapter becomes a DocumentNode” are specified in verify; this audit relied on existing indexer tests and did not re-read every binary fixture.

### Spec Dependency Chain

- `code-graph:symbol-model`
- `code-graph:graph-store`
- `core:config`

Document-model search-category wording matches graph-store `searchDocuments` `filePattern` and composition unified search filters. CLI `--file` document filtering depends on this requirement.

### Summary counts

- requirements: 4
- implemented: 4
- partial: 0
- missing: 0
- discrepancies: 1
- missing tests: 3

---

## Batch totals

| Spec                      | Requirements | Implemented | Partial | Missing | Discrepancies | Missing tests |
| ------------------------- | -----------: | ----------: | ------: | ------: | ------------: | ------------: |
| cli:graph-search          |           11 |          10 |       1 |       0 |             4 |             6 |
| sdk:run-graph-search      |            8 |           8 |       0 |       0 |             0 |             3 |
| code-graph:graph-store    |           32 |          31 |       1 |       0 |             2 |             3 |
| code-graph:composition    |           13 |          12 |       1 |       0 |             1 |             4 |
| code-graph:document-model |            4 |           4 |       0 |       0 |             1 |             3 |
| **Total**                 |       **68** |      **65** |   **3** |   **0** |         **8** |        **19** |

Highest-priority follow-up: decide whether wildcard `--file` must match project-relative paths for symbols and source files, then align store candidate filters, use-case matchers, docs examples, and tests. Exact unique selectors already rewrite to canonical identities.
