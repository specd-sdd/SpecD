# Specs compliance report

- **Mode:** change
- **Change:** `graph-search-file-source-perf`
- **Timestamp:** `20261223-120411`
- **Report dir:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf/reports/20261223-120411`
- **Graph:** `state: current`, `stale: false`, `contentFresh: true`, `lastIndexedAt: 2026-12-23T10:54:51.744Z`
- **Change specs:** `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `cli:graph-cli-context`, `cli:entrypoint`
- **Direct dependencies:** `cli:host-context`, `sdk:host-context`, `sdk:with-open-graph-provider`, `sdk:composition`, `code-graph:resolve-symbol-reference`, `code-graph:symbol-model`, `code-graph:staleness-detection`, `code-graph:indexer`, `code-graph:traversal`, `code-graph:get-graph-health`, `code-graph:index-project-graph`, `code-graph:get-spec-coverage`, `code-graph:get-change-spec-coverage`, `code-graph:isolated-index-worker`, `core:vcs-adapter-port`, `core:spec-id-format`, `core:composition`
- **Project-wide specs:** `default:_global/*` except `default:_global/commits`

## Coordinator notes

Scenario verification for this change passed. The audit below is independent of that result.

Coordinator corrections and live checks after reading the partials:

1. **Project-relative wildcard `--file` is a confirmed live gap.** Merged `cli:graph-search` says `--file` applies to symbol, source-file, and document categories, and wildcards retain case-insensitive pattern semantics. Exact selectors already accept project-relative forms. Live `graph search "implementation review" --files --file "packages/sdk/**"` returned no file hits, while the same query without `--file` returned `packages/sdk/src/orchestration/build-implementation-review.ts`, and `--file "sdk:src/**"` returned SDK files. Live `graph search "create" --symbols --file "packages/code-graph/src/composition/*"` returned no symbols, while `--file "code-graph:src/composition/*"` returned composition symbols. Document search already matches `projectRelativePath`: `--documents --file "docs/cli/*"` returned `docs/cli/*` documents. `docs/cli/cli-reference.md` still shows `specd graph search "implementation review" --files --file "packages/sdk/**" --snippet`. SQLite `searchSourceCandidates` matches `GLOB` on canonical `f.path` only. Application `matchesSearchFilePattern` and in-memory source candidates also test canonical paths only. Document search tests both path forms. This is the highest-priority change-owned implementation gap.

2. **Exact unique selectors still work.** Unique file and document rewrite remains in place. Canonical wildcards such as `*/composition/*` and `code-graph:src/composition/*` still constrain symbols.

3. **Barrel `--file` keep for unqualified `GetConfig` with `--file packages/core/src/index.ts` still returns `GetConfig`.** The qualified-query barrel concern from the change-spec auditor was not reproduced with `GetConfig.execute`, which is not a stored qualified spelling. The `exactQualifiedTargets` keep rule still checks declaration path or `target.surface`, not a distinct public-binding surface.

4. **Remaining search validations still emit `CLI_ERROR`.** Live `--limit 0 --format json` and `--category unknown --format json` returned structured stdout with code `CLI_ERROR`. `--kind` and missing config now preserve typed codes. This is a leftover search-path gap against `cli:entrypoint` typed-error wording.

5. **`graph impact --help` and `graph hotspots --help` still use the parenthetical schema header.** `graph search --help` uses the exact `JSON/TOON output schema:` header. Sibling-command help is outside the search command but inside the no-op `cli:entrypoint` contract.

6. **`docs/code-graph/services.md` `storageRoot` example** is `/absolute/path/to/.specd/config/graph`. The isolated-index API storage root is `configPath` (`.specd/config`); SQLite then joins `graph`.

7. **Lone CR vs `_global/cross-platform` remains recorded.** The user already decided lone CR stays inside the line for this change. Implementation, tests, and docs match merged `cli:graph-search`. This is not scored as a newly introduced implementation bug.

8. **`formatFromArgv` prefers the last `json` or `toon` value** so `--format json --format invalid` still emits structured `INVALID_FORMAT`. That matches the `cli:entrypoint` structured-error scenario and the live smoke check.

9. Pre-existing / sibling findings kept as observations unless they affect this change's named contracts: impact/hotspots help headers, sibling graph commands rewrapping typed errors, `graph index` isolated-worker wording, `config show` / `guide-sdk` `loadConfig`, Given/When/Then naming outside code-graph, SDK unused-provider `vi.fn()` mocks, symbol-model File node vocabulary omitting `content`/`category`.

## Aggregate counts from partials

| Batch            | Specs | Requirements / reviewed | Implemented / satisfied | Partial |          Discrepancies | Missing tests |
| ---------------- | ----: | ----------------------: | ----------------------: | ------: | ---------------------: | ------------: |
| Change specs     |     5 |                      68 |                      65 |       3 |                      8 |            19 |
| CLI/SDK deps     |     6 |                      41 |                      34 |       7 | 9 hard + 1 observation |            19 |
| Code-graph deps  |    10 |      52 change-relevant |                      51 |       1 |                      1 |             2 |
| Globals / config |    11 |                     140 |                     115 |      11 |                     11 |            13 |

Highest-priority open items after coordinator review:

1. Project-relative wildcard `--file` does not match symbols or source files; documents already match `projectRelativePath`. The documented `--files --file "packages/sdk/**"` example currently returns no file hits.
2. Source-content candidate filters use a different glob dialect and path identity than document/symbol filters.
3. Remaining `graph search` validations (`--limit`, `--category`, `--config`+`--path`, `--spec-content` with text) still emit `CLI_ERROR`.
4. `docs/code-graph/services.md` `storageRoot` example names the persistence directory rather than `configPath`.
5. Lone CR vs `_global/cross-platform` (user already chose keep).
6. Missing tests for project-relative wildcards, exact selector forms, empty compact `omitted`, and docs assertions.
7. Pre-existing entrypoint gaps: impact/hotspots help headers, excess-args structured stdout, typed-error debug stacks.

## Detailed Findings

The complete contents of every `_partial-*.md` file follow verbatim.

---

# \_partial-change-specs.md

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

---

# \_partial-cli-sdk-deps.md

# Partial compliance audit: CLI / SDK dependency specs

- Change: `graph-search-file-source-perf`
- Change state: `verifying`
- Scope of this partial:
  - Change-owned (loaded via `changes spec-preview`): `cli:entrypoint` (no-op delta; existing structured-error contract still audited), `cli:graph-cli-context`
  - Dependencies (loaded via `specs show`): `sdk:host-context`, `sdk:with-open-graph-provider`, `cli:host-context`, `sdk:composition`
  - Skipped by instruction: `sdk:run-graph-search`
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-23T10:54:51.744Z`, `currentRef: f0a04e4ad`
- Method: `node packages/cli/dist/index.js` for `changes spec-preview`, `specs show`, `graph search`, `graph impact`, `graph stats`; targeted source/test reads after graph lookup; live CLI invocations against `packages/cli/dist/index.js`
- Audit stance: neither spec nor code is assumed correct. Both sides of each discrepancy are recorded.

## Requested verification facts

| Fact                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Process-level `handleError` receives format from argv                          | **Satisfied.** `packages/cli/src/index.ts` `formatFromArgv` prefers the last `json` or `toon` value, then last `--format`. `parseAsync(...).catch` calls `handleError(err, formatFromArgv(process.argv))`. Dist build contains the same helper.                                                                                                                               |
| `--format json` plus `--format invalid` emits structured `INVALID_FORMAT` JSON | **Satisfied.** Live `graph search kernel --format json --format invalid` → exit 1, stdout `{"result":"error","code":"INVALID_FORMAT",...}`, stderr `error: invalid format 'invalid'...`, no stack. Same for `--format toon --format invalid` (TOON structured stdout). `--format invalid` alone → exit 1, empty stdout. Covered by `handle-error.spec.ts` process-level test. |
| `withProvider` host-context construction failures are format-aware             | **Satisfied in implementation and unit test.** `withProvider` builds `SdkHostContext` inside `try` and routes every catch through `handleError(err, format)`. `graph-cli-context.spec.ts` asserts JSON stdout and that `withOpenGraphProvider` is not called. TOON path is untested. Structured stdout still requires a `SpecdError`-like throw.                              |
| Graph search preserves typed `SpecdError` codes                                | **Satisfied for `--kind` and configured-context failures.** Live `--kind unknownKind --format json` → `CLI_VALIDATION_ERROR`. Live missing `--config` → `CONFIG_VALIDATION_ERROR`. Remaining search validations still emit `CLI_ERROR` (`--limit`, `--category`, `--config`+`--path`, `--spec-content` with text).                                                            |
| No `process.exit(0)` in graph search                                           | **Satisfied.** `search.ts` and `with-provider.ts` contain no `process.exit`. Success returns after SDK close. Search test asserts `process.exit` is not called with `0`. Live search exited 0. `graph index` still calls `process.exit(0)` after success; that command is outside the search path and outside `withProvider`.                                                 |
| Help schema header exactly `JSON/TOON output schema:`                          | **Satisfied for `graph search`.** Live help and `search.ts` use that exact header; search tests reject the old parenthetical header. **Not satisfied globally:** live `graph impact --help` and `graph hotspots --help` still start with `JSON/TOON output schema (compact default; pass --detailed for full SDK payload):`.                                                  |

---

## Spec: cli:entrypoint

Change delta: `op: no-op`. Original spec and verify scenarios remain the contract.

### Requirements Summary

Global CLI contract:

| Requirement                          | Intent                                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | Walk up from CWD to git/fs root for `specd.yaml`; missing config → exit 1 + stderr `error:`                             |
| Config flag override                 | Root `--config`, local subcommand `--config`, `preAction` propagation, last-value-wins                                  |
| Output conventions                   | Success on stdout; errors/warnings/diagnostics on stderr                                                                |
| Exit codes                           | 0 success, 1 user/domain, 2 hook, 3 system; no other codes                                                              |
| Error message format                 | Exit 1: `error:`; exit 3: `fatal:`; stack only when logger debug is enabled                                             |
| Output format flag                   | Every command `--format text\|json\|toon`, default `text`; errors always plain on stderr                                |
| Structured error output              | Typed `SpecdError` / `SpecdCliError`; json/toon also emit structured stdout; generic `Error` eliminated from validation |
| JSON/TOON output schema in help      | Header exactly `\nJSON/TOON output schema:`; TypeScript-style shape, one property per line                              |
| Host package SDK dependency boundary | `@specd/cli` and `@specd/mcp` depend on `@specd/sdk` only among platform packages                                       |
| Banner version labels                | Root banner shows cli / sdk / core / graph versions via SDK re-exports                                                  |
| Excess arguments rejected            | Leaf commands reject extra positionals with exit 1                                                                      |
| Banner in help                       | Root `--help` only                                                                                                      |
| Auto-show dashboard                  | Bare `specd` / `specd --config` runs dashboard when config exists                                                       |
| Top-level init alias                 | `specd init` delegates to `project init`                                                                                |
| Terminal-aware table rendering       | `renderTable` / `fitColumnsToTerminal` adapt to terminal width                                                          |
| Decoupled program instantiation      | `createProgram()` without process execution                                                                             |
| Guide SDK command registration       | Top-level `guide-sdk`, sibling of `guide`                                                                               |

Constraints that interact with this change: `--format` never affects stderr; json/toon errors go to both stderr (plain) and stdout (structured).

### Implementation Status

| Requirement                          | Status                                                          | Evidence                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | Satisfied                                                       | Live `graph search kernel --symbols --limit 1` succeeded from project CWD. Live `changes list` from `/tmp` exited 1 with `error: Config validation failed in '/private/tmp': no specd.yaml found (searched up to VCS root)`. Graph bootstrap is a command-family specialization owned by `cli:graph-cli-context` / `core:config`. |
| Config flag override                 | Satisfied                                                       | `program.ts` root `--config` + `preAction` copies `program.opts().config`. Live `--config /nonexistent/specd.yaml graph search ... --format json` exited 1 with `CONFIG_VALIDATION_ERROR`. `entrypoint.spec.ts` covers global/local/last-wins propagation.                                                                        |
| Output conventions                   | Satisfied with json/toon exception required by later constraint | Live search success wrote stdout and left stderr empty. Domain errors wrote `error:` to stderr. Json/toon failures also wrote structured stdout, matching the structured-error constraint.                                                                                                                                        |
| Exit codes                           | Satisfied on audited paths                                      | Live success → 0. Live validation/config/excess-args → 1. Search tests assert exit 3 for provider open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`. `handleError` maps those codes to 3. Hook failures map to 2.                                                                                                                |
| Error message format                 | Partial                                                         | Exit-1 failures used a single `error:` line. `cliError` uses `fatal:` when `exitCode === 3`. Generic `Error` prints a stack only when `Logger.isLevelEnabled('debug')`. Typed `SpecdError` reporting never prints a stack (see D4).                                                                                               |
| Output format flag                   | Satisfied                                                       | Search help lists `--format <fmt>` default `"text"` last before `-h`. Live `--format json` produced parseable JSON. Live default text produced human-readable output.                                                                                                                                                             |
| Structured error output              | Partial                                                         | Process-level format recovery works. Search preserves `INVALID_FORMAT`, `CLI_VALIDATION_ERROR`, `CONFIG_VALIDATION_ERROR`. Several remaining validation paths still call `cliError` with default `CLI_ERROR`. Commander excess-argument failures emit stderr only even with `--format json`.                                      |
| JSON/TOON output schema in help      | Partial                                                         | `graph search --help` uses the exact header and one property per line. `graph stats`, `graph why`, `changes list` also use the exact header. `graph impact` and `graph hotspots` still use a parenthetical header. Impact compact schema is inline rather than one property per line.                                             |
| Host package SDK dependency boundary | Satisfied                                                       | `packages/cli/package.json` lists `@specd/sdk` and does not list `@specd/core` or `@specd/code-graph`. `packages/mcp/package.json` lists only `@specd/sdk`. CLI `src/` has no `from '@specd/core'` / `from '@specd/code-graph'`.                                                                                                  |
| Banner version labels                | Satisfied                                                       | Live `specd --help` showed `cli  v0.2.0`, `sdk   v0.1.0`, `core  v0.2.0`, `graph v0.3.0`. `program.ts` passes SDK-reexported versions into `renderBanner`.                                                                                                                                                                        |
| Excess arguments rejected            | Satisfied for exit/stderr; structured stdout missing            | Search uses `.allowExcessArguments(false)`. Live `graph search kernel extra --format json` exited 1 with `error: too many arguments for 'search'...` and empty stdout.                                                                                                                                                            |
| Banner in help                       | Satisfied                                                       | Live root help contains the ASCII banner. Live `graph search --help` does not.                                                                                                                                                                                                                                                    |
| Auto-show dashboard                  | Satisfied                                                       | `program.action` dispatches `project dashboard` when config exists. Live `project dashboard --format json` exited 0 with project JSON.                                                                                                                                                                                            |
| Top-level init alias                 | Satisfied                                                       | `program.ts` registers `registerProjectInit(program)`. `entrypoint.spec.ts` asserts `init` appears in root help.                                                                                                                                                                                                                  |
| Terminal-aware table rendering       | Satisfied                                                       | `packages/cli/src/helpers/table.ts` implements right-to-left reduction, min width, wrap/truncate. `table.spec.ts` covers constrained and unconstrained cases.                                                                                                                                                                     |
| Decoupled program instantiation      | Satisfied                                                       | `createProgram()` builds the Commander tree. `index.ts` parses only after factory return. `documentation-coverage.spec.ts` introspects `createProgram()` without parsing argv.                                                                                                                                                    |
| Guide SDK command registration       | Satisfied at registration/help                                  | `program.ts` registers `guide-sdk` as a top-level sibling of `guide` with a lazy `@specd/guide/sdk` import. Live/help coverage exists in `guide-sdk.spec.ts`. Config bootstrap for that command uses `loadConfig` (see `cli:host-context`).                                                                                       |

### Discrepancies

Neither spec nor code is assumed correct.

#### D1. Help schema header is not exact on every json/toon command

- **Spec:** schema block MUST start with header line `\nJSON/TOON output schema:`.
- **Code / live:** `graph search`, `graph stats`, `graph why`, and most other commands use that exact header. Live `graph impact --help` and `graph hotspots --help` start with `JSON/TOON output schema (compact default; pass --detailed for full SDK payload):`. Impact also documents compact shapes inline (`{ status: "resolved", ... }`) rather than one property per line.
- **If the spec is right:** impact/hotspots help must use the exact header and the required type layout.
- **If the code is right:** the parenthetical is useful compact-vs-detailed guidance, and the entrypoint header rule should allow a documented suffix. Search already moved the compact/detailed note below the schema block.

#### D2. Excess-argument failures with `--format json` omit structured stdout

- **Spec constraint:** when `--format` is `json` or `toon`, errors are written to stderr (plain) and stdout (structured). Verify: extra positional → exit 1 and usage error on stderr.
- **Live:** `graph search kernel extra --format json` and `graph stats extra --format json` exited 1, stderr usage error, **empty stdout**. Commander handles excess args itself; process-level `handleError` never sees a `SpecdError`.
- **If the spec is right:** Commander usage errors need a format-aware structured path, or `exitOverride` plus `handleError`.
- **If the code is right:** Commander usage errors are outside the typed-error contract; the verify scenario only requires stderr. The structured-error constraint would then apply only to `SpecdError` paths.

#### D3. Some CLI validations still emit umbrella `CLI_ERROR`

- **Spec:** all user-facing validation/format/configuration errors SHALL use typed error classes so `handleError` can emit structured JSON/TOON. `SpecdCliError` is the CLI base.
- **Live / code:** search now preserves `CLI_VALIDATION_ERROR` for `--kind` and `CONFIG_VALIDATION_ERROR` for missing config. Remaining search checks still call `cliError(...)` with default `CLI_ERROR`: `--limit 0`, `--category unknown`, `--config`+`--path`, `--spec-content` with text. `parseFileCategories` calls `cliError` directly. Sibling graph commands still rewrap typed `--kind` / context errors as `CLI_ERROR` (`hotspots`, `impact`, `stats`).
- **If the spec is right:** those paths should throw/forward `CliValidationError` or the original `SpecdError` so codes stay specific.
- **If the code is right:** structured stdout is still present for json/toon, and `CLI_ERROR` is an acceptable CLI umbrella. Only the `INVALID_FORMAT` scenario names a required code.

#### D4. Typed `SpecdError` debug reporting never includes a stack

- **Spec verify:** GIVEN a `SpecdError` AND logger level `debug`, WHEN the error is reported, THEN the stack trace is included in stderr.
- **Code:** `handleError` sends every `SpecdError`-like value through `cliError`, which writes prefix + message and never a stack. Stack printing exists only on the generic `Error` branch.
- **If the spec is right:** typed-error reporting should honor debug stack output.
- **If the code is right:** typed domain errors should stay stack-free; the verify scenario should apply only to system/generic failures. `handle-error.spec.ts` currently tests stacks only for generic `Error`.

#### D5. Spec-internal stdout rule vs structured-error rule (observation)

- Output-conventions verify says a domain error writes stderr only and stdout is empty.
- Structured-error constraint/verify says json/toon also write structured stdout.
- Implementation follows the later structured-error rule for json/toon and the empty-stdout rule for text. This is spec tension, not a code miss, unless a reviewer treats the earlier scenario as absolute.

### Test Coverage

| Requirement                                                               | Coverage                            | Notes                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configuration discovery                                                   | Indirect                            | Live discovery works. Search unit tests mock `resolveGraphCliContext`.                                                                                                               |
| Config flag override                                                      | `entrypoint.spec.ts`                | Probe command covers global/local/last-wins.                                                                                                                                         |
| Output conventions                                                        | Partial                             | Search tests read stdout/stderr on success and some errors; they do not assert empty stderr on success.                                                                              |
| Exit codes                                                                | `handle-error.spec.ts`, search spec | Domain/hook/system mapping covered. Search covers exit 3 graph codes.                                                                                                                |
| Error message format                                                      | `handle-error.spec.ts`              | `error:` / `fatal:` covered. Debug stack covered only for generic `Error`.                                                                                                           |
| Output format flag                                                        | Search spec + `formatter.spec.ts`   | json/toon/text serializers and search compact output.                                                                                                                                |
| Structured error output                                                   | `handle-error.spec.ts`              | Unit structured JSON/TOON, `INVALID_FORMAT` when format is passed, and process-level `--format json --format invalid`. Search spec does not assert structured search-error payloads. |
| JSON/TOON help schema                                                     | Search spec + several command specs | Search asserts exact header and rejects parenthetical. No repo-wide assertion that every json/toon command uses the exact header.                                                    |
| SDK dependency boundary                                                   | None in CLI tests                   | Manifest inspection is manual/this audit.                                                                                                                                            |
| Excess arguments                                                          | `project-init.spec.ts`              | Search excess-args path is untested.                                                                                                                                                 |
| Banner / versions / dashboard / init / tables / createProgram / guide-sdk | Dedicated specs                     | Covered outside the search unit file.                                                                                                                                                |

### Missing Tests

- Search `--format json` / `--format toon` structured payloads for invalid kind, missing config, invalid category, invalid limit.
- Excess arguments with `--format json` structured stdout (currently fails live).
- Repo-wide help-header assertion covering `graph impact` and `graph hotspots`.
- Debug stack for typed `SpecdError` reporting.
- CLI/MCP `package.json` platform-dependency assertion.

### Spec Dependency Chain

- `core:config` — config file format and discovery inputs
- `default:_global/error-handling-conventions` — Specd Error Contract used by structured output

Change consistency: the no-op delta states that existing typed-validation and JSON/TOON stdout requirements already cover this change. That is consistent with `cli:graph-cli-context` format-aware `withProvider` reporting. Remaining implementation gaps above are against the existing entrypoint contract, not against a rewritten delta.

### Summary counts

- Requirements audited: 18
- Satisfied: 13
- Partial: 5 (error message format, structured error output, help schema, and the structured-stdout side of excess arguments; output conventions treated as satisfied)
- Missing: 0
- Discrepancies: 4 hard (D1–D4) + 1 spec-internal observation (D5)
- Missing-test groups: 5

---

## Spec: cli:graph-cli-context

Change delta: modified `withProvider` requirement plus added verify scenario for format-aware host-context failure before provider open.

### Requirements Summary

| Requirement                                         | Intent                                                                                                                                                                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resolveGraphCliContext` uses SDK imports           | Configured mode via `resolveCliContext` / `openSpecdHost`; platform types from `@specd/sdk`; configured mode works outside VCS with absent VCS root; bootstrap requires VCS root and synthetic default workspace    |
| `withProvider` delegates to `withOpenGraphProvider` | Build `SdkHostContext` from config (and kernel when available); format-aware fatal reporting before open, including host-context construction failures; no graph-store signal handlers; no forced `process.exit(0)` |
| Graph command platform imports                      | `search` / `hotspots` / `impact` / `stats` use shared context + `withProvider`; `graph index` delegates to `runIndexProjectGraph`; handlers obtain host symbols from SDK                                            |
| Lock helpers via SDK barrel                         | No host-managed pre-open lock probes; provider lifecycle surfaces busy/unavailable                                                                                                                                  |

### Implementation Status

| Requirement                                      | Status                            | Evidence                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| resolveGraphCliContext uses SDK imports          | Satisfied                         | `resolve-graph-cli-context.ts` imports `createVcsAdapter`, `Kernel`, `SpecdConfig`, `createBootstrapGraphConfig` from `@specd/sdk`. Configured `--config` / discovery calls `resolveCliContext`. Configured returns `vcsRoot: null`. Bootstrap uses `createBootstrapGraphConfig` at VCS root. Tests cover configured-outside-VCS and bootstrap-outside-VCS.        |
| withProvider delegates to withOpenGraphProvider  | Satisfied                         | `with-provider.ts` imports `withOpenGraphProvider` from `@specd/sdk`, builds context via `createGraphHostContext` or `options.host`, catches into `handleError(err, format)`. No signal handlers, no `process.exit`. Search/hotspots/impact/stats/why pass `{ kernel }`. `createGraphHostContext` reuses a resolved kernel and otherwise calls `createSdkContext`. |
| Host-context failure before open is format-aware | Satisfied for json; toon untested | Unit test mocks `createSdkContext` rejection with a specd-like error and asserts JSON stdout plus no provider open. Implementation would also format TOON because `handleError` receives `format`. A generic `Error` from kernel construction would take the fatal stderr-only path.                                                                               |
| Successful command returns after cleanup         | Satisfied                         | `withOpenGraphProvider` closes then returns. Search test asserts no `process.exit(0)`. Live search exited 0.                                                                                                                                                                                                                                                       |
| Graph command platform imports                   | Partial                           | `search`, `hotspots`, `impact`, `stats` (and `why`) resolve via `resolveGraphCliContext` and open via `withProvider`, importing SDK symbols. Parent `graph index` calls `runIsolatedGraphIndex`; the worker task `graph-index-task.ts` then calls `runIndexProjectGraph`. Spec text names `runIndexProjectGraph` on `graph index`.                                 |
| Lock helpers via SDK barrel                      | Satisfied                         | Graph CLI sources contain no `acquireGraphIndexLock` / `assertGraphIndexUnlocked`. SDK barrel tests assert those lock symbols are absent. Search tests map provider `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` to exit 3.                                                                                                                                               |

`graph impact --file cli:src/commands/graph/with-provider.ts --direction dependents` is HIGH risk: dependents are `search`, `hotspots`, `impact`, `stats`, `why`, plus `program.ts` / `index.ts`.

### Discrepancies

#### D1. `graph index` parent does not call `runIndexProjectGraph` directly

- **Spec:** `graph index` MUST delegate indexing orchestration to `runIndexProjectGraph` from `@specd/sdk`; it does not open a provider through `withProvider`.
- **Code:** parent `index-graph.ts` calls `runIsolatedGraphIndex`. The isolated task then calls `runIndexProjectGraph`. Tests assert the parent calls `runIsolatedGraphIndex` and the task calls `runIndexProjectGraph`.
- **Dependency spec `sdk:composition`:** delivery hosts SHALL invoke the high-level isolated worker for graph writes.
- **If graph-cli-context is read literally:** parent should call `runIndexProjectGraph`.
- **If composition + isolated-index architecture is right:** graph-cli-context wording is stale; the worker is the host write path and `runIndexProjectGraph` remains the in-process orchestration inside the task. Implementation matches composition more closely than the literal graph-cli-context sentence.

#### D2. Sibling graph commands rewrap typed context/kind errors

- **Spec:** graph handlers share context and format-aware reporting; `cli:entrypoint` requires typed validation errors.
- **Live:** `graph search --kind unknownKind --format json` → `CLI_VALIDATION_ERROR`. `graph hotspots --kind unknownKind --format json` → `CLI_ERROR`. `graph stats --config /nonexistent/specd.yaml --format json` → `CLI_ERROR`, while search with the same missing config → `CONFIG_VALIDATION_ERROR`.
- **If the specs are right:** hotspots/impact/stats/index should preserve typed codes the way search now does.
- **If current sibling handlers are acceptable:** structured stdout still appears; only search was updated in this change.

#### D3. Host-context structured output depends on a typed throw

- **Spec scenario:** host-context construction failure with json/toon → stdout contains the structured error; provider is not left open.
- **Code:** `handleError` emits structured stdout only for `SpecdError`-like values. The unit test injects `{ specd: true, code: 'CLI_ERROR' }`. A generic kernel/bootstrap `Error` would exit 3 with stderr `fatal:` and empty stdout.
- **If the spec is right:** host-context construction failures should be typed, or `withProvider` should wrap them before `handleError`.
- **If the code is right:** unexpected construction failures are system errors; structured stdout is reserved for typed errors.

### Test Coverage

| Requirement                                 | Coverage                                          | Notes                                                                                                      |
| ------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Configured mode uses resolveCliContext      | `graph-cli-context.spec.ts`                       | Explicit and discovered config outside VCS.                                                                |
| Bootstrap synthetic workspace / outside VCS | Same file                                         | Bootstrap success and no-config outside VCS.                                                               |
| Provider lifecycle via SDK                  | Same file                                         | `withOpenGraphProvider` called; no SIGINT/SIGTERM listeners.                                               |
| Host-context failure format-aware           | Same file                                         | JSON only; fake specd-like error; bootstrap path (`createSdkContext`) only.                                |
| Successful command no `process.exit(0)`     | Search spec                                       | Search handler, with `withProvider` mocked.                                                                |
| Read-only commands use shared context       | Command specs                                     | Search/hotspots/impact/stats mock `withProvider`.                                                          |
| Graph index without withProvider            | `graph-index.spec.ts`, `graph-index-task.spec.ts` | Parent isolated worker; task `runIndexProjectGraph`.                                                       |
| No pre-open lock probe                      | Indirect                                          | No lock-helper imports; busy/stale mapped after open.                                                      |
| Configured provider reuses kernel           | Implementation only                               | Search/stats/etc. pass `{ kernel }`. No test asserts `createSdkContext` is skipped when kernel is present. |

### Missing Tests

- Host-context failure with `--format toon`.
- Host-context failure when a resolved kernel path fails (`createCodeGraphProvider` / inline context).
- Configured `withProvider({ kernel })` reuses the same kernel and does not call `createSdkContext`.
- Sibling graph commands preserving typed context/`--kind` codes.
- Direct assertion that graph handlers perform no pre-open lock probe.

### Spec Dependency Chain

- `cli:host-context` — configured-mode host bootstrap (`resolveCliContext` → `openSpecdHost`)
- `cli:entrypoint` — exit codes and error formatting
- `core:config` — bootstrap vs configured mode
- `sdk:with-open-graph-provider` — provider lifecycle wrapper
- `sdk:composition` — host-adapter barrel re-exports, including isolated worker

Consistency with change specs:

- `cli:graph-search` requires shared graph CLI context, SDK types, and no host-managed pre-open lock probe. Implementation of search matches that and this spec.
- Format-aware `withProvider` reporting is consistent with `cli:entrypoint` structured json/toon errors.
- `cli:graph-cli-context` still names `runIndexProjectGraph` for `graph index`, while `sdk:composition` requires the isolated worker. The implementation follows composition at the parent and `runIndexProjectGraph` inside the worker. That is a spec-to-spec wording mismatch, not a search-path bug.

### Summary counts

- Requirements audited: 4
- Satisfied: 3
- Partial: 1 (graph command platform imports / index orchestration wording)
- Missing: 0
- Discrepancies: 3
- Missing-test groups: 5

---

## Spec: sdk:host-context

### Requirements Summary

| Requirement              | Intent                                                                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | Readonly `{ kernel, createGraphProvider }`; no duplicate config; factory is sync and returns a fresh provider                                                                                  |
| createSdkContext         | Await `createKernel`; factory closes over the same config; omitted graph options keep default composition                                                                                      |
| openSpecdHost            | Reject mixed `configPath`+`startDir`; loader forced/discovery/`cwd`; return config, path, context; warnings stay on config; optional bootstrap fallback never applies to explicit `configPath` |
| Config mutation boundary | No writes on host context                                                                                                                                                                      |

### Implementation Status

| Requirement              | Status    | Evidence                                                                                                                                                                                                                                                                      |
| ------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | Satisfied | Interface has `kernel` and `createGraphProvider` only. `createSdkContext` returns those two fields.                                                                                                                                                                           |
| createSdkContext         | Satisfied | Awaits `createKernel(config, options?.kernel)` and returns `createGraphProvider: () => createCodeGraphProvider(config, options?.graph)`. Tests assert same config reference, option forwarding, and distinct providers.                                                       |
| openSpecdHost            | Satisfied | Mixed inputs throw before loader creation. Forced/discovery/`startDir` paths exist. Warnings remain on `config`; result has no top-level `warnings`. Bootstrap fallback is gated on `allowBootstrapFallback` and `ConfigNotFoundError`, and skipped when `configPath` is set. |
| Config mutation boundary | Satisfied | Context type has no write methods. Writes remain on `createConfigWriter()`.                                                                                                                                                                                                   |

CLI graph bootstrap does **not** call `openSpecdHost({ allowBootstrapFallback: true })`. It uses `resolveGraphCliContext` + `createBootstrapGraphConfig`. That is allowed: the SDK flag is optional.

`createGraphHostContext` reconstructs `SdkHostContext` around an existing kernel instead of calling `createSdkContext`. That reuses the configured kernel required by `cli:graph-cli-context` and still closes `createGraphProvider` over the same config.

### Discrepancies

#### D1. Mixed bootstrap inputs throw generic `Error`

- **Spec:** mixed `configPath` and `startDir` fails; JSDoc says `@throws {Error}`.
- **Global `error-handling-conventions`:** expected failure modes SHOULD be typed `SpecdError`s; generic `Error` is reserved for unexpected/system failures.
- **Code:** `throw new Error('openSpecdHost accepts either configPath or startDir, but never both')`.
- **If host-context + JSDoc are right:** generic Error is the documented SDK contract for this programmer error.
- **If global error conventions are right:** this should be a typed SDK error. CLI graph commands never pass both fields into `openSpecdHost`; they reject `--config`+`--path` earlier.

No other host-context implementation miss was found.

### Test Coverage

| Requirement                                                       | Coverage                                     | Notes                                                                                                               |
| ----------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Context shape                                                     | Partial                                      | Tests check `kernel` and factory; they do not assert absence of a top-level `config` on `createSdkContext` results. |
| Same config / await / fresh provider                              | `host-context.spec.ts`                       | Covered.                                                                                                            |
| Discovery, startDir, forced path, mixed inputs, options, warnings | Same file                                    | Covered.                                                                                                            |
| Bootstrap fallback                                                | Same file                                    | Opt-in synthetic host covered.                                                                                      |
| Explicit configuration never falls back                           | Missing                                      | Implementation skips fallback when `configPath` is set; no test.                                                    |
| No write methods                                                  | Missing as a dedicated type/export assertion | Implementation has none.                                                                                            |

### Missing Tests

- Explicit `configPath` failure does not synthesize a bootstrap host even if `allowBootstrapFallback: true`.
- `createSdkContext` result has no duplicate `config` field.
- Mixed-input error type/code, if the project wants a typed SDK error.

### Spec Dependency Chain

- `sdk:composition` — package placement and export surface
- `core:kernel` — `Kernel` / `createKernel`
- `core:composition` — `createDefaultConfigLoader`
- `code-graph:composition` — `createCodeGraphProvider` / composition options

Consistency: `cli:graph-cli-context` builds `SdkHostContext` from resolved config/kernel; `cli:host-context` consumes `openSpecdHost`. Both match this spec. `sdk:with-open-graph-provider` consumes `SdkHostContext.createGraphProvider`.

### Summary counts

- Requirements audited: 4
- Satisfied: 4
- Partial: 0
- Missing: 0
- Discrepancies: 1 (generic Error vs global typed-error convention; host-context JSDoc currently allows `Error`)
- Missing-test groups: 3

---

## Spec: sdk:with-open-graph-provider

### Requirements Summary

| Requirement                  | Intent                                                                                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Signature                    | Create provider, optional `beforeOpen`, `open()`, callback, close, `afterClose`; optional `recoverOpenFailure` closes first, retries open once |
| Error propagation            | Preserve original callback/open error; close on failure; recovery/retry failure is terminal; never implicit retry; never `process.exit()`      |
| No process exit side effects | SDK helper MUST NOT call `process.exit()`                                                                                                      |
| Optional beforeOpen hook     | `beforeOpen` after create and before open; `afterClose` after close attempt                                                                    |

### Implementation Status

| Requirement            | Status    | Evidence                                                                                                                                                                                                                   |
| ---------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signature and recovery | Satisfied | `with-open-graph-provider.ts` implements create/open/fn/close, `recoverOpenFailure` with close-before-callback and a single retry. Tests cover success order, one retry, declined recovery, failed recovery, failed retry. |
| Error propagation      | Satisfied | Callback error preserved when close fails. Close attempted after fn throw and after open failure. `afterClose` runs after cleanup.                                                                                         |
| No process exit        | Satisfied | Source has no `process.exit`. Test spies `process.exit` and asserts it is not called.                                                                                                                                      |
| Optional hooks         | Satisfied | `beforeOpen` order tested. `afterClose` runs on success and open failure.                                                                                                                                                  |

CLI `withProvider` is the host adapter: it catches helper throws and calls `handleError`, which does exit. That matches this spec’s statement that signal/exit semantics remain with the host.

### Discrepancies

None found against this spec.

Note: the spec sentence “Unlike CLI-specific `withProvider`, the SDK helper MUST NOT call `process.exit()`” is still accurate. Current CLI `withProvider` also does not call `process.exit(0)` on success; error exits happen in `handleError`.

### Test Coverage

`packages/sdk/test/composition/with-open-graph-provider.spec.ts` covers open/close order, hook order, cleanup on open/fn failure, original-error preservation, recovery retry/decline/throw, retry-open failure, and no `process.exit`.

### Missing Tests

- None required for the listed verify scenarios. Optional: CLI `withProvider` integration that uses the real helper rather than a mock (current CLI context test mocks the helper).

### Spec Dependency Chain

- `sdk:host-context` — `SdkHostContext` and `createGraphProvider`
- `code-graph:composition` — `CodeGraphProvider` lifecycle

Consistency: `cli:graph-cli-context` requires `withProvider` to open/close through this helper and not force `process.exit(0)`. Implementation matches.

### Summary counts

- Requirements audited: 4
- Satisfied: 4
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing-test groups: 1 optional integration gap

---

## Spec: cli:host-context

### Requirements Summary

| Requirement                                  | Intent                                                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| resolveCliContext delegates to openSpecdHost | Pass `configPath` when provided; pass CLI kernel logging options; return `{ config, configFilePath, kernel }`; warnings from `config.warnings`, emitted once |
| CLI kernel options preservation              | Verbosity, TTY-aware console format, optional `onLog` stay in CLI and flow through `openSpecdHost`                                                           |
| Host bootstrap entry point                   | CLI handlers/helpers (except tests) obtain host context through `resolveCliContext` or `openSpecdHost`                                                       |
| CLI package runtime dependencies             | `@specd/sdk` is the sole specd platform dependency; core/code-graph symbols imported from SDK re-exports                                                     |

### Implementation Status

| Requirement                                  | Status    | Evidence                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| resolveCliContext delegates to openSpecdHost | Satisfied | `cli-context.ts` calls `openSpecdHost` with optional `configPath` and `options.kernel` from `buildCliKernelOptions`. Returns config, path, kernel. Warnings read from `config.warnings` and `console.warn` once each. Tests cover return shape, `-vv` → trace, warning emission.                                                    |
| CLI kernel options preservation              | Satisfied | Verbosity from argv, TTY pretty vs json console format, optional callback destination. `onLog` is implemented; no test currently names `onLog`.                                                                                                                                                                                     |
| Host bootstrap entry point                   | Partial   | Most commands call `resolveCliContext`. `project status` / `project dashboard` call `openSpecdHost`. Graph index worker uses `openSpecdHost` / `createSdkContext`. `config show` and `guide-sdk` call `loadConfig`, which uses `createDefaultConfigLoader` directly and does not go through `resolveCliContext` or `openSpecdHost`. |
| CLI package runtime dependencies             | Satisfied | CLI depends on `@specd/sdk` among platform packages. CLI `src/` imports platform symbols from `@specd/sdk`.                                                                                                                                                                                                                         |

### Discrepancies

#### D1. Some CLI commands bootstrap through `loadConfig`

- **Spec:** handlers and helpers (except tests) MUST obtain host context through `resolveCliContext` or `openSpecdHost`.
- **Code:** `packages/cli/src/commands/config/show.ts` and `packages/cli/src/commands/guide-sdk/index.ts` call `loadConfig`. `loadConfig` uses `createDefaultConfigLoader` from `@specd/sdk` and emits warnings itself.
- **If the spec is right:** those commands should bootstrap through `resolveCliContext` or `openSpecdHost`.
- **If the code is right:** config-only commands do not need a kernel, and `loadConfig` is a historical helper. The spec text currently forbids that third path.

This does not affect graph search: configured graph mode uses `resolveCliContext`.

### Test Coverage

| Requirement                        | Coverage                      | Notes                                                                                           |
| ---------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------- |
| SDK bootstrap + return shape       | `helpers/cli-context.spec.ts` | Covered with mocked `openSpecdHost`.                                                            |
| Verbosity kernel options           | Same file                     | `-vv` → trace.                                                                                  |
| Warnings from config, once         | Same file                     | Covered.                                                                                        |
| Optional `onLog`                   | Missing                       | Implementation supports it.                                                                     |
| Commands use resolveCliContext     | Partial                       | Many command tests mock it; no inventory test that every handler uses the allowed entry points. |
| package.json SDK-only platform dep | Missing in CLI tests          | Manifest inspected in this audit.                                                               |

### Missing Tests

- `onLog` callback destination.
- Guard that production handlers do not call `loadConfig` / raw loaders, or a spec update if `loadConfig` remains allowed.
- CLI `package.json` platform-dependency assertion.

### Spec Dependency Chain

- `cli:entrypoint` — config discovery semantics
- `sdk:host-context` — `openSpecdHost` / `SdkHostContext`
- `sdk:composition` — SDK package boundary

Consistency: `cli:graph-cli-context` configured mode uses `resolveCliContext`, which matches this spec. Graph bootstrap is a separate synthetic path and does not violate host-context for configured commands.

### Summary counts

- Requirements audited: 4
- Satisfied: 3
- Partial: 1 (host bootstrap entry point)
- Missing: 0
- Discrepancies: 1
- Missing-test groups: 3

---

## Spec: sdk:composition

### Requirements Summary

| Requirement                         | Intent                                                                                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Package identity and dependencies   | `packages/sdk`, runtime deps only `@specd/core` and `@specd/code-graph`                                                                                   |
| Layer structure                     | composition / orchestration / presentation / shared / narrow domain; no public `shared` subpath; root publishes `dist` from `src/index.ts`                |
| Public barrel exports               | Explicit curated exports; no `export * from '@specd/core'`; bootstrap, orchestration, core and code-graph host symbols; no removed metadata mutation APIs |
| Host-adapter exports                | Isolated worker, health, result types, search option types, fingerprint helpers; no raw lock/IPC symbols                                                  |
| Import policy                       | CLI/MCP depend on SDK only                                                                                                                                |
| Version constant                    | `SDK_VERSION` matches package.json                                                                                                                        |
| Implementation review orchestration | `buildImplementationReview` and related types from SDK                                                                                                    |

### Implementation Status

| Requirement                         | Status    | Evidence                                                                                                                                                                                                                  |
| ----------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Package identity and dependencies   | Satisfied | `packages/sdk/package.json` runtime deps are `@specd/core` and `@specd/code-graph` only. `package-boundary.spec.ts` asserts this.                                                                                         |
| Layer structure                     | Satisfied | `src/` has composition, orchestration, presentation, shared, domain. No `infrastructure/`. `shared/` has no package export. Root exports point at `dist`.                                                                 |
| Public barrel exports               | Satisfied | `src/index.ts` has no `export * from '@specd/core'`. Barrel tests import bootstrap/orchestration/core factories, metadata materialization surface, and assert removed mutation APIs are absent.                           |
| Host-adapter exports                | Satisfied | Barrel exports `runIsolatedGraphIndex`, health/result/search types, fingerprint helpers, `createBootstrapGraphConfig`. Lock/IPC names are absent from the barrel. CLI graph code imports those symbols from `@specd/sdk`. |
| Import policy                       | Satisfied | CLI and MCP package.json files list `@specd/sdk` and not core/code-graph as direct platform deps.                                                                                                                         |
| Version constant                    | Satisfied | Barrel test asserts `SDK_VERSION === package.json.version`. Live banner showed `sdk   v0.1.0`.                                                                                                                            |
| Implementation review orchestration | Satisfied | `buildImplementationReview` is exported from the root barrel.                                                                                                                                                             |

### Discrepancies

None found against this spec.

Related wording issue lives on `cli:graph-cli-context` (`runIndexProjectGraph` vs isolated worker), not on the SDK barrel: both `runIndexProjectGraph` and `runIsolatedGraphIndex` are exported, as composition requires.

### Test Coverage

| Requirement                                         | Coverage                                        | Notes                                                                                                              |
| --------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Package deps                                        | `package-boundary.spec.ts`                      | Covered.                                                                                                           |
| Barrel symbols / no export star / no lock internals | `barrel.spec.ts`                                | Covered, including publish-shaped declaration compile.                                                             |
| Host adapter isolated worker                        | Barrel + publish-shaped consumer fixture        | Covered.                                                                                                           |
| Layer structure / no shared subpath                 | Partial                                         | Directory layout inspected in this audit; no dedicated “no infrastructure directory” test beyond package-boundary. |
| CLI has no direct core dependency                   | Not in SDK tests                                | CLI manifest inspected here.                                                                                       |
| Implementation review export                        | Barrel test imports `buildImplementationReview` | Covered.                                                                                                           |

### Missing Tests

- Explicit assertion that `packages/sdk/src/infrastructure` does not exist and `src/shared` has no package subpath (currently true by inspection).
- CLI package.json assertion could live with CLI tests rather than SDK tests.

### Spec Dependency Chain

- `default:_global/architecture`
- `core:composition`
- `code-graph:composition`
- `cli:host-context`
- `sdk:context-markdown`
- `sdk:build-implementation-review`
- `code-graph:isolated-index-worker`

Consistency: `cli:graph-cli-context` requires SDK imports and no host lock helpers. Implementation matches composition. The remaining index-orchestration wording mismatch is on the CLI spec, not on this barrel.

### Summary counts

- Requirements audited: 7
- Satisfied: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing-test groups: 2 low-risk inventory gaps

---

## Cross-spec consistency (change vs these dependencies)

| Change / dependency pair                                          | Consistency                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli:entrypoint` no-op vs current structured-error implementation | Consistent in intent. Process-level format recovery and `INVALID_FORMAT` JSON now match the existing verify scenario. Remaining entrypoint gaps (help headers on impact/hotspots, excess-arg structured stdout, leftover `CLI_ERROR` rewraps, typed-error debug stacks) are pre-existing or sibling-command issues. |
| `cli:graph-cli-context` vs `cli:entrypoint`                       | Consistent. `withProvider` now forwards `format` into `handleError`, including host-context construction failures.                                                                                                                                                                                                  |
| `cli:graph-cli-context` vs `sdk:with-open-graph-provider`         | Consistent. CLI adapter delegates open/close; SDK helper does not exit.                                                                                                                                                                                                                                             |
| `cli:graph-cli-context` vs `sdk:host-context`                     | Consistent. Configured kernel reuse builds `SdkHostContext` without a second kernel; bootstrap uses `createSdkContext`.                                                                                                                                                                                             |
| `cli:graph-cli-context` vs `cli:host-context`                     | Consistent for graph configured mode (`resolveCliContext`).                                                                                                                                                                                                                                                         |
| `cli:graph-cli-context` vs `sdk:composition`                      | Implementation of graph reads/writes matches composition (SDK imports, isolated worker, no lock helpers). Graph-cli-context text still says `graph index` delegates to `runIndexProjectGraph`.                                                                                                                      |
| `cli:graph-search` vs these deps                                  | Search uses shared context, `withProvider`, SDK types, no pre-open lock probe, exact help header, typed `--kind`/config errors, and no `process.exit(0)`.                                                                                                                                                           |

---

## Partial totals

| Spec                           | Requirements | Satisfied | Partial | Discrepancies              | Missing-test groups |
| ------------------------------ | ------------ | --------- | ------- | -------------------------- | ------------------- |
| `cli:entrypoint`               | 18           | 13        | 5       | 4 hard + 1 observation     | 5                   |
| `cli:graph-cli-context`        | 4            | 3         | 1       | 3                          | 5                   |
| `sdk:host-context`             | 4            | 4         | 0       | 1                          | 3                   |
| `sdk:with-open-graph-provider` | 4            | 4         | 0       | 0                          | 1 optional          |
| `cli:host-context`             | 4            | 3         | 1       | 1                          | 3                   |
| `sdk:composition`              | 7            | 7         | 0       | 0                          | 2                   |
| **Total**                      | **41**       | **34**    | **7**   | **9 hard + 1 observation** | **19**              |

Requested-fact score: 5 fully satisfied (`formatFromArgv`, `INVALID_FORMAT` JSON, host-context json reporting, no search `process.exit(0)`, search help header). Typed-code preservation is satisfied on the search `--kind`/config paths and incomplete on remaining search validations and sibling graph commands. Global help-header exactness is incomplete because `graph impact` and `graph hotspots` still use a parenthetical header.

---

# \_partial-code-graph-deps.md

# Partial: code-graph dependency specs

Change: `graph-search-file-source-perf`  
Batch: dependency specs listed below. These specs are **not** in the change. Loaded with `node packages/cli/dist/index.js specs show <id> --format text`.  
Change specs checked for consistency: `code-graph:graph-store`, `code-graph:composition`, `code-graph:document-model` via `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format text`.  
Graph: `stale: false`, `state: current`, `contentFresh: true`, `lastIndexedAt: 2026-12-23T10:54:51.744Z`.  
Mode: read-only. Focus: whether **this change’s implementation** contradicts these specs, and whether the three change specs stay consistent with them. Unrelated historical gaps are noted only when this change made them worse or when they affect the change contracts.

Change implementation files that touch these dependencies:

- `packages/code-graph/src/application/use-cases/search-code-graph.ts`
- `packages/code-graph/src/composition/code-graph-provider.ts`
- `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`
- CLI `packages/cli/src/commands/graph/search.ts` (warn-not-block still present)

Indexer, traversal, health, coverage, and isolated-worker sources are **not** in the working-tree diff for this change. `specs/code-graph/indexer/spec-lock.json` and `specs/code-graph/traversal/spec-lock.json` show JSON formatting only.

---

## Spec: code-graph:symbol-model

### Requirements Summary

24 requirements. Change-relevant subset:

1. **File node** — canonical `path` `{workspace}:{relativeToCodeRoot}`; `projectRelativePath` is lookup/display and MUST NOT replace canonical identity. Listed fields omit `content` and `category`.
2. **Symbol node** — location-backed `id`; `filePath`; denormalized `projectRelativePath`; construct range and `selectionRange`. `SourceRange` is 1-based lines and 0-based columns.
3. **Document category** — `DocumentNode` searchable by content and path; identities `workspace:path`, including reserved `root:`.
4. **Logical symbol and canonical reference** — search groups by logical identity; `qualified_name` is stored exact-match spelling; FTS MUST NOT be the exact-match store. `MemberForm` MUST NOT remain; logical symbols expose `memberSemantics`.
5. **First-class binding model** — public bindings grouped under logical targets.
6. **Evidence-preserving semantic projection** — grouping may keep declaration evidence.
7. **SymbolKind enum** — `--kind` remains the closed broad enum.

Out of change focus: file analysis, indexing lookups, relation types, scoped bindings, coverage facts, immutability/error types.

### Implementation Status

| Requirement                           | Status                      | Evidence                                                                                                                                          |
| ------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| File identity                         | Implemented                 | Source-file search results keep `file.path`. Exact `--file` rewrite uses `canonicalPath`. SDK/CLI display uses `projectRelativePath`.             |
| Persisted file content                | Implemented in store/search | `FileNode.content` is optional on the TypeScript interface. Search verifies `candidate.file.content ?? ''` and does not read live files.          |
| File category                         | Implemented                 | `FileNode.category` is `source \| test \| ignored`. Search admission uses it.                                                                     |
| Symbol ranges                         | Implemented                 | `LineIndex.range` returns 1-based lines and 0-based columns. Suppression compares match ranges with returned `selectionRange`.                    |
| Document category                     | Implemented                 | Unified search returns `DocumentNode` with `path` and `projectRelativePath`.                                                                      |
| Logical identity + `qualified_name`   | Implemented                 | Exact lane uses `findLogicalSymbolsByQualifiedNames`. FTS is not identity proof.                                                                  |
| Public bindings / semantic projection | Implemented                 | Grouped results keep declarations, bindings, and hits. `--file` keeps a group when declaration path, hit path, or public-binding surface matches. |
| SymbolKind                            | Implemented                 | Search `--kind` still filters the closed enum.                                                                                                    |

### Discrepancies

1. **FileNode `content` and `category` are required by graph-store/search and implemented, but omitted from this spec’s File node list**
   - Spec (symbol-model File node): lists `path`, `projectRelativePath`, `language`, `contentHash`, `workspace`, `description`, namespace fields.
   - Spec (merged `code-graph:graph-store`): file nodes carry full textual content and semantic category; source-content candidates verify persisted `FileNode.content`.
   - Code: `FileNode` has optional `content` and required `category`. Search verifies persisted content.
   - Spec-wrong possibility: symbol-model File node is incomplete relative to graph-store.
   - Code-wrong possibility: none for search; content persistence is required by graph-store.
   - This is baseline vocabulary drift. The change relies on persisted `FileNode.content` and does not contradict a prohibition.

No runtime contradiction found for canonical identities, `SourceRange` fields, document identities, or `qualified_name` lookup.

Lone-CR column handling (`column -= 1` when the previous character is `\r`) stays inside 0-based columns. This spec does not define line-break policy. That belongs to the change-spec audit.

### Test Coverage

- Search tests assert LF/CRLF-equivalent `SourceRange`s, lone-CR line 1, snippet joins, and canonical file paths on source-content hits.
- Symbol `--file` tests cover wildcard `*/composition/*`, exact canonical paths, and barrel public-surface matches.
- Document `--file` test asserts canonical `root:docs/cli/search.md` remains the result identity.

### Missing Tests

- Unified search result asserting `FileNode.path` stays workspace-prefixed after project-relative `--file` normalization (provider test checks occurrence counts).
- Document result asserting `document.path` stays workspace/`root:` prefixed while `projectRelativePath` is unprefixed.

These are coverage gaps, not implementation contradictions.

### Spec Dependency Chain

- Depends on: `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`.
- Consumed by change spec: `code-graph:graph-store`. Search uses this vocabulary.

Consistency with change specs:

- Merged graph-store requires candidate verification against persisted `FileNode.content` and complete construct/selection ranges. Compatible with `SourceRange` / `selectionRange`. The File node list on this spec remains incomplete (discrepancy 1).
- Merged document-model still uses `workspace:path` / `root:` identities and `projectRelativePath`. Compatible.
- Merged composition still returns canonical graph identities after exact selector rewrite. Compatible.

### Summary counts

- Requirements in spec: 24
- Change-relevant requirements audited: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 1 vocabulary gap
- Missing tests: 2
- Change-spec contradictions: 0 runtime; 1 vocabulary incompleteness versus merged graph-store

---

## Spec: code-graph:staleness-detection

### Requirements Summary

17 requirements. Change-relevant subset:

1. **Warn-not-block policy** — `graph search` SHALL warn when the graph is stale and SHALL NOT block.
2. **Derivation mismatch policy** — read commands including `graph search` SHALL surface derivation-mismatch metadata and SHALL NOT treat a mismatched graph as fresh. CRLF/LF encodings of an unchanged resolution manifest MUST NOT by themselves produce a derivation mismatch.
3. **Health orchestration** — hosts MUST NOT reimplement VCS/staleness/fingerprint assembly when `GetGraphHealth` is available.
4. **Centralized index lock** — lock lives under the project config directory (example `.specd/config/graph/index.lock`).
5. **Bootstrap fallback** — graph search can run with synthetic config when `specd.yaml` is absent.
6. **Current-content and coverage freshness** — matching VCS ref does not imply fresh content.
7. **Indexed resource freshness** — corpus-wide search MUST retain global stale/unknown diagnostics.

Out of change focus: lock recovery internals, fingerprint construction, VCS/filesystem scope evaluation, `graph stats` text layout.

`GraphProviderStaleError` is storage-generation invalidation after `open()`, not VCS staleness.

### Implementation Status

| Requirement                  | Status      | Evidence                                                                                                                                                                         |
| ---------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Warn-not-block on search     | Implemented | CLI `graph search` still calls `warnGraphStale` then `runGraphSearch`. Warnings go to stderr. Search still runs.                                                                 |
| Derivation mismatch surfaced | Implemented | `warnGraphStale` prints every `health.reasonCodes` entry. Search is not blocked.                                                                                                 |
| GetGraphHealth orchestration | Implemented | `warnGraphStale` uses `provider.getGraphHealth()` only.                                                                                                                          |
| Lock location                | Implemented | `getGraphIndexLockPath(config)` returns `{configPath}/graph/index.lock`. SQLite opens `{storagePath}/graph`. CLI isolated index passes `storageRoot: context.config.configPath`. |
| Unknown not treated as stale | Implemented | Search proceeds; health probe errors are swallowed so search remains authoritative.                                                                                              |
| Corpus-wide diagnostics      | Implemented | Search reads persisted indexed content. CLI still warns from aggregate health before querying.                                                                                   |
| Manifest CRLF/LF             | Unchanged   | Fingerprint newline normalization is outside this change. Distinct from source-search LF/CRLF range rules.                                                                       |

`assertAvailable()` on search checks open state, index lock, and storage generation. It does not refuse VCS-stale graphs.

The change’s `core:config` delta names `{configPath}/graph` as the persistence root. That matches the implemented lock and SQLite paths and the staleness example `.specd/config/graph/index.lock` when `configPath` is `<project>/.specd/config`. This change did not move storage.

### Discrepancies

No change-introduced contradiction.

Residual notes, not worsened by this change:

1. Verify scenario for warn-not-block names only `graph stats`. Search still warns via the shared helper.
2. Search warning text is `⚠ Graph health: <REASON>`, not the stats sentence `⚠ Graph is stale (...)`. The search requirement is “SHALL warn”.

### Test Coverage

- `isGraphStale`, `get-graph-health.spec.ts`, `graph-stats.spec.ts`, fingerprint CRLF/LF tests.
- CLI `graph-search.spec.ts` still does not assert `warnGraphStale`. This change did not add or remove that coverage.

### Missing Tests

- None newly required by this change’s dependency contracts. Historical gap: `graph search` on a VCS-stale graph still lacks a CLI assertion that a warning is printed **and** results return.

### Spec Dependency Chain

- Depends on: `code-graph:graph-store`, `code-graph:indexer`, `code-graph:get-graph-health`, `code-graph:language-adapter`.
- Consumed by change specs: graph-store persists derivation metadata; composition search remains a read command.

Consistency with change specs:

- Merged graph-store still requires persisted `lastIndexedRef` / fingerprint metadata and search over persisted content. Compatible with warn-not-block and corpus-wide diagnostics.
- Merged composition factory still derives storage from `config.configPath`. Compatible with the lock example under the config directory.
- Source-search LF/CRLF range rules are a different contract from derivation-fingerprint newline normalization. Both treat LF and CRLF as equivalent in their own domains.

### Summary counts

- Requirements in spec: 17
- Change-relevant requirements audited: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0 change-introduced
- Missing tests: 0 change-introduced
- Change-spec contradictions: 0

---

## Spec: code-graph:resolve-symbol-reference

### Requirements Summary

11 requirements. Change-relevant subset:

1. **Structured reference input** — `Tipo.miembro` / `Tipo::miembro` resolve by stored `qualified_name` equality. Every equal match is returned. A supplied file or public surface filters visibility. Path normalization stays separate from symbol normalization.
2. **Logical canonical targets** — consumers receive logical targets with contributing declarations. Spec text still says the target exposes “member form”.
3. **Resolution target kind and declaration evidence** — selector entry points return discriminated logical vs declaration targets.
4. **Deterministic resolution precedence** — qualified-name equality is step 2. Search exact lane must not treat a bare name as qualified.
5. **Resolution outcomes** — selector/impact path uses `resolved` / `ambiguous` / `unresolved` / `missing`.
6. **Freshness and coverage gate** — resolution consumes freshness assessment. Ranked search is a separate corpus-wide read.

Search does **not** call `ResolveSymbolReference` for ranked hits. It uses the same stored `qualified_name` lookup.

This change widened `--file` so every symbol lane, including qualified lookup, is constrained for wildcard and exact selectors, including canonical paths that do not contain `:`.

### Implementation Status

| Requirement                   | Status                       | Evidence                                                                                                                                  |
| ----------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Qualified-name equality       | Implemented                  | `qualifiedLookupText` accepts dotted and `::` spellings. Search exact lane uses stored-name lookup.                                       |
| Every equal match returned    | Implemented                  | Search returns every stored equal `qualified_name`.                                                                                       |
| File filter on qualified hits | Implemented                  | `exactQualifiedTargets` keeps a target when a declaration `location.filePath` or the target `surface` matches `matchesSearchFilePattern`. |
| `--file` on every symbol lane | Implemented                  | After grouping, `executeSymbols` drops a result unless a declaration path, hit path, or public-binding surface matches.                   |
| Path vs symbol normalization  | Implemented                  | Provider exact `--file` rewrite uses `resolveFileSelector`. Symbol text is not rewritten as a path.                                       |
| Freshness gate on search      | Not applied to ranked search | Search is warn-not-block. Resolver freshness remains on selector/impact.                                                                  |

### Discrepancies

No change-introduced contradiction.

Residual notes, not worsened by this change:

1. **Spec still says logical targets expose “member form”**
   - This spec: target SHALL expose “member form”.
   - `code-graph:symbol-model`: logical symbols expose `memberSemantics`.
   - Code: `LogicalSymbol` exposes `memberSemantics`. Search projects that field.
   - Spec-wrong possibility: wording lagged the member-semantics model.
   - Code-wrong possibility: search dropped a required field name.
   - Search still returns logical identity, declarations, and member axes.

2. **Search exact lane is identity lookup, not full resolver outcomes**
   - Search adds every equal `qualified_name` hit and ranks it ahead of FTS. It does not emit resolver status codes.
   - Returning every equal match matches “Every match MUST be returned.”

### Test Coverage

- `search-code-graph.spec.ts`: qualified exact lane; wildcard and exact `--file` on symbol lanes; barrel surface match.
- Resolver and SQLite tests cover stored `qualified_name` equality.

### Missing Tests

- Search exact lane when stored `qualified_name` differs from a derived `Owner.member` spelling.
- Unified `provider.search` for a qualified query.
- These are historical search/resolver coverage gaps. This change did not alter qualified-name lookup semantics.

### Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:language-adapter`, `code-graph:workspace-integration`.
- Consumed by change spec: `code-graph:composition` (selector surface and orchestrated search).

Consistency with change specs:

- Merged composition still requires selector resolution and unified search. Exact `--file` normalization stays a path operation, separate from symbol normalization. Compatible.
- Merged graph-store still requires stored `qualified_name` equality lookup. Compatible.
- `--file` now constraining every symbol lane matches this spec’s “supplied file filters visibility” rule.

### Summary counts

- Requirements in spec: 11
- Change-relevant requirements audited: 6
- Implemented: 5
- Partial: 1 (search uses identity lookup rather than full resolver outcomes; pre-existing)
- Missing: 0
- Discrepancies: 0 change-introduced
- Missing tests: 0 change-introduced
- Change-spec contradictions: 0

---

## Spec: code-graph:indexer

### Requirements Summary

38 requirements. Change-relevant subset:

1. **IndexCodeGraph use case** — discover workspace and project-global files; persist files, documents, specs, and relations; persist VCS ref after success.
2. **Multi-workspace file discovery** — adapter files become `FileNode`; textual non-adapter files become `DocumentNode`; project-global identities use `root:`.
3. **Project-relative path evaluation** — persisted identity remains `{workspace}:{path}`; matching uses `projectRelativePath`.
4. **Portable graph paths** — persisted relative paths use `/`.
5. **Binary file filtering** — binary files do not become documents.
6. **Incremental indexing** — content hashes and fingerprints; persisted content remains available for later reads.

This change does not modify indexer sources. Search now depends on persisted `FileNode.content` and on document nodes produced by indexing.

### Implementation Status

| Requirement                  | Status                   | Evidence                                                                                                            |
| ---------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Indexer sources unchanged    | Implemented / untouched  | Working-tree diff does not include `index-code-graph.ts` or discovery modules.                                      |
| Document discovery contract  | Unchanged                | Indexer spec still classifies textual non-adapter files as documents and excludes filesystem `specsPath` artifacts. |
| Persisted content for search | Relied on, not rewritten | Search verifies `FileNode.content` written at index time.                                                           |
| `projectRelativePath`        | Relied on                | Document `--file` matches canonical `path` or `projectRelativePath`.                                                |

### Discrepancies

None introduced by this change. Search does not re-read live files, which matches the store/search contract that indexing persisted content.

### Test Coverage

Indexer tests were not re-run as part of this read-only audit. Existing indexer coverage is outside this change’s implementation files. Search tests seed `FileNode.content` and `DocumentNode` rows directly.

### Missing Tests

None required by this change against indexer requirements. Search tests do not replace indexer persistence tests.

### Spec Dependency Chain

- Depends on graph-store, symbol-model, document-model, language adapters, and core config/workspace contracts.
- Consumed by change spec: `code-graph:composition` (indexing remains a provider/indexer concern).

Consistency with change specs:

- Merged graph-store still requires persisted file content and document search. Indexer remains the write path. Compatible.
- Merged document-model still requires document identities and textual classification. Compatible.
- Merged composition still delegates indexing to the indexer. Search changes do not replace indexing.

### Summary counts

- Requirements in spec: 38
- Change-relevant requirements audited: 6
- Implemented: 6 (untouched; search consumes their outputs)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

## Spec: code-graph:traversal

### Requirements Summary

18 requirements. Change-relevant subset:

1. **Pure functions** — traversal reads `GraphStore` and does not own search.
2. **Filtered impact results** — impact filters are a separate query contract from search `filePattern`.
3. **Logical symbol coverage during impact** — coverage uses logical IDs.
4. **Shared relation vocabulary** — traversal follows `SYMBOL_TRAVERSAL_RELATION_TYPES`.

This change does not modify traversal sources. Search suppression uses `selectionRange` overlap; that is a search concern, not an impact walk.

### Implementation Status

| Requirement                 | Status                  | Evidence                                                                      |
| --------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| Traversal sources unchanged | Implemented / untouched | Working-tree diff does not include traversal services.                        |
| Search does not call impact | Implemented             | `SearchCodeGraph` uses search/store candidate APIs, not `analyzeImpact`.      |
| Impact filter contract      | Unchanged               | Search `--file` is `filePattern` on search options, not `ImpactResultFilter`. |

### Discrepancies

None. This change does not alter traversal direction, batching, or impact filters.

### Test Coverage

Traversal tests are outside this change. Search tests cover suppression against returned symbol `selectionRange`.

### Missing Tests

None for this change against traversal requirements.

### Spec Dependency Chain

- Depends on graph-store and symbol-model.
- Consumed by change spec: `code-graph:composition`.

Consistency with change specs:

- Merged composition still says traversal and impact retain existing facade contracts. Compatible.
- Merged graph-store still exposes batch traversal reads. This change’s store edits are document `filePattern` filtering, not impact queries.

### Summary counts

- Requirements in spec: 18
- Change-relevant requirements audited: 4
- Implemented: 4 (untouched)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

## Spec: code-graph:get-graph-health

### Requirements Summary

11 requirements. Change-relevant subset:

1. **Returns enriched graph health** — statistics plus `stale`, `currentRef`, `fingerprintMismatch`.
2. **Provider-owned availability** — health relies on `provider.getStatistics()` and lets busy/stale-provider errors propagate.
3. **Accepts open provider** — use case MUST NOT open or close the provider.
4. **Content freshness and coverage** — health compares indexed content with current project state without triggering indexing.
5. **Constraints** — MUST NOT trigger indexing or arbitrary graph mutation.

CLI search uses `provider.getGraphHealth()` through `warnGraphStale`. Search itself must not index.

### Implementation Status

| Requirement              | Status                  | Evidence                                                                                                                          |
| ------------------------ | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Search does not index    | Implemented             | `SearchCodeGraph` and `provider.search` only read.                                                                                |
| Host warning uses health | Implemented             | `warnGraphStale` calls `provider.getGraphHealth()`.                                                                               |
| Provider health entry    | Implemented             | `CodeGraphProviderImpl.getGraphHealth` asserts availability, then delegates to `GetGraphHealth` when composition captured config. |
| Health sources unchanged | Implemented / untouched | This change does not edit `get-graph-health.ts`.                                                                                  |

### Discrepancies

None introduced by this change. Search remains a read command. Health still does not trigger indexing.

### Test Coverage

`get-graph-health.spec.ts` covers the use case. CLI search tests do not assert health warnings (historical; see staleness-detection).

### Missing Tests

None newly required by this change against GetGraphHealth requirements.

### Spec Dependency Chain

- Depends on: `code-graph:composition`, `code-graph:staleness-detection`, `core:config`, `core:list-workspaces`.
- Consumed by change spec: `code-graph:composition`.

Consistency with change specs:

- Merged composition still lists `GetGraphHealth` as a host use case and keeps search on the provider facade. Compatible.
- Merged graph-store still persists health metadata. Compatible.

### Summary counts

- Requirements in spec: 11
- Change-relevant requirements audited: 5
- Implemented: 5
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

## Spec: code-graph:index-project-graph

### Requirements Summary

5 requirements:

1. Executes project indexing by calling `provider.index()` with prepared options.
2. Effective size-limit resolution lives in effective graph configuration.
3. Force is forwarded as a logical full-reindex request; the use case MUST NOT call `recreate()`.
4. Accepts an already-open provider and MUST NOT own storage lifecycle.
5. Factory returns a stateless instance.

This change does not modify indexing orchestration.

### Implementation Status

| Requirement                | Status                  | Evidence                                                                  |
| -------------------------- | ----------------------- | ------------------------------------------------------------------------- |
| Use case sources unchanged | Implemented / untouched | No `index-project-graph` source in the working-tree diff.                 |
| Search does not index      | Implemented             | Graph search does not call `IndexProjectGraph`.                           |
| Storage root               | Unchanged               | Isolated CLI index still passes `storageRoot: context.config.configPath`. |

### Discrepancies

None.

### Test Coverage

Index-project-graph tests are outside this change.

### Missing Tests

None for this change.

### Spec Dependency Chain

- Depends on: `code-graph:composition`, `code-graph:indexer`, `code-graph:graph-store`, `core:config`.
- Consumed by change spec: `code-graph:composition`.

Consistency with change specs:

- Merged composition still exposes `IndexProjectGraph` and still derives storage from `config.configPath`. Compatible.
- Merged graph-store recreate/clear semantics are unused by search. Compatible.

### Summary counts

- Requirements in spec: 5
- Change-relevant requirements audited: 5
- Implemented: 5 (untouched)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

## Spec: code-graph:get-spec-coverage

### Requirements Summary

3 requirements:

1. Returns a spec coverage snapshot from provider coverage queries.
2. Accepts an already-open provider and MUST NOT open or close it.
3. Factory returns a stateless instance.

Constraints: MUST NOT throw when the spec is absent; MUST NOT load spec artifact content from `SpecRepository`.

This change does not modify coverage use cases. Search can return spec hits; that is FTS search, not `GetSpecCoverage`.

### Implementation Status

| Requirement                | Status                  | Evidence                                                                                                                                                       |
| -------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coverage sources unchanged | Implemented / untouched | No coverage use-case files in the working-tree diff.                                                                                                           |
| Search specs lane          | Unchanged contract      | Unified search still calls `store.searchSpecs`. `--file` is not applied to specs by composition’s shared-filter list (`symbols`, source files, and documents). |

### Discrepancies

None.

### Test Coverage

Coverage tests are outside this change.

### Missing Tests

None for this change.

### Spec Dependency Chain

- Depends on: `code-graph:composition`, `code-graph:symbol-model`.
- Consumed by change spec: `code-graph:composition`.

Consistency with change specs:

- Merged composition still exposes `GetSpecCoverage` and still keeps search on the facade. Compatible.
- Graph-store coverage query contracts are unchanged by this change’s deltas.

### Summary counts

- Requirements in spec: 3
- Change-relevant requirements audited: 3
- Implemented: 3 (untouched)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

## Spec: code-graph:get-change-spec-coverage

### Requirements Summary

5 requirements:

1. Returns one `GetSpecCoverageResult` per change `specId` in declaration order.
2. Loads the change via `ChangeRepository`; missing change throws `ChangeNotFoundError`.
3. Delegates per-spec coverage to `GetSpecCoverage`.
4. Accepts repository and open provider; MUST NOT mutate the change or graph.
5. Factory injects `GetSpecCoverage`.

This change does not modify change-coverage orchestration.

### Implementation Status

| Requirement                  | Status                  | Evidence                                            |
| ---------------------------- | ----------------------- | --------------------------------------------------- |
| Use case sources unchanged   | Implemented / untouched | No change-coverage files in the working-tree diff.  |
| Search does not load changes | Implemented             | Graph search does not call `GetChangeSpecCoverage`. |

### Discrepancies

None.

### Test Coverage

Change-coverage tests are outside this change.

### Missing Tests

None for this change.

### Spec Dependency Chain

- Depends on: `code-graph:get-spec-coverage`, `code-graph:composition`, `core:change-repository-port`.
- Consumed by change spec: `code-graph:composition`.

Consistency with change specs:

- Merged composition still exposes `GetChangeSpecCoverage`. Compatible.
- Search `--file` / document-search deltas do not alter change-coverage inputs or outputs.

### Summary counts

- Requirements in spec: 5
- Change-relevant requirements audited: 5
- Implemented: 5 (untouched)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

## Spec: code-graph:isolated-index-worker

### Requirements Summary

16 requirements. Change-relevant subset:

1. **High-level isolated execution API** — input includes the graph storage root used to derive the shared index lock.
2. **Encapsulated index lock ownership** — lock is acquired for the supplied storage root.
3. **Internal lock handoff** — child indexing recognizes the parent lock for that storage root.
4. **Published ESM worker entrypoint** — child resolution is internal.

This change does not modify isolated-worker sources. The `core:config` delta aligns the documented graph root with `{configPath}/graph`. Implementation already uses `configPath` as the storage root and derives `{storageRoot}/graph`.

### Implementation Status

| Requirement                         | Status                  | Evidence                                                                                                                                                        |
| ----------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker sources unchanged            | Implemented / untouched | No isolated-worker files in the working-tree diff.                                                                                                              |
| Storage root                        | Implemented             | CLI `graph index` passes `storageRoot: context.config.configPath`. Lock helper joins `storagePath/graph/index.lock`. SQLite opens `join(storagePath, 'graph')`. |
| Search does not take the index lock | Implemented             | Search calls `assertAvailable()`, which asserts unlocked; it does not acquire the writer lock.                                                                  |

### Discrepancies

None. Aligning `core:config` to `{configPath}/graph` matches the worker storage-root contract already implemented.

### Test Coverage

Isolated-worker tests are outside this change.

### Missing Tests

None for this change.

### Spec Dependency Chain

- Composition depends on this spec for lock-aware child-process indexing.
- Change specs do not rewrite isolated-worker requirements.

Consistency with change specs:

- Merged composition still exports `runIsolatedGraphIndex` and still derives storage from `config.configPath`. Compatible.
- Graph-store `storagePath` remains the root that owns `graph/` and `tmp/`. Compatible with `{configPath}/graph` and `{configPath}/tmp`.

### Summary counts

- Requirements in spec: 16
- Change-relevant requirements audited: 4
- Implemented: 4 (untouched)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

## Change-spec consistency: graph-store, composition, document-model

### `code-graph:graph-store` versus dependencies

Merged requirements that touch these dependencies:

- File nodes carry canonical path, `projectRelativePath`, full textual content, and category. Compatible with symbol-model identities. The File node list on symbol-model still omits `content`/`category` (vocabulary gap above).
- `searchDocuments` honours `filePattern` against canonical path and `projectRelativePath`, before the result limit. Compatible with document-model search-category delta.
- Source-content candidates page persisted `FileNode.content`, clamp SQLite pages to 512, and leave snippet construction to Code Graph. Compatible with symbol-model ranges. Indexer remains the writer of persisted content.
- Store still persists `lastIndexedRef` and fingerprint metadata. Compatible with staleness-detection.

Implementation:

- SQLite `searchDocuments` filters `filePattern` before `slice(0, limit)`.
- Contract and SQLite tests cover document `filePattern` before the limit.
- Candidate query has no snippet field; use case requests page size 512.

No contradiction with the audited dependency specs.

### `code-graph:composition` versus dependencies

Merged search surface:

- Shared filters include `filePattern` for symbols, source files, and documents.
- Exact selectors normalize to one graph file or one document when unique.
- Host use cases remain health/index/coverage; search stays a facade delegate.

Implementation:

- `CodeGraphProviderImpl.search` resolves a unique non-wildcard selector. A unique file sets `exactFile: true`. A unique document rewrites `filePattern` to `canonicalPath` and does not set `exactFile`.
- `SearchCodeGraph.execute` filters documents by canonical path or `projectRelativePath`.
- Factory still derives storage from `config.configPath`.

Dependency fit:

- resolve-symbol-reference: path normalization stays separate from symbol normalization.
- indexer/document-model: document identities remain `root:` / workspace-prefixed.
- staleness / get-graph-health: search remains a read; CLI still warns.
- isolated-index-worker / index-project-graph: indexing contracts unchanged.
- traversal / coverage use cases: unchanged.

Residual composition notes, not new contradictions with these dependency specs:

- Exact-file `search` still calls `assertAvailable()` and then public `resolveFileSelector()`, which asserts again. This predates document rewrite; document exact search now takes the same path. Composition’s “exactly one availability validation” rule lives on the change spec itself and is outside this dependency batch’s contradiction count.
- Composition verify lists canonical, config-relative, and absolute selectors for one source file or one document. Tests cover config-relative source files and project-relative documents. Canonical and absolute document selectors are not asserted at `provider.search`.

### `code-graph:document-model` versus dependencies

Merged search category:

- Documents remain first-class.
- `filePattern` keeps documents whose canonical `path` or `projectRelativePath` matches.
- Wildcards stay case-insensitive.
- Exact selectors accept canonical, config/project-relative, and absolute forms.

Implementation:

- SQLite and in-memory `searchDocuments` match `filePattern` against `path` and `projectRelativePath`.
- Use case applies the same keep rule as a safety net.
- Provider rewrite handles unique exact document selectors, including project-relative `docs/cli/search.md` → `root:docs/cli/search.md`.
- Document line ranges still use `split(/\r?\n/)`. Design keeps document snippet ranges out of the source-file `LineIndex` change.

Dependency fit:

- symbol-model document category and `root:` identities: compatible.
- graph-store document persistence and `searchDocuments`: compatible after the graph-store delta.
- Indexer document classification: unchanged and still the producer of searchable documents.

No contradiction with the audited dependency specs.

---

## Batch summary

| Spec                                |    Reqs | Change-relevant | Implemented | Partial | Discrepancies | Missing tests |           Change contradictions |
| ----------------------------------- | ------: | --------------: | ----------: | ------: | ------------: | ------------: | ------------------------------: |
| code-graph:symbol-model             |      24 |               7 |           7 |       0 |             1 |             2 |     0 runtime; 1 vocabulary gap |
| code-graph:staleness-detection      |      17 |               7 |           7 |       0 |             0 |             0 |                               0 |
| code-graph:resolve-symbol-reference |      11 |               6 |           5 |       1 |             0 |             0 |                               0 |
| code-graph:indexer                  |      38 |               6 |           6 |       0 |             0 |             0 |                               0 |
| code-graph:traversal                |      18 |               4 |           4 |       0 |             0 |             0 |                               0 |
| code-graph:get-graph-health         |      11 |               5 |           5 |       0 |             0 |             0 |                               0 |
| code-graph:index-project-graph      |       5 |               5 |           5 |       0 |             0 |             0 |                               0 |
| code-graph:get-spec-coverage        |       3 |               3 |           3 |       0 |             0 |             0 |                               0 |
| code-graph:get-change-spec-coverage |       5 |               5 |           5 |       0 |             0 |             0 |                               0 |
| code-graph:isolated-index-worker    |      16 |               4 |           4 |       0 |             0 |             0 |                               0 |
| **Total**                           | **148** |          **52** |      **51** |   **1** |         **1** |         **2** | **0 runtime; 1 vocabulary gap** |

### Change-spec consistency verdict

The merged change specs `code-graph:graph-store`, `code-graph:composition`, and `code-graph:document-model` do **not** contradict these ten dependency specs.

Observed implementation alignment with those change specs:

- File search pages persisted content at 512, verifies content in Code Graph, and builds snippets there.
- `--file` constrains symbols, source files, and documents.
- Unique exact document selectors rewrite to canonical document identity.
- Graph storage and lock paths remain `{configPath}/graph`.
- Search remains warn-not-block and does not index.

Issue counts for this batch:

- Discrepancies: **1** (symbol-model File node list omits `content`/`category`)
- Missing tests: **2**
- Change-spec contradictions: **0** runtime
- Specs with no change-introduced issues: **9 / 10**

---

# \_partial-globals.md

# Partial compliance audit: core:config, global specs, and listed dependencies

- **Change:** `graph-search-file-source-perf`
- **Change path:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **Report dir:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf/reports/20261223-120411`
- **Mode:** change-scoped audit of `core:config` plus assigned globals/dependencies
- **CLI:** `node packages/cli/dist/index.js ...`
- **Graph:** `state: current`, `stale: false`, `lastIndexedRef: f0a04e4ad`
- **Working tree:** implementation, tests, and docs for this change are uncommitted. Graph queries were used for discovery; source, tests, and docs were then read from the working tree.
- **Audit rule:** neither spec nor code is treated as automatically correct. Discrepancies list both interpretations.
- **User decision already recorded:** file-search line endings are a scoped `cli:graph-search` rule. Lone CR is **not** a line break because Tree-sitter does not treat CR as a line break. `default:_global/cross-platform` says text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. This tension is reported below with both sides. It is **not** treated as a newly introduced implementation bug: file search intentionally preserves archived lone-CR-inside-line behaviour.
- **DB location decision:** derived directories are `{configPath}/graph` and `{configPath}/tmp`. Live DB is `.specd/config/graph`. This change MUST NOT require moving the DB.

---

## Consistency question: lone CR vs `_global/cross-platform`

This remains the primary cross-spec finding for this change.

### Evidence from specs

**`default:_global/cross-platform` — Requirement: Line endings and encoding**

> Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. Content hashes, change detection, and marker files that record installed state MUST compute on content normalized to LF. Text written by specd MUST be UTF-8 without BOM, and readers MUST tolerate a leading BOM. Code MUST NOT use `os.EOL` to decide the format of persisted files.

**`default:_global/testing` — Requirement: Tests are POSIX- and Windows-compatible**

> When logical text identity matters (content hashes, “already installed” marker files), tests and production helpers under test MUST treat CRLF and lone CR as equivalent to LF so Windows checkouts do not spuriously fail.

**`default:_global/testing` — Requirement: Tests verify the cross-platform contract**

> tests MUST also verify the production rules defined by `_global/cross-platform`. Code that handles paths, names reaching disk, line endings, external processes, permissions, or file replacement MUST have tests that exercise the platform-specific branch

**Merged `cli:graph-search` — Requirement: Source line endings** (from `changes spec-preview`)

> Source-file match ranges and snippet previews SHALL treat LF (`\n`) and CRLF (`\r\n`) as equivalent line breaks. Indexed source content that differs only in those line endings SHALL produce identical 1-based `startLine`/`endLine` and identical `startColumn`/`endColumn` for corresponding occurrences. A `\r` that belongs to a CRLF pair MUST NOT increment the column. Offsets and columns SHALL remain UTF-16 code units.
>
> A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line. It SHALL remain inside the current line for both match ranges and snippet splitting. This file-search line model is the scoped rule for source-content locations in this command. Hash and marker normalization remain owned by `default:_global/cross-platform`.

Change design (`design.md` non-goals):

> No graph-wide lone-CR line breaks. Symbol lines, parser locations, symbol snippets, spec/document snippet ranges, `.gitignore` parsing, and `pyproject.toml` scanning stay as they are.
>
> Do not amend `default:_global/cross-platform`. File-search line endings are a scoped rule on `cli:graph-search`.

### Evidence from implementation

Graph search resolved `createLineIndex` at `packages/code-graph/src/application/use-cases/search-code-graph.ts:603` and `LineIndex` at line 580.

JSDoc on `LineIndex`: `Line breaks are \n and \r\n. A lone \r is not a line break.`

Line-start construction treats only `\n` (char code 10) as a break. Column mapping decrements when the previous code unit is `\r`, including a lone CR immediately before the offset. Snippet splitting keeps a lone CR inside the line.

Worked result for `ab\rneedle` / query `needle`:

- no `\n`, so `lineStarts = [0]`
- `needle` starts at offset 3
- previous code unit is `\r`, so column becomes `3 - 1 = 2`
- range is line 1, `startColumn` 2 — matches the merged `cli:graph-search` scenario and the test at `search-code-graph.spec.ts` lines 1103–1130

Hash helpers elsewhere already treat lone CR as equivalent to LF (`normalizeNewlines` in `packages/core/src/domain/services/normalize-newlines.ts` and `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts` rewrite both `\r\n` and lone `\r` to `\n`). That is a different operation from source-range line numbering.

Docs now state the scoped rule explicitly:

- `docs/cli/graph.md`: `A lone CR stays inside the line and is not a line break.`
- `docs/cli/cli-reference.md`: same sentence
- `docs/guide/code-graph.md`: same sentence

### Interpretation A — global cross-platform spec is the governing rule (spec-wrong vs code-wrong: **code and change spec may be wrong**)

If “CRLF, lone CR, and LF are equivalent” means every parser of disk-originated text must treat all three as line breaks, then:

- `cli:graph-search` contradicts `_global/cross-platform` by requiring that a lone CR MUST NOT start a new line.
- `createLineIndex` implements the change spec, and therefore also diverges from the global spec.
- Tests that lock `ab\rneedle` to line 1 / column 2 encode that divergence.
- Docs that say a lone CR is not a line break also contradict the literal global rule.

Supporting evidence for A:

- The global requirement names lone CR explicitly, alongside CRLF and LF.
- `_global/testing` also names lone CR for logical text identity, and requires tests to verify `_global/cross-platform` line-ending rules.
- Classic Mac / some Windows tools emit lone CR. A checkout that stored lone-CR files would get different line numbers than an LF copy of the same logical lines.

### Interpretation B — change spec and implementation are a scoped line-model (spec-wrong vs code-wrong: **global spec may be over-broad**)

If “equivalent” means text using any of those endings remains readable and comparable, while line-oriented source locations follow the repository’s existing LF/CRLF line model, then:

- `cli:graph-search` can specialize file-search line arithmetic without rewriting the global hashing rule.
- `createLineIndex` matches the merged change spec and the archived `split(/\r?\n/)` behavior.
- Lone CR remaining inside the line keeps file-search ranges aligned with parser locations, symbol snippets, and spec/document snippet ranges.
- `_global/cross-platform` verify scenario for line endings is **CRLF checkout does not change identity** and talks about hashes / change detection, not 1-based source columns.
- `_global/testing` scopes lone-CR equivalence to “logical text identity” for hashes and marker files.
- The change design records an explicit decision: keep archived LF/CRLF and lone-CR file-search behaviour; treating lone CR as a line break across the graph is deferred. Tree-sitter does not treat CR as a line break.
- `createLineIndex` still makes CRLF and LF produce identical public ranges, which is the Windows-checkout case the global verify scenario actually describes.

### Reviewer status

The two specs currently give opposite instructions for lone CR in file search:

| Source                                             | Lone CR starts a new line?                                           |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| `default:_global/cross-platform` (literal reading) | Yes — CRLF, lone CR, and LF MUST be equivalent                       |
| Merged `cli:graph-search`                          | No — lone CR MUST NOT start a new line                               |
| `createLineIndex` / `LineIndex`                    | No — only `\n` pushes a new line start                               |
| Tests / docs for this change                       | No — tests assert line 1; docs now say lone CR stays inside the line |

**User decision for this change:** lone CR stays as currently implemented. This finding remains open as a spec-consistency issue. It is **not** scored as a newly introduced implementation bug. Possible later resolutions, without treating either side as automatically wrong:

1. Treat this as a global-spec violation: change `cli:graph-search`, `createLineIndex`, tests, and docs so lone CR is a line break.
2. Treat this as an intentional scoped exception: amend `_global/cross-platform` (or add a documented exception) so source-location parsing may keep lone CR inside the line, while hashes still normalize lone CR to LF.
3. Treat “equivalent” as underspecified: clarify in the global spec whether equivalence means “same line breaks” or “same logical text after normalization.”

---

## Spec: core:config (change spec, merged preview)

Read via `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf core:config --format text`.

Delta (`deltas/core/config/spec.md.delta.yaml`) modifies only **Requirement: Config path and derived directories**. Archived `specs show core:config` still says `{specdPath}/graph` and `{specdPath}/tmp`. The merged preview is the audit source.

### Requirements Summary

`core:config` is the project configuration contract: discovery, cascade, schema, workspaces, graph path semantics, storage, derived directories, context, plugins, and startup validation.

This change’s delta rewrites only the derived-directory list:

- `{configPath}/graph` — graph persistence root used by code-graph backends
- `{configPath}/tmp` — temporary scratch directory for graph/indexing artifacts
- `{configPath}/tmp/change-locks` — change lock files (unchanged)

Verify scenarios now require:

- default layout: `specdPath` → `.specd`, `configPath` → `.specd/config`, derived dirs `{configPath}/graph` and `{configPath}/tmp`
- explicit `specdPath: custom-specd`: `configPath` → `custom-specd/config`, same derived-dir rule

Auditor constraints for this change:

- Live DB is `.specd/config/graph`
- Do not require moving the DB

### Implementation Status

| Requirement                                                                                                                                                                                   | Status                                        | Evidence                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Config file location and format                                                                                                                                                               | Unchanged / not in delta                      | Discovery, `--config`, VCS-bounded walk unchanged by this change.                                   |
| Privacy / env / actor / local cascade / schema / invalidation / workspaces / graph config / storage / plugins / context / approvals / logging / LLM / startup / legacy warnings / size limits | Unchanged / not in delta                      | No production edits in `FsConfigLoader` for these requirements.                                     |
| Workspace names and context patterns use the shared rules                                                                                                                                     | Unchanged                                     | Depends on `core:spec-id-format`. This change does not alter workspace-name validation.             |
| Config path and derived directories                                                                                                                                                           | **Implemented; spec now matches live layout** | See detailed evidence below.                                                                        |
| Change-locks under `{configPath}/tmp/change-locks`                                                                                                                                            | Implemented / unchanged                       | `FsChangeRepository` sets `this._locksPath = path.join(context.configPath, 'tmp', 'change-locks')`. |

**Derived-directory evidence**

1. Loader resolves:
   - `specdPath = path.resolve(configDir, data.specdPath ?? '.specd')`
   - `configPath = path.resolve(configDir, data.configPath ?? path.join(specdPath, 'config'))`
     (`packages/core/src/infrastructure/fs/config-loader.ts` lines 372–376)

2. Code Graph composition uses `config.configPath` as the storage root:
   - `createCodeGraphProvider`: `const storagePath = isSpecdConfig(options) ? options.configPath : options.storagePath`
   - SQLite open: `this.graphDir = join(storagePath, 'graph')`, `this.tmpDir = join(storagePath, 'tmp')`, `this.dbPath = join(this.graphDir, 'code-graph.sqlite')`
   - Index lock: `getGraphIndexLockPath(config)` → `join(resolve(config.configPath), 'graph', 'index.lock')`
   - CLI isolated index: `storageRoot: context.config.configPath`

3. Live filesystem in this repo:
   - `.specd/config/graph/code-graph.sqlite` exists (327831552 bytes, mtime 23 Dec 11:54)
   - `.specd/config/tmp` exists
   - `.specd/graph` does **not** exist

4. Design non-goal: `move the on-disk graph database` is out of scope. Aligning the spec to `{configPath}/graph` documents the live location; it does not require a move.

5. Docs already describe the live layout in `docs/guide/configuration.md` (`{configPath}/graph`, `{configPath}/tmp`) and `docs/guide/code-graph.md` (stores the graph in `.specd/config/graph/`).

### Discrepancies

1. **Archived spec vs live layout (resolved by this change’s delta, recorded for traceability).**
   - Archived `core:config`: `{specdPath}/graph` and `{specdPath}/tmp`.
   - Merged preview / implementation / live DB: `{configPath}/graph` and `{configPath}/tmp`.
   - Spec-wrong possibility (accepted by this change): archived spec drifted from the implemented config root.
   - Code-wrong possibility (rejected by design): implementation should have stored the DB under `.specd/graph`. That would require moving the live DB, which this change explicitly does not do.
   - Current merged spec matches implementation and the live DB. No remaining implementation mismatch on the derived-directory paths themselves.

2. **`docs/code-graph/services.md` `storageRoot` example uses the persistence directory, not the storage root.**
   - This change updated the example from `/absolute/path/to/.specd/graph` to `/absolute/path/to/.specd/config/graph`.
   - Implementation: `storageRoot` / `storagePath` is `config.configPath` (`.specd/config`). SQLite then joins `'graph'` onto that root. Passing `.specd/config/graph` would nest to `.specd/config/graph/graph`.
   - Spec-wrong possibility: `core:config` names `{configPath}/graph` as the persistence root, so a docs author could reasonably paste that path into `storageRoot`.
   - Docs-wrong possibility: `runIsolatedGraphIndex.storageRoot` is the graph storage root (`configPath`), not the SQLite directory. The previous `.specd/graph` example was also the persistence directory, not `specdPath`. The update moved from one persistence-dir example to the live persistence dir, and still does not match the API.
   - `packages/code-graph/README.md` correctly says storage is derived from `config.configPath`, with backend files under `.specd/config/graph`.

3. **Loader does not create or existence-check `{configPath}/graph` or `{configPath}/tmp`.**
   - Spec: loader MUST verify physical existence of resolved absolute directory paths in `SpecdConfig` (`specdPath`, storage staging paths, workspace paths). Graph/tmp are derived directories, not `SpecdConfig` fields.
   - Code: `checkDir` covers `specdPath`, storage paths, and workspace paths. SQLite `open` creates `graph` and `tmp` with `mkdirSync(..., { recursive: true })`.
   - Spec-wrong possibility: derived graph dirs are intentionally created by the backend on first open.
   - Code-wrong possibility: if “all resolved absolute directory paths” includes derived graph dirs, the loader should check or create them.
   - This predates the path-root rewrite; the delta did not add a create/check requirement.

### Test Coverage

`packages/core/test/infrastructure/fs/config-loader.spec.ts` (change-updated):

- `defaults configPath to .specd/config under the config directory` now also asserts `specdPath`, `path.join(config.configPath, 'graph')` → `.specd/config/graph`, and `tmp` → `.specd/config/tmp`. Uses `os.tmpdir()` + `path.join`.
- New `derives graph directories from an explicit specdPath config root` asserts `custom-specd/config/graph` and `custom-specd/config/tmp`.

These tests check path derivation. They do not open SQLite or assert that `code-graph.sqlite` is created under those directories. Backend placement is covered indirectly by existing provider/store tests that pass a storage root and by the live `.specd/config/graph` layout.

Change-locks placement is covered by existing `FsChangeRepository` tests (not rewritten by this delta).

### Missing Tests

- No test that `createCodeGraphProvider(specdConfig)` actually writes `code-graph.sqlite` under `{config.configPath}/graph` for the default and explicit-`specdPath` layouts. The new loader tests only join path strings.
- No test that `runIsolatedGraphIndex({ storageRoot: config.configPath })` locks `{configPath}/graph/index.lock`.
- New config-loader cases are not named `given … when … then …` (`default:_global/testing`).
- Verify scenario **configPath also defines change-locks directory** is not re-asserted in the updated config-loader file.

### Spec Dependency Chain

- `core:config` depends on `core:vcs-adapter-port`, `default:_global/architecture`, `core:spec-id-format`.
- Change specs `cli:graph-search`, `sdk:run-graph-search`, `code-graph:document-model`, `cli:graph-cli-context`, and `cli:entrypoint` depend on `core:config`.
- Downstream consumers of `configPath`: `createCodeGraphProvider`, `getGraphIndexLockPath`, CLI `runIsolatedGraphIndex`, `FsChangeRepository` locks.

### Summary counts

- Requirements reviewed: 30
- Implemented / unchanged-compliant for this change: 29
- Changed requirement implemented against merged spec: 1
- Discrepancies: 2 (services.md `storageRoot` example; optional derived-dir existence check). Archived-vs-live path drift is resolved by the delta and is not counted as an open implementation bug.
- Missing tests: 3

---

## Spec: default:\_global/architecture

### Requirements Summary (relevant subset)

- Packages with business logic use `domain` / `application` / `infrastructure`; inner layers never import outer layers.
- Domain is pure (no I/O).
- Application talks to the outside world only through ports.
- Rich entities enforce invariants; value objects expose behaviour, not structure.
- Ports with shared construction are abstract classes; all port methods are explicit methods.
- Stateless domain services are exported functions.
- Manual dependency injection; no IoC container.
- Optional `composition/` is the only layer that imports infrastructure.
- YAML validated at the infrastructure boundary.
- Adapter packages (`cli`, `mcp`, `plugin-*`) contain no business logic.
- One-way package DAG; CLI/MCP hosts import `@specd/sdk`.
- CLI MAY depend on `@specd/guide` as a delivery adapter.
- Curated public barrels; no concrete adapters on `"."`.

### Implementation Status

| Requirement                                         | Status                      | Evidence                                                                                                                                                                                                                            |
| --------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layered structure                                   | Implemented for this change | Search edits stay in `code-graph` application (`SearchCodeGraph`, `LineIndex`), sqlite infra (`searchDocuments` filePattern), CLI adapter, tests, and docs. `core:config` delta is spec-only; loader already resolved `configPath`. |
| Domain layer is pure                                | N/A / unchanged             | `source-search.ts` remains a domain VO file with no I/O.                                                                                                                                                                            |
| Application layer uses ports only                   | Implemented                 | `SearchCodeGraph` still depends on abstract `GraphStore`. `search-code-graph.ts` imports domain ports/VOs/services only.                                                                                                            |
| Rich domain entities                                | N/A                         | No entity changes.                                                                                                                                                                                                                  |
| Value objects expose behaviour                      | Implemented / unchanged     | `SourceContentCandidateQuery` remains a readonly data contract.                                                                                                                                                                     |
| Ports with shared construction are abstract classes | Unchanged                   | `GraphStore` remains an abstract class.                                                                                                                                                                                             |
| Pure functions for stateless domain services        | N/A                         | `createLineIndex` and `matchesSearchFilePattern` are application helpers.                                                                                                                                                           |
| Manual dependency injection                         | Implemented                 | `SearchCodeGraph` constructor still receives `GraphStore`. CLI still calls `runGraphSearch` from `@specd/sdk`.                                                                                                                      |
| Composition layer                                   | Implemented                 | `createCodeGraphProvider` derives `storagePath` from `config.configPath` and constructs the sqlite factory. Composition imports infrastructure lock helpers, which architecture permits.                                            |
| YAML validated at infrastructure boundary           | N/A / unchanged             | Config loader still validates YAML; this change did not alter that path.                                                                                                                                                            |
| Adapter packages contain no business logic          | Implemented                 | CLI `search.ts` resolves context, calls `runGraphSearch` once, and projects compact output. Ranking, line indexing, and `--file` filtering remain in Code Graph.                                                                    |
| No circular package dependencies                    | Implemented                 | `packages/cli/package.json` declares `@specd/sdk` and does not declare `@specd/core` or `@specd/code-graph`.                                                                                                                        |
| CLI guide delivery adapter                          | N/A                         | Unrelated.                                                                                                                                                                                                                          |
| Curated public package entry points                 | Implemented                 | New helpers remain module-private. Public barrels unchanged.                                                                                                                                                                        |

### Discrepancies

None found in the change implementation against architecture requirements.

Observation, not scored as a change regression: `GraphStore.storagePath` is a getter rather than an explicit method. That predates this change.

### Test Coverage

Architecture itself is structural. Application tests instantiate `SearchCodeGraph` with `InMemoryGraphStore`. SDK tests construct a typed `CodeGraphProvider`. Provider tests construct `createCodeGraphProvider` with a storage root.

### Missing Tests

- No architecture-specific tests are required for this change.
- This audit did not re-run lint.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`
- `core:config` and `code-graph:graph-store` depend on architecture.
- Hexagonal split: application use case vs sqlite infra. Document `--file` filtering now exists in both `SearchCodeGraph.execute` and `SQLiteGraphDatabase.searchDocuments`.

### Summary counts

- Requirements reviewed: 14
- Implemented / unchanged-compliant: 8
- N/A to this change: 6
- Discrepancies: 0
- Missing tests: 0

---

## Spec: default:\_global/conventions

### Requirements Summary (relevant subset)

- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). No `@ts-ignore` / `@ts-expect-error` without a co-located comment.
- ESM / `NodeNext`. Named exports only. `kebab-case.ts` source files; tests in mirrored `test/` as `.spec.ts`.
- No `any`; use `unknown` at boundaries.
- Explicit return types on public functions.
- Domain/application errors extend `SpecdError`.
- Private backing fields use `_`.
- Collection `list`/`search` return metadata first; content loaded on demand.
- Prefer `readonly` / `as const`.

### Implementation Status

| Requirement                               | Status                                         | Evidence                                                                                                                                              |
| ----------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript strict mode                    | Implemented                                    | `createLineIndex` guards indexed `lineStarts[mid]` / `lineStarts[k]`. No `@ts-ignore` observed in changed production files.                           |
| ESM only                                  | Implemented                                    | Changed packages remain `"type": "module"`. Imports keep `.js` suffixes.                                                                              |
| Named exports only                        | Implemented                                    | New helpers are private. Existing exports remain named.                                                                                               |
| File naming                               | Implemented                                    | `search-code-graph.ts`, `config-loader.spec.ts`, `graph-search.spec.ts` follow kebab-case / mirrored `test/`.                                         |
| No `any`                                  | Implemented in change-touched production files | Graph search of `search-code-graph.ts` for `: any` returned no file hits. `run-graph-search.spec.ts` graph search for `as any` returned no file hits. |
| Explicit return types on public functions | Implemented                                    | Public methods already annotated; new private helpers also annotated.                                                                                 |
| Error types                               | N/A / unchanged                                | No new core errors.                                                                                                                                   |
| Underscore backing fields                 | Unchanged                                      | SQLite `private graphDir` / `tmpDir` are not getter-backed public fields.                                                                             |
| Lazy loading — metadata before content    | Implemented / consistent                       | File search still uses persisted `FileNode.content`. `--snippet` remains opt-in. Search MUST NOT read live source files.                              |
| Immutability preference                   | Implemented                                    | New types use `readonly` arrays and fields.                                                                                                           |

### Discrepancies

None found in the changed production code for the `any` ban.

Observation: `graph-cli-context.spec.ts` still uses `} as never` and `{} as CodeGraphProvider` in mocks. That is a test-file typing smell, not a production `any` annotation. Test ESLint currently exempts some `any` rules; `_global/conventions` still forbids `any`.

### Test Coverage

Conventions are mostly compile/lint enforced. This audit did not re-run `pnpm typecheck` or `pnpm lint`.

### Missing Tests

- No dedicated convention tests; enforcement is `tsc` + ESLint.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`, plus a link to `default:_global/error-handling-conventions`.
- `default:_global/eslint` and `default:_global/docs` depend on conventions.
- Change specs do not override these language rules.

### Summary counts

- Requirements reviewed: 10
- Implemented / unchanged-compliant: 8
- N/A: 2
- Discrepancies: 0 (production). Test-mock casts noted under testing.
- Missing tests: 0

---

## Spec: default:\_global/testing

### Requirements Summary (relevant subset)

- Vitest only; tests in mirrored `test/` with `.spec.ts`.
- Unit-test use cases with mocked ports; no FS/network in unit tests.
- Port mocks fully implement the port; no partial mocks with `as unknown as Port`; unused methods throw `new Error('not implemented')`.
- Infra integration uses unique `os.tmpdir()` dirs and cleanup.
- Tests POSIX- and Windows-compatible; `node:path`; no sole `chmod 0o000`.
- Logical text identity treats CRLF and lone CR as equivalent to LF.
- Tests must also verify `_global/cross-platform` production rules.
- Given/When/Then names; no snapshots.

### Implementation Status

| Requirement                                   | Status              | Evidence                                                                                                                                                                                                                                                                      |
| --------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test runner                                   | Implemented         | Updated cases use Vitest `describe` / `it` / `expect` / `vi`.                                                                                                                                                                                                                 |
| Unit tests for domain and application layers  | Implemented         | Code-graph search tests call `SearchCodeGraph` against `InMemoryGraphStore`. Config-loader tests are infrastructure integration tests and correctly use a real temp dir.                                                                                                      |
| Port mocks are typed                          | Partial             | `run-graph-search.spec.ts` uses `createMockGraphProvider` and `notImplemented()` for unused **kernel** members. Unused **provider** methods remain `vi.fn()` stubs. `graph-cli-context.spec.ts` still mocks `createVcsAdapter` with `as never` and `{} as CodeGraphProvider`. |
| Integration tests for infrastructure adapters | Implemented         | Config-loader tests use `mkdtemp(path.join(os.tmpdir(), ...))` and `afterEach` cleanup. SQLite clamp test uses `mkdtempSync(join(tmpdir(), ...))`.                                                                                                                            |
| Tests are POSIX- and Windows-compatible       | Partial             | New config-loader assertions use `path.join`. Line-ending fixtures are in-memory strings. Graph-cli-context bootstrap test still uses POSIX `'/repository'`.                                                                                                                  |
| Fixtures are valid on Windows                 | Partial             | Config-loader and SQLite tests do not hardcode `/tmp`. Some CLI context fixtures still use POSIX absolute strings.                                                                                                                                                            |
| Tests verify the cross-platform contract      | Partial / contested | LF/CRLF identity is tested. Lone CR is tested as a **non**-break, matching the change spec and recorded user decision.                                                                                                                                                        |
| Test naming                                   | Partial             | New/updated code-graph line-ending cases use `given … when … then …`. CLI, SDK, config-loader, SQLite clamp, provider, and handle-error tests do not.                                                                                                                         |
| No snapshot tests                             | Implemented         | Assertions are explicit. No `toMatchSnapshot` / `toMatchInlineSnapshot` in the inspected changed test files.                                                                                                                                                                  |

### Discrepancies

1. **Lone CR vs “CRLF and lone CR equivalent to LF” / “tests verify cross-platform”.** Same consistency question. Testing spec’s lone-CR sentence is scoped to hashes and marker files. File-search ranges are a different identity. User decision: keep current lone-CR implementation. Finding still recorded. Not scored as a new implementation bug.
   - Spec-wrong possibility: testing spec over-applies hash identity to source ranges.
   - Code/test-wrong possibility: tests should assert lone-CR/LF/CRLF range identity.

2. **SDK provider mock unused methods do not throw.**
   - Spec: unused port methods throw `new Error('not implemented')`.
   - Code: unused `CodeGraphProvider` methods are `vi.fn()`. Kernel unused members do throw.
   - Interpretation A: testing-spec violation in the rewritten SDK tests.
   - Interpretation B: `vi.fn()` still implements every method; accidental calls surface as unexpected `undefined`.

3. **CLI/SDK/core tests touched by this change do not use Given/When/Then names.**
   - Spec: behaviour tests follow `"given <state>, when <action>, then <outcome>"`.
   - Code: `config-loader.spec.ts` uses `defaults configPath to .specd/config under the config directory` and `derives graph directories from an explicit specdPath config root`. CLI tests use `exits with code 3 when…`. SDK tests use `forwards file match range…`. SQLite uses `clamps a source-content candidate page size above 512`.
   - Interpretation A: naming violation on tests this change added or edited.
   - Interpretation B: many of those names pre-exist; only the new config-loader case and some search cases were added. Code-graph line-ending tests do comply.

4. **`graph-cli-context.spec.ts` partial mocks.**
   - Spec: port mocks implement the port fully; no `as unknown as Port`.
   - Code: `createVcsAdapter` mock is `as never`; `withOpenGraphProvider` callback receives `{} as CodeGraphProvider`.
   - Interpretation A: testing-spec violation in a file this change tracks.
   - Interpretation B: these casts pre-exist the graph-search work; the file was updated for provider lifecycle, not rewritten as a full mock suite.

### Test Coverage

Present and relevant:

- Config-loader derived `{configPath}/graph` and `{configPath}/tmp` for default and explicit `specdPath`.
- LF vs CRLF identical ranges; CRLF `\r` does not increment column; lone CR stays on line 1 with `startColumn` 2.
- Snippets for LF/CRLF join with `\n`; lone-CR snippet retains `\r`.
- SQLite candidate page clamp above 512.
- CLI exit 3 on open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`.
- SDK forwards file match ranges unchanged.

### Missing Tests

- Backend assertion that the live sqlite file is created under `{configPath}/graph`.
- Combined LF vs CRLF ranking/suppression in one result set.
- Lone-CR vs LF/CRLF line-number equivalence, if Interpretation A is accepted.
- Given/When/Then rename of new config-loader / CLI / SDK cases, if the naming rule is applied strictly to this change.
- Assertion that unused SDK provider mock methods throw, if the strict testing-spec reading is accepted.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`.
- Merged `cli:graph-search` verify scenarios for LF/CRLF and lone CR are covered by Given/When/Then code-graph tests. Those tests intentionally encode the change-spec lone-CR rule rather than the literal global rule.
- Merged `core:config` verify scenarios for derived directories are covered by the updated config-loader tests at the path-join level.

### Summary counts

- Requirements reviewed: 9
- Implemented: 4
- Partial: 5
- N/A: 0
- Discrepancies: 4
- Missing tests: 5

---

## Spec: default:\_global/docs

### Requirements Summary (relevant subset)

- Docs live under `docs/` in the prescribed tree.
- `docs/guide/` requires `title`, `description`, integer `sidebar_position`.
- Code Graph capabilities MUST be prominently documented.
- Every CLI command has a `docs/cli/` page; **output contract changes MUST update the corresponding documentation in the same change**.
- `docs/cli/cli-reference.md` is explicitly listed when a CLI output contract changes.
- JSDoc on functions/methods/classes/types/interfaces.
- Documentation stays aligned when public contracts change; follow-up-only doc fixes are rejected.
- Configuration docs MUST match core implementation (`docs/guide/` requirement).

Change-spec documentation requirement (`cli:graph-search`): CLI `--help`, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` SHALL document compact schema, `otherMatches`, `--detailed`, `--docs`, and `--file`.

### Implementation Status

| Requirement                             | Status                                 | Evidence                                                                                                                                              |
| --------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory structure                     | Implemented                            | Updates are in `docs/cli/cli-reference.md`, `docs/cli/graph.md`, `docs/guide/code-graph.md`, and `docs/code-graph/services.md`.                       |
| User guide frontmatter                  | Implemented                            | `docs/guide/code-graph.md` still has `title`, `description`, `sidebar_position: 10`.                                                                  |
| Code Graph prominently documented       | Implemented                            | Guide still documents indexing, search, and `.specd/config/graph/`.                                                                                   |
| CLI documentation / output contract     | Implemented for the named files        | Compact `line`/`col`/`text`, `--docs`, `--detailed`, `otherMatches`, `--file` covering symbols/files/documents, LF/CRLF, and lone CR are documented.  |
| Configuration docs match core           | Implemented for derived graph dirs     | `docs/guide/configuration.md` already documents `{configPath}/graph` and `{configPath}/tmp`. Merged `core:config` now matches that guide.             |
| JSDoc on all symbols                    | Implemented for new production helpers | `matchesSearchFilePattern`, `LineIndex`, `createLineIndex`, nested `resolve`, `isTypedCliError`, `formatFromArgv` have JSDoc. Tests are JSDoc-exempt. |
| Docs stay aligned with contract changes | Partial                                | Search docs updated. `docs/code-graph/services.md` `storageRoot` example still names the persistence directory rather than `configPath`.              |
| ADR creation                            | Observation                            | Design chose a non-obvious line-ending rule and rejected graph-wide lone CR. No new ADR was added. This may be restoration of archived behaviour.     |

### Docs check

**`docs/cli/cli-reference.md`**

- `--file` now filters symbols, source files, and documents.
- Compact files: `line`, `col`, `text`.
- `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks. A lone CR stays inside the line and is not a line break.`

**`docs/cli/graph.md`**

- Options table now includes `--documents`, `--file`, `--snippet`, `--kind`, `--docs`, `--detailed`.
- Files bullet includes LF/CRLF equivalence and lone-CR non-break.

**`docs/guide/code-graph.md`**

- `--file` documented.
- `--files` compact hits: `line`, `col`, `text`.
- Lone CR stays inside the line.

**`docs/guide/configuration.md`**

- `{configPath}/graph` and `{configPath}/tmp` already documented. No further edit required for the spec-path alignment.

**`docs/code-graph/services.md`**

- Example changed from `.specd/graph` to `.specd/config/graph`.
- CLI actually passes `storageRoot: context.config.configPath` (`.specd/config`). See `core:config` discrepancy 2.

**`docs/core/config.md`**

- Still a plugin/init summary. It does not document derived graph directories. `docs/guide/configuration.md` owns that user-facing contract.

### Discrepancies

1. **`docs/code-graph/services.md` `storageRoot` example.** Same finding as `core:config` discrepancy 2. Docs-wrong vs API; alternatively the isolated-index spec/docs never distinguished storage root from persistence dir.

2. **Docs document the scoped lone-CR rule.** Aligns with Interpretation B and the recorded user decision. Under Interpretation A, docs also fail the global cross-platform rule. Even under Interpretation B, `_global/cross-platform` itself was not amended, matching the design non-goal.

3. **Possible missing ADR** for the lone-CR line-model decision. Both sides: the decision is non-obvious and rejected a real alternative; it is also restoration of archived behaviour.

### Test Coverage

Docs requirements are not unit-tested. CLI help tests assert schema/help text, not the docs files.

### Missing Tests

- No automated docs assertion that the three search docs mention LF/CRLF and lone-CR non-break.
- No docs test that `services.md` `storageRoot` equals `configPath`.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/conventions`.
- `cli:graph-search` names the concrete search doc targets, all of which were updated.
- `core:config` derived-directory rewrite is consistent with `docs/guide/configuration.md` and `docs/guide/code-graph.md`. The remaining docs gap is the isolated-index `storageRoot` example.

### Summary counts

- Requirements reviewed: 12 (change-relevant subset)
- Implemented: 8
- Partial: 2
- N/A / unchanged project-wide: 2
- Discrepancies: 3
- Missing tests: 2

---

## Spec: default:\_global/eslint

### Requirements Summary (relevant subset)

- No `any`; named exports; explicit public return types; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces, including internal helpers: description, `@param`, `@returns` (omit for void), `@throws` when applicable.
- Layer boundaries via `no-restricted-imports`.
- Tests exempt from JSDoc; `dist/` and `node_modules/` excluded.
- Lint errors resolved before commit.

### Implementation Status

| Requirement                         | Status                                                   | Evidence                                                                                                                                                                                                                                                                                            |
| ----------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `any`                            | Implemented in changed production files                  | No `: any` / `as any` found in `search-code-graph.ts`. SDK search tests contain no `as any`.                                                                                                                                                                                                        |
| Named exports only                  | Implemented                                              | New helpers are not exported.                                                                                                                                                                                                                                                                       |
| Explicit return types on public API | Implemented                                              | Public methods annotated; new private helpers annotated.                                                                                                                                                                                                                                            |
| Kebab-case filenames                | Implemented                                              | Changed source files remain kebab-case.                                                                                                                                                                                                                                                             |
| JSDoc on all functions and classes  | Implemented for inspected new/changed production symbols | `matchesSearchFilePattern` has description, both `@param`s, and `@returns`. `LineIndex`, `createLineIndex`, nested `resolve`, `isTypedCliError`, `withProvider` likewise. `SQLiteGraphDatabase.searchDocuments` already had JSDoc; the new `filePattern` branch did not require a signature change. |
| Layer boundary enforcement          | Implemented                                              | Application search file still imports domain ports/services/VOs only.                                                                                                                                                                                                                               |

This audit did not re-run `pnpm lint`. Status is from source inspection.

### Discrepancies

None found in the new production symbols.

Observation: `matchesSearchFilePattern` has no `@throws`. `new RegExp(...)` can throw `SyntaxError` for some patterns. ESLint `jsdoc/require-throws` may or may not flag this; lint was not re-run.

Observation: `packages/cli/src/handle-error.ts` `CliErrorOptions` still has an empty `/** */` block. That file is in the change’s tracked set, but the empty comment predates this search work unless the file was otherwise edited.

### Test Coverage

ESLint is the enforcement mechanism. Test helpers are in `*.spec.ts` and exempt from JSDoc.

### Missing Tests

- Lint was not executed in this read-only audit.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/conventions`.
- Enforces architecture layer import rules.
- Change specs do not override JSDoc or layer-boundary rules.

### Summary counts

- Requirements reviewed: 6
- Implemented: 6
- Discrepancies: 0
- Missing tests: 0 (lint run not part of this partial)

---

## Spec: default:\_global/cross-platform

### Requirements Summary (relevant subset)

- Equivalent production behaviour on macOS, Linux, and Windows.
- Paths via `node:path`; logical IDs keep `/`.
- No case-sensitivity assumptions; disk names Windows-valid.
- **Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.**
- Hashes / markers normalize to LF; UTF-8 without BOM on write; readers tolerate BOM.
- Portable process spawning; no POSIX-only permission/symlink assumptions; atomic replace; OS dirs from `os.*`.
- Tests and the three-OS CI job enforce these rules.

### Implementation Status

| Requirement                            | Status                                                       | Evidence                                                                                                                                                                                                               |
| -------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portability is a baseline requirement  | Partial / contested                                          | LF vs CRLF file-search output is implemented and tested as identical. Lone CR is intentionally **not** treated as a line break. See consistency question.                                                              |
| Filesystem paths                       | Implemented for derived dirs; partial for `--file` wildcards | Graph/tmp/lock paths use `path.join` / `node:path`. Exact `--file` selectors are resolved through `resolveFileSelector`. Wildcard `--file` patterns are matched as raw strings against `/`-normalized canonical paths. |
| Case sensitivity                       | Implemented for `--file` matching                            | `matchesSearchFilePattern` and SQLite document/symbol filters use case-insensitive anchored regex (`'i'`).                                                                                                             |
| Names valid on every platform          | N/A                                                          | No new disk names.                                                                                                                                                                                                     |
| Line endings and encoding              | **Discrepancy / consistency finding**                        | CRLF and LF ranges/snippets are equivalent. Lone CR is not treated as a line break. Hash helpers still normalize lone CR to LF.                                                                                        |
| Processes and shell                    | N/A                                                          | No process spawning added by search. Isolated index worker is unchanged in contract.                                                                                                                                   |
| Permissions and symlinks               | N/A                                                          | Unchanged.                                                                                                                                                                                                             |
| File locking, replacement, path length | Unchanged / compliant for graph lock path                    | Lock path is `join(configPath, 'graph', 'index.lock')`.                                                                                                                                                                |
| Directories and environment            | Implemented                                                  | Config loader uses `path.resolve`. Tests use `os.tmpdir()`. Live graph dir is under project `.specd/config`, not a hardcoded `/tmp`.                                                                                   |
| Enforcement                            | Partial                                                      | New Vitest cases cover LF/CRLF identity and lone-CR non-break.                                                                                                                                                         |

### Discrepancies

1. **Lone CR line-break policy (primary).**
   - Global spec: CRLF, lone CR, and LF MUST be equivalent when parsing text read from disk.
   - Change spec + `createLineIndex` + tests + docs: lone CR MUST NOT start a new line.
   - Both interpretations are in the consistency section above.
   - User already decided lone CR stays as currently implemented. **Do not treat this as a newly introduced implementation bug.**

2. **Wildcard `--file` patterns are not slash-normalized.**
   - Global spec: production behaviour MUST be equivalent on Windows; logical identifiers persist `/`.
   - Code: wildcard selectors skip exact-path resolution and are matched as raw strings. A Windows user passing `--file "*\\composition\\*"` would keep backslashes, while indexed paths use `/`.
   - Spec-wrong possibility: `--file` wildcards are documented as `*` globs over repository paths that already use `/`.
   - Code-wrong possibility: wildcard selectors should normalize `\` to `/` the same way exact selectors do.
   - This matcher dialect predates the change in SQLite `searchSymbols`; this change reuses it for documents and application-level filtering.

### Test Coverage

Present:

- LF vs CRLF identical ranges.
- Lone CR stays on line 1 with `startColumn` 2.
- Config-loader derived paths use `path.join`.

Absent relative to a strict global reading:

- No test that a lone-CR copy of a multi-line file yields the same line numbers as LF/CRLF copies.
- No test that a backslash wildcard `--file` matches `/`-normalized graph paths.

### Missing Tests

- If Interpretation A is accepted: add LF / CRLF / lone-CR equivalence tests for file-search ranges and snippets.
- If Interpretation B / the recorded user decision is accepted: current lone-CR tests match the change spec.
- Windows-path test for wildcard `--file` if slash-normalization is required.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`
- `default:_global/testing` depends on this spec.
- `cli:graph-search` Source line endings is the change-level specialization that currently conflicts with the literal global rule.
- Hash/marker normalization remains owned by this global spec, as the change spec itself states.

### Summary counts

- Requirements reviewed: 10
- Implemented: 3
- Partial / contested: 3
- N/A: 4
- Discrepancies: 2
- Missing tests: 2

---

## Spec: default:\_global/error-handling-conventions

### Requirements Summary (relevant subset)

- User-facing errors follow the Specd Error Contract (`specd: true`, stable `code`, actionable message).
- Core and dependent packages extend `SpecdError`.
- `UPPER_SNAKE_CASE` codes; optional metadata; JSDoc on error classes.
- Expected validation failures MUST NOT use generic `Error`.

### Implementation Status

| Requirement              | Status                                | Evidence                                                                                                 |
| ------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Specd Error Contract     | Implemented / unchanged               | No new error classes. CLI `isTypedCliError` recognizes `SpecdError` or `specd === true`.                 |
| core Mandate             | N/A / unchanged                       | Core config errors still extend `SpecdError` (`ConfigValidationError`, `StorageDirectoryNotFoundError`). |
| Monorepo Package Mandate | N/A                                   | No new code-graph errors.                                                                                |
| Error Code Naming        | Unchanged                             | Existing `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` remain `UPPER_SNAKE_CASE`.                              |
| Actionable Messaging     | Unchanged                             | Store/provider failures still propagate.                                                                 |
| Metadata Extraction      | N/A                                   | Unchanged.                                                                                               |
| JSDoc Documentation      | Implemented for inspected CLI helpers | `isTypedCliError` and `handleError` have JSDoc. No new error classes.                                    |

CLI `search.ts` still routes failures through `handleError`. Merged `cli:graph-search` requires exit 3 for open failure, busy, and stale; tests cover those paths. `cli:entrypoint` depends on this spec; this change implements the existing structured-error path rather than rewriting it.

### Discrepancies

None.

### Test Coverage

- CLI: provider open failure exits 3.
- CLI: `GRAPH_BUSY` after open exits 3.
- CLI: `GRAPH_PROVIDER_STALE` after open exits 3.
- `handle-error.spec.ts` remains the structured-error suite; names are not Given/When/Then (testing-spec issue, not an error-contract issue).

### Missing Tests

None required by this global spec beyond the change-spec exit-3 scenarios, which exist.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/conventions`.
- `cli:entrypoint` depends on this spec.
- Change spec `cli:graph-search` error cases depend on the existing infrastructure error path.

### Summary counts

- Requirements reviewed: 7
- Implemented / N/A: 7
- Discrepancies: 0
- Missing tests: 0

---

## Spec: core:vcs-adapter-port

`core:config` depends on this spec because configuration discovery is bounded by the VCS root.

### Requirements Summary (relevant subset)

- `VcsAdapter` is an abstract class with `cwd`.
- `rootDir()` returns an absolute repository root and throws outside a VCS repo.
- `branch()`, `isClean()`, `ref()`, `refAt()`, `show()`, `modifiedFiles()`, `identity()`, static `detect()`.
- `NullVcsAdapter` fallback.
- Public export from `@specd/core`.

### Implementation Status

| Requirement                                            | Status                 | Evidence                                                                                                |
| ------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------- |
| Abstract class base / public export / method contracts | Unchanged              | This change does not edit `VcsAdapter` or concrete adapters.                                            |
| Config discovery uses VCS bounding                     | Unchanged / consistent | `FsConfigLoader` still uses `this.rootPath` for VCS-root containment of `configPath` and storage paths. |
| Graph CLI bootstrap                                    | Unchanged in contract  | `resolveGraphCliContext` still uses `createVcsAdapter` for bootstrap root. Tests mock that adapter.     |

### Discrepancies

None introduced by this change.

Observation: `graph-cli-context.spec.ts` mocks `createVcsAdapter` with a partial object. That is a testing-spec issue, not a port-contract change.

### Test Coverage

Existing config-loader tests cover VCS-root rejection (`configPath resolves outside VCS root`). This change did not add VCS adapter tests.

### Missing Tests

- None required of this port for the graph-search / config-path alignment.

### Spec Dependency Chain

- Depends on `default:_global/architecture` and `core:vcs-adapter`.
- `core:config` depends on this port for discovery bounding.

### Summary counts

- Requirements reviewed: 12
- Implemented / unchanged-compliant: 12
- Discrepancies: 0
- Missing tests: 0

---

## Spec: core:spec-id-format

`core:config` depends on this spec for workspace names, capability-path segments, and `parseSpecPattern`.

### Requirements Summary (relevant subset)

- Canonical `workspace:capabilityPath` format.
- Bare-path shorthand normalized at use-case boundaries.
- Shared workspace-name and segment rules, including Windows device names.
- Single validator `parseSpecId`.
- Delivery adapters MUST NOT normalize spec IDs themselves.

### Implementation Status

| Requirement                               | Status     | Evidence                                                                                                                                                               |
| ----------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canonical format / parsing / shared rules | Unchanged  | This change does not edit `parseSpecId`, workspace-name validation, or config pattern parsing.                                                                         |
| Graph search identities                   | Consistent | Search results continue to use workspace-qualified canonical paths (`code-graph:src/...`) and project-relative paths. CLI does not re-parse spec IDs for graph search. |
| Config workspace names                    | Unchanged  | Loader still uses `isValidWorkspaceName`.                                                                                                                              |

### Discrepancies

None introduced by this change.

### Test Coverage

No new spec-id tests were required. Existing config-loader workspace-name tests remain.

### Missing Tests

- None required for this change’s config-path and search work.

### Spec Dependency Chain

- `core:config` depends on this spec.
- Graph search uses workspace-qualified file identities defined by Code Graph, not spec IDs, except for the specs category.

### Summary counts

- Requirements reviewed: 14 (relevant subset of a large spec; remaining requirements are unrelated to this change)
- Implemented / unchanged-compliant: 14
- Discrepancies: 0
- Missing tests: 0

---

## Spec: core:composition

Assigned as a listed dependency. `core:config` is consumed by composition (`ConfigLoader`, `SpecdConfig`). Hosts obtain graph providers through SDK/code-graph composition, not by constructing core adapters.

### Requirements Summary (relevant subset)

- Use-case factories are the unit of composition.
- Canonical `createX(deps)` and convenience `createX(config, options?)`.
- Shared composition resolver.
- `ConfigLoader` / `ConfigWriter` are application ports; hosts use factories.
- `SpecdConfig` is a plain typed object, including `configPath`.
- Kernel does not wire config mutation.
- Public barrels; CLI/MCP depend on `@specd/sdk`.

### Implementation Status

| Requirement                          | Status                  | Evidence                                                                                                                                                                    |
| ------------------------------------ | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SpecdConfig is a plain typed object  | Implemented / unchanged | `SpecdConfig.configPath` remains a readonly string. Derived graph dirs are not extra config fields.                                                                         |
| ConfigLoader is an application port  | Unchanged               | Hosts still load config through the loader port.                                                                                                                            |
| Graph provider storage from config   | Implemented             | `createCodeGraphProvider(SpecdConfig)` uses `options.configPath`. That is code-graph composition, consistent with core composition’s “config in, wired provider out” model. |
| Hosts import SDK                     | Implemented             | CLI `search.ts` and `index-graph.ts` import from `@specd/sdk`. `packages/cli/package.json` depends on `@specd/sdk`.                                                         |
| Kernel does not expose config writer | Unchanged               | No kernel mutation changes.                                                                                                                                                 |

### Discrepancies

None found against core composition for this change.

Note: `createCodeGraphProvider` lives in `@specd/code-graph`, not `@specd/core`. Core composition still requires hosts to go through SDK. CLI `graph index` calls `runIsolatedGraphIndex` from `@specd/sdk` with `storageRoot: context.config.configPath`.

### Test Coverage

- Provider tests construct `createCodeGraphProvider` with an explicit `storagePath`.
- Config-loader tests assert resolved `configPath`.
- No new core composition factory tests were required.

### Missing Tests

- No test that a host passing `SpecdConfig` into `createCodeGraphProvider` opens sqlite under `{configPath}/graph`. Existing provider tests use the standalone `storagePath` overload.

### Spec Dependency Chain

- Core composition exposes `SpecdConfig` produced by the config loader defined in `core:config`.
- Change specs depend on `core:config` and, for search, on `code-graph:composition` / `sdk:run-graph-search`.

### Summary counts

- Requirements reviewed: 16 (relevant subset)
- Implemented / unchanged-compliant: 16
- Discrepancies: 0
- Missing tests: 1

---

## Cross-cutting notes

### core:config path alignment vs live DB

| Location                           | Graph persistence root                       |
| ---------------------------------- | -------------------------------------------- |
| Archived `core:config`             | `{specdPath}/graph` → `.specd/graph`         |
| Merged change spec                 | `{configPath}/graph` → `.specd/config/graph` |
| `createCodeGraphProvider` + SQLite | `join(configPath, 'graph')`                  |
| Live repo                          | `.specd/config/graph/code-graph.sqlite`      |
| `.specd/graph`                     | absent                                       |

The spec delta documents the implemented layout. No DB move is required or present.

### Change implementation vs merged `cli:graph-search` line-ending requirement

For LF/CRLF and lone-CR **file search**, implementation matches the merged change spec. The open issue is conformance of that change spec to `_global/cross-platform`, not a mismatch between `createLineIndex` and `cli:graph-search`. The user already decided lone CR stays as currently implemented. This is not a newly introduced implementation bug.

### JSDoc / no any / tests / docs (auditor checklist)

| Check                                                                             | Result                                                                                                                                                                    |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JSDoc on new helpers (`matchesSearchFilePattern`, `LineIndex`, `createLineIndex`) | Present, with description, `@param`, `@returns`                                                                                                                           |
| No `any` in changed production search code                                        | Confirmed by inspection / graph search                                                                                                                                    |
| Tests Given/When/Then                                                             | Code-graph line-ending tests comply. CLI, SDK, config-loader, SQLite clamp tests do not                                                                                   |
| Docs updates                                                                      | Search docs updated, including lone-CR sentence. Config guide already had `{configPath}/graph`. `services.md` `storageRoot` example still names the persistence directory |

### Known decisions verified, not assumed

| Decision                                                     | Result                                                                                                                                                                                             |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Derived dirs are `{configPath}/graph` and `{configPath}/tmp` | Confirmed in merged spec, loader-derived `configPath`, SQLite join, lock path, tests, live DB                                                                                                      |
| Live DB is `.specd/config/graph`                             | Confirmed on disk                                                                                                                                                                                  |
| Do not require moving the DB                                 | Confirmed: design non-goal; `.specd/graph` absent; implementation already uses configPath                                                                                                          |
| Lone CR is not a line break in file search                   | Confirmed in `createLineIndex`, merged `cli:graph-search`, tests, and docs. Contradicts a literal reading of `_global/cross-platform`. Both sides recorded. Not scored as a new implementation bug |

---

## Aggregate summary counts

| Spec                                         | Reviewed | Implemented / compliant | Partial / contested |    N/A | Discrepancies | Missing tests |
| -------------------------------------------- | -------: | ----------------------: | ------------------: | -----: | ------------: | ------------: |
| `core:config`                                |       30 |                      29 |                   1 |      0 |             2 |             3 |
| `default:_global/architecture`               |       14 |                       8 |                   0 |      6 |             0 |             0 |
| `default:_global/conventions`                |       10 |                       8 |                   0 |      2 |             0 |             0 |
| `default:_global/testing`                    |        9 |                       4 |                   5 |      0 |             4 |             5 |
| `default:_global/docs`                       |       12 |                       8 |                   2 |      2 |             3 |             2 |
| `default:_global/eslint`                     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| `default:_global/cross-platform`             |       10 |                       3 |                   3 |      4 |             2 |             2 |
| `default:_global/error-handling-conventions` |        7 |                       7 |                   0 |      0 |             0 |             0 |
| `core:vcs-adapter-port`                      |       12 |                      12 |                   0 |      0 |             0 |             0 |
| `core:spec-id-format`                        |       14 |                      14 |                   0 |      0 |             0 |             0 |
| `core:composition`                           |       16 |                      16 |                   0 |      0 |             0 |             1 |
| **Total**                                    |  **140** |                 **115** |              **11** | **14** |        **11** |        **13** |

**Highest-priority consistency finding:** lone CR. `_global/cross-platform` says CRLF, lone CR, and LF MUST be equivalent when parsing disk text. Merged `cli:graph-search`, `LineIndex`, tests, and docs require and implement the opposite for file-search lines. The user already decided lone CR stays as currently implemented for this change; the contradiction is still recorded. It is not treated as a newly introduced implementation bug.

**Config-path finding:** merged `core:config` now matches implementation and the live DB at `.specd/config/graph`. The change does not require moving the DB.

**Secondary findings:** `docs/code-graph/services.md` `storageRoot` example points at `.specd/config/graph` while the API storage root is `configPath` (`.specd/config`); testing-spec gaps (Given/When/Then outside code-graph, SDK mock throw policy, graph-cli-context partial mocks); wildcard `--file` slash-normalization on Windows.
