# Proposal: code-graph-coverage-resolution-optimization

## Motivation

After `code-graph-indexing-performance`, profiling on the specd repository (300 specs, 1,104 implementation links, 1,584 symbol references, 1,312 unique file/symbol references) attributed approximately 167 seconds to `projectSpecCoverage()`, while Pass 1, Pass 2 and spec preparation took approximately 15.4 seconds. Coverage resolution also uses pre-normalization binding evidence and unnecessarily hydrates the complete persisted semantic graph on spec-only incremental runs.

## Current behaviour

- `SessionReferenceStore` invokes `InMemoryIndexSession` getters for each reference. These repeatedly copy, sort and filter complete collections, recompute qualified names and rebuild declaration mappings.
- `projectSpecCoverage()` resolves references individually and repeatedly inspects physical symbols, including when semantic resolution succeeds. At present, `ResolveSymbolReference.executeBatch()` shares flat candidate collections and still scans them per request, including in hierarchy, provenance, qualified-member, exact-declaration and coverage processing.
- The coverage resolver reads the session before `importedSymbolByLocalName` enriches local bindings, before dangling public/local targets and unmappable steps are filtered, and while the session reader synthesizes indexed coverage. Its answers can differ from subsequent committed-graph queries. The adapter is coerced to `GraphStore` by an unsafe cast.
- When specs change without code changes, `coverageProjectionRequired` causes `getAllReferenceFacts()` and `findSymbolSummaries()` hydration solely for coverage resolution. `semanticRefreshRequired` is also conditioned on existing coverage being non-empty, so its negation alone does not establish that the committed code generation can be reused.
- SQLite bulk commit currently deletes every `COVERS_FILE` and `COVERS_SYMBOL` when reference facts are replaced. That couples coverage replacement to semantic-fact replacement and can discard coverage of specs outside a partial-workspace run. Skipping reference-fact writes alone would also leave obsolete edges for reprojected specs with no remaining links.
- `InMemoryIndexSession` deliberately stores compact physical symbols and strips persistence-only fields. A reader claiming full `SymbolNode` equivalence would require additional materialization or a narrower contract.
- The progress indicator remains at `Indexing specs — 300/300` during coverage resolution. There is no separate coverage-resolution timing or reference-count telemetry.

## Proposed solution

1. Extract a backend-neutral `SymbolReferenceReader` for semantic reference queries shared by `GraphStore` and an indexed `SessionReferenceStore`. Preserve exact physical-declaration lookup through a separate physical-symbol read capability on the full committed reader. Keep `ResolveSymbolReference` as the shared implementation for both paths and remove the unsafe cast.
2. Normalize the semantic generation once, before projecting coverage, and use the same normalized facts for lookup and persistence. Preserve the final file inventory and compact physical declaration evidence for failure classification. The in-memory reader creates indexes once and is released with its temporary query state after projection.
3. Deduplicate anchored symbol requests across specs and resolve them in bounded batches. Index candidate collections and provenance adjacency once per batch, preserving per-request semantics, ambiguity, ordering and diagnostic multiplicity.
4. Reuse the committed `GraphStore` directly when code inputs and the semantic generation are unchanged. Resolve coverage from canonical repository implementation links without loading the complete reference-fact or physical-symbol snapshot and without rewriting semantic facts.
5. Decouple per-spec coverage replacement from reference-fact replacement in the atomic `IndexWriteSession` contract. Stage which specs were reprojected independently of the emitted relations, including empty replacements. The backend replaces their outgoing coverage and removes invalid endpoints against the final generation while conserving unrelated valid relations. Adapt SQLite's staging and compatibility/session implementations to that contract.
6. Add a dedicated `Resolving spec coverage` progress phase and metric with elapsed time, total symbol references and unique resolution requests, preserving existing phase metric fields and structured output conventions.
7. Introduce canonical comparison and normalization rules shared between semantic readers, invalidate old derivation fingerprints, and verify equivalence with a cross-adapter conformance suite and complete/incremental/partial indexing scenarios.

## Specs affected

### New specs

_None._

### Modified specs

- `code-graph:graph-store`: Extract the semantic reader contract, preserve exact physical queries, and define scoped atomic replacement of implementation coverage independently of reference-fact replacement.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:resolve-symbol-reference`: Use the shared reader, preserve exact-declaration semantics, and require request-isolated indexed batch resolution with deterministic evidence and results.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:indexer`: Project coverage against normalized final-generation facts, provide the committed-reader fast path, replace coverage for reprojected specs, handle retained workspaces, invalidate historical semantics, and expose coverage progress and metrics.
  - Depends on (added): `code-graph:resolve-symbol-reference`
  - Depends on (removed): none
- `code-graph:sqlite-graph-store`: Implement scoped coverage replacement and endpoint pruning in the existing worker-side atomic bulk session, and conform to the shared semantic ordering and normalization contract.
  - Depends on (added): none
  - Depends on (removed): none
- `cli:graph-index`: Render the dedicated coverage-resolution phase and its timing and reference counts in text and structured results, attributing silence warnings to that phase.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- Domain ports: add `packages/code-graph/src/domain/ports/symbol-reference-reader.ts`, extract the semantic lookup contract and shared lookup types from `graph-store.ts` while preserving existing imports and default unsupported-method behavior. Extend the `IndexWriteSession` writer contract with scoped coverage replacement. Update its compatibility implementation, relevant public port exports and the existing in-memory test store.
- Application: update `resolve-symbol-reference.ts`, `session-reference-store.ts`, `project-spec-coverage.ts`, `index-code-graph.ts`, and `_shared/compute-graph-fingerprint.ts`. Preserve the existing Pass 1/Pass 2 compact-memory lifecycle and the separation between indexing orchestration and language-specific adapters.
- Domain value objects and shared comparisons: extend `index-result.ts` for coverage metrics and use common canonical semantic ordering helpers at reader boundaries.
- SQLite: update `sqlite-graph-store.ts`, `sqlite-worker-protocol.ts`, `sqlite-worker.ts` and `sqlite-graph-database.ts` to stage coverage replacement scopes, commit their removals and insertions atomically, prune invalid endpoints and use shared semantic normalizers/comparators. The permanent schema and generation-publication mechanism remain reusable.
- Delivery: update `packages/cli/src/commands/graph/index-graph.ts`, CLI output and silence-warning tests, and `docs/cli/graph.md`. The SDK and isolated worker continue forwarding the additive result and progress fields unchanged. Check their public type exports and pass-through tests for compatibility.
- Tests: shared semantic-reader conformance, mixed exact/semantic resolver batches, normalized fact equivalence, spec-only no-hydration, stale-edge removal, cross-workspace retained coverage, rollback, output, and performance scaling. `GraphStore` is a high-coupling port (the reviewed graph identified it as a critical hotspot), so validate existing adapters, custom-store compatibility behavior, and downstream callers together.

## Technical context

### Reader boundaries and physical evidence

The shared port models semantic lookup operations already consumed by `ResolveSymbolReference`:

```typescript
abstract class SymbolReferenceReader {
  abstract findLogicalSymbols(lookups: readonly LogicalSymbolLookup[]): Promise<LogicalSymbol[]>
  abstract findLogicalSymbolsByIds(ids: readonly string[]): Promise<LogicalSymbol[]>
  abstract findLogicalSymbolsByQualifiedNames(names: readonly string[]): Promise<LogicalSymbol[]>
  abstract findPublicBindings(lookups: readonly PublicBindingLookup[]): Promise<PublicBinding[]>
  abstract findLocalBindings(lookups: readonly LocalBindingLookup[]): Promise<LocalBinding[]>
  abstract findResolutionSteps(sources: readonly string[]): Promise<ResolutionStep[]>
  abstract findDeclarations(ids: readonly string[]): Promise<LogicalDeclaration[]>
  abstract findLogicalDeclarationsByDeclarationIds(
    ids: readonly string[],
  ): Promise<LogicalDeclaration[]>
  abstract findIndexCoverage(paths: readonly string[]): Promise<IndexCoverage[]>
}
```

This is an illustrative contract using the current method names. `GraphStore` extends the abstract reader and retains its full `getSymbolsByIds` and `findSymbols` contract. Existing `GraphStore` subclasses and consumers must retain their method signatures, default rejection behavior for unsupported semantic queries, and public import paths. Extract lookup types without introducing a circular dependency between the ports.

The full resolver continues accepting exact declaration IDs and file positions through the physical-reader capability, preserving the full `SymbolNode` and declaration evidence in exact results. The coverage call site uses a semantic-only batch entry point on the same resolver implementation with a `SymbolReferenceReader`. The implementation can share batch preparation and resolution helpers across the semantic and mixed/exact entry points, with the physical reader provided only for exact requests. It must not synthesize incomplete physical nodes, silently fall back to the committed generation when resolving staged facts, or make an exact lookup appear missing merely because the semantic-only reader was supplied. Existing callers using a complete `GraphStore` keep their `execute()` and `executeBatch()` behavior.

For coverage diagnostics, use compact physical evidence (`id`, `name`, file identity and logical declaration mapping) from the same semantic generation. Index physical name evidence only as needed for failed requests. For the committed reader, batch failed file queries and declaration-ID mappings, with a run-local cache. The existing compact Pass 1/Pass 2 session does not need to retain full declaration text, comments, contract fields, or raw source content.

### Normalize one effective semantic generation

Move the existing reference-fact preparation ahead of coverage projection. Build logical symbols with their stored qualified names, resolve declaration mappings once, enrich local import bindings, strip dangling targets, and filter provenance using the existing evidence rules. Assemble the actual `IndexCoverage` rows. The final effective semantic snapshot must reflect both newly analyzed and retained data, including retained files, symbols, coverage records and provenance outside selected workspaces. Replacing a complete semantic-fact snapshot must never drop unrelated retained records merely because discovery is scoped.

Normalize the reader-visible shape as well as facts used to insert database rows. SQLite currently fills declaration defaults (`endLine`, `endColumn`, occurrence form), maps absent targets to `undefined`, and omits empty qualified names. The shared normalization must specify these observable fields and preserve the existing public contract rather than treating raw pre-persistence objects and decoded database rows as automatically equivalent. Derive qualified names only when the logical generation is produced. Qualified-name queries are equality lookups on that stored field.

Use the same canonical fact arrays for the session reader and for bounded `writeReferenceFacts()` chunks. `SessionReferenceStore` creates lookup maps once over this snapshot and uses references to those objects. It must not regenerate qualified names, copy/sort complete collections per lookup, or maintain a second full semantic snapshot. The final-generation file membership comes from successfully indexed file nodes, not merely discovered paths, documents, unsupported inputs or stale rows.

### Batch resolution and deterministic evidence

For coverage, deduplicate by an unambiguous tuple `(workspace, requested, filePath, publicSurface)`, preserving the mapping back to every original spec/link/symbol occurrence. Deduplication reduces queries, not diagnostics for distinct links. File-only links are decided by file membership. Missing files produce `FILE_NOT_INDEXED` without issuing a symbol lookup. Ambiguous or unresolved symbol links do not degrade into file coverage. Keep the existing distinction between `COVERAGE_NOT_APPLICABLE` and `SYMBOL_NOT_FOUND` using physical declaration evidence only when needed.

Inside `executeBatch()`, index the prepared facts by structured workspace/name, qualified name, canonical ID, owner/name, binding surface/name, lexical file/name/scope, declaration ID, file path and coverage. Build provenance adjacency by `fromId` once per batch and reuse deterministic traversals when starting points repeat. Apply the same preparation to initial hierarchy lookups, qualified-member traversal, binding target lookup, exact-declaration position/ID matching and later freshness/coverage checks. Maintain optional selectors and scope, workspace, anchor, symbol-space and language constraints.

The performance target is to eliminate full-collection work per reference. Indexed lookup has expected constant-time key selection followed by candidate filtering, evidence assembly and reachable provenance/hierarchy traversal. Complexity includes the input size and the candidates and paths actually examined or returned. Identical simple requests can be reused while large batches use bounded chunks. A batch must return the same semantic outcome as resolving its requests individually with the same facts, health and freshness evidence, independent of request order, duplicate requests, unrelated requests and chunk boundaries. A batch may return different health evidence only when its external evidence source itself changes.

Use shared locale-independent comparators for semantic lookup results and resolver evidence, preserving existing tuple sort priorities (workspace/surface/owner/space/name, scope and binding fields, file/line/column/ID, provenance order). Numeric positions remain numeric. Operations that promise first-requested-ID order retain that contract. Choose a single deterministic code-unit comparator shared by both adapters when ordering returned JavaScript values. SQLite native byte collation and JavaScript UTF-16 ordering can differ for supplementary Unicode, so any SQL ordering relied upon for observable results must be normalized or use an equivalent comparison. Test accented names, supplementary Unicode, case-sensitive identifiers and numeric coordinates. Do not rely on locale-specific or incidental map insertion order to resolve an ambiguity or choose a provenance path.

### Indexing pipeline and committed-reader fast path

The coverage phase runs after Pass 1/Pass 2 and canonical spec preparation, before committing the atomic generation.

**Code/semantic generation changes:** prepare and normalize the effective new generation, including retained data. Construct the in-memory semantic reader and project coverage against it. Stage the semantic facts and replacement coverage in the same write session. Preserve the existing independent dependency-relation, file/symbol/document and observation processing.

**Spec-only changes:** use the committed reader only when the indexing plan proves that its code generation is the generation to be committed. Check that the store generation/fingerprint is compatible and successfully established, that there is no force, derivation rebuild, code-file addition/change/removal/reanalysis, semantic invalidation, or pending file/coverage-inventory change requiring updated facts. Do not use `!semanticRefreshRequired` alone or require non-empty coverage to prove this. A freshly initialized or incompatible generation follows normal preparation. Spec freshness may change independently of code freshness, so the aggregate stale flag alone is insufficient to disqualify an otherwise valid spec-only run.

The direct path obtains file membership from lightweight existing file summaries. It never calls `getAllReferenceFacts()` or hydrates retained files and symbols solely for coverage. It fetches physical evidence and logical-declaration mappings in bounded batches for unresolved links. It does not construct an empty replacement `ReferenceFactsWrite` or call `writeReferenceFacts()` for this path. Preserve the existing scope of reported per-link diagnostics by reprojecting the selected specs when coverage is requested, even if only one changed. Spec deletions and removing all links are first-class coverage changes. A true unchanged run performs no coverage projection or replacement. The committed reads and subsequent publication must refer to the same logical generation under the existing indexing-writer exclusion contract. If a backend permits concurrent publication, its generation guard must reject a replacement calculated against superseded facts before commit.

For partial-workspace runs, selected repositories determine added, updated and removed spec nodes. When the code generation changes, also reproject previously indexed specs outside the selected workspaces whose links may be affected by the new semantic state. Use `configuredWorkspaces` and the existing spec IDs to read their canonical implementation state through repository ports. Conservatively including all previously indexed specs with authoritative implementation state is valid, including links that previously failed to resolve and therefore have no corresponding reverse edge. Derived coverage can change across workspaces without importing unrelated new spec nodes, deleting unselected spec nodes or advancing their artifact observations. Preserve coverage outside the reprojection scope only where its validity is established. An existing target endpoint alone does not establish semantic validity after a code change. If canonical implementation state for a potentially affected spec is unavailable, the indexer must either prove its coverage unaffected or fail the generation before commit with an actionable diagnostic. An unavailable or failed repository read is distinct from an authoritative removal or empty implementation state. Full/partial equivalence is evaluated for the same final code and spec inputs, including the retained generation; unselected spec-artifact changes remain subject to normal workspace freshness and indexing scope.

### Atomic scoped coverage replacement

The write-session contract needs to express a replacement scope even when zero edges were produced. An illustrative addition to `IndexWriteSession` is:

```typescript
interface IndexWriteSession {
  replaceSpecCoverage(specIds: readonly string[]): Promise<void>
  // Existing writeRelations(), writeReferenceFacts(), removeSpecs(), commit() and rollback().
}
```

`replaceSpecCoverage()` stages source spec IDs in bounded chunks. Their outgoing `COVERS_FILE` and `COVERS_SYMBOL` edges are replaced at commit by the corresponding staged relations, including empty replacements. Spec-node deletion remains a separate operation. Replacing coverage preserves `DEPENDS_ON`, incoming dependency relations, source content, observations and unrelated code relations. If existing spec updates use removal and re-insertion, ensure unrelated incoming edges are retained or restored and changed dependency edges still follow their own existing contract.

SQLite currently removes every coverage edge when `hasReferenceFacts` is set in `commitBulkStagingSession()`. Replace that coupling in the bulk index path with explicit source scopes and endpoint cleanup against the effective generation. The backend may reuse `stage_removals` with a distinct `coverage` kind or equivalent TEMP staging, carrying the scope through the worker protocol and validating against the same session ID. Within the existing transaction: apply actual spec/file removals, write replacement file/symbol/spec rows and new semantic facts when supplied, remove old outgoing coverage for staged sources, prune any retained coverage whose source or target no longer exists, and insert deduplicated freshly projected relations using final-generation endpoint validation. All of these changes share the same commit/rollback. An empty scope with no semantic change leaves existing coverage unchanged. The standalone whole-snapshot `replaceReferenceFacts()` contract and its existing callers require compatibility review rather than silently changing the meaning of that API.

The compatibility writer and in-memory test adapter must implement the same observable scope and deletion semantics. The existing compatibility writer performs sequential store operations at commit. A backend must provide a native/atomic equivalent when scoped coverage replacement is requested, or report its unsupported capability before applying any mutation; do not turn a failed coverage update into a partially mutated graph. Keep existing session contracts for consumers that do not request the new operation. Test compatibility and native implementations, including empty scopes, repeated staging, rollback and error paths.

No staged-graph read RPC is required. All decisions about reads and writes stay behind backend-neutral ports. SQLite's TEMP-table shape and set-based SQL are adapter implementation details.

### Progress, diagnostics and invalidation

Emit `Resolving spec coverage` before collecting/resolving requests and report completed unique requests against the total eligible unique requests as bounded batches complete. A zero-reference projection completes with `0/0`; a skipped projection has zero duration/counts and does no resolver work. Preserve monotonic percentage progression into bulk loading. Time the entire coverage projection, including reader preparation, query construction, resolution, diagnostic classification and edge construction, so expensive preparation cannot disappear from the metric again.

Extend the existing `IndexPhaseMetrics` entry with `specCoverageResolution`. Retain the `IndexPhaseMetric` fields `count` and `durationMs`; define `count` as executed unique resolution requests, and include `totalReferences` (all symbol-qualified implementation occurrences considered, including missing-file links) and `uniqueReferences` (distinct eligible requests actually submitted). Preserve diagnostic multiplicity for the original occurrences. Render total/unique counts and duration in CLI text and structured formats and retain progress-free stdout for structured output. Silence warnings must name the coverage phase without blaming a source file. Do not change the existing SDK progress callback signature.

Bump a derivation semantics marker for coverage normalization in all applicable fingerprint constructors (`computeGraphFingerprint`, `computeWorkspaceFingerprint`, `computeRootFingerprint`) and use existing mismatch/rebuild behavior. Preserve workspace-scoped fingerprint rules and the meaning of the root fingerprint. A graph produced by the previous semantics must not take the committed-reader fast path until its applicable derivation has been refreshed. Include a previous-marker regression fixture so development or unchanged package versions cannot accidentally bypass invalidation.

### Verification and performance evidence

- Shared `SymbolReferenceReader` conformance runs the same nine semantic query families against the normalized session reader and committed store using the same normalized fixtures. Compare rows, canonical ordering, declaration defaults, coverage evidence, typed results, candidates, paths and diagnostics. Exact physical query tests use the full committed reader and assert that complete `SymbolNode` data and mixed-batch behavior remain intact. Coverage tests verify compact physical evidence classification without forcing full-node hydration.
- Full and incremental integration tests cover enriched local imports, re-exports, hierarchy/precedence, ambiguous names, qualified members, physical-only declarations, failed/unsupported inputs and absent paths. Compare single-request, mixed, duplicate, reordered and bounded batches with identical health/freshness evidence.
- Test initial empty generations, spec-only additions/edits/deletions and empty link replacements, unchanged runs, files/symbols added/removed/renamed, files transitioning to unsupported/parse-failed, derivation mismatch and partial workspace runs with cross-workspace coverage. Assert reference-fact writes and whole-graph hydration are absent on the proven spec-only path. Compare canonical coverage relations and relevant diagnostics against a clean rebuild over equivalent final inputs and ensure unrelated spec and dependency edges survive. Include a case where an unselected spec has an unresolved link that becomes resolvable through a changed selected workspace, and a failed repository read that cannot be treated as an empty replacement.
- Test native session atomicity with failed staging/commit, coverage-only replacement with zero emitted edges, retained valid edges and pruning of missing endpoints; include worker protocol lifecycle/rollback and bounded staging. The in-memory test adapter must follow the same contract.
- Verify phase metrics and text/JSON/TOON output, zero-reference and skipped phases, and phase-aware silence attribution. Run portable conformance and existing resolver/indexer/store/CLI suites.
- Establish a repeatable profile after the preceding performance change, recording fixture sizes, runtime/platform, total time, coverage phase duration, unique request count, peak RSS and retained heap where available. Use a no-hydration incremental run, a force run and larger synthetic semantic batches. Validate scaling by operation counts and batch equivalence in automated tests; report measured latency and memory rather than adopting theoretical millisecond estimates as acceptance criteria.

## Open questions

_None. The design direction is the shared semantic reader with an indexed normalized in-memory view for new code generations, the committed reader for proven spec-only runs, and explicit scoped coverage writes. Concrete signatures and adapter staging details are refined in the design artifact within these boundaries._
