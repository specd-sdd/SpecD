# Partial audit: change specs

Change: `graph-search-file-source-perf`  
Batch: `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`  
Mode: read-only. Specs loaded via `changes spec-preview` (merged). Verify loaded via `spec-preview --artifact verify`. Graph `stale: false`, `contentFresh: true`.

Known-fact verification (checked against code and tests, not assumed):

| Fact                                                                                                                    | Result                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File search uses LineIndex; LF/CRLF only; lone CR stays in the line                                                     | Confirmed. `createLineIndex` splits only on `\n` (char 10); CRLF column subtracts 1 when the previous char is `\r`. Tests cover LF/CRLF identity, lone CR `startColumn: 2`, and snippet CR retention.                                                                                                                                                                                                                  |
| `searchFiles` requests candidate pages of 512 and exhausts the cursor                                                   | Confirmed. `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512`; loop continues while `nextCursor` is defined; repeated cursor is consumed once.                                                                                                                                                                                                                                                                                 |
| Store clamps `Math.min(query.limit, 512)`                                                                               | Confirmed in `SQLiteGraphDatabase.searchSourceCandidates`. SQLite test requests 513 and receives 512 plus `nextCursor`.                                                                                                                                                                                                                                                                                                |
| Candidate query has no snippet preference                                                                               | Confirmed. `SourceContentCandidateQuery` has no snippet field; use-case test spies the query.                                                                                                                                                                                                                                                                                                                          |
| `--file` filters every symbol lane including public bindings and exact qualified targets via `matchesSearchFilePattern` | Confirmed as a keep-if-any-lane-matches filter. Declarations, hits, and public-binding surfaces are checked. Exact qualified targets keep a hit when a declaration path **or** `target.surface` matches.                                                                                                                                                                                                               |
| Compact JSON uses `omitted`; detailed uses `omittedCounts`                                                              | Confirmed when counts are non-zero. Compact omits the `omitted` key entirely when every count is zero and `hasMore` is false.                                                                                                                                                                                                                                                                                          |
| Compact text `ℹ Excluded: …`; detailed `ℹ Excluded from results: …`                                                     | Confirmed in `compact-views.ts` and `format-omission-notice.ts`. CLI tests do not assert the exact prefixes.                                                                                                                                                                                                                                                                                                           |
| Help header exactly `JSON/TOON output schema:` and one property per line                                                | Confirmed in `search.ts` help text and CLI help test.                                                                                                                                                                                                                                                                                                                                                                  |
| `--file` help: `filter symbols and source files by file path (supports * wildcards)`                                    | Confirmed in `search.ts`. Help test only asserts the substring `filter symbols and source files by file path`.                                                                                                                                                                                                                                                                                                         |
| No `process.exit(0)` in graph search; `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` exit 3                                      | Confirmed. `search.ts` has no `process.exit`. `handle-error.ts` maps those codes to exit 3. CLI tests cover both.                                                                                                                                                                                                                                                                                                      |
| Unique no-results token `qqqqzzzzxxxx9999uniquetoken`                                                                   | Present in merged verify. Graph search of that token (without relying on tests) did not hit graph-search tests. CLI tests do not contain the token.                                                                                                                                                                                                                                                                    |
| Compact empty: `No results found for "<query>".`; detailed empty: `No results found.`                                   | Confirmed in code. CLI tests only `toContain('No results found')`.                                                                                                                                                                                                                                                                                                                                                     |
| `docs/cli/cli-reference.md` and `docs/guide/code-graph.md` omission/`--file` wording                                    | `cli-reference.md` documents compact `omitted`, detailed `omittedCounts`, both notice strings, and `--file`. `code-graph.md` documents omitted/omittedCounts and LF/CRLF. Guide search section does not document `--file` as a search path filter. `docs/cli/graph.md` output schema matches omitted/omittedCounts, but its search options table omits `--file`, `--snippet`, `--kind`, `--documents`, and exclusions. |

---

## Spec: cli:graph-search

Preview status: **merged**.

### Requirements Summary

1. **Command signature** — `specd graph search <query>` with category, snippet, kind, file, workspace, exclusion, limit, category-admission, spec-content, config/path, and format flags. `--files` is source-content; `--file` is a path filter. Exact selectors accept canonical, config/project-relative, and absolute forms. Wildcards stay case-insensitive. CLI sends one unified request and must not pre-limit, merge, rerank, or deduplicate.
2. **Search behaviour** — Resolve graph CLI context, obtain SDK types, delegate once to unified Code Graph search. Code Graph owns expansion, lanes, suppression, ranking, grouping, and limits. File search consumes every candidate page (or equivalent order) before the file-category limit. Occurrence ranking, ten-match cap, exact-file exhaustive source order, indexed-content-only matching, no host pre-open lock probe.
3. **Source line endings** — LF and CRLF are equivalent line breaks; a CRLF `\r` does not increment the column; lone CR stays inside the line; snippets split with the same rule and join with `\n`; ranges remain without `--snippet`; LF/CRLF copies keep identical ranking and counts.
4. **Output format** — Delegate to `sdk:run-graph-search`. Compact default vs `--detailed`. Compact JSON/TOON uses `omitted` and omits zero counts. Compact empty text is `No results found for "<query>".`. Detailed empty text is `No results found.`. Detailed JSON/TOON includes `omittedCounts`. Detailed omission notice is the long `ℹ Excluded from results:` form. Compact notice is `ℹ Excluded: …`.
5. **Error cases** — Provider open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE` exit 3.
6. **Command signature (filters)** — Store-level kind/file/workspace/exclusion/category flags. `--file` constrains every symbol lane, including full-text hits, public-binding lookups, logical-id lookups, and `otherMatches` symbols. Returned symbol declaration paths and source-file paths MUST match the selector.
7. **Reference-aware symbol results** — Logical target, declarations, bindings, matched bindings, grouping without losing aliases, `--kind` unchanged.
8. **Semantic-first candidate lanes** — Independent semantic and full-text lanes, merge before limit, qualified-token exact lookup, exact logical identity, deterministic tiers, filters remain authoritative.
9. **Declaration text in search output** — Compact `declarationText` only on `exactSymbols`, truncated to 120; detailed full text; help and the three docs files document compact schema, `otherMatches`, `--detailed`, `--docs`, universal selectors, compact `omitted`, detailed `omittedCounts`.
10. **Compact default output and `--detailed` flag** — Compact rows, omitted empty categories, always `meta`, `omitted` omitting zeros, `--docs`, `--detailed` full SDK payload.
11. **Cross-category otherMatches in filtered search** — Strict subset of categories renders SDK `otherMatches` (up to 5 per other category) in text/json/toon.

Constraints: CLI has no search-plan/ranking logic; `--file` is a Code Graph path filter; busy/stale are provider-owned; success returns after provider close and must not call `process.exit(0)`.

### Implementation Status

| Requirement                                    | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Command signature                              | implemented | `packages/cli/src/commands/graph/search.ts` registers the listed flags. `--file` help text matches the required string. Categories default to all four. Limit default is 10 and is passed through. Provider `search()` resolves non-wildcard selectors via `resolveFileSelector` and sets `exactFile: true`.                                                                                                                                                                                     |
| Search behaviour                               | implemented | CLI resolves `resolveGraphCliContext`, opens via `withProvider`, calls `runGraphSearch` once. `SearchCodeGraph.searchFiles` pages at 512, exhausts the cursor, ranks after all pages, caps general matches at 10, keeps exact-file matches exhaustive and source-ordered. Matching uses persisted `FileNode.content`. No host lock probe in `search.ts`.                                                                                                                                         |
| Source line endings                            | implemented | `createLineIndex` / `findSourceMatches` / `buildSnippet`. Tests in `search-code-graph.spec.ts`.                                                                                                                                                                                                                                                                                                                                                                                                  |
| Output format                                  | partial     | Compact vs detailed rendering matches the required strings and keys when counts are non-zero. Compact JSON omits `omitted` when all counts are zero and `hasMore` is false, while the compact requirement says compact output SHALL always include `omitted` (omitting zero-valued counts). Detailed JSON always includes `omittedCounts` from the SDK result.                                                                                                                                   |
| Error cases                                    | implemented | Open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE` exit 3 via `handle-error.ts`.                                                                                                                                                                                                                                                                                                                                                                                                             |
| Command signature (filters)                    | partial     | `--file` is forwarded and applied to file candidates and symbol lanes. Grouping keeps a symbol if any declaration, hit, **or public-binding surface** matches. Exact qualified lookup also keeps a target when only `target.surface` matches. Spec text: “Returned symbol declaration paths … MUST match the selector.”                                                                                                                                                                          |
| Reference-aware symbol results                 | implemented | `SearchCodeGraph.executeSymbols` groups by logical target and retains bindings / matched bindings. CLI detailed JSON test asserts `publicBindings` and `matchedPublicBindings`.                                                                                                                                                                                                                                                                                                                  |
| Semantic-first candidate lanes                 | implemented | Full-query `searchSymbols` plus qualified/logical-id lookups; CLI does not parse member syntax. Covered by `search-code-graph.spec.ts` identity/qualified tests.                                                                                                                                                                                                                                                                                                                                 |
| Declaration text in search output              | partial     | Compact truncation and related-symbol omission are implemented and tested. Help documents compact schema. `docs/cli/cli-reference.md` documents compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted` / `omittedCounts`. `docs/cli/graph.md` documents the same output contract but its search options table omits `--file` and several other flags. `docs/guide/code-graph.md` documents compact/detailed omission and selectors, and does not document search `--file`. |
| Compact default output and `--detailed` flag   | partial     | Compact rows, empty-category omission, `meta`, `--docs`, and `--detailed` payload are implemented. Compact `omitted` is omitted entirely when empty, which conflicts with “always include … plus `omitted`”.                                                                                                                                                                                                                                                                                     |
| Cross-category otherMatches in filtered search | implemented | SDK populates `otherMatches`; CLI compact and detailed renderers emit them. CLI test with `--symbols` asserts compact `otherMatches`.                                                                                                                                                                                                                                                                                                                                                            |

Constraints: implemented. No `process.exit(0)` in graph search. Success path returns after `withProvider`.

### Discrepancies (spec vs code; present both possibilities)

1. **`--file` declaration-path MUST vs binding-surface keep**
   - Spec (`cli:graph-search` filters): “Returned symbol declaration paths and source-file paths MUST match the selector.” Verify: “no returned symbol declaration path falls outside that pattern” and “every returned symbol declaration path matches that file”.
   - Code: `executeSymbols` drops a group only when no declaration, hit, **or** public-binding surface matches. `exactQualifiedTargets` keeps a target when `target.surface` matches even if no declaration path matches.
   - Possibility A: implementation bug; barrel/re-export hits can return a declaration outside `--file`.
   - Possibility B: spec is stricter than reference-aware search; a match caused by a public export in the filtered file is intended, and the MUST sentence should allow binding-surface matches. Existing tests index one declaration per file and do not cover a barrel whose surface matches while the declaration lives elsewhere.

2. **Compact `omitted` always present vs omitted when empty**
   - Spec compact requirement: “Compact output SHALL always include `meta` … plus `omitted` (omitting zero-valued counts)”. Verify compact JSON: “stdout JSON includes `omitted`”.
   - Code: `projectCompactSearch` adds `omitted` only when tests/ignored counts or `expandCommand` exist.
   - Possibility A: implementation should always emit `omitted: {}` or equivalent.
   - Possibility B: “omitting zero-valued counts” plus docs wording “non-zero counts” means the key may be absent when nothing was omitted. Detailed mode always emits `omittedCounts`.

3. **Lone CR vs global line-ending rules**
   - Change spec Source line endings: lone CR MUST NOT start a new line.
   - `_global/cross-platform`: “CRLF, lone CR, and LF are equivalent.” `_global/testing`: tests MUST treat CRLF and lone CR as equivalent to LF for logical text identity.
   - Possibility A: change spec is a search-location exception; globals apply to hashes/markers, not source-range columns.
   - Possibility B: implementation and change spec violate the global production rule that lone CR is a line break. Search tests currently lock the change-spec behaviour (`ab\rneedle` stays on line 1, `startColumn` 2).

4. **CLI “one unified request” vs SDK `otherMatches` second `provider.search`**
   - Spec Search behaviour: CLI “delegates exactly once to the unified Code Graph search operation.” Verify “CLI delegates one unified request” / “exactly one Code Graph search call”.
   - Code: CLI calls `runGraphSearch` once. When categories are a strict subset, `runGraphSearch` calls `provider.search` a second time for `otherMatches`. CLI default-category test asserts `search` once; filtered `--symbols` tests do not assert call count.
   - Possibility A: CLI spec “exactly once” is satisfied at the CLI→SDK boundary; the second call is SDK-owned.
   - Possibility B: verify’s “exactly one Code Graph search call” is violated for filtered searches.

5. **Docs `--file` wording**
   - CLI help: `filter symbols and source files by file path (supports * wildcards)`.
   - `docs/cli/cli-reference.md`: “Restrict selected categories to paths matching the wildcard pattern.” Later prose does document exact selector forms.
   - `docs/cli/graph.md` search options table has no `--file` row.
   - `docs/guide/code-graph.md` search section does not mention `--file` as a search filter.
   - Possibility A: docs are incomplete relative to the declaration-text / docs requirements.
   - Possibility B: output-schema docs satisfy the named requirement, and option-table gaps are residual docs debt.

6. **Verify omission scenario vs compact notice string**
   - Verify: compact text “stdout includes `Excluded: 8 test files`” (substring, no `ℹ` prefix required).
   - Spec Output format: compact text SHALL display `ℹ Excluded: <count> test files`.
   - Code emits the spec string. Tests only assert `3 test files`.

7. **Help test vs required `--file` help string**
   - Spec/help implementation include `(supports * wildcards)`.
   - CLI help test only checks the prefix substring.

### Test Coverage

CLI `packages/cli/test/commands/graph-search.spec.ts` (mocked provider, real `runGraphSearch`):

- Default four-category single `provider.search` call.
- `--files` distinct from `--file`; filters forwarded.
- Detailed grouped symbols, source ranges, omitted match counts, JSON/TOON, `--spec-content`.
- Category / include-tests flags forwarded.
- Compact `omitted` vs detailed `omittedCounts` when counts are non-zero.
- Document `projectRelativePath`, no `configRelativePath`.
- `declarationText` compact truncation, `--docs`, `otherMatches`.
- Help header `JSON/TOON output schema:` and `--file` substring.
- Open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE` exit 3; no `process.exit(0)`.

Code Graph `search-code-graph.spec.ts` covers ranking, suppression, later-page ranking, exact-file exhaustive matches, LF/CRLF/lone CR, page size 512, no snippet preference, wildcard and exact canonical `--file` symbol filters.

Provider test covers exact config-relative file search and exhaustive occurrences.

### Missing Tests

- CLI no-results using unique token `qqqqzzzzxxxx9999uniquetoken` and exact compact string `No results found for "qqqqzzzzxxxx9999uniquetoken".`
- Exact detailed empty string `No results found.`
- Exact compact notice `ℹ Excluded: …` and detailed notice `ℹ Excluded from results: …`
- Compact JSON omitting zero-valued `omitted` counts / whether `omitted` is always present
- `--file` exact selector path forms at CLI: canonical, config/project-relative, absolute
- `--file` constraining `otherMatches` symbol paths
- Barrel/re-export case where declaration path is outside `--file` but binding surface matches
- Help assertion of the full `--file` help string including `(supports * wildcards)`
- CLI tests for `--documents` default vs flag, invalid `--kind`, snippet presence/absence at CLI, `--limit` truncation headers in detailed text
- Filtered-category `provider.search` call count vs “exactly one” verify scenario

### Spec Dependency Chain / global consistency

Direct deps: `cli:entrypoint`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `code-graph:graph-store`, `cli:graph-cli-context`, `code-graph:resolve-symbol-reference`, `sdk:run-graph-search`.

- `cli:entrypoint`: stdout/stderr, `--format`, exit 0/1/3. Search uses exit 1 for user errors and exit 3 for open/busy/stale. Consistent.
- `core:config`: project-relative path semantics. Search output and SDK projection use `projectRelativePath`. Consistent with current config spec; graph-store minimum semantics still says “config-relative file paths”.
- `code-graph:composition`: provider `search()` is the unified surface; exact non-wildcard selectors are resolved there. Consistent.
- `code-graph:graph-store`: candidate paging, clamp 512, no snippet preference. Consistent with the changed store requirement.
- `sdk:run-graph-search`: CLI delegates projection and querying there. Consistent, with the second-search tension noted above.
- `_global/architecture`: GraphStore remains an abstract port; CLI stays an adapter. Consistent.
- `_global/conventions` / `_global/eslint`: no new violation observed in the search command surface.
- `_global/testing`: line-ending rule conflicts with the change spec lone-CR rule (see discrepancy 3). Search tests follow the change spec.
- `_global/docs`: CLI output-contract changes belong in `docs/cli/cli-reference.md`; that file was updated. `docs/cli/graph.md` option table is incomplete.
- `_global/cross-platform`: lone CR discrepancy as above.
- `_global/error-handling-conventions`: `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` keep machine-readable codes and exit 3.
- `_global/logging`: search path does not introduce a new logging contract issue.

### Summary counts

- requirements: 11
- implemented: 7
- partial: 4
- missing: 0
- discrepancies: 7
- missing tests: 10

---

## Spec: sdk:run-graph-search

Preview status: **no-op** (merged content equals base). Audited in full because the spec belongs to the change batch.

### Requirements Summary

1. **runGraphSearch orchestration** — Accept the full search option set, default categories to all four, default limit 20, open a transient provider or use a caller-owned one, forward options to `provider.search`, project `projectRelativePath` on symbols/files/documents, return category-grouped results plus `omittedCounts`.
2. **Elimination of legacy path properties** — No `configRelativePath` or `displayPath`.
3. **Pure path projection** — Project from configuration alone; no store reads or availability checks.
4. **No presenter formatting** — Structured data only; no ANSI, tables, or CLI omission notices.
5. **Explicit symbol summary with declarationText** — Flat hit summary including `declarationText`; contract fields such as `returnTypeText` stay hidden.
6. **Universal selector projection** — `<projectRelativePath>:<kind>:<qualifiedIdentifier>` on groups and hits; no extra store queries.
7. **Cross-category secondary matches** — Strict subset triggers `otherMatches` capped at 5 per other category, deduped against primary declaration path+line; omitted when all four categories are requested.
8. **Limit and truncation metadata** — `meta.limit` and `meta.hasMore`.

### Implementation Status

| Requirement                                  | Status      | Evidence                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| runGraphSearch orchestration                 | implemented | `run-graph-search.ts` accepts the listed options and aliases, defaults categories, defaults limit to 20, uses `withOpenGraphProvider` or the supplied provider, forwards to `provider.search`, projects paths, returns `omittedCounts`.                                                                                                         |
| Elimination of legacy path properties        | implemented | Projected file/document results expose `path` + `projectRelativePath` and do not add `configRelativePath`. Tests assert `configRelativePath` absence. No `displayPath` is written.                                                                                                                                                              |
| Pure path projection                         | implemented | Uses `ctx.kernel.project.getConfig.execute()` and `toProjectRelativePath`, or persisted `projectRelativePath` already on nodes. No store reads in the projection path.                                                                                                                                                                          |
| No presenter formatting                      | implemented | Returns structured objects only. CLI owns notices and text layout.                                                                                                                                                                                                                                                                              |
| Explicit symbol summary with declarationText | implemented | Hit projection copies `declarationText` and omits `returnTypeText` and related contract fields. SDK test covers this.                                                                                                                                                                                                                           |
| Universal selector projection                | implemented | `formatUniversalSelector` on groups and hits, including member `qualifiedName`. Tests cover root and member selectors.                                                                                                                                                                                                                          |
| Cross-category secondary matches             | implemented | Second `provider.search` with limit 5; file dedup on path+line; empty categories omitted; `otherMatches` absent when all four categories are requested. File pattern is forwarded to the secondary search.                                                                                                                                      |
| Limit and truncation metadata                | implemented | `meta.limit` is the effective limit. `hasMore` is true when a requested category length is `>= limit` **or** any file has `omittedMatches > 0`. Spec text: “at least one requested category hit the configured limit and may have additional matching results.” Per-file occurrence omission is extra relative to that sentence, and is useful. |

### Discrepancies (spec vs code; present both possibilities)

1. **`hasMore` includes per-file `omittedMatches`**
   - Spec: `hasMore` indicates a requested category hit the configured limit.
   - Code: also true when any returned file has `omittedMatches > 0`.
   - Possibility A: implementation extends truncation metadata beyond the spec.
   - Possibility B: per-file occurrence capping is additional matching the caller may want, and the spec sentence is incomplete.

2. **Path projection uses persisted `projectRelativePath` when present**
   - Spec: project canonical paths using configuration alone.
   - Code: prefers `h.symbol.projectRelativePath` / declaration / file / document persisted values, then falls back to `toProjectRelativePath`.
   - Possibility A: using persisted identity is still configuration-derived data already stored at index time, not a store read at search time.
   - Possibility B: spec requires recomputation from config even when the node already carries `projectRelativePath`.

3. **SDK default limit 20 vs CLI default 10**
   - SDK spec default is 20. CLI always passes its `--limit` default 10. Not a runtime bug when CLI is the host. Other hosts that omit `limit` get 20.

### Test Coverage

`packages/sdk/test/orchestration/run-graph-search.spec.ts`:

- Path projection for symbols, files, documents; `configRelativePath` absent.
- Transient provider open/close; caller-owned provider not closed.
- Option forwarding and `file`/`filePattern`, `snippet`/`includeSnippet` aliases.
- Snippet retention and file match fields.
- `declarationText` without leaking contract fields.
- Universal selectors, `meta`, `otherMatches` cap/dedup, filePattern on secondary search, member selectors, `otherMatches` omitted for all four categories.

### Missing Tests

- Explicit assertion that result objects do not contain `displayPath`.
- Assertion that path/selector projection issues no provider/store reads (verify scenario).
- Assertion that returned data contains no ANSI / CLI notice strings.
- Default limit 20 when `limit` is omitted.
- `hasMore` true solely because of `omittedMatches > 0` (documents the extra condition).

### Spec Dependency Chain / global consistency

Direct deps: `sdk:host-context`, `sdk:with-open-graph-provider`, `core:config`, `code-graph:composition`, `code-graph:document-model`.

- Host context supplies kernel config; lifecycle helper opens/closes transient providers. Tests cover both provider ownership modes.
- `core:config` project-relative semantics match projected `projectRelativePath`.
- Composition `provider.search` is the only search entry used.
- Document results carry `projectRelativePath` and drop `configRelativePath`, matching document-model / CLI output rules.
- Globals: SDK stays host-agnostic (architecture/adapters). Error codes remain provider-owned. No logging/eslint issue observed on this orchestration path.

### Summary counts

- requirements: 8
- implemented: 8
- partial: 0
- missing: 0
- discrepancies: 3
- missing tests: 5

---

## Spec: code-graph:graph-store

Preview status: **merged**. Change-touched requirement: **Source-content search candidates**. Remaining requirements are unchanged context and were checked against the port, SQLite adapter, in-memory test helper, contract tests, and SQLite tests.

### Requirements Summary

1. GraphStore port — abstract class with `storagePath`; domain port, infrastructure adapters.
2. Minimum graph semantics — File/Symbol/Spec/Document nodes, relation families, metadata, persisted file content and category.
3. Connection lifecycle — explicit `open()`, no implicit recreate, typed recoverable open errors, idempotent `close()`.
4. Store recreation — `recreate()` only when closed; rotates generation; `clear()` is distinct.
5. Complete logical clear — remove every prior indexing authority without rotating generation.
6. Storage generation tracking — marker so open providers detect destructive replacement.
7. Atomic file-level upsert.
8. Additive relation insertion.
9. File removal.
10. Query methods — get/find/coverage/call graph methods, `findFilesByProjectRelativePath`.
11. Filtered impact query contract — predicates in the physical query, backend-neutral.
12. Batched symbol traversal reads.
13. Exact batch node retrieval.
14. Metadata-only and lightweight summary queries.
15. Graph statistics.
16. Spec upsert and removal.
17. Search with primary-identity prioritization — `searchSymbols` / `searchSpecs` / `searchDocuments`, filters before limit, snippets and line ranges.
18. Bulk operations.
19. Reference and coverage persistence.
20. Logical and declaration batch lookup boundary.
21. Member-semantics persistence.
22. Logical-symbol coverage endpoints.
23. Batched logical coverage lookup.
24. **Source-content search candidates** — backend-neutral candidate query; page size is a store fetch bound, not the caller limit; SQLite clamps to 512; no snippet preference; trigram/substring index for terms of length ≥ 3; bounded short-query fallback; must not return every stored file for ordinary searches; store does not own unified result semantics.
25. Incompatible store handling.
26. Indexed-input freshness persistence.
27. Single-session bulk indexing.
28. Symbol contract and file description persistence.
29. Incoming symbol dependencies query.
30. Contract-aware symbol search.
31. Shared semantic reference reader.
32. Atomic scoped implementation coverage replacement.

### Implementation Status

| Requirement                                       | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GraphStore port                                   | implemented | `export abstract class GraphStore` with `storagePath` constructor in `domain/ports/graph-store.ts`. SQLite adapter in `infrastructure/`.                                                                                                                                                                                                                                                                                                         |
| Minimum graph semantics                           | partial     | File nodes persist canonical `path`, `projectRelativePath`, content, and category. Spec body still says “canonical workspace-prefixed paths and config-relative file paths”. Verify scenario title is “canonical and project-relative file identity”.                                                                                                                                                                                            |
| Connection lifecycle                              | implemented | SQLite open/close, recoverable incompatibility, closed-after-failure tests.                                                                                                                                                                                                                                                                                                                                                                      |
| Store recreation                                  | implemented | SQLite tests: recreate while closed, reject recreate while open, rotate epoch.                                                                                                                                                                                                                                                                                                                                                                   |
| Complete logical clear                            | implemented | Contract + SQLite clear/reopen coverage.                                                                                                                                                                                                                                                                                                                                                                                                         |
| Storage generation tracking                       | implemented | Recreate rotates generation; SQLite tests cover epoch.                                                                                                                                                                                                                                                                                                                                                                                           |
| Atomic file-level upsert                          | implemented | Contract upsert replace; SQLite rollback on relation failure.                                                                                                                                                                                                                                                                                                                                                                                    |
| Additive relation insertion                       | implemented | Contract tests.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| File removal                                      | implemented | Contract + large-file SQLite removal tests.                                                                                                                                                                                                                                                                                                                                                                                                      |
| Query methods                                     | implemented | Port methods present; contract covers files-by-project-relative-path, callers/callees, coverage, `findSymbols` category.                                                                                                                                                                                                                                                                                                                         |
| Filtered impact query contract                    | implemented | SQLite tests push kind/workspace/exclusion predicates into SQL and preserve worker filters.                                                                                                                                                                                                                                                                                                                                                      |
| Batched symbol traversal reads                    | implemented | SQLite RPC/chunk tests.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Exact batch node retrieval                        | implemented | SQLite exact-batch RPC/chunk tests.                                                                                                                                                                                                                                                                                                                                                                                                              |
| Metadata-only and lightweight summary queries     | implemented | Port summaries omit content; contract/SQLite coverage exists for summary reads.                                                                                                                                                                                                                                                                                                                                                                  |
| Graph statistics                                  | implemented | Contract/SQLite statistics and fingerprint tests.                                                                                                                                                                                                                                                                                                                                                                                                |
| Spec upsert and removal                           | implemented | Contract tests.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Search with primary-identity prioritization       | implemented | SQLite identity ranking tests. `searchSymbols` materializes FTS rows, then JS-filters `filePattern`/kind/workspace, then slices to limit. Filters therefore apply before the returned limit, but not inside the SQL `WHERE`. Spec requires filters before limit, not SQL pushdown (SQL pushdown is required for impact queries).                                                                                                                 |
| Bulk operations                                   | implemented | Contract clear / getAllFiles / getAllSpecs.                                                                                                                                                                                                                                                                                                                                                                                                      |
| Reference and coverage persistence                | implemented | Contract + SQLite reverse-mapping chunk tests.                                                                                                                                                                                                                                                                                                                                                                                                   |
| Logical and declaration batch lookup boundary     | implemented | SQLite chunked logical lookup tests.                                                                                                                                                                                                                                                                                                                                                                                                             |
| Member-semantics persistence                      | implemented | Contract/SQLite member-axis tests.                                                                                                                                                                                                                                                                                                                                                                                                               |
| Logical-symbol coverage endpoints                 | implemented | Contract coverage endpoint tests.                                                                                                                                                                                                                                                                                                                                                                                                                |
| Batched logical coverage lookup                   | implemented | SQLite reverse coverage chunk tests.                                                                                                                                                                                                                                                                                                                                                                                                             |
| Source-content search candidates                  | implemented | Port method `searchSourceContentCandidates`. Query type has no snippet field. SQLite clamps to 512, uses `file_content_fts` trigram for long terms, `instr` fallback for short terms, applies path/workspace/exclusion filters in SQL, returns `nextCursor`. Code Graph verifies occurrences and builds snippets from persisted content. In-memory helper scans matching files then pages; it does not clamp to 512 (spec clamp is SQLite-only). |
| Incompatible store handling                       | implemented | SQLite rejects prior schema / missing columns without silent empty recreate.                                                                                                                                                                                                                                                                                                                                                                     |
| Indexed-input freshness persistence               | implemented | SQLite freshness chunk tests.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Single-session bulk indexing                      | implemented | SQLite bulk rollback / large-file commit tests.                                                                                                                                                                                                                                                                                                                                                                                                  |
| Symbol contract and file description persistence  | implemented | SQLite schema v17 contract columns; `files.embedding` omitted.                                                                                                                                                                                                                                                                                                                                                                                   |
| Incoming symbol dependencies query                | implemented | Port + in-memory/SQLite implementations.                                                                                                                                                                                                                                                                                                                                                                                                         |
| Contract-aware symbol search                      | implemented | SQLite ranks declarationText above supplements; file description not in symbol FTS.                                                                                                                                                                                                                                                                                                                                                              |
| Shared semantic reference reader                  | implemented | `GraphStore extends SymbolReferenceReader`.                                                                                                                                                                                                                                                                                                                                                                                                      |
| Atomic scoped implementation coverage replacement | implemented | Session/store coverage replacement contract exists; SQLite tests cover related coverage persistence.                                                                                                                                                                                                                                                                                                                                             |

### Discrepancies (spec vs code; present both possibilities)

1. **Minimum semantics “config-relative file paths” vs `projectRelativePath`**
   - Spec body: file nodes include “canonical workspace-prefixed paths and config-relative file paths”.
   - Code/schema: `FileNode.projectRelativePath` and `files.project_relative_path`. Verify expects project-relative identity.
   - Possibility A: spec wording is stale after the project-relative path migration.
   - Possibility B: store should still persist a distinct config-relative path. Current CLI/SDK output forbids `configRelativePath`.

2. **Verify places “Reverse coverage lookup is batched” under Source-content search candidates**
   - Requirement body for source-content candidates does not mention reverse coverage.
   - The scenario matches batched logical/file coverage lookup.
   - Possibility A: verify artifact mis-filed the scenario.
   - Possibility B: source-content work was expected to keep reverse coverage batched; implementation still has chunked reverse coverage tests under SQLite.

3. **`searchSymbols` filePattern applied after materializing all FTS rows**
   - Spec: filters applied before the result limit.
   - Code: SQL returns the un-LIMITed ranked candidate set; JS filters `filePattern` then slices.
   - Possibility A: observable contract is met because the slice happens after the filter.
   - Possibility B: a large unfiltered candidate set crosses the adapter boundary, unlike the impact-query rule. Search spec does not require SQL pushdown.

4. **In-memory candidate search scans stored files**
   - Spec: must not scan and return every stored file to the application layer for ordinary searches.
   - In-memory helper iterates `this.files` and returns only matching candidates, paged by `query.limit` without a 512 clamp.
   - Possibility A: returning only matches satisfies “not return every stored file”; clamp is SQLite-only.
   - Possibility B: a full in-memory scan is the forbidden ordinary-search scan, even if the returned page is bounded. This helper is test-only; production SQLite uses FTS/`instr` with `LIMIT`.

5. **SQLite candidate `filePattern` uses GLOB on canonical `f.path`**
   - After provider exact-file resolution, `filePattern` is the canonical path, so GLOB equality works.
   - Wildcard `--file` values that are project-relative rather than canonical may not match `f.path`.
   - Possibility A: CLI/provider always pass canonical or `*`-wildcard patterns against canonical paths.
   - Possibility B: project-relative wildcards can miss files unless they also match the canonical `workspace:rel` form.

### Test Coverage

- Shared contract `graph-store.contract.ts`: abstract store behaviour, candidate paging (`limit: 1` + cursor), short query `xy`, workspace/filePattern/excludePaths filters, lifecycle, upsert/remove, search ranking, coverage, batches.
- SQLite `sqlite-graph-store.spec.ts`: clamp 513→512 with `nextCursor`; FTS incremental updates; schema/recreate/clear; ranking; contract columns; impact SQL filters; chunked lookups.
- Use-case tests: page size 512 independent of caller limit 10; candidate query omits snippet preference; later page can win the file limit; cursor exhaustion.
- Provider test: exact config-relative `--file` keeps every occurrence.

### Missing Tests

- SQLite short-query fallback (`instr`) as a dedicated SQLite test (contract covers short query on both backends).
- Candidate query rejecting/ignoring a snippet field if a caller added one (type already omits it).
- Wildcard `--file` using a project-relative pattern against SQLite canonical paths.
- Exact canonical and absolute selector forms at provider `search()` (config-relative is tested; resolve-graph-selector covers absolute normalization separately).
- In-memory store page-size clamp is not required by spec; no test asserts in-memory does not clamp.
- Verify reverse-coverage scenario is not under the source-content tests; coverage exists on SQLite chunk tests for reverse lookups.

Unchanged store requirements have uneven per-scenario CLI-level coverage; store contract + SQLite tests cover the port. No unchanged requirement was found missing in implementation.

### Spec Dependency Chain / global consistency

Direct deps: `code-graph:symbol-model`, `default:_global/architecture`, `code-graph:staleness-detection`, `code-graph:document-model`.

- Architecture: abstract `GraphStore` port with shared `storagePath` matches “ports with shared construction are abstract classes”. Adapter lives in infrastructure. Consistent.
- Symbol-model: `RETURNS`/`THROWS` and contract fields are persisted and searched. Consistent.
- Staleness-detection: freshness observations and latches remain store-backed. Consistent.
- Document-model: document nodes and document search remain on the store. Consistent.
- `_global/architecture` layered imports: application search use case depends on the port, not SQLite. Consistent.
- `_global/cross-platform` / `_global/testing`: store persists raw content; line-ending interpretation is in the search use case, which follows the change spec rather than treating lone CR as LF.
- `core:config` project-relative identity is what FileNode actually stores; graph-store spec body still says config-relative.

### Summary counts

- requirements: 32
- implemented: 31
- partial: 1
- missing: 0
- discrepancies: 5
- missing tests: 6

---

## Batch summary

| Spec                   | Requirements | Implemented | Partial | Missing | Discrepancies | Missing tests |
| ---------------------- | -----------: | ----------: | ------: | ------: | ------------: | ------------: |
| cli:graph-search       |           11 |           7 |       4 |       0 |             7 |            10 |
| sdk:run-graph-search   |            8 |           8 |       0 |       0 |             3 |             5 |
| code-graph:graph-store |           32 |          31 |       1 |       0 |             5 |             6 |
| **Total**              |       **51** |      **46** |   **5** |   **0** |        **15** |        **21** |

Change-critical performance and output facts are implemented: LineIndex LF/CRLF with lone CR in-line; 512-page candidate fetch with cursor exhaustion; SQLite clamp 512; no snippet preference on the candidate query; compact `omitted` vs detailed `omittedCounts`; compact/detailed omission notices; help header and `--file` help; no `process.exit(0)`; busy/stale exit 3; compact/detailed empty strings; cli-reference omission wording.

Highest-risk open items:

1. `--file` can keep a symbol whose declaration path is outside the selector when a public-binding surface matches.
2. Change-spec lone CR rule conflicts with `_global/cross-platform` and `_global/testing`.
3. Compact JSON omits `omitted` when counts are zero, while one compact requirement says the key is always included.
4. CLI tests do not lock the unique no-results token, exact empty strings, or exact omission prefixes.
5. `docs/cli/graph.md` search options omit `--file`; guide search section does not document search `--file`.
6. Graph-store spec still says “config-relative file paths”; verify mis-files the reverse-coverage scenario under source-content candidates.
