# Specs compliance report — change `graph-search-file-source-perf`

- **Mode:** change audit (`--change graph-search-file-source-perf`)
- **Timestamp:** 20261223-235704
- **Change path:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **CLI:** `node packages/cli/dist/index.js`
- **Graph:** `state: current`, `stale: false`, `contentFresh: true`, `lastIndexedAt: 2026-12-23T22:51:39.402Z`
- **configPath:** `.specd/config`
- **Stance:** neither spec nor code is automatically right. Each finding keeps both interpretations.

## Resolved scope

### Change specs

- `cli:graph-search`
- `sdk:run-graph-search`
- `code-graph:graph-store`
- `core:config`
- `code-graph:composition`
- `code-graph:document-model`
- `cli:graph-cli-context`
- `cli:entrypoint`

### Depth-1 dependencies

- `cli:host-context`
- `sdk:host-context`
- `sdk:with-open-graph-provider`
- `sdk:composition`
- `code-graph:resolve-symbol-reference`
- `code-graph:symbol-model`
- `code-graph:staleness-detection`
- `code-graph:indexer`
- `code-graph:traversal`
- `code-graph:get-graph-health`
- `code-graph:index-project-graph`
- `code-graph:get-spec-coverage`
- `code-graph:get-change-spec-coverage`
- `code-graph:isolated-index-worker`
- `core:vcs-adapter-port`
- `core:spec-id-format`

### Project-wide globals

- `default:_global/architecture`
- `default:_global/conventions`
- `default:_global/cross-platform`
- `default:_global/testing`
- `default:_global/docs`
- `default:_global/error-handling-conventions`
- `default:_global/eslint`
- `default:_global/logging`
- `default:_global/continuous-integration`

## Coordinator verification of highest-priority findings

Independent live/code/docs checks after the subagent batches:

1. **CONFIRMED — `otherMatches` symbol path can fall outside `--file` when only a public-binding surface matches.**
   - `graph search "GetConfig" --symbols --file "packages/core/src/index*"` keeps `GetConfig` (declaration in `get-config.ts`, barrel surface `packages/core/src/index.ts`).
   - `graph search "GetConfig" --specs --file "packages/core/src/index*" --format json` emits `otherMatches` symbol path `packages/core/src/application/use-cases/get-config.ts`.
   - That path does not match `packages/core/src/index*`.
   - Code: `runGraphSearch` builds otherMatches symbol `path` from the first declaration or hit `projectRelativePath`.
   - Merged verify scenario `File filter constrains otherMatches symbols` requires every otherMatches symbol path to match the selector.

2. **CONFIRMED — previous implementation gaps from the 20261223-180413 audit are closed.**
   - Project-relative barrel wildcard `--file "packages/core/src/index*"` keeps `GetConfig`.
   - Backslash wildcard `--file 'packages\code-graph\src\composition\*'` returns composition symbols.
   - `--files --file "packages/sdk/**"` returns SDK files under `packages/sdk/`.
   - SQLite `searchSourceCandidates` scans 512-row SQL pages when `filePattern` is set, then slices.

3. **CONFIRMED — `docs/cli/cli-reference.md` is internally inconsistent about compact `omitted`.**
   - Line 1433: compact JSON/TOON MAY omit `omitted` when every count is zero and there is no `expandCommand`.
   - Lines 1454–1455: compact output “always includes `meta` … plus `omitted`”.
   - Implementation omits empty compact `omitted`. Live compact JSON for `GetConfig --symbols` included `omitted.tests` because tests were omitted.

4. **CONFIRMED — isolated-index docs pass `{configPath}/graph` as `storageRoot`.**
   - `docs/code-graph/services.md` example: `storageRoot: '/absolute/path/to/.specd/config/graph'`.
   - `docs/sdk/index.md` example: `storageRoot: '.specd/config/graph'`.
   - Runtime: `createCodeGraphProvider` uses `config.configPath`; SQLite opens `{storagePath}/graph`. CLI isolated index passes `configPath`.

5. **CONFIRMED — lone CR vs `_global/cross-platform` remains a cross-spec tension.**
   - Implementation, tests, and docs follow merged `cli:graph-search`: lone CR is not a line break.
   - Global spec still says CRLF, lone CR, and LF are equivalent. User previously chose to keep current file-search behaviour.

6. **Standing / residual items, not the previous three implementation gaps.**
   - SDK barrel omission of `normalizeFileSelectorPath`.
   - Backslash `--file` works live; tests do not exercise `\` selectors.
   - Host-context / bootstrap double-kernel and unstructured generic context errors remain baseline wiring notes.

## Aggregate counts from partial batches

| Batch             | Requirements | Implemented / conformant | Partial | Missing | Discrepancies | Missing tests |
| ----------------- | -----------: | -----------------------: | ------: | ------: | ------------: | ------------: |
| Change specs      |          119 |                      117 |       2 |       0 |            14 |            17 |
| CLI/SDK/core deps |           46 |                       42 |       4 |       0 |            17 |            29 |
| Code-graph deps   |          149 |                      146 |       3 |       0 |            16 |            15 |
| Globals           |           83 |                       68 |       — |       — |            13 |            10 |

These batch counts are not additive without overlap. Use the partial files for per-spec detail.

## Highest-priority findings for review

1. `otherMatches` symbol paths can ignore the barrel/public-binding surface that satisfied `--file`. This also fails the verify scenario.
2. `docs/cli/cli-reference.md` still says compact `omitted` is always present, while another sentence in the same file allows omission.
3. Isolated-index docs pass `{configPath}/graph` as `storageRoot`; runtime storage root is `configPath`.
4. Lone CR file-search locations diverge from a literal `_global/cross-platform` reading.
5. Standing SDK barrel omission of `normalizeFileSelectorPath`.
6. Residual docs/test/coverage gaps listed in the partials.

## Detailed Findings

The complete contents of every `_partial-*.md` file follow verbatim.

---

# Verbatim partial: `_partial-change-specs.md`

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

---

# Verbatim partial: `_partial-code-graph-deps.md`

# Partial: code-graph dependency specs

Change: `graph-search-file-source-perf`  
Batch: depth-1 code-graph dependency specs that are **not** themselves in the change.  
Loaded with `node packages/cli/dist/index.js specs show <specId> --format toon`.  
Merged change specs checked with `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format toon`.  
Graph: `stale: false`, `state: current`, `contentFresh: true`, `lastIndexedAt: 2026-12-23T22:51:39.402Z`.  
Mode: read-only. Neither spec nor code is treated as automatically correct.

Focus: FileNode/DocumentNode/SymbolNode identity including `projectRelativePath`, persisted file content, search indexes, provider availability/staleness, indexing that populates searchable content, and `{configPath}/graph` storage.

Change specs in this change: `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `cli:graph-cli-context`, `cli:entrypoint`.

Working-tree production files touched by the change that these specs consume: `packages/code-graph/src/application/use-cases/search-code-graph.ts`, `packages/code-graph/src/composition/code-graph-provider.ts`, `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`. Indexer, resolver, traversal, health, coverage, and isolated-worker sources are not in the working-tree diff.

---

# Spec: code-graph:resolve-symbol-reference

## Requirements Summary

11 requirements. Search-change-relevant subset:

1. **Structured reference input** — workspace, requested text, optional file/public-surface constraints. `Tipo.miembro` / `Tipo::miembro` resolve by stored `qualified_name` equality. A supplied file or public surface filters those matches. Path and workspace normalization stay separate from symbol normalization.
2. **Logical canonical targets** — return a logical symbol and every contributing declaration.
3. **Resolution target kind and declaration evidence** — discriminate logical vs physical targets; file/line/column MAY select one physical declaration.
4. **Public and local binding identity** — public slot keyed by surface, exported name, and symbol space.
5. **Deterministic resolution precedence** — exact logical id, then `qualified_name`, then file/owner declaration, then public binding. File path alone MUST NOT select a public binding.
6. **Resolution outcomes** — `resolved` / `ambiguous` / `unresolved` / `missing`.
7. **Freshness and coverage gate** — VCS ref equality is not freshness. Corpus-wide absence/uniqueness/ambiguity stays `unresolved` when global health is stale or unknown. Exact file-anchored resolution MAY use current targeted evidence despite unrelated global staleness.
8. **Batch and backend-independent resolution** — indexed lookups; session and persisted readers return equivalent facts.

Out of change focus: package import bindings, hierarchy-aware members, return-principal typing.

This spec does not define search `--file` / `filePattern` matching.

## Implementation Status

| Requirement                         | Status                  | Evidence                                                                                                                                                                       |
| ----------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Structured input + `qualified_name` | Implemented             | `ResolveSymbolReference` looks up `findLogicalSymbolsByQualifiedNames`. Search `exactQualifiedTargets` uses the same store lookup for `Tipo.miembro` / `Tipo::miembro` tokens. |
| File filter on resolution           | Implemented             | `hasMatchingDeclaration` keeps a declaration only when `input.filePath` is absent or equals `declaration.location.filePath`.                                                   |
| Logical targets + evidence          | Implemented             | Resolver returns logical targets with declaration sets. Search groups by logical identity.                                                                                     |
| Public binding identity             | Implemented             | Public lookup is surface + exported name + space. Search `--file` keep-on-surface is a search filter, not a resolver selection.                                                |
| Precedence / no fuzzy match         | Implemented             | Search still ranks FTS hits separately from exact identity lanes.                                                                                                              |
| Freshness gate                      | Implemented             | Resolver consumes health and resource freshness. CLI search warns via `warnGraphStale` and does not block.                                                                     |
| Batch / backend independence        | Implemented / untouched | Resolver sources are not in the change diff.                                                                                                                                   |

Search `--file` now matches canonical path **or** `projectRelativePath`, and keeps a group when a public-binding surface matches. That is search-discovery behaviour owned by the change specs. Resolver file anchoring remains exact canonical `filePath` equality.

## Discrepancies

No change-introduced contradiction with this spec.

Residual notes, not worsened by this change:

1. **Resolver file anchoring is exact canonical `filePath`; search `--file` accepts `projectRelativePath` and wildcards**
   - Spec (`Structured reference input`): a supplied file filters qualified-name matches to symbols visible there. Path normalization is separate from symbol normalization.
   - Code: `packages/code-graph/src/application/use-cases/resolve-symbol-reference.ts` `hasMatchingDeclaration` compares `declaration.location.filePath === input.filePath`. Search `matchesSearchFilePattern` tests canonical path or `projectRelativePath`.
   - Spec-wrong possibility: this spec never required search selectors to share resolver file-anchor semantics.
   - Code-wrong possibility: a caller that passed a project-relative path into the resolver would not match a workspace-prefixed declaration path.
   - Design of this change states `code-graph:resolve-symbol-reference` does not define search path filters.

2. **Search keep-on-public-surface vs “file path alone MUST NOT select a public binding”**
   - Spec (`Deterministic resolution precedence`): a public binding matches on public surface, exported name, and symbol space. File path alone MUST NOT select it.
   - Code: search keeps a grouped result when `binding.surface` matches `--file`, even if the declaration lives elsewhere (`search-code-graph.ts` `executeSymbols`; test `given a barrel surface matching filePattern...`).
   - Spec-wrong possibility: the prohibition is about resolution selection, not search keep rules.
   - Code-wrong possibility: a search consumer might treat a kept barrel group as a resolved public binding selected by file path.
   - Merged `cli:graph-search` explicitly allows keep-on-surface. Compatible with this resolver spec if the two operations stay distinct.

## Test Coverage

- `resolve-symbol-reference.spec.ts`: exact declaration in addressed file, public alias, qualified-name unanchored lookup, freshness gates, batch health snapshot.
- `search-code-graph.spec.ts`: `returns every equal qualified name as an exact identity`; `keeps ordinary names on the existing tiers and proves an unanchored member`.
- Barrel `--file` coverage is a search test, not a resolver test.

## Missing Tests

- No resolver test that a project-relative `filePath` fails closed against a workspace-prefixed declaration (would document the canonical-anchor contract).
- No test that search `--file` keep-on-surface does not change `ResolveSymbolReference` outcomes.

These are coverage gaps around the search/resolver boundary, not observed implementation contradictions.

## Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:language-adapter`, `code-graph:workspace-integration`.
- Consumed by change spec: `cli:graph-search` (canonical reference semantics). Also listed on merged `code-graph:composition`.

Consistency with change specs:

- Merged `cli:graph-search` Semantic-first candidate lanes still look up `Tipo.miembro` / `Tipo::miembro` by exact identity. Implementation uses `findLogicalSymbolsByQualifiedNames`. Compatible.
- Merged `code-graph:composition` still exposes `resolveSymbolReference` separately from unified search. Provider `search` rewrite of exact selectors does not call the resolver. Compatible.
- Merged `sdk:run-graph-search` projects declaration locations; it does not reimplement resolution. Compatible.

## Summary counts

- Requirements in spec: 11
- Change-relevant requirements audited: 8
- Implemented: 8
- Partial: 0
- Missing: 0
- Discrepancies: 0 change-introduced; 2 residual boundary notes
- Missing tests: 2
- Change-spec contradictions: 0

---

# Spec: code-graph:symbol-model

## Requirements Summary

24 requirements. Search-change-relevant subset:

1. **File node** — canonical `path` `{workspace}:{relativeToCodeRoot}`; `projectRelativePath` is lookup/display and MUST NOT replace canonical identity. Listed fields omit `content` and `category`.
2. **Symbol node** — location-backed `id`; `filePath`; denormalized `projectRelativePath`; construct range and `selectionRange`. `SourceRange` is 1-based lines and 0-based columns.
3. **Document category** — `DocumentNode` searchable by content and path; identities `workspace:path`, including reserved `root:`.
4. **Logical symbol and canonical reference** — `qualified_name` is stored exact-match spelling; FTS MUST NOT be the exact-match store.
5. **First-class binding model / evidence-preserving projection** — search groups by logical identity and retains declaration evidence. Public `surface` is the exporting file.
6. **SymbolKind enum** — closed broad enum used by `--kind`.
7. **Immutability / error types / coverage facts** — value objects; package errors; coverage records.
8. **All node families use workspace-qualified canonical identities**.

Out of change focus: file analysis, indexing lookups, relation types, scoped bindings, import declarations.

## Implementation Status

| Requirement                         | Status                          | Evidence                                                                                                                                                                                                                                      |
| ----------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File identity                       | Implemented                     | `FileNode.path` is canonical. Search source-file results keep `file.path`. `--file` matching also uses `projectRelativePath`. Project-relative file-search test asserts returned path `sdk:src/orchestration/build-implementation-review.ts`. |
| `projectRelativePath` denormalized  | Implemented                     | Indexer writes `projectRelativePath` onto files and symbols. `workspace-indexing.spec.ts` asserts `inside:src/a.ts` → `inside/src/a.ts`.                                                                                                      |
| File `content` / `category`         | Implemented in store and search | `FileNode` has optional `content` and required `category`. Search verifies `candidate.file.content ?? ''`.                                                                                                                                    |
| Symbol ranges                       | Implemented                     | `createSymbolNode` stores construct and `selectionRange`. Search suppression compares match ranges with returned `selectionRange`. `LineIndex.range` returns 1-based lines and 0-based columns.                                               |
| Document category                   | Implemented                     | Unified search returns `DocumentNode` with `path` and `projectRelativePath`. Document `--file` test asserts canonical `root:docs/cli/search.md`.                                                                                              |
| Logical identity + `qualified_name` | Implemented                     | Exact lane uses `findLogicalSymbolsByQualifiedNames`. FTS is not identity proof.                                                                                                                                                              |
| SymbolKind                          | Implemented                     | Search `--kind` still filters the closed enum.                                                                                                                                                                                                |
| Canonical identities                | Implemented                     | Provider exact-selector rewrite sets `filePattern` to the canonical file or document path.                                                                                                                                                    |

## Discrepancies

1. **FileNode `content` and `category` are required by graph-store/search and implemented, but omitted from this spec’s File node list**
   - Spec (`File node`): lists `path`, `projectRelativePath`, `language`, `contentHash`, `workspace`, `description`, namespace fields.
   - Merged `code-graph:graph-store`: file nodes carry full textual content and semantic category; source-content candidates verify persisted `FileNode.content`.
   - Code: `packages/code-graph/src/domain/value-objects/file-node.ts` has optional `content` and required `category`.
   - Spec-wrong possibility: symbol-model File node is incomplete relative to graph-store.
   - Code-wrong possibility: none for search; content persistence is required by graph-store and indexer.
   - Baseline vocabulary drift. The change relies on persisted `FileNode.content` and does not contradict a prohibition.

2. **`createFileNode` defaults omitted `projectRelativePath` to `path`**
   - Spec: `projectRelativePath` is the path from the project root and is not the node identity.
   - Code: `createFileNode` sets `projectRelativePath: normalizePath(params.projectRelativePath ?? params.path)`. Test `defaults projectRelativePath to path when omitted` locks this in.
   - Spec-wrong possibility: the factory default is an undocumented convenience for tests.
   - Code-wrong possibility: a caller that omits the field can persist a workspace-relative path as `projectRelativePath`. Search `--file` matching would then miss a project-relative wildcard unless the canonical path also matched.
   - Indexer always supplies the computed project-relative path, so production indexing is not affected.

3. **`createSymbolNode` defaults omitted `projectRelativePath` to `filePath`**
   - Spec: symbol `projectRelativePath` is denormalized from the owning file at index time.
   - Code: omitted value becomes the (possibly workspace-prefixed) `filePath`.
   - Spec-wrong possibility: factory default for incomplete test fixtures.
   - Code-wrong possibility: a symbol written without the denormalized field would expose a non-project-relative path. Search `--file` on `projectRelativePath` would miss it.
   - Indexer rewrites symbol `projectRelativePath` from the file map before persistence.

4. **`createDocumentNode` defaults omitted `projectRelativePath` to `path`**
   - Spec (Document category / merged document-model): `projectRelativePath` is the project-root-relative path.
   - Code: `createDocumentNode` uses `params.projectRelativePath ?? params.path`.
   - Same factory-default pattern as FileNode. Indexer supplies the computed path.

No runtime contradiction found for canonical identities, `SourceRange` fields, document identities, or `qualified_name` lookup. The change’s dual-path `--file` matching uses `projectRelativePath` as a lookup key and still returns canonical identities.

## Test Coverage

- `file-node.spec.ts`: path normalization, `projectRelativePath` slash/parent segments, equality by canonical `path`, category default, namespace pairing, omitted-`projectRelativePath` default.
- `symbol-node.spec.ts`: deterministic id, workspace-prefixed id, denormalized `projectRelativePath` when supplied.
- `document-node.spec.ts`: `root:` identity and `projectRelativePath`.
- `search-code-graph.spec.ts`: LF/CRLF-equivalent `SourceRange`s, lone-CR line 1, snippet joins, document `--file` on `projectRelativePath`, source-file canonical paths after `packages/sdk/**`.
- CLI `graph-search.spec.ts`: structured `projectRelativePath` on files, documents, and symbols.

## Missing Tests

- Unified search asserting `FileNode.path` stays workspace-prefixed after an exact project-relative `--file` rewrite (the wildcard file test already asserts the canonical path).
- Document result asserting `document.path` stays `root:` prefixed while `projectRelativePath` is unprefixed (the document `--file` test asserts canonical `path` equality).
- Factory default of `projectRelativePath` when omitted is tested; there is no test that production index writes never take that fallback.

These are coverage gaps, not implementation contradictions.

## Spec Dependency Chain

- Depends on: `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`.
- Consumed by change spec: `code-graph:graph-store`. Search uses this vocabulary.

Consistency with change specs:

- Merged graph-store requires candidate verification against persisted `FileNode.content` and complete construct/selection ranges. Compatible with `SourceRange` / `selectionRange`. The File node list on this spec remains incomplete (discrepancy 1).
- Merged document-model still uses `workspace:path` / `root:` identities and `projectRelativePath`. Compatible. Document search now honours `filePattern` against both path forms.
- Merged composition still returns canonical graph identities after exact selector rewrite. Compatible.
- Merged `sdk:run-graph-search` projects canonical paths onto `projectRelativePath` without replacing graph identity. Compatible.
- Merged `cli:graph-search` source line endings use 1-based lines / 0-based columns, matching `SourceRange`. Compatible.

## Summary counts

- Requirements in spec: 24
- Change-relevant requirements audited: 8
- Implemented: 8
- Partial: 0
- Missing: 0
- Discrepancies: 4 (1 vocabulary gap; 3 factory defaults)
- Missing tests: 3
- Change-spec contradictions: 0 runtime; 1 vocabulary incompleteness versus merged graph-store

---

# Spec: code-graph:staleness-detection

## Requirements Summary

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

## Implementation Status

| Requirement                  | Status      | Evidence                                                                                                                                                                         |
| ---------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Warn-not-block on search     | Implemented | CLI `graph search` calls `warnGraphStale` then `runGraphSearch`. Warnings go to stderr. Search still runs.                                                                       |
| Derivation mismatch surfaced | Implemented | `warnGraphStale` prints every `health.reasonCodes` entry. Search is not blocked.                                                                                                 |
| GetGraphHealth orchestration | Implemented | `warnGraphStale` uses `provider.getGraphHealth()` only.                                                                                                                          |
| Lock location                | Implemented | `getGraphIndexLockPath(config)` returns `{configPath}/graph/index.lock`. SQLite opens `{storagePath}/graph`. CLI isolated index passes `storageRoot: context.config.configPath`. |
| Unknown not treated as stale | Implemented | `isGraphStale` returns `null` when either ref is missing. Search proceeds; health probe errors are swallowed so search remains authoritative.                                    |
| Corpus-wide diagnostics      | Implemented | Search reads persisted indexed content. CLI still warns from aggregate health before querying.                                                                                   |
| Manifest CRLF/LF             | Unchanged   | Fingerprint newline normalization is outside this change. Distinct from source-search LF/CRLF range rules.                                                                       |

`assertAvailable()` on search checks open state, index lock, and storage generation. It does not refuse VCS-stale graphs.

The change’s `core:config` delta names `{configPath}/graph` as the persistence root. That matches the implemented lock and SQLite paths and the staleness example `.specd/config/graph/index.lock` when `configPath` is `<project>/.specd/config`. This change did not move storage. `docs/code-graph/services.md` now shows `storageRoot: '.../.specd/config/graph'`.

## Discrepancies

No change-introduced contradiction.

Residual notes, not worsened by this change:

1. **Verify scenario for warn-not-block names only `graph stats`**
   - Spec requirement lists `graph search`. Verify scenario: “WHEN `graph stats` is executed”.
   - Code: search still warns via the shared helper.
   - Spec-wrong possibility: verify scenario is narrower than the requirement.
   - Code-wrong possibility: none observed.

2. **Search warning text is `⚠ Graph health: <REASON>`, not the stats sentence `⚠ Graph is stale (...)`**
   - Spec: search “SHALL warn”. Stats has a prescribed sentence.
   - Code: search prints reason codes.
   - Spec-wrong possibility: search warning format is unspecified.
   - Code-wrong possibility: a consumer expecting the stats sentence on search would not find it.

3. **CLI swallows health-probe errors**
   - Spec: warn when stale; do not block.
   - Code: `warnGraphStale` catches all errors and continues.
   - Spec-wrong possibility: advisory diagnostics may fail independently of search.
   - Code-wrong possibility: a real health failure is silent, so the user may not see a stale warning.

## Test Coverage

- `isGraphStale`, `get-graph-health.spec.ts`, fingerprint CRLF/LF tests.
- CLI `graph-search.spec.ts` asserts `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` after open exit with code 3.
- CLI `graph-search.spec.ts` does not assert `warnGraphStale` or stderr health warnings.
- SQLite store test asserts schema artifacts under `graph/` and that recreate leaves `index.lock`.

## Missing Tests

- `graph search` on a VCS-stale graph still lacks a CLI assertion that a warning is printed **and** results return.
- No CLI test that a swallowed health-probe error still returns search results.

## Spec Dependency Chain

- Depends on: `code-graph:graph-store`, `code-graph:indexer`, `code-graph:get-graph-health`, `code-graph:language-adapter`.
- Consumed by change specs: graph-store persists derivation metadata; composition search remains a read command; CLI search is a read command.

Consistency with change specs:

- Merged graph-store still requires persisted `lastIndexedRef` / fingerprint metadata and search over persisted content. Compatible with warn-not-block and corpus-wide diagnostics.
- Merged composition factory still derives storage from `config.configPath`. Compatible with the lock example under the config directory.
- Merged `cli:graph-search` and `cli:graph-cli-context`: busy/stale availability is provider-owned after open; no host pre-open lock probe. Compatible with this spec’s warn-not-block for VCS staleness. Generation-stale and busy remain hard failures.
- Source-search LF/CRLF range rules are a different contract from derivation-fingerprint newline normalization. Both treat LF and CRLF as equivalent in their own domains.
- Change `withProvider` now builds host context inside `try`. Search still warns after the provider is open. Compatible.

## Summary counts

- Requirements in spec: 17
- Change-relevant requirements audited: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0 change-introduced; 3 residual notes
- Missing tests: 2 residual
- Change-spec contradictions: 0

---

# Spec: code-graph:indexer

## Requirements Summary

39 requirements. Change-relevant subset:

1. **IndexCodeGraph use case** — discover workspace and project-global files; persist files, documents, specs, and relations; persist VCS ref after success.
2. **Multi-workspace file discovery** — adapter files become `FileNode`; textual non-adapter files become `DocumentNode`; project-global identities use `root:`.
3. **Project-relative path evaluation** — persisted identity remains `{workspace}:{path}`; matching uses `projectRelativePath`.
4. **Portable graph paths** — persisted relative paths use `/`.
5. **Binary file filtering** — binary files do not become documents.
6. **Incremental indexing** — content hashes and fingerprints; persisted content remains available for later reads.
7. **Two-pass extraction / search index rebuild** — commit rebuilds semantic and content search indexes once before the store reports ready.
8. **Reference fact indexing** — every persisted source file SHALL retain the indexed textual content used for analysis; symbols keep parser-derived ranges.
9. **Bounded incremental relation construction** — at most one final rebuild covering semantic, document, spec, and source-content indexes when searchable content changed; a fully unchanged generation SHALL NOT rebuild search indexes.
10. **Bounded analysis memory** — file and document `content` streamed from disk during bulk persistence.

This change does not modify indexer sources. Search now depends on persisted `FileNode.content` and on document nodes produced by indexing. Dual-path `--file` matching depends on indexer-written `projectRelativePath`.

## Implementation Status

| Requirement                              | Status                  | Evidence                                                                                                                                                                   |
| ---------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Indexer sources unchanged by this change | Implemented / untouched | Search change relies on existing indexer write path.                                                                                                                       |
| Document discovery contract              | Implemented             | Textual non-adapter files become documents; `decodeTextualContent` is used at analysis and document persist.                                                               |
| Persisted content for search             | Implemented             | Bulk persist re-reads disk and writes `FileNode.content` / `DocumentNode.content`. `index-memory-bounds.spec.ts` asserts persisted file and document content.              |
| `projectRelativePath`                    | Implemented             | Discovery maps project-relative paths; persist copies `meta.projectRelativePath`. Symbols rewritten from the file map.                                                     |
| Search index rebuild                     | Implemented             | `rebuildSearchIndexes` is true when files/documents/specs/coverage/removals change. Unchanged run asserts `searchIndexRebuild` count 0 and `rebuildFtsIndexes` not called. |
| SQLite source-content FTS                | Implemented             | `file_content_fts` is refreshed on file write and full rebuild. `searchSourceContentCandidates` uses FTS for terms of length ≥ 3.                                          |

## Discrepancies

1. **Persisted file content is a second disk read, and a missing absolute path omits `content`**
   - Spec (Reference fact indexing): every persisted source file SHALL retain the indexed textual content used for analysis.
   - Spec (Bounded analysis memory): during bulk persistence, file and document `content` SHALL be read from disk.
   - Code: analysis hashes/decodes one read; persist does `readFileSync(absPath, 'utf-8')` for files. If `absolutePaths.get(meta.path)` is undefined, `content` stays undefined and the node is written without content. Read failure writes `content = ''`.
   - Spec-wrong possibility: the two indexer requirements already allow a persist-time re-read, so “content used for analysis” means the same file generation, not the same in-memory buffer.
   - Code-wrong possibility: a TOCTOU edit between analysis and persist can store content that does not match the analyzed hash/symbols; a missing path stores no content, and search then verifies against `''`.
   - Search change relies on persisted content. This is baseline indexer behaviour, not introduced by the search change. It can make source-content search miss or mis-locate matches if content is empty or drifted.

2. **Document `contentHash` is computed from a UTF-8 read, while persisted document content uses `decodeTextualContent`**
   - Spec: content hash is used for incremental diffing; textual fallback may decode UTF-16 / windows-1252.
   - Code: discovery hash uses `readFileSync(absPath, 'utf-8')`; document persist uses `decodeTextualContent`.
   - Spec-wrong possibility: hash is defined over raw/UTF-8 bytes rather than decoded text.
   - Code-wrong possibility: a UTF-16 document can have a hash that does not describe the decoded text stored for search.
   - Search still uses persisted decoded `DocumentNode.content`. Incremental skip uses the UTF-8 hash. Baseline, not change-introduced.

3. **Source-file persist re-read uses UTF-8, while Pass 1 analysis uses `decodeTextualContent`**
   - Spec: persisted source content is the indexed textual content used for analysis.
   - Code: Pass 1 `decodeTextualContent(contentBuffer)`; bulk persist `readFileSync(absPath, 'utf-8')`.
   - Spec-wrong possibility: source files are assumed UTF-8.
   - Code-wrong possibility: a non-UTF-8 source file can be analysed as decoded text and later persisted as a UTF-8 misread, so file search ranges would not match the analysed text.
   - Baseline, not change-introduced. Search verifies whatever content was persisted.

4. **Symbol-model File node omits `content`; indexer requires it**
   - Same vocabulary gap as symbol-model discrepancy 1. Indexer and graph-store agree that content is persisted.

No change-introduced indexer contradiction. Search continues to depend on this write path. Dual-path `--file` matching is only as correct as indexer-written `projectRelativePath`.

## Test Coverage

- `index-memory-bounds.spec.ts`: persisted file and document content after streamed persist.
- `workspace-indexing.spec.ts`: `projectRelativePath` including parent segments; unchanged run skips FTS rebuild.
- `index-project-graph-integration.spec.ts`: indexed source-content search finds a unique token in `fixture:catalog.ts`.
- `sqlite-graph-store.spec.ts`: file content column, source-content candidate search, FTS incremental updates, page clamp 512, `filePattern` on `projectRelativePath`.
- Incremental rebuild-equivalence tests exist for selected language cases.

## Missing Tests

- Persist path when `absolutePaths` has no entry for a staged file (content omitted).
- Persist-time re-read after the file changed on disk between analysis and bulk write.
- Document hash versus decoded UTF-16 content.
- Source-file persist UTF-8 versus Pass 1 decoded content.
- Indexer-level assertion that source-content search after incremental edit returns matches from the newly persisted content (integration covers a clean index).

## Spec Dependency Chain

- Depends on: `code-graph:graph-store`, `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, `code-graph:sqlite-graph-store`, `core:config`, `core:spec-repository-port`, `core:list-workspaces`, `code-graph:document-model`, `core:get-spec-metadata`, `code-graph:resolve-symbol-reference`.
- Consumed by change spec: `code-graph:composition` (indexing populates searchable content).

Consistency with change specs:

- Merged graph-store requires persisted file content, source-content candidate query, and search-index rebuild after bulk commit. Indexer rebuilds those indexes. Compatible.
- Merged document-model still classifies textual non-adapter files as documents. Compatible.
- Merged `core:config` `{configPath}/graph` is the persistence root used by the store the indexer writes. Compatible.
- Merged composition still exposes indexing through the provider. Compatible.
- Dual-path `--file` matching in merged graph-store/composition/document-model depends on indexer-written `projectRelativePath`. Indexer still writes that field.

## Summary counts

- Requirements in spec: 39
- Change-relevant requirements audited: 10
- Implemented: 7
- Partial: 3 (content retain/re-read; document hash vs decode; source persist encoding)
- Missing: 0
- Discrepancies: 4 residual
- Missing tests: 5
- Change-spec contradictions: 0 runtime

---

# Spec: code-graph:traversal

## Requirements Summary

18 requirements. Search-change-relevant subset is small: traversal is a query-side consumer of the same symbol/file identities search uses.

1. **Impact / file impact** — `AffectedSymbol.filePath` is the workspace-prefixed file path; `affectedFiles` are unique file paths containing affected symbols.
2. **Filtered impact** — category eligibility uses file category; workspace filters use canonical workspace identities.
3. **Pure functions** — traversal reads `GraphStore` and does not mutate it.
4. **Shared relation vocabulary** — uses `SYMBOL_TRAVERSAL_RELATION_TYPES`.
5. **File-impact covering specs / logical coverage** — reverse coverage uses canonical file paths and logical symbol ids.

Search does not call traversal. The change must not replace canonical `filePath` with `projectRelativePath` in persisted relations or symbol identifiers (symbol-model).

## Implementation Status

| Requirement                    | Status                  | Evidence                                                                 |
| ------------------------------ | ----------------------- | ------------------------------------------------------------------------ |
| Canonical `filePath` in impact | Implemented             | `analyze-impact.ts` aggregates `sym.filePath` / `symbol.filePath`.       |
| Shared traversal relation set  | Implemented             | Spec and `relation-type.spec.ts` lock `SYMBOL_TRAVERSAL_RELATION_TYPES`. |
| Read-only store use            | Implemented             | Traversal services take `GraphStore` for reads.                          |
| Search independence            | Implemented             | `SearchCodeGraph` does not invoke traversal.                             |
| Coverage identities            | Implemented / untouched | Coverage queries still use canonical file paths and logical ids.         |

## Discrepancies

No change-introduced contradiction.

Residual note:

1. **Traversal tests often use unprefixed fixture paths (`user.ts`)**
   - Spec: `filePath` is workspace-prefixed.
   - Tests: unit fixtures omit the prefix.
   - Spec-wrong possibility: unit tests are allowed to use shortened identities.
   - Code-wrong possibility: none for production indexing, which prefixes paths.

## Test Coverage

- `traversal.spec.ts`, impact tests, `relation-type.spec.ts`.
- Search tests do not exercise traversal.

## Missing Tests

- No traversal regression test that search `--file` dual-path matching left persisted `filePath` canonical. Low risk because search does not write identities.

## Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:resolve-symbol-reference`.
- Consumed by change spec: `code-graph:composition` (traversal remains a facade contract).

Consistency with change specs:

- Merged composition still says traversal, impact, and selector normalization retain their existing facade contracts. Provider `search` changes do not alter traversal methods. Compatible.
- Merged graph-store still persists canonical file paths. Compatible.
- Dual-path `--file` is a search filter, not an impact selector rewrite. Compatible.

## Summary counts

- Requirements in spec: 18
- Change-relevant requirements audited: 5
- Implemented: 5
- Partial: 0
- Missing: 0
- Discrepancies: 0 change-introduced; 1 residual test-fixture note
- Missing tests: 1 residual
- Change-spec contradictions: 0

---

# Spec: code-graph:get-graph-health

## Requirements Summary

11 requirements. Change-relevant subset:

1. **Returns enriched graph health** — statistics plus `stale`, `currentRef`, `fingerprintMismatch`.
2. **Provider-owned availability** — rely on `provider.getStatistics()`; propagate busy/stale errors.
3. **Computes VCS staleness / fingerprint mismatch**.
4. **Accepts open provider** — MUST NOT open or close.
5. **Factory wires dependencies**.
6. **Content freshness, coverage completeness, integrity, aggregate projection, efficient scope assessment**.

Search CLI consumes this use case through `provider.getGraphHealth()` inside `warnGraphStale`. The change did not modify `GetGraphHealth`.

## Implementation Status

| Requirement                  | Status                  | Evidence                                                                                                                                 |
| ---------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Enriched health result       | Implemented             | `GetGraphHealth.execute` returns statistics plus stale/currentRef/fingerprintMismatch and coverage fields.                               |
| Provider-owned availability  | Implemented             | Use case calls `provider.getStatistics()`. Tests propagate `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE`.                                      |
| VCS staleness / fingerprint  | Implemented             | `isGraphStale` and `detectFingerprintMismatch`.                                                                                          |
| Open provider only           | Implemented             | Test `does not open or close the provider`.                                                                                              |
| Factory wiring               | Implemented             | `createCodeGraphProvider(SpecdConfig)` wires `createGetGraphHealth()`. Legacy factory without config returns `GRAPH_HEALTH_UNAVAILABLE`. |
| Coverage / content freshness | Implemented / untouched | Health sources not in the change diff. Live graph reports `complete-with-warnings` for 3 `file-too-large` files.                         |

## Discrepancies

No change-introduced contradiction.

Residual note:

1. **Legacy `createCodeGraphProvider({ storagePath })` has no GetGraphHealth wiring**
   - Spec: factory wires dependencies; `GetGraphHealth` is the host orchestration entry.
   - Code: `CodeGraphProviderImpl.getGraphHealth` returns unknown health with `GRAPH_HEALTH_UNAVAILABLE` when `graphHealth` is undefined.
   - Spec-wrong possibility: the primary SpecdConfig factory is the host path.
   - Code-wrong possibility: a standalone provider cannot supply the health snapshot search CLI expects.
   - CLI search uses the SpecdConfig factory. Not change-introduced.

## Test Coverage

- `get-graph-health.spec.ts` covers VCS stale/fresh/unknown, fingerprint mismatch, coverage warnings, busy/stale propagation, no open/close.
- CLI search tests cover busy/stale provider errors after open, not the health warning path.

## Missing Tests

- CLI `graph search` asserting `warnGraphStale` consumed `getGraphHealth` reason codes.

## Spec Dependency Chain

- Depends on: `code-graph:composition`, `code-graph:staleness-detection`, `core:config`, `core:list-workspaces`.
- Consumed by change specs: composition factory; CLI search warning path.

Consistency with change specs:

- Merged composition still lists `GetGraphHealth` as a host use case. Compatible.
- Merged `cli:graph-cli-context` `withProvider` still opens the provider before the search action, so health runs on an open provider. Compatible.
- Merged `core:config` `{configPath}/graph` does not change health computation. Compatible.

## Summary counts

- Requirements in spec: 11
- Change-relevant requirements audited: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0 change-introduced; 1 residual legacy-factory note
- Missing tests: 1 residual
- Change-spec contradictions: 0

---

# Spec: code-graph:index-project-graph

## Requirements Summary

5 requirements:

1. **Executes project indexing** — `IndexProjectGraph.execute` calls `provider.index()` with prepared options and returns `IndexResult` unchanged.
2. **Effective size limit resolution** — one place resolves `maxFileBytes` / `largeFilePaths`.
3. **Supports forced logical reindex** — forwards `force`; MUST NOT call `recreate()`.
4. **Accepts open provider and prepared inputs** — MUST NOT own storage lifecycle.
5. **Factory wires dependencies**.

This change does not modify indexing orchestration. Search depends on a completed index that persisted content and `projectRelativePath`.

## Implementation Status

| Requirement               | Status                  | Evidence                                                            |
| ------------------------- | ----------------------- | ------------------------------------------------------------------- |
| Executes project indexing | Implemented / untouched | `IndexProjectGraph.execute` forwards options to `provider.index()`. |
| Size limit resolution     | Implemented / untouched | Effective config helpers unchanged by this change.                  |
| Forced logical reindex    | Implemented             | Tests forward `force=true` and do not recreate.                     |
| Open provider only        | Implemented             | Test `Prepared provider lifecycle remains untouched`.               |
| Factory                   | Implemented             | `createIndexProjectGraph()`.                                        |

## Discrepancies

No change-introduced contradiction. No obvious regression.

## Test Coverage

- `index-project-graph.spec.ts`: force, progress, vcsRoot, configuredWorkspaces, lifecycle.
- `index-project-graph-integration.spec.ts`: forced rebuild, coverage reprojection, source-content search after index.

## Missing Tests

- None required by this change. Indexing sources were not modified.

## Spec Dependency Chain

- Depends on: `code-graph:composition`, `code-graph:indexer`, `code-graph:graph-store`, `core:config`.
- Consumed by change spec: `code-graph:composition` host use cases.

Consistency with change specs:

- Merged composition still exposes `IndexProjectGraph`. Compatible.
- Merged `core:config` graph directories do not change this use case’s inputs. Compatible.

## Summary counts

- Requirements in spec: 5
- Change-relevant requirements audited: 2
- Implemented: 5
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

# Spec: code-graph:get-spec-coverage

## Requirements Summary

3 requirements:

1. **Returns spec coverage snapshot** — `found`, `coveredFiles`, `coveredSymbols`, unique counts.
2. **Accepts open provider** — MUST NOT open or close.
3. **Factory wires dependencies**.

Search does not call this use case. Coverage identities remain canonical spec ids and file/symbol targets.

## Implementation Status

| Requirement       | Status                  | Evidence                                                                           |
| ----------------- | ----------------------- | ---------------------------------------------------------------------------------- |
| Coverage snapshot | Implemented / untouched | `GetSpecCoverage.execute` reads `getSpec`, `getCoveredFiles`, `getCoveredSymbols`. |
| Open provider     | Implemented             | Use case does not open/close.                                                      |
| Factory           | Implemented             | `createGetSpecCoverage()`.                                                         |

## Discrepancies

No change-introduced contradiction. No obvious regression.

## Test Coverage

- `get-spec-coverage.spec.ts`: found coverage with unique counts; absent spec returns empty.

## Missing Tests

- None required by this change.

## Spec Dependency Chain

- Depends on: `code-graph:composition`, `code-graph:symbol-model`.
- Consumed by: `code-graph:get-change-spec-coverage`; composition host use cases.

Consistency with change specs:

- Merged composition still lists `GetSpecCoverage`. Compatible.
- Dual-path search filters do not change coverage relation targets. Compatible.

## Summary counts

- Requirements in spec: 3
- Change-relevant requirements audited: 1
- Implemented: 3
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

# Spec: code-graph:get-change-spec-coverage

## Requirements Summary

5 requirements:

1. **Returns change-level coverage** — one `GetSpecCoverageResult` per `specId` in manifest declaration order.
2. **Resolves change by name** — missing change throws `ChangeNotFoundError`.
3. **Delegates per-spec coverage**.
4. **Accepts repository and provider** — MUST NOT open/close or mutate the change.
5. **Factory wires dependencies**.

Search does not call this use case.

## Implementation Status

| Requirement                 | Status                  | Evidence                                                                                                              |
| --------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Change-level coverage       | Implemented / untouched | `GetChangeSpecCoverage.execute` maps `change.specIds` through `GetSpecCoverage`. `Promise.all` preserves input order. |
| Missing change              | Implemented             | Throws `ChangeNotFoundError`.                                                                                         |
| Delegation                  | Implemented             | Delegates to `GetSpecCoverage.execute`.                                                                               |
| Open provider / no mutation | Implemented             | No lifecycle or change writes.                                                                                        |
| Factory                     | Implemented             | `createGetChangeSpecCoverage(getSpecCoverage)`.                                                                       |

## Discrepancies

No change-introduced contradiction. No obvious regression.

## Test Coverage

- `get-change-spec-coverage.spec.ts`: coverage in manifest order; missing change throws.

## Missing Tests

- None required by this change.

## Spec Dependency Chain

- Depends on: `code-graph:get-spec-coverage`, `code-graph:composition`, `core:change-repository-port`.
- Consumed by change spec: `code-graph:composition` host use cases.

Consistency with change specs:

- Merged composition still lists `GetChangeSpecCoverage`. Compatible.

## Summary counts

- Requirements in spec: 5
- Change-relevant requirements audited: 1
- Implemented: 5
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

# Spec: code-graph:isolated-index-worker

## Requirements Summary

16 requirements. Change-relevant subset:

1. **High-level isolated execution API** — `runIsolatedGraphIndex` takes a graph storage root used to derive the shared index lock.
2. **Encapsulated index lock ownership** — acquire lock for the supplied storage root before forking.
3. **Process isolation / IPC / typed failures / cleanup**.

The change aligned `core:config` wording to `{configPath}/graph` and did not move the database. Isolated indexing still receives `storageRoot: context.config.configPath`. Lock path is `{storageRoot}/graph/index.lock`.

## Implementation Status

| Requirement                   | Status                  | Evidence                                                                                                                      |
| ----------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Isolated API + storage root   | Implemented / untouched | `runIsolatedGraphIndex` forwards `storageRoot`. CLI `index-graph.ts` passes `context.config.configPath`.                      |
| Lock from storage root        | Implemented             | Supervisor acquires `acquireGraphIndexLockLeaseByStoragePath(storageRoot)`. Lock helper joins `storagePath/graph/index.lock`. |
| Remaining worker requirements | Implemented / untouched | Supervisor, protocol, and dist tests exist under `test/infrastructure/isolated-index-worker/`.                                |

## Discrepancies

No change-introduced contradiction.

Residual note:

1. **Isolated-worker spec names “graph storage root”; composition/config now say storage is derived from `configPath`, and SQLite opens `{storagePath}/graph`**
   - Spec: input contains “the graph storage root used to derive the shared index lock”.
   - Code: CLI passes `configPath` as `storageRoot`. Lock and SQLite both append `/graph`.
   - Spec-wrong possibility: “storage root” means the parent of `graph/`, which is `configPath`.
   - Code-wrong possibility: a caller that passed `{configPath}/graph` as `storageRoot` would lock `{configPath}/graph/graph/index.lock`.
   - Change docs now show `.specd/config/graph` as the on-disk graph directory. Compatible if hosts keep passing `configPath`.

## Test Coverage

- `supervisor.spec.ts`, `protocol.spec.ts`, `dist.spec.ts`, `classify-failure.spec.ts`, `child.activity.spec.ts`, `output-tail.spec.ts`.
- SQLite store test asserts `graph/index.lock` survives recreate.

## Missing Tests

- No isolated-worker test that CLI `storageRoot` is `configPath` rather than `{configPath}/graph`. Residual host-contract gap, not introduced by this change.

## Spec Dependency Chain

- Depends on: `code-graph:sqlite-graph-store`.
- Consumed by change spec: `code-graph:composition` (isolated indexing public API).

Consistency with change specs:

- Merged composition still exports `runIsolatedGraphIndex`. Compatible.
- Merged `core:config` `{configPath}/graph` matches lock and SQLite layout when `storageRoot` is `configPath`. Compatible.
- Staleness lock example `.specd/config/graph/index.lock` matches. Compatible.

## Summary counts

- Requirements in spec: 16
- Change-relevant requirements audited: 3
- Implemented: 16
- Partial: 0
- Missing: 0
- Discrepancies: 0 change-introduced; 1 residual storage-root naming note
- Missing tests: 1 residual
- Change-spec contradictions: 0

---

# Batch totals

| Spec                                |    Reqs | Implemented | Partial | Missing | Discrepancies | Missing tests | Change-spec contradictions |
| ----------------------------------- | ------: | ----------: | ------: | ------: | ------------: | ------------: | -------------------------: |
| code-graph:resolve-symbol-reference |      11 |          11 |       0 |       0 |    2 residual |             2 |                          0 |
| code-graph:symbol-model             |      24 |          24 |       0 |       0 |             4 |             3 |    0 runtime; 1 vocabulary |
| code-graph:staleness-detection      |      17 |          17 |       0 |       0 |    3 residual |             2 |                          0 |
| code-graph:indexer                  |      39 |          36 |       3 |       0 |    4 residual |             5 |                  0 runtime |
| code-graph:traversal                |      18 |          18 |       0 |       0 |    1 residual |             1 |                          0 |
| code-graph:get-graph-health         |      11 |          11 |       0 |       0 |    1 residual |             1 |                          0 |
| code-graph:index-project-graph      |       5 |           5 |       0 |       0 |             0 |             0 |                          0 |
| code-graph:get-spec-coverage        |       3 |           3 |       0 |       0 |             0 |             0 |                          0 |
| code-graph:get-change-spec-coverage |       5 |           5 |       0 |       0 |             0 |             0 |                          0 |
| code-graph:isolated-index-worker    |      16 |          16 |       0 |       0 |    1 residual |             1 |                          0 |
| **Total**                           | **149** |     **146** |   **3** |   **0** |        **16** |        **15** |              **0 runtime** |

Change-caused findings against these dependency specs: none observed.

Highest-signal residual items for reviewers:

1. Symbol-model File node omits `content`/`category` that graph-store and search require.
2. Factory defaults can persist `path` as `projectRelativePath` when the field is omitted; production indexer supplies the real path.
3. Indexer persist re-reads disk and can omit or drift file content that search later verifies.
4. Resolver file anchors remain exact canonical paths; search `--file` now also matches `projectRelativePath`. Those are different operations.
5. CLI `graph search` still lacks a test that a VCS-stale graph warns and still returns results.

---

# Verbatim partial: `_partial-cli-sdk-deps.md`

# Partial audit: depth-1 CLI/SDK/core dependency specs

- Change: `graph-search-file-source-perf`
- Mode: change audit of **direct dependencies (depth 1)**, not the change specs themselves
- Graph: treated as current; no reindex
- Assigned specs loaded with `node packages/cli/dist/index.js specs show <specId> --format toon`
- Change specs loaded with `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format toon`
- Change specs consulted for contradictions: `cli:graph-search`, `sdk:run-graph-search`, `cli:graph-cli-context`, `cli:entrypoint` (`no-op`), `core:config`
- Neither spec nor code is treated as automatically correct. Each discrepancy lists both interpretations.

Assigned specs in this batch:

1. `sdk:host-context`
2. `sdk:with-open-graph-provider`
3. `sdk:composition`
4. `cli:host-context`
5. `core:vcs-adapter-port`
6. `core:spec-id-format`

Audit focus applied: CLI graph-search host/provider wiring, structured errors, SDK graph-search projection (`projectRelativePath` on surfaces), `configPath` / graph storage, change-spec consistency, and tests for requirements the change could have disturbed.

---

# Spec: sdk:host-context

## Requirements Summary

1. **SdkHostContext shape** — readonly `{ kernel, createGraphProvider }`. No duplicate `SpecdConfig` on the context. Config reads go through `kernel.project.getConfig.execute()`. `createGraphProvider` is synchronous and returns a fresh `CodeGraphProvider` on every call.
2. **createSdkContext** — `createSdkContext(config, options?)` awaits `createKernel(config, options?.kernel)` and returns `{ kernel, createGraphProvider: () => createCodeGraphProvider(config, options?.graph) }`. Factory closes over the same `config` instance. Omitted `options.graph` preserves default code-graph composition. `SdkContextOptions` is SDK-owned (`kernel?`, `graph?`).
3. **openSpecdHost** — reject mixed `configPath` + `startDir`; load via `createDefaultConfigLoader` (forced `configPath`, discovery `startDir`, else `process.cwd()`); await `createSdkContext`; return `{ config, configFilePath, ...ctx }` with warnings remaining on `config.warnings`. Optional `allowBootstrapFallback` (default false) may synthesize a graph-capable config from the VCS root when discovery finds no config; must not fall back for explicit `configPath`; must preserve the normal error when no VCS root exists.
4. **Config mutation boundary** — host bootstrap must not write config files. `initProject` / `addPlugin` / `removePlugin` stay on `createConfigWriter()`.

## Implementation Status

**partial** (core SDK implementation matches; CLI graph-search wiring reuses the shape with extra host construction)

Evidence:

- `SdkHostContext` is `{ kernel, createGraphProvider }` in `packages/sdk/src/composition/host-context.ts` (lines 20–25). No `config` field.
- `createSdkContext` awaits `createKernel(config, options?.kernel)` and closes `createGraphProvider` over the same `config` and `options?.graph` (lines 76–85).
- `openSpecdHost` rejects mixed inputs with a generic `Error` before loader creation (lines 101–103), maps forced/discovery modes (lines 106–112), returns `configFilePath` from `loader.resolvePath()` (lines 115–116, 131–135), and keeps warnings on `config`.
- Bootstrap fallback: only when `configPath` is absent, `allowBootstrapFallback === true`, and the load error is `ConfigNotFoundError`; then `createVcsAdapter(startDir)` + `rootDir()` + `createBootstrapGraphConfig` (lines 117–128).
- Host context has no write methods. CLI writers live on `createConfigWriter()` (`packages/cli/src/commands/project/init.ts`, plugin install/uninstall).
- Graph search reads config through the kernel: `runGraphSearch` does `ctx.kernel.project.getConfig.execute()` (`packages/sdk/src/orchestration/run-graph-search.ts` line 217).
- CLI graph search builds a second `SdkHostContext` via `createGraphHostContext` (`packages/cli/src/commands/graph/search.ts` lines 287–319; `packages/cli/src/commands/graph/host-context.ts` lines 20–26). With a resolved kernel it returns `{ kernel, createGraphProvider: () => createCodeGraphProvider(config) }` without calling `createSdkContext`. Without a kernel it calls `createSdkContext(config, { kernel: buildCliKernelOptions() })`.
- `withProvider` independently builds another host context (`packages/cli/src/commands/graph/with-provider.ts` lines 35–39) to open the provider that search then passes into `runGraphSearch`.
- Provider storage: `createCodeGraphProvider(SpecdConfig)` uses `config.configPath` as `storagePath` (`packages/code-graph/src/composition/create-code-graph-provider.ts` lines 45–59). SQLite then uses `join(storagePath, 'graph')` (`packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` lines 432–433). Bootstrap synthetic config sets `configPath` to `<projectRoot>/.specd/config` (`packages/code-graph/src/application/services/bootstrap-graph-config.ts` lines 20–23). This matches merged `core:config` `{configPath}/graph`.

## Discrepancies

### D1. CLI graph search constructs `SdkHostContext` outside `createSdkContext` when a kernel already exists

- **Spec interpretation:** `sdk:host-context` defines `createSdkContext` as the factory that binds kernel and provider factory to one config. Config reads must go through the kernel. The context must not store a duplicate config.
- **Code interpretation:** `createGraphHostContext` reuses the already-resolved kernel and closes `createGraphProvider` over the CLI-held `config` object (`host-context.ts` lines 24–25). `runGraphSearch` then reads config from `kernel.project.getConfig.execute()`, not from that closed-over object.
- **Why it matters for this change:** search now depends on kernel config for surface/`projectRelativePath` projection. If the CLI `config` and `kernel.project.getConfig` ever diverged, provider storage (`config.configPath`) and projection (`kernel` config) could disagree.
- **Evidence they currently match in search:** `resolveGraphCliContext` returns the same `config`/`kernel` pair from `resolveCliContext` in configured mode; search passes both into `createGraphHostContext` and `withProvider`.
- **Possible spec drift:** the spec could allow hosts to assemble `SdkHostContext` as long as the shape and same-config binding hold.
- **Possible implementation bug:** graph search could call `createSdkContext` / `openSpecdHost` instead of hand-building the context, or `createGraphProvider` could read config from the kernel.

### D2. Graph search opens the provider on one host context and searches on another

- **Spec interpretation:** one host context owns kernel + provider factory for a bootstrap. `sdk:run-graph-search` allows a caller-owned open provider.
- **Code interpretation:** `withProvider` creates context A and opens a provider; the search callback creates context B and calls `runGraphSearch(B, { provider })`. In bootstrap mode (`kernel === null`) this constructs two kernels (`with-provider.ts` + `search.ts` line 300).
- **Possible spec drift:** change spec `cli:graph-cli-context` requires `withProvider` to build `SdkHostContext`; `cli:graph-search` requires delegation to `runGraphSearch`. Neither forbids two contexts if the provider is caller-owned.
- **Possible implementation bug:** bootstrap search may project paths with a second kernel/config snapshot. Configured mode reuses the same kernel, so projection still uses the resolved kernel config.

### D3. Mixed `configPath`/`startDir` rejection is a generic `Error`

- **Spec interpretation:** `openSpecdHost` SHALL reject mixed inputs. The spec does not require a `SpecdError` subclass.
- **Code interpretation:** `throw new Error('openSpecdHost accepts either configPath or startDir, but never both')`.
- **CLI impact:** graph search never calls `openSpecdHost` with both fields; it uses `resolveGraphCliContext`. Structured CLI errors for mixed `--config`/`--path` are handled in the CLI (`search.ts` lines 244–246, `resolve-graph-cli-context.ts` lines 39–41).
- **Possible spec drift:** SDK host-context could stay untyped for this programmer error.
- **Possible implementation bug:** if a host forwarded mixed inputs, CLI `handleError` would treat this as a generic system error (exit 3, no structured stdout) because it is not `SpecdError`-like (`packages/cli/src/handle-error.ts` lines 188–241).

### D4. Change spec `core:config` graph storage vs host provider factory

- **Change spec:** merged `core:config` now names `{configPath}/graph` as the graph persistence root (delta from `{specdPath}/graph`).
- **Code:** provider factory uses `config.configPath` as storage root; SQLite joins `graph/`. Bootstrap config sets `configPath` to `.specd/config`.
- **Consistency:** host-context’s `createGraphProvider(config)` is compatible with the merged storage rule. No contradiction with `sdk:host-context`.
- **Residual risk:** any leftover `{specdPath}/graph` consumer would miss the store. This batch did not find such a consumer on the search open path.

## Test Coverage

| Requirement                                                                          | Tests                                                                                              | Notes                                                                                                                    |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| SdkHostContext shape                                                                 | `packages/sdk/test/composition/host-context.spec.ts`                                               | Checks `kernel` and `createGraphProvider`. Does not assert absence of a top-level `config` on `createSdkContext` result. |
| createSdkContext same config / fresh providers / graph options                       | same file, lines 46–68                                                                             | Covers verify scenarios for same config and new instances.                                                               |
| createSdkContext awaits kernel                                                       | implicit via `async` tests                                                                         | No dedicated “must await” assertion.                                                                                     |
| openSpecdHost discovery / startDir / forced path / mixed inputs / options / warnings | same file, lines 71–153                                                                            | Matches most verify scenarios.                                                                                           |
| allowBootstrapFallback synthesizes host                                              | same file, lines 155–177                                                                           | Happy path only.                                                                                                         |
| Config mutation boundary                                                             | none dedicated                                                                                     | Implementation inspection only.                                                                                          |
| Graph search uses kernel config                                                      | `packages/sdk/test/orchestration/run-graph-search.spec.ts` `createSearchHost` supplies `getConfig` | Projection tests assume kernel config is present.                                                                        |
| CLI `createGraphHostContext`                                                         | no dedicated test file                                                                             | Graph-search tests mock `withProvider` but still call real `createGraphHostContext` + `runGraphSearch`.                  |

## Missing Tests

- `createSdkContext` result has no top-level `config` field.
- `openSpecdHost({ configPath, allowBootstrapFallback: true })` never synthesizes a fallback when the explicit file fails.
- `openSpecdHost({ allowBootstrapFallback: true })` when discovery fails and `rootDir()` throws (no VCS).
- `configFilePath` is `null` when the loader cannot locate a file outside fallback.
- Host context type/runtime object has no `initProject` / `addPlugin` / `removePlugin`.
- CLI `createGraphHostContext` reuses the resolved kernel and does not create a second configured kernel.
- Bootstrap graph search does not create two kernels / two configs (or documents that it does).
- Graph search `--format json` host-context construction failure through the real `withProvider` path (current search tests mock `withProvider`).

## Spec Dependency Chain

- `sdk:composition` — package placement and export surface
- `core:kernel` — `Kernel` / `createKernel`
- `core:composition` — `createDefaultConfigLoader`
- `code-graph:composition` — `CodeGraphCompositionOptions` / `createCodeGraphProvider`

Change specs that consume this dependency:

- `sdk:run-graph-search` depends on `sdk:host-context` and reads config via `ctx.kernel.project.getConfig.execute()` — consistent with this spec.
- `cli:graph-cli-context` builds `SdkHostContext` for `withProvider` — consistent with the shape, with the CLI-side assembly noted in D1/D2.

## Summary counts

- Requirements: 4
- Implemented: 3
- Partial: 1 (`openSpecdHost` / CLI host assembly around graph search)
- Missing: 0
- Discrepancies: 4
- Missing-test items: 8

---

# Spec: sdk:with-open-graph-provider

## Requirements Summary

1. **withOpenGraphProvider signature** — create provider, optional `beforeOpen`, parameterless `open()`, run callback, close, then `afterClose`. Optional `recoverOpenFailure(error, provider)`: after initial open failure, close first, then callback; if true, retry `open()` exactly once; false preserves the original error; no second recovery on retry failure.
2. **Error propagation** — callback throw still attempts close without masking the original error. Initial open failure closes before optional recovery. Recovery/retry failure is terminal; `afterClose` still runs. No implicit retry, no swallowed non-recoverable errors, no `process.exit()`.
3. **No process exit side effects** — SDK helper must not call `process.exit()`.
4. **Optional beforeOpen hook** — `beforeOpen` after creation and before `open()`; `afterClose` after close attempt on success, callback throw, or open failure after `beforeOpen`. Hooks must not change the provider contract.

## Implementation Status

**implemented**

Evidence:

- `packages/sdk/src/composition/with-open-graph-provider.ts` implements create → `beforeOpen` → `open()` → `fn` → `close` → `afterClose` (lines 22–103).
- Recovery path: `closeBeforeRecovery()` then `recoverOpenFailure`; retry `open()` once; declined recovery rethrows the original open error (lines 67–92).
- Callback errors call `close(true)` so close failures do not mask the callback error (lines 97–100).
- No `process.exit` in the helper.
- CLI `withProvider` delegates to `withOpenGraphProvider` and routes failures through `handleError` (`with-provider.ts` lines 35–42).
- Graph search: `withProvider` opens the provider; `runGraphSearch` receives that open provider and therefore does **not** call `withOpenGraphProvider` again (`run-graph-search.ts` lines 587–591). When `input.provider` is omitted, `runGraphSearch` uses `withOpenGraphProvider`.

## Discrepancies

### D1. Graph search bypasses the SDK helper for lifecycle because the CLI already opened the provider

- **Spec interpretation:** `sdk:with-open-graph-provider` is the shared open/close helper. `sdk:run-graph-search` (change spec) says: omit provider → transient `withOpenGraphProvider`; supplied provider → query it directly and do not close it.
- **Code interpretation:** CLI search always supplies the `withProvider`-opened instance, so search itself does not open/close. Lifecycle remains on the CLI/`withProvider` path.
- **Consistency:** this matches the change spec and does not violate this helper spec. The helper remains the CLI’s open/close mechanism via `withProvider`.

### D2. `withProvider` reports host-context construction failures through `handleError`

- **Change spec `cli:graph-cli-context`:** fatal reporting before provider open includes SDK host-context construction failures; JSON/TOON must emit structured errors.
- **Code:** `withProvider` wraps `createGraphHostContext` and `withOpenGraphProvider` in try/catch → `handleError` (`with-provider.ts` lines 35–42).
- **Structured-output caveat:** `handleError` emits structured stdout only for `SpecdError`-like errors. A generic `Error` from kernel construction becomes `fatal:` on stderr, exit 3, with no JSON/TOON stdout (`handle-error.ts` lines 236–241).
- **Test evidence:** `packages/cli/test/commands/graph-cli-context.spec.ts` lines 51–74 mocks `createSdkContext` rejection with a `specd: true` object, so it proves structured output for typed failures, not for generic construction errors.
- **Possible spec drift:** change verify scenario may assume construction failures are typed.
- **Possible implementation bug:** untyped host-context failures would not satisfy structured JSON/TOON output.

### D3. Recovery close failure skips the recovery callback

- **Spec interpretation:** after initial open failure, the helper MUST first attempt `provider.close()`, then invoke `recoverOpenFailure`.
- **Code interpretation:** if `closeBeforeRecovery()` returns false, recovery is skipped and `close(true)` runs again (`with-open-graph-provider.ts` lines 68–70).
- **Possible spec drift:** “attempt close” could allow skipping recovery when close fails.
- **Possible implementation bug:** a close failure during recovery prep never gives the host a chance to repair.

## Test Coverage

`packages/sdk/test/composition/with-open-graph-provider.spec.ts` covers:

- open before callback, close after success
- `afterClose` ordering and once-only behaviour
- callback error preserved when close fails
- `beforeOpen` ordering
- open failure cleanup with and without `beforeOpen`, including `afterClose`
- recover + single retry
- declined recovery preserves original error
- recovery throw and retry-open failure remain terminal; `afterClose` after final cleanup
- no `process.exit`

CLI: `graph-cli-context.spec.ts` covers `withProvider` delegation and structured JSON for a typed host-context construction failure. Graph-search tests cover provider-open / `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` exit 3, but mock `withProvider`.

## Missing Tests

- Declined recovery still runs `afterClose`.
- Recovery skipped when the pre-recovery close fails.
- Real (unmocked) graph-search `withProvider` path for host-context construction failure with `--format json|toon`.
- Generic (non-`SpecdError`) host-context construction failure structured output.

## Spec Dependency Chain

- `sdk:host-context` — `SdkHostContext` and `createGraphProvider`
- `code-graph:composition` — `CodeGraphProvider` lifecycle

Change specs:

- `sdk:run-graph-search` uses this helper only when the caller does not supply a provider — consistent.
- `cli:graph-cli-context` requires `withProvider` to delegate here — implemented.

## Summary counts

- Requirements: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 3
- Missing-test items: 4

---

# Spec: sdk:composition

## Requirements Summary

1. **Package identity and dependencies** — `@specd/sdk` at `packages/sdk/`; runtime deps limited to `@specd/core` and `@specd/code-graph`.
2. **Layer structure** — may contain `composition/`, `orchestration/`, `presentation/`, `shared/`, narrow `domain/`. No public `shared/` subpath. Root publishes `dist` from `src/index.ts`.
3. **Public barrel exports** — curated explicit exports; no `export * from '@specd/core'`; no infrastructure adapters. Listed composition/orchestration/presentation/core/code-graph symbols. Must not restore removed metadata mutation APIs.
4. **Public barrel exports for host adapters** — isolated worker, health, result types, fingerprint helpers, `normalizeFileSelectorPath`, `createBootstrapGraphConfig`, etc. Must not export lock/IPC internals. Hosts import from SDK.
5. **Import policy** — CLI/MCP depend on `@specd/sdk` only among platform packages. Core-only packages may import core. Custom storage may use ports/extensions.
6. **Version constant** — `SDK_VERSION` matches `package.json`.
7. **Implementation review public orchestration** — export `buildImplementationReview` and related types.

## Implementation Status

**partial**

Evidence:

- `packages/sdk/package.json` runtime deps are only `@specd/core` and `@specd/code-graph`. Exports `.`, `./ports`, `./extensions`.
- Source tree has `composition/`, `orchestration/`, `presentation/`, `shared/`, `domain/errors/`. No `infrastructure/`.
- `src/index.ts` uses explicit exports; barrel test asserts no `export * from '@specd/core'`.
- `runGraphSearch` and projection types are exported (`index.ts` lines 17–49). CLI graph search imports `runGraphSearch` from `@specd/sdk` (`search.ts` lines 2–8).
- CLI `package.json` lists `@specd/sdk` and not `@specd/core` / `@specd/code-graph`. CLI source imports of those packages were not found.
- `SDK_VERSION` is read from package.json (`index.ts` line 199).
- `createBootstrapGraphConfig` is re-exported (line 90). `normalizeFileSelectorPath` is **not** present in `packages/sdk/src`.
- Lock helpers are absent from the barrel (barrel test).

## Discrepancies

### D1. `sdk:composition` public barrel list omits `runGraphSearch`

- **Spec interpretation:** `src/index.ts` SHALL export the listed orchestration symbols: `buildProjectStatusSnapshot`, `runIndexProjectGraph`, and their types. `runGraphSearch` is not named.
- **Code interpretation:** the barrel exports `runGraphSearch` and its result types; CLI graph search depends on that export. Barrel tests assert `runGraphSearch` is a function.
- **Change consistency:** `cli:graph-search` requires delegation to `sdk:run-graph-search`. That only works if the SDK barrel exports `runGraphSearch`.
- **Possible spec drift:** composition spec is stale relative to existing graph orchestration exports (`runGraphSearch`, `runGraphHotspots`, `runGraphImpact`, `runGraphWhy`, `toProjectRelativePath`).
- **Possible implementation issue:** exporting extra symbols is allowed if the list is a minimum, but the spec says `src/index.ts` SHALL export explicitly the listed set. Extra curated exports are common; the missing listing is still a spec/code mismatch.

### D2. Spec requires `normalizeFileSelectorPath` on the SDK barrel; implementation does not export it

- **Spec interpretation:** host-adapter exports SHALL include `normalizeFileSelectorPath` and `createBootstrapGraphConfig`. Hosts MUST import curated symbols from `@specd/sdk`.
- **Code interpretation:** `createBootstrapGraphConfig` is exported. `normalizeFileSelectorPath` exists in code-graph (`resolve-graph-selector.ts`) and is not re-exported by SDK. No SDK test mentions it.
- **Change relevance:** graph search `--file` selectors are forwarded to Code Graph through `runGraphSearch`; CLI does not call `normalizeFileSelectorPath` directly. The missing export is a standing composition gap, not introduced by this change’s search path.
- **Possible spec drift:** hosts may be expected to use higher-level search/impact APIs instead.
- **Possible implementation bug:** composition spec is unmet.

### D3. File/document `projectRelativePath` is copied from the store, not recomputed in SDK projection

- **Change spec `sdk:run-graph-search`:** project canonical graph locations to `projectRelativePath` using project configuration from the kernel.
- **Code:** symbol surfaces/hits/declarations use `toProjectRelativePath(config, …)` or stored hit/declaration paths. File and document results assign `item.file.projectRelativePath` / `item.document.projectRelativePath` directly (`run-graph-search.ts` lines 374–377, 405–408) with no config fallback.
- **Host-context interaction:** kernel config is still loaded, but file/document projection does not use it.
- **Possible spec drift:** indexed `projectRelativePath` is already project-relative, so copying is sufficient.
- **Possible implementation bug:** if the store field is empty or stale, SDK search would not repair it from config, unlike symbol surfaces.

This is primarily a change-spec vs code issue, recorded here because this batch was asked to check SDK graph-search projection against host/composition wiring.

## Test Coverage

- `packages/sdk/test/barrel.spec.ts` — version, bootstrap/orchestration exports including `runGraphSearch`, core re-exports, worker/lock exclusion, ports/extensions, no infrastructure classes.
- `packages/sdk/test/orchestration/run-graph-search.spec.ts` — projection of `projectRelativePath` on logical target, declarations, public bindings, hits, files, documents; no `configRelativePath`.
- CLI `graph-search.spec.ts` — detailed JSON includes `matchedPublicBindings[].projectRelativePath` and hit/file `projectRelativePath`.
- No test asserts CLI `package.json` SDK-only platform dependency (inspection only).
- No test asserts `normalizeFileSelectorPath` SDK export.

## Missing Tests

- SDK barrel exports `normalizeFileSelectorPath` (currently would fail).
- Composition spec vs actual graph orchestration export list.
- CLI/MCP package.json platform-dependency boundary as an automated test.
- File/document projection fallback when store `projectRelativePath` is missing.
- CLI detailed JSON asserts `logicalTarget.projectRelativePath` (current detailed JSON test checks bindings and hits, not the logical-target field).

## Spec Dependency Chain

- `default:_global/architecture`
- `core:composition`
- `code-graph:composition`
- `cli:host-context`
- `sdk:context-markdown`
- `sdk:build-implementation-review`
- `code-graph:isolated-index-worker`

Change specs: `cli:graph-cli-context` requires graph commands to import platform symbols from `@specd/sdk` — CLI search does. `sdk:run-graph-search` is the orchestration the CLI imports; composition spec lag is D1.

## Summary counts

- Requirements: 7
- Implemented: 5
- Partial: 2 (public barrel completeness; host-adapter export `normalizeFileSelectorPath`)
- Missing: 0
- Discrepancies: 3
- Missing-test items: 5

---

# Spec: cli:host-context

## Requirements Summary

1. **resolveCliContext delegates to openSpecdHost** — in `packages/cli/src/helpers/cli-context.ts`, call `openSpecdHost` with optional `configPath` and CLI kernel options (argv verbosity, console destination, optional `onLog`). Return `{ config, configFilePath, kernel }`. Warnings come from `config.warnings`, emitted at most once, not from a top-level host `warnings` field.
2. **CLI kernel options preservation** — verbosity log levels, TTY-aware console format, optional `onLog` stay in CLI and pass through `openSpecdHost`.
3. **Host bootstrap entry point** — CLI handlers/helpers (except tests) obtain host context through `resolveCliContext` or `openSpecdHost`.
4. **CLI package runtime dependencies** — `@specd/sdk` is the sole direct specd platform dependency. Core/code-graph symbols used by CLI must be imported from SDK re-exports.

## Implementation Status

**partial**

Evidence:

- `resolveCliContext` calls `openSpecdHost` with optional `configPath` and `options.kernel` from `buildCliKernelOptions` (`cli-context.ts` lines 89–109). Returns `{ config, configFilePath, kernel }`.
- Warnings read from `host.config.warnings` and printed once each (lines 100–104).
- `buildCliKernelOptions` maps `-v`/`-vv`/`--verbose` to debug/trace, TTY pretty vs json, optional callback destination (lines 49–75).
- Graph search configured mode: `resolveGraphCliContext` → `resolveCliContext` (`resolve-graph-cli-context.ts` lines 47–69). Explicit `--config` and discovered config both go through `resolveCliContext`.
- Graph search bootstrap (`--path` or no config): `createBootstrapContext` uses `createVcsAdapter` + `createBootstrapGraphConfig` and does **not** call `resolveCliContext` or `openSpecdHost` (lines 82–93). Kernel is `null`. Later `createGraphHostContext` calls `createSdkContext`.
- CLI source imports platform symbols from `@specd/sdk`. `packages/cli/package.json` has `@specd/sdk` and no `@specd/core` / `@specd/code-graph`.
- Graph search context failures: typed errors go to `handleError`; untyped errors become `cliError(..., exit 1)` (`search.ts` lines 276–285). `ConfigNotFoundError` is a `SpecdError` (`config-not-found-error.ts`), so missing config is structured. Bootstrap VCS failure is `CliValidationError` (`resolve-graph-cli-context.ts` lines 102–111).

## Discrepancies

### D1. Graph bootstrap does not use `resolveCliContext` or `openSpecdHost`

- **Spec interpretation:** CLI handlers and helpers (except tests) MUST obtain host context through `resolveCliContext` or `openSpecdHost` for steady-state bootstrap.
- **Code interpretation:** graph commands use `resolveGraphCliContext`. Configured mode delegates to `resolveCliContext`. Bootstrap mode synthesizes config locally and later uses `createSdkContext`.
- **Change spec `cli:graph-cli-context`:** configured mode MUST use `resolveCliContext` / `openSpecdHost`; bootstrap mode requires a VCS root and synthetic workspace. That change spec authorizes a graph-specific bootstrap path.
- **Possible spec drift:** `cli:host-context` is the steady-state configured bootstrap; graph bootstrap is a documented exception in `cli:graph-cli-context`.
- **Possible implementation bug:** graph bootstrap bypasses the host-context entry required by this spec.

### D2. `resolveCliContext` does not pass `startDir` or `allowBootstrapFallback`

- **Spec interpretation:** this spec only requires `configPath` and kernel options. Discovery defaults to cwd inside `openSpecdHost`.
- **Code interpretation:** matches this spec. Graph discovery uses `resolveConfigPath()` first, then `resolveCliContext()` without `configPath` (`resolve-graph-cli-context.ts` lines 59–69).
- **No contradiction** with `sdk:host-context` discovery-from-cwd.

### D3. Graph search structured errors vs generic host failures

- **Change/entrypoint expectation:** JSON/TOON errors are structured on stdout for typed errors.
- **Code:** search wraps untyped context errors as `CLI_ERROR` exit 1 via `cliError`, which does emit structured stdout for json/toon. `withProvider` uses `handleError`, which does **not** emit structured stdout for generic errors.
- **Possible spec drift:** host-context spec does not define error formatting; entrypoint/graph-cli-context do.
- **Possible implementation bug:** the same class of bootstrap failure can be exit 1 structured (search catch) or exit 3 unstructured (`withProvider`/`handleError`) depending on where it is thrown.

## Test Coverage

- `packages/cli/test/helpers/cli-context.spec.ts` — `-vv` → trace; warning emission once; return shape; empty warnings; node_modules paths.
- `packages/cli/test/commands/graph-cli-context.spec.ts` — configured `--config` and discovered config outside VCS call `resolveCliContext`; bootstrap uses VCS root; no-config outside VCS fails.
- `packages/cli/test/commands/graph-search.spec.ts` — passes `--config` / `--path` into `resolveGraphCliContext` (mocked). Does not exercise real `resolveCliContext`.
- No `onLog` test in `cli-context.spec.ts`.
- No automated package.json dependency-boundary test found.

## Missing Tests

- `resolveCliContext({ configPath })` forwards `configPath` to `openSpecdHost`.
- `resolveCliContext({ onLog })` wires the callback destination and receives kernel logs.
- Graph search end-to-end configured bootstrap through real `resolveCliContext` / `openSpecdHost` (current tests mock context resolution).
- Graph search `--format json` structured error for missing config / bootstrap validation.
- CLI package.json SDK-only platform dependency.

## Spec Dependency Chain

- `cli:entrypoint` — config discovery consumed by host bootstrap
- `sdk:host-context` — `openSpecdHost` / `SdkHostContext`
- `sdk:composition` — SDK boundary

Change specs: `cli:graph-cli-context` depends on this spec and is the graph-command specialization. `cli:graph-search` uses that shared graph context. `cli:entrypoint` preview is `no-op` for this change.

## Summary counts

- Requirements: 4
- Implemented: 3
- Partial: 1 (host bootstrap entry vs graph bootstrap)
- Missing: 0
- Discrepancies: 3
- Missing-test items: 5

---

# Spec: core:vcs-adapter-port

## Requirements Summary

1. **rootDir** — absolute repository root; throws if cwd is not in a VCS repo.
2. **branch** — current branch; detached/unknown returns `"HEAD"` (git) or equivalent; must not throw.
3. **isClean** — boolean working-tree cleanliness.
4. **ref** — short revision or `null`; must not encode dirty state; must not throw when VCS unavailable or no commits.
5. **refAt** — revision at/before ISO timestamp, or `null`; must not throw for no-data cases.
6. **show** — file content at revision, or `null`; must not throw for missing revision/path.
7. **modifiedFiles** — normalized repo-relative changed paths; empty array not `null`; backend failures reject.
8. **Abstract class base** — abstract class with protected `cwd`.
9. **Public port export** — `VcsAdapter` exported from `@specd/core` public API.
10. **Null fallback** — `NullVcsAdapter` contract (`rootDir` throws, `branch` `"none"`, `isClean` true, `ref`/`refAt`/`show` null, `modifiedFiles` `[]`, identity unknown/null).
11. **identity** — `VcsIdentity` with name/email/provider.
12. **static detect** — default returns `null`; subclasses override.
13. **Constraints** — async methods; `null` for no-data; implementations under `infrastructure/<vcs>/`.

## Implementation Status

**implemented** (no change-driven regression found on the search/host path)

Evidence:

- Port is an abstract class with protected `cwd` (`packages/core/src/application/ports/vcs-adapter.ts`).
- Public export: `packages/core/src/public.ts` line 55.
- `NullVcsAdapter` matches the documented contract (`packages/core/src/infrastructure/null/vcs-adapter.ts`).
- `GitVcsAdapter.rootDir()` returns a normalized absolute root (`git/vcs-adapter.ts` lines 42–44).
- `createVcsAdapter` probes providers and falls back to `NullVcsAdapter` (`composition/vcs-adapter.ts`).
- Host/search usage:
  - `openSpecdHost` fallback: `createVcsAdapter(startDir)` then `rootDir()` (`host-context.ts` lines 125–127).
  - Graph bootstrap: `createVcsAdapter` + `rootDir()`; failure becomes `CliValidationError` (`resolve-graph-cli-context.ts` lines 102–111).
  - Configured graph mode does **not** require VCS; `vcsRoot` is `null` (`resolve-graph-cli-context.ts` lines 54–56, 66–68), matching change spec `cli:graph-cli-context`.
- Code-graph provider still constructs `VcsRepositoryRootSource(createVcsAdapter)` (`create-code-graph-provider.ts` line 80).

This change’s specs do not alter the VCS port. `core:config` still depends on the adapter for discovery bounding.

## Discrepancies

### D1. `openSpecdHost` fallback calls `rootDir()` on whatever `createVcsAdapter` returns

- **Spec interpretation:** `rootDir()` throws when not in a repository. `createVcsAdapter` returns `NullVcsAdapter` rather than throwing when no VCS is detected.
- **Code interpretation:** fallback therefore surfaces `NullVcsAdapter`’s `"no VCS detected"` throw. Host-context requires preserving the normal error when no VCS root can be resolved.
- **Possible spec drift:** “normal error” means the VCS `rootDir` error, not `ConfigNotFoundError`.
- **Possible implementation bug:** callers expecting `ConfigNotFoundError` after failed discovery-with-fallback would see a VCS error instead. Graph CLI bootstrap wraps any `rootDir` failure as `CliValidationError`.

### D2. Configured graph commands set `vcsRoot: null` without calling the adapter

- **Change spec:** configured mode must not require a VCS repository; VCS root may be absent.
- **Port spec:** does not require every command to call `rootDir()`.
- **Consistency:** no contradiction. Provider health may later observe unavailable VCS data.

No evidence this change modified VCS adapters.

## Test Coverage

- `packages/core/test/infrastructure/null/vcs-adapter.spec.ts` — `rootDir`, `branch`, `isClean`, `ref`, `show`, `identity`. **Missing `refAt` and `modifiedFiles`.**
- `packages/core/test/infrastructure/git/vcs-adapter.spec.ts` — root caching/normalization and other git behaviours.
- hg/svn adapter tests exist.
- `packages/core/test/composition/vcs-adapter.spec.ts` — base `detect` returns null; git detection; external provider order.
- `graph-cli-context.spec.ts` — bootstrap uses VCS root; configured mode outside VCS does not call `createVcsAdapter`.
- `host-context.spec.ts` — fallback calls `createVcsAdapter` and `rootDir`.

## Missing Tests

- `NullVcsAdapter.refAt` returns `null`.
- `NullVcsAdapter.modifiedFiles` returns `[]`.
- `openSpecdHost` fallback when `rootDir()` throws.
- Public `@specd/core` import of `VcsAdapter` as a runtime value (export exists; no dedicated consumer test found in this pass).

## Spec Dependency Chain

- `default:_global/architecture`
- `core:vcs-adapter` — factory selecting the concrete implementation

Change specs: `core:config` depends on this port. Graph bootstrap in `cli:graph-cli-context` uses VCS root resolution. No change-spec text contradicts the port contract.

## Summary counts

- Requirements: 13
- Implemented: 13
- Partial: 0
- Missing: 0
- Discrepancies: 2 (usage/error-surface, not port breakage)
- Missing-test items: 4

---

# Spec: core:spec-id-format

## Requirements Summary

1. **Canonical format** — `workspace:capabilityPath`.
2. **Bare path shorthand** — no colon means `default` workspace at input boundaries; contextual bare paths need explicit `defaultWorkspace`.
3. **Unknown workspace rejection** — `WorkspaceNotFoundError` when a workspace set is supplied.
4. **Parsing rules** — `parseSpecId` steps; no slash workspace detection.
5. **Windows device names** — reserved capability segments rejected.
6. **Normalization** — boundary functions qualify bare paths.
7. **Workspace name rule** — `isValidWorkspaceName` / `^[a-z][a-z0-9-]+$`.
8. **Capability path segment rule** — shared segment validator.
9. **Syntax validation** — `InvalidSpecIdError`; reject empty, colon-edge, uppercase, backslash, etc.
10. **Single validator** — one domain `parseSpecId`, no I/O.
11. **Use cases validate and normalize** — adapters pass raw strings and do not qualify IDs for display.
12. **Patterns and schema references** — dedicated parsers, not `parseSpecId`.
13. **Persisted IDs fully qualified**.
14. **specDependsOn format** — fully qualified IDs in the change manifest.

## Implementation Status

**implemented** (no change-driven regression found)

Evidence:

- `parseSpecId` lives in `packages/core/src/domain/services/parse-spec-id.ts` and uses shared `isValidWorkspaceName` / `isValidCapabilitySegment`.
- `WorkspaceNotFoundError` application module re-exports the domain class (`application/errors/workspace-not-found-error.ts`).
- `ConfigLoader` uses `isValidWorkspaceName` (`config-loader.ts` line 391).
- CLI `project init` uses `isValidWorkspaceName` from `@specd/sdk` (`project/init.ts`).
- CLI source has no `parseSpecId` / qualify helper. SDK source except `core-reexports.ts` has no `parseSpecId`.
- Graph search prints `specId` from SDK/use-case results (`search.ts` lines 433–434; compact views keep `specId`). SDK search copies `item.spec.specId` (`run-graph-search.ts` lines 390–392).
- SDK `splitWorkspaceIdentity` splits graph paths on the first colon (`project-relative-path.ts` lines 32–37). That is graph-path grammar (`workspace:relPath`), not spec-ID parsing. Drive-letter paths are excluded.

Change specs:

- `core:config` still requires workspace names and prefixes to follow this spec; preview only changed graph storage path wording and a markdown emphasis character.
- `cli:graph-search` / `sdk:run-graph-search` keep `specId` on spec results and do not ask the CLI to qualify IDs.

## Discrepancies

### D1. Graph path splitting vs spec-ID parsing

- **Spec interpretation:** helpers that derive part of a persisted spec ID must use `parseSpecId`, not a raw colon split. Spec IDs and graph identities both use `workspace:…`.
- **Code interpretation:** search projection splits **file/surface** identities with `splitWorkspaceIdentity`, not spec IDs. Spec results keep the stored `specId`.
- **Possible spec drift:** graph identities are a different grammar (`code-graph:graph-path-identity`).
- **Possible implementation bug:** if a spec ID were ever passed through `splitWorkspaceIdentity`, it would not apply spec-ID validation. Current search code does not do that.

### D2. `--workspace` filter is not validated as a spec-ID workspace at the CLI

- **Spec interpretation:** adapters may reject malformed command lines for their own syntax, but must not replace use-case spec-ID validation. Workspace **names** in config must satisfy the workspace-name rule.
- **Code interpretation:** graph search forwards `opts.workspace` unchanged to `runGraphSearch` / provider search (`search.ts` line 310). No CLI `parseSpecId`.
- **Possible spec drift:** graph workspace filters are not spec IDs.
- **Possible implementation bug:** invalid workspace filter strings are not rejected with `InvalidSpecIdError`. That may be correct if the filter is a graph workspace name checked elsewhere.

No contradiction found between this spec and the change specs.

## Test Coverage

- `packages/core/test/domain/services/parse-spec-id.spec.ts` — nested IDs, bare paths, defaultWorkspace, invalid inputs, workspace iterables, unknown workspace, instanceof across import paths.
- Broader core tests exist for patterns, locks, and metadata (not re-audited exhaustively here; change did not touch those modules).
- Graph search tests assert spec rows keep `specId` (e.g. compact otherMatches label `core:change`; SDK test expects `core:auth`).
- CLI source inspection: no spec-ID helper.

## Missing Tests

- Graph search `--workspace` with an invalid workspace name (whatever the intended error is).
- Explicit assertion that CLI search display prints result `specId` and does not qualify it.
- Guard that `splitWorkspaceIdentity` is not used on spec IDs (inspection-level today).

## Spec Dependency Chain

- `core:change`
- `core:change-manifest`
- `core:spec-metadata`
- `core:compile-context`
- `core:workspace`

Change specs: `core:config` depends on this spec for workspace names, prefixes, and `parseSpecPattern`. Search change specs consume `specId` as an already-qualified result field.

## Summary counts

- Requirements: 14
- Implemented: 14
- Partial: 0
- Missing: 0
- Discrepancies: 2 (boundary/usage, not parser breakage)
- Missing-test items: 3

---

# Batch totals

| Spec                         | Requirements | Implemented | Partial | Missing | Discrepancies | Missing-test items |
| ---------------------------- | -----------: | ----------: | ------: | ------: | ------------: | -----------------: |
| sdk:host-context             |            4 |           3 |       1 |       0 |             4 |                  8 |
| sdk:with-open-graph-provider |            4 |           4 |       0 |       0 |             3 |                  4 |
| sdk:composition              |            7 |           5 |       2 |       0 |             3 |                  5 |
| cli:host-context             |            4 |           3 |       1 |       0 |             3 |                  5 |
| core:vcs-adapter-port        |           13 |          13 |       0 |       0 |             2 |                  4 |
| core:spec-id-format          |           14 |          14 |       0 |       0 |             2 |                  3 |
| **Total**                    |       **46** |      **42** |   **4** |   **0** |        **17** |             **29** |

## Change-focus findings (cross-spec)

1. **Host/provider wiring:** configured graph search resolves through `resolveCliContext` → `openSpecdHost`, then `withProvider` → `withOpenGraphProvider`. Search then builds another `SdkHostContext` and calls `runGraphSearch` with the already-open provider. Configured mode reuses the kernel; bootstrap mode can construct two kernels.
2. **Structured errors:** typed context errors (`ConfigNotFoundError`, `CliValidationError`) can reach `handleError`/`cliError`. Generic host-context construction errors inside `withProvider` become unstructured exit 3. The new graph-cli-context JSON test uses a typed mock error.
3. **SDK projection:** symbol declarations, hits, logical targets, and public bindings receive `projectRelativePath`. File/document results copy store `projectRelativePath`. Kernel config is read as `sdk:host-context` requires, and is used for surface projection and selectors.
4. **configPath / graph storage:** merged `core:config` `{configPath}/graph` matches provider storage (`config.configPath` + `graph/`) and bootstrap `configPath = <root>/.specd/config`.
5. **Consistency:** change specs do not contradict `sdk:with-open-graph-provider` or `core:spec-id-format`. Tensions exist with `cli:host-context` (graph bootstrap entry), `sdk:host-context` (CLI-assembled context), and `sdk:composition` (barrel list vs `runGraphSearch` / missing `normalizeFileSelectorPath`).
6. **VCS port:** unchanged; graph configured mode correctly avoids requiring a repository; bootstrap still depends on `rootDir()`.

---

# Verbatim partial: `_partial-globals.md`

# Partial audit: project-wide globals

- Change: `graph-search-file-source-perf`
- Mode: change audit (globals batch)
- Spec fetch: `node packages/cli/dist/index.js specs show <specId> --format toon`
- Change specs: `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format toon`
- Neither archived specs nor code is treated as source of truth. Discrepancies list both interpretations.
- Scope: implementation and docs touched by this change, plus consistency of change-spec previews against these globals.
- Graph: current; no reindex.

Touched surfaces verified:

- `packages/code-graph/src/application/use-cases/search-code-graph.ts`
- `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`
- `packages/code-graph/src/composition/code-graph-provider.ts`
- `packages/code-graph/src/application/services/resolve-graph-selector.ts` (exact `--file` normalization)
- `packages/cli/src/commands/graph/search.ts`
- `packages/cli/src/commands/graph/with-provider.ts`
- `packages/cli/src/index.ts`
- `packages/sdk/src/orchestration/run-graph-search.ts`
- `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md`, `docs/code-graph/services.md`
- related tests under `packages/code-graph/test`, `packages/cli/test`, `packages/sdk/test`

Change-spec preview status:

| Spec                        | Preview status |
| --------------------------- | -------------- |
| `cli:graph-search`          | merged         |
| `sdk:run-graph-search`      | no-op          |
| `code-graph:graph-store`    | merged         |
| `core:config`               | merged         |
| `code-graph:composition`    | merged         |
| `code-graph:document-model` | merged         |
| `cli:graph-cli-context`     | merged         |
| `cli:entrypoint`            | no-op          |

---

# Spec: default:\_global/architecture

## Requirements Summary

Hexagonal layers (`domain` / `application` / `infrastructure` / `composition`), application uses ports only, composition is the only layer that may import infrastructure, adapter packages contain no business logic, manual DI, curated public barrels, CLI/MCP hosts import `@specd/sdk` rather than mixing `@specd/core` and `@specd/code-graph`.

Relevant to this change: search orchestration lives in `@specd/code-graph` application + composition; CLI is a delivery adapter; SDK orchestrates host search.

## Implementation Status

| Requirement                                | Status                               | Evidence                                                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Layered structure                          | Implemented                          | `SearchCodeGraph` is in `application/use-cases`; SQLite matcher is in `infrastructure/sqlite`; `CodeGraphProviderImpl.search` is in `composition`.                                                                             |
| Domain purity                              | N/A for new search files             | Touched search use case does not add domain I/O.                                                                                                                                                                               |
| Application uses ports only                | Implemented                          | `search-code-graph.ts` imports `GraphStore` from `domain/ports/graph-store.js`. No `infrastructure/` import.                                                                                                                   |
| Composition wires adapters                 | Implemented                          | `code-graph-provider.ts` constructs `SearchCodeGraph` and may import infrastructure lock helpers.                                                                                                                              |
| Adapter packages contain no business logic | Implemented with presentation caveat | `packages/cli/src/commands/graph/search.ts` delegates to `runGraphSearch` from `@specd/sdk`. Ranking, file-pattern matching, and limits stay in Code Graph. Compact projection lives in CLI `compact-views.ts` (presentation). |
| Manual DI                                  | Implemented                          | Use case constructed with store; CLI/SDK open provider through SDK helpers.                                                                                                                                                    |
| No circular package deps                   | Implemented                          | `@specd/cli` depends on `@specd/sdk`; `@specd/sdk` depends on `@specd/core` and `@specd/code-graph`. CLI `package.json` has no `@specd/core` or `@specd/code-graph`.                                                           |
| Curated public entry points                | Implemented                          | CLI source imports search types from `@specd/sdk`.                                                                                                                                                                             |
| YAML validation at infrastructure boundary | N/A                                  | This change does not add YAML readers.                                                                                                                                                                                         |

`SearchCodeGraph` constructor receives the store port:

```175:180:packages/code-graph/src/application/use-cases/search-code-graph.ts
export class SearchCodeGraph {
  /**
   * Creates a unified graph-search use case.
   * @param store - Open graph store.
   */
  constructor(private readonly store: GraphStore) {}
```

CLI search delegates:

```302:319:packages/cli/src/commands/graph/search.ts
            const result = await runGraphSearch(hostContext, {
              query,
              categories,
              limit,
              snippet: opts.snippet === true,
              specContent: opts.specContent === true,
              ...(kinds !== undefined ? { kinds } : {}),
              ...(opts.file ? { file: opts.file } : {}),
```

Exact `--file` normalization is in composition, as `code-graph:composition` requires:

```1001:1021:packages/code-graph/src/composition/code-graph-provider.ts
  async search(input: SearchCodeGraphInput): Promise<SearchCodeGraphResult> {
    await this.assertAvailable()
    if (input.filePattern === undefined || hasWildcard(input.filePattern)) {
      return this.referenceSearch.execute(input)
    }
    const resolved = await this.resolveFileSelector(input.filePattern)
    ...
        filePattern: match.canonicalPath,
        exactFile: true,
```

## Discrepancies

None that clearly violate hexagonal import rules in the touched files.

Possible interpretation notes (not counted as architecture violations):

- Application `resolve-graph-selector.ts` imports `node:path`. Architecture forbids application importing infrastructure adapters, not Node path utilities. Cross-platform path rules are audited under `_global/cross-platform`.
- CLI `search.ts` still contains a large `--detailed` text renderer. That is delivery formatting, not search ranking.

## Test Coverage

- Application search tests use an in-memory store double (`packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`).
- Composition tests cover unified `provider.search` and exact file/document selector normalization (`packages/code-graph/test/composition/code-graph-provider.spec.ts`).
- CLI tests mock `withProvider` and assert one `runGraphSearch`/`provider.search` call.

## Missing Tests

- No architecture-specific missing test beyond the layering already implied by existing unit/composition tests.

## Spec Dependency Chain / Change-spec consistency

- `code-graph:composition` merged search surface matches composition-layer ownership of unified search.
- `cli:graph-search` and `sdk:run-graph-search` keep CLI/SDK as adapters over Code Graph search.
- `cli:graph-cli-context` keeps provider lifecycle in `withProvider` → `withOpenGraphProvider`.
- No change-spec requirement asks CLI to import infrastructure or reconstruct category searches.

## Summary counts

- Requirements reviewed: 14
- Implemented / conformant for this change: 9
- N/A: 5
- Discrepancies: 0
- Missing tests: 0

---

# Spec: default:\_global/conventions

## Requirements Summary

Strict TypeScript, ESM, named exports, kebab-case files, no `any`, explicit public return types, `SpecdError` for expected failures, underscore backing fields, lazy collection loading, immutability preference.

## Implementation Status

| Requirement           | Status                              | Evidence                                                                                                                                                                                           |
| --------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESM / kebab-case      | Implemented                         | Touched sources are `.ts` kebab-case; packages are `"type": "module"`.                                                                                                                             |
| Named exports         | Implemented                         | No `export default` in touched production files.                                                                                                                                                   |
| No `any`              | Implemented with a nearby assertion | Grep of touched production files found no `: any` / `as any`. `sqlite-graph-database.ts:1993` uses `row.kind as never` when applying kind filters. That is not `any`, but it bypasses kind typing. |
| Explicit return types | Implemented on inspected exports    | `SearchCodeGraph.execute`, `runGraphSearch`, `withProvider`, `parseFormat` have return types.                                                                                                      |
| Error types           | Implemented                         | CLI validation uses `cliError` / `InvalidFormatError`. Search use case does not throw generic `Error` for empty query; it returns empty categories.                                                |
| Lazy loading          | Conformant for search               | Search returns match rows/snippets by design; this is not a repository `list()`.                                                                                                                   |
| File naming of tests  | Implemented                         | Tests live under `test/` with `.spec.ts`.                                                                                                                                                          |

## Discrepancies

### C1. `as never` on SQLite kind filter (low)

- **Code:** `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:1993` — `options.kinds.includes(row.kind as never)`.
- **If conventions are right:** `row.kind` should be narrowed to `SymbolKind` without a blanket assertion.
- **If code is right:** SQLite row typing is wider than `SymbolKind`, and `as never` is a local escape that still avoids `any`.
- Pre-existing relative to file-pattern work; flagged because this file is in the touched set.

## Test Coverage

Convention rules are mainly compile/lint properties. Related tests exist and use Vitest `.spec.ts` files.

## Missing Tests

- None required specifically for conventions beyond lint/typecheck.

## Spec Dependency Chain / Change-spec consistency

- Change specs do not override kebab-case, ESM, or `SpecdError` rules.
- `cli:graph-search` validation failures are expected to exit through CLI error handling, consistent with conventions + error-handling globals.

## Summary counts

- Requirements reviewed: 10
- Implemented / conformant: 9
- Discrepancies: 1 (low)
- Missing tests: 0

---

# Spec: default:\_global/cross-platform

## Requirements Summary

Portable production behaviour on macOS, Linux, and Windows. Filesystem paths use `node:path`. Persisted/logical identifiers normalize to `/`. Text parsing treats CRLF, lone CR, and LF as equivalent. No hardcoded separators when building host paths.

Audit focus: `--file` / `filePattern` matching, `\` vs `/`, CRLF/LF, `node:path`.

## Implementation Status

| Concern                                     | Status                                                        | Evidence                                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logical path matching normalizes `\` to `/` | Implemented                                                   | Application, SQLite, in-memory test double, and SDK otherMatches all `replaceAll('\\','/')` or `replace(/\\/g,'/')` before compare.                |
| Host filesystem paths use `node:path`       | Implemented                                                   | `resolve-graph-selector.ts` uses `isAbsolute` + `relative`. SQLite store uses `join(storagePath, 'graph')`. SDK projection uses `relative`/`join`. |
| Exact selector path forms                   | Implemented                                                   | Composition resolves non-wildcard selectors through `resolveFileSelector`, which accepts canonical, project-relative, and absolute forms.          |
| Wildcard selectors stay patterns            | Implemented                                                   | `hasWildcard` treats `*`, `?`, `[` as patterns; matching is case-insensitive anchored glob after separator normalization.                          |
| CRLF vs LF for source-file ranges           | Implemented                                                   | `createLineIndex` treats `\n` as the line break and subtracts a preceding `\r` from the column.                                                    |
| Lone CR                                     | Implemented against the change spec; tension with this global | See D1.                                                                                                                                            |
| Case sensitivity of wildcards               | Implemented                                                   | Pattern compiled with `'i'`. Exact host-path identity is a separate selector-resolution path.                                                      |

Path matching in the use case:

```135:142:packages/code-graph/src/application/use-cases/search-code-graph.ts
function matchesSearchFilePattern(filePath: string, filePattern: string): boolean {
  const normalizedPath = filePath.replaceAll('\\', '/')
  const normalizedPattern = filePattern.replaceAll('\\', '/')
  const pattern = new RegExp(
    '^' + normalizedPattern.replaceAll('.', '\\.').replaceAll('*', '.*') + '$',
    'i',
  )
  return pattern.test(normalizedPath)
```

SQLite equivalent:

```174:186:packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts
function compileSearchFilePattern(filePattern: string): RegExp {
  const normalized = filePattern.replaceAll('\\', '/')
  return new RegExp('^' + normalized.replaceAll('.', '\\.').replaceAll('*', '.*') + '$', 'i')
}

function matchesSearchFilePattern(filePath: string, pattern: RegExp): boolean {
  return pattern.test(filePath.replaceAll('\\', '/'))
}
```

Absolute selector conversion:

```469:476:packages/code-graph/src/application/services/resolve-graph-selector.ts
function toProjectRelativePath(input: string, projectRoot?: string): string | null {
  if (isAbsolute(input)) {
    if (projectRoot === undefined) {
      return null
    }
    return normalizeRelativePath(relative(projectRoot, input))
  }
  return normalizeRelativePath(input)
}
```

Line-ending model in search:

```647:649:packages/code-graph/src/application/use-cases/search-code-graph.ts
 * Line breaks are `\n` and `\r\n`. A lone `\r` is not a line break.
 */
interface LineIndex {
```

Storage path uses `node:path`:

```428:432:packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts
  async open(storagePath: string, runtime?: SqliteRuntimeDescriptor): Promise<void> {
    this.storagePath = storagePath
    this.graphDir = join(storagePath, 'graph')
    this.tmpDir = join(storagePath, 'tmp')
```

## Discrepancies

### D1. Lone CR: global “equivalent line endings” vs change-spec scoped rule (medium)

- **Global (`_global/cross-platform`, Line endings and encoding):** “Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.”
- **Change spec (`cli:graph-search` Requirement: Source line endings):** “A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line.” Verify scenario: `ab\rneedle` stays on line 1 with `startColumn` 2. The same requirement says hash/marker normalization remain owned by the global.
- **Code:** `createLineIndex` starts a new line only on `\n`. A lone CR stays in the line. Column math subtracts one if the previous code unit is `\r`. Tests in `search-code-graph.spec.ts` assert the change-spec behaviour.
- **If the global is right:** source-content search should treat lone CR as a line break, matching LF. Current ranges would be wrong for classic Mac / lone-CR files.
- **If the change spec is right:** this is an intentional scoped exception for source-content locations; the global still owns hashes and markers. The change spec itself records that split of ownership.
- Reviewer decision needed: keep the scoped exception, or amend the change spec to match the global.

### D2. Windows absolute / backslash `--file` selectors lack a host-path test (medium, coverage adjacent)

- Production code normalizes backslashes for logical matching and uses host `isAbsolute` for absolute selectors.
- On Windows, `C:\repo\packages\core\src\index.ts` is absolute; on POSIX hosts the same string is not absolute under host `path.isAbsolute`.
- `resolve-graph-selector.spec.ts` covers POSIX absolute `/project/packages/core/src/index.ts` only.
- Search/filePattern tests use forward-slash patterns only (`packages/sdk/**`, `*/composition/*`).
- **If the global/testing contract is right:** Windows drive-letter and backslash `--file` forms need a `path.win32` or Windows-host test.
- **If current tests are enough:** CI Windows job will execute the same tests, but those tests never feed backslash or drive-letter selectors, so a Windows-only selector bug can still ship.

### D3. `replaceAll('\\','/')` vs `node:path` (low / likely conformant)

- Global: code that builds, splits, or compares **filesystem** paths must use `node:path`; logical identifiers must be stored/compared with `/`.
- Search matchers compare graph logical paths and user selectors, not host filesystem walks. Normalizing `\` to `/` is the logical-identifier rule.
- **If someone reads the matcher as filesystem comparison:** it should use `node:path`.
- **If matchers are logical-path comparison:** current normalization is the required technique.

## Test Coverage

- LF/CRLF identity of source-file ranges, snippets, and lone-CR column: covered in `search-code-graph.spec.ts` (given/when/then names).
- Forward-slash wildcards and project-relative `filePattern`: covered in use-case, SQLite, and CLI tests.
- POSIX absolute selector: covered in `resolve-graph-selector.spec.ts`.

## Missing Tests

- Backslash `filePattern` (`packages\\sdk\\**` or `src\\foo.ts`) against stored `/` paths.
- Windows drive-letter absolute `--file` via `path.win32` on POSIX hosts.
- Exact `--file` with mixed separators after composition normalization.

## Spec Dependency Chain / Change-spec consistency

- `cli:graph-search` Source line endings intentionally scopes lone CR and points hash/marker rules back to this global. That is consistent internally, and inconsistent with a literal reading of the global parse rule (D1).
- `code-graph:graph-store` / `document-model` / `composition` require `filePattern` to match canonical path or `projectRelativePath`. They do not mention backslash normalization; implementation adds it, which supports this global.
- `core:config` merged preview now names `{configPath}/graph`. Implementation joins with `node:path`. Consistent with this global’s path-building rule.

## Summary counts

- Requirements reviewed: 10
- Conformant for touched search/path code: 7
- Discrepancies: 3 (1 medium spec-vs-global, 1 medium coverage/Windows, 1 low interpretation)
- Missing tests: 3

---

# Spec: default:\_global/testing

## Requirements Summary

Vitest only; tests in `test/` mirroring `src/`; unit tests mock ports; infrastructure tests use temp dirs; POSIX and Windows compatible; `node:path` in path tests; Given/When/Then names for behaviour tests; no snapshots; tests must also verify `_global/cross-platform` production rules.

## Implementation Status

| Requirement                            | Status      | Evidence                                                                                                                                                                                             |
| -------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest                                 | Implemented | Related tests import from `vitest`. Package test scripts run `vitest run`.                                                                                                                           |
| `test/` + `.spec.ts`                   | Implemented | e.g. `packages/cli/test/commands/graph-search.spec.ts`.                                                                                                                                              |
| No snapshots                           | Implemented | Repo grep found no `toMatchSnapshot` / `toMatchInlineSnapshot`.                                                                                                                                      |
| CRLF/LF identity tests                 | Implemented | Five given/when/then tests in `search-code-graph.spec.ts` (LF/CRLF ranges, lone CR, snippets, no-snippet ranges, mixed oracle).                                                                      |
| Path tests use portable selectors      | Partial     | Forward-slash and POSIX absolute selectors are tested. Backslash/Windows selectors are not.                                                                                                          |
| Given/When/Then names                  | Partial     | New line-ending and some filePattern tests use the pattern. Most older CLI/SDK/composition/SQLite tests do not.                                                                                      |
| Full port mocks                        | Partial     | SDK `createMockGraphProvider` uses `satisfies CodeGraphProvider`. CLI search tests pass `mockProvider as never`. Graph CLI context tests use `{} as CodeGraphProvider` and `as never` on a VCS stub. |
| Cross-platform production verification | Partial     | CRLF production rule is tested. Windows path branch is not exercised with `path.win32`.                                                                                                              |

Given/When/Then sample counts in related files:

| File                          | Tests | GWT names |
| ----------------------------- | ----- | --------- |
| `search-code-graph.spec.ts`   | 33    | 14        |
| `graph-search.spec.ts`        | 32    | 1         |
| `run-graph-search.spec.ts`    | 12    | 0         |
| `code-graph-provider.spec.ts` | 34    | 0         |
| `sqlite-graph-store.spec.ts`  | 66    | 0         |

## Discrepancies

### T1. Behaviour tests often omit Given/When/Then names (low)

- Spec: “Test descriptions follow the pattern `"given <state>, when <action>, then <outcome>"` for behaviour tests.”
- Many touched-area tests use prose names such as `delegates exactly once to unified Code Graph search...`.
- **If the spec is right:** rename behaviour tests.
- **If existing names are accepted as descriptive enough:** this is baseline naming debt, not a search-behaviour bug. New CRLF tests already follow the required pattern.

### T2. Partial provider mocks via `as never` / empty object (medium)

- Spec: “No partial mocks with `as unknown as Port`. If a port has 5 methods, the mock implements all 5”.
- `packages/cli/test/commands/graph-search.spec.ts:131` — `fn(mockProvider as never)` with a handful of methods.
- `packages/cli/test/commands/graph-cli-context.spec.ts:10` — `fn({} as CodeGraphProvider)`.
- **If the spec is right:** CLI tests should use a full `CodeGraphProvider` double like the SDK helper.
- **If CLI tests are adapter tests:** they only need `search` because `withProvider` is mocked; the assertion rule still names ports, and `CodeGraphProvider` is the surface under stub.

### T3. Windows path branch not tested (medium)

- Spec: production path rules “MUST have tests that exercise the platform-specific branch, using `path.win32` or a stubbed `process.platform` when the host cannot run it natively.”
- No related search/selector test feeds `\` or `C:\...`.
- See cross-platform D2.

### T4. Hardcoded POSIX fixture roots in SDK search tests (low)

- `run-graph-search.spec.ts` builds config with `projectRoot: '/repo'`.
- Spec forbids hardcoded POSIX absolute temp paths such as `/tmp` when asserting host paths. These fixtures are logical projection inputs, not `os.tmpdir()` results.
- **If fixtures never hit host FS APIs:** acceptable.
- **If projection uses host `relative`/`join`:** `/repo` can still work on Windows as a POSIX-looking absolute path under some Node path interpretations, but it is not a host-native fixture.

## Test Coverage

Covered well:

- Unified search, filePattern on symbols/files/documents, project-relative wildcards
- CRLF/LF/lone CR source-file ranges and snippets
- CLI compact vs detailed, `--file` vs `--files`, GRAPH_BUSY / STALE exit 3
- SDK path projection, aliases, otherMatches, caller-owned provider

## Missing Tests

- Windows/backslash `--file` and `filePattern`
- `graph search --format <invalid>` asserting `INVALID_FORMAT` (formatter tests cover `parseFormat` globally; graph-search.spec.ts does not)
- Full provider mock in CLI search tests
- Given/When/Then rename is process, not a missing assertion

## Spec Dependency Chain / Change-spec consistency

- Change verify scenarios for source line endings are implemented as Vitest tests with explicit assertions.
- `cli:graph-search` verify uses POSIX paths such as `--config /tmp/other/specd.yaml`. That is a change-spec example, and it sits uneasily with this testing global’s ban on hardcoded POSIX temp paths. Both interpretations: the scenario is illustrative CLI input, or the scenario should use a host temp path.
- Testing depends on architecture, conventions, and cross-platform; those dependencies are respected except for the Windows-branch gap.

## Summary counts

- Requirements reviewed: 9
- Fully conformant: 4
- Partial: 5
- Discrepancies: 4
- Missing tests: 3

---

# Spec: default:\_global/continuous-integration

## Requirements Summary

Tracked `.github/workflows/ci.yml`; same job on macOS, Ubuntu, and Windows; PR + `main`; pnpm 10.6.5, Node 22, frozen lockfile; `pnpm build`, `pnpm typecheck`, `pnpm test`; listed packages including core, cli, code-graph, sdk; no mcp/public-web.

## Implementation Status

This change does not modify CI files. Current workflow matches the spec:

```9:28:.github/workflows/ci.yml
jobs:
  check:
    strategy:
      fail-fast: false
      matrix:
        os: [macos-latest, ubuntu-latest, windows-latest]
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10.6.5
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - run: pnpm typecheck
      - run: pnpm test
```

Root `package.json` `test` filters the packages named by the spec, including `@specd/cli`, `@specd/code-graph`, and `@specd/sdk`.

The three-OS matrix is the enforcement gate for `_global/cross-platform`. Because search tests never feed Windows separators, a Windows-only `--file` bug could still pass CI (see cross-platform D2 / testing T3). That is a test-design gap, not a workflow-file violation.

## Discrepancies

None in the workflow file for this change.

Residual risk: CI cannot enforce untested Windows selector forms.

## Test Coverage

CI runs the Vitest suites that contain the new CRLF and filePattern tests.

## Missing Tests

- Same Windows selector tests listed under testing/cross-platform. CI itself is not missing a job.

## Spec Dependency Chain / Change-spec consistency

- CI depends on testing + cross-platform. Change specs do not alter CI.
- No change-spec requirement contradicts the workflow.

## Summary counts

- Requirements reviewed: 6
- Conformant: 6
- Discrepancies: 0 workflow; 1 residual enforcement risk carried from testing
- Missing tests: 0 CI-specific

---

# Spec: default:\_global/docs

## Requirements Summary

Docs live under `docs/`. CLI commands have `docs/cli/` pages. Output-contract changes update docs in the same change. `docs/cli/cli-reference.md` stays aligned. Guide pages carry frontmatter. Code Graph search is documented. Configuration docs must match implementation. SDK collection docs (`docs/code-graph/`) need frontmatter. JSDoc on symbols.

Audit focus: CLI graph search docs; graph storage path `{configPath}/graph`.

## Implementation Status

| Surface                                  | Status                         | Evidence                                                                                                                                                                                  |
| ---------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/cli/graph.md` search options       | Updated                        | Documents `--files` vs `--file`, documents category, `--docs`, `--detailed`, compact schema, `otherMatches`, `omitted` vs `omittedCounts`, LF/CRLF/lone CR. Frontmatter present.          |
| `docs/cli/cli-reference.md` graph search | Updated                        | Same contract: `--file` filters symbols, source files, and documents; compact vs detailed omission keys; line endings.                                                                    |
| `docs/guide/code-graph.md`               | Updated                        | `--file` filter, compact selectors, `--docs`/`--detailed`, source-file `line`/`col`/`text`, LF/CRLF. Frontmatter present. Storage sentence: “stores the graph in `.specd/config/graph/`”. |
| `docs/guide/configuration.md`            | Aligned to merged config       | Documents `{configPath}/graph` for persisted graph backend databases.                                                                                                                     |
| `docs/code-graph/services.md`            | Frontmatter present            | Isolated-index example `storageRoot: '/absolute/path/to/.specd/config/graph'`. See D4.                                                                                                    |
| JSDoc on touched search symbols          | Present on inspected functions | Search helpers, provider.search, runGraphSearch, withProvider.                                                                                                                            |

CLI graph search docs (excerpt):

```117:117:docs/cli/graph.md
| `--file <path>`               | Filter symbols, source files, and documents by path (supports `*` wildcards). A wildcard matches the canonical graph path or `projectRelativePath`. |
```

Merged `core:config` (change preview) now says:

- `{configPath}/graph` — graph persistence root
- `{configPath}/tmp` — temporary scratch directory

Archived `specs/core/config/spec.md` and `verify.md` still say `{specdPath}/graph`. This audit uses the merged preview, as instructed.

Implementation:

- `createCodeGraphProvider(SpecdConfig)` sets store `storagePath` to `config.configPath`
- SQLite opens `join(storagePath, 'graph')` → `{configPath}/graph`
- Isolated index lock: `join(storagePath, 'graph', 'index.lock')`
- CLI `graph index` passes `storageRoot: context.config.configPath` (`.specd/config` by default)

## Discrepancies

### D4. Isolated-index `storageRoot` examples point at `{configPath}/graph` (high)

- **Docs:** `docs/code-graph/services.md:68` — `storageRoot: '/absolute/path/to/.specd/config/graph'`. Related: `docs/sdk/index.md:290` — `storageRoot: '.specd/config/graph'`.
- **API / implementation:** `RunIsolatedGraphIndexInput.storageRoot` is “Graph storage root used to derive the exclusive index lock.” Lock helper treats that root as store `storagePath` and appends `graph/index.lock`. CLI passes `config.configPath`, not `configPath/graph`.
- **Change design/tasks:** asked to replace `.specd/graph` with `.specd/config/graph` in the services example, without moving the database.
- **If `{configPath}/graph` is the persistence directory:** docs correctly name where SQLite files live, but they assign that directory to `storageRoot`, which the implementation treats as the parent (`configPath`). A host following the example would lock/open one directory too deep (`.../config/graph/graph`).
- **If `storageRoot` really should be the SQLite directory:** CLI `index-graph.ts` and `createCodeGraphProvider` would be wrong, and the live DB path would not match. Evidence from CLI tests (`storageRoot: config.configPath`) and `join(storagePath, 'graph')` supports the implementation, not the example.
- Same-change docs update improved the old `.specd/graph` example and still does not match the `storageRoot` contract.

### D5. Guide storage sentence uses the default expansion, not `{configPath}/graph` (low)

- `docs/guide/code-graph.md:61` — “stores the graph in `.specd/config/graph/`”.
- That equals `{configPath}/graph` only for default `specdPath`. `docs/guide/configuration.md` correctly uses `{configPath}/graph`.
- **If guide docs may use defaults:** acceptable for the common layout.
- **If configuration parameters must match implementation for custom `specdPath`:** the guide should name `{configPath}/graph`.

### D6. `docs/cli/graph.md` search intro omits documents (low)

- Line 103: “Perform full-text search across symbols, files, and specifications”
- Later sections document `--documents` and document `filePattern`.
- **If intro is stale:** update it to four categories.
- **If intro is historical shorthand:** later sections already carry the contract required by `cli:graph-search`.

### D7. Archived `core:config` verify still names `{specdPath}/graph` (info / workflow)

- Merged change preview verify scenarios now say `{configPath}/graph`.
- Archived `specs/core/config/verify.md` still says `{specdPath}/graph`.
- Expected until archive; not an implementation bug. Reviewers using `specs show` without preview will see the old path.

## Test Coverage

Docs alignment is review-based. CLI help schema in `search.ts` includes compact fields. `graph-search.spec.ts` asserts help enumerates `declarationText`.

## Missing Tests

- No automated docs test asserts `storageRoot` examples against `configPath` vs `{configPath}/graph`.
- No docs test asserts guide storage path wording.

## Spec Dependency Chain / Change-spec consistency

- `cli:graph-search` requires `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` to document compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted`/`omittedCounts`, and `--file` for symbols, source files, and documents. Those three files currently do so.
- `core:config` merged derived directories match configuration.md and the live store path `{configPath}/graph`.
- services.md / sdk index `storageRoot` examples conflict with that same `{configPath}` vs `{configPath}/graph` distinction (D4).
- Docs global requires configuration guide parameters to match core implementation. configuration.md matches merged `core:config`. Archived spec does not, until the change is archived.

## Summary counts

- Requirements reviewed: 16 (docs global is large; scored those relevant to this change plus obvious touched-file issues)
- Conformant / updated: 11
- Discrepancies: 4
- Missing tests: 2

---

# Spec: default:\_global/error-handling-conventions

## Requirements Summary

User-facing errors follow the Specd Error Contract (`specd: true`, `code`, message). Core owns `SpecdError`. Packages extend it. Codes are `UPPER_SNAKE_CASE`. Messages are actionable. CLI structured formats emit machine-readable errors. `INVALID_FORMAT` is the format-validation code.

## Implementation Status

| Path               | Status      | Evidence                                                                                                                                                                                                                       |
| ------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Invalid `--format` | Implemented | `parseFormat` throws `InvalidFormatError` with code `INVALID_FORMAT`. `graph search` calls `parseFormat(opts.format)` first. Process-level `index.ts` catches `parseAsync` failures and `handleError`s them using argv format. |
| CLI validation     | Implemented | `--spec-content` with text, bad `--limit`, `--config`+`--path`, invalid `--kind` go through `cliError` / typed errors.                                                                                                         |
| Provider failures  | Implemented | `withProvider` catches and `handleError(err, format)`. Search tests expect exit 3 for open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`.                                                                                      |
| Structured output  | Implemented | `cliError` writes `{ result, code, message, exitCode }` for json/toon. `handleError` recognizes `specd: true`.                                                                                                                 |
| Package error base | Implemented | `InvalidFormatError` extends `SpecdCliError` extends `SpecdError` (via `@specd/sdk`).                                                                                                                                          |

```22:26:packages/cli/src/formatter.ts
export function parseFormat(raw: string): OutputFormat {
  if (!VALID_FORMATS.includes(raw)) {
    throw new InvalidFormatError(`invalid format '${raw}' — must be one of: text, json, toon`)
  }
  return raw as OutputFormat
}
```

```40:42:packages/cli/src/commands/graph/with-provider.ts
  } catch (err) {
    handleError(err, format)
  }
```

`cli:graph-cli-context` merged preview requires format-aware reporting when SDK host-context construction fails. `withProvider` wraps `createGraphHostContext` in the same try/catch. Test: `reports host-context construction failure as structured JSON`.

## Discrepancies

### E1. `cliError` default code is `CLI_ERROR` (low / likely acceptable)

- Search validation uses `cliError(...)` without a dedicated code (`--limit`, `--spec-content`, mutual exclusion).
- Global: codes unique and `UPPER_SNAKE_CASE`. `CLI_ERROR` satisfies the shape.
- **If every validation needs a specific code:** these paths are underspecified.
- **If `CLI_ERROR` is the CLI catch-all:** conformant. `INVALID_FORMAT` remains specific.

### E2. Search use case empty-query returns empty results rather than a typed error (info)

- Not a user-facing CLI path by itself; CLI requires `<query>`. No convention break observed.

No touched production path throws a bare `Error` for expected search validation.

## Test Coverage

- `formatter.spec.ts` / `handle-error.spec.ts` cover `INVALID_FORMAT` and structured json.
- `graph-search.spec.ts` covers invalid `--limit`/`--kind`/`--category`/`--spec-content` and provider busy/stale exit 3.
- `graph-cli-context.spec.ts` covers structured JSON for host-context failure before open.

## Missing Tests

- `graph search --format xml` (or other invalid format) asserting `INVALID_FORMAT` on this command specifically.
- TOON structured error for host-context failure (`withProvider` test covers JSON only).

## Spec Dependency Chain / Change-spec consistency

- `cli:entrypoint` preview is no-op; search still uses shared formatter/handleError.
- `cli:graph-cli-context` format-aware host-context failure matches this global’s structured CLI errors.
- Change specs do not introduce a new error class in the touched search files.

## Summary counts

- Requirements reviewed: 7
- Conformant: 6
- Discrepancies: 1 low + 1 info
- Missing tests: 2

---

# Spec: default:\_global/eslint

## Requirements Summary

ESLint enforces no `any`, named exports, explicit public return types, kebab-case filenames, JSDoc on functions/classes/types, and layer import boundaries.

## Implementation Status

Inspected touched production files:

- No `any` / default export
- Filenames kebab-case
- Public functions inspected have return types and JSDoc (`@param` / `@returns` where applicable)
- `application/use-cases/search-code-graph.ts` does not import infrastructure or composition
- `infrastructure/sqlite/sqlite-graph-database.ts` does not import composition
- `composition/code-graph-provider.ts` imports application + infrastructure, which composition may do

ESLint config enables type-aware lint for `packages/*/src/**/*.ts` and jsdoc plugin. This audit did not re-run `pnpm lint`; findings are from source inspection.

`row.kind as never` is not an ESLint `no-explicit-any` hit.

## Discrepancies

None observed in the touched files that would clearly fail the listed ESLint requirements.

JSDoc completeness of every private helper in the 5k-line SQLite file was not exhaustively line-checked. Spot checks of the new file-pattern helpers show JSDoc.

## Test Coverage

ESLint exempts `test/**/*.spec.ts` from JSDoc. N/A.

## Missing Tests

- N/A (lint gate, not unit tests)

## Spec Dependency Chain / Change-spec consistency

- ESLint depends on conventions. Change specs do not relax lint rules.
- Layer-boundary lint matches architecture and the actual search-file imports.

## Summary counts

- Requirements reviewed: 6
- Conformant on inspected touched files: 6
- Discrepancies: 0
- Missing tests: 0

---

# Spec: default:\_global/logging

## Requirements Summary

Logging interface compatible with console methods; `log` aliases `info`; fatal/trace mapping; level semantics; production code should use the logging abstraction rather than global `console`.

## Implementation Status

- Touched production files (`search-code-graph.ts`, `sqlite-graph-database.ts`, `code-graph-provider.ts`, `search.ts`, `with-provider.ts`, `index.ts`, `run-graph-search.ts`) contain no `console.log/warn/error/debug/info`.
- Search is a query path; it does not add a new logger.
- Docs examples in `docs/code-graph/services.md` show `console.log(progress)` in a host snippet. That is documentation of host presentation, not production package logging.

## Discrepancies

None in touched production code.

## Test Coverage

N/A for this change’s search path.

## Missing Tests

- None for this change.

## Spec Dependency Chain / Change-spec consistency

- Change specs do not introduce logging requirements that conflict with this global.
- CLI search writes results through `output()` / formatter, not `console`.

## Summary counts

- Requirements reviewed: 5
- Conformant / N/A: 5
- Discrepancies: 0
- Missing tests: 0

---

# Batch totals

| Spec                       | Reviewed | Conformant / N/A | Discrepancies | Missing tests |
| -------------------------- | -------: | ---------------: | ------------: | ------------: |
| architecture               |       14 |               14 |             0 |             0 |
| conventions                |       10 |                9 |             1 |             0 |
| cross-platform             |       10 |                7 |             3 |             3 |
| testing                    |        9 |                4 |             4 |             3 |
| continuous-integration     |        6 |                6 |             0 |             0 |
| docs                       |       16 |               11 |             4 |             2 |
| error-handling-conventions |        7 |                6 |             1 |             2 |
| eslint                     |        6 |                6 |             0 |             0 |
| logging                    |        5 |                5 |             0 |             0 |
| **Total**                  |   **83** |           **68** |        **13** |        **10** |

## Highest-signal findings

1. **Docs `storageRoot` examples vs `{configPath}/graph` (docs D4, high).** Persistence directory is `{configPath}/graph`. Isolated-index `storageRoot` in CLI is `configPath`. `docs/code-graph/services.md` and `docs/sdk/index.md` pass `.specd/config/graph` as `storageRoot`.
2. **Lone CR line model (cross-platform D1, medium).** Global parse rule vs `cli:graph-search` scoped “lone CR is not a line break”. Code and tests follow the change spec.
3. **Windows `--file` / backslash selectors untested (cross-platform D2, testing T3, medium).** Production normalizes `\` to `/`; tests only use `/` and POSIX absolute paths.
4. **CLI tests use partial provider mocks (testing T2, medium).**
5. **Given/When/Then naming incomplete (testing T1, low).** New CRLF tests comply; most older related tests do not.

## Change-spec vs global consistency (batch)

- Merged `core:config` `{configPath}/graph` matches implementation and `docs/guide/configuration.md`. Archived spec/verify still say `{specdPath}/graph` until archive.
- Merged `cli:graph-search` docs requirements are largely met in the three required CLI/guide files.
- `sdk:run-graph-search` and `cli:entrypoint` previews are no-ops; SDK search still projects `projectRelativePath` and normalizes separators for otherMatches keys.
- `document-model` / `graph-store` / `composition` filePattern rules match implementation for `/` paths; they do not document backslash normalization, which the implementation adds for portability.

## Method notes

- Read-only. No source or spec files modified.
- Graph search/impact used for symbol and file navigation.
- Change-spec content taken from `changes spec-preview`, not archived `specs show`, where they differ.
