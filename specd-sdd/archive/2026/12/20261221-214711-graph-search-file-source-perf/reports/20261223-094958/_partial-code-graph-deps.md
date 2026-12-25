# Partial: code-graph depth-1 dependencies (graph-search focus)

Change: `graph-search-file-source-perf`  
Scope: graph-search-relevant requirements of depth-1 deps that are **not** in the change. Specs loaded with `specs show`. Graph store internals were not re-audited.  
Focus: unified `provider.search`, document results, selectors/file identity, staleness warnings.  
Graph: `stale: false`, `state: current`.

---

# Partial: code-graph:composition

## Requirements Summary

Search-relevant requirements audited:

1. **CodeGraphProvider facade** — querying includes `getDocument`, FTS, and search; each composite operation performs exactly one availability/staleness validation before bounded fan-out.
2. **Lifecycle management** — callers MUST `open()` before query/search.
3. **Host use cases** — search remains a facade delegate; host use cases MUST NOT replace `provider.search`.
4. **Symbol-reference provider surface** — selector resolution distinguishes unique/ambiguous/missing; empty selectors reject with `INVALID_GRAPH_SELECTOR`.
5. **Adapter-backed reference normalization** — unanchored `Tipo.miembro` / `Tipo::miembro` resolves by stored `qualified_name`; other unanchored text stays unresolved.
6. **Code Graph-orchestrated search surface** — one multi-category `search` accepting `symbols | files | specs | documents`, shared filters, per-category limit, snippet preference; exact file filters normalize from canonical, config/project-relative, or absolute form; wildcards stay patterns; Code Graph owns expansion, lanes, suppression, ranking, grouping, and limits; delivery adapters MUST NOT merge category searches; public surface exports unified search contracts, not backend candidates.
7. **Package exports (search slice)** — `SearchOptions`, `SearchCategory`, `SearchCodeGraphInput`, `SearchCodeGraphResult`, source-content/spec/document result types, `DocumentNode`, `normalizeFileSelectorPath`.

Out of search-focus (not re-audited in depth): Pass 1 worker wiring, filtered-impact surface, factory/backend registry, isolated index worker, resolution-aware impact.

## Implementation Status

| Requirement                     | Status                            | Evidence                                                                                                                                                                                                          |
| ------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facade search + FTS             | Implemented                       | `CodeGraphProvider.search`, `searchDocuments`, `searchSpecs`, `searchSymbols` on the facade. `search()` calls `assertAvailable()` then `SearchCodeGraph`.                                                         |
| One availability check          | Partial                           | `search()` calls `assertAvailable()`. Exact non-wildcard `filePattern` then calls public `resolveFileSelector()`, which calls `assertAvailable()` again.                                                          |
| Lifecycle                       | Implemented                       | `assertProviderOpen()` throws `StoreNotOpenError` before search. CLI/SDK open via `withOpenGraphProvider` / `withProvider`.                                                                                       |
| Host use cases                  | Implemented                       | `GetGraphHealth` is used for diagnostics; search stays on `provider.search`. SDK `runGraphSearch` forwards to `provider.search`.                                                                                  |
| Selector surface                | Implemented                       | `resolveFileSelector` / `resolveSymbolSelector` on the provider; empty selector throws `InvalidGraphSelectorError`.                                                                                               |
| Adapter-backed qualified lookup | Implemented for search exact lane | `SearchCodeGraph.exactQualifiedTargets` uses `qualifiedLookupText` + `findLogicalSymbolsByQualifiedNames`; `::` maps to dotted stored spelling.                                                                   |
| Unified search surface          | Implemented                       | `SearchCodeGraph.execute` expands the query, runs symbol/spec/document lanes, pages source-content candidates (page size 512), suppresses declaration duplicates, ranks, groups, and applies per-category limits. |
| Exact file filter normalization | Implemented                       | Non-wildcard `filePattern` is resolved; a unique `kind: 'file'` match rewrites to `canonicalPath` and sets `exactFile: true`. Wildcards skip resolution.                                                          |
| Delivery adapters               | Implemented                       | CLI `graph search` and SDK `runGraphSearch` each call `provider.search` once and do not call `searchSymbols` / `searchDocuments` to merge.                                                                        |
| Public search contracts         | Implemented                       | `public.ts` exports `SearchCodeGraphInput`/`Result`, `SearchCategory`, source-match types, `DocumentNode`.                                                                                                        |

## Discrepancies

1. **Double availability validation on exact-file search**
   - Spec: “Each composite provider operation performs exactly one availability/staleness validation before bounded fan-out.”
   - Code: `CodeGraphProviderImpl.search` (`packages/code-graph/src/composition/code-graph-provider.ts:1001-1016`) calls `assertAvailable()`, then `this.resolveFileSelector()`, whose public method also calls `assertAvailable()` (`:550-551`).
   - Spec-wrong possibility: nested public selector resolution is a separate facade call, so each public method validating itself is consistent with lifecycle rules.
   - Code-wrong possibility: `search` is one composite operation; the inner public `resolveFileSelector` should be the internal helper, or `search` should skip the second check.
   - Impact on this change: exact `--file` searches pay a second lock/generation check; results still return.

2. **Exact-file resolution keeps only `kind: 'file'`**
   - Spec: normalize an exact file filter to “one graph file”.
   - Code: resolved selector hits are filtered to `entry.kind === 'file'`. A selector that uniquely matches a document does not become `exactFile`.
   - Spec-wrong possibility: “graph file” means source `FileNode`, and CLI `--file` applies to symbol and source-file categories.
   - Code-wrong possibility: document identities are also file-bearing selectors (`ResolvedFileSelector.kind: 'document'`), so an exact document path is not normalized.
   - Search still returns document hits from the documents lane; the path is not rewritten.

No discrepancy found for unified `provider.search` ownership, category grouping, or CLI/SDK single-call delegation.

## Test Coverage

- `packages/code-graph/test/composition/code-graph-provider.spec.ts`: unified `provider.search` for files; config-relative exact file keeps every occurrence; `resolveFileSelector` for project-relative paths.
- `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: multi-category execute, source-content paging, exact-file exhaustive matches, CRLF/LF file ranges, qualified-name exact lane.
- `packages/cli/test/commands/graph-search.spec.ts`: CLI delegates once to `provider.search` with all four categories; does not call lower-level search methods; `--documents` rendering.
- `packages/sdk/test/orchestration/run-graph-search.spec.ts`: SDK forwards options to `provider.search`; document path projection.

## Missing Tests

- Provider `search` with canonical `workspace:path` and absolute filesystem selectors (verify scenario lists all three forms; composition test covers config-relative only).
- Provider `search` when the exact selector uniquely matches a document.
- Assertion that exact-file `search` performs one availability validation.
- Unified `SearchCodeGraph.execute` with `categories: ['documents']` returning only `DocumentNode` rows (CLI tests mock the provider).

## Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:indexer`, `code-graph:traversal`, `default:_global/architecture`, `code-graph:get-graph-health`, `code-graph:index-project-graph`, `code-graph:get-spec-coverage`, `code-graph:get-change-spec-coverage`, `code-graph:resolve-symbol-reference`, `code-graph:isolated-index-worker`.
- Consumed by change specs: `cli:graph-search`, `sdk:run-graph-search`.

## Summary counts

- Requirements in spec: 16
- Search-relevant requirements audited: 7
- Implemented: 6
- Partial: 1 (single availability validation)
- Missing: 0
- Discrepancies: 2
- Verify scenarios in search-relevant requirements: 4 (orchestrated search) + facade/lifecycle/selector scenarios
- Missing tests: 4

---

# Partial: code-graph:document-model

## Requirements Summary

1. **DocumentNode properties** — `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`.
2. **Reserved root namespace** — project-global files use `root:<project-relative-path>` and `workspace: root`.
3. **Textual classification fallback** — non-adapter textual files become documents; binary files skipped; filesystem `specsPath` artifacts excluded; workspace-owned files not duplicated as `root:` documents.
4. **Search category** — documents are a first-class search category; results can be filtered to include or exclude `DocumentNode` hits.

Constraints relevant to search identity: document `path` MUST NOT collide with a `FileNode` path in the same workspace; `root` is reserved; workspace `codeRoot` files MUST NOT also be `root:` documents.

## Implementation Status

| Requirement             | Status                                       | Evidence                                                                                                                                                                                                                                                        |
| ----------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties | Implemented                                  | `DocumentNode` in `packages/code-graph/src/domain/value-objects/document-node.ts` has the five required fields. `createDocumentNode` normalizes paths.                                                                                                          |
| Root namespace          | Implemented                                  | Store contract and SQLite tests persist `root:docs/...` with `workspace: 'root'`. Search results keep canonical `document.path`.                                                                                                                                |
| Textual classification  | Implemented (indexing; search depends on it) | `decodeTextualContent` plus indexer document discovery. Spec artifacts under `specsPath` are indexed as specs. Full indexing audit was not repeated.                                                                                                            |
| Search category         | Implemented                                  | Unified search includes `documents` by default. `SearchCodeGraph` calls `store.searchDocuments` only when `documents` is selected. CLI `--documents` restricts categories. SDK projects document `path` + `projectRelativePath` and omits `configRelativePath`. |

Search result shape: `UnifiedDocumentSearchResult` carries the full `DocumentNode` plus score, snippet, `startLine`, `endLine`. SQLite `searchDocuments` ranks identity and FTS, filters workspace/exclusions, and computes line ranges from persisted `content`.

## Discrepancies

1. **`filePattern` is not applied to document search**
   - Spec (document-model): category include/exclude is required; path filters are not named.
   - Spec (composition): unified search accepts “shared filters”.
   - Spec (cli:graph-search): `--file` “applies to symbol and source-file categories”.
   - Code: `SearchCodeGraph` passes `filePattern` into `SearchOptions` for `searchDocuments`, but SQLite `searchDocuments` (`sqlite-graph-database.ts:2239-2243`) and in-memory `searchDocuments` filter workspace and exclude lists only.
   - Spec-wrong possibility: document-model and CLI intentionally leave `--file` off documents.
   - Code-wrong possibility: composition “shared filters” includes the file filter for every selected category.
   - Observable effect: `graph search <q> --documents --file <path>` still returns documents outside that path.

2. **Document match line ranges vs source-file CRLF rule**
   - Change specs require LF/CRLF-equivalent ranges for **source-file** matches.
   - Document-model only requires searchable documents and match locations.
   - SQLite document ranges use `content.substring(0, index).split(/\r?\n/).length`, which treats CRLF as one break. Lone CR is not a break. This is consistent with the source-file rule even though document-model does not state it.

No discrepancy found for document category presence, `root:` identities in search hits, or `projectRelativePath` on document results.

## Test Coverage

- `graph-store.contract.ts`: upsert/retrieve document; `searchDocuments` prefers identity hits.
- `sqlite-graph-store.spec.ts`: document identity ranking; FTS-unavailable identity fallback including `root:docs/identity.md`.
- `resolve-graph-selector.spec.ts`: project-relative document selector resolves to `root:docs/guide.md`.
- CLI `graph-search.spec.ts`: `--documents` JSON/text output with `projectRelativePath`, no `configRelativePath`.
- SDK `run-graph-search.spec.ts`: document `projectRelativePath` projection.

## Missing Tests

- `SearchCodeGraph.execute({ categories: ['documents'] })` against a store that contains both a matching file and a matching document, asserting only documents return.
- Unified search excluding documents (`categories` without `documents`) returns `documents: []` even when document FTS would hit.
- Document search with `--file` / `filePattern` (current ignore behavior is untested).
- Document-model verify “Documents are searchable separately” is covered at store/CLI presenter level, not at `provider.search`.

## Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `core:config`.
- Consumed by change specs: `cli:graph-search`, `sdk:run-graph-search`.

## Summary counts

- Requirements in spec: 4
- Search-relevant requirements audited: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 1 (filePattern on documents; CLI spec may authorize current behavior)
- Missing tests: 4

---

# Partial: code-graph:resolve-symbol-reference

## Requirements Summary

Search-relevant requirements:

1. **Structured reference input** — `Tipo.miembro` / `Tipo::miembro` resolve by stored `qualified_name` equality; `::` compares as dotted spelling; every equal match is returned; file/public-surface filters visibility; lookup MUST NOT derive `qualified_name` from owner+member.
2. **Logical canonical targets** — search/selector consumers receive logical targets with contributing declarations, not an arbitrary first physical symbol.
3. **Resolution target kind and declaration evidence** — selector entry points return discriminated logical vs declaration targets.
4. **Deterministic resolution precedence** — qualified-name equality is precedence step 2; search exact lane must not treat a bare name as qualified.
5. **Resolution outcomes** — resolved / ambiguous / unresolved / missing with reason codes (selector/impact path).
6. **Freshness and coverage gate** — resolution consumes freshness assessment; search ranking is a separate corpus-wide read.

Out of search-focus: package import bindings, hierarchy-aware members, batch resolver internals, return-principal typing.

Search does **not** call `ResolveSymbolReference` for ranked hits. It uses the same stored `qualified_name` lookup the resolver uses for step 2, which matches `cli:graph-search` semantic-first candidate lanes.

## Implementation Status

| Requirement                   | Status                       | Evidence                                                                                                                                                                            |
| ----------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Qualified-name equality       | Implemented                  | `qualifiedLookupText` accepts dotted and `::` spellings. SQLite `findLogicalSymbolsByQualifiedNames` queries `WHERE qualified_name IN (...)` only. Search exact lane uses that API. |
| Every equal match returned    | Implemented                  | Search test `returns every equal qualified name as an exact identity`. Resolver tests cover the same lookup.                                                                        |
| File filter on qualified hits | Implemented                  | `exactQualifiedTargets` keeps targets whose declaration `filePath` or `surface` equals an anchored `workspace:path` `filePattern`.                                                  |
| Bare name is not qualified    | Implemented                  | `qualifiedLookupText('execute')` is undefined. Search test: query `Change` is not labeled `exact-logical-identity` from simple name alone.                                          |
| Logical targets in search     | Implemented                  | `ReferenceAwareSymbolResult` carries `logicalTarget`, `declarations`, `publicBindings`, `matchedPublicBindings`.                                                                    |
| Selector resolution           | Implemented                  | Provider `resolveSymbolSelector` delegates to the shared resolver. File selectors used by exact search go through `resolveFileSelector`.                                            |
| Freshness gate on search      | Not applied to ranked search | Search is warn-not-block (staleness-detection). Resolver freshness remains on selector/impact. This matches the split between search and resolution.                                |

## Discrepancies

1. **Spec still says logical targets expose “member form”**
   - `code-graph:resolve-symbol-reference` Logical canonical targets: target SHALL expose “member form”.
   - `code-graph:symbol-model`: `MemberForm` MUST NOT remain on `LogicalSymbol`.
   - Code: `LogicalSymbol` exposes `memberSemantics`, not `memberForm`. Search/SDK project `memberSemantics`.
   - Spec-wrong possibility: resolve-symbol-reference wording lagged the member-semantics model.
   - Code-wrong possibility: search/resolver dropped a required field name.
   - Search still returns logical identity, declarations, and member axes.

2. **Search exact lane is identity lookup, not full resolver**
   - Resolve spec describes full `ResolveSymbolReference` outcomes (`resolved`/`ambiguous`/`unresolved`/`missing`).
   - Search adds every equal `qualified_name` hit and ranks it ahead of FTS; it does not emit resolver status codes.
   - Spec-wrong possibility: graph-search intentionally uses identity lookup, not resolver status.
   - Code-wrong possibility: search should surface ambiguity when several logical symbols share a qualified name.
   - Current search returns every equal match, which matches the resolve rule “Every match MUST be returned.”

No discrepancy found for stored `qualified_name` equality, `::` mapping, or refusal to derive qualified names in the SQLite lookup used by search.

## Test Coverage

- `search-code-graph.spec.ts`: `EditChange.execute` exact-logical-identity; mixed query keeps qualified hit plus ordinary hits; anchored file filter; `::` query without a stored match does not invent identity; every equal qualified name returned.
- `resolve-symbol-reference.spec.ts`: unanchored dotted/`::` lookup, stored-name-only comparison, session vs persisted equality.
- `sqlite-graph-store.spec.ts`: `findLogicalSymbolsByQualifiedNames`.

## Missing Tests

- Search exact lane when stored `qualified_name` differs from a derived `Owner.member` spelling (resolver has this scenario; search does not).
- Search with a logical symbol that has an owner but no stored `qualified_name`.
- Unified `provider.search` (not only `executeSymbols`) for a qualified query.

## Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:language-adapter`, `code-graph:workspace-integration`.
- Consumed by change spec: `cli:graph-search` (canonical reference semantics).

## Summary counts

- Requirements in spec: 11
- Search-relevant requirements audited: 6
- Implemented: 5
- Partial: 1 (search uses identity lookup rather than full resolver outcomes)
- Missing: 0
- Discrepancies: 2
- Missing tests: 3

---

# Partial: code-graph:symbol-model

## Requirements Summary

Search-relevant requirements:

1. **File node** — canonical `path` `{workspace}:{relativeToCodeRoot}`; `projectRelativePath` is display/lookup, not identity; source-file search results must keep canonical identity.
2. **Spec node** — `specId` identity; `content` for FTS; workspace.
3. **Symbol node** — location-backed `id`; `filePath`; denormalized `projectRelativePath`; construct range and `selectionRange` used for occurrence suppression.
4. **Document category** — `DocumentNode` searchable by content and path; identities `workspace:path` including `root:`.
5. **Logical symbol and canonical reference** — search groups by logical identity; `qualified_name` is stored exact-match spelling; FTS MUST NOT be the exact-match store for that spelling.
6. **First-class binding model** — public bindings grouped under logical targets; matched exports remain independently addressable.
7. **Evidence-preserving semantic projection** — search may group by logical identity while retaining declaration evidence.
8. **SymbolKind enum** — `--kind` remains the closed broad enum.

Out of search-focus: relation types, scoped bindings, indexing lookups, coverage facts, immutability/error types.

## Implementation Status

| Requirement                       | Status      | Evidence                                                                                                                                                                                      |
| --------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File identity                     | Implemented | Source-file search results expose `file.path` (canonical) and `file.projectRelativePath`. SDK/CLI project `projectRelativePath` for display. Exact search rewrites filters to canonical path. |
| Spec node search fields           | Implemented | Unified search returns `SpecNode` with `specId`, `path`, `title`, `description`, `workspace`, match lines.                                                                                    |
| Symbol node search fields         | Implemented | Hits carry `SymbolNode` including `filePath`, `projectRelativePath`, ranges, `selectionRange`. Suppression uses returned symbol `selectionRange`.                                             |
| Document category                 | Implemented | See document-model. `DocumentNode` identities follow `workspace:path` / `root:`.                                                                                                              |
| Logical identity + qualified_name | Implemented | Search groups by logical target id. Exact lane uses stored `qualified_name`, not FTS, as identity proof.                                                                                      |
| Public bindings                   | Implemented | Results include all public bindings and `matchedPublicBindings`. CLI detailed text prints `matched export: <projectRelativePath>::<exportedName>`.                                            |
| Semantic projection               | Implemented | Overload/merge declarations group under one logical target; physical hits remain in `hits`/`declarations`.                                                                                    |
| SymbolKind                        | Implemented | Search `--kind` still filters the closed enum.                                                                                                                                                |

`FileNode` also carries `category` (`source`/`test`/`ignored`), used by search admission and `omittedCounts`. That field is used by graph-search even though the symbol-model file-node requirement list in this spec text emphasizes path identity.

## Discrepancies

1. **`qualified_name` vs FTS**
   - Spec: “Full-text search text MUST NOT be the exact-match store for this spelling.”
   - Code: exact lane calls `findLogicalSymbolsByQualifiedNames`; ordinary symbol FTS still runs and can also hit the same member as a textual match. Exact hits are ranked first.
   - No implementation bug found: FTS is not used as identity proof for the exact tier.

2. **Search file results expose canonical `path`**
   - Spec: `projectRelativePath` MUST NOT replace canonical path in persisted identities.
   - Code: SDK file results keep canonical `path` and add `projectRelativePath`. CLI compact JSON currently prints repository-relative `path` for documents (`graph-search.spec.ts` expects `doc.path` = `packages/core/docs/architecture.md`). That is CLI compact projection, not a change to stored identity.

No discrepancy found that would make search return non-canonical file identities from Code Graph itself.

## Test Coverage

- Symbol-model identity and range tests exist in code-graph unit/integration suites (file path normalization, selection ranges).
- Search tests assert canonical file paths on source-content hits and logical grouping.
- SDK tests assert `projectRelativePath` on declarations, hits, files, and documents.
- Qualified-name search tests listed under resolve-symbol-reference.

## Missing Tests

- Unified search result asserting `FileNode.path` remains workspace-prefixed after project-relative `--file` normalization (provider test checks occurrence counts, not canonical path on the result file).
- Document search result asserting `document.path` stays `root:...` while `projectRelativePath` is unprefixed (CLI compact output currently exposes repository-relative path).
- Search suppression using `selectionRange` is tested; search result round-trip of `projectRelativePath` on `SymbolNode` is covered mainly via SDK mocks.

## Spec Dependency Chain

- Depends on: `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`.
- Consumed by change spec: `code-graph:graph-store` (in-change; not re-audited here). Search uses this vocabulary.

## Summary counts

- Requirements in spec: 24
- Search-relevant requirements audited: 8
- Implemented: 8
- Partial: 0
- Missing: 0
- Discrepancies: 0 material search-identity breaks (2 notes above)
- Missing tests: 3

---

# Partial: code-graph:staleness-detection

## Requirements Summary

Search-relevant requirements:

1. **Warn-not-block policy** — `graph search` SHALL warn when the graph is stale and SHALL NOT block; results come from current (possibly stale) data.
2. **Derivation mismatch policy** — read commands including `graph search` SHALL surface derivation-mismatch metadata when known and SHALL NOT treat a mismatched graph as fresh.
3. **Health orchestration** — hosts MUST NOT reimplement VCS/staleness/fingerprint assembly when `GetGraphHealth` is available.
4. **Bootstrap fallback** — graph search can run with synthetic config when `specd.yaml` is absent.
5. **Current-content and coverage freshness** — matching VCS ref does not imply fresh content; health exposes machine-readable reasons.
6. **Indexed resource freshness** — corpus-wide ranking/search MUST retain global stale/unknown diagnostics; validating returned hits cannot prove completeness.
7. **Staleness comparison** — stale / fresh / unknown; unknown MUST NOT be treated as stale.

Out of search-focus: index lock recovery, fingerprint construction details, VCS/filesystem scope evaluation internals, `graph stats` text layout.

Note: `GraphProviderStaleError` is storage-generation invalidation after `open()`, not VCS staleness. CLI graph-search exits 3 on `GRAPH_PROVIDER_STALE`. That is availability, distinct from warn-not-block VCS staleness.

## Implementation Status

| Requirement                  | Status                        | Evidence                                                                                                                                                                                                      |
| ---------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Warn-not-block on search     | Implemented                   | CLI `graph search` calls `warnGraphStale` then `runGraphSearch`. Warnings go to stderr. Search still runs. `warnGraphStale` swallows health-probe errors so search remains authoritative.                     |
| Derivation mismatch surfaced | Implemented                   | `warnGraphStale` prints every `health.reasonCodes` entry, including `DERIVATION_MISMATCH`. Search is not blocked.                                                                                             |
| GetGraphHealth orchestration | Implemented                   | `warnGraphStale` uses `provider.getGraphHealth()` only. `isGraphStale` remains the comparison primitive inside health.                                                                                        |
| Warning text                 | Different from stats scenario | Search/impact/hotspots print `⚠ Graph health: <REASON>` (e.g. `VCS_REF_STALE`), not `⚠ Graph is stale (indexed at …)`. The stats-specific sentence is required for `graph stats` text output, not for search. |
| Unknown not treated as stale | Implemented                   | `isGraphStale` returns `null` when either ref is null. Health emits `VCS_REF_UNKNOWN` only when VCS is required and stale is null. Search still proceeds.                                                     |
| Corpus-wide diagnostics      | Implemented                   | Search does not clear or ignore global health; CLI warns from aggregate `reasonCodes` before querying.                                                                                                        |
| Bootstrap                    | Implemented                   | CLI search uses `resolveGraphCliContext`, which supports `--path` bootstrap.                                                                                                                                  |

`assertAvailable()` on search checks open state, index lock, and storage generation. It does **not** refuse VCS-stale graphs. That matches warn-not-block.

## Discrepancies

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

No discrepancy found that would block search on VCS staleness or skip warnings when health reports `VCS_REF_STALE` / `DERIVATION_MISMATCH`.

## Test Coverage

- `isGraphStale` unit behavior; `get-graph-health.spec.ts` for stale/fresh/unknown and fingerprint mismatch.
- `graph-stats.spec.ts` covers stats warning text.
- `graph-why.spec.ts` asserts `Graph health:` stderr lines.
- CLI `graph-search.spec.ts` mocks a provider **without** `getGraphHealth`. `warnGraphStale` catches the failure, so search tests still pass without asserting a warning.

## Missing Tests

- `graph search` on a VCS-stale graph: stderr warning present **and** results still returned.
- `graph search` on derivation mismatch: `DERIVATION_MISMATCH` (or equivalent) surfaced, results still returned.
- `graph search` when `lastIndexedRef` is null: no false stale warning; results returned.
- CLI search test double that implements `getGraphHealth` so warning emission is observable.

## Spec Dependency Chain

- Depends on: `code-graph:graph-store`, `code-graph:indexer`, `code-graph:get-graph-health`, `code-graph:language-adapter`.
- Consumed by change spec: `code-graph:graph-store` (in-change). Search CLI consumes warn-not-block.

## Summary counts

- Requirements in spec: 15
- Search-relevant requirements audited: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 2 (verify gap; warning-format note)
- Missing tests: 4

---

# Batch totals

| Spec                                | Audited reqs | Implemented | Partial | Discrepancies | Missing tests |
| ----------------------------------- | -----------: | ----------: | ------: | ------------: | ------------: |
| code-graph:composition              |            7 |           6 |       1 |             2 |             4 |
| code-graph:document-model           |            4 |           4 |       0 |             1 |             4 |
| code-graph:resolve-symbol-reference |            6 |           5 |       1 |             2 |             3 |
| code-graph:symbol-model             |            8 |           8 |       0 |             0 |             3 |
| code-graph:staleness-detection      |            7 |           7 |       0 |             2 |             4 |
| **Total**                           |       **32** |      **30** |   **2** |         **7** |        **18** |

Search still conforms on the main contracts: one `provider.search`, four categories including documents, canonical file/document identity, stored `qualified_name` exact lane, and warn-not-block staleness via `GetGraphHealth`. Remaining issues are the double availability check on exact-file search, document `filePattern` filtering, stale “member form” wording, and missing search-level tests for documents and staleness warnings.
