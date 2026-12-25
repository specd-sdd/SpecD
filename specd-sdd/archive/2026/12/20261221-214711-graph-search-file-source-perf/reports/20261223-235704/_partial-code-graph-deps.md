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
