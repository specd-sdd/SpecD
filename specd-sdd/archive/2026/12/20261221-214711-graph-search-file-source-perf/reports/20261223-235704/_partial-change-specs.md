# Change-spec compliance audit: graph-search-file-source-perf

Mode: change audit. Specs fetched with `changes spec-preview` (merged). Graph current (`stale: false`). Neither spec nor code is treated as source of truth.

Assigned specs:

1. `cli:graph-search`
2. `sdk:run-graph-search`
3. `code-graph:graph-store`
4. `core:config`
5. `code-graph:composition`
6. `code-graph:document-model`
7. `cli:graph-cli-context`
8. `cli:entrypoint`

User decisions treated as intended when encoded in merged specs: lone CR is not a line break; CLI reference must stay current; wildcard `--file` matches canonical path or `projectRelativePath`; keep barrel/public-binding surface matches; compact JSON MAY omit empty `omitted`; graph DB stays at `{configPath}/graph`; `--file` applies to documents; fix global CLI structured-error path.

---

# Spec: cli:graph-search

## Requirements Summary

Merged preview status: `merged`. 11 requirements.

1. **Command signature** — `specd graph search` with four categories, `--file` as a path filter for symbols, source files, and documents; exact selectors accept canonical / config-or-project-relative / absolute forms; wildcards are case-insensitive and match canonical path or `projectRelativePath`; CLI sends one unified request and does not pre-limit.
2. **Search behaviour** — shared graph CLI context; one Code Graph search; Code Graph owns expansion, ranking, suppression, paging, and limits; consume every candidate page; 10-per-file cap after ranking; exact single-file exhaustive; no live file reads; no host lock probe.
3. **Source line endings** — LF and CRLF equivalent; lone CR is not a line break; snippets split with the same rule and join with `\n`; ranges remain without `--snippet`.
4. **Output format** — delegate to `sdk:run-graph-search`; compact default vs `--detailed`; compact JSON/TOON MAY omit empty `omitted`; detailed category grouping and `omittedCounts`.
5. **Error cases** — provider open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE` exit 3.
6. **Command signature (filters)** — `--file` constrains every symbol lane, source files, documents, and `otherMatches`; match on canonical path or `projectRelativePath`; keep a grouped symbol when declaration, hit, or public-binding surface matches.
7. **Reference-aware symbol results** — logical grouping, bindings, deterministic order, `--kind` unchanged.
8. **Semantic-first candidate lanes** — semantic vs full-text lanes; qualified-token exact lookup; filters remain authoritative.
9. **Declaration text in search output** — compact `declarationText` on `exactSymbols` only; `--detailed` full text; help and docs (`graph.md`, `cli-reference.md`, `guide/code-graph.md`) document compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted` vs `omittedCounts`, and `--file` for symbols/files/documents.
10. **Compact default output and `--detailed` flag** — compact rows, omitted empty categories, `meta`, optional `omitted`, `--docs`, `--detailed` full payload.
11. **Cross-category otherMatches in filtered search** — up to 5 per non-requested category in text/json/toon.

Constraints: CLI has no ranking/limit logic; `--file` is Code Graph-normalized; success returns after provider close; no `process.exit(0)`.

## Implementation Status

| Requirement                                  | Status      | Evidence                                                                                                                                                                                                                                                                         |
| -------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command signature                            | Implemented | `packages/cli/src/commands/graph/search.ts` registers all flags; `--file` help is `filter symbols, source files, and documents by file path (supports * wildcards)`; default categories are all four; one `runGraphSearch` call.                                                 |
| Search behaviour                             | Implemented | CLI delegates to SDK/`provider.search`. `SearchCodeGraph.searchFiles` pages at 512 and consumes every `nextCursor`. Ranking, suppression, and 10-cap live in Code Graph.                                                                                                         |
| Source line endings                          | Implemented | `createLineIndex` splits on `\n` only; CRLF `\r` does not increment column; lone CR stays on the same line. Tests assert LF/CRLF identity and lone-CR `startColumn: 2`.                                                                                                          |
| Output format                                | Implemented | Compact vs `--detailed` presenters in `search.ts` / `compact-views.ts`. Compact JSON omits empty `omitted`. Detailed JSON emits `omittedCounts`.                                                                                                                                 |
| Error cases                                  | Implemented | `handleError` maps `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` to exit 3. CLI tests cover open failure and busy/stale.                                                                                                                                                                 |
| Command signature (filters)                  | Partial     | Store and use case match canonical path or `projectRelativePath` and keep barrel surfaces. `otherMatches` symbol `path` is the first declaration/hit path, which can fall outside `--file` when the group was kept only by a public-binding surface (see CGS-1).                 |
| Reference-aware symbol results               | Implemented | `executeSymbols` groups logical targets, declarations, and bindings.                                                                                                                                                                                                             |
| Semantic-first candidate lanes               | Implemented | Full-text `searchSymbols` plus qualified-name / logical-id lanes; kind and file filters applied after grouping.                                                                                                                                                                  |
| Declaration text in search output            | Partial     | Compact/detailed declaration text is implemented. Help and the three docs cover `--file` and compact schema. `docs/cli/cli-reference.md` still says compact output “always includes … `omitted`”, which conflicts with MAY-omit (see CGS-2). No CLI test reads those three docs. |
| Compact default output and `--detailed` flag | Implemented | `projectCompactSearch` emits compact rows, `meta`, and optional `omitted`.                                                                                                                                                                                                       |
| Cross-category otherMatches                  | Implemented | SDK populates `otherMatches`; CLI renders them in text and structured output.                                                                                                                                                                                                    |

## Discrepancies

### CGS-1 — `otherMatches` symbol path may not match `--file` when only the barrel surface matches

- **Severity:** medium
- **Spec text:** `--file` SHALL constrain … `otherMatches` symbol entries. Verify: “every `otherMatches` symbol path matches the file selector”. Grouped symbols SHALL remain when a public-binding surface matches.
- **Code evidence:** `SearchCodeGraph.executeSymbols` keeps a group when any public-binding `surface` matches (`search-code-graph.ts` ~408–416). `runGraphSearch` then builds `otherMatches` symbol entries from the first declaration or hit `projectRelativePath` (`run-graph-search.ts` ~454–476), not from the matching surface.
- **Interpretation A — implementation bug:** A barrel-only `--file` keep can emit an `otherMatches` symbol whose declaration path is outside the selector, violating the verify scenario.
- **Interpretation B — spec drift:** The keep-surface rule and the “every otherMatches path matches” rule were not reconciled; otherMatches may be intended to show the declaration location even when the surface satisfied `--file`.
- **Tests:** Use-case test keeps barrel groups; no test asserts `otherMatches` symbol paths under a barrel `--file`.

### CGS-2 — `docs/cli/cli-reference.md` says compact JSON/TOON always includes `omitted`

- **Severity:** medium
- **Spec text:** Compact JSON and TOON MAY omit `omitted` when every count is zero and there is no `expandCommand`. Docs SHALL describe compact omission as `omitted`. User decision: CLI reference must stay current.
- **Code/docs evidence:** `compact-views.ts` omits the key when empty. `docs/cli/graph.md` states both “always includes … `omitted`” and “MAY omit”. `docs/cli/cli-reference.md` lines 1454–1455 say “always includes `meta` … plus `omitted`” and do not mention MAY omit. Line 1433 of the same file does mention MAY omit.
- **Interpretation A — docs drift:** CLI reference is stale relative to the merged spec and implementation.
- **Interpretation B — spec over-permission:** If docs intended “always include omitted”, the MAY-omit spec sentence is the drift. Implementation follows MAY-omit.

### CGS-3 — Verify “Search both categories by default” still describes symbols and specs only

- **Severity:** low
- **Spec text:** Requirement Command signature: when no category flag is supplied, all four categories are searched. Verify scenario still says “both symbol and spec results are returned”.
- **Code evidence:** CLI default categories are `['symbols','files','specs','documents']`; test `delegates exactly once to unified Code Graph search with all categories by default`.
- **Interpretation A — verify drift:** Scenario text was not updated when files/documents were added.
- **Interpretation B — implementation over-search:** Unlikely; the requirement body requires four categories.

### CGS-4 — Verify JSON shape omits `files`

- **Severity:** low
- **Spec text:** Detailed structured output is category-grouped `symbols`, `files`, `specs`, `documents`.
- **Verify text:** “JSON output includes workspace and scores…” still says output is `{"symbols":[...],"specs":[...],"documents":[...]}`.
- **Code evidence:** CLI detailed JSON test expects `symbols`, `files`, `specs`, `documents`, `meta`, `omittedCounts`.
- **Interpretation A — verify drift.** **Interpretation B — implementation added files without verify update.** Code matches the requirement body.

### CGS-5 — Lone CR column vs UTF-16 requirement wording

- **Severity:** low
- **Spec text:** Offsets and columns SHALL remain UTF-16 code units. Lone CR remains inside the current line. Verify: `ab\rneedle` → `startColumn` is `2` and `\r` does not increment the start column.
- **Code evidence:** `createLineIndex.resolve` decrements column whenever the previous code unit is `\r`, including lone CR. Test expects `{ startLine: 1, startColumn: 2, endColumn: 9 }`.
- **Interpretation A — requirement/verify tension:** UTF-16 would put `needle` at column 3 if `\r` occupies a column; verify and implementation treat `\r` as non-advancing, like CRLF.
- **Interpretation B — implementation bug vs UTF-16 sentence:** If UTF-16 columns must count `\r`, startColumn should be 3. User decision and verify currently encode startColumn 2.

### CGS-6 — Scoped lone-CR rule vs `default:_global/cross-platform`

- **Severity:** medium (consistency)
- **Spec text:** `cli:graph-search` Source line endings: lone CR MUST NOT start a new line; this is the scoped rule for source-content locations. Hash/marker normalization remain owned by cross-platform.
- **Global text:** “Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.”
- **Code evidence:** File-search line index does not treat lone CR as a break. Design explicitly says not to amend cross-platform.
- **Interpretation A — acceptable scoped exception:** Change spec documents the narrower file-search rule.
- **Interpretation B — global contradiction:** Cross-platform still requires lone CR to be equivalent to LF/CRLF as a line break for parsed text. Reviewer should decide whether the scoped sentence is enough.

## Test Coverage

| Requirement                      | Coverage                                                                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Command signature                | CLI tests: default four categories, `--files` vs `--file`, one unified request, help `--file` wording. Exact path-form selector is covered at provider/use-case level more than CLI. |
| Search behaviour                 | Use-case tests for ranking, suppression, paging, 512 page size, later-page win. CLI tests for no-results sentence, busy/stale exit 3, no `process.exit(0)`.                          |
| Source line endings              | `search-code-graph.spec.ts`: LF/CRLF identical ranges, CRLF column, lone CR line 1 column 2, snippets, ranges without snippet.                                                       |
| Output format                    | CLI tests for compact/detailed JSON/TOON, documents, omission notices, snippets.                                                                                                     |
| Error cases                      | CLI tests for open failure, busy, stale.                                                                                                                                             |
| Filters                          | Use-case tests: wildcard, project-relative wildcard, exact file, barrel surface, document filePattern, SDK wildcard files. CLI forwards `--file`.                                    |
| Reference-aware / semantic-first | Existing symbol-lane tests in `search-code-graph.spec.ts`.                                                                                                                           |
| Declaration text                 | CLI tests for compact/detailed declarationText, help schema. Docs scenario is not automated.                                                                                         |
| Compact / `--detailed`           | CLI tests for compact vs detailed omitted keys when counts are non-zero.                                                                                                             |
| otherMatches                     | CLI compact otherMatches test; SDK otherMatches tests.                                                                                                                               |

## Missing Tests

- CLI or SDK test that `--file` constrains `--documents` results (use-case/store tests exist; CLI only forwards).
- Test that every `otherMatches` symbol/document path matches `--file`, including barrel-surface keeps.
- Test that compact JSON/TOON MAY omit `omitted` when counts are zero and there is no `expandCommand`.
- Automated check of the verify scenario “CLI reference documents the compact search schema” against the three docs files.
- CLI test for exact `--file` canonical / project-relative / absolute forms (provider tests cover exact file/document rewrite).
- Composition-level test for unified search with a project-relative wildcard (use-case tests exist).

## Spec Dependency Chain / Global consistency

- Depends on `cli:entrypoint`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `code-graph:graph-store`, `cli:graph-cli-context`, `code-graph:resolve-symbol-reference`, `sdk:run-graph-search`. Merged `--file`/document/`projectRelativePath` rules are aligned with composition, document-model, and graph-store deltas.
- `sdk:run-graph-search` is a no-op delta; CLI still depends on SDK projection and otherMatches.
- Globals: architecture (CLI is delivery-only; search logic in Code Graph) — conformant. Testing — new scenarios exist at use-case/store layers. Docs — CLI reference partially stale (CGS-2). Cross-platform — scoped lone-CR exception (CGS-6). Error-handling — busy/stale use typed codes and exit 3.
- Constraint “Successful search completion SHALL return after provider close. MUST NOT force `process.exit(0)`” matches `withProvider` and the CLI test.

## Summary counts

- requirements: 11
- implemented: 9
- partial: 2
- missing: 0
- discrepancies: 6
- missing tests: 6

---

# Spec: sdk:run-graph-search

## Requirements Summary

Merged preview status: `no-op` (assigned to the change; implementation still audited). 8 requirements.

1. **runGraphSearch orchestration** — accept full search option set including `file`/`filePattern` and `exactFile`; transient vs caller-owned provider; forward options; project `projectRelativePath`; return grouped result.
2. **Elimination of legacy path properties** — no `configRelativePath` or `displayPath`.
3. **Pure path projection** — config-only projection, no store reads.
4. **No presenter formatting** — structured data only.
5. **Explicit symbol summary with declarationText** — flat hit summary; hide contract fields.
6. **Universal selector projection** — `<projectRelativePath>:<kind>:<qualifiedIdentifier>`.
7. **Cross-category secondary matches** — otherMatches cap 5, dedupe, omit when all categories requested.
8. **Limit and truncation metadata** — `meta.limit` and `hasMore`.

## Implementation Status

| Requirement                                  | Status      | Evidence                                                                                                                                                                       |
| -------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| runGraphSearch orchestration                 | Implemented | `packages/sdk/src/orchestration/run-graph-search.ts` accepts aliases, forwards `filePattern`/`exactFile`/filters, projects paths, returns grouped arrays plus `omittedCounts`. |
| Elimination of legacy path properties        | Implemented | Result types expose `projectRelativePath`; `displayPath` is absent from the module. Tests assert no `configRelativePath` on files/documents.                                   |
| Pure path projection                         | Implemented | Uses `ctx.kernel.project.getConfig.execute()` and `toProjectRelativePath`; no store reads in projection.                                                                       |
| No presenter formatting                      | Implemented | Returns structured objects only.                                                                                                                                               |
| Explicit symbol summary with declarationText | Implemented | Hit projection copies `declarationText` and omits contract fields; SDK test covers leakage.                                                                                    |
| Universal selector projection                | Implemented | `formatUniversalSelector` on groups and hits.                                                                                                                                  |
| Cross-category secondary matches             | Implemented | Second `provider.search` with remaining categories, limit 5, filePattern preserved. Symbol otherMatches path uses declaration/hit path (see CGS-1 / SDK-1).                    |
| Limit and truncation metadata                | Implemented | `meta: { limit, hasMore }`; test with `limit: 1`.                                                                                                                              |

## Discrepancies

### SDK-1 — otherMatches symbol path uses declaration location, not the path that satisfied `--file`

- **Severity:** medium
- **Spec text:** otherMatches entries carry `projectRelativePath` (or `path`). CLI dependency requires `--file` to constrain otherMatches symbols. SDK spec itself does not restate the file-filter keep rule, but orchestration forwards `filePattern` and emits symbol paths.
- **Code evidence:** otherMatches symbol `path` is first declaration/hit `projectRelativePath` (`run-graph-search.ts` ~454–476). Secondary search reuses `searchInput`, including `filePattern`.
- **Interpretation A — implementation bug vs CLI/composition file-filter contract.** **Interpretation B — SDK spec only requires a path field, not that it equal the selector-matching surface.**

### SDK-2 — default limit 20 vs CLI default 10

- **Severity:** info
- **Spec text:** SDK `limit` defaults to 20. CLI `graph search` defaults `--limit` to 10 and always passes `limit`.
- **Interpretation A — intentional host default.** **Interpretation B — SDK default unused by CLI.** Not a change regression.

## Test Coverage

`packages/sdk/test/orchestration/run-graph-search.spec.ts` covers transient/caller provider, path projection, option forwarding, aliases, declarationText, selectors, otherMatches, filePattern on the secondary request, and `meta.hasMore`.

## Missing Tests

- otherMatches symbol/document paths under `--file` / `filePattern`, including barrel-surface keeps.
- Explicit assertion that result objects lack `displayPath` (implementation has no such field; files/documents `configRelativePath` is asserted).
- Pure-projection “no store reads” is not asserted with a store spy.

## Spec Dependency Chain / Global consistency

- Depends on `sdk:host-context`, `sdk:with-open-graph-provider`, `core:config`, `code-graph:composition`, `code-graph:document-model`. Forwarding `filePattern` matches composition’s unified search surface.
- Architecture: SDK orchestration over code-graph provider — conformant. Hosts import `@specd/sdk`.
- No-op delta: change did not alter this spec; implementation already exposes `file`/`filePattern`/`exactFile`.

## Summary counts

- requirements: 8
- implemented: 8
- partial: 0
- missing: 0
- discrepancies: 2
- missing tests: 3

---

# Spec: code-graph:graph-store

## Requirements Summary

Merged preview status: `merged`. 32 requirements. Change-touched: Minimum graph semantics (`projectRelativePath`), Search with primary-identity prioritization (`filePattern` on symbols and documents, canonical path and `projectRelativePath`, filters before limit), Source-content search candidates (page size, 512 clamp, filePattern on canonical or `projectRelativePath`, no snippet preference).

Unchanged requirements remain in scope for this assigned spec: GraphStore port; Connection lifecycle; Store recreation; Complete logical clear; Storage generation tracking; Atomic file-level upsert; Additive relation insertion; File removal; Query methods; Filtered impact query contract; Batched symbol traversal reads; Exact batch node retrieval; Metadata-only and lightweight summary queries; Graph statistics; Spec upsert and removal; Bulk operations; Reference and coverage persistence; Logical and declaration batch lookup boundary; Member-semantics persistence; Logical-symbol coverage endpoints; Batched logical coverage lookup; Incompatible store handling; Indexed-input freshness persistence; Single-session bulk indexing; Symbol contract and file description persistence; Incoming symbol dependencies query; Contract-aware symbol search; Shared semantic reference reader; Atomic scoped implementation coverage replacement.

## Implementation Status

| Requirement                                       | Status      | Evidence                                                                                                                                                                                                                                                             |
| ------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphStore port                                   | Implemented | Abstract `GraphStore` in `packages/code-graph/src/domain/ports/graph-store.ts`.                                                                                                                                                                                      |
| Minimum graph semantics                           | Implemented | File nodes carry canonical path, `projectRelativePath`, content, category.                                                                                                                                                                                           |
| Connection lifecycle                              | Implemented | SQLite open/close; contract tests. Unchanged by this change.                                                                                                                                                                                                         |
| Store recreation                                  | Implemented | Closed-only recreate. Unchanged.                                                                                                                                                                                                                                     |
| Complete logical clear                            | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Storage generation tracking                       | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Atomic file-level upsert                          | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Additive relation insertion                       | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| File removal                                      | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Query methods                                     | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Filtered impact query contract                    | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Batched symbol traversal reads                    | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Exact batch node retrieval                        | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Metadata-only and lightweight summary queries     | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Graph statistics                                  | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Spec upsert and removal                           | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Search with primary-identity prioritization       | Implemented | `searchSymbols` / `searchDocuments` post-filter `filePattern` against canonical path **or** `projectRelativePath`, then slice to limit. SQL does not LIMIT before the JS filter.                                                                                     |
| Bulk operations                                   | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Reference and coverage persistence                | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Logical and declaration batch lookup boundary     | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Member-semantics persistence                      | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Logical-symbol coverage endpoints                 | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Batched logical coverage lookup                   | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Source-content search candidates                  | Implemented | `SourceContentCandidateQuery` has page `limit`, cursor, `filePattern`, no snippet field. SQLite clamps to 512. With `filePattern`, rows are scanned and kept when `path` or `project_relative_path` matches, then paged so a project-relative wildcard can fill 512. |
| Incompatible store handling                       | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Indexed-input freshness persistence               | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Single-session bulk indexing                      | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Symbol contract and file description persistence  | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Incoming symbol dependencies query                | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Contract-aware symbol search                      | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Shared semantic reference reader                  | Implemented | Unchanged.                                                                                                                                                                                                                                                           |
| Atomic scoped implementation coverage replacement | Implemented | Unchanged.                                                                                                                                                                                                                                                           |

## Discrepancies

### GS-1 — Source-content `filePattern` is scan-then-slice rather than a SQL predicate

- **Severity:** low
- **Spec text:** When `filePattern` is present, a source-content candidate SHALL remain only when the pattern matches canonical path or `projectRelativePath`. Page size is a store fetch bound; SQLite SHALL clamp to 512.
- **Code evidence:** `searchSourceCandidates` fetches unfiltered SQL pages of 512, keeps matching rows, then applies cursor OFFSET/LIMIT (`sqlite-graph-database.ts` ~2420–2454). Design asked to filter before OFFSET/LIMIT so a project-relative wildcard still fills the 512-row page; the scan loop does fill the page (test `fills a 512-row source-content page after a project-relative filePattern filter`).
- **Interpretation A — implementation meets the observable contract** (correct matches, full pages, 512 clamp) with a slower scan. **Interpretation B — design/performance intent not fully realized**; spec does not require SQL-side filtering.

### GS-2 — GraphStore JSDoc says filters are applied “before LIMIT in the query”

- **Severity:** info
- **Spec text:** Filters applied before the result limit.
- **Code evidence:** SQLite loads ranked rows, filters in JS, then `slice`. Observable result matches “before limit”.
- **Interpretation A — equivalent post-query filter.** **Interpretation B — comment/spec imply SQL LIMIT after SQL predicates.**

## Test Coverage

- Contract + SQLite: document `filePattern` before limit; symbol `filePattern` on `projectRelativePath`; source-content `filePattern` on `projectRelativePath`; 512 clamp; fill 512 after project-relative filter.
- In-memory double matches canonical path or `projectRelativePath` for symbols, documents, and source candidates.
- Existing contract suite covers unchanged store requirements.

## Missing Tests

- None for the change-touched store filter/page contracts at SQLite/contract level.
- Unchanged requirements rely on the existing contract suite; this audit did not re-execute those tests.

## Spec Dependency Chain / Global consistency

- Depends on `code-graph:symbol-model`, `default:_global/architecture`, `code-graph:staleness-detection`, `code-graph:document-model`. Document `filePattern` matches document-model’s new search-category paragraph.
- Architecture: store is infrastructure behind the port — conformant.
- `filePattern` now applies to documents, matching `cli:graph-search` and `code-graph:document-model`.

## Summary counts

- requirements: 32
- implemented: 32
- partial: 0
- missing: 0
- discrepancies: 2
- missing tests: 0

---

# Spec: core:config

## Requirements Summary

Merged preview status: `merged`. 30 requirements. Change-touched: **Config path and derived directories** — graph persistence root is `{configPath}/graph`; tmp is `{configPath}/tmp`.

Other requirements (unchanged by this delta): Config file location and format; Privacy settings; Environment variable overrides; Forced actor provider; Local config override; Cascade identity and removal model; Schema reference; Invalidation policy configuration; Workspaces; Workspace names and context patterns use the shared rules; Workspace-level graph configuration; Project-relative graph path semantics; Storage configuration; Named storage adapters; Template variables; Schema plugins; Schema overrides; Context spec selection; Context mode; Project context instructions; Approvals; Logging configuration; LLM optimization; Plugin declarations; Config writer port; Startup validation; Legacy configuration warnings; Project-level graph configuration; Graph file size limit.

## Implementation Status

| Requirement                           | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | Implemented | Existing loader; unchanged.                                                                                                                                                                                                                                                                                                                                          |
| Privacy settings                      | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Environment variable overrides        | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Forced actor provider                 | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Local config override                 | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Cascade identity and removal model    | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Schema reference                      | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Invalidation policy configuration     | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Workspaces                            | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Workspace names and context patterns  | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Workspace-level graph configuration   | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Project-relative graph path semantics | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Storage configuration                 | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Named storage adapters                | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Config path and derived directories   | Implemented | Spec now names `{configPath}/graph` and `{configPath}/tmp`. `createCodeGraphProvider(SpecdConfig)` uses `config.configPath` as storage root; SQLite opens `join(storagePath, 'graph')`. Tests in `config-loader.spec.ts` assert `path.join(config.configPath, 'graph')`. Docs (`docs/guide/configuration.md`, `docs/guide/code-graph.md`) use `.specd/config/graph`. |
| Template variables                    | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Schema plugins                        | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Schema overrides                      | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Context spec selection                | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Context mode                          | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Project context instructions          | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Approvals                             | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Logging configuration                 | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| LLM optimization                      | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Plugin declarations                   | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Config writer port                    | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Startup validation                    | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Legacy configuration warnings         | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Project-level graph configuration     | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |
| Graph file size limit                 | Implemented | Unchanged.                                                                                                                                                                                                                                                                                                                                                           |

## Discrepancies

### CFG-1 — Config loader does not materialize `{configPath}/graph` as a SpecdConfig field

- **Severity:** info
- **Spec text:** Derived directories are defined from `specdPath`/`configPath`, including `{configPath}/graph`.
- **Code evidence:** `SpecdConfig` exposes `configPath`; graph code derives `join(configPath, 'graph')`. Tests assert the join, not a dedicated config field.
- **Interpretation A — derived path is a convention consumed by code-graph, matching the spec.** **Interpretation B — spec could require the loader to expose/create the directory.** Loader still verifies configured storage directories exist; graph dir creation is store-owned.

No contradiction found between the new `{configPath}/graph` wording and `code-graph:composition` factory rule “Derives the graph storage root from `config.configPath`”. User decision: graph DB stays at `{configPath}/graph`.

## Test Coverage

- `packages/core/test/infrastructure/fs/config-loader.spec.ts`: default and explicit `specdPath` derive `{configPath}/graph` and `{configPath}/tmp`.
- Broader config-loader suite covers unchanged requirements.

## Missing Tests

- No missing test for the change-touched derived-directory wording.
- Unchanged requirements rely on the existing loader suite; not re-executed in this audit.

## Spec Dependency Chain / Global consistency

- Depends on `core:vcs-adapter-port`, `default:_global/architecture`, `core:spec-id-format`. Derived graph path is consistent with composition and SQLite `storagePath/graph`.
- Docs global: configuration guide already documents `{configPath}/graph`.
- Cross-platform: paths use `node:path` joins at the store boundary.

## Summary counts

- requirements: 30
- implemented: 30
- partial: 0
- missing: 0
- discrepancies: 1
- missing tests: 0

---

# Spec: code-graph:composition

## Requirements Summary

Merged preview status: `merged`. 13 requirements. Change-touched: **Code Graph-orchestrated search surface** — `filePattern` applies to symbols, source files, and documents; exact selectors rewrite to one file or one document; wildcards match canonical path or `projectRelativePath`.

Unchanged: CodeGraphProvider facade; Pass 1 chunk analyzer wiring; Filtered-impact provider surface; Factory function; Package exports; Public and internal entry points; Lifecycle management; Dependency on `@specd/core`; Host use cases; Symbol-reference provider surface; Resolution-aware impact provider surface; Adapter-backed reference normalization.

## Implementation Status

| Requirement                              | Status      | Evidence                                                                                                                                                                                                                                             |
| ---------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CodeGraphProvider facade                 | Implemented | Unchanged facade; search delegates to `SearchCodeGraph`.                                                                                                                                                                                             |
| Pass 1 chunk analyzer wiring             | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Filtered-impact provider surface         | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Factory function                         | Implemented | `createCodeGraphProvider(SpecdConfig)` uses `config.configPath`; SQLite then uses `{storagePath}/graph`.                                                                                                                                             |
| Package exports                          | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Public and internal entry points         | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Lifecycle management                     | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Dependency on @specd/core                | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Host use cases                           | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Symbol-reference provider surface        | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Resolution-aware impact provider surface | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Adapter-backed reference normalization   | Implemented | Unchanged.                                                                                                                                                                                                                                           |
| Code Graph-orchestrated search surface   | Implemented | `CodeGraphProviderImpl.search` leaves wildcards as patterns; unique exact selectors rewrite to canonical path; files set `exactFile: true`; documents rewrite without `exactFile`. Use case applies filePattern to documents and dual-path matching. |

## Discrepancies

### COMP-1 — Unique document rewrite vs wildcard dual-path matching

- **Severity:** info
- **Spec text:** Normalize an exact file filter to one graph file or one document when unique; wildcard `filePattern` matches canonical path or `projectRelativePath`.
- **Code evidence:** Unique document selector `docs/cli/search.md` is rewritten to `root:docs/cli/search.md` without `exactFile`. Wildcard `docs/cli/*` stays a pattern and matches `projectRelativePath`.
- **Interpretation A — correct split between exact rewrite and wildcard matching.** **Interpretation B — after rewrite, matching uses the canonical path only; acceptable because rewrite already resolved uniqueness.**

## Test Coverage

- Provider tests: unified search; exact config-relative file keeps every occurrence; unique exact document selector rewrite.
- Use-case tests cover document filePattern and project-relative wildcards.
- Existing provider suite covers unchanged facade/factory/lifecycle requirements.

## Missing Tests

- Provider-level test for verify scenario “Unified search applies a project-relative wildcard filePattern” (covered at `SearchCodeGraph`, not in `code-graph-provider.spec.ts`).
- Provider-level test that a wildcard document `filePattern` filters documents (use-case test exists).

## Spec Dependency Chain / Global consistency

- Depends on symbol-model, graph-store, indexer, traversal, architecture, health/index/coverage, resolve-symbol-reference, isolated-index-worker.
- Search-surface delta aligns with graph-store filePattern and document-model search category.
- Factory `configPath` aligns with `core:config` `{configPath}/graph`.
- Architecture: composition is the only layer wiring infrastructure — conformant.

## Summary counts

- requirements: 13
- implemented: 13
- partial: 0
- missing: 0
- discrepancies: 1
- missing tests: 2

---

# Spec: code-graph:document-model

## Requirements Summary

Merged preview status: `merged`. 4 requirements.

1. **DocumentNode properties** — path, projectRelativePath, contentHash, content, workspace.
2. **Reserved root namespace** — `root:<project-relative-path>`.
3. **Textual classification fallback** — textual files become documents; binary skipped; specsPath excluded; no duplicate root documents.
4. **Search category** — documents filterable; **new:** when unified search receives `filePattern`, keep documents whose canonical `path` or `projectRelativePath` matches; wildcards case-insensitive; exact selectors accept canonical, config/project-relative, and absolute forms.

Constraints: no symbols from documents; path uniqueness vs files; `root` reserved; workspace-owned files not also `root:` documents.

## Implementation Status

| Requirement                     | Status      | Evidence                                                                                                                                                                                                                                                        |
| ------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties         | Implemented | `document-node.ts` requires the five fields.                                                                                                                                                                                                                    |
| Reserved root namespace         | Implemented | Indexer/root discovery unchanged.                                                                                                                                                                                                                               |
| Textual classification fallback | Implemented | Indexer document path unchanged by this change.                                                                                                                                                                                                                 |
| Search category                 | Implemented | `--documents` / categories include documents. Store, in-memory double, and `SearchCodeGraph.execute` filter documents by `filePattern` on `path` or `projectRelativePath`. Provider rewrites unique exact document selectors, including project-relative forms. |

## Discrepancies

None found for the new filePattern paragraph. Exact absolute/canonical document selectors are handled by `resolveFileSelector`, which already searches files and documents.

## Test Coverage

- Use-case: two documents, `filePattern: 'docs/cli/*'` keeps one.
- Provider: unique exact document selector `docs/cli/search.md`.
- Store contract/SQLite: document filePattern before limit.
- Existing indexer tests cover DocumentNode properties, root namespace, binary skip, specsPath exclusion.

## Missing Tests

- Exact document selector via absolute path is not separately asserted (provider test covers project-relative exact form).
- Case-insensitive document wildcard is implied by the shared matcher (`i` flag) but not named in a document-specific test.

## Spec Dependency Chain / Global consistency

- Depends on symbol-model, graph-store, core:config. New search paragraph matches graph-store `searchDocuments` filePattern and CLI `--file` on documents.
- `core:config` reserved `root` workspace name remains consistent.

## Summary counts

- requirements: 4
- implemented: 4
- partial: 0
- missing: 0
- discrepancies: 0
- missing tests: 2

---

# Spec: cli:graph-cli-context

## Requirements Summary

Merged preview status: `merged`. 4 requirements.

1. **resolveGraphCliContext uses SDK imports** — configured mode via `resolveCliContext`; no VCS required; bootstrap requires VCS root.
2. **withProvider delegates to withOpenGraphProvider** — format-aware fatal errors before open, **including SDK host-context construction failures**; no signal handlers; no `process.exit(0)`.
3. **Graph command platform imports** — search/hotspots/impact/stats use shared context and `withProvider`; index uses `runIndexProjectGraph`.
4. **Lock helpers via SDK barrel** — no host pre-open lock probes.

## Implementation Status

| Requirement                                     | Status      | Evidence                                                                                                                                                                                                        |
| ----------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| resolveGraphCliContext uses SDK imports         | Implemented | Imports from `@specd/sdk`; configured path uses `resolveCliContext`; VCS adapter only in bootstrap. Tests cover outside-VCS configured mode and bootstrap failure.                                              |
| withProvider delegates to withOpenGraphProvider | Implemented | `with-provider.ts` builds host context then `withOpenGraphProvider`; catch calls `handleError(err, format)`. Host-context construction is inside the try. Test asserts structured JSON and provider not opened. |
| Graph command platform imports                  | Implemented | `search.ts` uses `resolveGraphCliContext`, `withProvider`, `runGraphSearch`, and passes `{ kernel }`.                                                                                                           |
| Lock helpers via SDK barrel                     | Implemented | Search handler has no lock probe; busy/stale come from provider after open.                                                                                                                                     |

## Discrepancies

None material. Host-context failure path matches the new verify scenario.

## Test Coverage

- `graph-cli-context.spec.ts`: withProvider delegation; structured JSON on host-context failure; bootstrap; configured outside VCS.
- `graph-search.spec.ts`: search uses context + withProvider; busy/stale; no `process.exit(0)`.
- Kernel reuse is implemented (`withProvider(..., { kernel })`) but not asserted in `graph-cli-context.spec.ts`.

## Missing Tests

- Explicit assertion that configured `withProvider` reuses the resolved kernel and does not create a second kernel.
- TOON structured error for host-context failure (JSON is tested).

## Spec Dependency Chain / Global consistency

- Depends on `cli:host-context`, `cli:entrypoint`, `core:config`, `sdk:with-open-graph-provider`, `sdk:composition`.
- Format-aware errors align with entrypoint structured-error contract and the change’s global CLI structured-error fix.
- Architecture: CLI remains a delivery adapter over SDK.

## Summary counts

- requirements: 4
- implemented: 4
- partial: 0
- missing: 0
- discrepancies: 0
- missing tests: 2

---

# Spec: cli:entrypoint

## Requirements Summary

Merged preview status: `no-op`. Design: no rewrite of entrypoint requirements; this change implements the existing structured-error contract. 17 requirements.

1. Configuration discovery
2. Config flag override
3. Output conventions
4. Exit codes
5. Error message format
6. Output format flag
7. Structured error output
8. JSON/TOON output schema in help
9. Host package SDK dependency boundary
10. Banner version labels
11. Excess arguments rejected
12. Banner in help
13. Auto-show dashboard
14. Top-level init alias
15. Terminal-aware table rendering
16. Decoupled program instantiation
17. Guide SDK Command Registration

Change-relevant: process-level `handleError` must see `--format json|toon` so structured errors reach stdout; `cli:graph-search` help schema; graph search validation errors.

## Implementation Status

| Requirement                          | Status      | Evidence                                                                                                                                                                                                                                                |
| ------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | Implemented | Existing program discovery; unchanged.                                                                                                                                                                                                                  |
| Config flag override                 | Implemented | Unchanged.                                                                                                                                                                                                                                              |
| Output conventions                   | Implemented | stdout/stderr split unchanged.                                                                                                                                                                                                                          |
| Exit codes                           | Implemented | Unchanged mapping; graph busy/stale exit 3.                                                                                                                                                                                                             |
| Error message format                 | Implemented | `error:` / `fatal:` prefixes.                                                                                                                                                                                                                           |
| Output format flag                   | Implemented | `--format text\|json\|toon`.                                                                                                                                                                                                                            |
| Structured error output              | Implemented | `handleError`/`cliError` emit structured stdout for json/toon. Process catch uses `formatFromArgv`, which prefers the last `json` or `toon` even if a later invalid `--format` is present. Test covers `graph search … --format json --format invalid`. |
| JSON/TOON output schema in help      | Implemented | `graph search` help contains `JSON/TOON output schema:` and compact fields.                                                                                                                                                                             |
| Host package SDK dependency boundary | Implemented | CLI graph commands import `@specd/sdk`.                                                                                                                                                                                                                 |
| Banner version labels                | Implemented | Unchanged.                                                                                                                                                                                                                                              |
| Excess arguments rejected            | Implemented | `allowExcessArguments(false)` on graph search.                                                                                                                                                                                                          |
| Banner in help                       | Implemented | Unchanged.                                                                                                                                                                                                                                              |
| Auto-show dashboard                  | Implemented | Unchanged.                                                                                                                                                                                                                                              |
| Top-level init alias                 | Implemented | Unchanged.                                                                                                                                                                                                                                              |
| Terminal-aware table rendering       | Implemented | Unchanged.                                                                                                                                                                                                                                              |
| Decoupled program instantiation      | Implemented | `createProgram` export.                                                                                                                                                                                                                                 |
| Guide SDK Command Registration       | Implemented | Unchanged.                                                                                                                                                                                                                                              |

## Discrepancies

### EP-1 — `formatFromArgv` prefers any earlier `json`/`toon` over a later non-structured format

- **Severity:** low
- **Spec text:** When `--format` is `json` or `toon`, errors go to stderr and structured stdout. `--config` twice uses last value; `--format` last-wins is not stated.
- **Code evidence:** `packages/cli/src/index.ts` `formatFromArgv` keeps `structuredFormat` if any argv value is json/toon, even when a later `--format` is `text` or invalid.
- **Interpretation A — intended structured-error fix:** Commander parse failures still emit JSON when json was requested. **Interpretation B — last `--format` should win**, so `--format json --format text` would suppress structured stdout. Current test only covers json then invalid.

### EP-2 — Generic `Error` still used for unexpected failures

- **Severity:** info
- **Spec text:** Generic `Error` throws MUST be eliminated from formatters, command helpers, and argument validation so `handleError` can emit structured JSON/TOON.
- **Code evidence:** `handleError` still treats unknown errors as fatal stderr-only. Graph search wraps some failures with `cliError` / typed errors.
- **Interpretation A — remaining baseline for unexpected system errors, allowed as generic Error.** **Interpretation B — residual unstructured path if a helper still throws generic Error.** Not introduced as a new graph-search requirement.

## Test Coverage

- `handle-error.spec.ts`: structured JSON/TOON; process-level json+invalid format.
- `graph-cli-context.spec.ts`: host-context structured JSON.
- `graph-search.spec.ts`: help schema; validation errors; `--spec-content` text rejection.
- Broader CLI tests cover discovery, formats, excess args.

## Missing Tests

- Process-level `--format toon` structured error.
- `--format json --format text` last-wins vs structured-preference behaviour.
- Unchanged entrypoint requirements rely on existing CLI tests; not re-executed here.

## Spec Dependency Chain / Global consistency

- Depends on `core:config` and `default:_global/error-handling-conventions`. Structured errors use Specd-like codes.
- Change implements the existing structured-error path rather than rewriting entrypoint requirements — consistent with design non-goal.
- `cli:graph-cli-context` host-context failures now flow through the same format-aware handler.

## Summary counts

- requirements: 17
- implemented: 17
- partial: 0
- missing: 0
- discrepancies: 2
- missing tests: 2

---

# Batch summary totals

| Spec                      | Requirements | Implemented | Partial | Missing | Discrepancies | Missing tests |
| ------------------------- | -----------: | ----------: | ------: | ------: | ------------: | ------------: |
| cli:graph-search          |           11 |           9 |       2 |       0 |             6 |             6 |
| sdk:run-graph-search      |            8 |           8 |       0 |       0 |             2 |             3 |
| code-graph:graph-store    |           32 |          32 |       0 |       0 |             2 |             0 |
| core:config               |           30 |          30 |       0 |       0 |             1 |             0 |
| code-graph:composition    |           13 |          13 |       0 |       0 |             1 |             2 |
| code-graph:document-model |            4 |           4 |       0 |       0 |             0 |             2 |
| cli:graph-cli-context     |            4 |           4 |       0 |       0 |             0 |             2 |
| cli:entrypoint            |           17 |          17 |       0 |       0 |             2 |             2 |
| **Batch total**           |      **119** |     **117** |   **2** |   **0** |        **14** |        **17** |

## Highest-signal findings

1. **CGS-1 / SDK-1:** `otherMatches` symbol paths can ignore the public-binding surface that satisfied `--file`.
2. **CGS-2:** `docs/cli/cli-reference.md` still says compact `omitted` is always present.
3. **CGS-6:** scoped lone-CR file-search rule vs global cross-platform “CRLF, lone CR, and LF are equivalent”.
4. **CGS-5:** lone-CR `startColumn: 2` matches verify and user decision, but sits uneasily with the UTF-16 column sentence.

Change-touched implementation for dual-path `--file`, document filtering, barrel keeps, 512 paging, LF/CRLF/lone-CR ranges, `{configPath}/graph`, compact omitted MAY-omit, and structured CLI errors is otherwise in place and covered by targeted tests.
