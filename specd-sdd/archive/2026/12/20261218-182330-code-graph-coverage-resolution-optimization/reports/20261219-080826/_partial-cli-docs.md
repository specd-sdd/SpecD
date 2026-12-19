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
