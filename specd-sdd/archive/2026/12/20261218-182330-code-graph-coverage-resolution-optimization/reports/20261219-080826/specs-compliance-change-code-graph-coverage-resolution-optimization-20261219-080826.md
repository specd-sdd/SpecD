# Spec Compliance Audit Report — `code-graph-coverage-resolution-optimization`

- **Timestamp:** `2026-12-19 08:08:26`
- **Mode:** `--change code-graph-coverage-resolution-optimization`
- **Specs Audited:** `code-graph:indexer`, `code-graph:resolve-symbol-reference`, `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `cli:graph-index`
- **Global Specs Checked:** `default:_global/architecture`, `default:_global/conventions`, `default:_global/testing`, `default:_global/cross-platform`, `default:_global/docs`
- **Partial Reports (retained for traceability):**
  - `_partial-indexer.md`
  - `_partial-resolver-store.md`
  - `_partial-cli-docs.md`

---

## Executive Summary

| Batch            | Specs                                                           | Requirements Checked | Passed | CRITICAL |  HIGH | MEDIUM |                LOW |
| ---------------- | --------------------------------------------------------------- | -------------------: | -----: | -------: | ----: | -----: | -----------------: |
| Indexer          | `code-graph:indexer`                                            |                    6 |      6 |        0 |     0 |      0 |                  0 |
| Resolver & Store | `resolve-symbol-reference`, `graph-store`, `sqlite-graph-store` |                    5 |      5 |        0 |     0 |      0 |                  0 |
| CLI & Docs       | `cli:graph-index`                                               |                    7 |      6 |        0 |     0 |      0 | 1 _(pre-existing)_ |
| **Total**        | **5 change specs + global specs**                               |               **18** | **17** |    **0** | **0** |  **0** |              **1** |

- **Change-introduced discrepancies:** **0** (100% of requirements added or modified by `code-graph-coverage-resolution-optimization` pass).
- **Pre-existing discrepancy:** 1 LOW (`D-1` — pre-existing `cli:graph-index` documentation bullets reside in `docs/cli/cli-reference.md` rather than `docs/cli/graph.md`; the new coverage telemetry bullet added by this change is present in both).
- **All prior audit findings verified cleanly resolved:** Partial/full effective semantic generation qualification, A1 (strict generation coverage evidence gate), A2 (exact physical `SymbolNode` lookup evidence vs `DeclarationResolutionTarget` DTO), A3 (narrow candidate buckets & lookup deduplication), F1 (direct `upsertSpec` preserving incoming dependencies), F2 (scoped coverage endpoint validation), sidecar `spec-lock.json` no-op path, and coverage-only inventory deletion.

---

## Detailed Findings

### Batch 1 — Indexer (`_partial-indexer.md`)

# Spec Compliance Audit — `code-graph:indexer`

- **Change:** `code-graph-coverage-resolution-optimization`
- **Spec:** `code-graph:indexer` (merged preview verified against `deltas/code-graph/indexer/spec.md.delta.yaml` & `verify.md.delta.yaml`)
- **Audited Implementation:**
  - `packages/code-graph/src/application/use-cases/index-code-graph.ts`
  - `packages/code-graph/src/application/services/project-spec-coverage.ts`
  - `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts`
  - `packages/code-graph/src/domain/errors/coverage-implementation-state-unavailable-error.ts`
- **Audited Supporting & Test Suites:**
  - `packages/code-graph/src/application/use-cases/resolve-symbol-reference.ts` (`requireGenerationCoverage`)
  - `packages/code-graph/src/application/services/session-reference-store.ts`
  - `packages/code-graph/test/application/services/project-spec-coverage.spec.ts`
  - `packages/code-graph/test/application/use-cases/compute-graph-fingerprint.spec.ts`
  - `packages/code-graph/test/application/use-cases/workspace-indexing.spec.ts`
  - `packages/code-graph/test/application/use-cases/index-project-graph-integration.spec.ts`

---

## 1. Requirements Summary

| #   | Requirement (`code-graph:indexer`)               | Change Op | Status   | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------ | --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Deterministic implementation coverage projection | Modified  | **PASS** | `projectSpecCoverage` (`project-spec-coverage.ts:64-171`) projects canonical `SpecRepository.readPersistedState` implementation links against the effective semantic generation (`SessionReferenceStore` for newly derived generations or `this.store` for committed generations). Deduplicates anchored `(workspace, requested, filePath, publicSurface)` requests in bounded batches of 256 (`COVERAGE_REFERENCE_BATCH_SIZE`), preserves per-link diagnostic multiplicity, skips symbol queries for missing files, queries compact physical evidence only for failed symbol paths, and emits `COVERS_SYMBOL` only for uniquely resolved logical IDs (never fallback `COVERS_FILE`). Passes `requireGenerationCoverage = true` to `ResolveSymbolReference` (`index-code-graph.ts:2799-2805`). Scopes replacement via `writeSession.replaceSpecCoverage` (`index-code-graph.ts:2941-2947`) including zero-edge replacements. Reprojects retained cross-workspace specs through configured repositories without modifying unselected spec nodes/observations, throwing `CoverageImplementationStateUnavailableError` before commit when authoritative state is unavailable (`index-code-graph.ts:2670-2673, 2775-2790`). Partial/full equivalence is cleanly qualified to the same effective retained semantic generation and verified in `index-project-graph-integration.spec.ts:448-535`. |
| 2   | Reference fact indexing                          | Modified  | **PASS** | Adapter-emitted facts are normalized (`normalizeLogicalSymbol`, `normalizeLogicalDeclaration`, `normalizePublicBinding`, `normalizeLocalBinding`) with local import targets enriched from Pass 2 and dangling/invalid target IDs cleared _before_ coverage projection (`index-code-graph.ts:2705-2773`). The exact same normalized `referenceFacts` snapshot feeds `SessionReferenceStore` and bounded chunked persistence (`BULK_FACT_CHUNK_SIZE = 5000`, `index-code-graph.ts:3066-3088`). Retained reference facts and per-file coverage outside selected workspaces are preserved (`retainReferenceFactsOutsidePaths`, `index-code-graph.ts:249-300, 2758-2772`). Coverage-only inventory is read via lightweight `getAllIndexCoverage()` without hydrating full facts (`index-code-graph.ts:762-773`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 3   | Committed semantic reader for spec-only indexing | Added     | **PASS** | Direct committed-reader path (`referenceFacts === undefined`, `reader = this.store`) activates only when `establishedGeneration` (`stats.lastIndexedAt !== undefined && storedFingerprintMap.size > 0`), `!fullRebuild` (no force or fingerprint mismatch), `!coverageInventoryChanged`, and zero new/changed/deleted files (`index-code-graph.ts:996-1008`). Coverage-only deletions (non-text/oversized) are tracked via `existingCoverage` in `existingPaths` (`index-code-graph.ts:980-993`) and `runReplacesWholeGraph` (`index-code-graph.ts:780`). On the direct path, `getAllReferenceFacts`, hydration `findSymbolSummaries`, and `writeReferenceFacts` are skipped. Explicit `spec-lock.json` filesystem and repository-fallback observations (`index-code-graph.ts:2565-2645`) enable true unchanged no-op runs with zero projection and no `replaceSpecCoverage` (`index-code-graph.ts:2690-2691, 2941`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 4   | Progress reporting                               | Modified  | **PASS** | `progress(83, 'Resolving spec coverage')` fires immediately before `referenceFacts` normalization, retained spec reads, and batch resolution (`index-code-graph.ts:2693`). Per-batch updates emit `completed/total` (`index-code-graph.ts:2828`, `project-spec-coverage.ts:117, 135`) and preserve monotonic progression (`80-83%` Spec discovery → `83%` Resolving spec coverage → `83-95%` Bulk loading → `100%` Done).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 5   | Spec coverage resolution metrics                 | Added     | **PASS** | `phaseMetrics.specCoverageResolution` tracks `count`, `uniqueReferences`, `totalReferences`, and `durationMs` (`index-code-graph.ts:536, 2831-2839`). `durationMs` spans from `coverageStart` (before normalization/reader prep) through projection completion. `totalReferences` counts all symbol-qualified occurrences including absent-file links; `uniqueReferences` and `count` count distinct eligible semantic requests; file-only links are excluded (`project-spec-coverage.ts:89-95, 168-169`). Skipped runs report all zeros; executed file-only runs emit `0/0` progress and record actual duration. Debug logging uses `Logger.debug` (never stdout).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 6   | Incompatible derivation rebuild                  | Modified  | **PASS** | `COVERAGE_RESOLUTION_SEMANTICS_MARKER = 'normalized-coverage-v1'` (`compute-graph-fingerprint.ts:22`) is consistently included in `computeGraphFingerprint` (`:151`), `computeWorkspaceFingerprint` (`:217`), and `computeRootFingerprint` (`:246`). Legacy generations lacking the marker trigger the existing derivation-mismatch rebuild policy before they can enter the committed-reader fast path.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### Verification of Previous Audit Findings

All four items flagged for special verification are cleanly satisfied:

1. **Partial/full effective semantic generation qualification:** The merged `code-graph:indexer` spec explicitly scopes equivalence to "the same effective semantic generation and authoritative implementation links" while stating that "Partial indexing retains the source analysis of unselected files unless the existing indexing plan explicitly schedules them for reanalysis." Implementation and integration test (`index-project-graph-integration.spec.ts:448-535`) match this contract exactly.
2. **Strict generation coverage flag (`requireGenerationCoverage=true`):** `IndexCodeGraph` passes `true` as the 5th argument to `ResolveSymbolReference` (`index-code-graph.ts:2799-2805`), and `ResolveSymbolReference` enforces `COVERAGE_UNKNOWN` when coverage is absent (`resolve-symbol-reference.ts:687`).
3. **Sidecar `spec-lock.json` no-op path:** `IndexCodeGraph` records explicit `spec-lock.json` observations for filesystem repositories (`index-code-graph.ts:2574-2596`) with a repository-owned revision fallback (`index-code-graph.ts:2600-2614`) and compares `persistedStateObservation?.indexedContentHash !== persisted?.originalHash` (`index-code-graph.ts:2643-2645`). Real SQLite + `FsSpecRepository` integration test (`index-project-graph-integration.spec.ts:308-446`) confirms sidecar-only reprojection without hydration/fact writes AND a subsequent unchanged no-op run with zero metrics.
4. **Coverage-only inventory deletion:** `IndexCodeGraph` loads lightweight `getAllIndexCoverage()` filtered to `indexedWorkspaceNames` (`index-code-graph.ts:762-773`), includes coverage-only workspaces in `runReplacesWholeGraph` (`index-code-graph.ts:780`), and includes `existingCoverage` paths in `existingPaths` deletion diffing (`index-code-graph.ts:980-993`). Verified by `workspace-indexing.spec.ts:267-293`.

---

## 2. Discrepancies

None found.

---

## 3. Test Coverage Assessment

Executed the four targeted Vitest suites directly during this audit:

```bash
pnpm --filter @specd/code-graph exec vitest run \
  test/application/services/project-spec-coverage.spec.ts \
  test/application/use-cases/compute-graph-fingerprint.spec.ts \
  test/application/use-cases/workspace-indexing.spec.ts \
  test/application/use-cases/index-project-graph-integration.spec.ts
```

- **Result:** 4 test files passed, **80/80 tests passed** (24.56s).
  - `project-spec-coverage.spec.ts`: 4/4 passed — covers request deduplication, occurrence multiplicity, absent-file short-circuiting, zero physical-evidence queries on success, physical-only vs missing vs ambiguous classification, 600-request bounded batching (256/256/88) with monotonic progress, `0/0` file-only progress, and malformed batch rejection.
  - `compute-graph-fingerprint.spec.ts`: 27/27 passed — covers `COVERAGE_RESOLUTION_SEMANTICS_MARKER` mismatch against an identical legacy payload across workspace/root/graph fingerprints, plus manifest/config/newline normalization.
  - `workspace-indexing.spec.ts`: 25/25 passed — covers coverage-only inventory deletion (`asset.bin`) without subsequent full hydration, subset rebuild isolation, derivation mismatch fail-fast vs rebuild, and spec metadata fingerprinting.
  - `index-project-graph-integration.spec.ts`: 24/24 passed — covers real SQLite sidecar-only reprojection (no `getAllReferenceFacts`, no `findSymbolSummaries` hydration, no `writeReferenceFacts`), true unchanged no-op run, zero-link coverage removal, cross-workspace retained spec reprojection (including partial vs full alias semantics), `COVERAGE_IMPLEMENTATION_STATE_UNAVAILABLE` abort before commit preserving prior generation, anchored members, re-export visibility, and clean-rebuild equivalence across 9 semantic mutations.

**Minor observation (non-discrepancy):** No dedicated unit test file exists for `CoverageImplementationStateUnavailableError` (`test/domain/errors/coverage-implementation-state-unavailable-error.spec.ts`), though its error code (`COVERAGE_IMPLEMENTATION_STATE_UNAVAILABLE`) and pre-commit throw behavior are verified end-to-end in `index-project-graph-integration.spec.ts:526-531`.

---

## 4. Consistency with Global & Dependency Specs

- **`default:_global/architecture`:** **PASS.** `CoverageImplementationStateUnavailableError` lives in `domain/errors/` extending `SpecdCodeGraphError` with zero I/O. `projectSpecCoverage` is a pure application service driven by callback ports. `IndexCodeGraph` and `compute-graph-fingerprint.ts` do not import from `infrastructure/` or `composition/` (using `GraphStore`, `SymbolReferenceReader`, `ResolutionManifestSource`, `SpecRepository`, and `SessionReferenceStore`).
- **`default:_global/conventions`:** **PASS.** Strict TypeScript, ESM-only, named exports only, `kebab-case.ts` filenames, no `any`, no `@ts-ignore`/`@ts-expect-error`, explicit return types on all exported functions/methods, `readonly` data shapes, typed domain errors with machine-readable `code`.
- **`default:_global/cross-platform`:** **PASS.** Uses `node:path` (`join`, `relative`, `resolve`, `dirname`, `parse`), normalizes logical paths to forward slashes (`replaceAll('\\', '/')` / `toPortableGraphPath`), normalizes CRLF/CR to LF in manifest hashing, and uses locale-independent `compareCodeUnits` for deterministic relation/diagnostic ordering.
- **`default:_global/testing`:** **PASS.** Uses Vitest in `test/` mirroring `src/`, no snapshot tests, `os.tmpdir()` with cleanup in integration tests, and `node:path` for path construction.
- **Direct Spec Dependencies (`code-graph:graph-store`, `code-graph:resolve-symbol-reference`, `code-graph:sqlite-graph-store`):** **PASS.** `IndexCodeGraph` consumes `SymbolReferenceReader` seamlessly across `this.store` and `SessionReferenceStore`, calls `ResolveSymbolReference.executeSemanticBatch` with `requireGenerationCoverage = true`, and stages bounded `writeSession.replaceSpecCoverage(ids)` chunks (throwing `ScopedCoverageUnsupportedError` if unsupported).

---

## 5. Summary Counts

- **Requirements checked:** 6 (all modified/added requirements in `code-graph:indexer`, plus global & dependency spec checks)
- **Passed:** 6
- **Discrepancies:**
  - **CRITICAL:** 0
  - **HIGH:** 0
  - **MEDIUM:** 0
  - **LOW:** 0

---

### Batch 2 — Resolver & Store (`_partial-resolver-store.md`)

# Partial Spec-Compliance Audit: Resolver & Store (`code-graph-coverage-resolution-optimization`)

- **Change:** `code-graph-coverage-resolution-optimization`
- **Specs Audited:**
  - `code-graph:resolve-symbol-reference`
  - `code-graph:graph-store`
  - `code-graph:sqlite-graph-store`
- **Global Specs Checked:** `default:_global/architecture`, `default:_global/conventions`, `default:_global/testing`, `default:_global/cross-platform`
- **Test Execution:** `pnpm --filter @specd/code-graph exec vitest run` over 6 test suites — **6 passed (348/348 tests passed)**.

---

## 1. Requirements Summary

### `code-graph:resolve-symbol-reference`

| Requirement                              | Delta Op | Status   | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| :--------------------------------------- | :------- | :------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Batch and backend-independent resolution | Modified | **PASS** | `resolve-symbol-reference.ts`, `symbol-reference-reader.ts`, `reference-fact-order.ts`, `exact-physical-reader-required-error.ts`, `session-reference-store.ts`.<br>- **Health & batching:** Single `getHealth()` call per batch (`L103`), single batch fetch per semantic family (`L161-L181`, `L256-L266`, `L291-L296`).<br>- **Prior finding A1 (strict evidence gate):** `fileEvidenceIssue` (`L673-L692`) enforces exact freshness (`FreshnessState.Current`) when `assessResources` is provided and authoritative `IndexCoverageStatus.Indexed` when `assessResources` or `requireGenerationCoverage` is enabled; applied consistently across exact requests (`L320-L339`), semantic candidates (`candidateEvidenceIssue`, `L626-L661`), and absence classification (`absenceOutcome`, `L764-L774`).<br>- **Prior finding A2 (exact physical lookup evidence vs `DeclarationResolutionTarget` DTO):** `isExactPhysicalReader` (`L1446-L1449`) requires complete `SymbolNode` reads (`getSymbolsByIds` & `findSymbols`) and throws `ExactPhysicalReaderRequiredError` (`L122-L125`) if invoked on a semantic-only reader; exact results preserve `DeclarationResolutionTarget` (`L412-L429`); semantic callers use `executeSemanticBatch(inputs: readonly SemanticSymbolReferenceInput[])` (`L46-L52`, `L89-L91`) without coercing `SymbolReferenceReader`.<br>- **Prior finding A3 (narrow buckets & deduplication):** Lookups deduplicated (`deduplicateLogicalLookups`, `Map`/`Set` deduplication for public/local/qualified/hierarchy lookups, `L143-L160`, `L241-L255`); batch indexes built once (`logicalByName`, `logicalBySurfaceName`, `logicalByOwnerName`, `publicByName`, `localByName`, `targetById`, `membersByOwnerName`, `targetsByQualifiedName`, `L268-L276`); `logicalCandidates` (`L1534-L1541`) selects the narrowest bucket (`surface` → `ownerId` → `name`); `hierarchyPaths` (`L230-L233`) and `bindingPaths` (`L276`, `L1483-L1489`) memoized per unique starting ID.<br>- **Deterministic ordering & Unicode:** Uses shared `compareCodeUnits`, `compareLogicalSymbols`, `compareResolutionSteps`, and numeric coordinate comparisons from `reference-fact-order.ts`. |

### `code-graph:graph-store`

| Requirement                                       | Delta Op | Status   | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :------------------------------------------------ | :------- | :------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared semantic reference reader                  | Added    | **PASS** | `symbol-reference-reader.ts`, `graph-store.ts`, `reference-fact-order.ts`, `session-reference-store.ts`.<br>- `SymbolReferenceReader` is an `abstract class` containing all 9 semantic lookup methods (`L47-L114`).<br>- `GraphStore extends SymbolReferenceReader implements ExactPhysicalSymbolReader` (`L258-L261`), retaining full physical queries and unsupported-feature rejections (`L474-L581`).<br>- `SessionReferenceStore extends SymbolReferenceReader` (`L27`) without coercion to `GraphStore` or `ExactPhysicalSymbolReader`.<br>- Shared normalizers (`normalizeLogicalSymbol`, `normalizeLogicalDeclaration`, `normalizePublicBinding`, `normalizeLocalBinding`) and locale-independent UTF-16/numeric comparators ensure identical rows and ordering without deriving missing `qualifiedName` or inventing coverage.                                                                                                                                                                                                                                                                                                                                                                                            |
| Atomic scoped implementation coverage replacement | Added    | **PASS** | `graph-store.ts` (`L184`, `L1169-L1173`), `scoped-coverage-unsupported-error.ts`, `sqlite-graph-database.ts` (`L2462-L2472`, `L3439-L3752`).<br>- `IndexWriteSession` declares `replaceSpecCoverage?(specIds: readonly string[]): Promise<void>`.<br>- `CompatibilityIndexWriteSession.replaceSpecCoverage` rejects with `ScopedCoverageUnsupportedError` (`SCOPED_COVERAGE_UNSUPPORTED`) before any mutation (`L1169-L1173`), while callers not using scoped replacement retain existing compatibility behavior.<br>- **Prior finding F1 (direct `upsertSpec` preserving incoming deps):** `SQLiteGraphDatabase.upsertSpec` (`L2462-L2472`) and `InMemoryGraphStore.upsertSpec` (`L668-L675`) only delete outgoing `DEPENDS_ON` (`WHERE source = ? AND type = 'DEPENDS_ON'`), preserving incoming `DEPENDS_ON` and existing `COVERS_*` relations; `removeSpec` (`L4307-L4310`) deletes all incoming/outgoing relations independently of scope.<br>- **Prior finding F2 (scoped endpoint validation):** Both source (`specs`) and target (`files` for `COVERS_FILE`, `logical_symbols` for `COVERS_SYMBOL`) are validated against the final generation on insert (`L3710-L3711`) and pruned for retained coverage (`L3690-L3699`). |

### `code-graph:sqlite-graph-store`

| Requirement                        | Delta Op | Status   | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :--------------------------------- | :------- | :------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SQLite scoped coverage staging     | Added    | **PASS** | `sqlite-worker-protocol.ts` (`L383`), `sqlite-graph-store.ts` (`L1167-L1175`), `sqlite-worker.ts` (`L74`, `L605-L611`, `L637`), `sqlite-graph-database.ts` (`L2992-L3001`, `L3439-L3448`, `L3482`, `L3595-L3607`, `L3690-L3752`).<br>- Stages coverage replacement scope into `temp.stage_removals` with `kind = 'coverage'` (`PRIMARY KEY (kind, id)`, `INSERT OR IGNORE` deduplicating repeated IDs), tied to the worker `sessionId` with no main-DB transaction spanning staging RPCs.<br>- Single atomic `db.transaction()` replaces scoped coverage, prunes dangling retained coverage, validates endpoints on `INSERT INTO relations ... ON CONFLICT(source, target, type) DO UPDATE`, preserves unrelated relations and semantic facts when reference facts are not staged, and retains legacy full-coverage replacement when `hasScopedCoverageReplacement !== true`.<br>- `finally` block and `rollbackBulkStagingSession` clean up TEMP tables and restore `temp_store = MEMORY`; failed commit/rollback/invalid session leaves prior generation intact. |
| SQLite semantic reader conformance | Added    | **PASS** | `sqlite-graph-database.ts` (`L1460-L1566`, `L2711-L2910`, `L5100-L5182`), `sqlite-graph-store.ts` (`L899-L1036`).<br>- All semantic queries normalize rows via `normalizeLogicalSymbol`, `normalizeLogicalDeclaration`, `normalizePublicBinding`, `normalizeLocalBinding` and sort via shared `reference-fact-order.ts` comparators rather than SQLite collation.<br>- Preserves first-requested-ID order in `findDeclarations` (`L1483`, `L1500-L1507`) and `findLogicalDeclarationsByDeclarationIds` (`L1521`, `L1536-L1542`).<br>- Retains complete exact physical-symbol queries (`getSymbolsByIds`, `findSymbols`) and requires no permanent schema version bump.                                                                                                                                                                                                                                                                                                                                                                                             |

---

## 2. Discrepancies

**None found.** All five added/modified requirements across `code-graph:resolve-symbol-reference`, `code-graph:graph-store`, and `code-graph:sqlite-graph-store` — including all five prior audit findings (A1, A2, A3, F1, F2) — are satisfied cleanly with no spec-drift or code-bug discrepancies.

---

## 3. Test Coverage Assessment

All relevant Vitest suites executed cleanly (**6 files, 348/348 tests passed**):

- `session-reference-store.spec.ts` (2 tests) & `symbol-reference-reader.contract.ts`: Exercises all 9 `SymbolReferenceReader` methods on both `SessionReferenceStore` and `SQLiteGraphStore` with Unicode (supplementary `😀`, PUA `\uE000`, `É`), duplicate inputs, unknown IDs, optional axes, empty inputs, numeric line ordering (`[1, 2, 10]`), first-requested-ID ordering, non-derivation of missing `qualifiedName`, and deep equality of `ResolveSymbolReference.executeSemanticBatch`.
- `resolve-symbol-reference.spec.ts` (62 tests): Covers strict coverage & freshness evidence gating (A1, `L310-L360`), mixed/duplicated/reordered/chunked batches preserving exact `DeclarationResolutionTarget` DTOs (A2, `L915-L960`), and high-cardinality single-query batch indexing (A3, `L962-L986`).
- `graph-store.contract.spec.ts` (62 tests) & `graph-store.contract.ts`: Covers scoped coverage replacement with empty/nonempty/duplicate scopes, rollback, dangling-endpoint pruning, endpoint validation against final generation (F2, `L727-L932`), compatibility writer rejection with `SCOPED_COVERAGE_UNSUPPORTED` (`L934-L949`), and direct `upsertSpec` preserving incoming `DEPENDS_ON` and `COVERS_FILE` while `removeSpec` removes all (F1, `L2650-L2661`).
- `sqlite-graph-store.spec.ts` (194 tests): Runs the full `graph-store.contract.ts` against `SQLiteGraphStore` plus injected transaction failure rollback preserving prior coverage (`L1210-L1261`).
- `sqlite-worker-protocol.spec.ts` (4 tests) & `sqlite-worker-lifecycle.spec.ts` (24 tests): Verifies `stageBulkCoverageReplacement` structured-clone safety, empty-scope transmission, `maxPendingOperations=1` staging, and post-commit `BulkSessionStateError` rejection.

**Non-blocking coverage observation (advisory):**

- No direct unit test currently invokes `ResolveSymbolReference.execute` / `executeBatch` with an exact selector (`declarationSymbolId` or `position`) against a semantic-only `SymbolReferenceReader` (e.g., `SessionReferenceStore`) to assert `ExactPhysicalReaderRequiredError` (`EXACT_PHYSICAL_READER_REQUIRED`) at runtime. The runtime guard (`resolve-symbol-reference.ts:122-125`) and compile-time `SemanticSymbolReferenceInput` type guard are both in place, so this is not a compliance discrepancy, only a minor opportunity to harden regression tests.

---

## 4. Consistency with Global & Dependency Specs

| Global Spec                      | Status   | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| :------------------------------- | :------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture`   | **PASS** | Strict layer boundaries preserved (`domain/` has zero I/O imports; `application/` imports only `domain/`; `infrastructure/` implements domain ports). `SymbolReferenceReader` is an `abstract class` with explicit methods; `reference-fact-order.ts` exports plain stateless functions; new errors extend `SpecdCodeGraphError` → `SpecdError`; `packages/code-graph/src/index.ts` exports only ports and errors, not concrete adapters. |
| `default:_global/conventions`    | **PASS** | `kebab-case.ts` file naming, ESM `.js` extensions, named exports only, zero `any`, explicit return types on exported functions and methods, typed `SpecdError` subclasses with stable `code` getters.                                                                                                                                                                                                                                     |
| `default:_global/testing`        | **PASS** | Vitest only, tests under `test/` mirroring `src/`, no snapshot tests, integration tests use `mkdtempSync(join(tmpdir(), ...))` with cleanup in `afterEach`/`finally`.                                                                                                                                                                                                                                                                     |
| `default:_global/cross-platform` | **PASS** | UTF-16 code-unit and numeric comparators are locale- and OS-independent; logical graph paths remain forward-slash normalized; filesystem test fixtures use `os.tmpdir()` and `node:path.join`.                                                                                                                                                                                                                                            |

---

## 5. Summary Counts

- **Requirements checked:** 5 (across 3 change specs) + 4 global specs
- **Passed:** 5 / 5 (100%)
- **Discrepancies:**
  - **CRITICAL:** 0
  - **HIGH:** 0
  - **MEDIUM:** 0
  - **LOW:** 0

---

### Batch 3 — CLI & Docs (`_partial-cli-docs.md`)

# Spec-Compliance Audit Partial Report — CLI, SDK Exports & Docs (`cli:graph-index`)

- **Change:** `code-graph-coverage-resolution-optimization`
- **Spec:** `cli:graph-index` (merged preview) + global specs (`default:_global/architecture`, `default:_global/conventions`, `default:_global/docs`, `default:_global/testing`)
- **Scope:**
  - `packages/cli/src/commands/graph/index-graph.ts`
  - `packages/code-graph/src/domain/value-objects/index-result.ts`
  - `packages/sdk/src/index.ts`
  - `docs/cli/graph.md`
  - `docs/cli/cli-reference.md`
  - `docs/adr/0024-logical-symbol-resolution.md`
  - `docs/adr/0025-nonblocking-worker-sqlite-graph-store.md`
  - `packages/cli/test/commands/graph-index.spec.ts`
  - `packages/cli/test/commands/graph-index-integration.spec.ts`
  - `packages/sdk/test/orchestration/run-index-project-graph.spec.ts`
  - `packages/code-graph/test/barrel.spec.ts`

---

## 1. Requirements Summary

| Spec              | Requirement                                                                                                                                                | Change Op                       | Status                       | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli:graph-index` | Coverage resolution telemetry presentation — text progress before bulk loading                                                                             | ADDED                           | PASS                         | `packages/cli/src/commands/graph/index-graph.ts` (`onProgress` writes `\rIndexing: ${pct}% ${progress.phase}` in arrival order and tracks `lastProgressPhase`); `packages/cli/src/graph-index-task.ts` forwards `(percent, phase)` unchanged.                                                                                                                                                                                       |
| `cli:graph-index` | Coverage resolution telemetry presentation — text summary displays `specCoverageResolution` duration, total & unique references                            | ADDED                           | PASS                         | `packages/cli/src/commands/graph/index-graph.ts` (`formatTextIndexResult` renders `specCoverageResolution: <totalReferences> references, <uniqueReferences> unique, <durationMs>ms`).                                                                                                                                                                                                                                               |
| `cli:graph-index` | Coverage resolution telemetry presentation — JSON & TOON expose additive `IndexResult.phaseMetrics.specCoverageResolution` without progress                | ADDED                           | PASS                         | `packages/code-graph/src/domain/value-objects/index-result.ts` (`SpecCoverageResolutionMetric extends IndexPhaseMetric` with `totalReferences`, `uniqueReferences`); `packages/sdk/src/index.ts` re-exports `SpecCoverageResolutionMetric`; `packages/cli/src/commands/graph/index-graph.ts` omits `onProgress`/`onEvent` for non-text formats, outputs `result` unchanged, and lists the new field in Commander after-help schema. |
| `cli:graph-index` | Coverage resolution telemetry presentation — existing phase metrics, counts, diagnostics, and exit behavior intact                                         | ADDED                           | PASS                         | All 7 existing `IndexPhaseMetrics` fields, counts, diagnostics, errors, size-skip, overlap, `importDiagnostics`, and exit codes (`0`/`1`/`3`) remain unchanged.                                                                                                                                                                                                                                                                     |
| `cli:graph-index` | Coverage resolution telemetry presentation — worker-silent warning during coverage phase attributes wait to coverage without file blame or exclusion hints | ADDED                           | PASS                         | `packages/cli/src/commands/graph/index-graph.ts` (`FILE_PROCESSING_PHASE_PREFIXES = ['Analyzing files', 'Resolving imports']`; `isFileProcessingPhase('Resolving spec coverage — ...')` returns `false`; `formatWorkerSilentWarning` outputs `warning: no progress for <N>s during <phase>.` with no file name or `graph.excludePaths`/`graph.maxFileBytes` hint).                                                                  |
| `cli:graph-index` | CLI reference documentation — coverage phase, counts, duration, and committed-reader incremental behavior                                                  | MODIFIED (new bullet)           | PASS                         | Documented in both `docs/cli/graph.md` (lines 57–58) and `docs/cli/cli-reference.md` (lines 1281, 1284–1289), including `Resolving spec coverage`, `totalReferences`, `uniqueReferences`, `count`, `durationMs`, file-only exclusion, committed-reader incremental behavior, skipped-projection zeros, and phase-aware silence attribution.                                                                                         |
| `cli:graph-index` | CLI reference documentation — full `docs/cli/graph.md` coverage of pre-existing `graph index` & subcommand bullets                                         | MODIFIED (pre-existing clauses) | PARTIAL (pre-existing drift) | Several pre-existing bullets (`importDiagnostics`, built-in default exclusion list, replace semantics, negation example, workspace `maxFileBytes`/`largeFilePaths` combining, bootstrap explanation, and examples/`--config`/`--path` for `search`/`hotspots`/`stats`) live in `docs/cli/cli-reference.md` rather than `docs/cli/graph.md`. See Discrepancy D-1.                                                                    |

---

## 2. Discrepancies

### D-1 [LOW — Pre-existing, not introduced by this change]: Pre-existing `CLI reference documentation` bullets live in `docs/cli/cli-reference.md` rather than `docs/cli/graph.md`

- **Location:** `docs/cli/graph.md` vs `docs/cli/cli-reference.md` (lines 1290–1365) and `cli:graph-index` (`Requirement: CLI reference documentation`)
- **Observed:** The delta in this change added one bullet (coverage resolution phase, counts, duration, and committed-reader incremental behavior) to `Requirement: CLI reference documentation` and satisfied it in both `docs/cli/graph.md` and `docs/cli/cli-reference.md`. However, auditing the full modified requirement against `docs/cli/graph.md` shows that several **pre-existing** bullets required in `docs/cli/graph.md` are only present in `docs/cli/cli-reference.md`:
  - `importDiagnostics` text-mode presentation and structured-mode exposure (`docs/cli/cli-reference.md:1290-1294`)
  - Built-in default exclusion list, replace semantics for `graph.excludePaths`, negation re-include example, `graph.respectGitignore`, bootstrap/no-config fallback explanation, and workspace-level `maxFileBytes`/`largeFilePaths` combining (`docs/cli/cli-reference.md:1307-1365`)
  - Usage examples and `--config`/`--path` context flags for `search`, `hotspots`, and `stats` in `docs/cli/graph.md`
- **Spec-drift hypothesis:** When CLI docs were split from `docs/cli/cli-reference.md` into per-command pages (`docs/cli/graph.md`), the spec requirement's target path was updated to `docs/cli/graph.md` without reflecting that some reference sections remained in `docs/cli/cli-reference.md` (notably, the existing unit test `packages/cli/test/commands/graph-index.spec.ts:756-765` still reads `docs/cli/cli-reference.md`).
- **Doc-bug hypothesis:** `docs/cli/graph.md` is incomplete relative to the spec requirement and those pre-existing sections should be migrated/mirrored from `docs/cli/cli-reference.md` into `docs/cli/graph.md`.

> **Note:** Zero discrepancies were found in any code, type export, test, ADR, or documentation content introduced or modified by `code-graph-coverage-resolution-optimization`.

---

## 3. Test Coverage Assessment

All four scoped test suites were executed with Vitest and **passed completely (84/84 tests)**:

| Test File                                                         | Tests | Result | Coverage of Change Requirements                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------- | ----- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/cli/test/commands/graph-index.spec.ts`                  | 42    | PASS   | Covers text summary (`specCoverageResolution: 4 references, 2 unique, 120ms`), coverage-phase progress rendering (`Indexing: 83% Resolving spec coverage — 1/2 references`), coverage-phase `worker-silent` attribution without prior-file blame or exclusion hints, and JSON/TOON structured output preserving `specCoverageResolution`/`totalReferences`/`uniqueReferences` without progress (`onProgress === undefined`). |
| `packages/cli/test/commands/graph-index-integration.spec.ts`      | 4     | PASS   | Exercises the publish-shaped CLI in a real isolated child process, asserting `specCoverageResolution: 0 references, 0 unique` in text mode and `phaseMetrics.specCoverageResolution` (`totalReferences`, `uniqueReferences`, `count`) in both JSON and TOON modes without progress/IPC leakage.                                                                                                                              |
| `packages/sdk/test/orchestration/run-index-project-graph.spec.ts` | 24    | PASS   | Verifies `runIndexProjectGraph` passes `phaseMetrics.specCoverageResolution` through unchanged and forwards `onProgress`.                                                                                                                                                                                                                                                                                                    |
| `packages/code-graph/test/barrel.spec.ts`                         | 14    | PASS   | Verifies the `@specd/code-graph` public barrel runtime allow-list and confirms no concrete adapters or internal classes leak.                                                                                                                                                                                                                                                                                                |

### Minor Test Observations (Non-blocking)

- `packages/cli/test/commands/graph-index.spec.ts:756-765` checks `docs/cli/cli-reference.md` for `importDiagnostics` and `Indexing specs`/`Analyzing files`, but does not assert the new `Resolving spec coverage` / `specCoverageResolution` documentation in `docs/cli/graph.md` or `docs/cli/cli-reference.md`.
- `packages/cli/test/commands/graph-index-integration.spec.ts` exercises a fixture without spec symbol links (`0 references, 0 unique`); distinct non-zero counts (`totalReferences: 4, uniqueReferences: 2`) are verified at the CLI unit level (`graph-index.spec.ts`) and SDK unit level (`run-index-project-graph.spec.ts`).

---

## 4. Consistency with Global & Dependency Specs

- **`default:_global/architecture` — PASS:**
  - `@specd/cli` remains a pure delivery adapter with no business logic and no direct dependency or import on `@specd/code-graph` (verified in `index-graph.ts` and `graph-index.spec.ts:217-227`).
  - `packages/code-graph/src/domain/value-objects/index-result.ts` stays pure domain (type-only imports from sibling domain value objects, zero I/O).
  - Curated public barrels are preserved: `SpecCoverageResolutionMetric` is exported from `packages/code-graph/src/public.ts` and re-exported from `packages/sdk/src/index.ts`; no concrete adapters or infrastructure implementations are exposed.
- **`default:_global/conventions` — PASS:**
  - Strict TypeScript, ESM `.js` specifiers, named exports only, no `any`, no `@ts-ignore`/`@ts-expect-error`, explicit return types on all exported functions, `readonly` properties on `SpecCoverageResolutionMetric` and `IndexPhaseMetrics`.
- **`default:_global/docs` — PASS (for this change's edits):**
  - `docs/cli/graph.md` has valid frontmatter (`title`, `description`, `sidebar_position`), is listed in `docs/cli/index.md` and `apps/public-web/sidebars.ts`, and was updated in the same change as the output contract change.
  - `docs/cli/cli-reference.md` was also updated consistently.
  - `docs/adr/0024-logical-symbol-resolution.md` and `docs/adr/0025-nonblocking-worker-sqlite-graph-store.md` follow MADR format with frontmatter, `### Spec` under `## More Information`, and `### Confirmation` sections in both the main decision and the new amendments.
  - JSDoc comments are present on `SpecCoverageResolutionMetric`, its properties, and all functions in `index-graph.ts`.
- **`default:_global/testing` — PASS:**
  - All tests use Vitest, `.spec.ts` naming in `test/`, no snapshot tests, and cross-platform path/temp-dir handling (`os.tmpdir()`, `node:path`, `fileURLToPath`, cleanup in `afterEach`).

---

## 5. Summary Counts

- **Requirements checked:** 7 (6 added/newly-modified clauses in `cli:graph-index` + 1 pre-existing full-doc clause; plus 4 global specs)
- **Passed:** 6 / 7 (100% of newly added/modified change scope; 4 / 4 global specs)
- **Discrepancies:**
  - **CRITICAL:** 0
  - **HIGH:** 0
  - **MEDIUM:** 0
  - **LOW:** 1 (D-1: pre-existing `docs/cli/graph.md` vs `docs/cli/cli-reference.md` documentation drift, not introduced by this change)
