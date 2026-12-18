# Spec Compliance Audit — Batch: core

- **Change:** `change-deferred-implementation-removals`
- **Audit Scope:** `@specd/core` (5 changed specs + global specs + `core:spec-lock`)
- **Test Execution:** `pnpm --filter @specd/core exec vitest run` on all 7 in-scope test files — **7/7 files passed, 372/372 tests passed**.

---

## Summary Counts

| Category                                                                 | Count                                                                                                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Specs audited (changed)                                                  | 5 (`core:change`, `core:change-manifest`, `core:update-implementation-tracking`, `core:get-implementation-review`, `core:archive-change`)        |
| Global / reference specs checked                                         | 5 (`default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `core:spec-lock`) |
| **COMPLIANT** requirements (in-change deltas)                            | **10 / 10**                                                                                                                                      |
| **CODE-BUG** findings                                                    | **0**                                                                                                                                            |
| **SPEC-DRIFT** findings (introduced by this change)                      | **0**                                                                                                                                            |
| **Pre-existing spec-drift** observations (outside this change's delta)   | **1** (`graph.excludePaths` filtering in `ArchiveChange`)                                                                                        |
| **Missing / light test coverage** notes (non-blocking)                   | **3**                                                                                                                                            |
| Direct `spec-lock.json` disk reads/writes in `domain/` or `application/` | **0** (CONFIRMED)                                                                                                                                |

---

## Per-Spec Compliance Matrix

### 1. `core:change` — COMPLIANT

- **Implementation verified:**
  - `packages/core/src/domain/entities/change.ts`
  - `packages/core/src/domain/entities/index.ts`
  - `packages/core/src/public.ts`
- **Tests verified:**
  - `packages/core/test/domain/entities/change.spec.ts` (118/118 passed)

| Requirement / Scenario                                                                                                                                                                                                 | Status   | Evidence                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `Implementation tracking state` distinguishes `trackedImplementationFiles`, `implementationLinks`, and `removedImplementationLinks` (raw project-relative logical paths)                                               | **PASS** | `change.ts:219, 259-266, 291, 483-489`; `RemovedImplementationLink` re-exported from `domain/entities/index.ts:17` and `public.ts:455`. |
| `Deferred implementation link removals` — whole-file removal subsumes symbol-level removal and clears pending `implementationLinks` entry                                                                              | **PASS** | `change.ts:657-662, 844-854`; tested in `change.spec.ts:1525-1548`.                                                                     |
| `Deferred implementation link removals` — symbol-level removal merges deduplicated symbols and is a no-op under existing whole-file removal                                                                            | **PASS** | `change.ts:856-866`; tested in `change.spec.ts:1550-1580`.                                                                              |
| `Deferred implementation link removals` — `addImplementationLink` with `fileLinkExplicit: true` cancels pending deferred removal                                                                                       | **PASS** | `change.ts:620-623`; tested in `change.spec.ts:1582-1599`.                                                                              |
| `Deferred implementation link removals` — `addImplementationLink` with `fileLinkExplicit: false` prunes matching symbols from symbol-level removal (deleting entry if none remain) while preserving whole-file removal | **PASS** | `change.ts:624-639`; tested in `change.spec.ts:1601-1658`.                                                                              |
| `Deferred implementation link removals` — `clearRemovedImplementationLink` removes matching entry or specified symbols without modifying `implementationLinks`                                                         | **PASS** | `change.ts:676-703`; tested in `change.spec.ts:1660-1674`.                                                                              |
| `Deferred implementation link removals` — blank `specId`, blank `file`, or empty/blank `symbols` throws `InvalidChangeError`                                                                                           | **PASS** | `change.ts:333-337, 825-837`; tested in `change.spec.ts:1676-1691`.                                                                     |

---

### 2. `core:change-manifest` — COMPLIANT

- **Implementation verified:**
  - `packages/core/src/infrastructure/fs/manifest.ts`
  - `packages/core/src/infrastructure/fs/change-repository.ts`
- **Tests verified:**
  - `packages/core/test/infrastructure/fs/change-repository.spec.ts` (106/106 passed)

| Requirement / Scenario                                                                                                                      | Status   | Evidence                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `Manifest structure` includes optional `removedImplementationLinks` with non-empty `specId`, non-empty `file`, optional non-empty `symbols` | **PASS** | `manifest.ts:89-97, 350-354, 382, 446`.                                                             |
| Manifest round-trips whole-file and symbol-level `removedImplementationLinks` and defaults missing field to `[]`                            | **PASS** | `change-repository.ts:1471-1473, 1685-1690, 1706`; tested in `change-repository.spec.ts:2858-2889`. |

---

### 3. `core:update-implementation-tracking` — COMPLIANT

- **Implementation verified:**
  - `packages/core/src/application/use-cases/update-implementation-tracking.ts`
  - `packages/core/src/application/use-cases/_shared/implementation-tracking.ts`
  - `packages/core/src/application/use-cases/_shared/resolve-workspace-canonical-file.ts`
  - `packages/core/src/composition/use-cases/update-implementation-tracking.ts`
  - `packages/core/src/composition/kernel.ts` (verified delegation)
- **Tests verified:**
  - `packages/core/test/application/use-cases/update-implementation-tracking.spec.ts` (58/58 passed)
  - `packages/core/test/composition/use-cases/update-implementation-tracking.spec.ts` (4/4 passed)

| Requirement / Scenario                                                                                                                                                                                                                                                                              | Status   | Evidence                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Remove mutation removes implementation links` — does not require file on disk; removes in-change links; reads persisted state exclusively via `SpecRepository.readPersistedState(spec)`; converts raw file via `resolveWorkspaceCanonicalFile` using `workspaceCodeRoots` (fallback `projectRoot`) | **PASS** | `update-implementation-tracking.ts:210, 325-374`.                                                                                                                                     |
| Whole-file deferred removal scheduled when persisted link exists even if file is missing on disk                                                                                                                                                                                                    | **PASS** | `update-implementation-tracking.ts:362-365`; tested in `update-implementation-tracking.spec.ts:1029-1061`.                                                                            |
| Symbol-level deferred removal scheduled only for symbols present in persisted state                                                                                                                                                                                                                 | **PASS** | `update-implementation-tracking.ts:367-373`; tested in `update-implementation-tracking.spec.ts:1063-1096`.                                                                            |
| Removing in-change-only link does not record deferred removal                                                                                                                                                                                                                                       | **PASS** | `update-implementation-tracking.ts:351, 360`; tested in `update-implementation-tracking.spec.ts:1098-1134`.                                                                           |
| `Persistence and result projection` returns `ImplementationTrackingProjection` with `trackedFiles`, `links`, and `removedLinks`                                                                                                                                                                     | **PASS** | `_shared/implementation-tracking.ts:9-29`; `update-implementation-tracking.ts:136, 185`.                                                                                              |
| `Config-based factory delegates through resolveUpdateImplementationTrackingDeps` wires `workspaceCodeRoots` from configured workspaces                                                                                                                                                              | **PASS** | `composition/use-cases/update-implementation-tracking.ts:15-49, 100-112`; `kernel.ts:387-389`; tested in `test/composition/use-cases/update-implementation-tracking.spec.ts:112-118`. |

---

### 4. `core:get-implementation-review` — COMPLIANT

- **Implementation verified:**
  - `packages/core/src/application/use-cases/get-implementation-review.ts`
  - `packages/core/src/application/use-cases/_shared/implementation-tracking.ts`
- **Tests verified:**
  - `packages/core/test/application/use-cases/get-implementation-review.spec.ts` (2/2 passed)

| Requirement / Scenario                                                                                                                                                                           | Status   | Evidence                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Result projection` returns `implementationTracking` (`trackedFiles`, `links`, `removedLinks`) and `specIds` solely from `ChangeRepository`, without mutating state or scanning `spec-lock.json` | **PASS** | `get-implementation-review.ts:25-54` depends solely on `ChangeRepository` and calls `projectImplementationTracking(change)`; tested in `get-implementation-review.spec.ts:12-44`. |

---

### 5. `core:archive-change` — COMPLIANT

- **Implementation verified:**
  - `packages/core/src/application/use-cases/archive-change.ts`
  - `packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts`
  - `packages/core/src/application/use-cases/_shared/resolve-workspace-canonical-file.ts`
- **Tests verified:**
  - `packages/core/test/application/use-cases/archive-change.spec.ts` (79/79 passed)
  - `packages/core/test/application/use-cases/_shared/apply-persisted-implementation-mutation.spec.ts` (5/5 passed)

| Requirement / Scenario                                                                                                                                                                                                                                                                                                         | Status   | Evidence                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------ |
| `spec-lock sidecar persistence` — reads persisted state via `readPersistedState`, applies deferred removals first (`action: 'remove'`) and confirmed additions second (`action: 'add'`) via `applyPersistedImplementationMutation`, then patches via `applyPersistedSpecStatePatch` and publishes via `SpecRepository.publish` | **PASS** | `archive-change.ts:464-471, 858-946`.                                                                        |
| `Implementation materialization into spec-lock` — whole-file deferred removal deletes target persisted file while preserving untouched entries                                                                                                                                                                                 | **PASS** | `archive-change.ts:900-912, 1252-1305`; tested in `archive-change.spec.ts:3300-3319`.                        |
| Symbol-level deferred removal strips targeted symbols and removes entry when last symbol is removed                                                                                                                                                                                                                            | **PASS** | `apply-persisted-implementation-mutation.ts:62-73`; tested in `archive-change.spec.ts:3321-3348`.            |
| Deferred removals apply before confirmed additions for the same spec and file                                                                                                                                                                                                                                                  | **PASS** | `archive-change.ts:902-924`; tested in `archive-change.spec.ts:3350-3375`.                                   |
| Deferred removal for absent file or absent symbol is a safe no-op                                                                                                                                                                                                                                                              | **PASS** | `apply-persisted-implementation-mutation.ts:57-65`; tested in `archive-change.spec.ts:3377-3393, 3462-3490`. |
| Deduplicates and merges multiple raw paths normalizing to the same canonical `workspace:path`                                                                                                                                                                                                                                  | **PASS** | `archive-change.ts:1281-1301`; tested in `archive-change.spec.ts:3510-3544`.                                 |
| Discards deferred removals targeting nonexistent spec IDs without failing or publishing orphan sidecars                                                                                                                                                                                                                        | **PASS** | `archive-change.ts:741-752`; tested in `archive-change.spec.ts:3492-3508`.                                   |
| Deferred removal outside target workspace `codeRoot` or unknown workspace fails preflight with `ArchiveImplementationStateError`                                                                                                                                                                                               | **PASS** | `archive-change.ts:1261-1279`; `codeRoot` case tested in `archive-change.spec.ts:3395-3405`.                 |
| `Out-of-scope sidecar update guard` — out-of-scope deferred removal fails by default (`ArchiveImplementationStateError`) and succeeds with `allowOutOfScope: true`                                                                                                                                                             | **PASS** | `archive-change.ts:778-780, 1177-1190`; tested in `archive-change.spec.ts:3407-3460`.                        |

---

## Global Specs & `core:spec-lock` Verification

1. **`core:spec-lock` — Zero direct disk reads/writes of `spec-lock.json` in `domain/` or `application/`:**
   - **CONFIRMED.** `rg "spec-lock\.json|spec-lock" packages/core/src/domain packages/core/src/application` found only comments, error messages, domain parser/types (`parse-spec-lock.ts`), and `this._batchSnapshot.recordCreatedFile(publication.specId, 'spec-lock.json')` in `archive-change.ts:471`. All persisted-state reads use `SpecRepository.readPersistedState(spec)` and all writes use `SpecRepository.publish(spec, { persistedState, ... })`.
2. **`default:_global/architecture`:**
   - `domain/entities/change.ts` is 100% pure (no I/O imports).
   - `application/use-cases/*` interact with external state exclusively via ports (`ChangeRepository`, `SpecRepository`, `FileReader`, `ArchiveBatchSnapshotPort`).
   - `composition/use-cases/update-implementation-tracking.ts` delegates through `resolveUpdateImplementationTrackingDeps(resolver)`, matching `kernel.ts`.
   - Public entry points (`domain/entities/index.ts`, `public.ts`) export `RemovedImplementationLink` and `ImplementationTrackingProjection`.
3. **`default:_global/conventions`:**
   - ESM `.js` specifiers, JSDoc coverage on all new public/private symbols, typed domain errors (`InvalidChangeError`, `ArchiveImplementationStateError`).
4. **`default:_global/cross-platform`:**
   - `resolveWorkspaceCanonicalFile` uses `node:path` (`resolve`, `relative`, `sep`, `isAbsolute`) and emits canonical forward-slash `workspace:path` identifiers.
   - `UpdateImplementationTracking._recordedSpelling` resolves platform-aware spelling across `trackedImplementationFiles`, `implementationLinks`, and `removedImplementationLinks` via `sameTrackedFile`.
5. **`default:_global/testing`:**
   - All 7 in-scope test files follow `.spec.ts` mirroring under `packages/core/test/`, use Vitest, use typed port mocks for unit tests and `os.tmpdir()` cleanup for `FsChangeRepository` integration tests.

---

## Discrepancies & Non-Blocking Observations

### Pre-Existing Spec-Drift (Not Introduced by This Change)

1. **`core:archive-change` (`graph.excludePaths` filtering):** The base requirement _Implementation materialization into spec-lock_ states: _"ignore links whose raw file path falls under the target workspace `graph.excludePaths`"_. Neither `_materializeImplementationLinks` nor `_materializeRemovedImplementationLinks` in `packages/core/src/application/use-cases/archive-change.ts` filters against `graph.excludePaths`. This predates `change-deferred-implementation-removals` and was carried forward unchanged in the modified section.

### Minor Non-Blocking Test Coverage Notes

1. **`packages/core/test/application/use-cases/archive-change.spec.ts:3395-3405, 3429-3431`:** The `codeRoot` and out-of-scope failure tests assert message regexes (`/codeRoot/i`, `/allow-out-of-scope/i`) rather than also asserting `ArchiveImplementationStateError` instance/type directly, and there is no dedicated test for a deferred removal targeting an unknown workspace (covered by code at `archive-change.ts:1261-1266`).
2. **`packages/core/test/domain/entities/change.spec.ts:1660-1674`:** The `clearRemovedImplementationLink` test does not seed an `implementationLinks` entry to assert explicitly that `implementationLinks` remains unchanged, and the invalid-input test (`1676-1691`) does not separately test blank symbol strings inside `symbols` (e.g. `['  ']`) or constructor-time rejection (all enforced by `_assertRemovedImplementationLink` at `change.ts:825-837`).
3. **`packages/core/src/application/use-cases/_shared/resolve-workspace-canonical-file.ts`:** Has no dedicated unit test file (`resolve-workspace-canonical-file.spec.ts`); it is currently covered indirectly via `update-implementation-tracking.spec.ts` and `archive-change.spec.ts`.
