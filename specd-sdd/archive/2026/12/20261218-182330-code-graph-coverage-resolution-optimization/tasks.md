# Tasks: code-graph-coverage-resolution-optimization

## 1. Semantic contracts

- [x] 1.1 Extract the semantic read port and lookup DTOs
      `packages/code-graph/src/domain/ports/symbol-reference-reader.ts`: `SymbolReferenceReader`, `ExactPhysicalSymbolReader`, `LogicalDeclaration`, `LogicalSymbolLookup`, `PublicBindingLookup`, `LocalBindingLookup` — define the nine semantic queries and distinct full physical capability.
      Approach: abstract class with current method signatures and readonly structured selector axes; move DTOs and import domain value objects directly.
      (Req: Shared semantic reference reader)
- [x] 1.2 Preserve the GraphStore contract and import paths
      `packages/code-graph/src/domain/ports/graph-store.ts`, `domain/ports/index.ts`, `src/index.ts`: extend the reader, add `super()`, re-export moved types and internal reader while retaining concrete unsupported query defaults and exact physical methods.
      Approach: existing GraphStore subclasses compile without changes to existing semantic query signatures; preserve curated runtime API.
      (Req: Shared semantic reference reader)
- [x] 1.3 Add exact-reader capability error
      `packages/code-graph/src/domain/errors/exact-physical-reader-required-error.ts` and internal error exports: `ExactPhysicalReaderRequiredError` with code `EXACT_PHYSICAL_READER_REQUIRED`.
      Approach: use `SpecdCodeGraphError` and documented stable message for an exact request against a semantic-only reader.
      (Req: Batch and backend-independent resolution)
- [x] 1.4 Add normalized fact projection helpers
      `packages/code-graph/src/domain/services/reference-fact-order.ts`: `normalizeLogicalSymbol`, `normalizeLogicalDeclaration`, `normalizePublicBinding`, `normalizeLocalBinding`.
      Approach: preserve canonical id/axes, map missing/default declaration form and end positions to the existing reader-visible DTO conventions, normalize optional target/owner values and omit empty qualified names.
      (Req: Shared semantic reference reader)
- [x] 1.5 Add shared semantic comparators
      `reference-fact-order.ts`: `compareCodeUnits`, `compareLogicalSymbols`, `compareLogicalDeclarations`, `compareDeclarationsWithinTarget`, `comparePublicBindings`, `compareLocalBindings`, `compareResolutionSteps`, `compareIndexCoverage`.
      Approach: use explicit canonical tuples, code-unit comparisons and numeric coordinates, independent of locale/SQL collation.
      (Req: Shared semantic reference reader, Batch and backend-independent resolution)
- [x] 1.6 Add coverage phase metric contracts
      `packages/code-graph/src/domain/value-objects/index-result.ts`, `domain/value-objects/index.ts`, `src/index.ts`, `src/public.ts`, `packages/sdk/src/index.ts`: add/export type `SpecCoverageResolutionMetric extends IndexPhaseMetric` and required `specCoverageResolution` field.
      Approach: retain count/durationMs, add totalReferences and uniqueReferences; add only type exports, update complete result literals and type fixtures.
      (Req: Spec coverage resolution metrics)

## 2. Semantic resolution

- [x] 2.1 Replace the raw-session reader with an indexed fact view
      `packages/code-graph/src/application/services/session-reference-store.ts`: constructor accepts normalized `ReferenceFactsWrite` and extends `SymbolReferenceReader`; remove `asGraphStore` and session getter scans.
      Approach: build identity, workspace/name, qualified-name, public/lexical binding, source-step, declaration-id/logical-id and coverage indexes once; filter relevant buckets, deduplicate and sort through shared helpers; preserve first-requested-ID order.
      (Req: Shared semantic reference reader)
- [x] 2.2 Route semantic and full exact resolution through one implementation
      `packages/code-graph/src/application/use-cases/resolve-symbol-reference.ts`: change constructor first argument to semantic reader, add `SemanticSymbolReferenceInput`/`executeSemanticBatch` and exact physical capability check.
      Approach: shared private batch pipeline; validate conflicting selectors before capability guard, preserve full physical `SymbolNode` results via `ExactPhysicalSymbolReader`; existing execute/executeBatch callers unchanged.
      (Req: Batch and backend-independent resolution)
- [x] 2.3 Index prepared batch candidate collections
      `resolve-symbol-reference.ts`: `PreparedResolution`, `executeBatch`, `resolvePrepared` and exact selector matching.
      Approach: map by logical ID, workspace/name, owner/name, qualified spelling, public and local binding keys, declaration IDs/positions, and coverage/freshness once per batch; apply optional selectors on indexed candidates and preserve request order.
      (Req: Batch and backend-independent resolution)
- [x] 2.4 Reuse provenance adjacency and hierarchy paths
      `resolve-symbol-reference.ts`: `loadResolutionSteps`, `tracePath`, `tracePaths`, hierarchy lookup preparation, `hierarchyCandidatesForRequest`.
      Approach: index source-step adjacency once, deterministically order edges, reuse bounded cycle-safe paths for repeated starts, preserve MAX_PATH_DEPTH and adapter base precedence.
      (Req: Batch and backend-independent resolution)
- [x] 2.5 Eliminate qualified-member scans and isolate batch evidence
      `resolve-symbol-reference.ts`: `resolveQualifiedMember`, binding target resolution and prepared candidate selection.
      Approach: owner/name and qualified-name buckets plus request-specific visibility, anchor and workspace filters; ensure unrelated queries cannot contribute candidates absent in an isolated request.
      (Req: Batch and backend-independent resolution)
- [x] 2.6 Implement the shared semantic-reader conformance suite
      `packages/code-graph/test/domain/ports/symbol-reference-reader.contract.ts`, `test/application/services/session-reference-store.spec.ts`: test all nine methods with committed and session readers.
      Approach: same normalized fixture, nullable/default fields, duplicate/unknown/empty lookups, Unicode including supplementary characters, numeric positions, ordinary/unsupported/partial coverage and deterministic first-request order. Assert no full getters per session query.
      (Req: Shared semantic reference reader, SQLite semantic reader conformance)
- [x] 2.7 Verify single versus mixed and bounded resolver batches
      `packages/code-graph/test/application/use-cases/resolve-symbol-reference.spec.ts`: compare full typed results under duplicate, reordered, unrelated and chunked requests plus exact/semantic mixtures.
      Approach: fixtures cover local imports, re-exports, qualified members, ambiguity, hierarchy precedence, freshness and complete exact node data; instrument high-cardinality lookups/traversals to detect whole-batch rescans.
      (Req: Batch and backend-independent resolution)

## 3. Coverage projection

- [x] 3.1 Introduce the bounded semantic projection callback contract
      `packages/code-graph/src/application/services/project-spec-coverage.ts`: `ProjectSpecCoverageInput`, `ProjectSpecCoverageResult`, `CoveragePhysicalEvidence`.
      Approach: semantic batch callback, bounded failed-file evidence callback, file membership, optional progress and total/unique counts; retain logical endpoint and diagnostic DTOs.
      (Req: Deterministic implementation coverage projection)
- [x] 3.2 Deduplicate and resolve anchored symbol requests
      `project-spec-coverage.ts`: `projectSpecCoverage` request collection and bounded batches of 256.
      Approach: JSON tuple key workspace/request/file/surface, retain original source occurrences, resolve each eligible unique request once, verify response cardinality; absent files and file-only links bypass symbol resolver.
      (Req: Deterministic implementation coverage projection)
- [x] 3.3 Classify unresolved links using compact evidence
      `project-spec-coverage.ts`: diagnostic and relation assembly.
      Approach: fetch distinct failed file paths in bounded batches; distinguish physical-only mapping, missing, ambiguous and missing file; preserve original per-link diagnostics and deterministic deduplicated coverage edges.
      (Req: Deterministic implementation coverage projection)
- [x] 3.4 Report bounded coverage progress and result counts
      `project-spec-coverage.ts`: progress callback and result metric inputs.
      Approach: count all symbol occurrences, eligible unique requests and completed requests; emit 0/0 for executed zero-reference path and keep file-only links excluded from metrics.
      (Req: Spec coverage resolution metrics)
- [x] 3.5 Test coverage projection requests, evidence and telemetry
      `packages/code-graph/test/application/services/project-spec-coverage.spec.ts`: verify deduplication, bounded requests, duplicate diagnostics, missing file bypass, compact failure evidence, file/symbol coverage edges, invalid response cardinality, and zero/total/unique progress.
      Approach: typed fake batch and physical ports record calls; three duplicate eligible + one missing-file + one file-only yields total four and unique one.
      (Req: Deterministic implementation coverage projection, Spec coverage resolution metrics)

## 4. Atomic scoped coverage storage

- [x] 4.1 Add scoped coverage replacement capability to the writer
      `packages/code-graph/src/domain/ports/graph-store.ts`: `IndexWriteSession.replaceSpecCoverage?` and `CompatibilityIndexWriteSession`.
      Approach: stage bounded spec IDs including explicit empty call selecting scoped semantics; compatibility writer rejects before any mutation when atomic support absent; retain legacy session semantics.
      (Req: Atomic scoped implementation coverage replacement)
- [x] 4.2 Define unsupported scoped writer error
      `packages/code-graph/src/domain/errors/scoped-coverage-unsupported-error.ts` and internal error exports: `ScopedCoverageUnsupportedError` with `SCOPED_COVERAGE_UNSUPPORTED`.
      Approach: existing SpecdCodeGraphError pattern and actionable stable message; no generic coercion or best-effort partial mutation.
      (Req: Atomic scoped implementation coverage replacement)
- [x] 4.3 Add typed scope staging request
      `packages/code-graph/src/infrastructure/sqlite/sqlite-worker-protocol.ts`: `stageBulkCoverageReplacement` with sessionId and bounded specIds returning void.
      Approach: extend existing worker operation map and reuse session correlation/lifecycle handling.
      (Req: SQLite scoped coverage staging)
- [x] 4.4 Track and propagate explicit scope mode on worker
      `packages/code-graph/src/infrastructure/sqlite/sqlite-worker.ts`: `WorkerBulkSession`, stage handler and `commitBulkIndex`.
      Approach: initialize flag false, require live session, set true even for empty scope, stage coverage-kind removals, pass flag at commit, preserve cleanup on rollback and failure.
      (Req: SQLite scoped coverage staging)
- [x] 4.5 Stage source replacement through SQLite store
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-store.ts`: `beginBulkIndexSession` native writer `replaceSpecCoverage`.
      Approach: assert writable, ensure ready, check session lifecycle, invoke bounded staging RPC without applying main-table changes.
      (Req: SQLite scoped coverage staging)
- [x] 4.6 Implement scoped atomic coverage deletion and insertion
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `BulkStagingCommitOptions`, `stageBulkRemovals`, `commitBulkStagingSession`.
      Approach: use coverage-kind TEMP source IDs, delete old outgoing coverage only for those IDs, prune dangling final source/file/logical endpoints, insert deduplicated staged relations within one transaction, preserve legacy global cleanup when explicit flag false.
      (Req: SQLite scoped coverage staging, Atomic scoped implementation coverage replacement)
- [x] 4.7 Preserve incoming dependency relations on staged spec updates
      `sqlite-graph-database.ts`: scoped commit spec upsert/relation cleanup.
      Approach: stage actual deleted specs separately, replace outgoing DEPENDS_ON for staged spec rows, retain incoming and unrelated dependencies, keep actual deletion semantics unchanged.
      (Req: Atomic scoped implementation coverage replacement, Deterministic implementation coverage projection)
- [x] 4.8 Apply canonical semantic DTO and ordering to SQLite reads
      `sqlite-graph-database.ts`: semantic query mappers and comparison helpers.
      Approach: reuse shared normalizers and comparators across all nine queries; canonical tuple order after SQL read, first-request order for ID mappings, no changes to complete physical fields or standalone replaceReferenceFacts semantics.
      (Req: SQLite semantic reader conformance)
- [x] 4.9 Implement native atomic fake-store session
      `packages/code-graph/test/helpers/in-memory-graph-store.ts`: scoped writer staging and commit.
      Approach: apply operations to a shadow state, publish only on success, discard on failure; implement same scope/endpoint/dependency semantics and retain test failure injection behavior; use complete typed port.
      (Req: Atomic scoped implementation coverage replacement)
- [x] 4.10 Extend graph-store contract tests for scoped replacement
      `packages/code-graph/test/domain/ports/graph-store.contract.ts`, `graph-store.contract.spec.ts`: scenarios for empty/repeated scopes, no emitted edges, unchanged facts, unrelated dependency and coverage edges, endpoint pruning and compatibility rejection.
      Approach: execute native and fake implementations and prove unsupported fallback rejects before any mutation; verify legacy operation remains valid.
      (Req: Atomic scoped implementation coverage replacement)
- [x] 4.11 Verify SQLite staging and failure lifecycle
      `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts`, `sqlite-worker-protocol.spec.ts`, `sqlite-worker-lifecycle.spec.ts`: test bounded scope staging, empty flag, wrong/expired sessions, injected failure, rollback and transaction endpoint validation.
      Approach: real temp store, compare prior generation on failures, validate no main-table writes during staging, temp cleanup and existing legacy and standalone semantics.
      (Req: SQLite scoped coverage staging)

## 5. Indexing orchestration

- [x] 5.1 Separate removed spec IDs and changed existing specs
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: spec preparation, obsoleteSpecIds and outgoing dependency relation construction.
      Approach: only truly deleted selected specs enter removeSpecs; changed specs are staged updates, coverage replacement independently follows reprojected sources.
      (Req: Deterministic implementation coverage projection)
- [x] 5.2 Determine final indexed file membership
      `index-code-graph.ts`: combine lightweight existing file summaries, removal/replacement sets and successfully staged FileNode identities.
      Approach: only final indexed file nodes qualify for coverage, excluding documents, unsupported inputs or failed registrations; distinguish code/inventory changes including size gates.
      (Req: Deterministic implementation coverage projection)
- [x] 5.3 Establish committed-reader reuse proof
      `index-code-graph.ts`: coverage plan and path selection.
      Approach: compatible established generation/fingerprint, same generation under lock, no force/invalidation, reprocessing, removals or pending inventory/coverage changes. Do not equate !semanticRefreshRequired or empty coverage with validity. True unchanged run skips projection.
      (Req: Committed semantic reader for spec-only indexing)
- [x] 5.4 Resolve coverage sources across retained workspaces
      `index-code-graph.ts`: selected prepared specs and previously stored spec summaries with `configuredWorkspaces`.
      Approach: on semantic changes read authoritative implementation state through repository ports for potentially affected retained specs, conservatively including previously unresolved links. Preserve unselected nodes/observations and actual deletion semantics.
      (Req: Deterministic implementation coverage projection)
- [x] 5.5 Handle unavailable retained implementation state
      `packages/code-graph/src/domain/errors/coverage-implementation-state-unavailable-error.ts`, internal errors barrel, `index-code-graph.ts`: `CoverageImplementationStateUnavailableError`.
      Approach: when impacted retained spec cannot be read and unaffectedness cannot be proven, fail before publication, preserving prior generation; distinguish failure from empty links or authoritative deletion.
      (Req: Deterministic implementation coverage projection)
- [x] 5.6 Retain complete effective generation facts outside replaced scope
      `index-code-graph.ts`: `retainReferenceFactsOutsidePaths` and `coverageByFilePath` assembly.
      Approach: merge effective retained rows/steps, preserving permitted file/physical-source and textual rejection provenance and unaffected workspace coverage; discard actual removed/replaced facts only.
      (Req: Reference fact indexing, Incompatible derivation rebuild)
- [x] 5.7 Move semantic normalization ahead of coverage
      `index-code-graph.ts`: logical symbols, declaration mapping, importedSymbolByLocalName, bindings, provenance and real index coverage.
      Approach: single normalized `ReferenceFactsWrite` snapshot for session reader and write chunks, enrich local targets and clean dangling targets/invalid sources, qualify names once, use shared normalizers and comparator.
      (Req: Deterministic implementation coverage projection, Reference fact indexing)
- [x] 5.8 Implement new-generation semantic reader projection
      `index-code-graph.ts`: `SessionReferenceStore` wiring and compact evidence callback.
      Approach: project normalized snapshot with semantic batch resolver, actual generation health/coverage, compact failed-file evidence from session and declaration mapping; release temporary view after projection.
      (Req: Deterministic implementation coverage projection)
- [x] 5.9 Implement committed-reader projection without hydration
      `index-code-graph.ts`: spec-only branch and physical diagnostic fetch.
      Approach: directly use GraphStore semantic queries and lightweight file summaries; only bounded failed-file findSymbolSummaries and logical declaration mapping; no complete hydration and no replacement reference facts.
      (Req: Committed semantic reader for spec-only indexing)
- [x] 5.10 Scope coverage writes in the existing bulk session
      `index-code-graph.ts`: `beginBulkIndexSession`, coverage replacement and final relation staging.
      Approach: check support before staging, scope eligible coverage sources even with no edges, call explicitly with empty scope when replacing facts if needed, write reference facts only for actual semantic refresh, preserve commit/rollback.
      (Req: Atomic scoped implementation coverage replacement, Deterministic implementation coverage projection)
- [x] 5.11 Add dedicated progress and measured phase metrics
      `index-code-graph.ts`: phaseMetrics initialization, progress callback, coverage timing and debug log.
      Approach: report coverage phase before reader preparation, bounded completed/total progress, actual elapsed duration, total/unique/count; skipped phase all-zero and no callback, execute zero-reference with 0/0.
      (Req: Progress reporting, Spec coverage resolution metrics)
- [x] 5.12 Bump coverage derivation semantics fingerprint
      `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts`: add `normalized-coverage-v1` marker to all whole/workspace/root payloads.
      Approach: retain current mismatch detection and scoped stored fingerprints, no storage schema or node identity changes.
      (Req: Incompatible derivation rebuild)
- [x] 5.13 Verify normalized snapshot and cross-workspace coverage
      `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`, `index-code-graph.package-imports.spec.ts`, `index-project-graph-integration.spec.ts`: enriched local binding and public routes, retained semantic and coverage rows, previously unresolved unselected cross-workspace spec becomes resolvable.
      Approach: compare same canonical logical coverage, diagnostic/evidence results against clean rebuild and committed-reader resolution; assert unselected nodes/observations and unaffected dependencies survive.
      (Req: Deterministic implementation coverage projection, Reference fact indexing)
- [x] 5.14 Verify committed-reader optimization and link removal
      `test/application/use-cases/index-code-graph-incremental.spec.ts`, real store integration: spec-only additions/modifications/deletions, all-link removal, unchanged run.
      Approach: spy on store full-fact hydration, whole retained symbol reads and reference write calls (none on proven fast path); compare all canonical coverage and relevant diagnostics to full rebuild, preserve unrelated edges.
      (Req: Committed semantic reader for spec-only indexing, Deterministic implementation coverage projection)
- [x] 5.15 Verify invalidation, failed outcomes and unavailable inputs
      `test/application/use-cases/compute-graph-fingerprint.spec.ts`, `index-code-graph.failed-targets.spec.ts`, `index-code-graph.size-limit.spec.ts`, `index-code-graph-incremental.spec.ts`: previous marker, empty initial graph, additions/removals/rename, parse failure, size gate, unavailable retained repository.
      Approach: assert correct reader choice, actual final file inventory, no falsely fresh coverage and rollback for unprovable retained coverage.
      (Req: Incompatible derivation rebuild, Committed semantic reader for spec-only indexing, Deterministic implementation coverage projection)
- [x] 5.16 Verify index progress, metrics and resource lifetime regressions
      `test/application/use-cases/index-code-graph.events.spec.ts`, `index-code-graph.spec.ts`, `index-code-graph.parser-resources.spec.ts`: 83% coverage phase, timing and counts, executed zero vs skipped, parser disposal and commit failure.
      Approach: callback ordering and metric assertions with typed fakes; adapt failure injection to new native session and preserve compact memory behavior.
      (Req: Progress reporting, Spec coverage resolution metrics)

## 6. Delivery and documentation

- [x] 6.1 Expose coverage metrics in CLI text output
      `packages/cli/src/commands/graph/index-graph.ts`: `formatTextIndexResult`, result type.
      Approach: render total/unique and duration for specCoverageResolution, retain existing count/duration lines and unchanged structured serialization.
      (Req: Coverage resolution telemetry presentation)
- [x] 6.2 Verify coverage phase silence attribution
      `packages/cli/src/commands/graph/index-graph.ts`: `isFileProcessingPhase`, `formatWorkerSilentWarning` and corresponding tests.
      Approach: coverage label must be non-file with prior file activity present; preserve existing file-phase and structured behavior.
      (Req: Worker diagnostics presentation, Coverage resolution telemetry presentation)
- [x] 6.3 Verify CLI and SDK result passthrough
      `packages/cli/test/commands/graph-index.spec.ts`, `graph-index-integration.spec.ts`, `packages/sdk/test/orchestration/run-index-project-graph.spec.ts`, `packages/code-graph/test/barrel.spec.ts`: additive complete metrics and phase progress, JSON/TOON purity, type-only export compatibility.
      Approach: use typed fixtures, assert existing result/exit fields still present and runtime export allowlist unchanged.
      (Req: Coverage resolution telemetry presentation, Output format)
- [x] 6.4 Document coverage telemetry in the command reference
      `docs/cli/graph.md`: graph index output and behavior.
      Approach: document dedicated phase, count definitions, duration, silence attribution and committed-reader behavior, preserve existing six subcommand sections.
      (Req: CLI reference documentation)
- [x] 6.5 Record the shared semantic reader and normalized projection decision
      `docs/adr/0024-logical-symbol-resolution.md`: amendment and confirmation.
      Approach: describe semantic/physical read boundaries, shared canonical normalization, batch invariance and conformance verification; preserve existing spec link.
      (Req: Shared semantic reference reader, Batch and backend-independent resolution)
- [x] 6.6 Record atomic scoped coverage storage decision
      `docs/adr/0025-nonblocking-worker-sqlite-graph-store.md`: amendment and confirmation.
      Approach: document scoped staging, zero-edge replacements, endpoint validity and single transaction with unchanged legacy/rollback semantics; preserve existing spec links.
      (Req: Atomic scoped implementation coverage replacement, SQLite scoped coverage staging)
- [x] 6.7 Align docs/cli/graph.md with full CLI reference requirement and assert coverage docs
      `docs/cli/graph.md`, `packages/cli/test/commands/graph-index.spec.ts`: mirror missing pre-existing `cli:graph-index` reference clauses from `docs/cli/cli-reference.md` into `docs/cli/graph.md` (`importDiagnostics`, default exclusions, replace/negation semantics, `graph.respectGitignore`, bootstrap fallback, workspace size-limit combining, and usage examples/`--config`/`--path` context for `search`/`hotspots`/`stats`), and assert coverage telemetry documentation in `graph-index.spec.ts`.
      Approach: preserve existing six subcommand sections and keep `docs/cli/graph.md` and `docs/cli/cli-reference.md` consistent.
      (Req: CLI reference documentation)
- [x] 6.8 Document `--config`, `--path`, and bootstrap context model under `graph impact` in `docs/cli/graph.md`
      `docs/cli/graph.md`: add `--config <path>` and `--path <path>` to `## graph impact` options and note configured-vs-bootstrap context semantics matching `graph index` (closing follow-up audit finding `F-1`).
      Approach: keep existing `graph impact` options and examples intact.
      (Req: CLI reference documentation)

## 7. Verification and performance measurement

- [x] 7.1 Run targeted code-graph suites
      `packages/code-graph` test suites listed in design: reader, resolver, store contracts, SQLite worker, indexer and fingerprint.
      Approach: package build/typecheck and targeted `pnpm --filter @specd/code-graph exec vitest run` with specified package-relative paths, fix failures without weakening invariants.
- [x] 7.2 Run targeted SDK and CLI suites
      `packages/sdk/test/orchestration/run-index-project-graph.spec.ts`, `packages/cli/test/commands/graph-index.spec.ts`, `graph-index-integration.spec.ts`.
      Approach: `pnpm --filter @specd/sdk exec vitest run test/orchestration/run-index-project-graph.spec.ts` and equivalent CLI command; verify existing modes and process isolation remain compatible.
- [x] 7.3 Verify manual baseline and optimized full projection
      Isolated equivalent benchmark project fixtures: measure same source/config/runtime before and after the change.
      Approach: build CLI, `node packages/cli/dist/index.js graph index --force --format json` against authorized disposable benchmark fixtures; capture total elapsed, specCoverageResolution, reference counts, RSS/heap high-water where available, canonical coverage and diagnostics. Do not force-reindex the user's working project as a design or implementation check.
- [x] 7.4 Verify incremental benchmark and scaling
      Benchmark fixtures and synthetic bounded semantic batches: edit only canonical implementation state on the same committed generation, run ordinary incremental index, measure no hydration/fact writes and compare final coverage with equivalent clean rebuild.
      Approach: record phase and total timing, peak memory and candidate/iteration counts over growing inputs; restore fixture state and report measured results without theoretical fixed timing assertions.
- [x] 7.5 Run full project quality gates
      Repository root: `pnpm build`, `pnpm typecheck`, `pnpm test`, and applicable lint.
      Approach: retain macOS/Linux/Windows behavior, strict ESM/TypeScript, documentation and JSDoc conventions, correct regressions without disabling tests or changing unrelated code.
- [x] 7.6 Add direct unit test for ExactPhysicalReaderRequiredError on semantic-only reader
      `packages/code-graph/test/application/use-cases/resolve-symbol-reference.spec.ts`: verify `execute` / `executeBatch` with an exact selector (`declarationSymbolId` or `position`) against a semantic-only `SymbolReferenceReader` (`SessionReferenceStore`) rejects with `ExactPhysicalReaderRequiredError` (`EXACT_PHYSICAL_READER_REQUIRED`), while conflicting selectors still return `INVALID_SELECTOR` before the capability guard.
      Approach: add focused unit tests and re-run targeted suites plus full quality gates.
      (Req: Batch and backend-independent resolution)
