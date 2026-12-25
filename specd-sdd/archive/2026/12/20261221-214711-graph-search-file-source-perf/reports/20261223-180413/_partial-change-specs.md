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
