# Partial: change specs sdk:run-graph-search and code-graph:graph-store

Change: `graph-search-file-source-perf`  
Audit mode: change-spec compliance (read-only)  
Spec source: `changes spec-preview` merged artifacts  
Graph: current (`stale: false`)  
Neither spec nor code is treated as automatically correct.

Focused checks requested by the coordinator:

- Source-content candidate page size independent of caller limit; SQLite clamp to 512; next cursor
- Candidate query has no snippet preference; snippets built from `FileNode.content`
- SDK forwards file match ranges/snippets; `projectRelativePath`; no `configRelativePath` / `displayPath`
- SDK tests no longer use `as any` / `as unknown as`
- Depth-1 dependency consistency

---

# Partial: sdk:run-graph-search

Delta: **no-op**. Preview shows the archived spec unchanged. Design states SDK work in this change is test typing and match-payload assertions; `packages/sdk/src/orchestration/run-graph-search.ts` is listed as not modified.

## Requirements Summary

`sdk:run-graph-search` defines host-agnostic `runGraphSearch`:

1. **runGraphSearch orchestration** — accept the full Code Graph search option set; open a transient provider or use a caller-owned one; forward options to `provider.search`; project canonical locations to `projectRelativePath`; return category-grouped results.
2. **Elimination of legacy path properties** — no `configRelativePath` or `displayPath`.
3. **Pure path projection** — project `<workspace>:<relPath>` using config only; no store reads.
4. **No presenter formatting** — structured data only.
5. **Explicit symbol summary with declarationText** — flat hit summary; hide internal contract fields.
6. **Universal selector projection** — `<projectRelativePath>:<kind>:<qualifiedIdentifier>`.
7. **Cross-category secondary matches** — filtered search fills `otherMatches` (cap 5) with dedupe.
8. **Limit and truncation metadata** — `meta.limit` and `meta.hasMore`.

The no-op delta is consistent with the change: line-ending arithmetic and candidate paging live in Code Graph / CLI, not in SDK orchestration.

## Implementation Status

| Requirement                                  | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| runGraphSearch orchestration                 | Partial     | `runGraphSearch` in `packages/sdk/src/orchestration/run-graph-search.ts:213-591` accepts the listed options, uses `withOpenGraphProvider` or a caller-owned provider, and forwards most options to `provider.search`. File matches are projected with `range`, `matchedText`, `matchKind`, `sourceToken`, and optional `snippet` (`:374-387`). File/document `projectRelativePath` is copied from the persisted node (`:377`, `:408`) rather than recomputed with `toProjectRelativePath`. `specContent` is applied after search (`:399-400`) and is not a `SearchCodeGraphInput` field. |
| Elimination of legacy path properties        | Implemented | Result types omit `configRelativePath` and `displayPath`. File projection comment at `:142`. No `configRelativePath` in `packages/sdk/src`.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Pure path projection                         | Partial     | Symbols/bindings/logical surfaces call `toProjectRelativePath(config, …)`. Files and documents reuse `item.file.projectRelativePath` / `item.document.projectRelativePath`. Helper `toProjectRelativePath` is config-only (`packages/sdk/src/orchestration/project-relative-path.ts:63-76`).                                                                                                                                                                                                                                                                                             |
| No presenter formatting                      | Implemented | Returns structured arrays, `meta`, and `omittedCounts`. No ANSI/CLI strings in the orchestration function.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Explicit symbol summary with declarationText | Implemented | Hit projection copies `declarationText` and omits contract fields (`:263-281`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Universal selector projection                | Implemented | `formatUniversalSelector` on groups and hits (`:255-262`, `:301-308`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Cross-category secondary matches             | Implemented | Second `provider.search` with remaining categories, `limit: 5`, `includeSnippet: false` (`:426-432`); file-line dedupe (`:497-499`).                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Limit and truncation metadata                | Implemented | `meta: { limit: effectiveLimit, hasMore }` (`:415-420`, `:582`). Default limit 20 (`:230`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Change-focus checks:

| Check                                   | Status                       | Evidence                                                                                                                                                                                        |
| --------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SDK forwards file match ranges/snippets | Implemented                  | `:381-387` copies range/text/kind/token and snippet when `includeSnippet` is true. Test `forwards file match range, text, kind, token, and snippet unchanged` asserts equality.                 |
| `projectRelativePath` on files          | Implemented                  | `:377`                                                                                                                                                                                          |
| No `configRelativePath` / `displayPath` | Implemented in types/runtime | Tests assert `'configRelativePath' in result.files[0] === false`. `displayPath` is absent from SDK search types; tests do not assert it.                                                        |
| SDK tests no `as any` / `as unknown as` | Implemented                  | `packages/sdk/test/orchestration/run-graph-search.spec.ts` has zero matches. Helpers `createMockGraphProvider` (`satisfies CodeGraphProvider`) and `createSearchHost` (typed `SdkHostContext`). |

## Discrepancies

### D-SDK-1 — File/document path projection copies persisted `projectRelativePath`

- **Spec:** Orchestration SHALL project canonical graph locations to `projectRelativePath` using project configuration. Pure path projection SHALL use configuration alone.
- **Code:** File and document rows copy the indexed node field (`run-graph-search.ts:377`, `:408`). Symbols often prefer the persisted field and fall back to `toProjectRelativePath`.
- **Design:** Lists “recompute `projectRelativePath` at query time” as out of scope and says SDK projection of file matches is unchanged.
- **Assessment:** Unresolved. Spec text requires config projection; implementation and design keep index-time paths. If persisted `projectRelativePath` is always the config projection, observable results match. If config `codeRoot`/`projectRoot` later diverge from index-time values, SDK would return the stored path. Neither artifact is automatically right: the spec may over-require query-time recompute, or the code may skip a required projection. This is pre-existing relative to the no-op delta.

### D-SDK-2 — `specContent` is not forwarded to `provider.search`

- **Spec:** Accept `specContent` among search parameters covering 100% of code-graph search options, then “Forward all search options to `provider.search(...)`.”
- **Code:** `SearchCodeGraphInput` has no `specContent`. SDK attaches `content` after `provider.search` when `input.specContent` is true (`:399-400`).
- **Assessment:** Spec ambiguity / possible spec drift. Code Graph’s public search input cannot receive `specContent`, so forwarding it would be a type error. Observable SDK behaviour still returns spec content when requested. The archived SDK spec wording is broader than the Code Graph input contract (`code-graph:composition` search types).

### D-SDK-3 — Provider mock unused methods are `vi.fn()`, not throwing stubs

- **Global testing spec:** Port mocks implement the port fully; unused methods throw `new Error('not implemented')`. No `as unknown as Port`.
- **Global conventions:** `any` is forbidden.
- **Change design / tasks 8.9–8.10:** Copy the impact-test helper; unused methods remain `vi.fn()`; remove `as any` and `as unknown as`.
- **Code:** Search tests follow the design. `createSearchHost` unused kernel members throw. Provider unused methods are silent `vi.fn()` stubs.
- **Assessment:** The change closed the `as any` / `as unknown as` gap required by conventions and the testing ban on partial casts. It still diverges from the testing rule that unused port methods throw. Design explicitly chose `vi.fn()`. Reviewer should decide whether to update the global testing spec, the design, or the mock helper.

### D-SDK-4 — No-op delta vs change test work

- **Spec delta:** no-op; “SDK test typing does not change this spec.”
- **Assessment:** Consistent. Runtime SDK contract did not need a requirement change for forwarding file matches; that behaviour already existed.

## Test Coverage

File: `packages/sdk/test/orchestration/run-graph-search.spec.ts`  
Command: SDK Vitest run completed with 15 files / 151 tests passing (the package script ran the SDK suite).

| Scenario                                                | Coverage | Notes                                                                                                                                                                          |
| ------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full graph search with transient provider               | Covered  | Opens and closes provider; default fixture returns all four categories.                                                                                                        |
| Graph search with caller-owned open provider            | Covered  | Asserts `close` is not called.                                                                                                                                                 |
| Symbols expose projectRelativePath                      | Covered  | Declarations, hits, logical target, public bindings.                                                                                                                           |
| Files and documents expose projectRelativePath          | Covered  | Asserts path values from fixtures.                                                                                                                                             |
| All search options forwarded                            | Partial  | Forwards kinds/filters/limit/snippet. Does not include `specContent` (not a provider option). Does not include `file` alias in the “all options” case (covered by alias test). |
| Aliases file/filePattern and snippet/includeSnippet     | Covered  |                                                                                                                                                                                |
| configRelativePath is not present                       | Covered  | Files and documents.                                                                                                                                                           |
| displayPath is not present                              | Missing  | No assertion in this file.                                                                                                                                                     |
| Path projection does not invoke provider or store reads | Partial  | Uses config fixture; does not spy that projection issues no extra provider/store calls.                                                                                        |
| Pure structured data returned                           | Partial  | Checks arrays/counts; does not assert absence of ANSI/CLI strings.                                                                                                             |
| Search hit exposes flat declarationText                 | Covered  |                                                                                                                                                                                |
| Universal selectors                                     | Covered  | Root class and member `Reader.read`. Extra-query clause not asserted.                                                                                                          |
| Filtered otherMatches                                   | Covered  | Cap 5, declaration-line file match excluded, empty documents omitted. Fixture has 1 spec, not 3.                                                                               |
| Unfiltered search omits otherMatches                    | Covered  |                                                                                                                                                                                |
| meta.limit and hasMore                                  | Covered  | `limit: 1` with fixture length 1 still yields `hasMore: true` because length >= limit.                                                                                         |
| File match payload forwarding (change task 8.11)        | Covered  | `matchKind: 'full-query'`; range/snippet forwarded.                                                                                                                            |
| Typed mocks, no `as any`                                | Covered  | Static inspection of the test file.                                                                                                                                            |

## Missing Tests

- Assert `displayPath` is absent on search results (verify scenario “displayPath is not present”).
- Assert path projection does not call extra provider/store methods.
- Assert returned payload has no ANSI / CLI presentation strings.
- Assert selector projection issues no extra graph queries.
- `specContent: true` result includes spec `content` (orchestration lists `specContent`; no dedicated test in this file).
- Optional: unused provider methods throw, if the project keeps the global testing rule rather than the design’s `vi.fn()` helper.

## Spec Dependency Chain

Depth 1 from the preview:

| Dependency                     | Consistency                                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk:host-context`             | Consistent. `runGraphSearch` reads config via `ctx.kernel.project.getConfig.execute()` and creates a provider through context/`withOpenGraphProvider`.                                      |
| `sdk:with-open-graph-provider` | Consistent. Transient path uses the helper; caller-owned provider skips it. Helper must not `process.exit`; SDK search does not.                                                            |
| `core:config`                  | Consistent with config-based projection helper. File/document rows currently skip that helper (D-SDK-1). Config defines project-relative paths from `projectRoot` and workspace `codeRoot`. |
| `code-graph:composition`       | Consistent. SDK calls `provider.search` and consumes source-content, spec, and document results exported by composition. `SearchCodeGraphInput` has no `specContent` (D-SDK-2).             |
| `code-graph:document-model`    | Consistent. Documents carry `projectRelativePath` and `content`; SDK projects those fields and omits `configRelativePath`.                                                                  |

Related global specs used by the change’s SDK test work:

- `default:_global/conventions` No `any`: search tests now comply.
- `default:_global/testing` typed port mocks: casts removed; unused provider methods still `vi.fn()` (D-SDK-3).

`cli:graph-search` (dependent, not a declared SDK dependency) expects SDK file results with `projectRelativePath` and without `configRelativePath`, and full match objects under `--detailed`. SDK forwarding of `range` / snippet supports that CLI contract.

## Summary counts

- Requirements audited: 8
- Implemented: 6
- Partial: 2
- Missing: 0
- Discrepancies: 4 (2 implementation/spec tensions, 1 spec/API ambiguity, 1 global-testing vs design)
- Verify scenarios: 14
- Scenarios fully covered: 8
- Scenarios partial: 5
- Scenarios missing: 1 (`displayPath`)
- Change-focus checks passing: 4 / 4 (forwarding, projectRelativePath, no legacy path fields in types, no `as any`)

---

# Partial: code-graph:graph-store

Delta: **modified** `Requirement: Source-content search candidates` and its verify section. Preview merged text is the audit contract. Archived `specs/code-graph/graph-store/spec.md` still has the old candidate wording (`category limit` and `snippet preference`); that lag is expected until archive.

## Requirements Summary

The Graph Store spec defines the abstract `GraphStore` persistence port: lifecycle, atomic upserts, queries, search, bulk indexing, coverage, freshness, and source-content candidates.

**Changed requirement (merged preview):**

- Persist complete symbol construct/selection ranges.
- Expose a backend-neutral source-content candidate query over persisted `FileNode.content`.
- Candidate input carries normalized query, raw terms, expanded terms, **bounded page size**, optional cursor, path/workspace filters, and exclusions.
- Page size is a store fetch bound, **not** the caller category limit.
- A backend MAY clamp page size; **SQLite SHALL clamp to 512**.
- Candidate output identifies the file, backend relevance, persisted content or occurrence evidence, and a **next cursor** when more candidates remain.
- Candidate query **SHALL NOT** carry snippet preference.
- Snippet construction, when requested, is performed by the Code Graph application use case from persisted `FileNode.content`.
- Substring-capable index for queries of 3+ characters; bounded fallback for shorter queries.
- Store MUST NOT return every stored file for ordinary searches.
- Store results are candidates only; verification, suppression, **snippet construction**, ranking, grouping, and post-suppression limits belong to the application use case.

Unchanged requirements remain in scope for a change-spec audit, with extra depth on the modified candidate contract.

## Implementation Status

| Requirement                                       | Status          | Evidence                                                                                                                                                                                    |
| ------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphStore port                                   | Implemented     | `export abstract class GraphStore` with `storagePath` in `packages/code-graph/src/domain/ports/graph-store.ts:258-279`. SQLite adapter in `infrastructure/`.                                |
| Minimum graph semantics                           | Implemented     | File rows persist `content`, `category`, `projectRelativePath` (`sqlite-graph-database.ts` `getFile` / `mapFileRow`). Spec wording still says “config-relative file paths” (see D-STORE-3). |
| Connection lifecycle                              | Implemented     | Abstract `open`/`close`; SQLite worker-backed store. Contract: `throws StoreNotOpenError when not open`.                                                                                    |
| Store recreation                                  | Implemented     | `SQLiteGraphStore.recreate` at `sqlite-graph-store.ts:801`.                                                                                                                                 |
| Complete logical clear                            | Implemented     | Abstract `clear`; contract `clear removes everything`.                                                                                                                                      |
| Storage generation tracking                       | Implemented     | `storage-generation` helpers used by SQLite store.                                                                                                                                          |
| Atomic file-level upsert                          | Implemented     | SQLite `upsertFile` transaction; rollback tests in `sqlite-graph-store.spec.ts`.                                                                                                            |
| Additive relation insertion                       | Implemented     | Abstract `addRelations`.                                                                                                                                                                    |
| File removal                                      | Implemented     | `removeFile`; content-candidate search after removal returns no hits.                                                                                                                       |
| Query methods                                     | Implemented     | Abstract getters listed on `GraphStore`; contract covers find/get/coverage queries.                                                                                                         |
| Filtered impact query contract                    | Implemented     | Contract `queries filtered impact frontiers deterministically`.                                                                                                                             |
| Batched symbol traversal reads                    | Implemented     | Contract `batches symbols and traversal relations deterministically`.                                                                                                                       |
| Exact batch node retrieval                        | Implemented     | Contract `batches files, documents, and specs deterministically`. Spec still mentions “display-path derivation”; implementation uses `projectRelativePath`.                                 |
| Metadata-only and lightweight summary queries     | Implemented     | `getAllFileSummaries` and related abstracts; `FileSummary` omits `content`.                                                                                                                 |
| Graph statistics                                  | Implemented     | Contract statistics / fingerprint / `lastIndexedRef` cases.                                                                                                                                 |
| Spec upsert and removal                           | Implemented     | Contract spec upsert cases.                                                                                                                                                                 |
| Search with primary-identity prioritization       | Implemented     | Contract identity-ranking cases.                                                                                                                                                            |
| Bulk operations                                   | Implemented     | `clear`, `getAllFiles`, `getAllSpecs`.                                                                                                                                                      |
| Reference and coverage persistence                | Implemented     | Contract coverage and affected-file batch cases.                                                                                                                                            |
| Logical and declaration batch lookup boundary     | Implemented     | Contract logical/declaration mapping cases.                                                                                                                                                 |
| Member-semantics persistence                      | Implemented     | Covered by logical-symbol contract cases.                                                                                                                                                   |
| Logical-symbol coverage endpoints                 | Implemented     | Contract `isolates logical symbol coverage from physical declarations`.                                                                                                                     |
| Batched logical coverage lookup                   | Implemented     | Same contract block.                                                                                                                                                                        |
| **Source-content search candidates**              | **Implemented** | See focused evidence below.                                                                                                                                                                 |
| Incompatible store handling                       | Implemented     | SQLite schema/open path; verify scenario exists. Not re-audited in depth for this change.                                                                                                   |
| Indexed-input freshness persistence               | Implemented     | Contract freshness observation case.                                                                                                                                                        |
| Single-session bulk indexing                      | Implemented     | Contract bulk-session commit/rollback cases.                                                                                                                                                |
| Symbol contract and file description persistence  | Implemented     | Contract round-trip of description and seven contract fields.                                                                                                                               |
| Incoming symbol dependencies query                | Implemented     | Contract incoming-dependency cases.                                                                                                                                                         |
| Contract-aware symbol search                      | Implemented     | SQLite FTS/schema and ranking tests.                                                                                                                                                        |
| Shared semantic reference reader                  | Implemented     | `GraphStore extends SymbolReferenceReader`.                                                                                                                                                 |
| Atomic scoped implementation coverage replacement | Implemented     | Contract scoped-coverage cases.                                                                                                                                                             |

### Focused implementation: Source-content search candidates

**Query shape.** `SourceContentCandidateQuery` (`packages/code-graph/src/domain/value-objects/source-search.ts:8-18`) has `normalizedQuery`, `rawTerms`, `expandedTerms`, `limit`, optional `cursor`, and path/workspace/exclusion filters. It has **no** `snippet` / `includeSnippet` field.

**Page size independent of caller limit.** `SearchCodeGraph.searchFiles` sets `pageSize = SOURCE_CONTENT_CANDIDATE_PAGE_SIZE` (`512`) and passes `limit: pageSize` on every candidate request (`search-code-graph.ts:125-126`, `:373-392`). It does not pass `input.limit` or snippet preference. The `do/while` continues until `nextCursor` is absent or repeated (`:422-429`), then ranks and applies `input.limit` (`:431-435`).

**SQLite clamp and next cursor.** `SQLiteGraphDatabase.searchSourceCandidates` uses `pageLimit = Math.min(query.limit, 512)`, fetches `pageLimit + 1`, returns at most `pageLimit` candidates, and sets `nextCursor` when more rows remain (`sqlite-graph-database.ts:2277-2386`). Filters are applied in SQL before `LIMIT`. Long queries use `file_content_fts` with `tokenize = 'trigram'` (`schema.ts:212-215`). Short queries use `instr(lower(f.content), ?)` with the same filters and page bound (`:2341-2360`). Candidate files are hydrated with persisted `content` via `mapFileRow`.

**Snippets from persisted content.** `searchFiles` calls `findSourceMatches(candidate.file.content ?? '', plan, input.includeSnippet)` (`:402-405`). `findSourceMatches` builds ranges from content and, when snippets are requested, `buildSnippet` from `lineIndex.lines()` (`:650-678`, `:746-761`). The store never receives snippet preference.

**Port documentation.** `GraphStore.searchSourceContentCandidates` JSDoc (`graph-store.ts:969-979`) says the store supplies candidates only and assigns verification, suppression, grouping, ranking, and limits to `SearchCodeGraph`. It does not mention snippet construction. Runtime behaviour still matches the merged spec.

**In-memory test double.** `InMemoryGraphStore.searchSourceContentCandidates` pages with `query.limit` and does **not** clamp to 512 (`in-memory-graph-store.ts:1446-1484`). Merged spec: a backend MAY clamp; SQLite SHALL clamp to 512. The in-memory helper is allowed not to clamp.

## Discrepancies

### D-STORE-1 — Archived store spec still requires category limit and snippet preference

- **Archived spec** (`specs/code-graph/graph-store/spec.md:351-353`): candidate input carries category limit and snippet preference.
- **Merged preview:** page size is a store fetch bound, not the caller category limit; query SHALL NOT carry snippet preference; snippets are built by the application use case.
- **Code:** matches the merged preview, not the archived text.
- **Assessment:** Expected unarchived-delta lag. After archive, the workspace spec should match the preview. Auditing against archived `specs/` alone would falsely report an implementation bug.

### D-STORE-2 — Verify scenario “Reverse coverage lookup is batched” sits under Source-content search candidates

- **Merged and archived verify:** the coverage-batch scenario is nested under `Requirement: Source-content search candidates`.
- **Spec body:** reverse coverage batching belongs to `Reference and coverage persistence`.
- **Assessment:** Spec/verify organization defect, pre-existing. The coverage behaviour is implemented and contract-tested; the scenario is attached to the wrong requirement. The change delta kept the misplaced scenario while adding the new candidate scenarios.

### D-STORE-3 — Minimum graph semantics still say “config-relative file paths”

- **graph-store spec:** file nodes include “config-relative file paths”.
- **symbol-model / implementation:** `FileNode.projectRelativePath`; SDK/CLI forbid `configRelativePath`.
- **Assessment:** Baseline spec drift in an unchanged graph-store requirement. Depth-1 `code-graph:symbol-model` uses `projectRelativePath`. Implementation follows symbol-model. The graph-store sentence is stale naming, not a candidate-query bug.

### D-STORE-4 — GraphStore candidate JSDoc omits snippet ownership

- **Merged spec:** snippet construction belongs to the application use case.
- **Port JSDoc:** lists verification, suppression, grouping, ranking, and limits; omits snippets.
- **Assessment:** Low documentation gap. Runtime and query type already keep snippets out of the store.

### D-STORE-5 — Short-query verify wording vs archived verify

- **Archived verify:** short-query path “honors … filters before its candidate **limit**”.
- **Merged verify:** “… before its candidate **page size**”.
- **Code:** SQLite applies filters in `WHERE` before `LIMIT`.
- **Assessment:** Preview is aligned with paging language. Implementation matches.

No implementation bug was found for the four focused candidate behaviours.

## Test Coverage

Commands: `vitest run test/application/use-cases/search-code-graph.spec.ts test/infrastructure/sqlite/sqlite-graph-store.spec.ts` — 2 files, 222 tests, all passed.

| Scenario                                                        | Coverage          | Notes                                                                                                                                                                                                                    |
| --------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Indexed content produces bounded substring candidates           | Covered           | Contract `pages bounded source-content candidates with expansion and filters`; SQLite FTS incremental test.                                                                                                              |
| Short query uses bounded fallback                               | Partial           | Contract queries `'xy'` with a workspace filter and expects one hit. Does not assert exclude-path/page-size interaction on the short path, or that the short path stays bounded when many files match.                   |
| Store does not own unified result semantics                     | Covered           | Search use-case tests cover suppression, ranking, limits; snippet test asserts snippets after candidate verification. Store contract returns candidate pages only.                                                       |
| Candidate page size is independent of the caller category limit | Covered           | Use-case test: caller `limit: 10` records store `limit: 512`. SQLite test: 513 files, request `limit: 513`, 512 candidates and defined `nextCursor`. Later-page ranking test shows paging continues past the first page. |
| Candidate query does not carry snippet preference               | Covered           | Spy asserts no `snippet` / `includeSnippet`; returned match still has a snippet built from stored content.                                                                                                               |
| Reverse coverage lookup is batched                              | Covered elsewhere | Contract `batch-queries covering specs for files and symbols`; scenario is misplaced (D-STORE-2).                                                                                                                        |

Additional related coverage:

- Contract paging with `limit: 1` and `nextCursor`.
- Use case does not call `getAllFiles` while consuming candidate pages.
- Repeated cursor consumed at most once.

## Missing Tests

- Short-query fallback with path/exclusion filters **and** a page bound smaller than the matching set (merged scenario: filters before candidate page size).
- Explicit assertion that a 1–2 character SQLite query does not return the full file table to the application (bounded page). Current contract short-query case uses a unique workspace with one matching file.
- Optional: in-memory store is not required to clamp to 512; no test needed unless a second production backend appears.
- Graph-store JSDoc/docs are not a verify scenario.

Unchanged graph-store requirements are covered primarily by `graphStoreContractTests`, executed for both in-memory and SQLite stores. This audit did not re-prove every unchanged scenario line-by-line; the suite passed as part of `sqlite-graph-store.spec.ts`.

## Spec Dependency Chain

Depth 1 from the preview:

| Dependency                       | Consistency                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph:symbol-model`        | Mostly consistent. `FileNode` has optional `content` and required `projectRelativePath`. Graph-store candidate query reads persisted content. Naming clash: graph-store “config-relative file paths” vs symbol-model `projectRelativePath` (D-STORE-3). Symbol-model lists `contentHash` on `FileNode` but does not list `content` in the property bullet; graph-store and `file-node.ts` do persist `content`. |
| `default:_global/architecture`   | Consistent. `GraphStore` is an abstract class in `domain/ports/`; SQLite adapter lives in `infrastructure/`.                                                                                                                                                                                                                                                                                                    |
| `code-graph:staleness-detection` | Consistent at the store boundary. Store persists `lastIndexedRef` and fingerprint; candidate search does not redefine staleness.                                                                                                                                                                                                                                                                                |
| `code-graph:document-model`      | Consistent. Documents are a separate searchable family; source-content candidates query `FileNode.content`, not document nodes. Document model depends back on graph-store.                                                                                                                                                                                                                                     |

Dependent / sibling contracts checked for the changed candidate wording:

- `code-graph:sqlite-graph-store` requires the substring-capable source-content index and bounded short-query fallback of the abstract store. Implementation uses trigram FTS + `instr` fallback. SQLite spec does not restate the 512 clamp; the merged graph-store spec assigns that clamp to SQLite. Implementation clamps. No contradiction, but the SQLite spec is thinner than the new abstract wording.
- `cli:graph-search` / `sdk:run-graph-search` consume verified file matches, not raw store pages. Application `searchFiles` owns paging, verification, and snippets, matching the merged store split of responsibilities.
- Application search still uses persisted `FileNode.content` and spies show it does not fall back to `getAllFiles` for ordinary file search.

## Summary counts

- Requirements audited: 32
- Implemented: 32 (changed candidate requirement implemented against the merged preview)
- Partial: 0 at requirement level; short-query scenario coverage is partial
- Missing: 0
- Discrepancies: 5 (1 archive lag, 1 misplaced verify scenario, 1 stale path naming, 1 JSDoc gap, 1 verify wording already updated in preview)
- Change-focus checks passing: page size 512 independent of caller limit; SQLite clamp to 512 with next cursor; candidate query has no snippet preference; snippets built from `FileNode.content`
- Targeted tests: search-code-graph + sqlite-graph-store, 222 passed

---

# Combined notes

The change’s store delta matches current Code Graph behaviour: 512-row candidate pages, SQLite clamp, next cursor, no snippet flag on the store query, snippets from persisted file content. SDK already forwarded file match payloads; this change’s SDK work is typed tests and explicit forwarding assertions, and those tests no longer use `as any` or `as unknown as`.

Open review items are mostly spec/design alignment: SDK file path projection vs “project using configuration”, `specContent` forwarding wording, unused mock methods vs global testing, archived graph-store text until archive, and the misplaced reverse-coverage verify scenario.
