# Partial audit: code-graph change specs

- Change: `graph-search-file-source-perf`
- Mode: change
- Specs: `code-graph:graph-store`, `code-graph:composition`, `code-graph:document-model`
- Graph: current (`stale: false`, `lastIndexedAt: 2026-12-24T08:56:47.177Z`)
- Spec source: `changes spec-preview` for the three change specs; `specs show` for depth-1 deps and globals
- Independent re-checks requested by the coordinator:
  1. `filePattern` matching canonical path or `projectRelativePath`
  2. 512 candidate page fill after filter
  3. `storageRoot` = `configPath` and SQLite opens `{storagePath}/graph`
  4. LF/CRLF identical ranges
  5. lone CR not a line break vs `_global/cross-platform` (user deferred lone CR)

Neither spec nor code is treated as automatically correct. Both interpretations are recorded for each discrepancy.

---

# Spec: code-graph:graph-store

## Requirements Summary

The previewed spec defines the abstract `GraphStore` port and the observable persistence/search contract used by indexing, traversal, and CLI queries. Change-touched requirements:

- **Search with primary-identity prioritization**: `searchSymbols` and `searchDocuments` honour `filePattern` against the canonical path and `projectRelativePath`. Filters apply before the result limit. `filePattern` is a case-insensitive glob with `*` wildcards.
- **Source-content search candidates**: candidate input carries a bounded page size (store fetch bound, not the caller category limit). SQLite clamps page size to 512. When `filePattern` is present, a candidate remains only when the pattern matches the file canonical path or `projectRelativePath`. The candidate query does not carry snippet preference. Snippets are built by the application use case from persisted `FileNode.content`.
- **Minimum graph semantics**: file nodes carry canonical workspace-prefixed paths and `projectRelativePath`.

Unchanged requirements still in scope for a whole-spec audit: port shape, lifecycle, recreation/clear, generation tracking, atomic upsert/remove, query methods, filtered impact, batched reads, summaries, statistics, spec upsert, bulk operations, reference/coverage persistence, member semantics, incompatible store handling, freshness persistence, bulk indexing, contract fields, incoming dependencies, contract-aware search, semantic reader, scoped coverage replacement.

## Implementation Status

| Requirement                                                              | Status                                                                    | Evidence                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphStore port                                                          | Implemented                                                               | `GraphStore` is an abstract class in `packages/code-graph/src/domain/ports/graph-store.ts` with `storagePath` constructor. SQLite adapter lives under `infrastructure/sqlite/`.                                                                                                                                                         |
| Minimum graph semantics                                                  | Implemented                                                               | File/document/symbol/spec persistence and `projectRelativePath` round-trip in the shared store contract.                                                                                                                                                                                                                                |
| Connection lifecycle / recreation / clear / generation                   | Implemented (unchanged by this change)                                    | SQLite `open()` prepares `{storagePath}/graph`; `recreate()`/`clear()` covered by store tests.                                                                                                                                                                                                                                          |
| Atomic upsert, addRelations, removeFile, spec upsert                     | Implemented (unchanged)                                                   | Contract suite in `packages/code-graph/test/domain/ports/graph-store.contract.ts`.                                                                                                                                                                                                                                                      |
| Query methods / filtered impact / batched reads / summaries / statistics | Implemented (unchanged)                                                   | Same contract suite and SQLite store tests.                                                                                                                                                                                                                                                                                             |
| Search with primary-identity prioritization                              | Implemented for the change delta                                          | SQLite `searchSymbols` keeps a row when the anchored glob matches `row.file_path` or `row.project_relative_path`, then slices. SQLite `searchDocuments` does the same for `row.path` or `row.project_relative_path` before `slice(0, limit)`. In-memory double uses the same dual-path keep rule.                                       |
| Source-content search candidates                                         | Implemented                                                               | `SourceContentCandidateQuery` has `limit`, optional `cursor`, `filePattern`, and no snippet field. SQLite clamps with `Math.min(query.limit, 512)`. When `filePattern` is set, SQLite scans FTS chunks, keeps rows matching `path` or `project_relative_path`, then pages the filtered set so a 512-row page can fill after the filter. |
| Remaining persistence/search requirements                                | Implemented (unchanged; no regression found on the search path inspected) | Worker protocol forwards `SearchOptions` / candidate query unchanged.                                                                                                                                                                                                                                                                   |

Independent re-check: **filePattern matching canonical or projectRelativePath**

- SQLite `compileSearchFilePattern` / `matchesSearchFilePattern` (`sqlite-graph-database.ts` ~174–187): escape `.`, `*` → `.*`, anchor `^$`, case-insensitive, backslash → `/`.
- `searchSymbols` (~1996–2003): keep when `file_path` or `project_relative_path` matches; filter before `slice`.
- `searchDocuments` (~2265–2276): keep when `path` or `project_relative_path` matches; filter before `slice`.
- `searchSourceCandidates` (~2420–2444): when `filePattern` is set, keep when `path` or `project_relative_path` matches, then `matchedRows.slice(offset, offset + fetchLimit)`.
- In-memory `searchSymbols`, `searchDocuments`, `searchSourceContentCandidates` apply the same dual-path glob before the result limit.

Independent re-check: **512 candidate page fill after filter**

- Unfiltered path: `pageLimit = Math.min(query.limit, 512)`, fetch `pageLimit + 1`, return `nextCursor` when more rows remain.
- Filtered path: scan unfiltered FTS/short-query chunks of 512 until `matchedRows.length >= offset + fetchLimit` or the corpus is exhausted, then slice the **matched** rows. A project-relative wildcard can therefore fill 512 matching candidates even when earlier FTS rows fail the path filter.
- Application `SearchCodeGraph.searchFiles` always requests `limit: 512` and exhausts `nextCursor`.

Independent re-check: **storageRoot = configPath and SQLite opens `{storagePath}/graph`**

- Store constructor comment: `storagePath` is the “Root path owning `graph/` and `tmp/` directories.”
- `SQLiteGraphDatabase.open`: `graphDir = join(storagePath, 'graph')`, `dbPath = join(this.graphDir, 'code-graph.sqlite')`.
- Live tree: `.specd/config/graph/code-graph.sqlite` exists; `.specd/graph` does not.

## Discrepancies

### D-GS-1 — `filePattern` filter is TypeScript post-query, not SQL `LIMIT`

- **Spec interpretation**: “All filters … are applied before the result limit.” The port JSDoc on `searchSymbols` / `searchDocuments` also says filters are applied “before LIMIT in the query — no post-query filtering needed.” Filtered-impact separately forbids loading an unrestricted candidate set and removing rows in TypeScript.
- **Code interpretation**: SQLite symbol and document search load the FTS/identity candidate set, filter in TypeScript (including dual-path `filePattern`), then slice to `limit`. Source-content search with `filePattern` scans FTS chunks in TypeScript and pages the filtered list. Observable results honour the filter before the returned limit.
- **If the spec is right**: a stricter reading of “in the query” / “no post-query filtering” would require SQL predicates. Impact-query language does not apply to search, but the port JSDoc overclaims.
- **If the code is right**: the requirement is about observable filter-before-limit semantics, which the implementation satisfies. Ranking SQL is unchanged, as design required.
- **Severity**: low for observable contract; informational for JSDoc drift.

### D-GS-2 — Source-content `filePattern` scan can walk the unfiltered FTS corpus

- **Spec interpretation**: “It MUST NOT scan and return every stored file to the application layer for ordinary searches.” Candidate output is a bounded page.
- **Code interpretation**: the application still receives at most 512 filtered candidates. Internally, a selective `filePattern` may scan many unfiltered FTS rows to fill that page.
- **If the spec is right**: a pathological selector could make one page request scan the whole FTS hit list.
- **If the code is right**: the prohibition is about returning every file across the adapter boundary; filling a filtered page is required so `packages/sdk/**` still returns SDK files.
- **Severity**: low. Design explicitly required filter-before-page-fill.

### D-GS-3 — Search line ranges treat lone CR as a non-break (tension with `_global/cross-platform`)

- **Spec interpretation (graph-store)**: search results return 1-based line ranges from source content. The store spec does not define the line-break alphabet.
- **Spec interpretation (`_global/cross-platform`)**: “Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.”
- **Code interpretation**: SQLite symbol snippets split with `content.split(/\r?\n/)`. Document `calculateLineRange` uses `split(/\r?\n/)`. Lone CR stays inside the line. LF and CRLF produce the same line numbers.
- **User decision**: keep archived lone-CR non-break; do not amend `_global/cross-platform` in this change.
- **Severity**: medium as a documented global tension; not an implementation bug against this change’s scoped decision.

### D-GS-4 — `excludePaths` still match canonical path only

- **Spec interpretation**: `excludePaths` are “glob patterns to exclude by file path.” After this change, `filePattern` matches canonical path or `projectRelativePath`.
- **Code interpretation**: SQLite source-content exclusion still uses `lower(f.path) NOT GLOB lower(?)`. Symbol/document `matchesExclude` also keys off canonical path. A project-relative exclude glob may not drop the same files a project-relative `filePattern` would select.
- **If the spec is right**: “file path” after this change could mean either identity form, matching the new `filePattern` rule.
- **If the code is right**: exclude globs historically targeted canonical graph paths; this change did not rewrite exclusion.
- **Severity**: low / baseline, unless reviewers treat dual-path matching as now applying to every path filter.

## Test Coverage

| Scenario / behaviour                                                      | Coverage                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Document search honours `filePattern` before limit                        | Covered: contract `honours document filePattern before the result limit`; SQLite `honours document filePattern before the result limit`. Pattern used is `docs/cli/*` against `projectRelativePath`.                                                          |
| Symbol search honours `filePattern` on `projectRelativePath` before limit | Covered: contract + SQLite `packages/sdk/**`.                                                                                                                                                                                                                 |
| Source-content candidates honour `filePattern` on `projectRelativePath`   | Covered: contract + SQLite.                                                                                                                                                                                                                                   |
| 512 page fill after project-relative filter                               | Covered: contract `fills the source-content page after filtering projectRelativePath matches` (limit 2); SQLite `fills a 512-row source-content page after a project-relative filePattern filter` (520 CLI + 513 SDK files, limit 512, `nextCursor` defined). |
| SQLite clamp above 512                                                    | Covered: SQLite `clamps a source-content candidate page size above 512` with 513 files and `limit: 513`.                                                                                                                                                      |
| Candidate query has no snippet field                                      | Covered at use-case spy, not as a store-port assertion.                                                                                                                                                                                                       |
| Shared store contract runs against built-in backends                      | Covered by `graph-store.contract.ts`.                                                                                                                                                                                                                         |

## Missing Tests

- Canonical-path `filePattern` for `searchDocuments` / `searchSymbols` / `searchSourceContentCandidates` (for example `sdk:src/**` or `root:docs/cli/*`). Current store tests use project-relative wildcards.
- Exact canonical `filePattern` on store symbol/document search (use-case tests cover exact canonical selectors after provider rewrite).
- Lone-CR document/symbol snippet line ranges (global tension; user deferred).
- `excludePaths` against `projectRelativePath`.

## Spec Dependency Chain / global consistency

- Depends on `code-graph:symbol-model`, `default:_global/architecture`, `code-graph:staleness-detection`, `code-graph:document-model`.
- Architecture: abstract port in `domain/ports/`, adapter in `infrastructure/`. Consistent.
- Document-model: document search `filePattern` against canonical `path` or `projectRelativePath` matches the store contract.
- Staleness-detection: lock path example `.specd/config/graph/index.lock` matches `join(storagePath, 'graph', 'index.lock')` when `storagePath` is `configPath`.
- `_global/cross-platform` line-ending rule vs lone-CR non-break: see D-GS-3. Hash/marker LF normalization is a different contract from search line numbers.
- `_global/testing`: store tests use temp dirs and explicit assertions; no snapshots observed on the inspected search tests.
- `_global/conventions`: inspected matchers use named helpers and JSDoc.
- Archived `core:config` still names `{specdPath}/graph`. This change’s `core:config` preview names `{configPath}/graph`. Graph-store itself does not name the derived directory; SQLite layout `{storagePath}/graph` is compatible with composition passing `configPath` as `storagePath`.

## Summary counts

- Requirements reviewed: 32
- Implemented: 32
- Partial: 0
- Missing: 0
- Discrepancies: 4 (1 medium tension deferred by user, 3 low)
- Missing-test items: 4

---

# Spec: code-graph:composition

## Requirements Summary

Composition exposes `CodeGraphProvider`, `createCodeGraphProvider`, package barrels, lifecycle, host use cases, and the unified search surface. Change-touched requirements:

- **Factory function**: primary overload derives the graph storage root from `config.configPath`.
- **Code Graph-orchestrated search surface**: one multi-category search; shared filters include `filePattern` for symbols, source files, and documents. Exact file filters normalize from canonical workspace-relative, config/project-relative, or absolute form to one graph file or one document when unique. Wildcard filters remain patterns. A wildcard `filePattern` matches a symbol, source file, or document when the pattern matches that resource’s canonical graph path or `projectRelativePath`.

Unchanged requirements: facade operations, Pass 1 wiring, filtered impact, package exports, public/internal entry points, lifecycle, `@specd/core` dependency, host use cases, symbol-reference surface, resolution-aware impact, adapter-backed normalization.

## Implementation Status

| Requirement                                                                                                                     | Status                                                                                                | Evidence                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CodeGraphProvider facade                                                                                                        | Implemented                                                                                           | `CodeGraphProviderImpl` delegates search to `SearchCodeGraph`.                                                                                                                                                                                                                              |
| Pass 1 / filtered impact / exports / entry points / lifecycle / core dependency / host use cases / resolver / impact / adapters | Implemented (unchanged by this change; no regression found on the search/composition files inspected) | Existing provider tests.                                                                                                                                                                                                                                                                    |
| Factory function                                                                                                                | Implemented                                                                                           | `createCodeGraphProvider`: `storagePath = isSpecdConfig(options) ? options.configPath : options.storagePath`. SQLite then opens `{storagePath}/graph`.                                                                                                                                      |
| Code Graph-orchestrated search surface                                                                                          | Implemented                                                                                           | `CodeGraphProviderImpl.search` leaves wildcards as patterns (`hasWildcard`). Unique exact selectors rewrite to one file (`exactFile: true`) or one document (canonical path, `exactFile` unset). `SearchCodeGraph` applies dual-path `filePattern` to symbols, source files, and documents. |

Independent re-check: **filePattern matching canonical or projectRelativePath**

- Provider: wildcard `filePattern` is not expanded through `resolveFileSelector`.
- Use case `executeSymbols`: keep a group when a declaration `location.filePath` or `location.projectRelativePath`, a hit `symbol.filePath` or `symbol.projectRelativePath`, or a public-binding `surface` / surface `projectRelativePath` matches.
- `exactQualifiedTargets`: same dual-path keep, including surface `projectRelativePath`.
- `searchFiles`: after each candidate page, skip a file whose `path` and `projectRelativePath` both fail the matcher.
- Documents: store filter plus use-case safety net on `document.path` or `document.projectRelativePath`, before category limit.

Independent re-check: **512 page fill**

- `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512`. `searchFiles` pages until the store is exhausted. Later-page ranking test still present.

Independent re-check: **storageRoot = configPath; SQLite opens `{storagePath}/graph`**

- Factory JSDoc and implementation derive storage from `config.configPath`.
- CLI isolated index passes `storageRoot: context.config.configPath`.
- Lock helper: `join(resolve(storagePath), 'graph', 'index.lock')`; `getGraphIndexLockPath(config)` uses `config.configPath`.
- `docs/code-graph/services.md` example: `storageRoot: '/absolute/path/to/.specd/config'`.
- Isolated-index-worker spec: storage root derives the shared index lock. Consistent with `configPath` as the root that owns `graph/`.

Independent re-check: **LF/CRLF identical ranges**

- Owned by `SearchCodeGraph` / `createLineIndex`, reached through provider unified search. Tests compare LF and CRLF copies for ranges, ranking, counts, and snippets.

## Discrepancies

### D-CO-1 — Lone CR line model vs `_global/cross-platform`

- Same tension as D-GS-3. Composition search returns file ranges produced by `LineIndex`, which treats only `\n` and `\r\n` as breaks.
- Change design: keep archived file-search behaviour; do not amend the global spec.
- **Severity**: medium documented tension; user deferred.

### D-CO-2 — Archived `core:config` still names `{specdPath}/graph`

- **Spec interpretation (archived `core:config`)**: graph persistence root is `{specdPath}/graph`.
- **Spec interpretation (this change’s `core:config` preview and composition factory requirement)**: storage root is `config.configPath`; derived persistence is `{configPath}/graph`.
- **Code interpretation**: factory uses `config.configPath`; SQLite opens `{configPath}/graph`; live DB is `.specd/config/graph/code-graph.sqlite`.
- **If archived core:config is right**: composition and SQLite would be opening the wrong directory. Live layout contradicts that reading.
- **If composition/implementation/change preview are right**: archived `core:config` is stale until this change archives.
- **Severity**: low during the change (preview already aligned); must archive with `core:config`.

### D-CO-3 — Provider `hasWildcard` treats `?` and `[` as patterns; matchers only expand `*`

- **Spec interpretation**: wildcard filters “remain patterns”; `filePattern` “supports `*` wildcards”.
- **Code interpretation**: `hasWildcard` is true for `*`, `?`, or `[`. `matchesSearchFilePattern` only replaces `*`. A selector containing `?` stays a pattern and is matched as a literal `?`.
- **If the spec is right**: only `*` is a documented wildcard; `?`/`[` handling is extra and inconsistent.
- **If the code is right**: `?`/`[` prevent exact-selector rewrite, which may be intentional for glob-like input.
- **Severity**: low; not introduced as a documented `*` dialect change.

### D-CO-4 — Composition search requirement vs barrel `searchDocuments`

- **Spec interpretation**: unified search applies `filePattern` to documents. Lower-level `searchDocuments` may remain for compatibility.
- **Code interpretation**: `CodeGraphProviderImpl.searchDocuments` forwards `SearchOptions` to the store. After the store honours `filePattern`, the lower-level method inherits the filter. Unified `search` adds a second keep check.
- No observable contradiction found.

## Test Coverage

| Scenario                                                    | Coverage                                                                                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| One provider call owns unified search                       | Covered: `exposes one unified Code Graph-owned search operation`.                                                             |
| Exact config-relative file selector keeps every occurrence  | Covered: `normalizes an exact config-relative search file and keeps every occurrence`.                                        |
| Unique exact document selector rewrites without `exactFile` | Covered: `normalizes a unique exact document selector without setting exactFile` using project-relative `docs/cli/search.md`. |
| Factory from `SpecdConfig` opens and queries                | Covered: `can be instantiated from SpecdConfig`. Does not assert on-disk `{configPath}/graph`.                                |
| Project-relative wildcard on symbols and source files       | Covered at use-case tests, not at `provider.search`.                                                                          |
| Document `filePattern`                                      | Covered at use-case `filePattern: 'docs/cli/*'`. Provider document test uses an exact selector, not a wildcard.               |
| Isolated index `storageRoot`                                | CLI passes `config.configPath`; docs show `.specd/config`.                                                                    |

## Missing Tests

- `provider.search` with project-relative wildcard `filePattern` for symbols and source files (composition verify scenario “Unified search applies a project-relative wildcard filePattern”).
- `provider.search` with wildcard document `filePattern`.
- Exact selector forms at unified search: canonical and absolute, for both files and documents. Config-relative file and project-relative document are covered.
- Factory test asserting SQLite file location `{config.configPath}/graph`.
- Wildcard selector remains a pattern and keeps the per-file cap (use-case wildcard file search exists; provider-level assertion not found).

## Spec Dependency Chain / global consistency

- Depth-1 deps: symbol-model, graph-store, indexer, traversal, architecture, get-graph-health, index-project-graph, get-spec-coverage, get-change-spec-coverage, resolve-symbol-reference, isolated-index-worker.
- Graph-store dual-path `filePattern` is required for the composition wildcard rule. Store and use case now agree.
- Document-model search category matches composition document `filePattern`.
- Resolve-symbol-reference: `resolveFileSelector` accepts project-relative and absolute forms and returns files and documents. Composition exact-selector rewrite uses that resolver. Consistent.
- Isolated-index-worker: `storageRoot` derives the lock. Implementation uses `configPath`, lock file under `{storageRoot}/graph/index.lock`. Consistent with SQLite layout.
- Indexer / traversal / health / coverage host use cases: not modified by the search delta; no contradiction found.
- Architecture: composition is the wiring layer; `SearchCodeGraph` depends on `GraphStore`. Consistent.
- `_global/docs`: `docs/code-graph/services.md` storage-root example is `.specd/config`, matching implementation.
- `_global/cross-platform`: D-CO-1.

## Summary counts

- Requirements reviewed: 13
- Implemented: 13
- Partial: 0
- Missing: 0
- Discrepancies: 3 (1 medium deferred tension, 1 low archive-order/stale archived config, 1 low wildcard dialect)
- Missing-test items: 5

---

# Spec: code-graph:document-model

## Requirements Summary

- **DocumentNode properties**: `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`.
- **Reserved root namespace**: project-global `graph.includePaths` files not owned by a workspace use `root:<project-relative-path>` and `workspace: root`.
- **Textual classification fallback**: no language adapter + textual content → `DocumentNode`; binary skipped; filesystem `specsPath` excluded from document discovery; workspace-owned files are not duplicated as `root:` documents.
- **Search category**: documents are a first-class search category. Unified search `filePattern` keeps documents whose canonical `path` or `projectRelativePath` matches. Wildcards are case-insensitive. Exact selectors accept canonical workspace-relative, config/project-relative, and absolute forms.

## Implementation Status

| Requirement                     | Status      | Evidence                                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties         | Implemented | `DocumentNode` / `createDocumentNode` expose the five fields and normalize `\` to `/`.                                                                                                                                                                                                                                          |
| Reserved root namespace         | Implemented | Indexer assigns project-global identities; size-limit tests observe `root:docs/huge.md`.                                                                                                                                                                                                                                        |
| Textual classification fallback | Implemented | No adapter + `decodeTextualContent` → document; binary → skip / `non-text-content`. Specs-path exclusion and no `root:` duplicate covered in `workspace-indexing.spec.ts`. Textual no-adapter files are stored as documents and also recorded as coverage `unsupported` / `no-language-adapter`; they still produce no symbols. |
| Search category                 | Implemented | `searchDocuments` is a store/provider method. Unified search admits `documents`. `filePattern` filters on `path` or `projectRelativePath` in SQLite, in-memory store, and `SearchCodeGraph.execute`. Exact unique document selectors rewrite to the canonical document path.                                                    |

Independent re-check: **filePattern matching canonical or projectRelativePath**

- Document-model change text requires both path forms. Store and use case implement that keep rule.
- Use-case test uses `filePattern: 'docs/cli/*'`, which matches `projectRelativePath` `docs/cli/search.md` and would not match canonical `root:docs/cli/search.md` unless the matcher also tried `projectRelativePath` (it does).

Independent re-check: **LF/CRLF and lone CR**

- Document search line ranges use `calculateLineRange` → `split(/\r?\n/)`. LF and CRLF agree; lone CR is not a line break. Document-model does not state a line-break rule. Cross-platform does.

## Discrepancies

### D-DM-1 — Document line ranges vs `_global/cross-platform` lone CR

- Same deferred tension as D-GS-3 / D-CO-1. Document snippets/ranges follow `\r?\n`, not lone CR.
- **Severity**: medium documented tension; user deferred.

### D-DM-2 — Coverage status `unsupported` / `no-language-adapter` for textual documents

- **Spec interpretation**: a textual file with no adapter becomes a `DocumentNode` and does not produce symbols.
- **Code interpretation**: the indexer writes the `DocumentNode` and records coverage `unsupported` with reason `no-language-adapter`.
- **If the spec is right**: coverage wording is outside document-model; document identity still holds.
- **If the code is right**: coverage describes adapter support, not document identity.
- **Severity**: informational. Not a search-delta failure.

### D-DM-3 — Exact document selector forms

- **Spec interpretation**: exact selector accepts canonical, config/project-relative, and absolute forms.
- **Code interpretation**: `resolveFileSelector` tries direct canonical lookup, then project-relative file and document lookup after `toProjectRelativePath` (absolute paths under `projectRoot` become project-relative). Provider rewrites a unique document hit to the canonical path.
- Implementation supports the three forms. Tests currently lock the project-relative document form.

## Test Coverage

| Scenario                                            | Coverage                                                                               |
| --------------------------------------------------- | -------------------------------------------------------------------------------------- |
| DocumentNode required properties                    | Covered: `document-node.spec.ts`.                                                      |
| Text file with no adapter becomes DocumentNode      | Covered: `workspace-indexing.spec.ts` markdown document.                               |
| Binary skipped                                      | Covered: coverage `non-text-content`; discover-files binary filter; size-limit `.png`. |
| Filesystem-backed spec file not indexed as document | Covered: `excludes filesystem-backed spec roots from document discovery`.              |
| Workspace-owned file not duplicated as `root:`      | Covered: `does not duplicate workspace-owned files under root identities`.             |
| Documents searchable separately                     | Covered: store `searchDocuments` tests; use-case documents category + `filePattern`.   |
| Document search honours `filePattern`               | Covered: use-case, SQLite, and contract tests with project-relative wildcards.         |
| Exact document selector                             | Covered at provider for project-relative form.                                         |

## Missing Tests

- Verify scenario “Global file identity uses `root:` prefix” with `package.json` → `root:package.json` and `workspace: root`. No `root:package.json` assertion found.
- Document `filePattern` using a canonical selector such as `root:docs/cli/*`.
- Exact document selector in canonical and absolute forms at unified search.
- Provider/use-case document search without `filePattern` returning only documents (partially covered by store tests and unified search empty-documents assertion).

## Spec Dependency Chain / global consistency

- Depends on `code-graph:symbol-model`, `code-graph:graph-store`, `core:config`.
- Graph-store document `filePattern` dual-path rule matches this spec’s search-category requirement.
- `core:config` reserved `root` workspace name matches the document-model constraint.
- Indexer spec owns discovery; document-model classification matches indexer behaviour for textual/binary/spec exclusion.
- `_global/cross-platform` path normalization: `createDocumentNode` stores `/` separators. Consistent with logical identifiers using forward slashes.
- `_global/cross-platform` line endings: D-DM-1.

## Summary counts

- Requirements reviewed: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 3 (1 medium deferred tension, 1 informational coverage-status note, 1 test-only exact-form gap recorded under missing tests rather than a code failure)
- Missing-test items: 4

---

# Batch summary

## Independent re-verification results

| Check                                                             | Result                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `filePattern` matches canonical path **or** `projectRelativePath` | **Pass** in SQLite `searchSymbols`, `searchDocuments`, `searchSourceCandidates`; in-memory double; `SearchCodeGraph` symbol/file/document keep rules; public-binding surfaces also try surface `projectRelativePath`.                                                                                                                                                                            |
| 512 candidate page fill after filter                              | **Pass**. SQLite filtered scan fills from matched rows before OFFSET/LIMIT. SQLite test builds 520 non-matching + 513 matching files and asserts a 512-row SDK page plus `nextCursor`. Contract test asserts fill at smaller limit.                                                                                                                                                              |
| `storageRoot` = `configPath`; SQLite opens `{storagePath}/graph`  | **Pass**. Factory uses `config.configPath`. SQLite `join(storagePath, 'graph')`. Isolated index CLI passes `config.configPath`. Lock file `{storageRoot}/graph/index.lock`. Docs example `.specd/config`. Live DB `.specd/config/graph/code-graph.sqlite`.                                                                                                                                       |
| LF/CRLF identical ranges                                          | **Pass** for file search. `createLineIndex` starts a new line only after `\n`. Tests assert identical ranges/snippets and `ab\r\nX` → line 2 column 0.                                                                                                                                                                                                                                           |
| Lone CR not a line break vs `_global/cross-platform`              | **Tension remains**. Implementation and this change’s intended file-search model keep lone CR inside the line (`ab\rneedle` → line 1, column 2). `_global/cross-platform` says CRLF, lone CR, and LF are equivalent when parsing text from disk. User deferred lone CR; design says do not amend the global spec. Report as unresolved global tension, not as a change-delta implementation bug. |

## Cross-cutting findings

1. Dual-path `filePattern` is implemented end-to-end for symbols, source files, and documents.
2. SQLite source-content filtering is a TypeScript scan that fills the page after the path filter; observable 512-page contract holds.
3. Storage layout is `{configPath}/graph`. Composition, SQLite, isolated index, lock helper, and `docs/code-graph/services.md` agree. Archived `core:config` still says `{specdPath}/graph` until this change archives.
4. Search/snippet line numbering is LF/CRLF-equivalent and lone-CR-preserving across file, symbol, and document paths.
5. `excludePaths` remain canonical-path filters; they were not widened to `projectRelativePath`.

## Aggregate counts

| Spec                        | Requirements | Implemented | Discrepancies | Missing-test items |
| --------------------------- | ------------ | ----------- | ------------- | ------------------ |
| `code-graph:graph-store`    | 32           | 32          | 4             | 4                  |
| `code-graph:composition`    | 13           | 13          | 3             | 5                  |
| `code-graph:document-model` | 4            | 4           | 3             | 4                  |
| **Batch**                   | **49**       | **49**      | **10**        | **13**             |

No change-delta requirement in these three specs was found unimplemented. Remaining issues are global line-ending tension (deferred), archive-time `core:config` wording, JSDoc/SQL-vs-TypeScript filter placement, exclusion-path identity, wildcard dialect, and test gaps around canonical/absolute selectors and provider-level project-relative wildcards.
