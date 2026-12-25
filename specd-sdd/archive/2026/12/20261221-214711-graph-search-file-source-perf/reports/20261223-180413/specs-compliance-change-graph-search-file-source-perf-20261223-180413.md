# Specs compliance report — change `graph-search-file-source-perf`

- **Mode:** change audit (`--change graph-search-file-source-perf`)
- **Timestamp:** 20261223-180413
- **Change path:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **CLI:** `node packages/cli/dist/index.js`
- **Graph:** `state: current`, `stale: false`, `contentFresh: true`, `lastIndexedAt: 2026-12-23T15:34:36.537Z`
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

Independent live/code checks after the subagent batches:

1. **CONFIRMED — project-relative wildcard `--file` drops barrel-only public-binding matches.**
   - Exact `--file packages/core/src/index.ts` keeps `GetConfig` (declaration lives in `get-config.ts`).
   - Canonical wildcard `--file "core:src/index*"` keeps `GetConfig`.
   - Project-relative wildcard `--file "packages/core/src/index*"` returns **no symbols**.
   - Code: `executeSymbols` and `exactQualifiedTargets` match `binding.surface` / `target.surface` only. `PublicBinding` stores canonical `surface` and has no `projectRelativePath`. Merged `cli:graph-search` requires a grouped symbol to remain when a public-binding surface matches on canonical path **or** `projectRelativePath`.

2. **CONFIRMED — SQLite source-content candidate fetch is unbounded when `filePattern` is set.**
   - `searchSourceCandidates` sets `pageInSql = query.filePattern === undefined`, omits SQL `LIMIT`/`OFFSET`, filters in JS, then slices a page.
   - Merged `code-graph:graph-store` says page size is a store fetch bound and SQLite SHALL clamp to 512. Returned pages remain bounded; the fetch itself is not.

3. **CONFIRMED — wildcard `--file` with backslashes does not match.**
   - `--file 'packages\code-graph\src\composition\*'` returned no symbols.
   - Forward-slash equivalent returned composition symbols.
   - Exact selectors normalize `\` to `/`; wildcards skip that path.

4. **CONFIRMED — lone CR vs `_global/cross-platform` remains a cross-spec tension.**
   - Implementation, tests, and docs follow merged `cli:graph-search`: lone CR is not a line break.
   - Global spec still says CRLF, lone CR, and LF are equivalent. User previously chose to keep current file-search behaviour. The global requirement is still in force.

5. **CONFIRMED standing gap, not introduced by this change — `normalizeFileSelectorPath` is absent from `packages/sdk/src/index.ts`.**
   - `sdk:composition` requires the re-export. Current CLI search does not import it.

6. **Docs note.** `docs/cli/graph.md` lists `--file` and `--documents` in the options table. The search intro still says “symbols, files, and specifications”. `--exclude-path`, `--exclude-workspace`, and `--spec-content` appear in `cli-reference.md` and not in the `graph.md` search table.

## Aggregate counts from partial batches

| Batch               |             Requirements |       Implemented / conformant | Partial | Missing | Discrepancies | Missing tests |
| ------------------- | -----------------------: | -----------------------------: | ------: | ------: | ------------: | ------------: |
| Change specs        |                      119 |                            115 |       4 |       0 |            22 |            21 |
| CLI/SDK deps        |                       30 |                             28 |       3 |       0 |            14 |            24 |
| Code-graph deps     | 134 (51 change-relevant) | 48 change-relevant implemented |       3 |       0 |            16 |            11 |
| Globals / core deps |                      108 |                             93 |       — |       — |            14 |           5–6 |

These batch counts are not additive without overlap. Use the partial files for per-spec detail.

## Highest-priority findings for review

1. Project-relative wildcard `--file` does not keep barrel-only public-binding matches.
2. SQLite candidate paging drops the 512 fetch bound when `filePattern` is present.
3. Wildcard `--file` does not normalize Windows `\` separators.
4. Lone CR file-search locations diverge from a literal `_global/cross-platform` reading.
5. Standing SDK barrel omission of `normalizeFileSelectorPath`.
6. Residual docs/test/coverage gaps listed in the partials.

## Detailed Findings

The complete contents of every `_partial-*.md` file follow verbatim.

---

# Verbatim partial: `_partial-change-specs.md`

# Change-spec compliance audit — `graph-search-file-source-perf`

**Batch:** 8 change specs  
**Mode:** change audit (merged previews via `changes spec-preview`, not archived `specs show`)  
**Graph:** `state: current`, `stale: false`, `lastIndexedAt: 2026-12-23T15:34:36.537Z`  
**Auditor stance:** neither spec nor code is automatically right. Every discrepancy lists both interpretations.

Live checks independently re-run (not treated as coordinator proof):

- `graph search "implementation review" --files --file "packages/sdk/**"` returned 7 SDK files, all under `packages/sdk/`.
- `graph search "create" --symbols --file "packages/code-graph/src/composition/*"` returned composition symbols only.
- `graph search "qqqqzzzzxxxx9999uniquetoken"` printed `No results found for "qqqqzzzzxxxx9999uniquetoken".` plus `ℹ Excluded: 2 test files`.
- Exact unique selectors `packages/sdk/src/orchestration/run-graph-search.ts` and `sdk:src/orchestration/run-graph-search.ts` both returned the same `runGraphSearch` group.
- Compact JSON used `omitted`; detailed JSON used `omittedCounts` and omitted `omitted`.
- `graph search --help` contains `JSON/TOON output schema:`.
- Invalid `--format invalid` with a prior `--format json` emitted structured `INVALID_FORMAT` JSON and exit 1.

---

## 1. `cli:graph-search`

### Requirements Summary

11 requirements: command signature; search behaviour; source line endings; output format; error cases; command signature (filters); reference-aware symbol results; semantic-first candidate lanes; declaration text in search output; compact default output and `--detailed`; cross-category `otherMatches`.

Focus contracts: wildcard `--file` matches canonical path **or** `projectRelativePath`; exact unique selectors rewrite to one identity; LF/CRLF equivalent and lone CR is not a line break; compact `omitted` vs detailed `omittedCounts`; no `process.exit(0)`; help schema header `JSON/TOON output schema:`.

### Implementation Status

| Requirement                       | Status      | Evidence                                                                                                                                                                                                                                                                                                                     |
| --------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command signature                 | implemented | `packages/cli/src/commands/graph/search.ts` registers all listed flags. `--files` is a category; `--file` is a path filter. Default categories are all four. Live help matches.                                                                                                                                              |
| Search behaviour                  | implemented | CLI resolves context, opens via `withProvider`, calls `runGraphSearch` once, does not merge/rerank/limit. Code Graph owns paging, suppression, ranking (`search-code-graph.ts`). No live-file reads in search.                                                                                                               |
| Source line endings               | implemented | `createLineIndex` in `search-code-graph.ts` treats `\n` as the line break, subtracts a preceding `\r` from columns, and does not start a line on lone CR. Tests in `search-code-graph.spec.ts` cover LF/CRLF identity, lone CR `startColumn: 2`, snippet LF joins.                                                           |
| Output format                     | implemented | Compact path uses `projectCompactSearch`; detailed path emits SDK payload. Live compact JSON has `omitted`; detailed JSON has `omittedCounts`. Compact no-results sentence matches. Docs in `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md` describe `omitted` vs `omittedCounts` and `--file`. |
| Error cases                       | implemented | Provider open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE` map to exit 3 via `handleError`. Tests in `graph-search.spec.ts`.                                                                                                                                                                                            |
| Command signature (filters)       | partial     | Wildcard and exact selectors work live. Application filter checks declaration/hit canonical **and** `projectRelativePath`. Public-binding retention checks only `binding.surface` (canonical), not a projected project-relative surface.                                                                                     |
| Reference-aware symbol results    | implemented | `SearchCodeGraph.executeSymbols` groups logical targets, declarations, bindings, `matchedPublicBindings`. CLI detailed text prints `matched export:`.                                                                                                                                                                        |
| Semantic-first candidate lanes    | implemented | Full-query search plus qualified-token equality; CLI does not parse `Tipo.miembro`. Tests cover exact identity, qualified names, missing tokens, kind filters.                                                                                                                                                               |
| Declaration text in search output | implemented | Compact `exactSymbols` truncate to 120; `--detailed` surfaces full text; `--docs` adds comments. Help and docs cover this.                                                                                                                                                                                                   |
| Compact default and `--detailed`  | implemented | Compact rows use `workspace`/`selector`/`line`; empty categories omitted; `meta` always present; `--detailed` restores SDK fields. Live JSON confirmed.                                                                                                                                                                      |
| Cross-category `otherMatches`     | implemented | SDK populates up to 5 per non-requested category; CLI renders them. `--file` is forwarded on the secondary search.                                                                                                                                                                                                           |

### Discrepancies

1. **Public-binding `--file` matching uses only canonical `surface`.**
   - Spec (`cli:graph-search` filters): a grouped symbol remains when a public-binding surface matches the selector on the canonical graph path **or** `projectRelativePath`.
   - Code (`search-code-graph.ts` ~370–372): `matchesSearchFilePattern(binding.surface, options.filePattern)` only.
   - Interpretation A (code bug): a project-relative wildcard that matches only the binding’s project-relative surface can drop a group whose declaration lives elsewhere.
   - Interpretation B (spec over-specified): `PublicBinding.surface` is stored as a canonical graph path, so matching the canonical form is sufficient after unique exact rewrite; wildcards on project-relative surfaces were never stored.
   - Live composition wildcard still returned declaration-local symbols, so this gap is latent rather than observed on that command.

2. **CLI wildcard test does not execute matching.**
   - `graph-search.spec.ts` “project-relative SDK wildcard” mocks `provider.search` and asserts the CLI forwards `filePattern: 'packages/sdk/**'`.
   - Interpretation A: CLI coverage is incomplete for the observable filter contract.
   - Interpretation B: matching belongs to Code Graph; CLI only has to forward the selector. Live CLI currently matches.

3. **Help schema documents the compact payload only.**
   - `cli:entrypoint` requires every `--format json|toon` command to document its JSON schema.
   - `graph search --help` documents the compact schema and says “Pass `--detailed` for the full SDK payload.”
   - Interpretation A: entrypoint/help contract is only partially met for `--detailed`.
   - Interpretation B: `cli:graph-search` explicitly requires the compact default schema, so the help text follows the more specific command spec.

4. **Lone CR vs `default:_global/cross-platform`.**
   - Global: text parsed from disk treats CRLF, lone CR, and LF as equivalent.
   - Change spec: lone CR is **not** a line break for source-content locations, and says this is the scoped rule; hash/marker normalization stays with the global.
   - Interpretation A: change spec intentionally carves out search locations.
   - Interpretation B: the change spec conflicts with the global unless the global is read as applying only to hashes/markers.

### Test Coverage

- CLI: `packages/cli/test/commands/graph-search.spec.ts` covers delegation, filters forwarding, compact/detailed rendering, `omitted`/`omittedCounts`, no-results, busy/stale/open failures, no `process.exit(0)`, help schema header, declaration text.
- Code Graph: `search-code-graph.spec.ts` covers line endings, page size 512, no snippet preference on candidate query, wildcard/project-relative filters, exact-file exhaustive matches, barrel surface retention.
- Docs: graph.md / cli-reference.md / guide/code-graph.md mention `--file`, compact schema, `omitted`/`omittedCounts`.

### Missing Tests

- CLI or end-to-end test that a project-relative public-binding surface satisfies `--file` without a matching declaration path.
- CLI test that actually executes wildcard matching rather than mocking `provider.search`.
- CLI test that unique exact `--file` forms (canonical, project-relative, absolute) select the same file. Live commands currently succeed.

### Spec Dependency Chain / global consistency

Depends on `cli:entrypoint`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `code-graph:graph-store`, `cli:graph-cli-context`, `code-graph:resolve-symbol-reference`, `sdk:run-graph-search`. Consistent with SDK projection (`projectRelativePath`, no `configRelativePath`) and composition unified search. Tension with `default:_global/cross-platform` on lone CR is explicitly scoped in this spec. `default:_global/docs` is satisfied for the listed CLI docs. `default:_global/error-handling-conventions` is followed for typed busy/stale errors.

### Counts

- Requirements checked: 11
- Implemented: 10
- Partial: 1
- Missing: 0
- Discrepancies: 4
- Missing tests: 3

---

## 2. `sdk:run-graph-search`

Preview: **no-op delta** (original spec). Still audited in full because it is a change spec.

### Requirements Summary

8 requirements: orchestration; elimination of legacy path properties; pure path projection; no presenter formatting; explicit symbol summary with `declarationText`; universal selector projection; cross-category secondary matches; limit/truncation metadata.

### Implementation Status

| Requirement                                    | Status      | Evidence                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runGraphSearch` orchestration                 | implemented | `packages/sdk/src/orchestration/run-graph-search.ts` accepts all listed options, aliases `file`/`filePattern` and `snippet`/`includeSnippet`, opens a transient provider or uses a caller-owned one, forwards to `provider.search`, projects paths, returns category arrays plus `omittedCounts`. |
| Elimination of legacy path properties          | implemented | Projected file/document results expose `path` + `projectRelativePath`; tests assert `configRelativePath` is absent. No `displayPath` on the result types.                                                                                                                                         |
| Pure path projection                           | implemented | `toProjectRelativePath(config, …)` uses config only. No store reads in projection helpers.                                                                                                                                                                                                        |
| No presenter formatting                        | implemented | Returns structured data; CLI owns compact/text rendering.                                                                                                                                                                                                                                         |
| Explicit symbol summary with `declarationText` | implemented | Hits include `declarationText` and cleaned `comment`; other contract fields are not copied onto the projected hit. Test: “exposes flat declarationText without leaking other contract fields”.                                                                                                    |
| Universal selector projection                  | implemented | `formatUniversalSelector` builds `<projectRelativePath>:<kind>:<qualifiedIdentifier>`. Tests cover root and member selectors.                                                                                                                                                                     |
| Cross-category secondary matches               | implemented | Restricted category searches issue a second `provider.search` with cap 5, dedupe file hits on shown symbol declaration lines, omit empty categories, and skip `otherMatches` when all four categories are requested. `--file` is kept on the secondary request.                                   |
| Limit and truncation metadata                  | implemented | `meta.limit` and `meta.hasMore` are set; `hasMore` is true when a category hits the limit or a file has omitted matches.                                                                                                                                                                          |

### Discrepancies

1. **SDK default `limit` is 20; CLI default is 10.**
   - Spec: `limit` optional, defaulting to 20.
   - CLI help: `--limit` default `"10"`.
   - Interpretation A: both are correct at their layers; CLI always passes an explicit limit.
   - Interpretation B: hosts that omit `limit` see a different default than CLI users, which can surprise SDK consumers.

2. **`otherMatches` requires a second provider search.**
   - SDK spec requires secondary queries for non-requested categories.
   - `cli:graph-search` says the CLI delegates exactly once to unified search.
   - Interpretation A: consistent, because the second call is inside the SDK, not the CLI.
   - Interpretation B: the observable host path still performs two unified searches, which the CLI wording can be read as forbidding.

3. **Pure path projection is not asserted as “no store reads”.**
   - Code uses config-only helpers.
   - Tests check projected strings, not that store methods were unused.
   - Interpretation A: implementation meets the spec; coverage is incomplete.
   - Interpretation B: without a negative assertion, a future store lookup could slip in.

### Test Coverage

`packages/sdk/test/orchestration/run-graph-search.spec.ts`: projection, transient vs caller-owned provider, option forwarding/aliases, snippets, declarationText, selectors, otherMatches, filePattern on secondary search, omittedCounts.

### Missing Tests

- Explicit assertion that path/selector projection issues no graph-store reads.
- Test that `displayPath` is absent (only `configRelativePath` is asserted).
- Test that SDK default limit 20 applies when `limit` is omitted.

### Spec Dependency Chain / global consistency

Depends on `sdk:host-context`, `sdk:with-open-graph-provider`, `core:config`, `code-graph:composition`, `code-graph:document-model`. Aligns with composition unified search and document `projectRelativePath`. Architecture: SDK is a host facade over code-graph; CLI imports SDK, not code-graph internals. No conflict with derived `{configPath}/graph` because SDK uses host context rather than inventing storage paths.

### Counts

- Requirements checked: 8
- Implemented: 8
- Partial: 0
- Missing: 0
- Discrepancies: 3
- Missing tests: 3

---

## 3. `code-graph:graph-store`

### Requirements Summary

32 requirements covering the abstract `GraphStore` port, persistence semantics, lifecycle, queries, search, source-content candidates, freshness, bulk indexing, and coverage.

Change-touched contracts: `filePattern` on symbols/documents/source candidates matches canonical path **or** `projectRelativePath`; candidate page size 512; candidate query has no snippet preference.

### Implementation Status

| Requirement                                       | Status      | Evidence                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphStore port                                   | implemented | Abstract class in `domain/ports/graph-store.ts` with `storagePath`.                                                                                                                                                                                                                            |
| Minimum graph semantics                           | implemented | File/document/spec/symbol persistence, content, category, relation families; live `graph stats` returns counts.                                                                                                                                                                                |
| Connection lifecycle                              | implemented | Parameterless `open()`, typed recovery errors; contract/SQLite tests.                                                                                                                                                                                                                          |
| Store recreation                                  | implemented | Closed-only `recreate()`; provider tests.                                                                                                                                                                                                                                                      |
| Complete logical clear                            | implemented | `clear()` contract tests.                                                                                                                                                                                                                                                                      |
| Storage generation tracking                       | implemented | SQLite generation sidecar; stale-provider tests.                                                                                                                                                                                                                                               |
| Atomic file-level upsert                          | implemented | SQLite transaction upsert; contract tests.                                                                                                                                                                                                                                                     |
| Additive relation insertion                       | implemented | `addRelations`; contract tests.                                                                                                                                                                                                                                                                |
| File removal                                      | implemented | `removeFile`; contract tests.                                                                                                                                                                                                                                                                  |
| Query methods                                     | implemented | Listed getters, `findSymbols`, `findFilesByProjectRelativePath`.                                                                                                                                                                                                                               |
| Filtered impact query contract                    | implemented | SQLite applies predicates in SQL; contract tests. Not re-audited SQL-by-SQL in this batch beyond contract presence.                                                                                                                                                                            |
| Batched symbol traversal reads                    | implemented | Batch APIs and contract tests.                                                                                                                                                                                                                                                                 |
| Exact batch node retrieval                        | implemented | `getFilesByPaths` / documents / specs; contract tests.                                                                                                                                                                                                                                         |
| Metadata-only summary queries                     | implemented | Summary methods omit content; contract tests.                                                                                                                                                                                                                                                  |
| Graph statistics                                  | implemented | Live `graph stats` includes required fields.                                                                                                                                                                                                                                                   |
| Spec upsert and removal                           | implemented | Contract tests.                                                                                                                                                                                                                                                                                |
| Search with primary-identity prioritization       | implemented | SQLite identity ranking; `filePattern` JS filter tests canonical **and** `project_relative_path` before limit.                                                                                                                                                                                 |
| Bulk operations                                   | implemented | `clear`, `getAllFiles`, `getAllSpecs`.                                                                                                                                                                                                                                                         |
| Reference and coverage persistence                | implemented | Structured lookups; contract tests.                                                                                                                                                                                                                                                            |
| Logical/declaration batch lookup                  | implemented | Batch declaration APIs.                                                                                                                                                                                                                                                                        |
| Member-semantics persistence                      | implemented | Equality lookups; contract tests.                                                                                                                                                                                                                                                              |
| Logical-symbol coverage endpoints                 | implemented | Coverage contract tests.                                                                                                                                                                                                                                                                       |
| Batched logical coverage lookup                   | implemented | Batch reverse coverage.                                                                                                                                                                                                                                                                        |
| Source-content search candidates                  | partial     | Port `searchSourceContentCandidates` exists. SQLite clamps page size to 512 when `filePattern` is absent. Candidate query type has no snippet field. **When `filePattern` is present, SQLite omits SQL `LIMIT`/`OFFSET`, loads the full FTS/short-query hit set, filters in JS, then slices.** |
| Incompatible store handling                       | implemented | Open rejects incompatible schema; repair path separate.                                                                                                                                                                                                                                        |
| Indexed-input freshness persistence               | implemented | Observation/latch APIs and tests.                                                                                                                                                                                                                                                              |
| Single-session bulk indexing                      | implemented | Bulk session contract.                                                                                                                                                                                                                                                                         |
| Symbol contract and file description persistence  | implemented | Round-trip tests.                                                                                                                                                                                                                                                                              |
| Incoming symbol dependencies query                | implemented | `getIncomingSymbolDependencies`.                                                                                                                                                                                                                                                               |
| Contract-aware symbol search                      | implemented | FTS includes contract text; ranking tests.                                                                                                                                                                                                                                                     |
| Shared semantic reference reader                  | implemented | `GraphStore` extends `SymbolReferenceReader`.                                                                                                                                                                                                                                                  |
| Atomic scoped implementation coverage replacement | implemented | Session coverage replacement contract.                                                                                                                                                                                                                                                         |

### Discrepancies

1. **Source-content candidate fetch is unbounded when `filePattern` is set.**
   - Spec: candidate input carries a bounded page size; SQLite clamps to 512; page size is a store fetch bound, not the caller category limit. Ordinary search must not return every stored file.
   - Code (`sqlite-graph-database.ts` `searchSourceCandidates`): `pageInSql = query.filePattern === undefined`. With a pattern, SQL has no `LIMIT`, then JS filters and slices.
   - Interpretation A (implementation bug / perf regression): wildcard `--file` searches violate the 512 fetch bound that this change is meant to enforce.
   - Interpretation B (acceptable implementation): filtering after an unbounded fetch still returns a bounded **page** to the application, and the clamp test only covers the unfiltered path. The spec’s “bounded page size” could be read as the returned page, not the SQL fetch.

2. **`searchSymbols` / `searchDocuments` also fetch unfiltered FTS rows, then filter `filePattern` in JS.**
   - Spec: filters apply before the result limit; `filePattern` honours canonical path and `projectRelativePath`.
   - Code does apply the filter before `slice(0, limit)`, so observable results can be correct (contract tests pass). Fetch volume is unbounded.
   - Interpretation A: pre-limit filtering satisfies the observable contract.
   - Interpretation B: “applied before the result limit” plus performance intent implies the store should not materialize the full candidate set.

3. **Symbol search snippets still split with `/\r?\n/`.**
   - Source-content line model is owned by `cli:graph-search` / Code Graph search, not necessarily store-level symbol snippets.
   - Interpretation A: store snippets remain consistent with lone-CR-not-a-break.
   - Interpretation B: store search still owns snippet construction for `searchSymbols`, which this change moved for source-content but not for symbol hits.

### Test Coverage

- `packages/code-graph/test/domain/ports/graph-store.contract.ts`: document/symbol/source-content `filePattern` on `projectRelativePath`, including `packages/sdk/**`.
- `sqlite-graph-store.spec.ts`: clamp above 512; document/source `filePattern`.
- `search-code-graph.spec.ts`: application requests limit 512 and omits snippet preference.

### Missing Tests

- Clamp/page-bound test **with** `filePattern` set (the unbounded fetch path).
- Test that a requested page size above 512 is clamped even when the filtered match set is larger than 512 **and** a cursor continues.
- Candidate-query test that `includeSnippet` is absent from the store query object (application test exists; store contract could assert the query type).

### Spec Dependency Chain / global consistency

Depends on `code-graph:symbol-model`, `default:_global/architecture` (port in domain, adapter in infrastructure), `code-graph:staleness-detection`, `code-graph:document-model`. Architecture layering holds. Document-model `filePattern` matches store document search. Cross-platform path normalization is used on stored identities.

### Counts

- Requirements checked: 32
- Implemented: 31
- Partial: 1
- Missing: 0
- Discrepancies: 3
- Missing tests: 3

---

## 4. `core:config`

### Requirements Summary

30 requirements: discovery/cascade, privacy, env overrides, schema, workspaces, graph path semantics, storage, **config path and derived directories**, templates, plugins, context, startup validation, project graph config, file size limit, etc.

Change focus: `{configPath}/graph` and `{configPath}/tmp`.

### Implementation Status

| Requirement                           | Status      | Evidence                                                                                                                                  |
| ------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | implemented | `FsConfigLoader` discovery/forced modes; live `config show`.                                                                              |
| Privacy settings                      | implemented | Loaded into config (`privacy.mode: mask` live).                                                                                           |
| Environment variable overrides        | implemented | Cascade applies env overrides.                                                                                                            |
| Forced actor provider                 | implemented | `actorProvider` field supported by schema/loader.                                                                                         |
| Local config override                 | implemented | Cascade/`extends`/`remove` in `config-cascade.ts`.                                                                                        |
| Cascade identity and removal model    | implemented | Structural identity rules in loader/cascade.                                                                                              |
| Schema reference                      | implemented | Live `schemaRef: @specd/schema-std`.                                                                                                      |
| Invalidation policy configuration     | implemented | Schema accepts the field.                                                                                                                 |
| Workspaces                            | implemented | Live 16 workspaces; `root` rejected in loader.                                                                                            |
| Workspace names and context patterns  | implemented | `isValidWorkspaceName` + pattern validation.                                                                                              |
| Workspace-level graph configuration   | implemented | Live workspace `graph.excludePaths`.                                                                                                      |
| Project-relative graph path semantics | implemented | Graph patterns documented as project-root-relative.                                                                                       |
| Storage configuration                 | implemented | Live storage paths.                                                                                                                       |
| Named storage adapters                | implemented | Unknown adapter errors in loader tests.                                                                                                   |
| Config path and derived directories   | partial     | Loader resolves `specdPath` default `.specd` and `configPath` default `{specdPath}/config`. Tests assert `join(config.configPath, 'graph' | 'tmp')`. SQLite opens `{storagePath}/graph`and`{storagePath}/tmp`with`storagePath = config.configPath`. Loader existence checks cover `specdPath`, storage staging, and workspace paths, **not** `{configPath}/graph`or`{configPath}/tmp`. SQLite `mkdirSync` creates them on open. |
| Template variables                    | implemented | Unresolved tokens preserved with warning.                                                                                                 |
| Schema plugins                        | implemented | Config schema supports plugins.                                                                                                           |
| Schema overrides                      | implemented | Live `schemaOverrides`.                                                                                                                   |
| Context spec selection                | implemented | Live `contextIncludeSpecs`.                                                                                                               |
| Context mode                          | implemented | Config supports context mode.                                                                                                             |
| Project context instructions          | implemented | Live context instruction present.                                                                                                         |
| Approvals                             | implemented | Live approvals flags.                                                                                                                     |
| Logging configuration                 | implemented | Live `logging.level: debug`.                                                                                                              |
| LLM optimization                      | implemented | Live `llmOptimizedContext: true`.                                                                                                         |
| Plugin declarations                   | implemented | Live plugin agents list.                                                                                                                  |
| Config writer port                    | implemented | Writer port exists; not re-exercised beyond presence.                                                                                     |
| Startup validation                    | implemented | Loader validation errors.                                                                                                                 |
| Legacy configuration warnings         | implemented | Legacy adapter warnings collected.                                                                                                        |
| Project-level graph configuration     | implemented | Live project `graph.testPaths` / `ignorePaths`.                                                                                           |
| Graph file size limit                 | implemented | Loader/schema validation; indexer default 256 KiB.                                                                                        |

### Discrepancies

1. **Derived graph/tmp directories are not existence-checked at config load.**
   - Spec: derived directories are `{configPath}/graph` and `{configPath}/tmp`. Loader must verify physical existence of resolved absolute directory paths in `SpecdConfig`.
   - Code: those two paths are not `SpecdConfig` fields; SQLite creates them on open.
   - Interpretation A (spec): derived directories should exist or be created as part of config readiness.
   - Interpretation B (code): they are backend-owned paths derived later, so config load correctly checks only declared SpecdConfig directories.

2. **This repo’s live `configPath` is `.specd/config`, and graph files live under `.specd/config/graph`.**
   - Matches the spec derivation. No live discrepancy observed.

### Test Coverage

`packages/core/test/infrastructure/fs/config-loader.spec.ts` “Requirement: configPath” asserts default and explicit `specdPath` derive `{configPath}/graph` and `{configPath}/tmp`. Broader loader tests cover discovery, workspaces, graph config, and missing directories.

### Missing Tests

- Loader or composition test that a missing `{configPath}/graph` is created or rejected according to the intended contract.
- Test that change locks still use `{configPath}/tmp/change-locks` after the graph/tmp derivation wording change.

### Spec Dependency Chain / global consistency

`core:config` is a root config spec. Consistent with composition factory deriving storage from `config.configPath` and SQLite joining `graph/` and `tmp/`. `document-model` reserved `root` workspace is enforced by the loader. Cross-platform path handling uses `node:path`.

### Counts

- Requirements checked: 30
- Implemented: 29
- Partial: 1
- Missing: 0
- Discrepancies: 2
- Missing tests: 2

---

## 5. `code-graph:composition`

### Requirements Summary

13 requirements: provider facade; Pass 1 wiring; filtered impact; factory; package exports; public/internal entry points; lifecycle; core dependency; host use cases; symbol-reference surface; resolution-aware impact; adapter-backed normalization; **Code Graph-orchestrated search surface**.

### Implementation Status

| Requirement                              | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CodeGraphProvider facade                 | implemented | `CodeGraphProviderImpl` delegates query/index/lifecycle.                                                                                                                                                                                                                                                                                                                                  |
| Pass 1 chunk analyzer wiring             | implemented | Factory injects `ChildProcessPass1ChunkAnalyzer`; not exported from public barrel.                                                                                                                                                                                                                                                                                                        |
| Filtered-impact provider surface         | implemented | Provider impact methods accept shared filters.                                                                                                                                                                                                                                                                                                                                            |
| Factory function                         | implemented | `createCodeGraphProvider` derives `storagePath` from `config.configPath`; sqlite default registry.                                                                                                                                                                                                                                                                                        |
| Package exports                          | implemented | Public barrel curated; barrel tests exist.                                                                                                                                                                                                                                                                                                                                                |
| Public and internal entry points         | implemented | `package.json` `.` and `./internal`.                                                                                                                                                                                                                                                                                                                                                      |
| Lifecycle management                     | implemented | Explicit open/close; methods before open fail.                                                                                                                                                                                                                                                                                                                                            |
| Dependency on `@specd/core`              | implemented | Package depends on core; factory accepts `SpecdConfig`.                                                                                                                                                                                                                                                                                                                                   |
| Host use cases                           | implemented | Health/index/coverage factories exported.                                                                                                                                                                                                                                                                                                                                                 |
| Symbol-reference provider surface        | implemented | Resolve/impact APIs; typed empty-selector errors.                                                                                                                                                                                                                                                                                                                                         |
| Resolution-aware impact provider surface | implemented | Discriminated resolution passed through.                                                                                                                                                                                                                                                                                                                                                  |
| Adapter-backed reference normalization   | implemented | Shared `AdapterRegistry` for index and resolve.                                                                                                                                                                                                                                                                                                                                           |
| Code Graph-orchestrated search surface   | implemented | `provider.search` is the unified operation. Wildcard `filePattern` stays a pattern. Unique exact selectors rewrite to one canonical identity. Unique **file** matches set `exactFile: true`; unique **document** matches rewrite `filePattern` without `exactFile`. Wildcard matching uses canonical path or `projectRelativePath` in the use case/store. Live wildcard commands succeed. |

### Discrepancies

1. **Exact unique document selector rewrite does not set `exactFile`.**
   - Spec: normalize an exact file filter to one graph file **or** one document when unique; exact single-file searches return every retained occurrence.
   - Code: document uniqueness rewrites to canonical path only. `exactFile` is a source-file occurrence-order flag, so documents may not need it.
   - Interpretation A: document rewrite is complete because documents have no per-file occurrence cap.
   - Interpretation B: the spec’s “same file or document with all retained occurrences” could be read as requiring the same exact-selector treatment.

2. **Wildcard `*` is compiled as `.*`, so `*` crosses `/`.**
   - Spec: wildcard selectors retain case-insensitive pattern semantics.
   - Code: `replaceAll('*', '.*')`.
   - Interpretation A: `*` historically means “any characters”, including slashes; live `packages/sdk/**` works because `**` becomes `.*.*`.
   - Interpretation B: path filters often treat `*` as a single segment; `composition/*` matching nested files would then be too wide. Live composition `*` query returned only files directly under `composition/` in the top results, but the regex would also admit deeper paths.

### Test Coverage

`code-graph-provider.spec.ts`: unique project-relative file selector returns exhaustive matches; unique document selector rewrites without `exactFile`. `search-code-graph.spec.ts`: wildcard composition and SDK project-relative filters.

### Missing Tests

- Absolute-path unique selector through `provider.search` (CLI live check not done for absolute form in this batch).
- Test that `*` does or does not cross directory separators, documenting the intended glob dialect.

### Spec Dependency Chain / global consistency

Depends on symbol-model, graph-store, indexer, traversal, architecture, health/index/coverage, resolve-symbol-reference, isolated-index-worker. Search surface depends on graph-store candidate paging. Factory storage root `config.configPath` plus SQLite `graph/` matches `core:config` derived `{configPath}/graph`.

### Counts

- Requirements checked: 13
- Implemented: 13
- Partial: 0
- Missing: 0
- Discrepancies: 2
- Missing tests: 2

---

## 6. `code-graph:document-model`

### Requirements Summary

4 requirements: DocumentNode properties; reserved `root:` namespace; textual classification fallback; search category. Constraints on collisions, reserved `root`, and no duplicate workspace-owned `root:` documents.

### Implementation Status

| Requirement                     | Status      | Evidence                                                                                                                                                                                                                      |
| ------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties         | implemented | `document-node.ts` has `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`. Paths normalize `\` to `/`.                                                                                                      |
| Reserved root namespace         | implemented | Indexer assigns `root:` for project-global includePaths; size-limit tests expect `root:docs/small.md`.                                                                                                                        |
| Textual classification fallback | implemented | Non-adapter text files become documents; binaries skipped; filesystem spec roots excluded (`workspace-indexing.spec.ts` expects spec artifacts not stored as documents); workspace-owned files are not duplicated as `root:`. |
| Search category                 | implemented | `--documents` / unified `documents` category. `filePattern` matches canonical path or `projectRelativePath`; wildcards case-insensitive. Exact unique document selectors rewrite to canonical identity.                       |

### Discrepancies

1. **Exact document selector accepts config/project-relative and absolute forms via provider rewrite, while store `searchDocuments` matches the pattern against stored path forms.**
   - Spec: exact selector accepts canonical, config/project-relative, and absolute forms.
   - Code: rewrite happens in `provider.search` when the selector uniquely resolves; raw `store.searchDocuments` matches the given pattern against stored paths.
   - Interpretation A: host path goes through the provider, so the spec is met.
   - Interpretation B: store-level search alone does not accept absolute forms unless the caller normalizes first.

2. **`createDocumentNode` defaults missing `projectRelativePath` to `path`.**
   - Spec requires `projectRelativePath` on every document.
   - Interpretation A: factory default keeps the field present.
   - Interpretation B: defaulting to canonical `path` can make `projectRelativePath` non-project-relative for `root:` or workspace identities if a caller omits it.

### Test Coverage

- `document-node.spec.ts`: path normalization.
- `graph-store.contract.ts` / sqlite tests: document `filePattern`.
- `search-code-graph.spec.ts`: document filter.
- Indexer tests: root documents, spec exclusion, no workspace duplication.

### Missing Tests

- Dedicated document-model test that an absolute unique `--file` selects one document.
- Binary skip and “no adapter → DocumentNode” tests mapped explicitly to this spec (indexer tests exist but were not re-run here).

### Spec Dependency Chain / global consistency

Depends on `code-graph:symbol-model`, `code-graph:graph-store`, `core:config`. `root` reserved name matches config loader rejection. Search `filePattern` matches graph-store and composition. Global architecture: DocumentNode is a domain value object.

### Counts

- Requirements checked: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 2
- Missing tests: 2

---

## 7. `cli:graph-cli-context`

### Requirements Summary

4 requirements: `resolveGraphCliContext` uses SDK imports; `withProvider` delegates to `withOpenGraphProvider`; graph command platform imports; lock helpers via SDK barrel.

Focus: host-context failures are format-aware; no `process.exit(0)` in `withProvider`.

### Implementation Status

| Requirement                                     | Status      | Evidence                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| resolveGraphCliContext uses SDK imports         | implemented | Uses `resolveCliContext` / `createVcsAdapter` / `createBootstrapGraphConfig` from `@specd/sdk`. Configured mode sets `vcsRoot: null` and does not require a repository. Bootstrap requires a VCS root. Tests cover configured-outside-VCS and bootstrap failure.                                         |
| withProvider delegates to withOpenGraphProvider | implemented | `with-provider.ts` builds host context, calls `withOpenGraphProvider`, catches errors with `handleError(err, format)`. No signal handlers, no `process.exit(0)`. Host-context construction is inside the `try`, so failures are format-aware. Test emits structured JSON and does not open the provider. |
| Graph command platform imports                  | implemented | `search`/`hotspots`/`impact`/`stats`/`why` use `resolveGraphCliContext` + `withProvider`. `graph index` uses SDK orchestration and still contains `process.exit(0)` after worker completion — allowed because index does not use `withProvider`.                                                         |
| Lock helpers via SDK barrel                     | implemented | Graph command handlers do not pre-open lock-probe. Availability errors come from the provider.                                                                                                                                                                                                           |

### Discrepancies

1. **`graph search` builds a second host context inside the `withProvider` callback.**
   - Spec: `withProvider` builds `SdkHostContext` from resolved config (and kernel when available). Search then calls `createGraphHostContext(config, kernel)` again to pass into `runGraphSearch`.
   - Interpretation A: harmless duplication; search still reuses the resolved kernel and the already-open provider.
   - Interpretation B: configured provider reuse of the kernel is only partial if the second context reconstructs provider factory state.

2. **Host-context failure test uses a synthetic `specd: true` error, not a real `createSdkContext` failure.**
   - Spec scenario: SDK host-context construction fails; JSON/TOON stdout is structured.
   - Interpretation A: `handleError` path is covered.
   - Interpretation B: a generic `Error` from host construction would hit the unstructured `fatal:` branch (`handleError` generic path writes stderr only).

3. **`graph index` still calls `process.exit(0)`.**
   - `cli:graph-cli-context` forbids `withProvider` from forcing `process.exit(0)`. Index is specified not to use `withProvider`.
   - Interpretation A: index is out of scope for the `withProvider` exit rule.
   - Interpretation B: graph CLI lifecycle as a whole still force-exits on success for index.

### Test Coverage

`packages/cli/test/commands/graph-cli-context.spec.ts`: provider delegation, structured JSON host-context failure, bootstrap VCS, bootstrap outside repo, configured/discovered config outside VCS.

`graph-search.spec.ts`: successful search does not `process.exit(0)`.

### Missing Tests

- Configured `withProvider` reuses the resolved kernel and does not create a second kernel (verify scenario exists; no matching test name found).
- Host-context failure with `--format toon`.
- Host-context failure that throws a generic `Error` (to document whether format-aware structured output is required).

### Spec Dependency Chain / global consistency

Depends on `cli:host-context`, `cli:entrypoint`, `core:config`, `sdk:with-open-graph-provider`, `sdk:composition`. Format-aware errors align with entrypoint structured errors and `default:_global/error-handling-conventions`. SDK-only CLI imports align with architecture host boundary (`packages/cli/package.json` has `@specd/sdk`, not `@specd/core` / `@specd/code-graph`).

### Counts

- Requirements checked: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 3
- Missing tests: 3

---

## 8. `cli:entrypoint`

Preview: **no-op delta**. Audited because it is a change spec and graph search depends on it.

### Requirements Summary

17 requirements: configuration discovery; config flag override; output conventions; exit codes; error message format; output format flag; structured error output; JSON/TOON output schema in help; host package SDK dependency boundary; banner version labels; excess arguments rejected; banner in help; auto-show dashboard; top-level init alias; terminal-aware table rendering; decoupled program instantiation; guide SDK command registration.

Focus: structured CLI errors, help schema header, no `process.exit(0)` on successful graph search (search-specific; entrypoint success is exit 0 via normal return).

### Implementation Status

| Requirement                          | Status      | Evidence                                                                                                                                                                                                                |
| ------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | implemented | Walk-up discovery; graph commands also support bootstrap fallback as a command-family exception allowed by `core:config`.                                                                                               |
| Config flag override                 | implemented | Root `--config` plus subcommand `--config`.                                                                                                                                                                             |
| Output conventions                   | implemented | Success to stdout; errors to stderr. Structured JSON errors also write stdout (see discrepancy).                                                                                                                        |
| Exit codes                           | implemented | 0/1/2/3 mapping in `handleError` / `cliError`. Live invalid format exited 1.                                                                                                                                            |
| Error message format                 | implemented | `error:` / `fatal:` prefixes; debug stack gating.                                                                                                                                                                       |
| Output format flag                   | implemented | `--format text\|json\|toon`; live JSON/TOON graph commands work.                                                                                                                                                        |
| Structured error output              | implemented | `SpecdCliError` / `INVALID_FORMAT`; live structured JSON. Generic `Error` remains unstructured system error, as the global constraint allows.                                                                           |
| JSON/TOON output schema in help      | partial     | `graph search --help` starts with `JSON/TOON output schema:` and a TypeScript-style block. Compact schema only; `--detailed` shape is not fully declared. Other commands were not exhaustively rechecked in this batch. |
| Host package SDK dependency boundary | implemented | CLI depends on `@specd/sdk` (plus guide/plugins/schema). MCP depends only on `@specd/sdk`.                                                                                                                              |
| Banner version labels                | implemented | `program.ts` imports CLI/SDK/CORE/CODE_GRAPH versions.                                                                                                                                                                  |
| Excess arguments rejected            | implemented | `graph search` uses `allowExcessArguments(false)`.                                                                                                                                                                      |
| Banner in help                       | implemented | Root help banner; subcommand help has no banner (graph search help observed).                                                                                                                                           |
| Auto-show dashboard                  | implemented | `createProgram` default action runs dashboard or help.                                                                                                                                                                  |
| Top-level init alias                 | implemented | Present on the program (not re-run live in this batch).                                                                                                                                                                 |
| Terminal-aware table rendering       | implemented | Table helper exists; graph search compact text is not table-based.                                                                                                                                                      |
| Decoupled program instantiation      | implemented | `export function createProgram()`.                                                                                                                                                                                      |
| Guide SDK command registration       | implemented | `guide-sdk` registered as a top-level sibling; lazy `@specd/guide/sdk` import.                                                                                                                                          |

### Discrepancies

1. **Structured errors write stdout, while “Output format flag” says errors always go to stderr.**
   - Spec contains both rules: errors always stderr plain text, **and** JSON format emits structured error to stdout.
   - Code does both: stderr `error:` line plus stdout JSON when format is json/toon.
   - Interpretation A: structured-error requirement overrides the older stderr-only sentence for machine formats.
   - Interpretation B: writing stdout on error violates output conventions / “errors always stderr”.

2. **`graph search --help` documents compact schema only.**
   - See `cli:graph-search` discrepancy 3. Same dual interpretation.

3. **Successful process exit is implicit return, not `process.exit(0)`.**
   - Graph search test asserts `process.exit` was not called with 0. Matches search/cli-context constraints. Entrypoint still defines success as exit code 0, which Node provides on normal completion.

### Test Coverage

- Live: help schema header; invalid format structured error.
- `graph-search.spec.ts` help assertion for `JSON/TOON output schema:`.
- Documentation-coverage and other command help tests exist for several commands.
- MCP `package.json` inspected for SDK-only platform dependency.

### Missing Tests

- Exhaustive help-schema test across every `--format json|toon` command (documentation-coverage may cover some; not fully re-verified here).
- Graph search `--help` assertion that the detailed schema is either present or intentionally omitted.
- Entrypoint test that structured JSON errors keep stderr `error:` **and** stdout payload.

### Spec Dependency Chain / global consistency

Entrypoint depends on error-handling conventions. Graph search depends on entrypoint. Structured `INVALID_FORMAT` matches the verify scenario. Architecture host boundary matches CLI/MCP SDK-only platform deps. `default:_global/docs` expects CLI docs; graph search docs were updated for compact/detailed omission keys.

### Counts

- Requirements checked: 17
- Implemented: 16
- Partial: 1
- Missing: 0
- Discrepancies: 3
- Missing tests: 3

---

## Batch summary

| Spec                        | Checked | Implemented | Partial | Missing | Discrepancies | Missing tests |
| --------------------------- | ------: | ----------: | ------: | ------: | ------------: | ------------: |
| `cli:graph-search`          |      11 |          10 |       1 |       0 |             4 |             3 |
| `sdk:run-graph-search`      |       8 |           8 |       0 |       0 |             3 |             3 |
| `code-graph:graph-store`    |      32 |          31 |       1 |       0 |             3 |             3 |
| `core:config`               |      30 |          29 |       1 |       0 |             2 |             2 |
| `code-graph:composition`    |      13 |          13 |       0 |       0 |             2 |             2 |
| `code-graph:document-model` |       4 |           4 |       0 |       0 |             2 |             2 |
| `cli:graph-cli-context`     |       4 |           4 |       0 |       0 |             3 |             3 |
| `cli:entrypoint`            |      17 |          16 |       1 |       0 |             3 |             3 |
| **Total**                   | **119** |     **115** |   **4** |   **0** |        **22** |        **21** |

### Highest-priority findings

1. **SQLite source-content candidate paging is unbounded when `filePattern` is set** (`sqlite-graph-database.ts`). This is the core performance contract of the change: page size 512 is a store fetch bound. Unfiltered searches clamp and page; wildcard `--file` searches load the full hit set, then filter. Spec vs code: either the implementation violates the bound, or the spec’s “bounded page” is only the returned page.

2. **Public-binding `--file` matching ignores `projectRelativePath`** (`search-code-graph.ts`). Declarations and hits check both path forms; binding surfaces check only canonical `surface`. Spec requires either form. Live declaration-local wildcard queries still succeed, so this is a latent filter hole for barrel-only matches.

3. **Config-derived `{configPath}/graph` and `{configPath}/tmp` are implemented by SQLite `join(configPath, 'graph'|'tmp')` and covered by loader path assertions, but config load does not existence-check those directories.** Decide whether they are SpecdConfig directories or backend-owned derived paths.

4. **Lone CR search locations intentionally diverge from `default:_global/cross-platform`.** The change spec scopes the exception; confirm that carve-out is accepted globally.

5. **CLI wildcard coverage is mock-forwarding, not live matching.** Independent live commands currently satisfy the user-visible wildcard contracts, so this is a coverage gap rather than a live failure.

6. **`withProvider` host-context failures are format-aware for typed errors.** A generic host-context `Error` would still take the unstructured fatal path. Kernel-reuse scenario lacks a dedicated test.

No requirement in this batch was classified **missing**. Recently implemented contracts that **did** hold under independent live checks: project-relative wildcards, unique exact selector rewrite, LF/CRLF vs lone CR, compact `omitted` vs detailed `omittedCounts`, help schema header, structured invalid-format errors, compact no-results plus optional exclusion notice.

---

# Verbatim partial: `_partial-cli-sdk-deps.md`

# Partial audit: depth-1 CLI/SDK dependency specs

- Change: `graph-search-file-source-perf`
- Mode: change audit (dependency specs not themselves in the change)
- Graph: `stale: false`, `state: current`, `lastIndexedAt: 2026-12-23T15:34:36.537Z`
- Archived specs loaded with `node packages/cli/dist/index.js specs show <specId> --format text`
- Change specs loaded with `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format text`
- Neither spec nor code is treated as automatically correct. Each discrepancy lists both possibilities.

Specs in this batch:

1. `cli:host-context`
2. `sdk:host-context`
3. `sdk:with-open-graph-provider`
4. `sdk:composition`
5. `code-graph:resolve-symbol-reference`

Change specs consulted for dependency use and contradictions: `cli:graph-search`, `sdk:run-graph-search`, `cli:graph-cli-context`, `cli:entrypoint`, `code-graph:composition`.

---

## 1. `cli:host-context`

### Requirements Summary

- `resolveCliContext` in `packages/cli/src/helpers/cli-context.ts` MUST call `openSpecdHost` from `@specd/sdk` with optional `configPath` and CLI `kernelOptions` (argv verbosity, console destination, optional `onLog`).
- MUST return `{ config, configFilePath, kernel }` as `CliContext`.
- Bootstrap warnings MUST come from `config.warnings`, be emitted at most once per call, and MUST NOT depend on a top-level `warnings` field on `OpenSpecdHostResult`.
- CLI-specific kernel wiring (verbosity log levels, TTY-aware console format, optional `onLog`) MUST stay in the CLI layer and be passed through `openSpecdHost`.
- CLI command handlers and helpers (except tests) MUST obtain host context through `resolveCliContext` or `openSpecdHost` for steady-state bootstrap.
- `@specd/cli` runtime dependencies MUST include `@specd/sdk` as the sole direct workspace dependency on specd platform packages (`@specd/core`, `@specd/code-graph`, `@specd/sdk`). Core and code-graph symbols used by CLI code MUST be imported from `@specd/sdk` re-exports.

### Implementation Status

**partial**

Evidence:

- `resolveCliContext` calls `openSpecdHost` with optional `configPath` and `options.kernel` from `buildCliKernelOptions`, then returns `{ config, configFilePath, kernel }` (`packages/cli/src/helpers/cli-context.ts` lines 89–109).
- Warnings are read from `host.config.warnings` and each is emitted with `console.warn` once (`cli-context.ts` lines 100–104).
- `buildCliKernelOptions` maps `-v`/`-vv`/`--verbose` to console levels, uses TTY `pretty` vs `json`, and optionally adds a callback destination (`cli-context.ts` lines 49–75).
- Graph search configured mode reaches this helper through `resolveGraphCliContext` → `resolveCliContext` (`packages/cli/src/commands/graph/resolve-graph-cli-context.ts` lines 47–69; `packages/cli/src/commands/graph/search.ts` lines 276–286).
- `packages/cli/package.json` lists `@specd/sdk` and does not list `@specd/core` or `@specd/code-graph`. Fallback grep of `packages/cli/src` found no `from '@specd/core'` or `from '@specd/code-graph'` imports. `search.ts` imports platform symbols from `@specd/sdk`.
- Exceptions to the host-bootstrap entry requirement:
  - `packages/cli/src/load-config.ts` calls `createDefaultConfigLoader` directly.
  - `packages/cli/src/commands/config/show.ts` uses `loadConfig`.
  - `packages/cli/src/commands/guide-sdk/index.ts` uses `loadConfig`.
  - `packages/cli/src/program.ts` lines 285–291 uses `createDefaultConfigLoader` for root dashboard dispatch.
  - Graph bootstrap mode in `resolveGraphCliContext` builds a synthetic config with `createBootstrapGraphConfig` and does not call `resolveCliContext` or `openSpecdHost` (`resolve-graph-cli-context.ts` lines 82–93). Change spec `cli:graph-cli-context` explicitly requires that bootstrap path.

### Discrepancies

1. **Host bootstrap entry vs config-only / root discovery paths**
   - Spec: handlers and helpers (except tests) MUST obtain host context through `resolveCliContext` or `openSpecdHost` for steady-state bootstrap.
   - Code: `config show`, guide-sdk, `loadConfig`, and root `program.ts` discovery call `createDefaultConfigLoader` without those helpers.
   - Possibility A (implementation bug): those paths should go through `openSpecdHost` / `resolveCliContext`.
   - Possibility B (spec drift): “steady-state bootstrap” and “host context” were meant for kernel-bearing commands; config-only inspection and help/dashboard probing were left on the loader. The spec text does not name those exceptions.

2. **Host bootstrap entry vs graph `--path` / no-config bootstrap**
   - Spec `cli:host-context`: configured-mode bootstrap MUST use `resolveCliContext` or `openSpecdHost`.
   - Spec `cli:graph-cli-context` (change spec): bootstrap mode MUST require a VCS root and a synthetic workspace, which current `resolveGraphCliContext` implements without `openSpecdHost`.
   - Code: graph search uses `resolveCliContext` only after config discovery or `--config`; `--path` / no-config fallback skips it.
   - Possibility A: `cli:host-context` is stricter and graph bootstrap should use `openSpecdHost({ allowBootstrapFallback: true })`.
   - Possibility B: `cli:graph-cli-context` is the more specific graph contract, and `cli:host-context` applies to configured kernel bootstrap only. The two specs currently describe different bootstrap entry points.

3. **`resolveCliContext` does not forward `startDir`**
   - Spec: `configPath` from caller options when provided; otherwise `openSpecdHost` discovery.
   - Code: omitted `configPath` calls `openSpecdHost` with no `startDir`, so discovery starts at `process.cwd()`.
   - Possibility A: acceptable because CLI discovery is cwd-based (`cli:entrypoint`).
   - Possibility B: if a future host needs a non-cwd discovery root, this helper cannot express `sdk:host-context` `startDir`. Not a current graph-search break.

No contradiction was found between this spec and the change’s search CLI path for configured mode: `graph search` uses `resolveGraphCliContext` / `resolveCliContext` / `@specd/sdk`.

### Test Coverage

- `packages/cli/test/helpers/cli-context.spec.ts`: `openSpecdHost` invocation, `-vv` → trace console level, return shape, warnings from `config.warnings`, each warning once, no emit when warnings missing/empty, `extraNodeModulesPaths`.
- `packages/cli/test/commands/graph-cli-context.spec.ts`: configured graph context calls `resolveCliContext`; bootstrap does not.
- `packages/cli/test/commands/graph-search.spec.ts`: search forwards `--config` / `--path` into `resolveGraphCliContext`.
- Package-boundary: `packages/cli/package.json` inspection is possible, but no CLI test asserts “`@specd/sdk` is the sole specd platform dependency”. `sdk:composition` verify names that CLI `package.json` scenario; `packages/sdk/test/composition/package-boundary.spec.ts` only inspects SDK dependencies.

### Missing Tests

- Verify scenario: optional `onLog` callback receives kernel log entries.
- Verify scenario: `packages/cli/package.json` declares `@specd/sdk` as the sole specd platform dependency.
- `resolveCliContext({ configPath })` forwarding `configPath` into `openSpecdHost` (current CLI helper tests never pass `configPath`).
- A repo-wide assertion that CLI source does not import `@specd/core` / `@specd/code-graph` (only `graph-why.spec.ts` checks one presenter file).
- Explicit coverage of allowed vs forbidden bootstrap exceptions (`loadConfig`, root program discovery, graph `--path`).

### Spec Dependency Chain

- Depends on: `cli:entrypoint`, `sdk:host-context`, `sdk:composition`
- Consumed by change specs: `cli:graph-cli-context` (configured-mode host bootstrap); indirectly `cli:graph-search` via graph CLI context
- Change search path: `cli:graph-search` → `resolveGraphCliContext` → `resolveCliContext` → `openSpecdHost` (configured mode)

### Per-spec counts

| Metric                             | Count |
| ---------------------------------- | ----- |
| Requirements                       | 4     |
| Implemented                        | 3     |
| Partial                            | 1     |
| Missing                            | 0     |
| Discrepancies                      | 3     |
| Verify scenarios                   | 7     |
| Verify scenarios with direct tests | 4     |
| Missing / weak tests               | 3+    |

---

## 2. `sdk:host-context`

### Requirements Summary

- `SdkHostContext` is `{ kernel, createGraphProvider }`. It MUST NOT store a duplicate `SpecdConfig`. Config reads MUST go through `kernel.project.getConfig.execute()`.
- `createGraphProvider` MUST be synchronous and MUST return a fresh `CodeGraphProvider` on every call.
- `createSdkContext(config, options?)` MUST await `createKernel(config, options?.kernel)` and return a factory that calls `createCodeGraphProvider(config, options?.graph)` with the same `config` instance. Omitted `options.graph` MUST preserve default code-graph composition.
- `openSpecdHost` MUST reject mixed `configPath` + `startDir`; load via `createDefaultConfigLoader` (forced path, `startDir`, or `process.cwd()`); await `createSdkContext`; return `{ config, configFilePath, ...ctx }`. Warnings stay on `config`. Optional `allowBootstrapFallback` (default false) may synthesize a graph host from the VCS root when discovery finds no config; explicit `configPath` MUST NOT fall back.
- Host bootstrap MUST NOT write config files. `initProject` / `addPlugin` / `removePlugin` stay on `createConfigWriter()`.

### Implementation Status

**implemented**

Evidence:

- `SdkHostContext` exposes only `kernel` and `createGraphProvider` (`packages/sdk/src/composition/host-context.ts` lines 20–25).
- `createSdkContext` awaits `createKernel` and closes `createGraphProvider` over the same `config` and optional `options?.graph` (lines 76–85).
- `openSpecdHost` rejects mixed inputs, maps forced vs discovery loader options, awaits `createSdkContext`, returns config + path + context, and does not add a top-level `warnings` field (lines 100–136).
- Fallback runs only when `configPath` is absent, `allowBootstrapFallback === true`, and the error is `ConfigNotFoundError`; otherwise the original error propagates (lines 117–128).
- No config-writer calls in host-context bootstrap.
- Change search path: CLI configured mode uses `openSpecdHost` via `resolveCliContext`. `runGraphSearch` reads config with `ctx.kernel.project.getConfig.execute()` (`packages/sdk/src/orchestration/run-graph-search.ts` line 217), matching the “no duplicate config on context” rule.
- Graph CLI configured provider factory is built in `createGraphHostContext` as `{ kernel, createGraphProvider: () => createCodeGraphProvider(config) }` using the already resolved kernel and config (`packages/cli/src/commands/graph/host-context.ts` lines 23–26). That reuses the host-context shape without a second configured kernel.

### Discrepancies

1. **CLI graph bootstrap does not use `openSpecdHost({ allowBootstrapFallback: true })`**
   - Spec: SDK host may synthesize a graph-capable config when fallback is opted in.
   - Change spec `cli:graph-cli-context`: CLI bootstrap uses `--path` / no-config fallback and `createBootstrapGraphConfig`.
   - Code: `resolveGraphCliContext` implements CLI bootstrap itself; `openSpecdHost` fallback is unused by `graph search`.
   - Possibility A: CLI should reuse the SDK fallback so bootstrap config construction lives in one place.
   - Possibility B: CLI bootstrap is intentionally host-owned (`cli:graph-cli-context`), and SDK fallback is for other hosts. Current search still obtains an `SdkHostContext` afterwards via `createGraphHostContext` / `createSdkContext`.

2. **`createGraphHostContext` configured branch bypasses `createSdkContext`**
   - Spec: `createGraphProvider` MUST close over the same config passed to `createKernel`.
   - Code: configured graph commands reuse the kernel from `resolveCliContext` and create providers from the same `config` object returned with that kernel.
   - Possibility A: this still satisfies the same-config rule because kernel and provider share the bootstrap config instance.
   - Possibility B: a later config mutation on `kernel.project.getConfig` could diverge from the closed-over `config` used by `createCodeGraphProvider`. `runGraphSearch` path projection uses `kernel.project.getConfig.execute()`, while provider construction uses the closed-over `config`. No current search failure was observed; this is a latent consistency risk.

No contradiction with `sdk:run-graph-search`: that change spec depends on `SdkHostContext` for kernel and provider access, and `runGraphSearch` uses `ctx.kernel` plus either a caller-owned provider or `withOpenGraphProvider(ctx, ...)`.

### Test Coverage

- `packages/sdk/test/composition/host-context.spec.ts`: same config to kernel and provider; graph options forwarded; new provider each call; discovery from cwd; warnings preserved and not duplicated; SDK options forwarded; forced `configPath`; explicit `startDir`; mixed inputs rejected; fallback when flag is true.
- Missing from that file: fallback omitted/false; explicit `configPath` never falls back; missing VCS root preserves error; `SdkHostContext` has no top-level `config`; no write methods on the context type.

### Missing Tests

- Verify: “Explicit configuration never falls back”.
- Verify: fallback omitted or false keeps discovery failure.
- Verify: fallback with no VCS root preserves the normal error.
- Verify: `createSdkContext` result has no top-level `config`.
- Verify: host context type has no `initProject` / `addPlugin` / `removePlugin`.
- Verify: caller must await `createSdkContext` (async contract is implemented; no dedicated test).

### Spec Dependency Chain

- Depends on: `sdk:composition`, `core:kernel`, `core:composition`, `code-graph:composition`
- Consumed by change specs: `sdk:run-graph-search`
- Change search path: CLI `resolveCliContext` → `openSpecdHost` → `createSdkContext`; `runGraphSearch(ctx, ...)`

### Per-spec counts

| Metric                             | Count |
| ---------------------------------- | ----- |
| Requirements                       | 4     |
| Implemented                        | 4     |
| Partial                            | 0     |
| Missing                            | 0     |
| Discrepancies                      | 2     |
| Verify scenarios                   | 16    |
| Verify scenarios with direct tests | 10    |
| Missing tests                      | 6     |

---

## 3. `sdk:with-open-graph-provider`

### Requirements Summary

- `withOpenGraphProvider(ctx, fn, options?)` MUST create a provider, run `beforeOpen`, call parameterless `provider.open()`, invoke `fn`, close, then run `afterClose`.
- Optional `recoverOpenFailure(error, provider)`: after initial open failure, close first, then invoke the callback with the closed provider and original error. `true` retries `open()` exactly once. `false` preserves the original error. The callback MUST NOT run again after a failed retry.
- If `fn` throws, close MUST be attempted without masking the original error. Initial open failure MUST close before optional recovery. Recovery or retry-open failure is terminal; `afterClose` still runs. No implicit retry, no swallowed non-recoverable errors, no `process.exit()`.
- SDK helper MUST NOT call `process.exit()`. Signal handling stays in the host adapter.
- Hooks MUST NOT change the `CodeGraphProvider` contract.

### Implementation Status

**implemented**

Evidence:

- Helper lives at `packages/sdk/src/composition/with-open-graph-provider.ts`. Order is create → `beforeOpen` → `open()` → `fn` → `close` → `afterClose`.
- Recovery path: `closeBeforeRecovery()` then `recoverOpenFailure`; success retries `open()` once; decline rethrows the original open error; recovery throw or retry failure is terminal and still runs `afterClose`.
- `fn` throw uses `close(true)` so close errors do not mask the callback error. Success uses `close(false)` so a close failure can surface.
- No `process.exit` in `packages/sdk/src`.
- Change search path:
  - `sdk:run-graph-search`: when `input.provider` is omitted, `runGraphSearch` calls `withOpenGraphProvider(ctx, executeWithProvider)`; when provided, it searches on the caller-owned open provider and does not close it (`run-graph-search.ts` lines 587–591).
  - CLI `graph search` opens through `withProvider`, which delegates to `withOpenGraphProvider`, then passes the already-open provider into `runGraphSearch` (`search.ts` lines 287–319; `with-provider.ts` lines 35–39). That matches both `cli:graph-search` (“opens via `withProvider`”) and `sdk:run-graph-search` (caller-owned provider is not closed by the SDK).
  - `withProvider` does not install graph-store signal handlers and does not call `process.exit(0)` (`with-provider.ts`; `graph-cli-context.spec.ts`).

### Discrepancies

1. **CLI search opens the provider twice in the type-level lifecycle, once in the actual lifecycle**
   - `cli:graph-search` verify: search resolves context via `resolveGraphCliContext` and opens via `withProvider`.
   - `sdk:run-graph-search`: omitted provider uses `withOpenGraphProvider`.
   - Code: CLI always supplies `provider`, so `runGraphSearch` does not open a second provider. `warnGraphStale(provider, ...)` runs on the CLI-opened provider before search.
   - Possibility A: this is the intended split — CLI owns command lifecycle; SDK search accepts a caller-owned provider.
   - Possibility B: a reader of `sdk:run-graph-search` alone might expect CLI to omit `provider` and let the SDK helper own open/close. Current CLI tests mock `withProvider`, so they do not prove the nested lifecycle.

2. **Recovery close-failure path attempts close twice**
   - Spec: after initial open failure, attempt `provider.close()`, then optionally recover.
   - Code: if `recoverOpenFailure` is set and `closeBeforeRecovery()` fails, the helper calls `close(true)` and rethrows the original open error (`with-open-graph-provider.ts` lines 67–70). `close()` is specified as idempotent on the provider (`code-graph:composition`).
   - Possibility A: acceptable because provider `close()` is idempotent and the original open error is preserved.
   - Possibility B: a failing first close could hide a distinct close error; the spec says close must be attempted, not that a failed recovery-close is ignored.

No contradiction between this spec and the change specs: both `sdk:run-graph-search` and `cli:graph-cli-context` require this helper, and current search uses it.

### Test Coverage

- `packages/sdk/test/composition/with-open-graph-provider.spec.ts`: open/fn/close order; `afterClose` after success; callback error preserved when close fails; `beforeOpen` before open; open failure cleanup with and without `beforeOpen`; recover/retry once; declined recovery; recovery throw; retry-open failure; no `process.exit`.
- `packages/sdk/test/orchestration/run-graph-search.spec.ts`: transient provider open+close; caller-owned provider is not closed.
- `packages/cli/test/commands/graph-cli-context.spec.ts`: `withProvider` delegates to `withOpenGraphProvider`.
- `packages/cli/test/commands/graph-search.spec.ts`: successful search does not `process.exit(0)`; open/busy/stale failures exit 3. Those tests mock `withProvider`, so they do not execute the real SDK helper.

### Missing Tests

- Declined recovery with `afterClose` present (spec: `afterClose` still runs after final cleanup).
- CLI `graph search` integration that the real `withProvider` / `withOpenGraphProvider` closes after success (current search tests mock the helper).
- `beforeOpen` failure path (implementation closes and rethrows; verify emphasizes open/beforeOpen ordering more than this failure).

### Spec Dependency Chain

- Depends on: `sdk:host-context`, `code-graph:composition`
- Consumed by change specs: `sdk:run-graph-search`, `cli:graph-cli-context`
- Change search path: CLI `withProvider` → `withOpenGraphProvider`; SDK `runGraphSearch` uses the helper only when no caller provider is supplied

### Per-spec counts

| Metric                             | Count                                   |
| ---------------------------------- | --------------------------------------- |
| Requirements                       | 4                                       |
| Implemented                        | 4                                       |
| Partial                            | 0                                       |
| Missing                            | 0                                       |
| Discrepancies                      | 2                                       |
| Verify scenarios                   | 10                                      |
| Verify scenarios with direct tests | 10                                      |
| Missing tests                      | 2 (integration / afterClose-on-decline) |

---

## 4. `sdk:composition`

### Requirements Summary

- `@specd/sdk` lives at `packages/sdk/`; runtime deps limited to `@specd/core` and `@specd/code-graph`; MUST NOT depend on CLI, MCP, or plugins.
- Source MAY contain `composition/`, `orchestration/`, `presentation/`, `shared/`, and a narrow `domain/`. No public `shared/` subpath. Root export publishes built `dist`.
- Root barrel MUST export bootstrap helpers, orchestration, presentation, curated core re-exports, curated code-graph host-adapter symbols, and version constants. MUST NOT use `export * from '@specd/core'`. MUST NOT restore removed metadata mutation APIs. MUST NOT export lock helpers or raw worker IPC.
- Host-adapter list includes `normalizeFileSelectorPath`, `createBootstrapGraphConfig`, fingerprint helpers, search/hotspot types, isolated worker contracts, and related symbols.
- Delivery hosts that use both core and code-graph MUST depend on `@specd/sdk` only. CLI MUST import curated symbols from `@specd/sdk`.
- `SDK_VERSION` MUST match `package.json`.
- Barrel MUST export `buildImplementationReview` and required reference/result types.

### Implementation Status

**partial**

Evidence:

- `packages/sdk/package.json` runtime deps are only `@specd/core` and `@specd/code-graph`. Exports are `.`, `./ports`, `./extensions`.
- `packages/sdk/src/` contains `composition/`, `orchestration/`, `presentation/`, `shared/`, `domain/`; no `infrastructure/`.
- `packages/sdk/src/index.ts` exports `openSpecdHost`, `createSdkContext`, `withOpenGraphProvider`, `runGraphSearch`, `buildImplementationReview`, `SDK_VERSION`, `createBootstrapGraphConfig`, fingerprint helpers, `SearchOptions`, `ResolveSymbolReferenceInput`, and other host types. It uses `export * from './core-reexports.js'`, not `export * from '@specd/core'`.
- CLI `package.json` and `packages/cli/src` satisfy the SDK-only platform import rule (see `cli:host-context`).
- **Gap:** `sdk:composition` requires the root barrel to re-export `normalizeFileSelectorPath`. That function is exported from `@specd/code-graph` (`packages/code-graph/src/index.ts` line 317) and is **not** present in `packages/sdk/src/index.ts`. Fallback grep found no `normalizeFileSelectorPath` in `packages/sdk/src` or `packages/sdk/test`.
- Change search currently does not import `normalizeFileSelectorPath` in CLI; `--file` is forwarded to `runGraphSearch` / `provider.search`. The missing re-export is still a composition-spec gap for any host that needs that selector helper without importing code-graph.

### Discrepancies

1. **`normalizeFileSelectorPath` missing from the SDK barrel**
   - Spec: `src/index.ts` SHALL re-export `normalizeFileSelectorPath` and `createBootstrapGraphConfig` for delivery hosts. Hosts MUST import curated symbols from `@specd/sdk`.
   - Code: `createBootstrapGraphConfig` is exported; `normalizeFileSelectorPath` is not.
   - Possibility A (implementation bug): add the re-export and a barrel test.
   - Possibility B (spec drift): the helper is unused by current CLI hosts, and the spec list is ahead of the published SDK surface. The spec text is explicit, so leaving it unpublished still violates the written requirement.

2. **`packages/sdk/src/index.ts` re-exports a large code-graph surface beyond the named host-adapter list**
   - Spec lists required host-adapter symbols and forbids infrastructure/lock/IPC symbols.
   - Code also exports additional types such as `ExplainGraphPathInput`, `GraphProviderStaleError`, `SearchCodeGraphInput`, coverage types, and similar.
   - Possibility A: extra curated public types are allowed because the spec says the barrel SHALL re-export the listed symbols, not that the list is exhaustive.
   - Possibility B: the public surface has grown past the spec and should be specified. No lock/IPC leak was found in barrel tests.

3. **Change search and SDK-only imports**
   - Change specs `cli:graph-search` and `cli:graph-cli-context` require platform symbols from `@specd/sdk`. Current `search.ts`, `with-provider.ts`, `resolve-graph-cli-context.ts`, and `host-context.ts` do that.
   - No contradiction: the change depends on this composition boundary correctly for search. The missing `normalizeFileSelectorPath` re-export is a standing composition gap, not a search-path import violation.

### Test Coverage

- `packages/sdk/test/composition/package-boundary.spec.ts`: SDK depends only on core and code-graph.
- `packages/sdk/test/barrel.spec.ts`: `SDK_VERSION`; bootstrap/orchestration exports; core factories; no removed metadata APIs; host-adapter worker symbols; no lock/IPC; built dist; no `./shared` or `./domain` subpath; `/ports`.
- Barrel tests do **not** assert `normalizeFileSelectorPath`, `createBootstrapGraphConfig`, or fingerprint helpers.
- CLI package.json “SDK only” scenario is specified in `sdk:composition` verify and is not automated in the SDK package-boundary test.

### Missing Tests

- Verify: CLI `package.json` lists only `@specd/sdk` among specd platform packages.
- Barrel assertion that `normalizeFileSelectorPath` is exported (would currently fail).
- Barrel assertion for `createBootstrapGraphConfig` and fingerprint helpers named in the host-adapter requirement.
- Verify: plugin-manager may depend on core directly (import-policy scenario).
- Layer-structure listing of `packages/sdk/src/` is only partly covered by the domain/shared export test.

### Spec Dependency Chain

- Depends on: `default:_global/architecture`, `core:composition`, `code-graph:composition`, `cli:host-context`, `sdk:context-markdown`, `sdk:build-implementation-review`, `code-graph:isolated-index-worker`
- Consumed by change specs: `cli:graph-cli-context`
- Change search path: CLI graph modules import `@specd/sdk` only; SDK internally imports core and code-graph

### Per-spec counts

| Metric                             | Count |
| ---------------------------------- | ----- |
| Requirements                       | 7     |
| Implemented                        | 6     |
| Partial                            | 1     |
| Missing                            | 0     |
| Discrepancies                      | 3     |
| Verify scenarios                   | 18    |
| Verify scenarios with direct tests | 14    |
| Missing tests                      | 4+    |

---

## 5. `code-graph:resolve-symbol-reference`

### Requirements Summary

- Structured `ResolveSymbolReference` input; `Tipo.miembro` / `Tipo::miembro` resolve by equality on stored `qualified_name` only; `::` compares as dotted spelling; every equal match is returned; file/public-surface filters visibility; no derived qualified names; session and persisted stores return the same candidates.
- Other human owner-qualified text uses a proven language adapter / `symbolReferenceSyntax`; otherwise `REFERENCE_UNPROVEN`. No generic dotted fallback.
- Logical canonical targets; discriminated logical vs exact-declaration results; public/local binding identity; deterministic precedence; package-import provenance; outcomes `resolved` / `ambiguous` / `unresolved` / `missing`.
- Freshness and coverage gate via batch `AssessIndexedResourceFreshness`; dirty/stale/incomplete evidence is `unresolved`, not `missing`.
- Hierarchy-aware members; batch/backend-independent resolution on `SymbolReferenceReader`; return-principal and return-driven binding typing.
- Constraints: no mutation of stored links; no fuzzy matching; adapter syntax stays in adapters.

### Implementation Status

**implemented** (resolver capability)

**partial** as a dependency of change search (search reuses qualified-name equality, not the resolver entry point)

Evidence for the resolver:

- `ResolveSymbolReference` is implemented in `packages/code-graph/src/application/use-cases/resolve-symbol-reference.ts`. Batch execution extracts `qualifiedLookupText` spellings and calls `store.findLogicalSymbolsByQualifiedNames` (lines 146–193).
- SQLite lookup is `WHERE qualified_name IN (...)` with no owner/member derivation (`sqlite-graph-database.ts` lines 2776–2789).
- Session store indexes only rows with stored `qualifiedName` (`session-reference-store.ts` lines 51–54, 96–100).
- Provider `resolveSymbolReference` / `resolveSymbolReferences` call the resolver after `assertAvailable()` (`code-graph-provider.ts` lines 716–731).
- Dedicated tests: `packages/code-graph/test/application/use-cases/resolve-symbol-reference.spec.ts` (59 `it(...)` cases), including unanchored `EditChange.execute` / `::` spelling, no adapter parse, stored-name-only lookup, and session/persisted equality (`session-reference-store.spec.ts`).

Evidence for change search use:

- `cli:graph-search` depends on this spec for “canonical reference semantics” and requires the provider, not the CLI, to extract `Tipo.miembro` / `Tipo::miembro` tokens.
- CLI `search.ts` does not parse member syntax (only help text mentions `qualifiedIdentifier` in selector format).
- `SearchCodeGraph.executeSymbols` does **not** call `ResolveSymbolReference`. It extracts qualified tokens with the same `qualifiedLookupText` helper and queries `store.findLogicalSymbolsByQualifiedNames` (`search-code-graph.ts` lines 264–270, 496–535).
- That lookup matches the resolver’s stored-`qualified_name` equality, `::` → dotted mapping, “every equal match”, and file-filter behavior used by search tests (`search-code-graph.spec.ts` lines 720–896).
- Search does **not** apply resolver outcomes (`resolved` / `ambiguous` / `unresolved` / `missing`) or the resolver freshness/coverage gate. Provider `search()` only calls `assertAvailable()` (open, index lock, storage generation) (`code-graph-provider.ts` lines 1001–1022, 1071–1088). CLI `warnGraphStale` prints health reasons and does not block search (`warn-graph-staleness.ts`).
- Graph impact: `SearchCodeGraph` file dependencies include `resolve-symbol-reference.ts` at the file level, but class `ResolveSymbolReference` direct callers are the provider, indexer, and resolver methods — not `SearchCodeGraph`.

### Discrepancies

1. **Search exact lane uses store qualified-name lookup, not `ResolveSymbolReference`**
   - Dependency spec: resolution of `Tipo.miembro` / `Tipo::miembro` is defined as `ResolveSymbolReference` behavior, including freshness/coverage and outcome statuses.
   - Change spec `cli:graph-search`: symbol search SHALL extract qualified tokens and look each one up by exact identity; every equal logical symbol SHALL be included and ranked ahead of full-query hits; a missing spelling leaves normal search unchanged. It cites this dependency as “canonical reference semantics”.
   - Code: search shares `qualifiedLookupText` and `findLogicalSymbolsByQualifiedNames` with the resolver, then treats hits as `exact-logical-identity` search results rather than resolver outcomes.
   - Possibility A (implementation bug): search should call `provider.resolveSymbolReference` / batch resolution so dirty, stale, or incomplete evidence cannot become exact search hits, and so ambiguous equal names follow resolver status rules.
   - Possibility B (intentional consumer split): search is a discovery command. The change spec wants every equal qualified name as an exact hit and wants a miss to fall through to lexical search, which is different from resolver `ambiguous` / `unresolved`. Reusing the stored-name query without the full resolver is then consistent with `cli:graph-search`, while `resolve-symbol-reference` remains the contract for selectors, impact, and implementation links.

2. **Several equal qualified names: resolver vs search**
   - Resolver spec: every match MUST be returned; competing logical targets are `ambiguous` at resolution time.
   - Change search spec: several equal qualified names are all exact hits.
   - Code: search returns every equal logical symbol as exact identity (`search-code-graph.spec.ts` “returns every equal qualified name as an exact identity”). Resolver tests treat a unique unanchored member as `resolved`.
   - Possibility A: search should surface ambiguity instead of listing both as exact hits.
   - Possibility B: listing both is correct for search ranking; ambiguity belongs to selector/resolution consumers. The two specs can coexist if search is not required to emit resolver statuses.

3. **Freshness: resolver gate vs search availability**
   - Resolver: VCS ref equality alone does not prove freshness; dirty/stale/incomplete required evidence yields `unresolved`.
   - Change `cli:graph-search`: busy/stale availability is provider-owned; `GRAPH_PROVIDER_STALE` exits 3. Health warnings may still print.
   - Code: search exact-lane reads stored logical symbols after `assertAvailable()`. Content-stale indexes can still be searchable while the CLI prints `Graph health: ...`.
   - Possibility A: exact qualified search hits should be withheld or marked unresolved when resolver freshness would refuse the same text.
   - Possibility B: search freshness is the provider generation/stale-open contract, and per-file resolver freshness is out of scope for BM25/identity search. The change spec does not require search to emit resolver reason codes.

4. **CLI search tests do not exercise qualified-name queries**
   - Not an implementation discrepancy by itself. `packages/cli/test/commands/graph-search.spec.ts` has no `EditChange.execute` / `ArchiveChange::execute` cases. Coverage lives in code-graph search and resolver tests. CLI still must not parse member syntax; current `search.ts` does not.

No hard contradiction was found in the shared equality rules: both resolver and search compare stored `qualified_name`, map `::` to `.`, return every equal symbol, and refuse derived names at the store layer. The contradiction risk is whether “depends on resolve-symbol-reference” means the full resolver contract or only those canonical spellings.

### Test Coverage

- Resolver: `resolve-symbol-reference.spec.ts` covers structured input, qualified-name scenarios, logical targets, precedence, outcomes, freshness, hierarchy, package imports, and return-driven typing named in verify.md.
- Store contract: `session-reference-store.spec.ts` and SQLite tests cover stored vs derived qualified names and session/persisted equality.
- Search consumer: `search-code-graph.spec.ts` covers unanchored `EditChange.execute`, mixed extra words, file filter, kind filter, several equal names, and anchored PHP `ArchiveChange::execute`. The unanchored PHP assertion in “keeps ordinary names...” uses a fixture that does not contain `ArchiveChange.execute`, so it proves a miss leaves no exact hit; the later anchored test proves a present PHP spelling.
- Provider: `code-graph-provider.spec.ts` covers resolver qualified-name requests.
- CLI search: lifecycle and forwarding tests exist; qualified-name CLI scenarios from `cli:graph-search` verify.md are not present in `graph-search.spec.ts`.

### Missing Tests

- Search exact lane under dirty/stale/incomplete declaration evidence, compared with resolver `unresolved` for the same text.
- Unanchored search `ArchiveChange::execute` when `qualified_name` `ArchiveChange.execute` exists (change verify scenario; code-graph search currently shows the anchored case).
- CLI-level `graph search "EditChange.execute"` / `"ArchiveChange::execute"` proving the CLI did not parse delimiters.
- Search behavior when two equal qualified names exist and resolver would return `ambiguous`.
- Batch/backend identity of search exact-lane results vs resolver candidates for the same stored spellings.

### Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:language-adapter`, `code-graph:workspace-integration`
- Consumed by change specs: `cli:graph-search` (canonical reference semantics); also listed on change spec `code-graph:composition`
- Change search path: CLI → `runGraphSearch` → `provider.search` → `SearchCodeGraph.executeSymbols` → `findLogicalSymbolsByQualifiedNames` (shared store query with the resolver; resolver class not invoked)

### Per-spec counts

| Metric                        | Count                            |
| ----------------------------- | -------------------------------- |
| Requirements                  | 11                               |
| Implemented                   | 11 (resolver capability)         |
| Partial                       | 1 (search dependency use)        |
| Missing                       | 0                                |
| Discrepancies                 | 4                                |
| Verify scenarios              | ~45 named scenarios in verify.md |
| Dedicated resolver tests      | 59 `it` cases                    |
| Missing search-consumer tests | 5                                |

---

## Change-path conformance (search / CLI)

Configured `graph search` currently:

1. Resolves context with `resolveGraphCliContext` → `resolveCliContext` → `openSpecdHost` (`cli:host-context`, `sdk:host-context`).
2. Opens a provider with `withProvider` → `withOpenGraphProvider` (`sdk:with-open-graph-provider`, `cli:graph-cli-context`).
3. Builds `SdkHostContext` with `createGraphHostContext`, reusing the configured kernel.
4. Calls `runGraphSearch(hostContext, { ..., provider })`, which searches the caller-owned provider and leaves close to `withProvider` (`sdk:run-graph-search`).
5. Imports CLI platform symbols from `@specd/sdk` (`cli:host-context`, `sdk:composition`, `cli:entrypoint`).
6. Relies on Code Graph search to extract qualified tokens and query stored `qualified_name`; CLI does not parse `Tipo.miembro` / `::`.

Bootstrap `graph search --path` skips `resolveCliContext` / `openSpecdHost` and uses graph CLI synthetic config, then still builds an SDK host context and opens through `withOpenGraphProvider`.

---

## Contradictions between these dependency specs and change merged specs

| Topic                | Dependency spec                                                                          | Change spec                                                                                                              | Observation                                                                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider lifecycle   | `sdk:with-open-graph-provider` owns open/close                                           | `sdk:run-graph-search` uses the helper unless a caller provider is supplied; `cli:graph-search` opens via `withProvider` | Compatible if CLI supplies the already-open provider. Not a textual contradiction.                                                                                                                                     |
| Host bootstrap       | `cli:host-context` requires `resolveCliContext` / `openSpecdHost`                        | `cli:graph-cli-context` allows graph bootstrap without those helpers                                                     | Tension between dependency spec and change spec for `--path` / no-config search. Configured search follows `cli:host-context`.                                                                                         |
| Qualified names      | `code-graph:resolve-symbol-reference` defines resolver equality, outcomes, and freshness | `cli:graph-search` requires exact identity lookup of the same spellings and listing every equal symbol                   | Shared spelling rules match. Outcome/freshness contracts differ. Either search should call the resolver, or the change dependency note should say search reuses canonical spelling lookup rather than full resolution. |
| SDK barrel           | `sdk:composition` requires `normalizeFileSelectorPath`                                   | Change search forwards `--file` and does not import that helper                                                          | No change-spec contradiction; standing SDK surface gap.                                                                                                                                                                |
| SDK-only CLI imports | `cli:host-context`, `sdk:composition`, `cli:entrypoint`                                  | `cli:graph-search` / `cli:graph-cli-context`                                                                             | Current search CLI code conforms.                                                                                                                                                                                      |

---

## Batch summary

| Spec                                  | Status                                    | Requirements | Implemented | Partial | Missing | Discrepancies | Missing-test groups |
| ------------------------------------- | ----------------------------------------- | ------------ | ----------- | ------- | ------- | ------------- | ------------------- |
| `cli:host-context`                    | partial                                   | 4            | 3           | 1       | 0       | 3             | 5                   |
| `sdk:host-context`                    | implemented                               | 4            | 4           | 0       | 0       | 2             | 6                   |
| `sdk:with-open-graph-provider`        | implemented                               | 4            | 4           | 0       | 0       | 2             | 3                   |
| `sdk:composition`                     | partial                                   | 7            | 6           | 1       | 0       | 3             | 5                   |
| `code-graph:resolve-symbol-reference` | implemented resolver / partial search use | 11           | 11          | 1       | 0       | 4             | 5                   |
| **Total**                             |                                           | **30**       | **28**      | **3**   | **0**   | **14**        | **24**              |

Highest-priority findings:

1. **Search exact-lane vs `ResolveSymbolReference` (high).** Change search reuses stored `qualified_name` equality and does not invoke the resolver, so resolver freshness, coverage, and `ambiguous` / `unresolved` outcomes do not govern exact search hits. Decide whether `cli:graph-search`’s dependency on this spec requires the resolver or only the canonical spelling rules.
2. **`sdk:composition` barrel omits `normalizeFileSelectorPath` (high for the dependency spec; low for current search).** The written host-adapter export list is not fully implemented, and barrel tests do not catch it.
3. **`cli:host-context` bootstrap-entry exceptions (medium).** Config-only commands, root discovery, and graph bootstrap do not use `resolveCliContext` / `openSpecdHost`. Graph bootstrap is authorized by the change’s `cli:graph-cli-context`; the other paths are not named as exceptions in `cli:host-context`.
4. **Test gaps on host bootstrap and CLI search lifecycle (medium).** Missing `onLog`, CLI `package.json` platform-deps, `openSpecdHost` explicit-config no-fallback, and CLI-level qualified-name search tests. Graph search unit tests mock `withProvider`, so they do not prove real SDK open/close.
5. **Configured graph host context reuses kernel/config without `createSdkContext` (low).** Same-config intent appears preserved; path projection reads kernel config while provider construction closes over bootstrap config.

Configured search currently follows the intended SDK host, SDK-only import, and `withOpenGraphProvider` lifecycle. The main compliance questions for this batch are the search/resolver dependency interpretation, the missing SDK selector-helper export, and named bootstrap-entry exceptions.

---

# Verbatim partial: `_partial-code-graph-deps.md`

# Partial: code-graph dependency specs

Change: `graph-search-file-source-perf`  
Batch: depth-1 code-graph dependency specs that are **not** themselves in the change.  
Loaded with `node packages/cli/dist/index.js specs show <specId> --format text`.  
Merged change specs checked with `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format text`.  
Graph: `stale: false`, `state: current`, `contentFresh: true`, `lastIndexedAt: 2026-12-23T15:34:36.537Z`.  
Mode: read-only. Neither spec nor code is treated as automatically correct.

Focus: FileNode/DocumentNode/SymbolNode identity including `projectRelativePath`, persisted file content, search indexes, provider availability/staleness, and indexing that populates searchable content.

Change specs in this change: `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `cli:graph-cli-context`, `cli:entrypoint`.

---

## Spec: code-graph:symbol-model

### Requirements Summary

24 requirements. Search-change-relevant subset:

1. **File node** — canonical `path` `{workspace}:{relativeToCodeRoot}`; `projectRelativePath` is lookup/display and MUST NOT replace canonical identity. Listed fields omit `content` and `category`.
2. **Symbol node** — location-backed `id`; `filePath`; denormalized `projectRelativePath`; construct range and `selectionRange`. `SourceRange` is 1-based lines and 0-based columns.
3. **Document category** — `DocumentNode` searchable by content and path; identities `workspace:path`, including reserved `root:`.
4. **Logical symbol and canonical reference** — `qualified_name` is stored exact-match spelling; FTS MUST NOT be the exact-match store.
5. **First-class binding model / evidence-preserving projection** — search groups by logical identity and retains declaration evidence.
6. **SymbolKind enum** — closed broad enum used by `--kind`.
7. **Immutability / error types / coverage facts** — value objects; package errors; coverage records.

Out of change focus: file analysis, indexing lookups, relation types, scoped bindings, import declarations.

### Implementation Status

| Requirement                         | Status                          | Evidence                                                                                                                                            |
| ----------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| File identity                       | Implemented                     | `FileNode.path` is canonical. Search source-file results keep `file.path`. `--file` matching also uses `projectRelativePath`.                       |
| `projectRelativePath` denormalized  | Implemented                     | Indexer writes `projectRelativePath` onto files and symbols. Workspace test asserts `inside:src/a.ts` → `inside/src/a.ts` and parent-segment paths. |
| File `content` / `category`         | Implemented in store and search | `FileNode` has optional `content` and required `category`. Search verifies `candidate.file.content ?? ''`.                                          |
| Symbol ranges                       | Implemented                     | `createSymbolNode` stores construct and `selectionRange`. Search suppression compares match ranges with returned `selectionRange`.                  |
| Document category                   | Implemented                     | Unified search returns `DocumentNode` with `path` and `projectRelativePath`.                                                                        |
| Logical identity + `qualified_name` | Implemented                     | Exact lane uses `findLogicalSymbolsByQualifiedNames`. FTS is not identity proof.                                                                    |
| SymbolKind                          | Implemented                     | Search `--kind` still filters the closed enum.                                                                                                      |

### Discrepancies

1. **FileNode `content` and `category` are required by graph-store/search and implemented, but omitted from this spec’s File node list**
   - Spec (`code-graph:symbol-model` File node): lists `path`, `projectRelativePath`, `language`, `contentHash`, `workspace`, `description`, namespace fields.
   - Merged `code-graph:graph-store`: file nodes carry full textual content and semantic category; source-content candidates verify persisted `FileNode.content`.
   - Code: `packages/code-graph/src/domain/value-objects/file-node.ts` has optional `content` and required `category`.
   - Spec-wrong possibility: symbol-model File node is incomplete relative to graph-store.
   - Code-wrong possibility: none for search; content persistence is required by graph-store and indexer.
   - Baseline vocabulary drift. The change relies on persisted `FileNode.content` and does not contradict a prohibition.

2. **`createFileNode` defaults omitted `projectRelativePath` to `path`**
   - Spec: `projectRelativePath` is the path from the project root and is not the node identity.
   - Code: `createFileNode` sets `projectRelativePath: normalizePath(params.projectRelativePath ?? params.path)`. Test `defaults projectRelativePath to path when omitted` locks this in.
   - Spec-wrong possibility: the factory default is an undocumented convenience for tests.
   - Code-wrong possibility: a caller that omits the field can persist a workspace-relative path as `projectRelativePath`.
   - Indexer always supplies the computed project-relative path, so production indexing is not affected. Search `--file` matching would be wrong only if a stored node carried the fallback.

3. **`createSymbolNode` defaults omitted `projectRelativePath` to `filePath`**
   - Spec: symbol `projectRelativePath` is denormalized from the owning file at index time.
   - Code: omitted value becomes the (possibly workspace-prefixed) `filePath`.
   - Spec-wrong possibility: factory default for incomplete test fixtures.
   - Code-wrong possibility: a symbol written without the denormalized field would expose a non-project-relative path.
   - Indexer rewrites symbol `projectRelativePath` from the file map before persistence.

No runtime contradiction found for canonical identities, `SourceRange` fields, document identities, or `qualified_name` lookup.

### Test Coverage

- `file-node.spec.ts`: path normalization, `projectRelativePath` slash/parent segments, equality by canonical `path`, category default, namespace pairing.
- `symbol-node.spec.ts`: deterministic id, workspace-prefixed id, denormalized `projectRelativePath` when supplied.
- `document-node.spec.ts`: `root:` identity and `projectRelativePath`.
- `search-code-graph.spec.ts`: LF/CRLF-equivalent `SourceRange`s, lone-CR line 1, snippet joins, document `--file` on `projectRelativePath`, source-file canonical paths.
- CLI `graph-search.spec.ts`: structured `projectRelativePath` on files, documents, and symbols.

### Missing Tests

- Unified search asserting `FileNode.path` stays workspace-prefixed after project-relative `--file` normalization.
- Document result asserting `document.path` stays workspace/`root:` prefixed while `projectRelativePath` is unprefixed (the document `--file` test asserts canonical `path` equality only).
- Factory default of `projectRelativePath` when omitted is tested; there is no test that production index writes never take that fallback.

These are coverage gaps, not implementation contradictions.

### Spec Dependency Chain

- Depends on: `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`.
- Consumed by change spec: `code-graph:graph-store`. Search uses this vocabulary.

Consistency with change specs:

- Merged graph-store requires candidate verification against persisted `FileNode.content` and complete construct/selection ranges. Compatible with `SourceRange` / `selectionRange`. The File node list on this spec remains incomplete (discrepancy 1).
- Merged document-model still uses `workspace:path` / `root:` identities and `projectRelativePath`. Compatible.
- Merged composition still returns canonical graph identities after exact selector rewrite. Compatible.
- Merged `sdk:run-graph-search` projects canonical paths onto `projectRelativePath` without replacing graph identity. Compatible.

### Per-spec counts

- Requirements in spec: 24
- Change-relevant requirements audited: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 3 (1 vocabulary gap; 2 factory defaults)
- Missing tests: 3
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
| Warn-not-block on search     | Implemented | CLI `graph search` calls `warnGraphStale` then `runGraphSearch`. Warnings go to stderr. Search still runs.                                                                       |
| Derivation mismatch surfaced | Implemented | `warnGraphStale` prints every `health.reasonCodes` entry. Search is not blocked.                                                                                                 |
| GetGraphHealth orchestration | Implemented | `warnGraphStale` uses `provider.getGraphHealth()` only.                                                                                                                          |
| Lock location                | Implemented | `getGraphIndexLockPath(config)` returns `{configPath}/graph/index.lock`. SQLite opens `{storagePath}/graph`. CLI isolated index passes `storageRoot: context.config.configPath`. |
| Unknown not treated as stale | Implemented | `isGraphStale` returns `null` when either ref is missing. Search proceeds; health probe errors are swallowed so search remains authoritative.                                    |
| Corpus-wide diagnostics      | Implemented | Search reads persisted indexed content. CLI still warns from aggregate health before querying.                                                                                   |
| Manifest CRLF/LF             | Unchanged   | Fingerprint newline normalization is outside this change. Distinct from source-search LF/CRLF range rules.                                                                       |

`assertAvailable()` on search checks open state, index lock, and storage generation. It does not refuse VCS-stale graphs.

The change’s `core:config` delta names `{configPath}/graph` as the persistence root. That matches the implemented lock and SQLite paths and the staleness example `.specd/config/graph/index.lock` when `configPath` is `<project>/.specd/config`. This change did not move storage.

### Discrepancies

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

### Test Coverage

- `isGraphStale`, `get-graph-health.spec.ts`, fingerprint CRLF/LF tests.
- CLI `graph-search.spec.ts` asserts `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` after open exit with code 3.
- CLI `graph-search.spec.ts` does not assert `warnGraphStale` or stderr health warnings.

### Missing Tests

- `graph search` on a VCS-stale graph still lacks a CLI assertion that a warning is printed **and** results return.
- No CLI test that a swallowed health-probe error still returns search results.

### Spec Dependency Chain

- Depends on: `code-graph:graph-store`, `code-graph:indexer`, `code-graph:get-graph-health`, `code-graph:language-adapter`.
- Consumed by change specs: graph-store persists derivation metadata; composition search remains a read command; CLI search is a read command.

Consistency with change specs:

- Merged graph-store still requires persisted `lastIndexedRef` / fingerprint metadata and search over persisted content. Compatible with warn-not-block and corpus-wide diagnostics.
- Merged composition factory still derives storage from `config.configPath`. Compatible with the lock example under the config directory.
- Merged `cli:graph-search` and `cli:graph-cli-context`: busy/stale availability is provider-owned after open; no host pre-open lock probe. Compatible with this spec’s warn-not-block for VCS staleness. Generation-stale and busy remain hard failures.
- Source-search LF/CRLF range rules are a different contract from derivation-fingerprint newline normalization. Both treat LF and CRLF as equivalent in their own domains.

### Per-spec counts

- Requirements in spec: 17
- Change-relevant requirements audited: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0 change-introduced; 3 residual notes
- Missing tests: 2 residual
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
7. **Two-pass extraction / search index rebuild** — commit rebuilds semantic and content search indexes once before the store reports ready.
8. **Reference fact indexing** — every persisted source file SHALL retain the indexed textual content used for analysis; symbols keep parser-derived ranges.
9. **Bounded incremental relation construction** — at most one final rebuild covering semantic, document, spec, and source-content indexes when searchable content changed; a fully unchanged generation SHALL NOT rebuild search indexes.
10. **Bounded analysis memory** — file and document `content` streamed from disk during bulk persistence.

This change does not modify indexer sources. Search now depends on persisted `FileNode.content` and on document nodes produced by indexing.

### Implementation Status

| Requirement                              | Status                  | Evidence                                                                                                                                                                   |
| ---------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Indexer sources unchanged by this change | Implemented / untouched | Search change relies on existing indexer write path.                                                                                                                       |
| Document discovery contract              | Implemented             | Textual non-adapter files become documents; `decodeTextualContent` is used at analysis and persist.                                                                        |
| Persisted content for search             | Implemented             | Bulk persist re-reads disk and writes `FileNode.content` / `DocumentNode.content`. `index-memory-bounds.spec.ts` asserts persisted file and document content.              |
| `projectRelativePath`                    | Implemented             | Discovery maps project-relative paths; persist copies `meta.projectRelativePath`.                                                                                          |
| Search index rebuild                     | Implemented             | `rebuildSearchIndexes` is true when files/documents/specs/coverage/removals change. Unchanged run asserts `searchIndexRebuild` count 0 and `rebuildFtsIndexes` not called. |
| SQLite source-content FTS                | Implemented             | `file_content_fts` is refreshed on file write and full rebuild. `searchSourceContentCandidates` uses FTS for terms of length ≥ 3.                                          |

### Discrepancies

1. **Persisted file content is a second disk read, and a missing absolute path omits `content`**
   - Spec (Reference fact indexing): every persisted source file SHALL retain the indexed textual content used for analysis.
   - Spec (Bounded analysis memory): during bulk persistence, file and document `content` SHALL be read from disk.
   - Code: analysis hashes/decodes one read; persist does `readFileSync(absPath, 'utf-8')`. If `absolutePaths.get(meta.path)` is undefined, `content` stays undefined and the node is written without content. Read failure writes `content = ''`.
   - Spec-wrong possibility: the two indexer requirements already allow a persist-time re-read, so “content used for analysis” means the same file generation, not the same in-memory buffer.
   - Code-wrong possibility: a TOCTOU edit between analysis and persist can store content that does not match the analyzed hash/symbols; a missing path stores no content, and search then verifies against `''`.
   - Search change relies on persisted content. This is baseline indexer behaviour, not introduced by the search change. It can make source-content search miss or mis-locate matches if content is empty or drifted.

2. **Document `contentHash` is computed from a UTF-8 read, while persisted document content uses `decodeTextualContent`**
   - Spec: content hash is used for incremental diffing; textual fallback may decode UTF-16 / windows-1252.
   - Code: discovery hash uses `readFileSync(absPath, 'utf-8')`; document persist uses `decodeTextualContent`.
   - Spec-wrong possibility: hash is defined over raw/UTF-8 bytes rather than decoded text.
   - Code-wrong possibility: a UTF-16 document can have a hash that does not describe the decoded text stored for search.
   - Search still uses persisted decoded `DocumentNode.content`. Incremental skip uses the UTF-8 hash. Baseline, not change-introduced.

3. **Symbol-model File node omits `content`; indexer requires it**
   - Same vocabulary gap as symbol-model discrepancy 1. Indexer and graph-store agree that content is persisted.

No change-introduced indexer contradiction. Search continues to depend on this write path.

### Test Coverage

- `index-memory-bounds.spec.ts`: persisted file and document content after streamed persist.
- `workspace-indexing.spec.ts`: `projectRelativePath` including parent segments; unchanged run skips FTS rebuild.
- `index-project-graph-integration.spec.ts`: indexed source-content search finds a unique token in `fixture:catalog.ts`.
- `sqlite-graph-store.spec.ts`: file content column, source-content candidate search, FTS incremental updates, page clamp 512, `filePattern` on `projectRelativePath`.
- Incremental rebuild-equivalence tests exist for selected language cases.

### Missing Tests

- Persist path when `absolutePaths` has no entry for a staged file (content omitted).
- Persist-time re-read after the file changed on disk between analysis and bulk write.
- Document hash versus decoded UTF-16 content.
- Indexer-level assertion that source-content search after incremental edit returns matches from the newly persisted content (integration covers a clean index).

### Spec Dependency Chain

- Depends on: `code-graph:graph-store`, `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, `code-graph:sqlite-graph-store`, `core:config`, `core:spec-repository-port`, `core:list-workspaces`, `code-graph:document-model`, `core:get-spec-metadata`, `code-graph:resolve-symbol-reference`.
- Consumed by change spec: `code-graph:composition` (indexing populates searchable content).

Consistency with change specs:

- Merged graph-store requires persisted file content, source-content candidate query, and search-index rebuild after bulk commit. Indexer rebuilds those indexes. Compatible.
- Merged document-model still classifies textual non-adapter files as documents. Compatible.
- Merged `core:config` `{configPath}/graph` is the persistence root used by the store the indexer writes. Compatible.
- Merged composition still exposes indexing through the provider. Compatible.

### Per-spec counts

- Requirements in spec: 38
- Change-relevant requirements audited: 10
- Implemented: 8
- Partial: 2 (content retain/re-read; document hash vs decode)
- Missing: 0
- Discrepancies: 3 residual
- Missing tests: 4
- Change-spec contradictions: 0 runtime

---

## Spec: code-graph:traversal

### Requirements Summary

15 requirements. Search-change-relevant subset is small: traversal is a query-side consumer of the same symbol/file identities search uses.

1. **Impact / file impact** — `AffectedSymbol.filePath` is the workspace-prefixed file path; `affectedFiles` are unique file paths containing affected symbols.
2. **Filtered impact** — category eligibility uses file category; workspace filters use canonical workspace identities.
3. **Pure functions** — traversal reads `GraphStore` and does not mutate it.
4. **Shared relation vocabulary** — uses `SYMBOL_TRAVERSAL_RELATION_TYPES`.

Search does not call traversal. The change must not replace canonical `filePath` with `projectRelativePath` in persisted relations or symbol identifiers (symbol-model).

### Implementation Status

| Requirement                    | Status      | Evidence                                                                 |
| ------------------------------ | ----------- | ------------------------------------------------------------------------ |
| Canonical `filePath` in impact | Implemented | `analyze-impact.ts` aggregates `sym.filePath` / `symbol.filePath`.       |
| Shared traversal relation set  | Implemented | Spec and `relation-type.spec.ts` lock `SYMBOL_TRAVERSAL_RELATION_TYPES`. |
| Read-only store use            | Implemented | Traversal services take `GraphStore` for reads.                          |
| Search independence            | Implemented | `SearchCodeGraph` does not invoke traversal.                             |

### Discrepancies

No change-introduced contradiction.

Residual note:

1. **Traversal tests often use unprefixed fixture paths (`user.ts`)**
   - Spec: `filePath` is workspace-prefixed.
   - Tests: unit fixtures omit the prefix.
   - Spec-wrong possibility: unit tests are allowed to use shortened identities.
   - Code-wrong possibility: none for production indexing, which prefixes paths.

### Test Coverage

- `traversal.spec.ts`, `sqlite-wide-traversal.spec.ts`.
- Relation-type tests for the shared traversal set.

### Missing Tests

- None required by this change’s search contracts. Traversal is not on the search path.

### Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:resolve-symbol-reference`.
- Consumed by change spec: `code-graph:composition`.

Consistency with change specs:

- Merged composition still keeps traversal as a facade delegate distinct from unified search. Compatible.
- Merged graph-store still persists canonical workspace-prefixed paths. Compatible.

### Per-spec counts

- Requirements in spec: 15
- Change-relevant requirements audited: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 0 change-introduced; 1 residual test-fixture note
- Missing tests: 0 change-introduced
- Change-spec contradictions: 0

---

## Spec: code-graph:get-graph-health

### Requirements Summary

11 requirements. Change-relevant subset:

1. **Returns enriched graph health** — statistics plus `stale`, `currentRef`, `fingerprintMismatch`.
2. **Provider-owned availability** — rely on `provider.getStatistics()`; propagate busy/stale provider errors.
3. **Computes VCS staleness** — unknown (`lastIndexedRef` null) yields `stale: null`.
4. **Content freshness and coverage** — matching VCS ref does not imply fresh content.
5. **Aggregate and workspace health projection** — `state: current | stale | unknown`; latch short-circuit.
6. **Indexed-content integrity** — coverage records must match persisted file/document nodes.

CLI search uses `provider.getGraphHealth()` for warnings. Search availability uses provider `assertAvailable()`, not health `state`.

### Implementation Status

| Requirement                   | Status      | Evidence                                                                                                                                                                       |
| ----------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Enriched health result        | Implemented | `GetGraphHealthResult` extends `GraphStatistics` with stale/ref/fingerprint and content/coverage fields.                                                                       |
| Provider availability         | Implemented | `GetGraphHealth.execute` calls `provider.getStatistics()`. Provider `getStatistics` / `getGraphHealth` call `assertAvailable()`.                                               |
| VCS staleness                 | Implemented | Uses `isGraphStale`. Tests cover matching ref → `stale: false`.                                                                                                                |
| Latch short-circuit           | Implemented | Aggregate latch returns without VCS rescan. Test asserts `state: stale` and that `createVcsAdapter` is not called.                                                             |
| Integrity / coverage warnings | Implemented | Health result includes `coverageCompleteness` and `GRAPH_CONTENT_INCONSISTENT` reasons. Live `graph stats` on this repo reports `complete-with-warnings` for `file-too-large`. |
| Search warning consumer       | Implemented | `warnGraphStale` prints `reasonCodes`.                                                                                                                                         |

### Discrepancies

1. **Aggregate latch short-circuit returns `stale: null` while `state` is `stale`**
   - Spec (Returns enriched graph health): `stale` is VCS staleness per staleness-detection.
   - Spec (Aggregate latch): return stale without rescanning scopes or resources.
   - Code: latch path sets `state: Stale`, `contentFresh: false`, `reasonCodes: ['CONTENT_KNOWN_STALE', ...]`, and `stale: null`, `currentRef: null`, `fingerprintMismatch: null`.
   - Spec-wrong possibility: latch short-circuit is allowed to skip VCS comparison, so `stale` stays unknown.
   - Code-wrong possibility: a consumer that reads only `stale` would treat a known-stale graph as unknown.
   - CLI search warnings use `reasonCodes`, so search still warns. Baseline, not change-introduced.

2. **Purpose text says GetGraphHealth “centralizes lock assertion”**
   - Requirement: the use case MUST NOT call externally exposed lock helpers; it relies on `provider.getStatistics()`.
   - Code: lock assertion happens inside provider `assertAvailable()` before statistics.
   - Spec-wrong possibility: purpose wording is older than the provider-owned availability requirement.
   - Code-wrong possibility: none; availability remains provider-owned.

No change-introduced contradiction.

### Test Coverage

- `get-graph-health.spec.ts`: matching ref, latch short-circuit, busy/stale provider errors, coverage warnings, integrity cases.
- CLI search tests cover provider busy/stale after open, not health warning text.

### Missing Tests

- Latch short-circuit test does not assert `stale: null` versus `state: stale`.
- CLI search does not assert that a stale health `reasonCodes` warning is printed.

### Spec Dependency Chain

- Depends on: `code-graph:composition`, `code-graph:staleness-detection`, `core:config`, `core:list-workspaces`.
- Consumed by change specs: CLI search warnings; composition provider `getGraphHealth`.

Consistency with change specs:

- Merged `cli:graph-search`: busy and stale availability remain provider-owned. Health warnings are advisory. Compatible.
- Merged composition: provider owns availability checks. Compatible.
- Merged graph-store: persisted content/coverage support integrity assessment. Compatible.

### Per-spec counts

- Requirements in spec: 11
- Change-relevant requirements audited: 6
- Implemented: 5
- Partial: 1 (latch path leaves `stale: null`)
- Missing: 0
- Discrepancies: 2 residual
- Missing tests: 2
- Change-spec contradictions: 0

---

## Spec: code-graph:index-project-graph

### Requirements Summary

5 requirements:

1. **Executes project indexing** — `execute` calls `provider.index()` with prepared options and returns `IndexResult` unchanged.
2. **Effective size limit resolution** — one place resolves `maxFileBytes` / `largeFilePaths`; those values feed the fingerprint.
3. **Supports forced logical reindex** — forwards `force`; MUST NOT call `recreate()`.
4. **Accepts open provider and prepared inputs** — MUST NOT own storage lifecycle, locks, or process spawn.
5. **Factory wires dependencies** — `createIndexProjectGraph()` returns a stateless instance.

Search depends on this path only insofar as indexing populates searchable content. This change does not modify `IndexProjectGraph`.

### Implementation Status

| Requirement                    | Status                 | Evidence                                                                                          |
| ------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------- |
| Forwards to `provider.index()` | Implemented            | `IndexProjectGraph.execute` builds `IndexOptions` and returns the provider result.                |
| Force forwarded, no recreate   | Implemented            | `force: true` is passed through; no `recreate()` call.                                            |
| Open provider / no lifecycle   | Implemented            | Use case only calls `provider.index()`.                                                           |
| Extra optional fields          | Implemented / additive | Input also carries `derivationMismatch` and `getSpecMetadata`, which the spec list does not name. |
| Host port vs provider type     | Implemented            | Spec names `CodeGraphProvider`; code types `provider` as `CodeGraphHostPort`.                     |

### Discrepancies

1. **Input type is `CodeGraphHostPort`, spec says `CodeGraphProvider`**
   - Spec: `IndexProjectGraphInput` includes `provider: CodeGraphProvider`.
   - Code: `readonly provider: CodeGraphHostPort`.
   - Spec-wrong possibility: host port is the internal already-open facade.
   - Code-wrong possibility: the public composition type drifted from the spec name.
   - Behaviour still indexes through the open provider.

2. **Spec input list omits `derivationMismatch` and `getSpecMetadata`**
   - Spec-wrong possibility: additive fields landed after the spec list.
   - Code-wrong possibility: undocumented inputs.
   - Neither field changes search contracts.

No change-introduced contradiction.

### Test Coverage

- `index-project-graph.spec.ts`: option forwarding, force, no lifecycle.
- `index-project-graph-integration.spec.ts`: real index plus source-content search.

### Missing Tests

- None newly required by this change.

### Spec Dependency Chain

- Depends on: `code-graph:composition`, `code-graph:indexer`, `code-graph:graph-store`, `core:config`.
- Consumed by change spec: `code-graph:composition`.

Consistency with change specs:

- Merged composition still wires index orchestration separately from search. Compatible.
- Merged graph-store force/clear semantics are provider-owned; this use case only forwards force. Compatible.

### Per-spec counts

- Requirements in spec: 5
- Change-relevant requirements audited: 5
- Implemented: 5
- Partial: 0
- Missing: 0
- Discrepancies: 2 residual naming/additive-field notes
- Missing tests: 0
- Change-spec contradictions: 0

---

## Spec: code-graph:get-spec-coverage

### Requirements Summary

3 requirements:

1. **Returns spec coverage snapshot** — `specId`, `found`, covered files/symbols, unique counts. Missing spec → `found: false`, empty arrays, zero counts.
2. **Accepts open provider** — MUST NOT open or close the provider.
3. **Factory wires dependencies** — stateless instance.

Search does not call this use case. Coverage relations use canonical file/symbol identities from symbol-model.

### Implementation Status

| Requirement    | Status      | Evidence                                                                                             |
| -------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| Snapshot shape | Implemented | `GetSpecCoverage.execute` loads spec, covered files/symbols, unique target counts.                   |
| Missing spec   | Implemented | `found: false` with empty arrays.                                                                    |
| Open provider  | Implemented | Only `getSpec` / `getCoveredFiles` / `getCoveredSymbols`. Provider methods call `assertAvailable()`. |
| Host port type | Implemented | Same `CodeGraphHostPort` vs spec `CodeGraphProvider` naming as index-project-graph.                  |

### Discrepancies

1. **Input type is `CodeGraphHostPort`, spec says `CodeGraphProvider`**
   - Same naming drift as index-project-graph.
   - Spec-wrong possibility: internal host port.
   - Code-wrong possibility: public type name drifted.

No change-introduced contradiction. Search identity contracts are unaffected.

### Test Coverage

- `get-spec-coverage.spec.ts`: found coverage with unique counts; missing spec path is present in the suite.

### Missing Tests

- None newly required by this change.

### Spec Dependency Chain

- Depends on: `code-graph:composition`, `code-graph:symbol-model`.
- Consumed by: `code-graph:get-change-spec-coverage`; composition.

Consistency with change specs:

- Merged composition still exposes coverage lookups separately from search. Compatible.
- Symbol-model `COVERS_FILE` / `COVERS_SYMBOL` identities remain canonical. Compatible.

### Per-spec counts

- Requirements in spec: 3
- Change-relevant requirements audited: 3
- Implemented: 3
- Partial: 0
- Missing: 0
- Discrepancies: 1 residual naming note
- Missing tests: 0
- Change-spec contradictions: 0

---

## Spec: code-graph:get-change-spec-coverage

### Requirements Summary

5 requirements:

1. **Returns change-level coverage** — `changeName` and `specs` in manifest declaration order.
2. **Resolves change by name** — missing change throws `ChangeNotFoundError`.
3. **Delegates per-spec coverage** — one `GetSpecCoverage.execute` per `specId`.
4. **Accepts repository and provider** — MUST NOT open/close provider or mutate the change.
5. **Factory wires dependencies** — injects `GetSpecCoverage`.

Search does not call this use case.

### Implementation Status

| Requirement    | Status      | Evidence                                                                                   |
| -------------- | ----------- | ------------------------------------------------------------------------------------------ |
| Manifest order | Implemented | `Promise.all` over `change.specIds` preserves input order. Test asserts declaration order. |
| Missing change | Implemented | `changes.get` null → `ChangeNotFoundError`.                                                |
| Delegation     | Implemented | Injected `GetSpecCoverage`.                                                                |
| Read-only      | Implemented | Only `changes.get` and per-spec coverage reads.                                            |

### Discrepancies

No change-introduced contradiction. No residual discrepancy observed on the search-relevant identity contracts.

### Test Coverage

- `get-change-spec-coverage.spec.ts`: manifest order and injected delegate.

### Missing Tests

- None newly required by this change.

### Spec Dependency Chain

- Depends on: `code-graph:get-spec-coverage`, `code-graph:composition`, `core:change-repository-port`.
- Not consumed by the search change specs except through composition.

Consistency with change specs:

- No contradiction with merged search/store/composition specs.

### Per-spec counts

- Requirements in spec: 5
- Change-relevant requirements audited: 5
- Implemented: 5
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Change-spec contradictions: 0

---

## Spec: code-graph:isolated-index-worker

### Requirements Summary

16 requirements. Change-relevant subset:

1. **High-level isolated execution API** — `runIsolatedGraphIndex` with storage root, trusted task module, JSON input.
2. **Encapsulated index lock ownership** — acquire lock for the storage root before forking; release on every terminal path.
3. **Process isolation / published ESM entry** — fork the packaged child; resolve worker relative to the installed module.
4. **Internal lock handoff** — child indexing must not reacquire the same lock.

Search availability depends on this lock: provider `assertAvailable()` calls `assertGraphIndexUnlockedByStoragePath`. Indexing that populates searchable content runs through this worker from the CLI.

### Implementation Status

| Requirement       | Status      | Evidence                                                                                                      |
| ----------------- | ----------- | ------------------------------------------------------------------------------------------------------------- |
| Public API        | Implemented | `runIsolatedGraphIndex` resolves the child entry relative to `import.meta.url`.                               |
| Lock before fork  | Implemented | Supervisor acquires lock for `storageRoot` before child creation.                                             |
| CLI storage root  | Implemented | `graph index` passes `storageRoot: context.config.configPath`. Lock path is `{storageRoot}/graph/index.lock`. |
| Search busy check | Implemented | Provider `assertAvailable` asserts the same lock path via `store.storagePath`.                                |
| Tests             | Implemented | `supervisor.spec.ts` covers lock, IPC, failures, cleanup.                                                     |

### Discrepancies

No change-introduced contradiction.

Residual note:

1. **Isolated-index-worker spec depends on `sqlite-graph-store`, not `staleness-detection`**
   - Staleness-detection owns lock recovery. Isolated-worker constraints say the supervisor MUST NOT implement stale-lock detection itself.
   - Code: supervisor uses the lock helper.
   - Spec-wrong possibility: dependency list omits staleness-detection.
   - Code-wrong possibility: none observed.

### Test Coverage

- `packages/code-graph/test/infrastructure/isolated-index-worker/supervisor.spec.ts`.
- CLI search tests cover busy provider after open.

### Missing Tests

- None newly required by this change’s search contracts.

### Spec Dependency Chain

- Depends on: `code-graph:sqlite-graph-store`.
- Consumed by change spec: `code-graph:composition`. CLI index uses this worker to populate searchable content.

Consistency with change specs:

- Merged `core:config` `{configPath}/graph` matches lock and storage layout used by the worker and provider.
- Merged `cli:graph-search` / `cli:graph-cli-context`: search does not probe the lock before open; provider asserts after open. Compatible.
- Merged composition still treats lock helpers as internal. Compatible.

### Per-spec counts

- Requirements in spec: 16
- Change-relevant requirements audited: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 1 residual dependency-list note
- Missing tests: 0
- Change-spec contradictions: 0

---

## Batch summary

| Spec                                |    Reqs | Change-relevant | Implemented | Partial | Missing | Discrepancies | Missing tests | Change-spec contradictions |
| ----------------------------------- | ------: | --------------: | ----------: | ------: | ------: | ------------: | ------------: | -------------------------: |
| code-graph:symbol-model             |      24 |               7 |           7 |       0 |       0 |             3 |             3 |               1 vocabulary |
| code-graph:staleness-detection      |      17 |               7 |           7 |       0 |       0 |    3 residual |             2 |                          0 |
| code-graph:indexer                  |      38 |              10 |           8 |       2 |       0 |             3 |             4 |                          0 |
| code-graph:traversal                |      15 |               4 |           4 |       0 |       0 |    1 residual |             0 |                          0 |
| code-graph:get-graph-health         |      11 |               6 |           5 |       1 |       0 |             2 |             2 |                          0 |
| code-graph:index-project-graph      |       5 |               5 |           5 |       0 |       0 |    2 residual |             0 |                          0 |
| code-graph:get-spec-coverage        |       3 |               3 |           3 |       0 |       0 |    1 residual |             0 |                          0 |
| code-graph:get-change-spec-coverage |       5 |               5 |           5 |       0 |       0 |             0 |             0 |                          0 |
| code-graph:isolated-index-worker    |      16 |               4 |           4 |       0 |       0 |    1 residual |             0 |                          0 |
| **Total**                           | **134** |          **51** |      **48** |   **3** |   **0** |        **16** |        **11** |           **1 vocabulary** |

### Highest-priority findings

1. **Search depends on persisted `FileNode.content`, while `code-graph:symbol-model` File node still omits `content` and `category`.** Merged `code-graph:graph-store` and the indexer require those fields. Treat as spec vocabulary drift unless the File node list is updated. Search implementation verifies persisted content and does not read live files.

2. **Indexer persist can omit or empty `FileNode.content`.** Missing `absolutePaths` leaves `content` undefined; read failure writes `''`. Search then verifies against `candidate.file.content ?? ''`, so source-content matches can disappear. Specs require both “content used for analysis” and “re-read from disk at persist”. Decide whether persist-time re-read is the intended source of truth and whether omitted content is allowed.

3. **CLI `graph search` warn-not-block is implemented but untested.** Staleness-detection requires search to warn and still return results. `warnGraphStale` prints health reason codes and swallows probe errors. Add a CLI assertion if that contract must stay visible.

4. **GetGraphHealth latch short-circuit reports `state: stale` with `stale: null`.** Search warnings use `reasonCodes`, so CLI search still warns. Consumers that read only `stale` can miss a known-stale graph.

5. **Document incremental hash may not describe decoded document text.** Hash uses a UTF-8 read; persisted/searchable document content uses `decodeTextualContent`. UTF-16 documents are the risk case.

No change-introduced runtime contradiction was found between these dependency specs and the merged search/store/composition/document-model/config/CLI specs. Identity remains canonical `workspace:path`; `projectRelativePath` is the lookup/display form; provider availability stays lock/generation based; VCS staleness remains warn-not-block.

---

# Verbatim partial: `_partial-globals.md`

# Partial compliance audit: project-wide globals and remaining depth-1 core deps

- **Change:** `graph-search-file-source-perf`
- **Change path:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **Report dir:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf/reports/20261223-180413`
- **Batch:** `_partial-globals`
- **Mode:** change audit of assigned globals/deps against the change implementation and merged change specs
- **CLI:** `node packages/cli/dist/index.js ...`
- **Graph:** `state: current`, `stale: false`, `lastIndexedRef: f0a04e4ad`, `contentFresh: true`
- **Working tree:** implementation, tests, and docs for this change are uncommitted. Graph queries were used for discovery; source, tests, and docs were then read from the working tree.
- **Audit rule:** neither spec nor code is treated as automatically correct. Discrepancies list both interpretations.
- **User decision already recorded:** file-search line endings are a scoped `cli:graph-search` rule. Lone CR is **not** a line break because Tree-sitter does not treat CR as a line break. `default:_global/cross-platform` still says text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. This tension is reported below with both sides. The recorded user decision does **not** make the global spec disappear.
- **DB location:** derived directories are `{configPath}/graph` and `{configPath}/tmp`. Live SQLite DB is `{configPath}/graph/code-graph.sqlite`. This change aligns `core:config` to that location and does not move the DB.

Assigned specs:

1. `default:_global/architecture`
2. `default:_global/conventions`
3. `default:_global/cross-platform`
4. `default:_global/testing`
5. `default:_global/docs`
6. `default:_global/error-handling-conventions`
7. `default:_global/eslint`
8. `default:_global/logging`
9. `default:_global/continuous-integration`
10. `core:vcs-adapter-port`
11. `core:spec-id-format`

Merged change specs consulted via `changes spec-preview`: `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `cli:graph-cli-context`, `cli:entrypoint`.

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

Merged verify scenario **Lone CR stays inside the line**:

> GIVEN indexed source content `ab\rneedle` whose only `\r` is a lone CR  
> WHEN source-content search runs for `needle`  
> THEN the match range stays on line 1  
> AND the `\r` immediately before `needle` does not increment the start column  
> AND `startColumn` is `2`

Change design (`design.md` non-goals):

> No graph-wide lone-CR line breaks. Symbol lines, parser locations, symbol snippets, spec/document snippet ranges, `.gitignore` parsing, and `pyproject.toml` scanning stay as they are.
>
> Do not amend `default:_global/cross-platform`. File-search line endings are a scoped rule on `cli:graph-search`.

### Evidence from implementation

Working-tree `createLineIndex` is at `packages/code-graph/src/application/use-cases/search-code-graph.ts:621`. Graph search resolved the same helper (HEAD line 621).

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
- `_global/cross-platform` verify scenario “CRLF checkout does not change identity” is about hashes, but the requirement sentence is broader than hashes.

### Interpretation B — change spec and implementation are a scoped line-model (spec-wrong vs code-wrong: **global spec may be over-broad**)

If the global sentence is read as a portability rule for identity/hashes plus “do not treat CRLF and LF as different text”, while source-location numbering may follow the parser’s line model, then:

- Hash/marker normalization already treats lone CR as LF (`normalizeNewlines`).
- File-search locations follow Tree-sitter / archived file search: only LF and CRLF start a new line.
- Merged `cli:graph-search` records that scoped rule and explicitly leaves hash/marker normalization to `_global/cross-platform`.
- The user decision to keep current lone-CR behaviour matches this reading, Tree-sitter, and archived file search.

Supporting evidence for B:

- `_global/cross-platform` verify scenarios for line endings are hash identity, BOM, and UTF-8 writes — none require lone-CR source line numbers.
- `_global/testing` lone-CR sentence is scoped to “logical text identity” (hashes and marker files).
- Symbol/parser locations already do not treat CR as a line break; making only file search do so would split graph location models.
- Design explicitly refuses a graph-wide lone-CR line-break change and refuses to amend the global spec.

### Finding

This is a **cross-spec consistency finding**, not a silent implementation drift from the merged change spec. Implementation, tests, and docs match merged `cli:graph-search`. They do **not** match a literal reading of `_global/cross-platform` “CRLF, lone CR, and LF are equivalent” if that sentence governs source line numbering. Reviewers must choose whether to:

1. amend `_global/cross-platform` (and possibly `_global/testing`) to scope lone-CR equivalence to identity/hashes, or
2. change file-search locations so lone CR starts a new line, which would also require parser/symbol location work the design currently excludes.

The recorded user decision explains current behaviour. It does not retire the global requirement.

---

## 1. `default:_global/architecture`

### Requirements Summary

Hexagonal layers (`domain` / `application` / `infrastructure`, optional `composition`); domain purity; application uses ports only; rich entities; value objects hide structure; ports with shared construction are abstract classes; stateless domain services are functions; manual DI; composition is the only layer that imports infrastructure; YAML validated at the infrastructure boundary; adapter packages contain no business logic; no circular package deps; CLI may depend on `@specd/guide` only as a delivery adapter; curated public barrels; hosts import `@specd/sdk`.

### Implementation Status with evidence

Change-touched production files stay inside existing layers:

- `SearchCodeGraph` lives in `packages/code-graph/src/application/use-cases/search-code-graph.ts`. It imports `GraphStore` and domain value objects/services. It does not import infrastructure or composition.
- SQLite `filePattern` filtering lives in `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`.
- `createCodeGraphProvider` lives in composition, derives storage from `config.configPath`, and is the construction path required by `code-graph:composition`.
- CLI `search.ts`, `with-provider.ts`, and `index.ts` import `@specd/sdk`. `packages/cli/package.json` declares `@specd/sdk` and does not declare `@specd/core` or `@specd/code-graph`.
- `withProvider` delegates lifecycle to `withOpenGraphProvider` from the SDK.
- `SearchCodeGraph` receives `GraphStore` through its constructor (manual DI).
- No new package dependency or cycle was introduced by this change.

No change-touched domain entity or value-object rewrite was required. `LineIndex` is a private application helper, not a domain value object.

### Discrepancies

None found in change-touched code against this global spec.

Observation (not a change-introduced violation): `createCodeGraphProvider` still imports `createVcsAdapter` from `@specd/core`. That is allowed for `@specd/code-graph`; the host-import rule applies to CLI/MCP.

### Test Coverage

Architecture scenarios are compiler/lint/package-manifest checks rather than change-specific unit tests. CLI package manifest still matches “CLI depends on SDK not core”.

### Missing Tests

No change-specific architecture test is missing for this batch. Layer-boundary enforcement is owned by ESLint (`default:_global/eslint`).

### Spec Dependency Chain / change-spec consistency

- `code-graph:graph-store` and `code-graph:composition` depend on `default:_global/architecture`. Merged composition still requires `createCodeGraphProvider(config)` to derive the storage root from `config.configPath`. Implementation matches.
- `core:config` depends on architecture. Derived `{configPath}/graph` is a config/composition concern, not a layering change.
- Merged change specs do not contradict architecture.

### Per-spec counts

- Requirements audited: 16
- Conformant / N/A to this change: 16
- Discrepancies: 0
- Missing tests: 0

---

## 2. `default:_global/conventions`

### Requirements Summary

Strict TypeScript; ESM only; named exports; kebab-case files; tests in mirrored `test/` with `.spec.ts`; no `any`; explicit public return types; errors extend `SpecdError`; underscore backing fields; lazy collection loading (metadata before content); immutability preference.

### Implementation Status with evidence

- `tsconfig.base.json` has `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module: NodeNext`.
- Change-touched sources use kebab-case names (`search-code-graph.ts`, `with-provider.ts`, `handle-error.ts`).
- No `export default`, `: any`, or `as any` in change-touched production files (`search-code-graph.ts`, `search.ts`, `index.ts`, `with-provider.ts`).
- Public helpers added or kept in this change have explicit return types (`createLineIndex`, `matchesSearchFilePattern`, `formatFromArgv`, `withProvider`, `handleError`).
- Tests remain under `packages/*/test/**/*.spec.ts`.
- Graph search still returns snippets derived from persisted `FileNode.content`. Merged `code-graph:graph-store` requires persisted content so snippets can be built without re-reading disk. The conventions lazy-loading rule is aimed at collection `list()`/`search()` returning metadata; graph search is a content-search API whose owning specs require snippets and match text.

### Discrepancies

**D-CONV-1 — `any` in a change-touched CLI test**

- Evidence: `packages/cli/test/handle-error.spec.ts` lines 300–301 use `(customError as any).specd` and `(customError as any).code`.
- Interpretation A (code wrong): conventions forbid `any` in all packages unless a package spec overrides; the test should use a typed Specd-like object.
- Interpretation B (spec/test practice): the conventions verify scenarios talk about function signatures and production `any`; tests are often treated as exempt in practice, and this cast existed to exercise the `specd: true` discriminator. The file was modified by this change (`handle-error.spec.ts` is in the working-tree diff).

**D-CONV-2 — lazy loading vs graph search payloads (pre-existing, still in scope)**

- Interpretation A (code/change specs wrong): conventions say `search()` returns metadata/reference types only, with content fetched explicitly.
- Interpretation B (owning specs govern): `code-graph:graph-store` and `cli:graph-search` require snippets, match text, and optional `--spec-content`. Those package specs override the generic collection pattern for this API.

### Test Coverage

Convention rules are mainly compiler/lint. Change tests live in the required `test/` layout.

### Missing Tests

No dedicated conventions test is required for this change. D-CONV-1 is a test-code issue, not a missing test.

### Spec Dependency Chain / change-spec consistency

Change specs do not override conventions except insofar as graph-search owning specs require content-bearing search results. No merged change spec authorizes `any`.

### Per-spec counts

- Requirements audited: 10
- Conformant: 8
- Discrepancies: 2 (one test `any`; one lazy-loading tension)
- Missing tests: 0

---

## 3. `default:_global/cross-platform`

### Requirements Summary

Equivalent behaviour on macOS/Linux/Windows; host paths via `node:path`; logical identifiers stored with `/`; no case-sensitive filesystem assumptions; disk names Windows-valid; **text read from disk parsed so CRLF, lone CR, and LF are equivalent**; hashes/markers LF-normalized; UTF-8 without BOM; no `os.EOL` for persisted files; portable process spawning; no POSIX-only permission/symlink enforcement; atomic replace and retry; home/temp from OS APIs; env names case-insensitive; platform checks isolated.

### Implementation Status with evidence

**Paths**

- SQLite store opens `{storagePath}/graph/code-graph.sqlite` with `path.join`.
- Config tests build expected graph/tmp paths with `path.join`.
- Exact `--file` selectors go through `normalizeFileSelectorPath` / `normalizeRelativePath`, which rewrite `\` to `/`.
- Wildcard `--file` selectors skip exact resolution (`CodeGraphProviderImpl.search` returns early when `hasWildcard(input.filePattern)`). Wildcard matching then uses `matchesSearchFilePattern`, which builds an anchored case-insensitive regex from the raw pattern and tests it against stored `/`-normalized paths. It does not rewrite `\` to `/`.

**Line endings**

- LF/CRLF file-search ranges and snippets are implemented as equivalent.
- Lone CR is not a line break. See the consistency section above.
- Hash helpers still LF-normalize CRLF and lone CR.

**Other rules**

- Change-touched code does not spawn shells, use `os.EOL` for persisted files, hardcode `/tmp` in production, or introduce platform-specific branches.

### Discrepancies

**D-XP-1 — lone CR vs “CRLF, lone CR, and LF are equivalent”** (primary)

See the consistency section. Both interpretations remain open. User decision does not remove the global requirement.

**D-XP-2 — wildcard `--file` does not normalize Windows separators**

- Evidence: exact selectors normalize backslashes (`resolve-graph-selector.ts` `normalizeRelativePath`). Wildcard selectors bypass that path. `matchesSearchFilePattern` and the SQLite copies of the same regex test the raw pattern against `path` / `projectRelativePath`.
- Interpretation A (code wrong): `_global/cross-platform` requires path comparison of logical identifiers to use forward slashes. A Windows user passing `--file packages\sdk\**` would not match stored `packages/sdk/...`. This change expanded wildcard `--file` to symbols, files, and documents, so the gap is in the changed surface.
- Interpretation B (spec/docs incomplete): merged `cli:graph-search` says exact selectors accept canonical, project-relative, and absolute forms, and wildcards keep case-insensitive pattern semantics. It does not explicitly require backslash wildcards. Docs examples use `/`. If wildcard selectors are treated as glob text rather than filesystem paths, the implementation matches the change spec and the global path rule may be aimed at host filesystem APIs.

**D-XP-3 — `_global/testing` requires tests for line-ending production rules**

Covered under testing. LF/CRLF and lone-CR file-search tests exist; they lock Interpretation B, not Interpretation A.

### Test Coverage

- LF vs CRLF identical ranges/snippets: `search-code-graph.spec.ts` 968–1176, 1211+.
- Lone CR stays on line 1 / column 2: 1103–1130 and snippet 1178–1208.
- Hash CRLF identity: existing fingerprint/staleness tests.
- Config path derivation uses `path.join` and `os.tmpdir()`.
- No test feeds a backslash wildcard `--file` through search.

### Missing Tests

- Wildcard `--file` with `\` separators (Windows path form).
- If Interpretation A of D-XP-1 is chosen: tests that lone-CR copies produce the same line numbers as LF copies.

### Spec Dependency Chain / change-spec consistency

- Merged `cli:graph-search` is consistent with implementation and inconsistent with a literal global line-ending sentence.
- Merged `core:config` `{configPath}/graph` is path-portable; docs now show `.specd/config/graph`.
- `code-graph:composition` storage-root derivation uses `config.configPath`; SQLite joins `graph` with `path.join`.

### Per-spec counts

- Requirements audited: 11
- Conformant: 8
- Discrepancies: 2 (lone CR consistency; wildcard backslash matching) plus testing follow-through
- Missing tests: 1–2 depending on lone-CR decision

---

## 4. `default:_global/testing`

### Requirements Summary

Vitest; mirrored `test/` `.spec.ts`; unit tests mock ports; full port mocks; infrastructure tests use unique `os.tmpdir()` dirs and cleanup; POSIX and Windows compatible tests; `node:path` for filesystem paths; remap POSIX fixture keys; Windows branches via `path.win32` or stubbed platform; portable spawn commands; logical text identity treats CRLF and lone CR as LF; Windows-safe unreadable-file fixtures; tests verify `_global/cross-platform`; given/when/then naming; no snapshots.

### Implementation Status with evidence

- New/updated tests are Vitest `.spec.ts` files under package `test/` trees.
- Config-loader tests use `os.tmpdir()`, `path.join`, and `afterEach` cleanup.
- SQLite tests use `mkdtempSync(join(tmpdir(), ...))`.
- Process-level CLI test uses `fileURLToPath`, `join`, and `execFile` of `process.execPath` — portable.
- LF/CRLF identity tests exist for file search.
- Lone-CR tests exist and lock the change spec, not global lone-CR line breaks.

### Discrepancies

**D-TEST-1 — lone CR identity vs file-search tests**

- Interpretation A: `_global/testing` requires CRLF **and lone CR** equivalent to LF when logical text identity matters, and requires tests of `_global/cross-platform` line-ending rules. File-search tests currently assert lone CR is **not** equivalent to a line break.
- Interpretation B: the testing sentence is scoped to hashes and marker files. File-search tests correctly lock the scoped `cli:graph-search` line model. Hash tests already treat lone CR as LF.

**D-TEST-2 — hardcoded POSIX paths in a change-adjacent CLI test**

- Evidence: `packages/cli/test/commands/graph-cli-context.spec.ts` lines 76–86 mock `rootDir` as `'/repository'` and call `resolveGraphCliContext({ repoPath: '/repository/packages/cli' })`.
- Interpretation A (test wrong): testing spec forbids hardcoded POSIX absolute paths when the host may use another layout.
- Interpretation B (acceptable mock): these strings are in-memory VCS mock values, not real temp directories. The same file’s new host-context test does not use those paths. The bootstrap test itself was not the main change, but the file is in the working-tree diff.

**D-TEST-3 — given/when/then naming is incomplete**

- Many existing tests still use unstructured `it('...')` titles. New tests added by this change mix styles: some use `given ... when ... then ...` (`graph-search.spec.ts` 1145; several `search-code-graph.spec.ts` cases), others do not (`handle-error.spec.ts` “emits structured JSON when `--format json` is present with an invalid format”).
- Interpretation A: naming requirement applies to behaviour tests in this change.
- Interpretation B: the project historically uses mixed titles; only new tests should be held to the pattern, and several new tests already follow it.

**D-TEST-4 — no Windows-separator `--file` test**

See D-XP-2. `_global/testing` requires tests that exercise platform-specific path branches.

### Test Coverage

Strong coverage for the change’s LF/CRLF contract, lone-CR scoped rule, document/symbol/file `filePattern` on `projectRelativePath`, CLI structured format errors, and host-context format-aware errors.

### Missing Tests

- Backslash wildcard `--file` matching.
- If Interpretation A of the line-ending rule is chosen: lone-CR vs LF location identity.
- Optional: rewrite POSIX mock paths in `graph-cli-context.spec.ts` through `path.resolve` if those strings are considered host paths.

### Spec Dependency Chain / change-spec consistency

Testing depends on architecture, conventions, and cross-platform. The change specs add LF/CRLF and lone-CR file-search scenarios. Those scenarios are implemented and tested. They conflict with a broad reading of testing’s lone-CR identity sentence.

### Per-spec counts

- Requirements audited: 9
- Conformant: 5
- Discrepancies: 4
- Missing tests: 2

---

## 5. `default:_global/docs`

### Requirements Summary

Docs live under `docs/` with the prescribed tree; guide frontmatter; Code Graph prominently documented, including `--documents`, `--files`, `--specs`; CLI command docs; **output contract changes MUST update corresponding documentation in the same change**; `docs/cli/cli-reference.md` updated when flags/JSON/TOON shape change; SDK collection frontmatter; JSDoc on symbols; no stale public-contract docs left behind.

### Implementation Status with evidence

Working-tree docs updated by this change:

- `docs/cli/graph.md`
- `docs/cli/cli-reference.md`
- `docs/guide/code-graph.md`
- `docs/code-graph/services.md` (`storageRoot` example now `.specd/config/graph`)

`docs/cli/graph.md` search options now list `--file` and `--snippet`. Compact file matches are documented as `line`, `col`, `text`. LF/CRLF equivalence and lone-CR non-break are documented. `--file` is documented as a path filter for symbols, source files, and documents, matching canonical path or `projectRelativePath`.

`docs/cli/cli-reference.md` has the full search option table, including `--file`, `--snippet`, `--docs`, `--detailed`, compact `omitted`, and detailed `omittedCounts`.

`docs/guide/code-graph.md` documents `--file`, `--snippet`, source-file `line`/`col`/`text`, and the lone-CR rule. Frontmatter is present (`title`, `description`, `sidebar_position`).

`docs/guide/configuration.md` already documents `{configPath}/graph` and `{configPath}/tmp`. `docs/guide/code-graph.md` stores the graph in `.specd/config/graph/`.

Guide Code Graph page still covers document search, source file search, spec search, impact, and related workflows.

### Discrepancies

**D-DOCS-1 — `docs/cli/graph.md` search section is thinner than `cli-reference.md` and the change spec’s documentation requirement**

Merged `cli:graph-search` declaration-text requirement:

> The CLI `--help` schema, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` SHALL document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors. Those documents SHALL describe compact JSON/TOON omission as `omitted` and detailed JSON/TOON omission as `omittedCounts`. `docs/cli/graph.md` and `docs/cli/cli-reference.md` SHALL list `--file` as a search path filter for symbols, source files, and documents.

Current `docs/cli/graph.md` search options omit `--exclude-path`, `--exclude-workspace`, and `--spec-content`. The search intro still says “symbols, files, and specifications” and does not mention documents, while the options table does list `--documents`. The phrase “universal selectors” does not appear.

- Interpretation A (docs incomplete): `_global/docs` requires command docs and same-change output-contract updates. The dedicated command page should list the search flags the command accepts, including documents in the purpose sentence.
- Interpretation B (cli-reference is the exhaustive table): `_global/docs` requires a corresponding doc file, not that every flag appear on both `graph.md` and `cli-reference.md`. `graph.md` now covers the flags this change emphasized (`--file`, `--snippet`) and the compact schema. `cli-reference.md` remains the exhaustive flag table.

**D-DOCS-2 — compact `omitted` MAY-omit wording is uneven**

- `docs/cli/graph.md` states compact JSON/TOON MAY omit `omitted` when every count is zero and there is no `expandCommand`.
- `docs/cli/cli-reference.md` states that MAY-omit rule in the prose at line 1433, but the later schema bullet at 1454 says compact output “always includes `meta` … plus `omitted`”.
- `docs/guide/code-graph.md` compact JSON example shows `omitted` with a non-zero count and does not mention the empty-omit case.

- Interpretation A (docs wrong): `_global/docs` requires output-contract docs to match the command. The MAY-omit rule is part of merged `cli:graph-search`.
- Interpretation B (acceptable summary): the MAY-omit case is an optional empty object; examples show the non-empty case. `cli-reference.md` already states the MAY rule once.

**D-DOCS-3 — docs repeat the lone-CR scoped rule**

Docs match merged `cli:graph-search`. They inherit D-XP-1 if the global line-ending sentence governs source locations.

### Test Coverage

No automated docs test was inspected as part of this batch. CLI help schema in `search.ts` documents compact JSON/TOON including `omitted?`.

### Missing Tests

None required by `_global/docs` itself. Documentation gaps above are review findings.

### Spec Dependency Chain / change-spec consistency

`cli:graph-search` documentation requirements are largely met on `cli-reference.md` and `guide/code-graph.md`. `graph.md` meets the `--file` listing requirement and the compact schema / lone-CR notes, with the thinner option table noted above. `core:config` path change is reflected in `docs/code-graph/services.md` and existing configuration docs.

### Per-spec counts

- Requirements audited: 12 (docs tree, guide, CLI docs, Code Graph prominence, output-contract updates, cli-reference, SDK collection frontmatter on touched package docs, JSDoc cross-ref)
- Conformant: 9
- Discrepancies: 3
- Missing tests: 0

---

## 6. `default:_global/error-handling-conventions`

### Requirements Summary

User-facing errors follow the Specd Error Contract (`Error`, `specd: true`, `code`, message); core errors extend `SpecdError`; dependent packages extend `SpecdError` and SHOULD have a package base class; `UPPER_SNAKE_CASE` codes; actionable messages; optional metadata; JSDoc on error classes; use cases document `@throws`. Generic `Error` is allowed only for system/unexpected failures. Domain logic MUST NOT use generic `Error` for expected validation.

### Implementation Status with evidence

- `InvalidFormatError` extends `SpecdCliError` extends `SpecdError`, code `INVALID_FORMAT`.
- `parseFormat` throws `InvalidFormatError`.
- `parseGraphKinds` throws `CliValidationError` for invalid kinds.
- `handleError` emits structured JSON/TOON for Specd-like errors and preserves `code`.
- `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` map to exit 3.
- Process-level `index.ts` now passes argv-derived format into `handleError`, so `--format json --format invalid` can still emit structured stdout.
- `withProvider` now constructs host context inside `try` and reports failures through `handleError(err, format)`.

Remaining CLI rewraps in `search.ts`:

```ts
if (isTypedCliError(err)) handleError(err, opts.format)
cliError(err instanceof Error ? err.message : 'invalid --kind value', opts.format, 1)
```

Untyped failures become `CLI_ERROR`. Typed failures keep their code.

### Discrepancies

**D-ERR-1 — residual generic rewrap path in `graph search`**

- Interpretation A (code wrong): `_global/error-handling-conventions` and merged `cli:entrypoint` require typed validation errors. A fallback `cliError(..., 'CLI_ERROR')` hides a more specific code if a helper throws a generic `Error`.
- Interpretation B (acceptable boundary): current `--kind` and context helpers throw typed errors, so the fallback is only for unexpected failures. `cliError` still emits structured stdout for json/toon. The change’s stated goal was to stop rewrapping typed errors; that path now preserves typed errors.

**D-ERR-2 — `CliErrorOptions` JSDoc is empty**

This is primarily an ESLint/JSDoc issue; error-handling JSDoc requirement applies to error **classes**, which `InvalidFormatError` and `SpecdCliError` satisfy.

### Test Coverage

- `handle-error.spec.ts`: `InvalidFormatError` structured JSON; process-level `--format json --format invalid` expects `INVALID_FORMAT` and exit 1.
- `graph-cli-context.spec.ts`: host-context construction failure with `--format json` emits structured stdout and does not open the provider.
- Formatter unit test still asserts `INVALID_FORMAT`.

### Missing Tests

- `--format toon` process-level invalid-format structured output (json path is covered).
- Assertion that `graph search --kind` invalid values keep `CLI_VALIDATION_ERROR` rather than `CLI_ERROR`.

### Spec Dependency Chain / change-spec consistency

- `cli:entrypoint` depends on this global spec. Merged entrypoint requires typed CLI errors and structured json/toon stdout. Implementation moved toward that contract.
- `cli:graph-cli-context` requires format-aware host-context failure reporting. Implementation matches.
- Change specs do not contradict the Specd Error Contract.

### Per-spec counts

- Requirements audited: 7
- Conformant: 6
- Discrepancies: 1 residual rewrap (plus JSDoc counted under eslint)
- Missing tests: 2

---

## 7. `default:_global/eslint`

### Requirements Summary

No `any`; named exports; explicit public return types; kebab-case filenames; JSDoc on all functions/classes/types/interfaces including internals, with `@param`, `@returns`, `@throws`; layer-boundary `no-restricted-imports`; tests exempt from JSDoc; lint before commit.

### Implementation Status with evidence

Change-touched production files use kebab-case, named exports, and explicit public return types. `formatFromArgv` has JSDoc with `@param` and `@returns`. `createLineIndex` / `LineIndex` methods have JSDoc. Application search code does not import infrastructure.

This audit did not run `pnpm lint`. Findings below are from source inspection.

### Discrepancies

**D-LINT-1 — empty JSDoc on `CliErrorOptions`**

- Evidence: `packages/cli/src/handle-error.ts` lines 12–15:

```ts
/**
 *
 */
interface CliErrorOptions {
```

- Interpretation A (code wrong): ESLint JSDoc rule requires a description on interfaces in source files.
- Interpretation B (pre-existing / not introduced): the empty block may predate this change; `handle-error.ts` itself is not in the working-tree production diff, while `index.ts` / tests around it are. If lint currently passes, the rule may not be enforced on this interface.

**D-LINT-2 — `as any` in `handle-error.spec.ts`**

Tests are exempt from JSDoc, not from `any`. See D-CONV-1.

### Test Coverage

ESLint is the enforcement mechanism. No change-specific lint test.

### Missing Tests

None beyond running lint in CI (`pnpm typecheck` / test do not replace lint; CI spec currently lists build, typecheck, test — lint is a pre-commit concern).

### Spec Dependency Chain / change-spec consistency

ESLint depends on conventions. Change specs do not relax JSDoc or `any`.

### Per-spec counts

- Requirements audited: 6
- Conformant: 4
- Discrepancies: 2
- Missing tests: 0

---

## 8. `default:_global/logging`

### Requirements Summary

Console-compatible logger (`log`/`info`/`debug`/`warn`/`error`); `log` aliases `info`; fatal/trace mapping; level semantics; production code SHOULD avoid direct `console` logging in favour of the logging abstraction.

### Implementation Status with evidence

- `handleError` uses `Logger.error` and `Logger.isLevelEnabled('debug')` for unexpected failures.
- Change-touched search/use-case/CLI files do not call `console.log/warn/error`.
- Pre-existing CLI `console.warn` remains in `cli-context.ts` / `load-config.ts`; those files are outside this change’s production diff.

### Discrepancies

None introduced by this change.

### Test Coverage

Handle-error tests cover debug-gated stack traces. No new logging API.

### Missing Tests

None for this change.

### Spec Dependency Chain / change-spec consistency

Change specs do not add logging requirements. No contradiction.

### Per-spec counts

- Requirements audited: 5
- Conformant: 5
- Discrepancies: 0
- Missing tests: 0

---

## 9. `default:_global/continuous-integration`

### Requirements Summary

Tracked `.github/workflows/ci.yml`; same job on macOS, Ubuntu, and Windows; matrix enforces cross-platform contract; runs on PRs and `main`; pnpm 10.6.5, Node 22, frozen lockfile; `pnpm build`, `typecheck`, `test` in that order; listed Vitest packages; no mcp/public-web tests; no changeset publish.

### Implementation Status with evidence

`.github/workflows/ci.yml` still matches the spec: three OS matrix, frozen install, build → typecheck → test. This change does not modify the workflow.

New tests are ordinary Vitest tests in `@specd/cli`, `@specd/code-graph`, `@specd/core`, and `@specd/sdk`, so they are inside the CI test set. Windows CI is the gate for D-XP-2 if a backslash `--file` path is used on Windows; current tests do not exercise that input.

This audit did not execute CI.

### Discrepancies

None in the workflow file. Cross-platform test gaps are reported under testing/cross-platform, not as a CI-spec violation.

### Test Coverage

CI spec is satisfied by the tracked workflow. Change tests will run when CI runs.

### Missing Tests

None required by the CI spec itself.

### Spec Dependency Chain / change-spec consistency

CI depends on testing and cross-platform. No change spec alters CI. If D-XP-1 or D-XP-2 is a real Windows failure, CI is the required gate and the runner must not be excluded.

### Per-spec counts

- Requirements audited: 6
- Conformant: 6
- Discrepancies: 0
- Missing tests: 0

---

## 10. `core:vcs-adapter-port`

### Requirements Summary

`VcsAdapter` abstract class with `cwd`; `rootDir`, `branch`, `isClean`, `ref`, `refAt`, `show`, `modifiedFiles`, `identity`, static `detect`; null fallback; public export; backend-neutral modified-file semantics.

### Implementation Status with evidence

This change does not modify the VCS port or adapters.

Graph bootstrap still uses the port through the SDK:

- `resolveGraphCliContext` imports `createVcsAdapter` from `@specd/sdk` and calls `rootDir()`.
- `createCodeGraphProvider` still wires `createVcsAdapter` into indexing composition.

Search itself does not call VCS. `cli:graph-cli-context` bootstrap still depends on a resolved VCS root.

### Discrepancies

None. The change neither weakens nor reimplements the port.

Observation: `graph-cli-context.spec.ts` mocks `createVcsAdapter` / `rootDir`. That is a consumer test, not a port-contract change.

### Test Coverage

Port contract tests are outside this change. Consumer bootstrap test exists.

### Missing Tests

None required by this change against the VCS port.

### Spec Dependency Chain / change-spec consistency

`core:config` depends on `core:vcs-adapter-port` because configuration bounding uses VCS. Merged `core:config` still uses VCS-root metadataPath derivation as a kernel responsibility. No change-spec contradiction.

CLI graph context imports the adapter factory from `@specd/sdk`, which matches architecture’s host import rule. The port spec’s “import from `@specd/core`” sentence is the core public API rule; hosts are separately required to use the SDK.

### Per-spec counts

- Requirements audited: 12
- Conformant / untouched: 12
- Discrepancies: 0
- Missing tests: 0

---

## 11. `core:spec-id-format`

### Requirements Summary

Canonical `workspace:capabilityPath`; bare-path shorthand normalized by core; unknown workspace rejection; parse rules; Windows device-name rejection; shared workspace/segment validators; syntax errors; single `parseSpecId`; use cases validate; adapters must not normalize spec IDs; patterns/schema references use dedicated parsers; persisted IDs fully qualified.

### Implementation Status with evidence

This change does not modify spec-ID parsing.

- CLI `graph search` does not call `parseSpecId`.
- Search results may include spec IDs as opaque strings from the graph (`specId` on spec hits). Display uses those values.
- `--file` / `filePattern` is a path glob, not a spec ID. Canonical graph paths such as `core:src/foo.ts` are workspace-prefixed file identities, not spec IDs.
- `core:config` still depends on this spec for workspace names and `parseSpecPattern`. Merged config keeps that dependency. This change’s config delta is the derived graph directory wording, not workspace-name rules.

### Discrepancies

None found. Path selectors containing `:` are graph identities; spec-id-format’s “colon separates workspace and capability path” rule is not applied to file selectors by this change, which matches existing graph path identity rather than spec IDs.

### Test Coverage

No new spec-ID tests. Existing search tests use graph file identities and spec IDs as fixtures.

### Missing Tests

None required by this change against spec-id-format.

### Spec Dependency Chain / change-spec consistency

`core:config` depends on `core:spec-id-format`. Merged config still requires workspace names and prefixes to follow that spec. `cli:graph-search` does not depend on spec-id-format. No contradiction.

### Per-spec counts

- Requirements audited: 14
- Conformant / untouched: 14
- Discrepancies: 0
- Missing tests: 0

---

## Batch summary

### Totals

| Spec                                         | Requirements audited | Conformant | Discrepancies | Missing tests |
| -------------------------------------------- | -------------------: | ---------: | ------------: | ------------: |
| `default:_global/architecture`               |                   16 |         16 |             0 |             0 |
| `default:_global/conventions`                |                   10 |          8 |             2 |             0 |
| `default:_global/cross-platform`             |                   11 |          8 |             2 |           1–2 |
| `default:_global/testing`                    |                    9 |          5 |             4 |             2 |
| `default:_global/docs`                       |                   12 |          9 |             3 |             0 |
| `default:_global/error-handling-conventions` |                    7 |          6 |             1 |             2 |
| `default:_global/eslint`                     |                    6 |          4 |             2 |             0 |
| `default:_global/logging`                    |                    5 |          5 |             0 |             0 |
| `default:_global/continuous-integration`     |                    6 |          6 |             0 |             0 |
| `core:vcs-adapter-port`                      |                   12 |         12 |             0 |             0 |
| `core:spec-id-format`                        |                   14 |         14 |             0 |             0 |
| **Batch**                                    |              **108** |     **93** |        **14** |       **5–6** |

Discrepancy count treats the lone-CR issue once per spec that states the rule (`cross-platform`, `testing`, and docs that restate the scoped exception).

### Highest-priority findings

1. **Lone CR vs `_global/cross-platform` (and `_global/testing`)** — Highest priority. Merged `cli:graph-search`, implementation, tests, and docs keep a lone CR inside the line and even suppress its column (`ab\rneedle` → line 1, column 2). The global spec still says disk text MUST be parsed so CRLF, lone CR, and LF are equivalent. Both interpretations are recorded above. The user decision explains current behaviour and does not retire the global requirement. Reviewers must either scope the global sentence or change the line model.

2. **Wildcard `--file` does not normalize `\` to `/`** — Cross-platform path comparison risk on the surface this change expanded. Exact selectors normalize; wildcards skip resolution and match the raw pattern. No test covers a backslash wildcard.

3. **Docs completeness on `docs/cli/graph.md`** — `--file` / `--snippet` / compact schema / lone CR are present. Search options still omit some flags that `cli-reference.md` lists, and the search intro omits documents. Compact `omitted` MAY-omit wording is uneven across the three docs.

4. **CLI error-path residuals** — Structured format errors and host-context failures are improved and tested. `graph search` still has a generic `cliError` fallback that would emit `CLI_ERROR` if a helper threw an untyped error.

5. **Lower-priority hygiene** — `as any` in `handle-error.spec.ts`; empty JSDoc on `CliErrorOptions`; POSIX mock paths in `graph-cli-context.spec.ts`; mixed test titles.

### Change-spec consistency snapshot

| Change spec                 | Global/dep consistency                                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli:graph-search`          | Matches implementation/docs for LF/CRLF and scoped lone CR. Conflicts with a literal `_global/cross-platform` lone-CR reading. Docs requirement largely met, with `graph.md` thinner than `cli-reference.md`. |
| `sdk:run-graph-search`      | Forwards `file`/`filePattern`. No global contradiction.                                                                                                                                                       |
| `code-graph:graph-store`    | `filePattern` on canonical path and `projectRelativePath` implemented and tested. Architecture layering preserved.                                                                                            |
| `core:config`               | `{configPath}/graph` and `{configPath}/tmp` match implementation, config tests, and docs. Still depends on VCS port and spec-id-format without contradiction.                                                 |
| `code-graph:composition`    | Storage root from `config.configPath`; wildcard `filePattern` matching implemented.                                                                                                                           |
| `code-graph:document-model` | Document `filePattern` implemented and tested.                                                                                                                                                                |
| `cli:graph-cli-context`     | `withProvider` now reports host-context failures through format-aware `handleError`.                                                                                                                          |
| `cli:entrypoint`            | Process-level format recovery and typed `INVALID_FORMAT` structured output implemented and tested.                                                                                                            |

This audit did not modify code or specs. It did not run the test suite or CI.
