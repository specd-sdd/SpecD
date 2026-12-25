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
