# Spec Compliance Audit Report (Follow-up) — `code-graph-coverage-resolution-optimization`

- **Timestamp:** `2026-12-19 09:16:27`
- **Mode:** `--change code-graph-coverage-resolution-optimization`
- **Prior Baseline Report:** `reports/20261219-080826/specs-compliance-change-code-graph-coverage-resolution-optimization-20261219-080826.md` (`code-graph:indexer`, `code-graph:graph-store`, and `code-graph:sqlite-graph-store` unchanged since prior 0-discrepancy audit).
- **Partial Report (retained for traceability):** `_partial-followup-audit.md`

---

## Executive Summary

| Scope                                                       | Status          | CRITICAL |  HIGH | MEDIUM |   LOW |
| ----------------------------------------------------------- | --------------- | -------: | ----: | -----: | ----: |
| `code-graph:indexer` _(unchanged from 08:08:26)_            | PASS            |        0 |     0 |      0 |     0 |
| `code-graph:graph-store` _(unchanged from 08:08:26)_        | PASS            |        0 |     0 |      0 |     0 |
| `code-graph:sqlite-graph-store` _(unchanged from 08:08:26)_ | PASS            |        0 |     0 |      0 |     0 |
| `code-graph:resolve-symbol-reference` _(re-verified)_       | PASS            |        0 |     0 |      0 |     0 |
| `cli:graph-index` _(re-verified)_                           | PARTIAL (`F-1`) |        0 |     0 |      1 |     0 |
| **Total**                                                   |                 |    **0** | **0** |  **1** | **0** |

---

## Detailed Findings (`_partial-followup-audit.md`)

# Follow-up Spec Compliance Audit (Partial)

- **Change:** `code-graph-coverage-resolution-optimization`
- **Scope:** Follow-up verification of `cli:graph-index` (`Requirement: CLI reference documentation`, `Requirement: Coverage resolution telemetry presentation`) and `code-graph:resolve-symbol-reference` (`ExactPhysicalReaderRequiredError` unit test coverage).
- **Auditor Mode:** Read-only verification.

---

## Requirements Summary

| Spec                                  | Requirement                                                                                                    | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli:graph-index`                     | `Requirement: CLI reference documentation` (`graph index` bullets)                                             | **PASS**    | All 15 `graph index` bullets satisfied in `docs/cli/graph.md` (L24–L98): flags, `--exclude-path` semantics, `--config`/`--path` mutual exclusivity, bootstrap/no-config fallback, `graph.excludePaths` & `graph.respectGitignore`, project-relative paths & `graph why` pointer, `maxFileBytes`/`largeFilePaths` (256 KiB default, `0` disables, workspace override/additive combine, size-skip summary & hint), failure causes & diagnostics, `importDiagnostics` text & structured behavior, phase-aware `worker-silent` warnings, `Resolving spec coverage` progress & `phaseMetrics.specCoverageResolution` telemetry & committed-reader incremental behavior, built-in default exclusions, replace semantics, negation re-include example, and `largeFilePaths` example. |
| `cli:graph-index`                     | `Requirement: CLI reference documentation` (other subcommands: `search`, `hotspots`, `stats`, `impact`, `why`) | **PARTIAL** | `search`, `hotspots`, `stats`, and `why` include signature, flag descriptions, usage examples, and `--config`/`--path` bootstrap context. **`impact`** (`docs/cli/graph.md` L145–L236) includes signature, usage examples, and most flags, but **omits `--config`, `--path`, and the graph CLI context/bootstrap-only fallback model**, even though `specd graph impact --help` supports both `--config <path>` and `--path <path>`.                                                                                                                                                                                                                                                                                                                                          |
| `cli:graph-index`                     | `Requirement: Coverage resolution telemetry presentation`                                                      | **PASS**    | `docs/cli/graph.md` (L60–L61) and `docs/cli/cli-reference.md` both document `Resolving spec coverage` and `specCoverageResolution`; `packages/cli/test/commands/graph-index.spec.ts` (L170–L186, L561–L592, L756–L773) verifies text progress, result summary, phase-aware silence attribution, JSON/TOON progress-free metrics, and doc assertions in both doc files.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `code-graph:resolve-symbol-reference` | `Requirement: Batch and backend-independent resolution` (exact physical reader capability guard)               | **PASS**    | `packages/code-graph/src/application/use-cases/resolve-symbol-reference.ts` (L105–L125) validates selectors before checking `isExactPhysicalReader` and throwing `ExactPhysicalReaderRequiredError` (`EXACT_PHYSICAL_READER_REQUIRED`). Directly verified by new unit test in `packages/code-graph/test/application/use-cases/resolve-symbol-reference.spec.ts` (L990–L1032).                                                                                                                                                                                                                                                                                                                                                                                                 |

---

## Discrepancies

### F-1 (MEDIUM) — `docs/cli/graph.md` omits `--config`, `--path`, and bootstrap context model for `graph impact`

- **Spec:** `cli:graph-index` — `Requirement: CLI reference documentation`
- **Spec Clause:**
  > For each other subcommand (`search`, `hotspots`, `stats`, `impact`, `why`), the documentation MUST include: command signature, flag descriptions, at least one usage example, and the graph CLI context model (`--config`, `--path`, bootstrap-only fallback semantics) when the command supports those flags.
- **Evidence:**
  - `node packages/cli/dist/index.js graph impact --help` confirms `graph impact` supports `--config <path>` and `--path <path>` (alongside `--export`, `--from`, `--kind`, `--workspace`, `--exclude-workspace`).
  - `docs/cli/graph.md` lines 153–168 (`## graph impact` -> `### Options`) lists neither `--config <path>` nor `--path <path>`, and has no note describing the configured-vs-bootstrap context model (unlike `search` L122–L126, `hotspots` L259–L263, and `stats` L299–L303).
- **Remediation:** Add `--config <path>` and `--path <path>` rows to the `## graph impact` options table in `docs/cli/graph.md` and note that context resolution follows the same configured-vs-bootstrap model as `graph index` (`--config` and `--path` are mutually exclusive; `--path` and no-config fallback are bootstrap-only).

---

## Test Coverage

Targeted test suites executed and verified:

1. **`packages/cli/test/commands/graph-index.spec.ts`** — **42/42 passed** (`pnpm --filter @specd/cli exec vitest run test/commands/graph-index.spec.ts`)
   - L756–L773 (`documents phase-aware silence, coverage telemetry, and import diagnostics in CLI docs`) reads both `docs/cli/cli-reference.md` and `docs/cli/graph.md` and asserts `import diagnostics`, `Indexing specs`, `Analyzing files`, `importDiagnostics`, `Resolving spec coverage`, and `specCoverageResolution` in both files.
   - L170–L186, L561–L592 cover `Resolving spec coverage` progress, `specCoverageResolution` summary counts/duration, worker-silent phase attribution without prior-file blame, and JSON/TOON structured metrics without progress.
2. **`packages/code-graph/test/application/use-cases/resolve-symbol-reference.spec.ts`** — **63/63 passed** (`pnpm --filter @specd/code-graph exec vitest run test/application/use-cases/resolve-symbol-reference.spec.ts`)
   - L990–L1032 (`rejects exact physical selectors on a semantic-only reader after validating conflicting selectors`) directly constructs `SessionReferenceStore` and verifies:
     - `declarationSymbolId` via `resolver.execute(...)` rejects with `ExactPhysicalReaderRequiredError` (`code: 'EXACT_PHYSICAL_READER_REQUIRED'`).
     - `position` (with `filePath`) via `resolver.executeBatch([...])` rejects with `ExactPhysicalReaderRequiredError`.
     - Conflicting selectors (`declarationSymbolId` + `position`) return `{ status: 'unresolved', reasonCode: 'INVALID_SELECTOR' }`, confirming validation precedes the capability guard.

---

## Summary Counts

- **CRITICAL:** 0
- **HIGH:** 0
- **MEDIUM:** 1 (`F-1`: `docs/cli/graph.md` missing `--config`/`--path` and bootstrap context model under `graph impact`)
- **LOW:** 0
