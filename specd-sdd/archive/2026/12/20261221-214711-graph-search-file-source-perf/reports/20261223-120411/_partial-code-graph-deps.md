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
