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
