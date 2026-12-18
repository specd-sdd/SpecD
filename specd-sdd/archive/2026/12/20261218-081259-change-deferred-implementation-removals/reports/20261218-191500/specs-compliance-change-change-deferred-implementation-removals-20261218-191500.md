# Spec Compliance Audit Report — `change-deferred-implementation-removals` (Post-Fix Re-Audit)

- **Mode:** `--change change-deferred-implementation-removals`
- **Generated:** 2026-12-18 19:15:00
- **Prior Baseline Audit:** `../20261218-183900/specs-compliance-change-change-deferred-implementation-removals-20261218-183900.md`

## Aggregated Summary

| Metric                          | Core | SDK & CLI |  Total |
| ------------------------------- | ---: | --------: | -----: |
| **Requirements Checked**        |   15 |        21 | **36** |
| **Compliant**                   |   15 |        20 | **35** |
| **Change-Scoped Discrepancies** |    0 |         0 |  **0** |
| **Pre-Existing Discrepancies**  |    0 |         1 |  **1** |
| **Missing Tests**               |    0 |         0 |  **0** |

## Resolution Verification (Since 18:39 Audit)

1. **RESOLVED — `core:archive-change` Discrepancy #1 (`applyPersistedImplementationMutation`):**
   - [apply-persisted-implementation-mutation.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts#L62-L66) now checks `if (existing.symbols === undefined) return current` before filtering symbols on `action: 'remove'`, so symbol-level deferred removals against file-level persisted entries are a safe no-op.
   - Covered by new test in [archive-change.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/application/use-cases/archive-change.spec.ts) (`79/79` passing) and [apply-persisted-implementation-mutation.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/application/use-cases/_shared/apply-persisted-implementation-mutation.spec.ts) (`5/5` passing).
2. **RESOLVED — `default:_global/docs` Discrepancy #1 (`docs/cli/cli-reference.md`):**
   - [docs/cli/cli-reference.md](file:///Users/monki/Documents/Proyectos/specd/docs/cli/cli-reference.md#L357-L416) (`### change implementation`) updated alongside [docs/cli/changes.md](file:///Users/monki/Documents/Proyectos/specd/docs/cli/changes.md) to document `removedLinks`, removal-driven `outOfScopeSpecIds`, automatic deferred removals on `remove`, and that `remove` does not require on-disk file existence.
3. **RESOLVED — All 6 Missing Tests:**
   - `resolveUpdateImplementationTrackingDeps` `workspaceCodeRoots` wiring (`update-implementation-tracking.spec.ts`: `4/4` passing)
   - Absent-symbol no-op on symbol-level & file-level entries, nonexistent out-of-scope spec discard, and duplicate raw-path normalization merging (`archive-change.spec.ts`: `79/79` passing)
   - CLI whole-file `remove` JSON output returning `implementationTracking.removedLinks` (`change-implementation.spec.ts`: `23/23` passing)
   - CLI `enrichImplementationTracking` forwarding non-empty `removedLinks` (`change-implementation-tracking.spec.ts`: `3/3` passing)
4. **Persisted-State Encapsulation (`core:spec-lock`):** Confirmed **ZERO** direct disk reads/writes of `spec-lock.json` across `domain/`, `application/`, `sdk/`, and `cli/`.
5. **Pre-existing non-change note (1):** Pre-existing partial test stubs using `as unknown as` in SDK/CLI test helpers (`default:_global/testing`).

## Test Execution Summary

- `@specd/core` (7 files): **372/372 passed**
- `@specd/sdk` (1 file): **8/8 passed**
- `@specd/cli` (2 files): **26/26 passed**
- **Total:** **406/406 passed**, **0 failed**.
