# Spec Compliance Audit Report — `change-deferred-implementation-removals`

- **Mode:** `--change change-deferred-implementation-removals`
- **Generated:** 2026-12-18 19:16:00
- **Partial Reports:** `_partial-core.md`, `_partial-sdk-cli.md` (preserved in this directory for audit traceability)
- **Overall Verdict:** **COMPLIANT** (**0** code bugs, **0** in-change spec-drift defects, **406/406** fresh tests passed)

## Aggregated Summary

| Metric                                        |               Core | SDK & CLI |         Total |
| --------------------------------------------- | -----------------: | --------: | ------------: |
| **In-Change Requirements / Checks Audited**   | 10 (+5 global/ref) |        20 |        **35** |
| **Compliant / Passed**                        |                 15 |        20 |   **35 / 35** |
| **Code Bugs**                                 |                  0 |         0 |         **0** |
| **In-Change Spec Drift**                      |                  0 |         0 |         **0** |
| **Pre-Existing Observations (out of scope)**  |                  1 |         1 |         **2** |
| **Minor Non-Blocking Test Notes**             |                  3 |         2 |         **5** |
| **Direct `spec-lock.json` Disk Reads/Writes** |                  0 |         0 |         **0** |
| **Fresh Tests Passed**                        |          372 / 372 |   34 / 34 | **406 / 406** |

---

## Detailed Findings

### Batch 1: `core` (`_partial-core.md`)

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

---

### Batch 2: `sdk-cli` (`_partial-sdk-cli.md`)

# Spec Compliance Audit Report — Batch: `sdk-cli`

- **Change:** `change-deferred-implementation-removals`
- **Batch:** `sdk-cli`
- **Specs Audited:**
  1. `sdk:build-implementation-review`
  2. `cli:change-implementation`
- **Global Specs Checked:** `default:_global/architecture`, `default:_global/conventions`, `default:_global/docs`, `default:_global/testing`
- **Overall Verdict:** **COMPLIANT** (0 code bugs, 0 spec-drift defects, 3 minor non-blocking observations)

---

## Summary Counts

| Category                                                        | Audited | Passed | Failed (Code Bug) | Failed (Spec Drift) | Minor Observations |
| --------------------------------------------------------------- | :-----: | :----: | :---------------: | :-----------------: | :----------------: |
| `sdk:build-implementation-review` requirements                  |    6    |   6    |         0         |          0          |         1          |
| `cli:change-implementation` requirements                        |   10    |   10   |         0         |          0          |         1          |
| Global specs (`architecture`, `conventions`, `docs`, `testing`) |    4    |   4    |         0         |          0          |         1          |
| **Total**                                                       | **20**  | **20** |       **0**       |        **0**        |       **3**        |

### Fresh Test Execution Results

| Test Suite                                                            | Result             |
| --------------------------------------------------------------------- | ------------------ |
| `packages/sdk/test/orchestration/build-implementation-review.spec.ts` | 8 / 8 passed       |
| `packages/cli/test/commands/change-implementation-tracking.spec.ts`   | 3 / 3 passed       |
| `packages/cli/test/commands/change-implementation.spec.ts`            | 23 / 23 passed     |
| **Total**                                                             | **34 / 34 passed** |

---

## 1. Spec Audit: `sdk:build-implementation-review`

**Files Inspected:**

- `packages/sdk/src/core-reexports.ts` (L110: re-exports `type RemovedImplementationLink` from `@specd/core`; exposed at root via `packages/sdk/src/index.ts` L74)
- `packages/sdk/src/orchestration/build-implementation-review.ts` (L1–L138)
- `packages/sdk/test/orchestration/build-implementation-review.spec.ts` (L1–L331)

| Requirement                              | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------- | :----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Delivery-neutral orchestration           |  PASS  | `buildImplementationReview` reads raw tracking from `ctx.kernel.changes.getImplementationReview.execute` (L68–L70), opens graph via `withOpenGraphProvider` (L73), fetches `provider.getGraphHealth()` (L74), and calls `provider.resolveSymbolReferences` (L78–L81). No syntax parsing, symbol matching, or presenter formatting.                                                                                                                     |
| Stable review projection                 |  PASS  | Retains `specId`, `file`, `fileLinkExplicit`, and `symbols` unchanged (L100–L106). File-level links produce `symbolResolutions: []` and bypass resolution (L75–L77, L127–L137). Exposes `removedLinks: review.implementationTracking.removedLinks` (`readonly RemovedImplementationLink[]`, L51, L113) unchanged and never passes `removedLinks` to `buildResolutionRequests` (L127 iterates only `tracking.links`). Read-only; performs no mutations. |
| One health snapshot and batch resolution |  PASS  | Evaluates `provider.getGraphHealth()` once (L74) and executes one `provider.resolveSymbolReferences` batch call (L78–L81) under one `withOpenGraphProvider` lifecycle.                                                                                                                                                                                                                                                                                 |
| Unparsed stored symbol text              |  PASS  | `buildResolutionRequests` forwards `requested: symbol` and `filePath: link.file` verbatim (L130–L136) without splitting owner-qualified names or selecting a language adapter; provider outcomes (`resolved`, `ambiguous`, `unresolved`, `missing`) are preserved unchanged.                                                                                                                                                                           |
| Graph availability behavior              |  PASS  | Non-current/partial graph state flows through per-link `unresolved` outcomes; provider open, health, and resolution errors propagate directly while `withOpenGraphProvider` handles cleanup (verified by `build-implementation-review.spec.ts` L189–L215, L295–L309).                                                                                                                                                                                  |
| Shared host behavior                     |  PASS  | `packages/cli/src/commands/change/_implementation-tracking.ts` (`enrichImplementationTracking`) is the single CLI adapter over `buildImplementationReview` and is shared by `implementation.ts` (`list`, `review`) and `status.ts`.                                                                                                                                                                                                                    |

### Minor Observation (`sdk:build-implementation-review`)

- **Test coverage nuance (non-blocking):** In `packages/sdk/test/orchestration/build-implementation-review.spec.ts` (L311–L330), `exposes deferred removedLinks unchanged without passing them to symbol resolution` sets `links: []`, so `resolveSymbolReferences` is not called at all. While `buildResolutionRequests` (L127) manifestly iterates only `tracking.links`, adding a case where both `links` (with symbols) and `removedLinks` (with symbols) are simultaneously present would explicitly assert that `resolveSymbolReferences` is called with only the confirmed link symbols and omits all `removedLinks` symbols.

---

## 2. Spec Audit: `cli:change-implementation`

**Files Inspected:**

- `packages/cli/src/commands/change/_implementation-tracking.ts` (L1–L78)
- `packages/cli/src/commands/change/implementation.ts` (L1–L408)
- `packages/cli/src/helpers/collect.ts` (L1–L10)
- `packages/cli/test/commands/change-implementation-tracking.spec.ts` (L1–L157)
- `packages/cli/test/commands/change-implementation.spec.ts` (L1–L692)
- `docs/cli/changes.md` (L271–L284)
- `docs/cli/cli-reference.md` (L357–L417)

| Requirement                                                 | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------- | :----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command signature                                           |  PASS  | Exposes all 8 subcommands (`list`, `review`, `start`, `add`, `remove`, `ignore`, `resolve`, `unresolve`) in `implementation.ts` (L37–L193). Uses shared `collect` helper for repeatable `--symbol` (L6, L84, L111) and variadic `<paths...>` for `--file` on `ignore`/`resolve`/`unresolve` without comma-splitting or trimming.                                                                                                                                                                                                                                                                                                          |
| List subcommand                                             |  PASS  | Calls `enrichImplementationTracking(host, name)` -> `buildImplementationReview` (L210–L211). Renders `trackedFiles` grouped by `open`/`resolved`/`ignored`/`removed` (L228–L238), `outOfScopeSpecIds` combining both `enriched.links` and `removedLinks` against `enriched.specIds` (L213–L218), `links` with SDK `symbolResolutions` (L249–L284), and `removedLinks` (L286–L301). Structured output (`json`/`toon`) emits `{ name, trackedFiles, links, removedLinks, graphHealth, graphHint, outOfScopeSpecIds }` (L306–L317). `reviewOutputSchema` help text updated (L10–L19). No fallback matching or direct `spec-lock.json` reads. |
| Add subcommand                                              |  PASS  | Forwards raw `specId`, `[opts.file]`, and `symbols` to `kernel.changes.updateImplementationTracking.execute` with `action: 'add'` (L93–L100, L363–L372). File existence validation delegated to Core.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Resolve subcommand                                          |  PASS  | Accepts variadic/repeated `--file <paths...>`, forwards `files` raw to `updateImplementationTracking` with `action: 'resolve'` (L152–L171, L363–L372).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Unresolve subcommand                                        |  PASS  | Accepts variadic/repeated `--file <paths...>`, forwards `files` raw to `updateImplementationTracking` with `action: 'unresolve'` (L173–L192, L363–L372).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Ignore subcommand                                           |  PASS  | Accepts variadic/repeated `--file <paths...>`, forwards `files` raw to `updateImplementationTracking` with `action: 'ignore'` (L131–L150, L363–L372).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Remove subcommand                                           |  PASS  | Command description documents deferred removal scheduling (L106–L108). Forwards `action: 'remove'`, raw `specId`, `[opts.file]`, and optional `symbols` directly to `kernel.changes.updateImplementationTracking.execute` (L120–L127, L363–L372) without requiring file existence on disk or reading `spec-lock.json`. Returns `implementationTracking` (including `removedLinks`) in JSON/TOON output (L390–L404).                                                                                                                                                                                                                       |
| Review subcommand                                           |  PASS  | Shares `renderImplementationState` with `list` (L62), consuming the single SDK projection, rendering `removedLinks` and `outOfScopeSpecIds` across `text`, `json`, and `toon`, and performing no mutations.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Start subcommand                                            |  PASS  | Delegates exclusively to `UpdateImplementationTracking` with `action: 'start'` (L72–L76, L354–L358), supports `--format` and `--config`, and outputs `trackingActive: true` + `startedAt`.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Shared path semantics & Raw values and unambiguous listings |  PASS  | Raw project-relative paths throughout; no trimming, splitting, or spec-ID normalization in CLI; text output prints one file/symbol name per line (L234–L236, L257–L259, L294–L296); JSON/TOON preserves arrays.                                                                                                                                                                                                                                                                                                                                                                                                                           |

### Minor Observation (`cli:change-implementation`)

- **Test coverage nuance (non-blocking):** `packages/cli/test/commands/change-implementation.spec.ts` (L589–L644) verifies `removedLinks` and `outOfScopeSpecIds` on `list` in `text` format and `review` in `json` format. Although `list` and `review` share `renderImplementationState` and the shared `output(..., fmt)` formatter, there is no explicit test asserting `--format toon` output for `removedLinks` as mentioned in `verify.md` (`text, json, or toon format` / `text, json, and toon output`).

---

## 3. Global Specs Compliance

| Global Spec                    | Status | Findings                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------ | :----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture` |  PASS  | SDK composes Core and Code Graph via public APIs only, re-exports `RemovedImplementationLink` at `@specd/sdk` root, and never sends deferred removals to Code Graph symbol resolution. CLI imports exclusively from `@specd/sdk`, performs no direct `spec-lock.json` reads, and implements no symbol-resolution fallbacks.                                                                                                  |
| `default:_global/conventions`  |  PASS  | ESM-only with `.js` extensions, named exports only, no `any`, explicit return types on all exported functions, `readonly` arrays/fields on interfaces.                                                                                                                                                                                                                                                                       |
| `default:_global/docs`         |  PASS  | JSDoc present on all exported and internal symbols in the audited files. Both `docs/cli/changes.md` (L283) and `docs/cli/cli-reference.md` (L368–L371, L405) accurately document `remove` deferred-removal scheduling (no on-disk file requirement), `list`/`review` rendering of `removedLinks`, and `outOfScopeSpecIds` coverage of removal targets.                                                                       |
| `default:_global/testing`      |  PASS  | Vitest only, tests located in `test/` with `.spec.ts` suffix, no snapshot tests, no filesystem access in unit tests, cross-platform safe. _(Pre-existing minor observation, not introduced by this change: `build-implementation-review.spec.ts` L19/L109/L114 and `change-implementation-tracking.spec.ts` L36 use `as unknown as ...` partial mocks for `GetGraphHealthResult` / `CodeGraphProvider` / `SdkHostContext`.)_ |

---

## Discrepancies

None. No code bugs and no spec-drift defects were found in the `sdk-cli` batch.
