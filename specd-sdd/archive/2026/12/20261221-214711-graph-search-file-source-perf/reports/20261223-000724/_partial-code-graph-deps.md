# Partial compliance audit: code-graph dependency specs

- Change: `graph-search-file-source-perf`
- Scope: `code-graph:composition`, `code-graph:document-model`, `code-graph:graph-store`, `code-graph:resolve-symbol-reference`
- Spec source: `node packages/cli/dist/index.js specs show <id>`
- Implementation focus: `packages/code-graph/src/application/use-cases/search-code-graph.ts` (file-search line indexing, candidate page size 512)
- Store/schema: not changed by this change; SQLite still caps candidate pages at 512
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-22T17:38:16.246Z`
- Mode: read-only; neither spec nor code is treated as automatically correct

Change intent (from proposal/design): keep ranking, suppression, snippets, and LF/CRLF file-search output; build a per-file `LineIndex`; request 512-row `searchSourceContentCandidates` pages; leave SQLite schema/FTS/`searchSourceCandidates` untouched.

---

## Spec: `code-graph:composition`

### Requirements Summary

1. **CodeGraphProvider facade** — lifecycle-managed facade; query/search/traversal delegate; force index clears logical contents without physical recreate.
2. **Pass 1 chunk analyzer wiring** — default `ChildProcessPass1ChunkAnalyzer`; worker internals stay off `"."`.
3. **Filtered-impact provider surface** — typed impact filter delegated intact; `affectedSpecs` present.
4. **Factory function** — workspace-aware and standalone factories; SQLite default; additive store/adapter registries.
5. **Package exports** — exact runtime allow-list including unified search types and source-match value objects.
6. **Public and internal entry points** — `"."` vs `"./internal"`; isolated child not a public subpath.
7. **Lifecycle management** — explicit `open`/`close`; no auto-open.
8. **Dependency on @specd/core** — runtime dependency; factory accepts `SpecdConfig`.
9. **Host use cases** — health/index/coverage orchestration; search remains a facade delegate.
10. **Symbol-reference provider surface** — single/batch resolution; exact public-binding lookup bypasses search pagination.
11. **Resolution-aware impact provider surface** — logical/declaration/binding impact without collapsing to one physical id.
12. **Adapter-backed reference normalization** — shared registry; unanchored `Tipo.miembro` / `Tipo::miembro` by stored `qualified_name`.
13. **Code Graph-orchestrated search surface** — one multi-category search; normalize exact file filters; application use case owns expansion, candidate lanes, occurrence location, symbol suppression, ranking, grouping, and post-suppression limits; exact single-file searches return every retained occurrence; delivery adapters must not reimplement cross-category behavior; backend candidate types stay internal.

Constraints relevant here: provider holds no domain logic; search remains a facade delegate.

### Implementation Status

| Requirement                              | Status                                 | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CodeGraphProvider facade                 | IMPLEMENTED (unchanged by this change) | `CodeGraphProviderImpl` delegates search to `SearchCodeGraph`; availability via `assertAvailable`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Pass 1 chunk analyzer wiring             | IMPLEMENTED (unchanged)                | Covered by `index-pass1-rss-bounds.spec.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Filtered-impact provider surface         | IMPLEMENTED (unchanged)                | Provider impact tests in `code-graph-provider.spec.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Factory function                         | IMPLEMENTED (unchanged)                | Factory/backend tests in `code-graph-provider.spec.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Package exports                          | IMPLEMENTED (unchanged)                | `public.ts` exports `SearchCodeGraphInput`/`SearchCodeGraphResult` and `SourceContentMatch`/`SourceFileSearchResult`/`SourceSearchSnippet`. `barrel.spec.ts` compares runtime exports to the allow-list.                                                                                                                                                                                                                                                                                                                                                                     |
| Public and internal entry points         | IMPLEMENTED (unchanged)                | `packages/code-graph/package.json` maps `"."` and `"./internal"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Lifecycle management                     | IMPLEMENTED (unchanged)                | Open/close/idempotent close tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Dependency on @specd/core                | IMPLEMENTED (unchanged)                | `package.json` depends on `@specd/core`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Host use cases                           | IMPLEMENTED (unchanged)                | Host factories exported; search stays on the provider.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Symbol-reference provider surface        | IMPLEMENTED (unchanged)                | Batch resolution and exact public-binding lookup tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Resolution-aware impact provider surface | IMPLEMENTED (unchanged)                | Logical declaration-set impact test.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Adapter-backed reference normalization   | IMPLEMENTED (unchanged)                | Shared-registry test.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Code Graph-orchestrated search surface   | IMPLEMENTED                            | `CodeGraphProviderImpl.search` normalizes exact file selectors then calls `referenceSearch.execute`. `SearchCodeGraph.execute` expands the query, runs symbol/spec/document lanes, then `searchFiles`. `searchFiles` pages `store.searchSourceContentCandidates` with `limit: 512`, verifies `candidate.file.content ?? ''` via `findSourceMatches`, suppresses symbol-represented ranges, ranks, caps general matches at 10, and applies `input.limit` after grouping. Exact-file mode keeps every retained occurrence. No live filesystem reads in `search-code-graph.ts`. |

Focus check for this change:

- Unified search still lives in one application use case.
- File occurrence location still uses persisted `FileNode.content`.
- Snippet preference is applied in `findSourceMatches` / `buildSnippet`, not by re-reading disk.
- Page size 512 is an internal request size; public search input/result shapes are unchanged.
- Store still caps at `Math.min(query.limit, 512)` in `SQLiteGraphDatabase.searchSourceCandidates`.

### Discrepancies

None found against this spec for the current `search-code-graph.ts` implementation.

Notes (not composition violations):

- Composition does not define LF/CRLF arithmetic or the 512 page size. Those belong to `cli:graph-search` and the store implementation.
- `searchFiles` still exhausts every `nextCursor` before the final file limit, matching the composition rule that category limits apply after grouping/suppression.

### Test Coverage

| Requirement / scenario                                         | Coverage                  | Tests                                                                                    |
| -------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------- |
| One provider call owns unified search                          | COVERED                   | `code-graph-provider.spec.ts`: `exposes one unified Code Graph-owned search operation`   |
| Provider normalizes exact file filters                         | COVERED                   | `normalizes an exact config-relative search file and keeps every occurrence`             |
| Public search/source-match types                               | COVERED                   | `barrel.spec.ts` allow-list                                                              |
| File occurrence verification, suppression, paging, 512 request | COVERED at use-case level | `search-code-graph.spec.ts` (see graph-store section)                                    |
| Delivery adapter does not merge category searches              | PARTIAL in this batch     | CLI/SDK specs are outside this partial; composition tests only cover the provider entry. |

### Missing Tests

- No composition-level test that unified search still returns file snippets from persisted content after the line-index change.
- No composition-level assertion that candidate pages are requested at 512 (covered in the use-case test, not the provider test).

### Spec Dependency Chain

- Declared: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:indexer`, `code-graph:traversal`, `default:_global/architecture`, `code-graph:get-graph-health`, `code-graph:index-project-graph`, `code-graph:get-spec-coverage`, `code-graph:get-change-spec-coverage`, `code-graph:resolve-symbol-reference`, `code-graph:isolated-index-worker`
- This change’s search path consumes `graph-store` candidate pages and persisted file content.
- `resolve-symbol-reference` is a composition dependency for selector/impact, not for file-source matching.

### Summary counts

- Requirements: 13
- Implemented: 13
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 2 (composition-level snippet and 512-page assertions)

---

## Spec: `code-graph:document-model`

### Requirements Summary

1. **DocumentNode properties** — `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`.
2. **Reserved root namespace** — `root:<project-relative-path>` for project-global files.
3. **Textual classification fallback** — no adapter + textual → `DocumentNode`; binary skipped; filesystem-backed spec artifacts excluded; workspace-owned files not duplicated as `root:` documents.
4. **Search category** — documents are a first-class search category; results can be filtered to include or exclude `DocumentNode`s.

Constraints: documents produce no symbols/structural relations by default; document `path` must not collide with a `FileNode` path; `root` is reserved.

### Implementation Status

| Requirement                     | Status                  | Evidence                                                                                                                                                                                                                                                                               |
| ------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties         | IMPLEMENTED (unchanged) | `document-node.ts` requires all five fields; `createDocumentNode` normalizes paths.                                                                                                                                                                                                    |
| Reserved root namespace         | IMPLEMENTED (unchanged) | Indexing tests persist `root:docs/...` identities.                                                                                                                                                                                                                                     |
| Textual classification fallback | IMPLEMENTED (unchanged) | Incremental index treats markdown as documents; `discover-files.spec.ts` skips binaries; `workspace-indexing.spec.ts` excludes filesystem-backed spec files and avoids workspace/`root:` duplication.                                                                                  |
| Search category                 | IMPLEMENTED             | `SearchCodeGraphInput.categories` includes `'documents'`. `SearchCodeGraph.execute` calls `store.searchDocuments` only when `'documents'` is selected, then slices to `input.limit`. Provider `searchDocuments` remains a store delegate. This change did not alter the document lane. |

Focus check:

- File-source search uses `FileNode.content` and `searchSourceContentCandidates`. Document search remains a separate store FTS lane over `DocumentNode.content`.
- Line-index / 512 page-size changes apply only to the files category.
- Document snippets still come from `searchDocuments`, not from `createLineIndex`.

### Discrepancies

None found. Document search contracts are unaffected by the file-source performance change.

### Test Coverage

| Requirement / scenario                   | Coverage | Tests                                                                                                                                                                                                                                            |
| ---------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DocumentNode required properties         | COVERED  | `document-node.spec.ts`                                                                                                                                                                                                                          |
| `root:` identity                         | COVERED  | indexing / size-limit tests (`root:docs/small.md`)                                                                                                                                                                                               |
| Text file becomes DocumentNode           | COVERED  | `index-code-graph-incremental.spec.ts` markdown document                                                                                                                                                                                         |
| Binary skipped                           | COVERED  | `discover-files.spec.ts` binary filtering                                                                                                                                                                                                        |
| Spec artifact not a document             | COVERED  | `workspace-indexing.spec.ts`                                                                                                                                                                                                                     |
| Workspace file not duplicated as `root:` | COVERED  | `workspace-indexing.spec.ts` (`root:ws1/docs/guide.md` undefined)                                                                                                                                                                                |
| Documents searchable separately          | PARTIAL  | Store contract and SQLite tests cover `searchDocuments`. Unified `SearchCodeGraph` tests include `'documents'` in a multi-category request but never assert a documents-only filter or that file-source hits stay out of the documents category. |

### Missing Tests

- No `SearchCodeGraph.execute({ categories: ['documents'] })` test that only `DocumentNode` results are returned.
- No unified-search test that a source-file content hit is absent from `result.documents`.

### Spec Dependency Chain

- Declared: `code-graph:symbol-model`, `code-graph:graph-store`, `core:config`
- Document search depends on graph-store `searchDocuments` and persisted `DocumentNode.content`.
- File-source candidate search is a sibling graph-store contract, not a document-model contract.

### Summary counts

- Requirements: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 2

---

## Spec: `code-graph:graph-store`

### Requirements Summary

The store port persists files (including full textual `content` and `category`), symbols, specs, documents, relations, and search indexes. Search-relevant requirements:

- **Minimum graph semantics** — persist full file `content` so snippets can be extracted without re-reading disk; persist documents and search them.
- **Search with primary-identity prioritization** — `searchSymbols` / `searchSpecs` / `searchDocuments` return ranked hits with match-aware snippets and 1-based line ranges; identity ranking; shared lexical expansion; filters before limit.
- **Source-content search candidates** — persist complete symbol construct/selection ranges; backend-neutral candidate query over persisted `FileNode.content`; input carries normalized query, raw/expanded terms, category limit, path/workspace filters, exclusions, and snippet preference; output identifies file, backend relevance, and enough content/occurrence evidence to verify matches without live filesystem reads; substring-capable index for queries of 3+ characters; bounded fallback for shorter queries; must not return every stored file for ordinary searches; store results are candidates only.
- **Contract-aware symbol search** — index declaration/return/throws supplements; file `description` is not in symbol FTS.
- Other requirements (lifecycle, upsert/remove, impact filters, batch reads, coverage, bulk indexing, freshness, semantic reader, scoped coverage) remain in force and were not modified by this change.

Verify scenario **Persisted file content is not a file result category**: `searchSymbols`/`searchSpecs`/`searchDocuments` do not add a persisted-file category; non-symbol source matches are served only by `searchSourceContentCandidates`, surfaced as the `files` category by reference-aware search.

### Implementation Status

| Requirement                                                                                                        | Status                  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphStore port                                                                                                    | IMPLEMENTED (unchanged) | Abstract `GraphStore` in `domain/ports/graph-store.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Minimum graph semantics                                                                                            | IMPLEMENTED (unchanged) | SQLite `files.content` plus `file_content_fts` (`tokenize = 'trigram'`). Candidate SELECTs include `f.content`. `mapFileRow` restores `content` when non-null.                                                                                                                                                                                                                                                                                                                                                                                                                |
| Connection lifecycle / recreation / clear / generation                                                             | IMPLEMENTED (unchanged) | Store/provider tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Atomic upsert / addRelations / removeFile / spec upsert                                                            | IMPLEMENTED (unchanged) | Contract suite.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Query methods / filtered impact / batch reads / summaries / statistics                                             | IMPLEMENTED (unchanged) | Contract suite.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Search with primary-identity prioritization                                                                        | IMPLEMENTED (unchanged) | Store search methods; symbol snippets still split persisted `file_content` with `/\r?\n/` in `sqlite-graph-database.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Bulk operations                                                                                                    | IMPLEMENTED (unchanged) | `clear` / `getAllFiles` / `getAllSpecs`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Reference/coverage / logical batch / member semantics / logical coverage                                           | IMPLEMENTED (unchanged) | Store + resolver tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Source-content search candidates                                                                                   | IMPLEMENTED             | Port `searchSourceContentCandidates`. SQLite uses trigram FTS for terms ≥ 3 and `instr(lower(f.content), ?)` fallback for shorter queries, with path/workspace/exclusion filters and `LIMIT`. Page cap: `const pageLimit = Math.min(query.limit, 512)`. Candidates include full `FileNode` rows. `SearchCodeGraph.searchFiles` consumes those candidates, verifies exact occurrences against persisted content, and owns suppression/ranking/limits. `searchFiles` requests `limit: 512`, matching the store maximum, and continues until `nextCursor` is absent or repeated. |
| Incompatible store / freshness / bulk indexing / contract fields / incoming deps / shared reader / scoped coverage | IMPLEMENTED (unchanged) | Existing store/index tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Contract-aware symbol search                                                                                       | IMPLEMENTED (unchanged) | Symbol FTS path unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Focus check for `search-code-graph.ts`:

- Still calls `searchSourceContentCandidates`; does not call `getAllFiles` for ordinary file search (use-case test spies `getAllFiles` and expects it unused).
- Still verifies against `candidate.file.content ?? ''`.
- Still builds snippets from that persisted content when `includeSnippet` is true.
- Line index treats `\n` / `\r\n` as breaks; lone `\r` stays in-line, matching archived file-search and store symbol-snippet splitting (`/\r?\n/`).
- Requesting 512 does not exceed the store cap; if a caller asked for more than 512, SQLite would still clamp.

### Discrepancies

1. **Candidate input omits snippet preference (baseline, not introduced by this change)**
   - Spec: candidate input SHALL carry snippet preference.
   - Code: `SourceContentCandidateQuery` has no snippet field; `searchFiles` does not pass `input.includeSnippet` to the store. Snippets are built later in `findSourceMatches` from persisted content.
   - Possibility A — spec drift: snippet preference is an application concern because the store returns candidate files, not final snippets.
   - Possibility B — implementation gap: the query DTO never grew the field the spec names.
   - Store/schema were not changed here; this is pre-existing. Observable file snippets still work.

2. **`SourceContentCandidateQuery.limit` is a page size, while the spec says “category limit” (ambiguity, baseline)**
   - Spec: candidate input carries the category limit.
   - Code: `searchFiles` always sends `512`, not `input.limit`. Final category limiting happens after page exhaustion, suppression, and ranking.
   - Possibility A — spec wording means the bounded candidate page size.
   - Possibility B — spec means the caller’s per-category result limit, which would conflict with later-page ranking.
   - Current behavior matches the change design (exhaust 512-row pages, then apply `input.limit`).

No change-caused store discrepancy: SQLite still caps at 512; schema/FTS unchanged.

### Test Coverage

| Requirement / scenario                                | Coverage                            | Tests                                                                                                                                                                                 |
| ----------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Persist file content for preview extraction           | PARTIAL                             | Contract `getFile` equality after bulk commit includes the upserted node; source-candidate tests upsert `content`. Dedicated “round-trip full content via getFile” assertion is thin. |
| Search snippets and line ranges                       | COVERED for symbols/specs/documents | `graph-store.contract.ts` search ranking/snippet cases                                                                                                                                |
| Persisted file content is not a file result category  | COVERED                             | `search-code-graph.spec.ts`: `serves non-symbol source text only through the files category`                                                                                          |
| Indexed content produces bounded substring candidates | COVERED                             | Contract paging/filter test; SQLite candidate tests                                                                                                                                   |
| Short query uses bounded fallback                     | COVERED                             | Contract short-query `'xy'` case                                                                                                                                                      |
| Store does not own unified result semantics           | COVERED                             | Use case owns verification/suppression/limits; store returns candidates                                                                                                               |
| File search uses persisted content, not `getAllFiles` | COVERED                             | `requests subsequent candidate pages until the post-suppression limit is filled`                                                                                                      |
| Page size 512 requested by `searchFiles`              | COVERED                             | `given a file-category search, when candidate pages are requested, then the store limit is 512`                                                                                       |
| Store cap 512                                         | PARTIAL                             | Implementation `Math.min(query.limit, 512)` present; no SQLite/contract test requests `limit > 512` and asserts at most 512 rows                                                      |
| Later page can outrank earlier page                   | COVERED                             | `ranks later source candidate pages before applying the file limit` (mocked pages, not a real 512-row SQLite page)                                                                    |
| LF/CRLF ranges and snippets from persisted content    | COVERED                             | LF/CRLF identity, lone-CR, snippet, no-snippet, and oracle tests in `search-code-graph.spec.ts`                                                                                       |
| In-memory candidate helper                            | DIVERGENT TEST DOUBLE               | `InMemoryGraphStore.searchSourceContentCandidates` scans stored files and honors `query.limit` without a 512 cap. Acceptable for the helper; production SQLite still caps.            |

### Missing Tests

- SQLite/contract test that `searchSourceContentCandidates({ limit: 513 })` (or any value > 512) returns at most 512 candidates.
- Integration test that later-page ranking still holds when pages are actually 512 rows, not mocked 1-row pages.
- Explicit store round-trip assertion that `getFile` / candidate pages return the same persisted `content` used for snippet extraction.
- Candidate-query test for snippet preference (blocked until the DTO/spec disagreement is resolved).

### Spec Dependency Chain

- Declared: `code-graph:symbol-model`, `default:_global/architecture`, `code-graph:staleness-detection`, `code-graph:document-model`
- `SearchCodeGraph` is the application consumer of source-content candidates.
- Document search uses document FTS, not `file_content_fts`.
- This change did not alter store APIs; it only changed how the application pages and maps persisted file content.

### Summary counts

- Requirements: 32
- Implemented: 32
- Partial: 0
- Missing: 0
- Discrepancies: 2 (both baseline/ambiguity; 0 change-caused)
- Missing tests: 4

---

## Spec: `code-graph:resolve-symbol-reference`

### Requirements Summary

1. **Structured reference input** — structured fields authoritative; `Tipo.miembro` / `Tipo::miembro` resolve by stored `qualified_name` equality; other owner-qualified text needs a proven adapter/`symbolReferenceSyntax`.
2. **Logical canonical targets** — logical symbol plus every contributing declaration.
3. **Resolution target kind and declaration evidence** — discriminated logical vs exact-declaration results.
4. **Public and local binding identity** — export slots and lexical local bindings stay distinct.
5. **Deterministic resolution precedence** — canonical id, qualified name, file/owner declaration, public binding, import/alias, hierarchy.
6. **Package import bindings** — persisted `import:package` only; no same-name guess.
7. **Resolution outcomes** — `resolved` / `ambiguous` / `unresolved` / `missing` with reason codes.
8. **Freshness and coverage gate** — batch freshness assessment; stale/unknown corpus cannot prove absence.
9. **Hierarchy-aware members** — local override wins; competing inherited members ambiguous.
10. **Batch and backend-independent resolution** — shared health, no per-link full scan, session/persisted parity.
11. **Return principal resolution and return-driven binding typing** — depth-bounded return typing for calls/throws.

This spec does not define file-search line endings, snippet windows, or source-content candidate paging.

### Implementation Status

| Requirement                                                  | Status                  | Evidence                                                                                                                |
| ------------------------------------------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Structured reference input                                   | IMPLEMENTED (unchanged) | `ResolveSymbolReference` + `qualifiedLookupText`; tests for unanchored `EditChange.execute` / `ArchiveChange::execute`. |
| Logical canonical targets                                    | IMPLEMENTED (unchanged) | Discriminated logical results with declaration sets.                                                                    |
| Resolution target kind and declaration evidence              | IMPLEMENTED (unchanged) | Logical vs physical selector tests.                                                                                     |
| Public and local binding identity                            | IMPLEMENTED (unchanged) | Alias/ambiguity/local-binding tests.                                                                                    |
| Deterministic resolution precedence                          | IMPLEMENTED (unchanged) | Precedence and “do not borrow another owner’s member” tests.                                                            |
| Package import bindings                                      | IMPLEMENTED (unchanged) | Covered in resolver/index package-import tests.                                                                         |
| Resolution outcomes                                          | IMPLEMENTED (unchanged) | Ambiguity and missing-absence tests.                                                                                    |
| Freshness and coverage gate                                  | IMPLEMENTED (unchanged) | Dirty/stale/partial/public-surface tests.                                                                               |
| Hierarchy-aware members                                      | IMPLEMENTED (unchanged) | Ancestor-member and MRO tests.                                                                                          |
| Batch and backend-independent resolution                     | IMPLEMENTED (unchanged) | Mixed-batch and high-cardinality tests.                                                                                 |
| Return principal resolution and return-driven binding typing | IMPLEMENTED (unchanged) | Resolver/index tests for return-driven typing.                                                                          |

Focus check:

- `search-code-graph.ts` does not import or call `ResolveSymbolReference`. Graph dependents of `ResolveSymbolReference` are provider, indexer, and selector services.
- Symbol search still uses `findLogicalSymbolsByQualifiedNames` / `qualifiedLookupText` for exact-lane grouping. That is a search identity lane, not the resolver contract. This change did not modify `exactQualifiedTargets`.
- File-source line indexing does not feed resolver locations. Parser/symbol lines remain independent of `LineIndex`.
- The change therefore does not alter resolver inputs, outcomes, freshness gates, or qualified-name equality.

### Discrepancies

None found. The file-source performance change does not implement or bypass this spec.

Observation (not a discrepancy): search and resolution both use `qualifiedLookupText`, but only `ResolveSymbolReference` is bound by this spec’s freshness, ambiguity, and evidence-path rules. Search grouping is covered by composition/search specs.

### Test Coverage

| Requirement                             | Coverage       | Tests                                                               |
| --------------------------------------- | -------------- | ------------------------------------------------------------------- |
| Qualified-name equality, including `::` | COVERED        | `resolve-symbol-reference.spec.ts` unanchored and multi-owner cases |
| Adapter/syntax fallback rules           | COVERED        | no-facet / PHP syntax cases                                         |
| Logical vs declaration discrimination   | COVERED        | logical/public-binding/physical selector cases                      |
| Ambiguity, missing, freshness, coverage | COVERED        | dedicated outcome/freshness cases                                   |
| Hierarchy and return-driven typing      | COVERED        | ancestor/MRO and return-principal cases                             |
| Batch parity                            | COVERED        | mixed/reordered/high-cardinality batch cases                        |
| Search file-source change vs resolver   | NOT APPLICABLE | No resolver scenario depends on `LineIndex` or candidate page size  |

### Missing Tests

- None required by this spec for the file-source performance change.
- Optional regression: confirm `SearchCodeGraph.executeSymbols` qualified-name hits still match resolver equality after unrelated search edits (search tests already cover `keeps ordinary names on the existing tiers and proves an unanchored member`).

### Spec Dependency Chain

- Composition depends on this spec for provider resolution.
- Graph-store persists `qualified_name` and reference facts consumed by the resolver.
- File-source search depends on persisted `FileNode.content`, not on resolver output, except that returned symbol selection ranges suppress overlapping file occurrences.

### Summary counts

- Requirements: 11
- Implemented: 11
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0 (for this change’s file-source scope)

---

## Cross-spec focus: search, candidates, snippets, `FileNode.content`, page cap 512

| Contract                                    | Current behaviour                                                          | Satisfied?     |
| ------------------------------------------- | -------------------------------------------------------------------------- | -------------- |
| Unified search owned by Code Graph          | `CodeGraphProviderImpl.search` → `SearchCodeGraph.execute`                 | Yes            |
| Source-content candidates from store        | `searchFiles` pages `searchSourceContentCandidates`                        | Yes            |
| Verify against persisted `FileNode.content` | `findSourceMatches(candidate.file.content ?? '', ...)`                     | Yes            |
| No live file reads at query time            | No `fs` usage in `search-code-graph.ts`                                    | Yes            |
| Snippets from persisted content             | `includeSnippet` builds `buildSnippet(lineIndex.lines(), range)`           | Yes            |
| Precise ranges without snippets             | `includeSnippet: false` omits snippet, keeps `range`                       | Yes            |
| Store page cap 512                          | `SQLiteGraphDatabase.searchSourceCandidates`: `Math.min(query.limit, 512)` | Yes, unchanged |
| Application requests store maximum          | `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512`                                 | Yes            |
| Exhaust pages before final file limit       | `do/while` until cursor exhausted; later-page ranking test                 | Yes            |
| Documents remain a separate category        | `store.searchDocuments` when `'documents'` selected                        | Yes            |
| Resolver contract untouched                 | `ResolveSymbolReference` not on the file-search path                       | Yes            |

---

## Batch totals

| Spec                                  | Requirements | Implemented | Partial | Missing | Discrepancies        | Missing tests |
| ------------------------------------- | ------------ | ----------- | ------- | ------- | -------------------- | ------------- |
| `code-graph:composition`              | 13           | 13          | 0       | 0       | 0                    | 2             |
| `code-graph:document-model`           | 4            | 4           | 0       | 0       | 0                    | 2             |
| `code-graph:graph-store`              | 32           | 32          | 0       | 0       | 2 baseline/ambiguity | 4             |
| `code-graph:resolve-symbol-reference` | 11           | 11          | 0       | 0       | 0                    | 0             |
| **Total**                             | **60**       | **60**      | **0**   | **0**   | **2**                | **8**         |

Change-caused implementation violations against these four specs: **0**.

`search-code-graph.ts` still satisfies the composition search surface and the graph-store source-content candidate/snippet/`FileNode.content` contracts. SQLite still caps candidate pages at 512, and file search now requests that maximum.
