# Specs compliance report

- **Mode:** change
- **Change:** `graph-search-file-source-perf`
- **Timestamp:** `20261223-110224`
- **Report dir:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf/reports/20261223-110224`
- **Graph:** `state: current`, `stale: false`, `contentFresh: true`, `lastIndexedAt: 2026-12-23T09:59:48.170Z`
- **Change specs:** `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`
- **Direct dependencies:** `cli:entrypoint`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `cli:graph-cli-context`, `code-graph:resolve-symbol-reference`, `sdk:host-context`, `sdk:with-open-graph-provider`, `code-graph:symbol-model`, `default:_global/architecture`, `code-graph:staleness-detection`
- **Project-wide specs:** `default:_global/*` except `default:_global/commits`

## Coordinator notes

Scenario verification for this change passed. The audit below is independent of that result.

Coordinator corrections after reading the partials:

1. **D6 is false.** Merged `cli:graph-search` Constraints now say: `Successful search completion SHALL return after provider close. The command MUST NOT force process.exit(0).` Implementation and tests match that constraint and `cli:graph-cli-context`.
2. **Compact `omitted` when counts are zero.** Live compact JSON for `qqqqzzzzxxxx9999uniquetoken --include-tests --include-ignored --format json` omitted the `omitted` key. Merged compact requirement: `Compact output SHALL always include meta ... plus omitted (omitting zero-valued counts)`. Merged Output format: compact JSON/TOON SHALL use `omitted` and SHALL omit zero-valued counts. Both readings remain open.
3. **`--file` declaration-path MUST vs binding-surface keep.** Merged filters requirement says returned symbol declaration paths MUST match the selector. Design and implementation keep a group when a public-binding surface matches even if declarations live elsewhere. This is a real contract tension.
4. **`docs/cli/graph.md` search options table** lists `--files` and omits `--file`. `docs/cli/cli-reference.md` lists `--file`. Change-spec docs clause names `graph.md` for compact schema, `otherMatches`, `--detailed`, `--docs`, and selectors.
5. Lone CR vs `_global/cross-platform` remains recorded. The user already decided lone CR stays inside the line for this change.

## Aggregate counts from partials

| Batch               | Specs | Requirements / reviewed | Implemented / satisfied | Partial |       Discrepancies | Missing tests |
| ------------------- | ----: | ----------------------: | ----------------------: | ------: | ------------------: | ------------: |
| Change specs        |     3 |                      51 |                      46 |       5 |                  15 |            21 |
| CLI/SDK/config deps |     5 |             32 relevant |                      28 |       3 | 4 hard + 1 false D6 |            22 |
| Code-graph deps     |     5 |             32 relevant |                      30 |       2 |                   8 |            20 |
| Globals             |     9 |                      79 |                      41 |      11 |                  12 |             9 |

Highest-priority open items after coordinator review:

1. Lone CR vs `_global/cross-platform` (user already chose keep).
2. `--file` keep-on-binding-surface vs “declaration paths MUST match”.
3. Compact JSON omits the `omitted` key when every count is zero.
4. Docs residuals: `graph.md` search options omit `--file`; guide `--files` prose still says “match kind, source range”.
5. Missing tests for unique no-results token, exact omission prefixes, barrel `--file`, and CLI exact selector forms.
6. Pre-existing: `{specdPath}/graph` vs `{configPath}/graph`; entrypoint structured-error gaps; document search ignoring `filePattern`.

## Detailed Findings

The complete contents of every `_partial-*.md` file follow verbatim.

---

# Partial: change-specs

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

---

# Partial: cli-sdk-deps

# Partial compliance audit: CLI / SDK / config dependency specs

- Change: `graph-search-file-source-perf`
- Change state: `verifying`
- Scope of this partial: dependency contracts used by graph search (specs **not** in the change)
- Specs audited:
  - `cli:entrypoint`
  - `cli:graph-cli-context`
  - `sdk:host-context`
  - `sdk:with-open-graph-provider`
  - `core:config`
- Change specs loaded via `changes spec-preview`: `cli:graph-search`, `sdk:run-graph-search` (`no-op`), `code-graph:graph-store`
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-23T09:59:48.170Z`, `currentRef: f0a04e4ad`
- Method: `node packages/cli/dist/index.js specs show …`, `changes spec-preview …`, `graph search` / `graph impact` / `graph stats`, targeted source/test reads, live CLI invocations
- Audit stance: neither spec nor code is assumed correct. Unrelated CLI/config surface is listed as out of scope.

## Execution path used for this audit

```
specd graph search
  -> resolveGraphCliContext
       configured: resolveConfigPath / resolveCliContext -> openSpecdHost
       bootstrap: createBootstrapGraphConfig (synthetic default workspace)
  -> withProvider({ kernel })
       -> createGraphHostContext (reuse kernel or createSdkContext)
       -> withOpenGraphProvider
  -> createGraphHostContext again for runGraphSearch
  -> runGraphSearch(hostContext, { …, provider })
       -> ctx.kernel.project.getConfig.execute()
       -> provider.search(...)
       -> toProjectRelativePath(config, canonicalPath)
```

`graph impact --file cli:src/commands/graph/search.ts --direction dependencies` is CRITICAL (12 direct deps), including `resolveGraphCliContext`, `withProvider`, `createGraphHostContext`, `runGraphSearch`, `withOpenGraphProvider`, `openSpecdHost`, `createSdkContext`, and `SpecdConfig`.

Known facts requested for verification:

| Fact                                                                                                 | Result                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Help schema header exactly `JSON/TOON output schema:` and one property per line (`cli:entrypoint`)   | **Verified.** Live `graph search --help` and `search.ts` `addHelpText('after', …)` use that header. Nested objects put one property per line. Tests reject the old parenthetical header. |
| `graph search` does not call `process.exit(0)`; provider close then return (`cli:graph-cli-context`) | **Verified in implementation and tests.** `search.ts` and `with-provider.ts` contain no `process.exit`. Success returns after SDK close. Live search exited 0.                           |
| `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` map to exit 3                                                  | **Verified in code and search tests.** `handleError` maps both codes to `cliError(..., 3)`. Search tests assert `process.exit(3)`.                                                       |

---

## Spec: cli:entrypoint

### Requirements Summary (relevant subset)

Global CLI contract that `graph search` actually exercises:

| Requirement                          | Search usage                                                                                       |
| ------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Configuration discovery              | No `--config` / `--path`: `resolveGraphCliContext` discovers via `resolveConfigPath()`             |
| Config flag override                 | Command `--config`; root `preAction` also lifts global `--config`                                  |
| Output conventions                   | Success via `output()` to stdout; errors/warnings to stderr                                        |
| Exit codes                           | 0 success; 1 validation/config; 3 provider/system, including `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` |
| Error message format                 | `error:` for exit 1; `fatal:` for exit 3                                                           |
| Output format flag                   | `--format text\|json\|toon`, default `text`, last option before `-h`                               |
| Structured error output              | json/toon validation errors also emit structured stdout                                            |
| JSON/TOON output schema in help      | `registerGraphSearch` help schema block                                                            |
| Host package SDK dependency boundary | `@specd/cli` depends on `@specd/sdk` only among platform packages                                  |
| Excess arguments rejected            | `search <query>` with `.allowExcessArguments(false)`                                               |
| Banner in help                       | Subcommand help must omit the root banner                                                          |

Out of scope for this search-focused pass: banner version labels on root help, auto-show dashboard, top-level `init`, terminal-aware tables, `createProgram()`, `guide-sdk`, hook exit code 2.

### Implementation Status

| Requirement                          | Status                                                                           | Evidence                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | Satisfied for configured search; graph bootstrap is an authorized specialization | Live `graph search "withProvider" --symbols --limit 1` succeeded with no `--config`. Missing `--config /nonexistent/specd.yaml` exited 1 with `error: Config validation failed … config file not found`. `core:config` allows command families to define bootstrap without loading project config.                                       |
| Config flag override                 | Satisfied                                                                        | Live `specd --config specd.yaml graph search … --format json` and `graph search … --config specd.yaml --format json` both exited 0 with empty stderr. `search.ts` declares `--config <path>`. Root `preAction` copies `program.opts().config` onto the action command.                                                                   |
| Output conventions                   | Satisfied                                                                        | Live text/json/toon success wrote results to stdout and left stderr empty. Domain errors wrote `error:` to stderr. `warnGraphStale` writes `⚠ Graph health:` to stderr.                                                                                                                                                                  |
| Exit codes                           | Satisfied on the search path                                                     | Live success → 0. Live invalid format, invalid `--kind`, excess args, missing config, `--config`+`--path`, `--limit 0` → 1. Search tests assert exit 3 for provider open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE`. `handleError` maps those graph codes to 3.                                                                   |
| Error message format                 | Satisfied                                                                        | Live exit-1 failures used a single `error:` line. `cliError` uses `fatal:` when `exitCode === 3`. `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` go through `cliError(..., 3)`.                                                                                                                                                                   |
| Output format flag                   | Satisfied                                                                        | Help lists `--format <fmt>` default `"text"` last before `-h`. Live `--format json` produced parseable compact JSON (`query`, `exactSymbols`, `otherMatches`, `meta`, `omitted`). Live `--format toon` produced TOON of the same compact model. Default invocation produced human-readable text.                                         |
| Structured error output              | Partial                                                                          | Live `--kind unknownKind --format json`, `--config`+`--path --format json`, and missing `--config --format json` wrote `error:` on stderr **and** structured `{ result, code, message, exitCode }` on stdout. Invalid `--format invalid` exited 1 with stderr only (see Discrepancies). Search rewraps some typed errors as `CLI_ERROR`. |
| JSON/TOON output schema in help      | Satisfied                                                                        | Live help contains the exact header line `JSON/TOON output schema:`, one property per line, `?` on optional fields, and no parenthetical header. Compact live JSON keys match the documented compact shape. Help also notes `--docs` and `--detailed`.                                                                                   |
| Host package SDK dependency boundary | Satisfied                                                                        | `packages/cli/package.json` lists `@specd/sdk` and does not list `@specd/core` or `@specd/code-graph`. `search.ts` imports `runGraphSearch`, `SdkHostContext`, `FileCategory`, `SearchCategory` from `@specd/sdk`. CLI `src/` has no `from '@specd/core'` / `from '@specd/code-graph'`.                                                  |
| Excess arguments rejected            | Satisfied                                                                        | `registerGraphSearch` calls `.allowExcessArguments(false)`. Live `graph search kernel extra` exited 1 with `error: too many arguments for 'search'. Expected 1 argument but got 2.`                                                                                                                                                      |
| Banner in help                       | Satisfied                                                                        | Live `graph search --help` has no root banner / `cli  v` labels; exit 0.                                                                                                                                                                                                                                                                 |

Live help schema (excerpt):

```
JSON/TOON output schema:
  {
    query: string
    exactSymbols?: Array<{
      workspace: string
      selector: string
      line: number
      declarationText?: string
      comment?: string
      snippet?: string
    }>
    …
    meta: {
      limit: number
      hasMore: boolean
    }
    omitted?: {
      tests?: number
      ignored?: number
      expandCommand?: string
    }
  }
```

### Discrepancies

Neither spec nor code is assumed correct.

#### D1. Invalid `--format` does not emit structured stdout

- **Spec (`cli:entrypoint`)**: when format is json/toon, errors go to stderr (plain) and stdout (structured). Verify scenario “CLI validation error produces structured output”: GIVEN `--format invalid`, WHEN executed with `--format json`, THEN stdout has structured error and code `INVALID_FORMAT`.
- **Live / code**: `graph search "kernel" --format invalid` → exit 1, stderr `error: invalid format 'invalid' — must be one of: text, json, toon`, **empty stdout**. `parseFormat` throws before a valid json/toon format exists; `packages/cli/src/index.ts` calls `handleError(err)` **without** the format string, so `cliError` skips structured stdout.
- **If the spec is right:** invalid format should still produce `INVALID_FORMAT` JSON when the user asked for structured output, or the verify scenario should be rewritten. Search should catch `parseFormat` and call `handleError(err, opts.format)`.
- **If the code is right:** `--format invalid` is not `json` or `toon`, so the constraint does not require structured stdout. The verify scenario wording is ambiguous. `handle-error.spec.ts` already covers `InvalidFormatError` when `handleError` is invoked with format `'json'`.

#### D2. Search rewraps typed errors as `CLI_ERROR`

- **Spec:** user-facing validation/format/configuration errors SHALL use typed error classes so `handleError` can emit structured output.
- **Code / live:** `parseGraphKinds` throws `CliValidationError`, but `search.ts` catches it and calls `cliError(message, format, 1)` with default code `CLI_ERROR`. Live json payload: `"code":"CLI_ERROR"`. `resolveGraphCliContext` failures are likewise rewrapped; live missing config `--format json` emitted `"code":"CLI_ERROR"`. Structured stdout **is** still emitted when format is json.
- **If the spec is right:** search should pass the original typed error to `handleError` so codes stay `CLI_VALIDATION_ERROR` / config codes.
- **If the code is right:** structured output is present; `CLI_ERROR` is an acceptable CLI umbrella code. The spec does not require preserving the original code except in the `INVALID_FORMAT` scenario.

#### D3. `--detailed` JSON shape is not typed in help (observation)

- **Spec (`cli:entrypoint`):** help MUST describe the command’s JSON output schema.
- **Related change spec (`cli:graph-search`):** help SHALL document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors.
- **Live help:** documents the compact default shape and says “Pass `--detailed` for the full SDK payload.” It does not type the `--detailed` object. Live `--detailed --format json` returned `symbols` / `files` / `specs` / `documents` / `omittedCounts` / `meta`.
- **If entrypoint is read strictly:** `--detailed` is a second JSON schema and should be typed.
- **If graph-search + current help notes are enough:** compact default is the default JSON contract; `--detailed` is disclosed in prose. Not scored as a hard entrypoint miss.

#### D4. Help nested objects vs spec example inline style (observation, not a miss)

The entrypoint example uses inline nested objects. Search help puts nested properties one per line. That still satisfies “TypeScript-style type annotation with one property per line.”

### Test Coverage

| Requirement                       | Coverage                                                                                                                  | Notes                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Configuration discovery           | Indirect in `graph-search.spec.ts` (mocks `resolveGraphCliContext`)                                                       | `graph-cli-context.spec.ts` covers discovery/bootstrap resolution                        |
| Config flag override              | Search spec asserts `--config` / `--path` forwarded                                                                       | Does not run the real Commander/`preAction` path                                         |
| Output conventions                | Success paths read stdout; error paths read stderr                                                                        | Does not assert stderr empty on success                                                  |
| Exit codes                        | Exit 3 for open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`; success does not `process.exit(0)`                         | `handle-error.spec.ts` maps domain vs system codes; does not name `GRAPH_BUSY`           |
| Error message format              | Stderr contains validation messages                                                                                       | Search tests do not assert the `error:` / `fatal:` prefix                                |
| Output format flag                | Compact `--format json` / toon; `--detailed --format json`                                                                | `formatter.spec.ts` covers serializer                                                    |
| Structured error output           | None in search spec for json/toon error payloads                                                                          | `handle-error.spec.ts` covers structured JSON and `INVALID_FORMAT` when format is passed |
| JSON/TOON help schema             | Asserts header `JSON/TOON output schema:`, rejects parenthetical header, checks `declarationText`, `--detailed`, `--docs` | Does not assert one-property-per-line or file `line`/`col`/`text` fields                 |
| SDK dependency boundary           | None                                                                                                                      | Package manifest not asserted in search tests                                            |
| Excess arguments                  | None in search spec                                                                                                       | `entrypoint.spec.ts` uses a probe command                                                |
| Banner omitted on subcommand help | None in search spec                                                                                                       | `entrypoint.spec.ts` covers banner rules generally                                       |

### Missing Tests

- Search-specific `--format json` / `--format toon` failure payloads (invalid kind, missing config, `--config`+`--path`).
- Search-specific invalid `--format` structured-output behaviour (whichever interpretation of D1 is accepted).
- Search `--help` one-property-per-line schema fields (`line`, `col`, `text`, `meta.limit`).
- Search excess-argument rejection.
- `handleError` unit test that `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` exit 3 with `fatal:`.
- Assertion that `@specd/cli` does not depend on `@specd/core` / `@specd/code-graph`.

### Spec Dependency Chain / consistency with change specs

- `cli:graph-search` depends on `cli:entrypoint` for CLI conventions.
- Merged `cli:graph-search` requires help to document the compact default schema; live help does that and uses the entrypoint header.
- Merged `cli:graph-search` error cases require exit 3 for open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE`. That is compatible with entrypoint’s “no other exit codes” rule by placing those failures in the system/infrastructure bucket (exit 3).
- Compact default json/toon (`omitted` rather than `omittedCounts`) is defined by the change spec’s compact requirement. The older “Output format” requirement still says json/toon SHALL include `omittedCounts`. That is an internal change-spec tension; default live JSON matches compact help and compact requirement, while `--detailed` still emits `omittedCounts`. Entrypoint only requires that whatever JSON shape is produced be documented in help.
- Merged `cli:graph-search` constraint “The `process.exit(0)` pattern remains required after closing the provider” does **not** come from `cli:entrypoint`. Entrypoint success is exit 0, which Node provides by returning. See `cli:graph-cli-context` for the direct contradiction.

### Summary counts

| Metric                        | Count                       |
| ----------------------------- | --------------------------- |
| Relevant requirements audited | 11                          |
| Satisfied                     | 10                          |
| Partial                       | 1 (structured error output) |
| Hard discrepancies            | 2 (D1, D2)                  |
| Observations                  | 2 (D3, D4)                  |
| Missing-test items            | 6                           |

---

## Spec: cli:graph-cli-context

### Requirements Summary (relevant subset)

All four requirements are relevant to `graph search`:

1. `resolveGraphCliContext` uses SDK imports; configured mode uses resolved project root without requiring VCS; bootstrap requires a VCS root and a synthetic single-workspace project.
2. `withProvider` delegates open/close to `withOpenGraphProvider`; retains format-aware fatal error reporting; MUST NOT install graph-store signal handlers or force `process.exit(0)`.
3. Graph command handlers (`search`, `hotspots`, `impact`, `stats`) obtain lifecycle through `withProvider` and shared context; platform symbols from `@specd/sdk`. (`graph index` is out of this search path except as a contrast.)
4. Graph commands MUST NOT perform host-managed pre-open lock probes; busy/stale errors come from the opened provider.

### Implementation Status

| Requirement                                     | Status                                                                                        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| resolveGraphCliContext uses SDK imports         | Satisfied                                                                                     | `resolve-graph-cli-context.ts` imports `createVcsAdapter`, `Kernel`, `SpecdConfig`, `createBootstrapGraphConfig` from `@specd/sdk`. Configured `--config` / discovery calls `resolveCliContext` → `openSpecdHost`. Configured mode sets `vcsRoot: null` and does not call VCS. Bootstrap uses `createBootstrapGraphConfig({ projectRoot: vcsRoot, vcsRoot })` with synthetic `default` workspace. Outside VCS, bootstrap throws `CliValidationError`. Tests cover bootstrap, no-config outside VCS, and configured mode outside VCS. |
| withProvider delegates to withOpenGraphProvider | Satisfied for lifecycle and `process.exit(0)`; partial for format-aware reporting before open | `with-provider.ts` builds `SdkHostContext` via `createGraphHostContext` and calls `withOpenGraphProvider`. No SIGINT/SIGTERM handlers, no `process.exit`. Search passes `{ kernel }`. Search test: successful search does not `process.exit(0)`. Live search returned exit 0. Format-aware catch exists around `withOpenGraphProvider`, but `createGraphHostContext` runs **outside** that `try` (see D5).                                                                                                                           |
| Graph command platform imports                  | Satisfied                                                                                     | `search.ts` calls `resolveGraphCliContext` then `withProvider`, imports platform types from `@specd/sdk`, and passes the already-open provider into `runGraphSearch`.                                                                                                                                                                                                                                                                                                                                                                |
| Lock helpers via SDK barrel                     | Satisfied                                                                                     | `search.ts` has no lock probe. Busy/stale tests mock provider `search` rejection after open.                                                                                                                                                                                                                                                                                                                                                                                                                                         |

`createGraphHostContext`: with a resolved kernel it returns `{ kernel, createGraphProvider: () => createCodeGraphProvider(config) }`; without a kernel it calls `createSdkContext(config, { kernel: buildCliKernelOptions() })`.

### Discrepancies

#### D5. Host-context construction failures before open are not format-aware inside `withProvider`

- **Spec:** `withProvider` MUST retain format-aware fatal error reporting before provider open.
- **Code:** `createGraphHostContext(...)` runs before the `try`. If it throws, the error bypasses `handleError(err, format)` and reaches `index.ts` `handleError(err)` with format undefined. Provider open failures inside `withOpenGraphProvider` are format-aware.
- **If the spec is right:** wrap host-context construction in the same `try` / `handleError(err, format)`.
- **If the code is right:** “before provider open” may have been intended to cover open failures, not kernel construction. Kernel construction failures are rare after a successful `resolveGraphCliContext`.

#### D6. Change spec `cli:graph-search` still requires `process.exit(0)` (consistency finding)

- **Dependency spec (`cli:graph-cli-context`):** `withProvider` MUST NOT force a successful `process.exit(0)`; normal completion returns to the CLI runtime.
- **Change spec (`cli:graph-search` Constraints):** “The `process.exit(0)` pattern remains required after closing the provider.”
- **Implementation:** follows `cli:graph-cli-context`. `search.ts` / `with-provider.ts` do not call `process.exit(0)`. Search test asserts success does not `process.exit(0)`.
- **If graph-cli-context is right:** the change-spec constraint is stale and should be removed.
- **If graph-search constraint is right:** search would need to restore forced exit, which would violate graph-cli-context and current tests.

#### D7. Search builds a second host context after `withProvider` already built one (observation)

- Search calls `withProvider(config, format, fn, { kernel })`, which builds a host context to open the provider. Inside the callback, search calls `createGraphHostContext(config, kernel)` again for `runGraphSearch`.
- Configured mode reuses the same kernel both times. Bootstrap (`kernel: null`) constructs two SDK contexts / kernels.
- Spec requires configured kernel reuse for the provider lifecycle; it does not forbid a second host object for SDK orchestration. Not scored as a hard miss.

### Test Coverage

| Scenario                                        | Coverage                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Configured mode uses `resolveCliContext`        | `graph-cli-context.spec.ts` explicit and discovered config                                        |
| Configured mode outside a repository            | Same file, explicit and discovered                                                                |
| Bootstrap synthetic default workspace           | `--path` bootstrap test                                                                           |
| Bootstrap outside repository fails              | no-config bootstrap outside VCS                                                                   |
| Provider lifecycle via SDK                      | `withProvider delegates to withOpenGraphProvider`                                                 |
| Successful command returns after cleanup        | Search spec: no `process.exit(0)`; withProvider test checks no SIGINT/SIGTERM listeners           |
| Configured provider reuses resolved kernel      | **No dedicated test**                                                                             |
| Read-only graph commands use shared context     | Search spec mocks context/`withProvider`; does not assert the real wiring in one integration test |
| Provider availability replaces host lock probes | Search busy/stale tests assert search was called (no pre-open skip)                               |

### Missing Tests

- `withProvider` / search configured path asserts the same kernel instance is passed through and reused.
- `withProvider` success path asserts `process.exit` is not called (search spec covers the command; context spec only checks signal listeners).
- Format-aware structured output when host-context construction fails before open.
- Integration test that `graph search` uses real `resolveGraphCliContext` + `withProvider` rather than mocks.

### Spec Dependency Chain / consistency with change specs

- `cli:graph-search` depends on `cli:graph-cli-context` and states the command uses shared graph CLI context, SDK types, and no host-managed pre-open lock probe. Implementation matches those statements.
- Direct contradiction: change-spec constraint still requires `process.exit(0)` (D6). Implementation and tests follow this dependency spec.
- `sdk:run-graph-search` (`no-op` in this change) opens a transient provider only when `input.provider` is omitted. CLI search always passes the `withProvider` instance, so the CLI owns lifecycle. That matches this spec.
- `sdk:with-open-graph-provider` is the helper `withProvider` delegates to. Search does not pass `recoverOpenFailure`.

### Summary counts

| Metric                        | Count                                                    |
| ----------------------------- | -------------------------------------------------------- |
| Relevant requirements audited | 4                                                        |
| Satisfied                     | 3                                                        |
| Partial                       | 1 (`withProvider` format-aware reporting before open)    |
| Hard discrepancies            | 1 implementation (D5) + 1 change-spec contradiction (D6) |
| Observations                  | 1 (D7)                                                   |
| Missing-test items            | 4                                                        |

---

## Spec: sdk:host-context

### Requirements Summary (relevant subset)

All four requirements are on the search bootstrap path:

1. `SdkHostContext` shape: `kernel` + `createGraphProvider`; no duplicate `config`; factory is synchronous and returns a fresh provider.
2. `createSdkContext` awaits `createKernel`, closes over the same `config`, preserves default code-graph composition when `options.graph` is omitted.
3. `openSpecdHost` discovery / forced path / mixed-input rejection / options forwarding / warnings on `config` / opt-in bootstrap fallback.
4. Config mutation boundary: host context has no write methods.

Search configured mode uses `openSpecdHost` through `resolveCliContext` **without** `allowBootstrapFallback`. CLI bootstrap is owned by `resolveGraphCliContext`, not by SDK fallback. `runGraphSearch` reads config only through `ctx.kernel.project.getConfig.execute()`.

### Implementation Status

| Requirement              | Status                                                                             | Evidence                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | Satisfied                                                                          | `host-context.ts` exposes `kernel` and `createGraphProvider` only. `createGraphHostContext` with a kernel builds the same shape. `runGraphSearch` reads config via `kernel.project.getConfig.execute()`.                                                                                                                                                               |
| createSdkContext         | Satisfied                                                                          | Awaits `createKernel(config, options?.kernel)` and returns `createGraphProvider: () => createCodeGraphProvider(config, options?.graph)`. Tests assert same config reference, graph option forwarding, and distinct providers per call.                                                                                                                                 |
| openSpecdHost            | Satisfied for implemented scenarios that tests cover; one verify scenario untested | Rejects mixed `configPath`+`startDir`. Discovery uses `createDefaultConfigLoader`. Forced path uses `{ configPath }`. `startDir` discovery supported. Warnings stay on `config`. Fallback only when `allowBootstrapFallback === true`, discovery fails with `ConfigNotFoundError`, and `configPath` is absent. CLI `resolveCliContext` does not set the fallback flag. |
| Config mutation boundary | Satisfied                                                                          | `SdkHostContext` has no `initProject` / `addPlugin` / `removePlugin`.                                                                                                                                                                                                                                                                                                  |

CLI `createGraphHostContext` with an existing kernel does **not** call `createSdkContext`; it still closes `createGraphProvider` over the same `config` used for that kernel. That matches the “same config” intent.

### Discrepancies

No hard implementation discrepancy found on the search path.

#### D8. `openSpecdHost` mixed-input rejection throws a generic `Error` (observation)

- Spec requires the call to fail before loader bootstrap and tell the caller to choose either `configPath` or `startDir`. Implementation throws `new Error('openSpecdHost accepts either configPath or startDir, but never both')`. Behaviour matches; the error is not a `SpecdError`. CLI search never calls `openSpecdHost` with both inputs.

#### D9. Bootstrap config omits optional `specdPath` (observation, shared with `core:config`)

- `createBootstrapGraphConfig` sets `configPath` to `<projectRoot>/.specd/config` and does not set `specdPath`. Provider composition uses `config.configPath`. Search in this configured repo does not use bootstrap config.

### Test Coverage

| Scenario                                          | Coverage in `host-context.spec.ts`                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------- |
| Context exposes kernel and provider factory only  | Partial: asserts kernel identity; does not assert absence of top-level `config` |
| Provider factory uses same config as kernel       | Yes                                                                             |
| createSdkContext awaits kernel construction       | Implicit (async tests)                                                          |
| Each provider call returns new instance           | Yes                                                                             |
| Discovery from cwd                                | Yes                                                                             |
| Discovery from startDir                           | Yes                                                                             |
| Forced config path                                | Yes                                                                             |
| Mixed bootstrap inputs rejected                   | Yes                                                                             |
| SDK composition options forwarded                 | Yes                                                                             |
| Config warnings remain on returned config         | Yes                                                                             |
| Host result does not duplicate warnings           | Yes                                                                             |
| Opt-in bootstrap fallback constructs a graph host | Yes                                                                             |
| Explicit configuration never falls back           | **Missing**                                                                     |
| Host context has no write methods                 | **Missing** as a type/export assertion                                          |

### Missing Tests

- `openSpecdHost({ configPath, allowBootstrapFallback: true })` propagates the explicit load error and does not synthesize a host.
- Bootstrap fallback when no VCS root can be resolved preserves the normal error.
- `SdkHostContext` / `createSdkContext` result has no top-level `config`.
- Type/export assertion that host context has no mutation methods.
- CLI test that configured `graph search` does not enable `allowBootstrapFallback`.

### Spec Dependency Chain / consistency with change specs

- `sdk:run-graph-search` depends on `sdk:host-context` and reads config through `ctx.kernel.project.getConfig.execute()`, matching “MUST NOT store a duplicate copy of SpecdConfig”.
- Path projection uses `projectRoot` and workspace `codeRoot` from that config, matching `core:config` workspaces.
- `cli:graph-search` configured mode goes through CLI context → `openSpecdHost`; bootstrap stays in CLI/`createBootstrapGraphConfig`. No contradiction with host-context fallback rules because CLI does not enable SDK fallback.
- `code-graph:graph-store` does not redefine host-context shape.

### Summary counts

| Metric                        | Count      |
| ----------------------------- | ---------- |
| Relevant requirements audited | 4          |
| Satisfied                     | 4          |
| Partial                       | 0          |
| Hard discrepancies            | 0          |
| Observations                  | 2 (D8, D9) |
| Missing-test items            | 5          |

---

## Spec: sdk:with-open-graph-provider

### Requirements Summary (relevant subset)

All four requirements apply to search, because CLI `withProvider` and SDK `runGraphSearch` (when no caller provider is passed) both use this helper:

1. Signature: create provider, optional `beforeOpen`, parameterless `open()`, callback, close, optional `afterClose`; optional `recoverOpenFailure` closes first, retries open at most once.
2. Error propagation: close without masking the original error; no implicit retry; never `process.exit()`.
3. No process exit side effects.
4. Optional `beforeOpen` / `afterClose` hooks.

CLI search does not pass recovery or lifecycle hooks. SDK search uses the helper only when `input.provider` is omitted; CLI always supplies a provider, so the CLI helper owns open/close for the command.

### Implementation Status

| Requirement                     | Status    | Evidence                                                                                                                                                                                                                                          |
| ------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| withOpenGraphProvider signature | Satisfied | `with-open-graph-provider.ts`: `createGraphProvider()`, `beforeOpen`, `provider.open()`, `fn`, close. Recovery path: `closeBeforeRecovery()`, callback, single retry `open()`. Tests cover success order, recovery retry once, declined recovery. |
| Error propagation               | Satisfied | Callback throw: close with suppressed close errors, original error rethrown. Open failure without recovery: close then throw. Failed recovery / retry: no further retry; `afterClose` still runs. Tests cover these cases.                        |
| No process exit side effects    | Satisfied | Implementation never calls `process.exit`. Test `does not call process.exit`.                                                                                                                                                                     |
| Optional beforeOpen hook        | Satisfied | `beforeOpen` runs after creation and before `open()`. `afterClose` runs after close attempts, including open failure. Tests cover order.                                                                                                          |

CLI `withProvider` does not install signal handlers and does not call `process.exit(0)`, matching both this spec and `cli:graph-cli-context`.

### Discrepancies

No hard implementation discrepancy found.

#### D10. Declined recovery does not close again (observation)

- After initial open failure, implementation closes, then invokes recovery. If recovery returns `false`, it runs `afterClose` and throws the original error without a second close. Spec says close before recovery; the provider is already closed. Tests assert `close` once on declined recovery.

#### D11. Recovery is unused on the CLI search path (observation)

- Spec allows optional recovery. Search/`withProvider` do not pass `recoverOpenFailure`. Stale/busy failures surface as thrown provider errors. Compatible with graph-search “busy and stale availability semantics remain provider-owned.”

### Test Coverage

`packages/sdk/test/composition/with-open-graph-provider.spec.ts` covers:

- open before fn, close after success
- afterClose after success, afterClose failure, close failure
- original error preserved when close fails
- beforeOpen before open
- close and afterClose when open fails with/without beforeOpen
- recover, retry once
- declined recovery preserves original failure
- recovery throw and retry-open failure remain terminal
- no `process.exit`

`run-graph-search.spec.ts` covers transient open/close when provider is omitted, and no close of a caller-owned provider.

`graph-cli-context.spec.ts` covers `withProvider` delegation.

### Missing Tests

- Declined recovery asserts `afterClose` runs.
- CLI search integration that the provider `close` ran after a successful command (current search tests mock `withProvider`).
- Search path with json format when `withOpenGraphProvider` throws `GRAPH_BUSY` through the real `withProvider` (current tests mock `withProvider` and call `handleError` themselves).

### Spec Dependency Chain / consistency with change specs

- `sdk:run-graph-search` requires `withOpenGraphProvider` when `input.provider` is omitted, and caller-owned lifecycle when provided. Implementation matches.
- `cli:graph-cli-context` requires `withProvider` to delegate to this helper and not `process.exit(0)`. Implementation matches this SDK spec.
- Merged `cli:graph-search` constraint requiring `process.exit(0)` contradicts this spec’s “MUST NOT call `process.exit()`” only at the CLI adapter; the SDK helper itself complies.
- `code-graph:graph-store` busy/stale errors propagate through this helper unchanged; CLI maps them to exit 3.

### Summary counts

| Metric                        | Count        |
| ----------------------------- | ------------ |
| Relevant requirements audited | 4            |
| Satisfied                     | 4            |
| Partial                       | 0            |
| Hard discrepancies            | 0            |
| Observations                  | 2 (D10, D11) |
| Missing-test items            | 3            |

---

## Spec: core:config

### Requirements Summary (relevant subset)

`core:config` is large. Requirements that graph search actually consumes:

| Requirement                           | Why it is in scope                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Config file location and format       | `--config` forced load; discovery walk; bootstrap exception for graph commands                       |
| Workspaces                            | Path projection uses `projectRoot` and workspace `codeRoot`; bootstrap synthetic `default` workspace |
| Workspace-level graph configuration   | Indexed categories / include-tests / include-ignored / exclude paths originate here                  |
| Project-relative graph path semantics | Search results expose `projectRelativePath`; graph filters are project-root-relative                 |
| Config path and derived directories   | Provider storage root for the graph database searched at query time                                  |
| Startup validation                    | Invalid config must fail before search proceeds                                                      |
| Project-level graph configuration     | `testPaths` / `ignorePaths` / `includePaths` / `excludePaths` affect what search can see             |
| Graph file size limit                 | Files omitted at index time cannot appear in source-content search                                   |
| Legacy configuration warnings         | Loaded config warnings are emitted at CLI bootstrap                                                  |

Out of scope: privacy, actor provider, schema reference/plugins/overrides, storage adapters for changes, template variables, context spec selection, context mode, approvals, logging, LLM optimization, plugin declarations, config writer port.

### Implementation Status

| Requirement                           | Status                                                                 | Evidence                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | Satisfied for configured search; bootstrap is the documented exception | `--config` loads that file only. Discovery uses `createDefaultConfigLoader`. Live missing forced path exits 1. Graph `--path` / no-config inside a repo uses bootstrap, which this requirement explicitly allows.                                                                                        |
| Workspaces                            | Satisfied on the search projection path                                | `toProjectRelativePath` looks up `config.workspaces` `codeRoot` and `relative(projectRoot, join(codeRoot, path))`. Bootstrap config declares one `default` workspace with `codeRoot` at the VCS root.                                                                                                    |
| Workspace-level graph configuration   | Satisfied as consumed input, not re-validated here                     | Search forwards `includeTests` / `includeIgnored` / `fileCategories` / `excludePaths` to the provider. Category membership is an index-time product of this config.                                                                                                                                      |
| Project-relative graph path semantics | Satisfied on SDK projection                                            | `runGraphSearch` projects to `projectRelativePath`. Live compact selectors use project-relative paths (`packages/cli/src/commands/graph/with-provider.ts:function:withProvider`).                                                                                                                        |
| Config path and derived directories   | Partial / discrepant on graph persistence root                         | Spec: `{specdPath}/graph` is the graph persistence root. Implementation: `createCodeGraphProvider(SpecdConfig)` uses `config.configPath` as store `storagePath`; SQLite then opens `join(storagePath, 'graph')`, i.e. `{configPath}/graph`. This repo’s live DB is under `.specd/config/graph`. See D12. |
| Startup validation                    | Satisfied on the search path                                           | Invalid/missing `--config` fails before provider open (live missing config exit 1).                                                                                                                                                                                                                      |
| Project-level graph configuration     | Satisfied as consumed input                                            | Search `--include-tests` / `--include-ignored` / `--all` / `--category` map onto indexed categories defined by project+workspace graph config.                                                                                                                                                           |
| Graph file size limit                 | Not re-audited as indexer behaviour                                    | Search reads persisted `FileNode.content`. Files skipped by the size limit are absent from search. No search-path contradiction found.                                                                                                                                                                   |
| Legacy configuration warnings         | Satisfied at CLI bootstrap                                             | `resolveCliContext` emits `config.warnings` as `warning:` lines. `openSpecdHost` leaves warnings on `config`.                                                                                                                                                                                            |

### Discrepancies

#### D12. Graph persistence root: `{specdPath}/graph` vs `{configPath}/graph`

- **Spec (`core:config`)**: derived directory `{specdPath}/graph` is “graph persistence root used by code-graph backends”; `{specdPath}/tmp` is temporary scratch for graph/indexing artifacts. In memory, `specdPath` defaults to `<projectRoot>/.specd` and `configPath` defaults to `<specdPath>/config`.
- **Code:** `createCodeGraphProvider` comment and implementation: “When given `SpecdConfig`, derives the storage path from `config.configPath`.” SQLite store treats that path as the root owning `graph/` and `tmp/`, so files land in `<configPath>/graph` and `<configPath>/tmp`. Live tree: `.specd/config/graph/` exists and holds the searched database. Bootstrap config likewise sets `configPath` to `<projectRoot>/.specd/config`.
- **If the spec is right:** provider composition should open `{specdPath}/graph` (and tmp under `{specdPath}/tmp`). Search currently queries a different directory than the spec names.
- **If the code is right:** `core:config` derived-directory text is stale; `{configPath}/graph` is the actual persistence root. `code-graph:composition` / store comments already describe `storagePath` as the root owning `graph/` and `tmp/`.
- Search still works against the implemented location. This is a config/composition contract mismatch that search inherits.

#### D13. Merged `code-graph:graph-store` still mentions “config-relative file paths” (consistency observation)

- Store spec: file nodes carry “canonical workspace-prefixed paths and config-relative file paths”.
- `sdk:run-graph-search` and `cli:graph-search` require public search output to use `projectRelativePath` and omit `configRelativePath`.
- Store persistence of an alternate path identity is not by itself a public-output contradiction. Public search projection follows the SDK/CLI specs and `core:config` project-relative semantics.

#### D14. Change-spec file-search performance vs config (no contradiction found)

- This change’s store/search work (persisted content, source-content candidates, LF/CRLF line resolution) consumes already-indexed files. It does not redefine discovery, workspace layout, or `--config` meaning.
- `sdk:run-graph-search` remains `no-op` and still projects paths from kernel config.

### Test Coverage

This batch did not re-run the full config-loader suite. Search-relevant coverage:

| Area                                      | Coverage                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| Forced `--config` on search               | Live CLI; search unit test forwards `configPath`                          |
| Discovery                                 | Live search without `--config`; context unit tests                        |
| Bootstrap synthetic workspace             | `graph-cli-context.spec.ts`; `createBootstrapGraphConfig`                 |
| Path projection from workspace `codeRoot` | `run-graph-search.spec.ts` projectRelativePath assertions                 |
| Graph DB location                         | No search/config test asserts `{specdPath}/graph` vs `{configPath}/graph` |
| include-tests / category filters          | Search and SDK option-forwarding tests                                    |

### Missing Tests

- Assert the opened graph store path against the `core:config` derived directory (`{specdPath}/graph` or the intended `{configPath}/graph` after the discrepancy is resolved).
- Search against a non-default `specdPath` to prove the provider follows the resolved config.
- Configured search with workspace `codeRoot` outside project root still emits the specified project-relative / fallback path.
- Bootstrap search uses the synthetic `default` workspace `codeRoot` for `projectRelativePath`.

### Spec Dependency Chain / consistency with change specs

- `cli:graph-search` and `sdk:run-graph-search` both depend on `core:config`.
- SDK path projection “using project and workspace configuration alone” matches Workspaces + project-relative path semantics.
- Change spec `--config` / `--path` mutual exclusion matches config’s rule that `--config` is a file entrypoint, never a repository-root selector (`--path` is the bootstrap selector).
- Store spec `storagePath` is backend-neutral; the `{specdPath}/graph` vs `{configPath}/graph` mismatch is between `core:config` and provider composition, not a new contradiction introduced by the file-source performance deltas.
- Graph file size / testPaths / ignorePaths remain index-time config; search only filters the indexed categories.

### Summary counts

| Metric                        | Count                                          |
| ----------------------------- | ---------------------------------------------- |
| Relevant requirements audited | 9                                              |
| Satisfied                     | 7                                              |
| Partial                       | 1 (config path / graph persistence root)       |
| Not re-audited in depth       | 1 (graph file size limit as indexer behaviour) |
| Hard discrepancies            | 1 (D12)                                        |
| Observations                  | 2 (D13, D14)                                   |
| Missing-test items            | 4                                              |

---

## Batch summary

| Spec                           | Relevant reqs | Satisfied | Partial | Hard discrepancies | Change-spec contradictions                                                                                                     |
| ------------------------------ | ------------- | --------- | ------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `cli:entrypoint`               | 11            | 10        | 1       | 2 (D1, D2)         | Compact vs older `omittedCounts` wording is internal to `cli:graph-search`; help matches compact default                       |
| `cli:graph-cli-context`        | 4             | 3         | 1       | 1 (D5)             | **Yes:** `cli:graph-search` still requires `process.exit(0)` (D6)                                                              |
| `sdk:host-context`             | 4             | 4         | 0       | 0                  | None                                                                                                                           |
| `sdk:with-open-graph-provider` | 4             | 4         | 0       | 0                  | Change-spec `process.exit(0)` would contradict SDK “MUST NOT call process.exit” at the host; SDK helper complies               |
| `core:config`                  | 9             | 7         | 1       | 1 (D12)            | Store “config-relative file paths” vs public `projectRelativePath` is persistence vs output, not a search-output contradiction |

**Known facts**

- Help header is exactly `JSON/TOON output schema:` with one property per line: **pass**.
- `graph search` does not call `process.exit(0)`; provider close then return: **pass** (implementation + tests + live exit 0).
- `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` map to exit 3: **pass** (`handleError` + search tests).

**Highest-priority findings**

1. **D6** — merged `cli:graph-search` constraint still requires `process.exit(0)` after provider close, contradicting `cli:graph-cli-context` and `sdk:with-open-graph-provider`. Code and tests follow the dependency specs.
2. **D12** — `core:config` names `{specdPath}/graph` as the graph persistence root; search’s provider opens `{configPath}/graph`.
3. **D1 / D2** — entrypoint structured-error / typed-error gaps on the search command (`--format invalid` empty stdout; validation rewrapped as `CLI_ERROR`).
4. **D5** — `withProvider` host-context construction sits outside format-aware error handling.

**Batch totals**

- Specs audited: 5
- Relevant requirements: 32
- Satisfied: 28
- Partial: 3
- Hard implementation discrepancies: 4 (D1, D2, D5, D12)
- Change-spec contradictions with this batch: 1 (D6)
- Observations: 9

This change did not modify the five dependency specs. File-source performance work lives mainly in code-graph search/store; CLI/SDK search still consume these host, lifecycle, and config contracts as described above.

---

# Partial: code-graph-deps

# Partial: code-graph dependency specs (graph-search focus)

Change: `graph-search-file-source-perf`  
Batch: `code-graph:composition`, `code-graph:document-model`, `code-graph:resolve-symbol-reference`, `code-graph:symbol-model`, `code-graph:staleness-detection`  
These specs are **not** in the change. Loaded with `node packages/cli/dist/index.js specs show <specId> --format toon`.  
Change merged specs checked for contradiction: `cli:graph-search`, `sdk:run-graph-search` (no-op delta), `code-graph:graph-store`.  
Graph: `stale: false`, `state: current`, `contentFresh: true`.  
Mode: read-only. Focus: graph search, file source-content candidates, symbol identity, document search, provider composition.

## Known facts verified

| Claim                                                                                              | Result        | Evidence                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SourceContentCandidateQuery` has `limit` as page size and no snippet field                        | **Confirmed** | `packages/code-graph/src/domain/value-objects/source-search.ts` lines 8–18: `limit`, optional `cursor`, path/workspace/exclusion filters. No `snippet` / `includeSnippet`.                                                                                                                                                                                                               |
| SQLite `searchSourceContentCandidates` clamps page to 512                                          | **Confirmed** | `SQLiteGraphStore.searchSourceContentCandidates` forwards to the worker. `SQLiteGraphDatabase.searchSourceCandidates` sets `pageLimit = Math.min(query.limit, 512)` (`sqlite-graph-database.ts:2277`). Test: `sqlite-graph-store.spec.ts` “clamps a source-content candidate page size above 512” requests `limit: 513` and expects 512 candidates plus `nextCursor`.                    |
| File search verifies persisted `FileNode.content`; LF/CRLF equivalent; lone CR is not a line break | **Confirmed** | `SearchCodeGraph.searchFiles` calls `findSourceMatches(candidate.file.content ?? '', …)` and does not read live files. `createLineIndex` starts a new line only on `\n` (char code 10). CRLF `\r` is stripped from snippet lines and excluded from the next-line column. Tests in `search-code-graph.spec.ts` cover LF/CRLF range equality, lone-CR line 1, and snippet joins with `\n`. |
| Provider search normalizes exact `--file` selectors                                                | **Confirmed** | `CodeGraphProviderImpl.search` (`code-graph-provider.ts:1001-1016`) skips wildcards; otherwise `resolveFileSelector` and, when exactly one `kind: 'file'` hit exists, rewrites `filePattern` to `canonicalPath` and sets `exactFile: true`. Composition test covers config-relative `packages/root/src/messages.ts`.                                                                     |

Caveats on those facts:

- Exact-file rewrite keeps only `kind === 'file'`. A selector that uniquely matches a document is not rewritten to `exactFile`.
- Verification uses `candidate.file.content ?? ''`. Missing persisted content yields no file matches rather than a live-disk fallback.
- Lone CR stays on the same line. Column math also subtracts 1 when the character before an offset is `\r`, including a lone CR. The change’s `cli:graph-search` line-ending requirement says a CRLF `\r` must not increment the column and that columns remain UTF-16; it does not say a lone CR is skipped as a column. That UTF-16/lone-CR column question belongs to the change-spec audit. These five dependency specs do not define source-search column arithmetic.

---

## Spec: code-graph:composition

### Requirements Summary (relevant subset)

1. **CodeGraphProvider facade** — querying includes `getDocument`, FTS, and search. Each composite operation performs exactly one availability/staleness validation before bounded fan-out. Lifecycle remains explicit.
2. **Lifecycle management** — callers MUST `open()` before query/search. `close()` is idempotent.
3. **Host use cases** — search, hotspots, impact, and traversal remain facade delegates. Host use cases MUST NOT replace `provider.search`.
4. **Symbol-reference provider surface** — selector resolution distinguishes unique/ambiguous/missing. Empty selectors reject with `INVALID_GRAPH_SELECTOR`.
5. **Adapter-backed reference normalization** — unanchored `Tipo.miembro` / `Tipo::miembro` resolves by stored `qualified_name`. Other unanchored text stays unresolved. Indexing and resolution share one `AdapterRegistry`.
6. **Code Graph-orchestrated search surface** — one multi-category `search` accepting `symbols | files | specs | documents`, shared filters, per-category limit, and snippet preference. Exact file filters normalize from canonical workspace-relative, config/project-relative, or absolute form to one graph file. Wildcards remain patterns. Code Graph owns expansion, candidate lanes, precise file occurrences, symbol-range suppression, ranking, grouping, and limits. Exact single-file searches return every retained occurrence. Delivery adapters MUST NOT merge category searches. Public surface exports unified search contracts; backend candidate types stay internal.
7. **Package exports (search slice)** — `SearchOptions`, `SearchCategory`, `SearchCodeGraphInput`, `SearchCodeGraphResult`, source-content/spec/document result types, `DocumentNode`, `normalizeFileSelectorPath`.

Out of this batch’s search focus: Pass 1 worker wiring, filtered-impact surface, factory/backend registry, isolated index worker, resolution-aware impact internals.

### Implementation Status

| Requirement                     | Status                                | Evidence                                                                                                                                                                                                                                       |
| ------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facade search + FTS             | Implemented                           | `CodeGraphProvider.search`, `searchDocuments`, `searchSpecs`, `searchSymbols`. Unified `search()` calls `assertAvailable()` then `SearchCodeGraph`.                                                                                            |
| One availability check          | Partial                               | `search()` calls `assertAvailable()`. Exact non-wildcard `filePattern` then calls public `resolveFileSelector()`, which calls `assertAvailable()` again (`code-graph-provider.ts:550-551` and `:1001-1016`).                                   |
| Lifecycle                       | Implemented                           | `assertProviderOpen()` throws `StoreNotOpenError`. CLI search opens via `withProvider`; SDK uses `withOpenGraphProvider` or a caller-owned provider.                                                                                           |
| Host use cases                  | Implemented                           | Search stays on `provider.search`. SDK `runGraphSearch` forwards one `provider.search(...)`.                                                                                                                                                   |
| Selector surface                | Implemented                           | `resolveFileSelector` / `resolveSymbolSelector` on the provider. Empty selector throws `InvalidGraphSelectorError`.                                                                                                                            |
| Adapter-backed qualified lookup | Implemented for the search exact lane | `SearchCodeGraph.exactQualifiedTargets` uses `qualifiedLookupText` + `findLogicalSymbolsByQualifiedNames`. `::` maps to the stored dotted spelling.                                                                                            |
| Unified search surface          | Implemented                           | `SearchCodeGraph.execute` expands the query, runs symbol/spec/document lanes, pages source-content candidates at page size 512, verifies persisted content, suppresses declaration duplicates, ranks, groups, and applies per-category limits. |
| Exact file filter normalization | Implemented                           | Non-wildcard `filePattern` is resolved. A unique `kind: 'file'` match rewrites to `canonicalPath` and sets `exactFile: true`. Wildcards skip resolution.                                                                                       |
| Delivery adapters               | Implemented                           | CLI `graph search` calls `runGraphSearch`, which calls `provider.search` once. CLI tests assert `searchDocuments` is not used to merge.                                                                                                        |
| Public search contracts         | Implemented                           | `public.ts` does not export `SourceContentCandidateQuery`. Unified search input/result types are public.                                                                                                                                       |

### Discrepancies

1. **Double availability validation on exact-file search**
   - Spec: “Each composite provider operation performs exactly one availability/staleness validation before bounded fan-out.”
   - Code: `search()` validates, then public `resolveFileSelector()` validates again.
   - Spec-wrong possibility: nested public selector resolution is a separate facade call, so each public method validating itself matches lifecycle rules.
   - Code-wrong possibility: `search` is one composite operation; the inner call should use the internal helper, or `search` should skip the second check.
   - Impact: exact `--file` searches pay a second lock/generation check. Results still return. This is pre-existing relative to the change’s selector-normalization requirement, which the second check does not violate.

2. **Exact-file resolution keeps only `kind: 'file'`**
   - Spec: normalize an exact file filter to “one graph file”.
   - Code: resolved selector hits are filtered to `entry.kind === 'file'`. A selector that uniquely matches a document does not become `exactFile`.
   - Spec-wrong possibility: “graph file” means source `FileNode`, and CLI `--file` applies to symbol and source-file categories.
   - Code-wrong possibility: document identities are also file-bearing selectors (`ResolvedFileSelector` includes documents), so an exact document path is not normalized.
   - Search still returns document hits from the documents lane. The path is not rewritten.

No discrepancy found for unified `provider.search` ownership, four-category grouping, snippet preference remaining on the provider/use-case surface, or CLI/SDK single-call delegation.

### Test Coverage

- `packages/code-graph/test/composition/code-graph-provider.spec.ts`: unified `provider.search` for files; config-relative exact file keeps every occurrence (`totalMatches: 15`, `omittedMatches: 0`); `resolveFileSelector` for project-relative paths.
- `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: multi-category execute, source-content paging at 512, snippet preference omitted from the candidate query, exact-file exhaustive matches, CRLF/LF file ranges, lone CR, qualified-name exact lane, wildcard and exact `--file` on symbol lanes.
- `packages/cli/test/commands/graph-search.spec.ts`: CLI delegates once with all four categories; does not call lower-level search methods; `--documents` rendering.
- `packages/sdk/test/orchestration/run-graph-search.spec.ts`: SDK forwards options to `provider.search`; document path projection.

### Missing Tests

- Provider `search` with canonical `workspace:path` and absolute filesystem selectors. The verify scenario lists all three forms; the composition test covers config-relative only.
- Provider `search` when the exact selector uniquely matches a document.
- Assertion that exact-file `search` performs one availability validation.
- Unified `SearchCodeGraph.execute({ categories: ['documents'] })` returning only `DocumentNode` rows. CLI tests mock the provider.

### Spec Dependency Chain / consistency with change specs

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:indexer`, `code-graph:traversal`, `default:_global/architecture`, `code-graph:get-graph-health`, `code-graph:index-project-graph`, `code-graph:get-spec-coverage`, `code-graph:get-change-spec-coverage`, `code-graph:resolve-symbol-reference`, `code-graph:isolated-index-worker`.
- Consumed by change specs: `cli:graph-search`, `sdk:run-graph-search`.

Consistency:

- Merged `code-graph:graph-store` moves snippet preference and category limits off the store candidate query and onto Code Graph. Composition still requires the **provider** search operation to accept snippet preference and a per-category limit. Those layers are distinct. No contradiction.
- Merged `cli:graph-search` still requires one unified Code Graph request, exact `--file` forms (canonical, config/project-relative, absolute), and wildcard pattern semantics. That matches composition’s orchestrated search surface.
- Merged `sdk:run-graph-search` is a no-op and still forwards `file`/`filePattern`, `exactFile`, categories including `documents`, `limit`, and snippet flags to `provider.search`. Compatible with composition.
- Composition “shared filters” can be read as applying `filePattern` to every selected category. CLI graph-search (base and merged) says `--file` applies to symbol and source-file categories. Document search currently ignores `filePattern`. That tension is with composition/document-model, not a new contradiction introduced by the change deltas.

### Summary counts

- Requirements in spec: 13
- Search-relevant requirements audited: 7
- Implemented: 6
- Partial: 1 (single availability validation)
- Missing: 0
- Discrepancies: 2
- Missing tests: 4
- Change-spec contradictions: 0

---

## Spec: code-graph:document-model

### Requirements Summary (relevant subset)

1. **DocumentNode properties** — `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`.
2. **Reserved root namespace** — project-global files use `root:<project-relative-path>` and `workspace: root`.
3. **Textual classification fallback** — non-adapter textual files become documents; binary files skipped; filesystem `specsPath` artifacts excluded; workspace-owned files not duplicated as `root:` documents.
4. **Search category** — documents are a first-class search category; results can be filtered to include or exclude `DocumentNode` hits.

Constraints relevant to search identity: document `path` MUST NOT collide with a `FileNode` path in the same workspace; `root` is reserved; workspace `codeRoot` files MUST NOT also be `root:` documents.

### Implementation Status

| Requirement             | Status                                       | Evidence                                                                                                                                                                                                                                                        |
| ----------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties | Implemented                                  | `DocumentNode` in `packages/code-graph/src/domain/value-objects/document-node.ts` has the five required fields. `createDocumentNode` normalizes paths.                                                                                                          |
| Root namespace          | Implemented                                  | Store contract and SQLite tests persist `root:` documents. Unified file search can return `root:src/messages.ts` when that identity is a `FileNode`; document identities remain `root:` / workspace-prefixed.                                                   |
| Textual classification  | Implemented (indexing; search depends on it) | Document discovery is indexer-owned. Full indexing audit was not repeated in this search-focused batch.                                                                                                                                                         |
| Search category         | Implemented                                  | Unified search includes `documents` by default. `SearchCodeGraph` calls `store.searchDocuments` only when `documents` is selected. CLI `--documents` restricts categories. SDK projects document `path` + `projectRelativePath` and omits `configRelativePath`. |

Search result shape: `UnifiedDocumentSearchResult` carries the full `DocumentNode` plus score, snippet, `startLine`, `endLine`. SQLite `searchDocuments` ranks identity and FTS, filters workspace and exclude lists, and computes line ranges from persisted `content` with `split(/\r?\n/)`.

### Discrepancies

1. **`filePattern` is not applied to document search**
   - Spec (document-model): category include/exclude is required; path filters are not named.
   - Spec (composition): unified search accepts “shared filters”.
   - Spec (cli:graph-search, base and merged): `--file` “applies to symbol and source-file categories”.
   - Code: `SearchCodeGraph` passes `filePattern` into `SearchOptions` for `searchDocuments`, but SQLite `searchDocuments` (`sqlite-graph-database.ts:2239-2243`) filters workspace and exclude lists only.
   - Spec-wrong possibility: document-model and CLI intentionally leave `--file` off documents.
   - Code-wrong possibility: composition “shared filters” includes the file filter for every selected category.
   - Observable effect: `graph search <q> --documents --file <path>` still returns documents outside that path.

2. **Document match line ranges vs source-file CRLF rule**
   - Change specs require LF/CRLF-equivalent ranges for **source-file** matches.
   - Document-model only requires searchable documents and match locations.
   - SQLite document ranges use `content.substring(0, index).split(/\r?\n/).length`, which treats CRLF as one break. Lone CR is not a break. This is consistent with the source-file line-break rule even though document-model does not state it.

No discrepancy found for document category presence, `root:` identities in search hits, or `projectRelativePath` on document results.

### Test Coverage

- `graph-store.contract.ts`: upsert/retrieve document; `searchDocuments` prefers identity hits.
- `sqlite-graph-store.spec.ts`: document identity ranking; FTS identity fallback including project-relative document paths.
- CLI `graph-search.spec.ts`: `--documents` JSON/text output; compact JSON currently expects repository-relative `path` (`packages/core/docs/architecture.md`) and no `configRelativePath`.
- SDK `run-graph-search.spec.ts`: document `projectRelativePath` projection.
- Composition provider search test asserts `documents: []` when only `files` is requested.

### Missing Tests

- `SearchCodeGraph.execute({ categories: ['documents'] })` against a store that contains both a matching file and a matching document, asserting only documents return.
- Unified search excluding documents (`categories` without `documents`) returns `documents: []` even when document FTS would hit.
- Document search with `--file` / `filePattern` (current ignore behavior is untested).
- Document-model verify “Documents are searchable separately” is covered at store/CLI presenter level, not at `provider.search`.

### Spec Dependency Chain / consistency with change specs

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `core:config`.
- Consumed by change specs: `cli:graph-search`, `sdk:run-graph-search`.

Consistency:

- Merged `cli:graph-search` keeps `--documents` as a category selector and keeps document `projectRelativePath` without `configRelativePath`. Compatible with document-model’s first-class search category.
- Merged `sdk:run-graph-search` still projects document `path` and `projectRelativePath`. Compatible.
- Merged `code-graph:graph-store` source-content candidate query is over persisted `FileNode.content`, not `DocumentNode.content`. Documents remain on `searchDocuments`. No contradiction: file source-content search and document search stay separate lanes.
- Change line-ending rules are scoped to source-file match ranges and snippets. Document-model does not require those rules. Current document range splitting already treats LF and CRLF as equivalent.

### Summary counts

- Requirements in spec: 4
- Search-relevant requirements audited: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 1 (filePattern on documents; CLI spec authorizes current `--file` scope)
- Missing tests: 4
- Change-spec contradictions: 0

---

## Spec: code-graph:resolve-symbol-reference

### Requirements Summary (relevant subset)

1. **Structured reference input** — `Tipo.miembro` / `Tipo::miembro` resolve by stored `qualified_name` equality. `::` compares as dotted spelling. Every equal match is returned. A supplied file or public surface filters visibility. Lookup MUST NOT derive `qualified_name` from owner+member. `MemberForm` MUST NOT remain an input field.
2. **Logical canonical targets** — consumers receive logical targets with contributing declarations, not an arbitrary first physical symbol. Spec text still says the target exposes “member form”.
3. **Resolution target kind and declaration evidence** — selector entry points return discriminated logical vs declaration targets.
4. **Deterministic resolution precedence** — qualified-name equality is precedence step 2. Search exact lane must not treat a bare name as qualified.
5. **Resolution outcomes** — `resolved` / `ambiguous` / `unresolved` / `missing` with reason codes (selector/impact path).
6. **Freshness and coverage gate** — resolution consumes freshness assessment. Search ranking is a separate corpus-wide read.

Out of search focus: package import bindings, hierarchy-aware members, batch resolver internals, return-principal typing.

Search does **not** call `ResolveSymbolReference` for ranked hits. It uses the same stored `qualified_name` lookup the resolver uses for step 2, which matches `cli:graph-search` semantic-first candidate lanes.

### Implementation Status

| Requirement                   | Status                       | Evidence                                                                                                                                                                                                                      |
| ----------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Qualified-name equality       | Implemented                  | `qualifiedLookupText` accepts dotted and `::` spellings. SQLite `findLogicalSymbolsByQualifiedNames` queries `WHERE qualified_name IN (...)` only (`sqlite-graph-database.ts:2763`). Search exact lane uses that API.         |
| Every equal match returned    | Implemented                  | Search returns every stored equal `qualified_name`. Resolver tests cover the same lookup.                                                                                                                                     |
| File filter on qualified hits | Implemented                  | `exactQualifiedTargets` keeps a target when a declaration `location.filePath` or the target `surface` matches `matchesSearchFilePattern`. This now applies to wildcard and exact selectors, not only patterns containing `:`. |
| Bare name is not qualified    | Implemented                  | `qualifiedLookupText('execute')` is undefined.                                                                                                                                                                                |
| Logical targets in search     | Implemented                  | `ReferenceAwareSymbolResult` carries `logicalTarget`, `declarations`, `publicBindings`, `matchedPublicBindings`.                                                                                                              |
| `--file` on every symbol lane | Implemented                  | After grouping, `executeSymbols` drops a result unless a declaration path, hit path, or public-binding surface matches `filePattern`. Direct logical-id and public-binding lookups are therefore constrained.                 |
| Selector resolution           | Implemented                  | Provider `resolveSymbolSelector` delegates to the shared resolver. File selectors used by exact search go through `resolveFileSelector`.                                                                                      |
| Freshness gate on search      | Not applied to ranked search | Search is warn-not-block (`staleness-detection`). Resolver freshness remains on selector/impact. This matches the split between search and resolution.                                                                        |

### Discrepancies

1. **Spec still says logical targets expose “member form”**
   - `code-graph:resolve-symbol-reference` Logical canonical targets: target SHALL expose “member form”.
   - `code-graph:symbol-model`: `MemberForm` MUST NOT remain on `LogicalSymbol`.
   - Code: `LogicalSymbol` exposes `memberSemantics`, not `memberForm`. Search/SDK project `memberSemantics`.
   - Spec-wrong possibility: resolve-symbol-reference wording lagged the member-semantics model.
   - Code-wrong possibility: search/resolver dropped a required field name.
   - Search still returns logical identity, declarations, and member axes. This is baseline spec drift, not introduced by this change.

2. **Search exact lane is identity lookup, not full resolver**
   - Resolve spec describes full `ResolveSymbolReference` outcomes (`resolved`/`ambiguous`/`unresolved`/`missing`).
   - Search adds every equal `qualified_name` hit and ranks it ahead of FTS. It does not emit resolver status codes.
   - Spec-wrong possibility: graph-search intentionally uses identity lookup, not resolver status.
   - Code-wrong possibility: search should surface ambiguity when several logical symbols share a qualified name.
   - Current search returns every equal match, which matches the resolve rule “Every match MUST be returned.”

No discrepancy found for stored `qualified_name` equality, `::` mapping, or refusal to derive qualified names in the SQLite lookup used by search.

### Test Coverage

- `search-code-graph.spec.ts`: qualified exact lane; wildcard `*/composition/*` and exact canonical `filePattern` on `executeSymbols`; CRLF tests do not alter identity lookup.
- `resolve-symbol-reference.spec.ts`: unanchored dotted/`::` lookup, stored-name-only comparison, session vs persisted equality.
- `sqlite-graph-store.spec.ts`: `findLogicalSymbolsByQualifiedNames`.

### Missing Tests

- Search exact lane when stored `qualified_name` differs from a derived `Owner.member` spelling (resolver has this scenario; search does not).
- Search with a logical symbol that has an owner but no stored `qualified_name`.
- Unified `provider.search` (not only `executeSymbols`) for a qualified query.
- Unified search asserting `--file` also constrains `otherMatches` symbol entries (SDK/CLI layer).

### Spec Dependency Chain / consistency with change specs

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:language-adapter`, `code-graph:workspace-integration`.
- Consumed by change spec: `cli:graph-search` (canonical reference semantics and `--file` on every symbol lane).

Consistency:

- Merged `cli:graph-search` requires `--file` to constrain every symbol candidate lane, including full-text hits, public-binding lookups, logical-id lookups, and `otherMatches` symbol entries. That is compatible with resolve-symbol-reference: a supplied file filters qualified-name matches to symbols visible there, and path normalization stays separate from symbol normalization.
- Merged graph-store candidate query still carries `filePattern`. File source-content paging and symbol-lane path filters remain separate. No contradiction.
- `sdk:run-graph-search` still forwards `file`/`filePattern`/`exactFile`. Compatible.
- The leftover “member form” phrase is an internal inconsistency between this spec and `symbol-model`. The change does not modify either spec.

### Summary counts

- Requirements in spec: 11
- Search-relevant requirements audited: 6
- Implemented: 5
- Partial: 1 (search uses identity lookup rather than full resolver outcomes)
- Missing: 0
- Discrepancies: 2
- Missing tests: 4
- Change-spec contradictions: 0

---

## Spec: code-graph:symbol-model

### Requirements Summary (relevant subset)

1. **File node** — canonical `path` `{workspace}:{relativeToCodeRoot}`; `projectRelativePath` is display/lookup, not identity; source-file search results must keep canonical identity. Listed FileNode fields include `contentHash`, `workspace`, optional `description` and namespace pair. The requirement list does **not** name `content` or `category`.
2. **Spec node** — `specId` identity; `content` for FTS; workspace.
3. **Symbol node** — location-backed `id`; `filePath`; denormalized `projectRelativePath`; construct range and `selectionRange` used for occurrence suppression. `SourceRange` is 1-based lines and 0-based columns.
4. **Document category** — `DocumentNode` searchable by content and path; identities `workspace:path` including `root:`.
5. **Logical symbol and canonical reference** — search groups by logical identity; `qualified_name` is stored exact-match spelling; FTS MUST NOT be the exact-match store for that spelling. `MemberForm` MUST NOT remain.
6. **First-class binding model** — public bindings grouped under logical targets; matched exports remain independently addressable.
7. **Evidence-preserving semantic projection** — search may group by logical identity while retaining declaration evidence.
8. **SymbolKind enum** — `--kind` remains the closed broad enum.

Out of search focus: relation types, scoped bindings, indexing lookups, coverage facts, immutability/error types.

### Implementation Status

| Requirement                       | Status                                                              | Evidence                                                                                                                                                                                      |
| --------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File identity                     | Implemented                                                         | Source-file search results expose `file.path` (canonical) and `file.projectRelativePath`. SDK/CLI project `projectRelativePath` for display. Exact search rewrites filters to canonical path. |
| Persisted file content for search | Implemented in store/search; omitted from this spec’s FileNode list | `FileNode.content` is optional on the TypeScript interface. Graph-store (base and merged change) requires persisted full textual content. Search verifies `candidate.file.content`.           |
| File category                     | Implemented in model/search; omitted from this spec’s FileNode list | `FileNode.category` is `source \| test \| ignored`. Search admission and `omittedCounts` use it. Graph-store requires persisted category.                                                     |
| Spec node search fields           | Implemented                                                         | Unified search returns `SpecNode` with `specId`, `path`, `title`, `description`, `workspace`, match lines.                                                                                    |
| Symbol node search fields         | Implemented                                                         | Hits carry `SymbolNode` including `filePath`, `projectRelativePath`, ranges, `selectionRange`. Suppression uses returned symbol `selectionRange`.                                             |
| Document category                 | Implemented                                                         | See document-model. `DocumentNode` identities follow `workspace:path` / `root:`.                                                                                                              |
| Logical identity + qualified_name | Implemented                                                         | Search groups by logical target id. Exact lane uses stored `qualified_name`, not FTS, as identity proof.                                                                                      |
| Public bindings                   | Implemented                                                         | Results include all public bindings and `matchedPublicBindings`.                                                                                                                              |
| Semantic projection               | Implemented                                                         | Overload/merge declarations group under one logical target; physical hits remain in `hits`/`declarations`.                                                                                    |
| SymbolKind                        | Implemented                                                         | Search `--kind` still filters the closed enum.                                                                                                                                                |

### Discrepancies

1. **FileNode `content` and `category` are required by graph-store/search and implemented, but not listed on this spec’s File node requirement**
   - Spec (symbol-model File node): lists `path`, `projectRelativePath`, `language`, `contentHash`, `workspace`, `description`, namespace fields. No `content`, no `category`.
   - Spec (graph-store, base): file nodes carry full textual content and semantic category; files storage persists content so snippets need not re-read disk.
   - Merged change graph-store: source-content candidate query over persisted `FileNode.content`.
   - Code: `FileNode` has optional `content` and required `category`. SQLite candidate rows include `f.content`. Search verifies that persisted content.
   - Spec-wrong possibility: symbol-model File node is incomplete relative to graph-store.
   - Code-wrong possibility: none for search; content persistence is required by graph-store.
   - This is baseline vocabulary drift. The change relies on persisted `FileNode.content` and does not contradict a prohibition; it exposes the missing FileNode fields in this spec.

2. **`qualified_name` vs FTS**
   - Spec: “Full-text search text MUST NOT be the exact-match store for this spelling.”
   - Code: exact lane calls `findLogicalSymbolsByQualifiedNames`; ordinary symbol FTS still runs and can also hit the same member as a textual match. Exact hits are ranked first.
   - No implementation bug found: FTS is not used as identity proof for the exact tier.

3. **Search file results expose canonical `path`**
   - Spec: `projectRelativePath` MUST NOT replace canonical path in persisted identities.
   - Code: Code Graph file results keep canonical `path`. SDK file results keep canonical `path` and add `projectRelativePath`. CLI compact JSON currently prints repository-relative `path` for documents. That is CLI compact projection, not a change to stored identity.

No discrepancy found that would make Code Graph search return non-canonical file identities.

### Test Coverage

- Symbol-model identity and range tests exist in code-graph unit/integration suites (file path normalization, selection ranges).
- Search tests assert canonical file paths on source-content hits, logical grouping, CRLF/LF-equivalent `SourceRange`s, and lone-CR ranges.
- SDK tests assert `projectRelativePath` on declarations, hits, files, and documents.
- Qualified-name search tests listed under resolve-symbol-reference.
- Candidate-page tests spy on `searchSourceContentCandidates` and assert persisted-file verification rather than a store `searchFiles` method (`'searchFiles' in store` is false).

### Missing Tests

- Unified search result asserting `FileNode.path` remains workspace-prefixed after project-relative `--file` normalization (provider test checks occurrence counts, not canonical path on the result file).
- Document search result asserting `document.path` stays workspace/`root:` prefixed while `projectRelativePath` is unprefixed. CLI compact output currently exposes repository-relative path.
- Search suppression using `selectionRange` is tested; search result round-trip of `projectRelativePath` on `SymbolNode` is covered mainly via SDK mocks.
- No symbol-model test that `FileNode.content` is part of the domain vocabulary; coverage lives in graph-store/search tests.

### Spec Dependency Chain / consistency with change specs

- Depends on: `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`.
- Consumed by change spec: `code-graph:graph-store`. Search uses this vocabulary.

Consistency:

- Merged graph-store requires candidate verification against persisted `FileNode.content` and complete construct/selection ranges. That is compatible with symbol-model `SourceRange` / `selectionRange` and with graph-store’s existing content persistence. It is **not** spelled on this spec’s File node list (discrepancy 1).
- Merged `cli:graph-search` source line-ending rules define how search computes `startLine`/`endLine`/`startColumn`/`endColumn` from persisted content. Symbol-model requires those range fields and that `selectionRange` can extract the declared name from indexed content. The change does not alter symbol identity, `SymbolKind`, or `qualified_name`. Compatible, with the FileNode vocabulary gap above.
- Suppression compares search match ranges with returned symbol `selectionRange`. Design states symbol/parser locations stay unchanged. If parser columns count a lone CR and search columns skip it, overlap tests could theoretically diverge. Symbol-model does not define lone-CR columns. Flag for the change-spec auditor; not a contradiction written into these dependency specs.
- `sdk:run-graph-search` still exposes symbol summary fields from this model (`id`, `name`, `kind`, ranges, `declarationText`) and omits other contract fields. Compatible.

### Summary counts

- Requirements in spec: 24
- Search-relevant requirements audited: 8
- Implemented: 8
- Partial: 0
- Missing: 0
- Discrepancies: 1 material vocabulary gap (`FileNode.content` / `category` omitted here); 2 notes
- Missing tests: 4
- Change-spec contradictions: 0 runtime contradictions; 1 vocabulary incompleteness versus merged graph-store

---

## Spec: code-graph:staleness-detection

### Requirements Summary (relevant subset)

1. **Warn-not-block policy** — `graph search` SHALL warn when the graph is stale and SHALL NOT block. Results come from current (possibly stale) data.
2. **Derivation mismatch policy** — read commands including `graph search` SHALL surface derivation-mismatch metadata when known and SHALL NOT treat a mismatched graph as fresh. CRLF/LF encodings of an unchanged resolution manifest MUST NOT by themselves produce a derivation mismatch.
3. **Health orchestration** — hosts MUST NOT reimplement VCS/staleness/fingerprint assembly when `GetGraphHealth` is available.
4. **Bootstrap fallback** — graph search can run with synthetic config when `specd.yaml` is absent.
5. **Current-content and coverage freshness** — matching VCS ref does not imply fresh content; health exposes machine-readable reasons.
6. **Indexed resource freshness** — corpus-wide ranking/search MUST retain global stale/unknown diagnostics; validating returned hits cannot prove completeness.
7. **Staleness comparison** — stale / fresh / unknown; unknown MUST NOT be treated as stale.

Out of search focus: index lock recovery, fingerprint construction details, VCS/filesystem scope evaluation internals, `graph stats` text layout.

Note: `GraphProviderStaleError` is storage-generation invalidation after `open()`, not VCS staleness. CLI graph-search exits on provider busy/stale generation. That is availability, distinct from warn-not-block VCS staleness.

### Implementation Status

| Requirement                  | Status                        | Evidence                                                                                                                                                                                                      |
| ---------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Warn-not-block on search     | Implemented                   | CLI `graph search` calls `warnGraphStale` then `runGraphSearch`. Warnings go to stderr. Search still runs. `warnGraphStale` swallows health-probe errors so search remains authoritative.                     |
| Derivation mismatch surfaced | Implemented                   | `warnGraphStale` prints every `health.reasonCodes` entry, including derivation mismatch codes. Search is not blocked.                                                                                         |
| GetGraphHealth orchestration | Implemented                   | `warnGraphStale` uses `provider.getGraphHealth()` only.                                                                                                                                                       |
| Warning text                 | Different from stats scenario | Search/impact/hotspots print `⚠ Graph health: <REASON>` (e.g. `VCS_REF_STALE`), not `⚠ Graph is stale (indexed at …)`. The stats-specific sentence is required for `graph stats` text output, not for search. |
| Unknown not treated as stale | Implemented                   | `isGraphStale` returns `null` when either ref is null. Search still proceeds.                                                                                                                                 |
| Corpus-wide diagnostics      | Implemented                   | Search does not clear or ignore global health; CLI warns from aggregate `reasonCodes` before querying. File search then reads persisted indexed content, not live files.                                      |
| Bootstrap                    | Implemented                   | CLI search uses `resolveGraphCliContext`, which supports `--path` bootstrap.                                                                                                                                  |
| Manifest CRLF/LF             | Implemented                   | `compute-graph-fingerprint` normalizes newlines. Verify test: LF and CRLF of the same `package.json` do not mismatch. Distinct from source-search line-ending rules.                                          |

`assertAvailable()` on search checks open state, index lock, and storage generation. It does **not** refuse VCS-stale graphs. That matches warn-not-block.

### Discrepancies

1. **Verify scenario for warn-not-block names only `graph stats`**
   - Spec requirement lists `graph search` as a warn-not-block command.
   - Verify scenario: “WHEN `graph stats` is executed”.
   - Implementation warns on search via the shared helper.
   - Spec/verify gap, not a search runtime failure.

2. **Search warning format vs stats warning format**
   - Stats spec text: `⚠ Graph is stale (indexed at <7-char-ref>, current: <7-char-ref>)`.
   - Search implementation: `⚠ Graph health: VCS_REF_STALE` (and other reason codes).
   - Spec-wrong possibility: search was later moved to structured health reasons.
   - Code-wrong possibility: search should still print the human stale sentence.
   - Requirement text for search is “SHALL warn”, which the health-reason lines satisfy.

No discrepancy found that would block search on VCS staleness or skip warnings when health reports stale/mismatch reasons.

### Test Coverage

- `isGraphStale` unit behavior; `get-graph-health.spec.ts` for stale/fresh/unknown and fingerprint mismatch.
- `graph-stats.spec.ts` covers stats warning text.
- `graph-why.spec.ts` asserts `Graph health:` stderr lines.
- `staleness-detection.verify.spec.ts` / fingerprint tests: manifest CRLF vs LF.
- CLI `graph-search.spec.ts` does not mention `warnGraphStale` or `getGraphHealth`. Search tests can pass without asserting a warning because `warnGraphStale` catches probe failures.

### Missing Tests

- `graph search` on a VCS-stale graph: stderr warning present **and** results still returned.
- `graph search` on derivation mismatch: mismatch reason surfaced, results still returned.
- `graph search` when `lastIndexedRef` is null: no false stale warning; results returned.
- CLI search test double that implements `getGraphHealth` so warning emission is observable.

### Spec Dependency Chain / consistency with change specs

- Depends on: `code-graph:graph-store`, `code-graph:indexer`, `code-graph:get-graph-health`, `code-graph:language-adapter`.
- Consumed by change specs: `cli:graph-search` constraints (“Busy and stale availability semantics are enforced by the provider after open”); search reads persisted content whose freshness is diagnosed here.

Consistency:

- Merged `cli:graph-search` constraints still say busy and stale availability semantics are enforced by the provider after open, and successful search returns after provider close. That matches generation/lock availability (`GraphProviderStaleError`, busy lock), not VCS warn-not-block. Compatible if “stale” in the CLI constraint means provider generation staleness.
- Merged graph-store requires search to verify persisted `FileNode.content` and MUST NOT read live source files. Staleness-detection still requires corpus-wide search to retain global stale/unknown diagnostics. Reading persisted content does not prove the working tree is current. CLI `warnGraphStale` remains the host warning path. Compatible.
- Change source line-ending rules (LF/CRLF equivalent for **source search ranges**) are a different contract from derivation-fingerprint newline normalization. Both treat LF and CRLF as equivalent in their own domains. No contradiction.
- `sdk:run-graph-search` does not assemble health. CLI remains responsible for warnings. Compatible.

### Summary counts

- Requirements in spec: 17
- Search-relevant requirements audited: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 2 (verify gap; warning-format note)
- Missing tests: 4
- Change-spec contradictions: 0

---

## Batch summary

| Spec                                | Audited reqs | Implemented | Partial | Discrepancies | Missing tests |       Change contradictions |
| ----------------------------------- | -----------: | ----------: | ------: | ------------: | ------------: | --------------------------: |
| code-graph:composition              |            7 |           6 |       1 |             2 |             4 |                           0 |
| code-graph:document-model           |            4 |           4 |       0 |             1 |             4 |                           0 |
| code-graph:resolve-symbol-reference |            6 |           5 |       1 |             2 |             4 |                           0 |
| code-graph:symbol-model             |            8 |           8 |       0 |  1 (+2 notes) |             4 | 0 runtime; 1 vocabulary gap |
| code-graph:staleness-detection      |            7 |           7 |       0 |             2 |             4 |                           0 |
| **Total**                           |       **32** |      **30** |   **2** |         **8** |        **20** |                       **0** |

### Change-spec consistency verdict

The merged change specs do **not** contradict these five dependency specs on the audited contracts:

- One `provider.search` owns multi-category search, including documents.
- Store candidate queries page persisted `FileNode.content` with `limit` as page size, no snippet field; SQLite clamps to 512; Code Graph verifies content and builds snippets.
- Exact `--file` selectors normalize at the provider; wildcards stay patterns.
- `--file` now constrains every symbol lane, which matches resolve-symbol-reference file filtering and CLI graph-search.
- Search remains warn-not-block for VCS/content/derivation health; provider availability is a separate generation/lock check.
- LF/CRLF source-search ranges are compatible with symbol `SourceRange` fields and with document-model’s silence on line endings. Document SQLite ranges already split on `\r?\n`.

Residual issues that are **not** change-introduced contradictions:

- Exact-file `search` performs two availability checks.
- Exact-file rewrite ignores document-only selector hits.
- Document search ignores `filePattern` (CLI spec limits `--file` to symbols and source files; composition says shared filters).
- Resolve-symbol-reference still says “member form”.
- Symbol-model File node list omits `content` and `category` even though graph-store, the change, and implementation persist them.
- CLI search tests do not assert staleness warnings.

Known facts from the coordinator are confirmed in current code and tests.

---

# Partial: globals

# Partial compliance audit: global specs

- **Change:** `graph-search-file-source-perf`
- **Change path:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **Mode:** change-scoped global-spec audit
- **Merged change specs:** `cli:graph-search`, `sdk:run-graph-search` (`no-op`), `code-graph:graph-store` via `changes spec-preview`
- **Graph:** `state: current`, `stale: false`, `lastIndexedRef: f0a04e4ad`
- **Working tree:** implementation and docs for this change are uncommitted. Graph queries were used for discovery; source, tests, and docs were then read from the working tree.
- **Skipped:** `default:_global/commits` (excluded from project context)
- **Specs listed:** `specs list` shows 10 `default:_global/*` specs. After excluding commits, the nine assigned specs are the complete remaining set. No extra `default:_global/*` spec exists.
- **Audit rule:** neither spec nor code is treated as automatically correct. Discrepancies list both interpretations.
- **User decision already recorded for this change:** keep lone CR inside the line because Tree-sitter does not treat CR as a line break. The contradiction with `default:_global/cross-platform` is still recorded below.

---

## Consistency question: lone CR vs `_global/cross-platform`

This is the primary cross-spec finding for this change.

### Evidence from specs

**`default:_global/cross-platform` — Requirement: Line endings and encoding**

> Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. Content hashes, change detection, and marker files that record installed state MUST compute on content normalized to LF. Text written by specd MUST be UTF-8 without BOM, and readers MUST tolerate a leading BOM. Code MUST NOT use `os.EOL` to decide the format of persisted files.

**`default:_global/testing` — Requirement: Tests are POSIX- and Windows-compatible**

> When logical text identity matters (content hashes, “already installed” marker files), tests and production helpers under test MUST treat CRLF and lone CR as equivalent to LF so Windows checkouts do not spuriously fail.

**`default:_global/testing` — Requirement: Tests verify the cross-platform contract**

> tests MUST also verify the production rules defined by `_global/cross-platform`. Code that handles paths, names reaching disk, line endings, external processes, permissions, or file replacement MUST have tests that exercise the platform-specific branch

**Merged `cli:graph-search` — Requirement: Source line endings**

> Source-file match ranges and snippet previews SHALL treat LF (`\n`) and CRLF (`\r\n`) as equivalent line breaks. Indexed source content that differs only in those line endings SHALL produce identical 1-based `startLine`/`endLine` and identical `startColumn`/`endColumn` for corresponding occurrences. A `\r` that belongs to a CRLF pair MUST NOT increment the column. Offsets and columns SHALL remain UTF-16 code units.
>
> A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line. It SHALL remain inside the current line for both match ranges and snippet splitting.

Verify scenario **Lone CR stays inside the line**:

> GIVEN indexed source content `ab\rneedle` whose only `\r` is a lone CR  
> WHEN source-content search runs for `needle`  
> THEN the match range stays on line 1  
> AND the `\r` immediately before `needle` does not increment the start column  
> AND `startColumn` is `2`

`sdk:run-graph-search` is a `no-op` delta and forwards Code Graph file-match ranges unchanged. `code-graph:graph-store` persists full file content and does not define a separate line-break rule. The line-model contradiction therefore sits between the global cross-platform spec and `cli:graph-search` plus `LineIndex`.

### Evidence from `LineIndex` / `createLineIndex`

Graph search resolved `createLineIndex` at `packages/code-graph/src/application/use-cases/search-code-graph.ts:595` and `LineIndex` at line 572. Direct caller: `findSourceMatches` at line 684.

JSDoc on `LineIndex`: `Line breaks are \n and \r\n. A lone \r is not a line break.`

Line-start construction treats only `\n` (char code 10) as a break:

```595:600:packages/code-graph/src/application/use-cases/search-code-graph.ts
function createLineIndex(content: string): LineIndex {
  const lineStarts: number[] = [0]
  for (let i = 0; i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10) {
      lineStarts.push(i + 1)
    }
  }
```

Column mapping decrements when the previous code unit is `\r` (char code 13), including a lone CR immediately before the offset:

```623:627:packages/code-graph/src/application/use-cases/search-code-graph.ts
    const lineStart = lineStarts[lineIndex] ?? 0
    let column = pos - lineStart
    if (pos > lineStart && content.charCodeAt(pos - 1) === 13) {
      column -= 1
    }
```

Snippet splitting keeps a lone CR inside the line. A new line starts only after `\n`; a CRLF pair drops both terminator characters. JSDoc says splitting matches `content.split(/\r?\n/)`.

Worked result for `ab\rneedle` / query `needle`:

- no `\n`, so `lineStarts = [0]`
- `needle` starts at offset 3
- previous code unit is `\r`, so column becomes `3 - 1 = 2`
- range is line 1, `startColumn` 2 — matches the merged `cli:graph-search` scenario and the test at `search-code-graph.spec.ts` lines 1102–1128

Indexed source originates from disk. Search later parses that persisted text. Hash helpers elsewhere already treat lone CR as equivalent to LF (`normalizeNewlines` in `packages/core/src/domain/services/normalize-newlines.ts` and `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts` rewrite both `\r\n` and lone `\r` to `\n`). That is a different operation from source-range line numbering.

### Interpretation A — global cross-platform spec is the governing rule (spec-wrong vs code-wrong: **code and change spec may be wrong**)

If “CRLF, lone CR, and LF are equivalent” means every parser of disk-originated text must treat all three as line breaks, then:

- `cli:graph-search` contradicts `_global/cross-platform` by requiring that a lone CR MUST NOT start a new line.
- `createLineIndex` implements the change spec, and therefore also diverges from the global spec.
- Tests that lock `ab\rneedle` to line 1 / column 2 encode that divergence.
- Docs that say only “LF and CRLF as equivalent line breaks” also omit lone-CR equivalence.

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

| Source                                             | Lone CR starts a new line?                              |
| -------------------------------------------------- | ------------------------------------------------------- |
| `default:_global/cross-platform` (literal reading) | Yes — CRLF, lone CR, and LF MUST be equivalent          |
| Merged `cli:graph-search`                          | No — lone CR MUST NOT start a new line                  |
| `createLineIndex` / `LineIndex`                    | No — only `\n` pushes a new line start                  |
| Tests / docs for this change                       | No — tests assert line 1; docs mention LF and CRLF only |

**User decision for this change:** lone CR stays as currently implemented. This finding remains open as a spec-consistency issue. Possible later resolutions, without treating either side as automatically wrong:

1. Treat this as a global-spec violation: change `cli:graph-search`, `createLineIndex`, tests, and docs so lone CR is a line break.
2. Treat this as an intentional scoped exception: amend `_global/cross-platform` (or add a documented exception) so source-location parsing may keep lone CR inside the line, while hashes still normalize lone CR to LF.
3. Treat “equivalent” as underspecified: clarify in the global spec whether equivalence means “same line breaks” or “same logical text after normalization.”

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

| Requirement                                         | Status                      | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layered structure                                   | Implemented for this change | Edits stay in `code-graph` application use case, CLI adapter, tests, and docs. No new layer introduced. `code-graph` already has `domain` / `application` / `infrastructure`.                                                                                                                                                                                                                                                   |
| Domain layer is pure                                | N/A / unchanged             | No domain production files modified. `GraphStore` remains a domain port.                                                                                                                                                                                                                                                                                                                                                        |
| Application layer uses ports only                   | Implemented                 | `SearchCodeGraph` still depends on abstract `GraphStore`. File header imports `GraphStore` from `../../domain/ports/graph-store.js`. `graph impact --file code-graph:src/application/use-cases/search-code-graph.ts --direction dependencies` shows domain ports/value objects/services. New `LineIndex` and `matchesSearchFilePattern` are private application helpers. No `../../infrastructure` import in the use-case file. |
| Rich domain entities                                | N/A                         | No entity changes.                                                                                                                                                                                                                                                                                                                                                                                                              |
| Value objects expose behaviour                      | N/A                         | No VO production changes. `LineIndex` is not a domain VO.                                                                                                                                                                                                                                                                                                                                                                       |
| Ports with shared construction are abstract classes | Unchanged / already true    | `export abstract class GraphStore` in `packages/code-graph/src/domain/ports/graph-store.ts`.                                                                                                                                                                                                                                                                                                                                    |
| Pure functions for stateless domain services        | N/A                         | `createLineIndex` and `matchesSearchFilePattern` are application helpers, not domain services.                                                                                                                                                                                                                                                                                                                                  |
| Manual dependency injection                         | Implemented                 | `SearchCodeGraph` constructor still receives `GraphStore`. CLI still calls `runGraphSearch` from `@specd/sdk`.                                                                                                                                                                                                                                                                                                                  |
| Composition layer                                   | N/A / unchanged             | Composition files unchanged. Provider still resolves exact `--file` selectors then delegates to `SearchCodeGraph`.                                                                                                                                                                                                                                                                                                              |
| YAML validated at infrastructure boundary           | N/A                         | No YAML I/O in this change.                                                                                                                                                                                                                                                                                                                                                                                                     |
| Adapter packages contain no business logic          | Implemented                 | CLI `search.ts` still resolves context, calls `runGraphSearch` once, and projects compact output. Ranking, line indexing, candidate paging, and `--file` symbol-lane filtering remain in Code Graph. SDK `runGraphSearch` still forwards provider results and projects paths.                                                                                                                                                   |
| No circular package dependencies                    | Implemented                 | No `package.json` dependency edits. `packages/cli/package.json` declares `@specd/sdk` and does not declare `@specd/core` or `@specd/code-graph`. `packages/sdk/package.json` depends on `@specd/code-graph` and `@specd/core`.                                                                                                                                                                                                  |
| CLI guide delivery adapter                          | N/A                         | Unrelated.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Curated public package entry points                 | Implemented                 | New helpers (`LineIndex`, `createLineIndex`, `matchesSearchFilePattern`, `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE`) are module-private. Public barrels unchanged.                                                                                                                                                                                                                                                                    |

### Discrepancies

None found in the change implementation against architecture requirements.

Observation, not scored as a change regression: `GraphStore.storagePath` is a getter rather than an explicit method. That predates this change.

### Test Coverage

Architecture itself is structural. Application tests instantiate `SearchCodeGraph` with `InMemoryGraphStore`, which extends `GraphStore`. SDK tests construct a typed `CodeGraphProvider` and `SdkHostContext` rather than importing infrastructure adapters.

### Missing Tests

- No architecture-specific tests are required for this performance/line-index/`--file`/docs change.
- Existing layer-boundary lint remains the enforcement path (`_global/eslint`). This audit did not re-run lint.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`
- Change spec `code-graph:graph-store` depends on `default:_global/architecture`.
- Change specs `cli:graph-search` and `sdk:run-graph-search` do not list architecture directly; they reach it through Code Graph composition/store and project context.
- Hexagonal split requested by the auditor: application use case (`SearchCodeGraph`) vs sqlite infra (`SQLiteGraphDatabase.searchSourceCandidates`). The use case pages through `GraphStore.searchSourceContentCandidates`; SQLite owns the 512 clamp. Application `--file` filtering reuses the same regex dialect as `SQLiteGraphDatabase.searchSymbols` without importing the sqlite module.
- Downstream of this audit: architecture constrains `code-graph:graph-store` (abstract port) and CLI/SDK host import policy.

### Summary counts

- Requirements reviewed: 14
- Implemented / unchanged-compliant: 7
- N/A to this change: 7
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

| Requirement                               | Status                                                        | Evidence                                                                                                                                                                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript strict mode                    | Implemented                                                   | `tsconfig.base.json` has `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. New `createLineIndex` guards `lineStarts[mid]` / `lineStarts[k]`. No `@ts-ignore` in the changed use-case or CLI search files.                   |
| ESM only                                  | Implemented                                                   | `@specd/code-graph` has `"type": "module"`. New imports keep `.js` suffixes.                                                                                                                                                                  |
| Named exports only                        | Implemented                                                   | New symbols are private. Existing exports remain named.                                                                                                                                                                                       |
| File naming                               | Implemented                                                   | `search-code-graph.ts`, `search-code-graph.spec.ts`, `run-graph-search.spec.ts`, `graph-search.spec.ts` follow kebab-case / mirrored `test/`.                                                                                                 |
| No `any`                                  | Implemented in change-touched production and SDK search tests | Changed production files contain no `: any` / `as any`. `packages/sdk/test/orchestration/run-graph-search.spec.ts` contains neither `as any` nor `as unknown as`.                                                                             |
| Explicit return types on public functions | Implemented                                                   | `SearchCodeGraph.execute` / `searchFiles` already annotated. New private helpers also have explicit return types.                                                                                                                             |
| Error types                               | N/A                                                           | No new errors.                                                                                                                                                                                                                                |
| Underscore backing fields                 | Unchanged                                                     | No new getter-backed fields.                                                                                                                                                                                                                  |
| Lazy loading — metadata before content    | Implemented / consistent                                      | File search still uses persisted `FileNode.content` from the store. `--snippet` remains opt-in. Change does not add speculative live-file reads. Compact CLI file matches still expose matched `text`, which is the existing search contract. |
| Immutability preference                   | Implemented                                                   | New types use `readonly` arrays (`readonly string[]`, `SourceRange` fields).                                                                                                                                                                  |

### Discrepancies

None found in the changed production code or in `run-graph-search.spec.ts` for the `any` ban.

### Test Coverage

Conventions are mostly compile/lint enforced. The rewritten SDK search tests use typed fixtures (`satisfies CodeGraphProvider` via a complete mock, typed `Kernel` / `SpecdConfig`).

### Missing Tests

- No dedicated convention tests; enforcement is `tsc` + ESLint.
- This audit did not re-run `pnpm typecheck` or `pnpm lint`.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`, plus a link to `default:_global/error-handling-conventions`.
- `default:_global/eslint` and `default:_global/docs` depend on conventions.
- `default:_global/testing` depends on conventions (ESM-only → Vitest).
- Change specs do not list conventions directly; project context includes it.
- Merged `cli:graph-search` / `sdk:run-graph-search` / `code-graph:graph-store` do not override these language rules.

### Summary counts

- Requirements reviewed: 10
- Implemented / unchanged-compliant: 8
- N/A: 2
- Discrepancies: 0
- Missing tests: 0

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

| Requirement                            | Status                                | Evidence                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portability is a baseline requirement  | Partial / contested                   | LF vs CRLF file-search output is implemented and tested as identical. Lone CR is intentionally **not** treated as a line break. See consistency question. User decision: keep current lone-CR implementation for this change.                                                                                                                                 |
| Filesystem paths                       | Partial                               | `LineIndex` operates on UTF-16 string offsets, not host paths. Exact `--file` selectors are resolved through `resolveFileSelector`, which normalizes `\` to `/`. Wildcard `--file` patterns skip that resolver (`hasWildcard`) and are matched as raw strings against `/`-normalized canonical paths. `matchesSearchFilePattern` does not convert `\` to `/`. |
| Case sensitivity                       | Implemented for `--file` matching     | `matchesSearchFilePattern` and SQLite `searchSymbols` both use case-insensitive anchored regex (`'i'`). Candidate search uses `lower(f.path) GLOB lower(?)`.                                                                                                                                                                                                  |
| Names valid on every platform          | N/A                                   | No new disk names.                                                                                                                                                                                                                                                                                                                                            |
| Line endings and encoding              | **Discrepancy / consistency finding** | CRLF and LF ranges/snippets are equivalent. Lone CR is not treated as a line break. Search parses persisted indexed content that originated from disk. Search itself does not read live files.                                                                                                                                                                |
| Processes and shell                    | N/A                                   | No process spawning added.                                                                                                                                                                                                                                                                                                                                    |
| Permissions and symlinks               | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                                                                                                    |
| File locking, replacement, path length | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                                                                                                    |
| Directories and environment            | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                                                                                                    |
| Enforcement                            | Partial                               | New Vitest cases cover LF/CRLF identity and lone-CR non-break. CI still runs the three-OS matrix. There is no test that lone CR, LF, and CRLF copies of the same logical lines produce identical file-search ranges. There is no Windows-backslash `--file` wildcard test.                                                                                    |

Hash/marker LF normalization is not part of this change. Existing helpers such as `normalizeNewlines` still rewrite both CRLF and lone CR to LF for digests.

### Discrepancies

1. **Lone CR line-break policy (primary).**
   - Global spec: CRLF, lone CR, and LF MUST be equivalent when parsing text read from disk.
   - Change spec + `createLineIndex` + tests: lone CR MUST NOT start a new line.
   - Both interpretations are in the consistency section above.
   - User already decided lone CR stays as currently implemented for this change. The contradiction remains recorded.
   - Spec-wrong possibility: `_global/cross-platform` over-applies hash/identity newline rules to source-location arithmetic.
   - Code-wrong possibility: file search should treat lone CR as a line break to match the literal global rule.

2. **Wildcard `--file` patterns are not slash-normalized.**
   - Global spec: production behaviour MUST be equivalent on Windows; logical identifiers persist `/`; host conversion happens at the FS boundary.
   - Code: `CodeGraphProviderImpl.search` resolves only non-wildcard selectors. A Windows user passing `--file "*\\composition\\*"` would keep backslashes, while indexed `filePath` values use `/`. `matchesSearchFilePattern` would then fail to match.
   - Spec-wrong possibility: `--file` wildcards are documented as `*` globs over repository paths that already use `/`, so callers are expected to pass `/`.
   - Code-wrong possibility: wildcard selectors should normalize `\` to `/` the same way exact selectors and `normalizeRelativePath` already do.
   - This matcher dialect predates the change in SQLite `searchSymbols`; this change copies it into application-level symbol-lane filtering, so the gap now also applies to public-binding and logical-id lanes.

3. **BOM on persisted source (out of change edit set, noted only as context).**
   Cross-platform requires readers to tolerate a leading BOM. This change does not modify indexer reads. File search parses whatever string is already stored. Not scored as a regression introduced here.

### Test Coverage

Present:

- LF vs CRLF identical ranges, scores, totals, omitted counts (`search-code-graph.spec.ts` lines 967–1100).
- CRLF `\r` does not increment column (`ab\r\nX` → line 2, column 0).
- Lone CR stays on line 1 with `startColumn` 2 (lines 1102–1128).
- Snippets for LF/CRLF join with `\n` and contain no `\r`.
- Lone-CR snippet retains `\r`.
- CRLF ranges remain without `--snippet`.
- Mixed-ending oracle using `split('\n')` and trailing-`\r` strip.
- `--file` wildcard and exact canonical selectors on symbol search.

Absent relative to a strict global reading:

- No test that a lone-CR copy of a multi-line file yields the same line numbers as LF/CRLF copies.
- No test that a backslash wildcard `--file` matches `/`-normalized graph paths.

### Missing Tests

- If Interpretation A is accepted: add LF / CRLF / lone-CR equivalence tests for file-search ranges and snippets.
- If Interpretation B / the recorded user decision is accepted: current lone-CR tests match the change spec; a comment or spec note that file-search line arithmetic is exempt from “lone CR is a line break” would make the global contract auditable.
- Windows-path test for wildcard `--file` if slash-normalization is required.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`
- `default:_global/testing` depends on this spec (tests must verify production portability rules).
- `default:_global/continuous-integration` depends on this spec (three-OS job is the gate).
- Change specs do not list cross-platform directly; `cli:graph-search` Source line endings is the change-level specialization that currently conflicts with the literal global rule.
- `sdk:run-graph-search` forwards ranges and `filePattern` unchanged, so SDK does not independently resolve the lone-CR or slash-normalization questions.

### Summary counts

- Requirements reviewed: 10
- Implemented: 2 (CRLF/LF file-search identity; case-insensitive `--file` matching)
- Partial / contested: 3 (portability baseline; filesystem paths; line endings)
- N/A: 5
- Discrepancies: 2
- Missing tests: 2 (lone-CR equivalence depending on interpretation; backslash wildcard `--file`)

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

| Requirement                                   | Status                              | Evidence                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test runner                                   | Implemented                         | New/updated cases use Vitest `describe` / `it` / `expect` / `vi`.                                                                                                                                                                                                                                                                                   |
| Unit tests for domain and application layers  | Implemented                         | New code-graph tests call `SearchCodeGraph.execute` / `executeSymbols` against `InMemoryGraphStore`. No filesystem. SDK tests mock the provider; they do not open SQLite.                                                                                                                                                                           |
| Port mocks are typed                          | Partial                             | `run-graph-search.spec.ts` no longer uses `as any` or `as unknown as`. `createMockGraphProvider` builds a full `CodeGraphProvider`. Unused **kernel** members throw `not implemented`. Unused **provider** methods are silent `vi.fn()` stubs, which return `undefined` rather than throwing. `InMemoryGraphStore` is a full `GraphStore` subclass. |
| Integration tests for infrastructure adapters | Implemented for the new SQLite case | Clamp test uses `mkdtempSync(join(tmpdir(), ...))`. File-level `afterEach` removes `tempDir`.                                                                                                                                                                                                                                                       |
| Tests are POSIX- and Windows-compatible       | Partial                             | New code-graph line-ending fixtures are in-memory strings with explicit `\n` / `\r\n` / `\r`. SQLite clamp test uses `os.tmpdir()` + `path.join`. Rewritten SDK tests still hardcode POSIX absolute fixture roots (`/repo`, `/repo/packages/core`). Production `toProjectRelativePath` calls host `relative` / `join` on those config paths.        |
| Fixtures are valid on Windows                 | Partial                             | SQLite test does not hardcode `/tmp`. SDK search tests do not create temp dirs, but they do embed `/repo/...` absolute paths in `SpecdConfig`.                                                                                                                                                                                                      |
| Tests verify the cross-platform contract      | Partial                             | LF/CRLF production rule is tested. Lone-CR equivalence is tested as a **non**-break, which verifies the change spec and the recorded user decision, and may fail a strict global reading.                                                                                                                                                           |
| Test naming                                   | Partial                             | New code-graph cases use `given … when … then …`. Rewritten SDK tests (`projects canonical paths…`, `forwards file match range…`) and new CLI tests (`exits with code 3 when…`) do not. SQLite clamp test is named `clamps a source-content candidate page size above 512`.                                                                         |
| No snapshot tests                             | Implemented                         | New assertions are explicit. No `toMatchSnapshot` / `toMatchInlineSnapshot` in the changed test files.                                                                                                                                                                                                                                              |

### Discrepancies

1. **Lone CR vs “CRLF and lone CR equivalent to LF” / “tests verify cross-platform”.** Same consistency question. The testing spec’s lone-CR sentence is scoped to hashes and marker files. File-search ranges are a different identity. The later requirement that tests verify `_global/cross-platform` pulls line endings back in. User decision: keep current lone-CR implementation. Finding still recorded.
   - Spec-wrong possibility: testing spec over-applies hash identity to source ranges.
   - Code/test-wrong possibility: tests should assert lone-CR/LF/CRLF range identity.

2. **SDK provider mock unused methods do not throw.**
   - Spec: unused port methods throw `new Error('not implemented')`.
   - Code: unused `CodeGraphProvider` methods are `vi.fn()`. Kernel unused members do throw. JSDoc on `createMockGraphProvider` even states unused methods are `vi.fn()` stubs.
   - Interpretation A: testing-spec violation in the rewritten SDK tests.
   - Interpretation B: `vi.fn()` still implements every method, and accidental calls would surface as unexpected `undefined` rather than a typed success. The previous `as unknown as` violation is gone.

3. **SDK tests use hardcoded POSIX `/repo` roots while production projection uses host `path.relative` / `path.join`.**
   - Spec: tests that touch filesystem paths must use `node:path`; tests must pass on Windows.
   - Code: fixtures set `projectRoot: '/repo'` and workspace `codeRoot` values under `/repo`.
   - Interpretation A: Windows CI risk; fixtures should be host-resolved.
   - Interpretation B: these tests never touch the real filesystem; Node often accepts `/repo` as a path on Windows; assertions compare projected relative strings such as `packages/core/src/auth.ts`. This audit did not run the suite on Windows.

4. **LF/CRLF identity test is narrower than the change-spec scenario.** The scenario requires identical ranking and occurrence suppression as well as ranges and counts. The new test searches each copy as an exact single file, so it compares per-file ranges/score/counts, not a combined ranking of LF vs CRLF files in one result set and not suppression against returned symbols.

5. **Test naming.** Spec requires `"given <state>, when <action>, then <outcome>"` for behaviour tests. New code-graph tests comply. Rewritten SDK tests and new CLI tests do not.

### Test Coverage

New/updated tests added by this change:

- `given LF and CRLF copies of the same source, when file search runs, then match ranges ranking and counts are identical`
- `given lone CR content, when file search runs, then the match stays on line 1 with startColumn 2`
- `given LF and CRLF copies, when snippet search runs, then previews share content range and LF joins`
- `given lone CR content, when snippet search runs, then the snippet line still contains CR`
- `given CRLF content, when snippet search is off, then precise ranges remain and snippets are omitted`
- `given mixed line endings, when file search returns matches, then every range equals the split oracle`
- `given a file-category search, when candidate pages are requested, then the store limit is 512`
- `given snippet search, when candidate pages are requested, then the query omits snippet preference`
- `given a wildcard filePattern, when symbol search runs, then only matching composition paths remain`
- `given an exact canonical filePattern, when symbol search runs, then every declaration path matches that file`
- SQLite: `clamps a source-content candidate page size above 512`
- CLI: help header `JSON/TOON output schema:`; `--file` help text; `--file` forwarded as `filePattern`; exit 3 on open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`; successful search does not call `process.exit(0)`
- SDK: typed fixtures; `forwards file match range, text, kind, token, and snippet unchanged`; `keeps filePattern on the secondary otherMatches search request`

Pre-existing related coverage kept:

- `ranks later source candidate pages before applying the file limit`

SDK search-test cast check requested by the auditor:

- `packages/sdk/test/orchestration/run-graph-search.spec.ts`: **no** `as any`, **no** `as unknown as`

### Missing Tests

- Combined LF vs CRLF ranking/suppression in one result set.
- Lone-CR vs LF/CRLF line-number equivalence, if Interpretation A is accepted.
- Windows run of rewritten SDK path-projection fixtures, if `/repo` host-path behaviour is in doubt.
- Assertion that unused SDK provider mock methods throw, if the strict testing-spec reading is accepted.
- CLI test that returned symbol paths actually match `--file` (CLI currently asserts forwarding only; use-case tests cover filtering).
- No CLI/SDK line-ending contract test; design says those hosts only project Code Graph ranges. Acceptable if Code Graph tests are the contract tests.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`.
- `default:_global/continuous-integration` depends on this spec (CI runs the Vitest suite).
- Change implementation tests live in `@specd/code-graph`, `@specd/cli`, and `@specd/sdk`, all on the CI test path.
- Merged `cli:graph-search` verify scenarios for LF/CRLF and lone CR are covered by the new Given/When/Then code-graph tests. Those tests intentionally encode the change-spec lone-CR rule rather than the literal global rule.

### Summary counts

- Requirements reviewed: 9
- Implemented: 4
- Partial: 5
- N/A: 0
- Discrepancies: 5
- Missing tests: 5

---

## Spec: default:\_global/docs

### Requirements Summary (relevant subset)

- Docs live under `docs/` in the prescribed tree.
- `docs/guide/` requires `title`, `description`, integer `sidebar_position`.
- Code Graph capabilities MUST be prominently documented.
- Every CLI command has a `docs/cli/` page; **output contract changes MUST update the corresponding documentation in the same change**.
- `docs/cli/cli-reference.md` is explicitly listed when a listing/summary or CLI output contract changes.
- User-facing CLI recipes live in `docs/guide/cli.md`.
- JSDoc on functions/methods/classes/types/interfaces.
- Documentation stays aligned when public contracts change; follow-up-only doc fixes are rejected.
- Illustrative doc list is not exhaustive.

Change-spec documentation requirement (`cli:graph-search`):

> The CLI `--help` schema, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` SHALL document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors.

Design docs check: mention LF/CRLF; do not claim lone CR is a line break. Also rewrite `cli-reference.md` compact contract.

Other requirements (ADR format/numbering, MCP, SDK tombstone, skills guide, guide-sdk) are project-wide and not modified by this change.

### Implementation Status

| Requirement                             | Status                                                            | Evidence                                                                                                                                                                                                                                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory structure                     | Implemented                                                       | Updates are in `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md`.                                                                                                                                                                                                           |
| User guide frontmatter                  | Implemented                                                       | `docs/guide/code-graph.md` still has `title`, `description`, `sidebar_position: 10`.                                                                                                                                                                                                                       |
| Code Graph prominently documented       | Implemented                                                       | `--files` section remains; LF/CRLF sentence present. Compact default vs `--detailed` omission section was rewritten in this working tree.                                                                                                                                                                  |
| CLI documentation / output contract     | Implemented for the three named files, with residual wording gaps | See docs check below. `cli-reference.md` documents compact `line`/`col`/`text`, `--docs`, `--detailed`, `otherMatches`, selectors, and LF/CRLF.                                                                                                                                                            |
| Guide recipes                           | Partial / unchanged                                               | `docs/guide/cli.md` still lists graph-search flags and does not document compact schema or LF/CRLF. Change design named the three files above, not `cli.md`.                                                                                                                                               |
| SDK collection frontmatter              | N/A for the three edited files                                    | `docs/guide/code-graph.md` is a user guide. `docs/cli/*` are command references.                                                                                                                                                                                                                           |
| JSDoc on all symbols                    | Implemented for new production symbols                            | `matchesSearchFilePattern`, `LineIndex`, `range`, `lines`, `createLineIndex`, nested `resolve`, page-size constant, and updated `buildSnippet` have JSDoc with `@param` / `@returns`. Tests are JSDoc-exempt. SDK test helpers added JSDoc even though tests are exempt.                                   |
| Docs stay aligned with contract changes | Mostly implemented                                                | The three required files were updated in this working tree. Residual: user-guide `--files` prose still describes “match kind, source range”.                                                                                                                                                               |
| ADR creation                            | Observation                                                       | Design chose a non-obvious line-ending rule (lone CR is not a break) and rejected the alternative. No new ADR was added. `_global/docs` says significant decisions include non-obvious choices between real alternatives. This may be considered restoration of archived behaviour, or it may need an ADR. |

### Docs check requested by the auditor

**`docs/cli/cli-reference.md` (`### graph search`)**

- Options table includes `--docs`, `--detailed`, and `--file`.
- Compact default: `exactSymbols` / `relatedSymbols` with `workspace`, `selector`, `line`.
- Compact file matches: `line`, `col`, `text`, plus `snippet` with `--snippet`.
- Documents `otherMatches`, `meta`, and `omitted` vs `--detailed` `omittedCounts`.
- Documents universal selectors: `<projectRelativePath>:<kind>:<qualifiedIdentifier>`.
- States: `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.
- Does **not** claim lone CR is a line break.

**`docs/cli/graph.md`**

- Frontmatter present.
- Output Schema documents compact symbols, files (`line`, `col`, `text`), `otherMatches`, `--docs`, `--detailed`, selectors.
- Files bullet now includes: `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.
- Options table still omits `--snippet` and `--file` (and several other search flags that `cli-reference.md` lists). `--snippet` appears only in the Files output bullet.

**`docs/guide/code-graph.md`**

- Frontmatter present.
- Compact Default Output section documents selectors, `otherMatches`, `--docs`, `--detailed`.
- Omission notices now distinguish compact `omitted` / `ℹ Excluded:` from `--detailed` `omittedCounts` / `Excluded from results:`.
- **Source File Content Search (`--files`)**: `Source ranges and snippets treat LF and CRLF as equivalent line breaks.`
- The same `--files` paragraph still says: `Each hit reports the file, match kind, source range, and matched text.` That wording describes the detailed/internal match shape more than compact `line` / `col` / `text`.
- Does **not** mention lone CR.

**Help schema (`packages/cli/src/commands/graph/search.ts`)**

- Header is exactly `JSON/TOON output schema:`.
- Compact typed block includes `files[].matches` with `line`, `col`, `text`, `snippet?`, plus `otherMatches`, `meta`, `omitted`.
- `--file` help is `filter symbols and source files by file path (supports * wildcards)`.
- Help text does not mention LF/CRLF or lone CR. The change-spec docs requirement names `--help` for compact schema, not for the line-ending sentence.

### Discrepancies

1. **Docs document LF/CRLF equivalence and omit lone CR.**
   - Aligns with Interpretation B, the change design, and the recorded user decision.
   - Under Interpretation A, docs also fail to state that lone CR is equivalent to LF/CRLF.
   - Even under Interpretation B, a reader of `_global/cross-platform` cannot tell from these docs that file search keeps lone CR inside the line.

2. **`docs/guide/code-graph.md` `--files` prose still uses “match kind, source range”.**
   - Change spec requires that file to document the compact default schema.
   - Compact schema is documented in the earlier Compact Default Output section, but the `--files` subsection was not rewritten to `line` / `col` / `text`.
   - Counter-evidence: LF/CRLF sentence was added; compact selectors/`otherMatches`/`--docs`/`--detailed` are documented higher on the page.

3. **`docs/cli/graph.md` options table omits `--snippet` and `--file`.**
   - Compact output schema mentions `--snippet`.
   - `cli-reference.md` lists `--snippet` and `--file`.
   - This gap likely pre-exists the LF/CRLF edit; it still leaves the dedicated command page incomplete relative to `_global/docs` CLI documentation. `--file` is especially relevant because this change expands `--file` to source files and every symbol lane.

4. **`docs/guide/cli.md` not updated.**
   - Global docs: CLI recipes live there.
   - Current text lists flags, not compact schema or line endings.
   - Counter-evidence: change design and `cli:graph-search` named three other files, all of which were updated.

5. **Possible missing ADR** for the lone-CR line-model decision. Both sides: the decision is non-obvious and rejected a real alternative; it is also an implementation restoration of archived behaviour rather than a new architecture.

### Test Coverage

Docs requirements are not unit-tested in this change. CLI help tests assert the schema header, `--docs` / `--detailed`, and the updated `--file` help text, not the docs files.

### Missing Tests

- No automated docs assertion that the three files mention LF/CRLF and do not claim lone CR is a line break.
- No docs test that `cli-reference.md`, `graph.md`, and `code-graph.md` all describe compact `line`/`col`/`text`.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/conventions`.
- Change spec `cli:graph-search` imposes the concrete doc targets: `--help`, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md`.
- `_global/docs` CLI documentation and “documentation stays aligned” requirements are the global counterparts of that change-spec docs clause.
- JSDoc on `matchesSearchFilePattern` satisfies the docs/eslint JSDoc rule for the new helper requested by the auditor.

### Summary counts

- Requirements reviewed: 12 (change-relevant subset of the global docs spec)
- Implemented: 7
- Partial: 3
- N/A / unchanged project-wide: 2
- Discrepancies: 5
- Missing tests: 2

---

## Spec: default:\_global/eslint

### Requirements Summary (relevant subset)

- No `any`; named exports; explicit public return types; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces, including internal helpers: description, `@param`, `@returns` (omit for void), `@throws` when applicable.
- Layer boundaries via `no-restricted-imports`.
- Tests exempt from JSDoc; `dist/` and `node_modules/` excluded.
- Lint errors resolved before commit.
- Verify scenario: `: any` or `as any` in a `.ts` file must be reported. ESLint config currently turns `no-explicit-any` **off** for `packages/*/test/**/*.ts`.

### Implementation Status

| Requirement                         | Status                                  | Evidence                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `any`                            | Implemented in changed production files | No `: any` / `as any` in `search-code-graph.ts` or CLI `search.ts`. SDK search tests also contain no `as any`, even though test lint would allow it.                                                  |
| Named exports only                  | Implemented                             | New helpers are not exported.                                                                                                                                                                         |
| Explicit return types on public API | Implemented                             | Public methods already annotated; new private helpers also annotated.                                                                                                                                 |
| Kebab-case filenames                | Implemented                             | `search-code-graph.ts`, `run-graph-search.spec.ts`.                                                                                                                                                   |
| JSDoc on all functions and classes  | Implemented for new production symbols  | `matchesSearchFilePattern` has description, both `@param`s, and `@returns`. `LineIndex`, `createLineIndex`, nested `resolve`, and `buildSnippet` likewise. Nested `resolve` is a function with JSDoc. |
| Layer boundary enforcement          | Implemented                             | Application file still imports domain ports/services/VOs only.                                                                                                                                        |

This audit did not re-run `pnpm lint`. Status is from source inspection.

### Discrepancies

None found in the new production symbols.

Observation: the ESLint verify scenario says `as any` in a `.ts` file must be reported, but test files disable `no-explicit-any`. That is a pre-existing spec/config mismatch, not introduced by this change. The rewritten SDK search tests do not rely on that exemption.

`matchesSearchFilePattern` has no `@throws`. `new RegExp(...)` can throw `SyntaxError` for some patterns. ESLint `jsdoc/require-throws` is enabled; this audit did not re-run lint to see whether that rule flags the helper. If the helper is considered able to throw, the missing `@throws` would be a JSDoc gap. Counter-evidence: the helper does not throw domain errors, and the pattern dialect is the existing store matcher.

### Test Coverage

ESLint is the enforcement mechanism. Test helpers such as `oracleRange` are in `*.spec.ts` and exempt from JSDoc.

### Missing Tests

- Lint was not executed in this read-only audit.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/conventions`.
- Enforces architecture layer import rules from `default:_global/architecture`.
- Change production edits are in packages covered by root `eslint.config.js`.
- Change specs do not override JSDoc or layer-boundary rules.

### Summary counts

- Requirements reviewed: 6
- Implemented: 6
- Discrepancies: 0
- Missing tests: 0 (lint run not part of this partial)

---

## Spec: default:\_global/error-handling-conventions

### Requirements Summary (relevant subset)

- User-facing errors follow the Specd Error Contract (`specd: true`, stable `code`, actionable message).
- Core and dependent packages extend `SpecdError`.
- `UPPER_SNAKE_CASE` codes; optional metadata; JSDoc on error classes.
- Expected validation failures MUST NOT use generic `Error`.

### Implementation Status

| Requirement              | Status          | Evidence                                                                                                                    |
| ------------------------ | --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Specd Error Contract     | N/A / unchanged | No new error classes. CLI tests construct busy/stale failures with `specd: true` and `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE`. |
| core Mandate             | N/A             | Core untouched.                                                                                                             |
| Monorepo Package Mandate | N/A             | No new code-graph errors.                                                                                                   |
| Error Code Naming        | N/A / unchanged | Existing `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` remain `UPPER_SNAKE_CASE`.                                                 |
| Actionable Messaging     | N/A / unchanged | Store/provider failures still propagate. CLI tests use the existing busy message.                                           |
| Metadata Extraction      | N/A             | Unchanged.                                                                                                                  |
| JSDoc Documentation      | N/A             | No new error classes. New helpers document parameters and returns; they do not throw domain errors.                         |

CLI `search.ts` still routes failures through `handleError` / `cliError`. `search.ts` contains no `process.exit`. Merged `cli:graph-search` requires exit 3 for open failure, busy, and stale; tests cover those paths.

### Discrepancies

None. Design states: no new error classes; store failures propagate unchanged; `handleError` mapping stays as-is.

### Test Coverage

- CLI: provider open failure exits 3.
- CLI: `GRAPH_BUSY` after open exits 3.
- CLI: `GRAPH_PROVIDER_STALE` after open exits 3.

### Missing Tests

None required by this global spec beyond the change-spec exit-3 scenarios, which now exist.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/conventions`.
- `code-graph:graph-store` constraints require store errors to extend `SpecdCodeGraphError` → `SpecdError`.
- Change spec `cli:graph-search` Error cases depend on the existing infrastructure error path.
- `sdk:run-graph-search` does not introduce new error types.

### Summary counts

- Requirements reviewed: 7
- Implemented / N/A: 7
- Discrepancies: 0
- Missing tests: 0

---

## Spec: default:\_global/logging

### Requirements Summary (relevant subset)

- Console-compatible `log` / `info` / `debug` / `warn` / `error`.
- `log` aliases `info`.
- Minimal implementations map `fatal` → `error` + `[FATAL]`, `trace` → `debug`/`log` + `[TRACE]`.
- Level semantics.
- Production code SHOULD avoid direct global `console` in favour of the logging abstraction.

### Implementation Status

| Requirement             | Status      | Evidence                                                                                          |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------------- |
| Console Compatibility   | N/A         | No logging interface added.                                                                       |
| Method Aliasing         | N/A         | Unchanged.                                                                                        |
| Level Mapping           | N/A         | Unchanged.                                                                                        |
| Log Level Semantics     | N/A         | Unchanged.                                                                                        |
| Policy on Console Usage | Implemented | Search of `search-code-graph.ts` and CLI `search.ts` found no `console.`. New helpers do not log. |

### Discrepancies

None.

### Test Coverage

No logging tests apply.

### Missing Tests

None.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`
- Change specs do not list logging; production search path remains silent except existing CLI output/error handling.

### Summary counts

- Requirements reviewed: 5
- Implemented: 1
- N/A: 4
- Discrepancies: 0
- Missing tests: 0

---

## Spec: default:\_global/continuous-integration

### Requirements Summary (relevant subset)

- Track `.github/workflows/ci.yml`.
- Same job on macOS, Ubuntu, and Windows; any failure blocks merge.
- PR + push to `main`; do not call Gemini workflows.
- pnpm 10.6.5, Node 22, frozen lockfile; native modules from install.
- `pnpm build` → `pnpm typecheck` → `pnpm test`.
- Vitest includes `@specd/code-graph`, `@specd/cli`, and `@specd/sdk`; excludes mcp/public-web.

### Implementation Status

| Requirement                             | Status                | Evidence                                                                                                                                                                                                      |
| --------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow file is tracked                | Unchanged / compliant | `.github/workflows/ci.yml` still present. This change does not edit CI files.                                                                                                                                 |
| Three operating systems                 | Unchanged / compliant | Matrix remains `macos-latest`, `ubuntu-latest`, `windows-latest`.                                                                                                                                             |
| Matrix enforces cross-platform contract | Unchanged             | New tests will run on all three runners once CI executes this branch. No runner exclusion added. Residual: lone-CR policy is not something CI can decide; Windows would only show whether current tests pass. |
| When the workflow runs                  | Unchanged / compliant | `pull_request` and `push` to `main`.                                                                                                                                                                          |
| Toolchain install                       | Unchanged / compliant | pnpm 10.6.5, Node 22, `pnpm install --frozen-lockfile`.                                                                                                                                                       |
| Checks                                  | Unchanged / compliant | build → typecheck → test. `@specd/code-graph`, `@specd/cli`, and `@specd/sdk` remain in the test set via package `vitest run`.                                                                                |

### Discrepancies

None introduced by this change.

Residual risk: rewritten SDK tests use POSIX `/repo` fixture roots while production projection uses host `path.relative`. If that fails only on Windows, the CI matrix is the gate that would catch it. This audit did not run the three-OS matrix.

### Test Coverage

CI coverage is workflow-level. This audit did not re-run the full three-OS matrix.

### Missing Tests

- None required of the CI spec itself.
- The new Vitest files are already on the CI test path for `@specd/code-graph`, `@specd/cli`, and `@specd/sdk`.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/testing` and `default:_global/cross-platform`.
- Enforcement path for the lone-CR / cross-platform consistency question is review, not a CI rule of its own.
- Change tests added under code-graph, CLI, and SDK packages are included by `pnpm test`.

### Summary counts

- Requirements reviewed: 6
- Implemented / unchanged-compliant: 6
- Discrepancies: 0
- Missing tests: 0

---

## Cross-cutting notes

### Change implementation vs merged `cli:graph-search` line-ending requirement

For LF/CRLF and lone-CR **file search**, implementation matches the merged change spec:

- LF and CRLF copies produce identical ranges in tests.
- `\r` of a CRLF pair does not increment the column.
- Lone CR stays inside the line (`ab\rneedle` → line 1, column 2).
- Snippets split with `/\r?\n/` semantics and join with `\n`.
- Ranges remain present without snippets.
- Search still uses persisted content; page size is 512; later pages can still win.
- Candidate queries omit snippet preference.
- SQLite clamps a requested page of 513 to 512.

The open issue is conformance of that change spec to `_global/cross-platform`, not a mismatch between `createLineIndex` and `cli:graph-search`. The user already decided lone CR stays as currently implemented for this change.

### `--file` symbol-lane filtering vs globals

`matchesSearchFilePattern` is a private application helper with JSDoc. It reuses the SQLite `searchSymbols` regex dialect. `executeSymbols` and `exactQualifiedTargets` now drop groups whose declaration, hit, and public-binding paths all fail the matcher. That is consistent with hexagonal layering: the use case filters through a local helper rather than importing sqlite. Cross-platform residual: wildcard selectors are not slash-normalized.

### SDK tests cast check

`packages/sdk/test/orchestration/run-graph-search.spec.ts` contains no `as any` and no `as unknown as`. Typed provider, config, and host fixtures replaced the previous casts. Remaining testing-spec questions are unused provider methods using `vi.fn()` rather than throwing, POSIX `/repo` fixtures, and test naming.

### Docs updates vs previous global audit

`docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` are updated for compact schema, compact vs detailed omission, and LF/CRLF. Remaining docs gaps are lone-CR omission, user-guide `--files` wording, and the `graph.md` options table omitting `--snippet` and `--file`.

### Known decisions verified, not assumed

| Decision                                             | Result                                                                                                                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lone CR is not a line break in file search           | Confirmed in `createLineIndex`, merged `cli:graph-search`, and tests. Contradicts a literal reading of `_global/cross-platform`. Both spec-wrong and code-wrong possibilities recorded. |
| Tests Given/When/Then, no snapshots, vitest          | Code-graph new tests comply. SDK/CLI new tests use Vitest and no snapshots, but not Given/When/Then names.                                                                              |
| Docs updated for CLI reference and guide             | `cli-reference.md` and `docs/guide/code-graph.md` updated. `docs/cli/graph.md` also received the LF/CRLF sentence.                                                                      |
| JSDoc on new helpers like `matchesSearchFilePattern` | Present, with description, `@param`, `@returns`.                                                                                                                                        |
| Hexagonal: application use case vs sqlite infra      | Confirmed. `SearchCodeGraph` depends on `GraphStore`; SQLite clamp stays in `SQLiteGraphDatabase.searchSourceCandidates`.                                                               |

---

## Aggregate summary counts

| Spec                                         | Reviewed | Implemented / compliant | Partial / contested |    N/A | Discrepancies | Missing tests |
| -------------------------------------------- | -------: | ----------------------: | ------------------: | -----: | ------------: | ------------: |
| `default:_global/architecture`               |       14 |                       7 |                   0 |      7 |             0 |             0 |
| `default:_global/conventions`                |       10 |                       8 |                   0 |      2 |             0 |             0 |
| `default:_global/cross-platform`             |       10 |                       2 |                   3 |      5 |             2 |             2 |
| `default:_global/testing`                    |        9 |                       4 |                   5 |      0 |             5 |             5 |
| `default:_global/docs`                       |       12 |                       7 |                   3 |      2 |             5 |             2 |
| `default:_global/eslint`                     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| `default:_global/error-handling-conventions` |        7 |                       0 |                   0 |      7 |             0 |             0 |
| `default:_global/logging`                    |        5 |                       1 |                   0 |      4 |             0 |             0 |
| `default:_global/continuous-integration`     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| **Total**                                    |   **79** |                  **41** |              **11** | **27** |        **12** |         **9** |

**Highest-priority finding:** lone CR. `_global/cross-platform` says CRLF, lone CR, and LF MUST be equivalent when parsing disk text. Merged `cli:graph-search` and `LineIndex` require and implement the opposite for file-search lines. The user already decided lone CR stays as currently implemented for this change; the contradiction is still recorded for reviewer traceability.

**Secondary findings:** testing-spec gaps (SDK mock throw policy, `/repo` fixtures, Given/When/Then naming outside code-graph); docs residuals (`graph.md` options table, guide `--files` wording); wildcard `--file` slash-normalization on Windows.
