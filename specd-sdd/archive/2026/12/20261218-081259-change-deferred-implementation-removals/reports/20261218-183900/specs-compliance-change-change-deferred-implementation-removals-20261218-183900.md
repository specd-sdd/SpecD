# Spec Compliance Audit Report — `change-deferred-implementation-removals`

- **Mode:** `--change change-deferred-implementation-removals`
- **Generated:** 2026-12-18 18:39:00
- **Partial Reports:** `_partial-core.md`, `_partial-sdk-cli.md` (preserved in this directory for traceability)

## Aggregated Summary

| Metric                   | Core |                           SDK & CLI |                                   Total |
| ------------------------ | ---: | ----------------------------------: | --------------------------------------: |
| **Requirements Checked** |   15 |                                  21 |                                  **36** |
| **Compliant**            |   14 |                                  19 |                                  **33** |
| **Discrepancies**        |    1 | 2 (1 change-scoped, 1 pre-existing) | **3** (2 change-scoped, 1 pre-existing) |
| **Missing Tests**        |    4 |                                   2 |                                   **6** |

### Highlights

- **Persisted-State Encapsulation (`core:spec-lock`):** Confirmed **ZERO** direct disk reads/writes of `spec-lock.json` in domain, application, SDK, or CLI layers — all persisted spec state goes strictly through `SpecRepository.readPersistedState` and `SpecRepository.publish`.
- **Change-scoped discrepancies (2):**
  1. `core:archive-change` — `applyPersistedImplementationMutation` (`packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts#L62-L66`) deletes an entire file-level persisted entry (`existing.symbols === undefined`) when a symbol-level `remove` arrives instead of treating the absent symbol as a no-op.
  2. `default:_global/docs` — `docs/cli/cli-reference.md` (`### change implementation`, lines 357–416) was not updated alongside `docs/cli/changes.md` to reflect `removedLinks`, deferred removal scheduling on `remove`, and `remove` not requiring on-disk file existence.
- **Pre-existing discrepancy (1):** `default:_global/testing` — pre-existing partial mocks using `as unknown as` in `build-implementation-review.spec.ts` and `change-implementation-tracking.spec.ts`.
- **Missing tests (6):**
  1. `resolveUpdateImplementationTrackingDeps` `workspaceCodeRoots` wiring (`packages/core/test/composition/use-cases/update-implementation-tracking.spec.ts`).
  2. Absent-symbol deferred removal no-op (both symbol-level and file-level persisted entries) in `archive-change.spec.ts`.
  3. Nonexistent out-of-scope spec deferred removal discard in `archive-change.spec.ts`.
  4. Duplicate raw-path normalization merging/subsumption for deferred removals in `archive-change.spec.ts`.
  5. CLI `remove` deferred-removal delegation returning `implementationTracking.removedLinks` in `change-implementation.spec.ts`.
  6. CLI `enrichImplementationTracking` forwarding non-empty `removedLinks` in `change-implementation-tracking.spec.ts`.

---

## Detailed Findings

### Batch 1: `core` (`_partial-core.md`)

# Spec Compliance Audit Report — Batch: `core`

- **Change**: `change-deferred-implementation-removals`
- **Audit Scope**: `core:change`, `core:change-manifest`, `core:update-implementation-tracking`, `core:get-implementation-review`, `core:archive-change`, global specs (`default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`), and `core:spec-lock`
- **Test Execution**: 6 targeted test files executed via Vitest — **363 passed / 0 failed** (`2.70s`)

## Summary Counts

| Metric                     | Count |
| -------------------------- | ----: |
| Total Requirements Checked |    15 |
| Compliant                  |    14 |
| Discrepancies              |     1 |
| Missing Tests              |     4 |

---

## Per-Spec Compliance Breakdown

### 1. `core:change`

- **Requirement: Implementation tracking state** — **COMPLIANT**
  - `Change` maintains `trackedImplementationFiles`, `implementationLinks`, and `removedImplementationLinks` separately from artifact state ([change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L289-L291), [change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L470-L489)).
  - `RemovedImplementationLink` is exported from [domain/entities/change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L259-L266), [domain/entities/index.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/index.ts#L17), and [public.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/public.ts#L455).
  - Raw project-relative logical file paths are stored while the change is active.
- **Requirement: Deferred implementation link removals** — **COMPLIANT**
  - Keyed uniquely by `(specId, file)` via `implementationLinkKey` ([change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L1443-L1445)).
  - Rejects blank `specId`, blank `file`, empty `symbols`, or blank symbol entries with `InvalidChangeError` ([change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L825-L837)).
  - Whole-file removal subsumes symbol-level removal and removes any pending `implementationLinks` entry for `(specId, file)` ([change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L657-L662), [change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L844-L867)).
  - Symbol-level removal is a no-op under an existing whole-file removal and merges deduplicated symbols otherwise ([change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L856-L866)).
  - `addImplementationLink` with `fileLinkExplicit: true` cancels any pending deferred removal; `fileLinkExplicit: false` with symbols prunes matching symbols from a symbol-level removal (deleting when empty) while preserving a whole-file removal ([change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L620-L640)).
  - `clearRemovedImplementationLink` clears the matching entry or specified symbols without mutating `implementationLinks` ([change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/domain/entities/change.ts#L676-L703)).
  - **Test coverage**: Covered in [change.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/domain/entities/change.spec.ts#L1524-L1692).

### 2. `core:change-manifest`

- **Requirement: Manifest structure (`removedImplementationLinks`)** — **COMPLIANT**
  - `ManifestRemovedImplementationLink` and `manifestRemovedImplementationLinkSchema` defined in [manifest.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/infrastructure/fs/manifest.ts#L90-L97), [manifest.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/infrastructure/fs/manifest.ts#L350-L354), and wired into `changeManifestSchema` ([manifest.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/infrastructure/fs/manifest.ts#L382)) and `ChangeManifest` ([manifest.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/infrastructure/fs/manifest.ts#L446)).
  - `FsChangeRepository` serializes `removedImplementationLinks` (omitting when empty) in `changeToManifest` ([change-repository.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/infrastructure/fs/change-repository.ts#L1685-L1706)) and hydrates it in `_manifestToChange` ([change-repository.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/infrastructure/fs/change-repository.ts#L1471-L1473)), defaulting to `[]` when omitted in legacy manifests.
  - **Test coverage**: Covered in [change-repository.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/infrastructure/fs/change-repository.spec.ts#L2858-L2889).

### 3. `core:update-implementation-tracking`

- **Requirement: Remove mutation removes implementation links** — **COMPLIANT**
  - Does not require on-disk file existence for `action = remove` ([update-implementation-tracking.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/update-implementation-tracking.ts#L210)).
  - Removes matching in-change links/symbols, then inspects persisted state exclusively through `SpecRepository.readPersistedState(spec)` ([update-implementation-tracking.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/update-implementation-tracking.ts#L325-L374)).
  - Canonicalizes via `resolveWorkspaceCanonicalFile(this._projectRoot, workspace, codeRoot, file)` with fallback to `this._projectRoot` when `workspaceCodeRoots` is omitted ([update-implementation-tracking.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/update-implementation-tracking.ts#L353-L355)).
  - Records whole-file deferred removal when `symbols` are omitted, symbol-level deferred removal for persisted-matched symbols only when `symbols` are provided, and records nothing when no persisted link/symbol matches.
  - **Test coverage**: Covered in [update-implementation-tracking.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/application/use-cases/update-implementation-tracking.spec.ts#L1028-L1135).
- **Requirement: Persistence and result projection** — **COMPLIANT**
  - Persists via `ChangeRepository.mutate` and returns `ImplementationTrackingProjection` (`trackedFiles`, `links`, `removedLinks`) via `projectImplementationTracking` ([implementation-tracking.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/_shared/implementation-tracking.ts#L9-L29)).
- **Requirement: Config-based factory delegates through `resolveUpdateImplementationTrackingDeps`** — **COMPLIANT (missing test)**
  - `resolveUpdateImplementationTrackingDeps` resolves `changes`, `files`, `projectRoot`, `specRepositories`, and `workspaceCodeRoots` ([composition/use-cases/update-implementation-tracking.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/composition/use-cases/update-implementation-tracking.ts#L37-L49)), and `createUpdateImplementationTracking(config, options?)` delegates through it ([composition/use-cases/update-implementation-tracking.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/composition/use-cases/update-implementation-tracking.ts#L110-L111)).
  - See **Missing Tests #1** below.

### 4. `core:get-implementation-review`

- **Requirement: Result projection** — **COMPLIANT**
  - Returns `implementationTracking` (`trackedFiles`, `links`, `removedLinks`) and `specIds` strictly from `ChangeRepository.get(input.name)` without mutating state or scanning `spec-lock.json` ([get-implementation-review.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/get-implementation-review.ts#L44-L54)).
  - **Test coverage**: Covered in [get-implementation-review.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/application/use-cases/get-implementation-review.spec.ts#L12-L44).

### 5. `core:archive-change`

- **Requirement: spec-lock sidecar persistence** — **COMPLIANT**
  - Reads persisted state exclusively via `specRepo.readPersistedState(spec)` ([archive-change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/archive-change.ts#L858)) and publishes atomically via `specRepo.publish(spec, { artifacts, persistedState })` ([archive-change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/archive-change.ts#L465-L470)).
  - Applies materialized deferred removals first (`action: 'remove'`) and materialized confirmed additions second (`action: 'add'`) via `applyPersistedImplementationMutation` before calling `applyPersistedSpecStatePatch` ([archive-change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/archive-change.ts#L895-L946)).
- **Requirement: Implementation materialization into spec-lock** — **DISCREPANCY**
  - Canonicalizes deferred removals via `resolveWorkspaceCanonicalFile`, deduplicates/merges raw paths normalizing to the same canonical `workspace:path`, rejects unknown workspaces and paths outside `codeRoot` with `ArchiveImplementationStateError`, and discards nonexistent out-of-scope specs ([archive-change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/archive-change.ts#L728-L781), [archive-change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/archive-change.ts#L1252-L1305)).
  - See **Discrepancy #1** and **Missing Tests #2–#4** below.
- **Requirement: Out-of-scope sidecar update guard** — **COMPLIANT**
  - `outOfScopeImplementationSpecIds` unions both `implementationBySpecId` and `removedImplementationBySpecId` keys outside `change.specIds` ([archive-change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/archive-change.ts#L778-L780)), and `_assertOutOfScopeImplementationAllowed` fails with `ArchiveImplementationStateError` unless `allowOutOfScope === true` ([archive-change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/archive-change.ts#L1177-L1190)).
  - **Test coverage**: Covered in [archive-change.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/application/use-cases/archive-change.spec.ts#L3407-L3460).

### 6. Global Specs & `core:spec-lock`

- **`default:_global/architecture`** — **COMPLIANT**: `domain/` is pure with zero I/O; `application/` interacts with storage strictly through ports (`ChangeRepository`, `SpecRepository`, `FileReader`); `composition/` wires `workspaceCodeRoots` via `resolveUpdateImplementationTrackingDeps`.
- **`default:_global/conventions`** — **COMPLIANT**: Public exports updated cleanly in `domain/entities/index.ts` and `public.ts`; typed domain errors and JSDoc conventions followed.
- **`default:_global/cross-platform`** — **COMPLIANT**: `resolveWorkspaceCanonicalFile` ([resolve-workspace-canonical-file.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/_shared/resolve-workspace-canonical-file.ts#L13-L31)) uses `path.resolve`, `path.relative`, `path.sep`, and `path.isAbsolute` (handling Windows drive boundaries) and normalizes canonical separators to `/`. `UpdateImplementationTracking._recordedSpelling` ([update-implementation-tracking.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/update-implementation-tracking.ts#L270-L277)) preserves recorded spelling across `removedImplementationLinks` using `sameTrackedFile`.
- **`default:_global/testing`** — **COMPLIANT**: Tests are isolated, deterministic, use in-memory port fakes, and all 363 targeted tests pass.
- **`core:spec-lock` (Persisted-State Encapsulation)** — **COMPLIANT**: Verified via grep across `packages/core/src/domain/` and `packages/core/src/application/` that there are **ZERO** direct disk reads or writes of `spec-lock.json`. All persisted spec state reads/writes go strictly through `SpecRepository.readPersistedState` and `SpecRepository.publish`. (The only non-comment string reference in `application/` is `this._batchSnapshot.recordCreatedFile(publication.specId, 'spec-lock.json')` at [archive-change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/archive-change.ts#L471) for rollback tracking after `publish()`.)

---

## Discrepancies

### Discrepancy #1: Symbol-level deferred removal against a file-level persisted entry deletes the entire file-level entry instead of being a no-op

- **Spec**: `core:archive-change` — _Requirement: Implementation materialization into spec-lock_
  - Spec states: _"treat a deferred removal targeting a canonical `file` or symbol not currently present in the spec's persisted `implementation` array as a safe no-op"_ and _"remove the entire persisted entry when a symbol-level deferred removal removes the last remaining symbol on that canonical `file`"_.
- **Implementation**: [apply-persisted-implementation-mutation.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts#L62-L66) (invoked by [archive-change.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/src/application/use-cases/archive-change.ts#L905-L909)):
  ```ts
  if (input.symbols !== undefined && input.symbols.length > 0) {
    const remaining = (existing.symbols ?? []).filter((symbol) => !input.symbols!.includes(symbol))
    if (remaining.length === 0) {
      return current.filter((entry) => entry.file !== input.file)
    }
  ```
- **Observed behavior**: When `existing` is a file-level link (`existing.symbols === undefined`, e.g., `{ file: 'core:src/a.ts' }`) and `input` is a symbol-level removal (`{ action: 'remove', file: 'core:src/a.ts', symbols: ['absentSym'] }`), `(existing.symbols ?? [])` evaluates to `[]`, so `remaining.length === 0` is `true` and the entire file-level entry `{ file: 'core:src/a.ts' }` is removed.
- **Assessment**:
  - **Code bug**: Most likely a pre-existing edge-case bug in `applyPersistedImplementationMutation` exposed by deferred removals. When `existing.symbols === undefined`, a symbol-level `remove` targets symbols not present on a file-level entry and should return `current` unchanged. (Normal `UpdateImplementationTracking` `remove` guards against recording such a deferred removal, so this triggers only if `spec-lock.json` transitions from symbol-level to file-level between `remove` and `archive`, or if `removedImplementationLinks` is authored directly in `manifest.json`.)
  - **Spec drift**: Unlikely; the spec explicitly requires absent-symbol deferred removals to be a safe no-op.

---

## Missing Test Coverage

1. **`resolveUpdateImplementationTrackingDeps` `workspaceCodeRoots` wiring** (`core:update-implementation-tracking`):
   - [test/composition/use-cases/update-implementation-tracking.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/composition/use-cases/update-implementation-tracking.spec.ts) does not assert that `resolveUpdateImplementationTrackingDeps(resolver)` populates `workspaceCodeRoots` from `resolver.config.workspaces`.
2. **Absent-symbol deferred removal no-op at archive time** (`core:archive-change`):
   - [test/application/use-cases/archive-change.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/application/use-cases/archive-change.spec.ts#L3377-L3393) tests an absent _file_ deferred removal, but does not test a symbol-level deferred removal targeting an absent symbol (either on a symbol-level persisted entry or on a file-level persisted entry — which would also catch Discrepancy #1).
3. **Nonexistent out-of-scope spec deferred removal discard** (`core:archive-change`):
   - [test/application/use-cases/archive-change.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/application/use-cases/archive-change.spec.ts) does not test that a deferred removal targeting a nonexistent out-of-scope spec is silently discarded without triggering sidecar publication or an out-of-scope error.
4. **Duplicate raw-path normalization merging for deferred removals** (`core:archive-change`):
   - [test/application/use-cases/archive-change.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/core/test/application/use-cases/archive-change.spec.ts) does not test multiple raw paths in `removedImplementationLinks` normalizing to the same canonical `workspace:path` (e.g., symbol-level merge and whole-file subsumption in `_materializeRemovedImplementationLinks`).

---

### Batch 2: `sdk-cli` (`_partial-sdk-cli.md`)

# Spec Compliance Audit Report — Batch: `sdk-cli`

- **Change:** `change-deferred-implementation-removals`
- **Specs Audited:**
  1. `sdk:build-implementation-review`
  2. `cli:change-implementation`
- **Global Specs Checked:** `default:_global/architecture`, `default:_global/conventions`, `default:_global/docs`, `default:_global/testing`
- **Test Execution:**
  - `packages/sdk/test/orchestration/build-implementation-review.spec.ts`: **8/8 passed**
  - `packages/cli/test/commands/change-implementation.spec.ts`: **22/22 passed**
  - `packages/cli/test/commands/change-implementation-tracking.spec.ts`: **3/3 passed**

---

## Summary Counts

| Metric                         |                                                                            Count |
| ------------------------------ | -------------------------------------------------------------------------------: |
| **Total Requirements Checked** |                                               **21** (6 SDK + 11 CLI + 4 Global) |
| **Compliant**                  |                                                                           **19** |
| **Discrepancies**              | **2** (1 change-scoped doc discrepancy, 1 pre-existing test-mocking discrepancy) |
| **Missing Tests**              |                                                  **2** (change-scoped test gaps) |

---

## 1. Spec Audit: `sdk:build-implementation-review`

**Files audited:**

- [core-reexports.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/core-reexports.ts)
- [build-implementation-review.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/build-implementation-review.ts)
- [index.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/index.ts)
- [build-implementation-review.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/build-implementation-review.spec.ts)

| #   | Requirement                              | Status    | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ---------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Delivery-neutral orchestration           | Compliant | [build-implementation-review.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/build-implementation-review.ts#L64-L116) reads raw review from `ctx.kernel.changes.getImplementationReview.execute`, opens graph via `withOpenGraphProvider`, fetches `provider.getGraphHealth()`, and resolves symbols via `provider.resolveSymbolReferences(...)`. No syntax parsing, symbol matching, or presenter formatting. [core-reexports.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/core-reexports.ts#L110) re-exports `type RemovedImplementationLink` through `@specd/sdk`.                                                                                                                                                                                               |
| 2   | Stable review projection                 | Compliant | `BuildImplementationReviewResult` exposes `readonly removedLinks: readonly RemovedImplementationLink[]` ([build-implementation-review.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/build-implementation-review.ts#L51)) and returns `review.implementationTracking.removedLinks` unchanged ([L113](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/build-implementation-review.ts#L113)). `buildResolutionRequests` ([L124-L138](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/build-implementation-review.ts#L124-L138)) iterates exclusively over `tracking.links` and never passes `tracking.removedLinks` to Code Graph symbol resolution. File-level links produce no symbol resolution requests. No mutations occur. |
| 3   | One health snapshot and batch resolution | Compliant | Single `withOpenGraphProvider` lifecycle, single `getGraphHealth()` call, and single batch `resolveSymbolReferences(...)` call (or skipped when `requests.length === 0`) ([L73-L81](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/build-implementation-review.ts#L73-L81)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 4   | Unparsed stored symbol text              | Compliant | `buildResolutionRequests` passes `requested: symbol` and `filePath: link.file` verbatim without parsing owner-qualified syntax, package specifiers, or canonical IDs; provider resolution results are attached unchanged ([L90-L107](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/build-implementation-review.ts#L90-L107), [L127-L137](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/build-implementation-review.ts#L127-L137)).                                                                                                                                                                                                                                                                                                                           |
| 5   | Graph availability behavior              | Compliant | Non-current/incomplete graph states flow through per-link resolver outcomes; provider open/health/resolution errors propagate through `withOpenGraphProvider` with cleanup ([L73-L115](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/build-implementation-review.ts#L73-L115)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 6   | Shared host behavior                     | Compliant | CLI `list`, `review`, and `status --implementation` all consume `enrichImplementationTracking` -> `buildImplementationReview` ([\_implementation-tracking.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/_implementation-tracking.ts#L36-L49), [implementation.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L211), [status.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/status.ts#L153)). No host-specific fallback matching exists. _(Note: `change status --implementation` in `status.ts` is outside `cli:change-implementation`, though it currently does not render `removedLinks` from `enriched.removedLinks`.)_                                                                  |

### SDK Verification Scenarios Coverage

All 12 scenarios in `sdk:build-implementation-review/verify.md` are covered by unit tests in [build-implementation-review.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/build-implementation-review.spec.ts#L129-L331).

- _Minor hardening note:_ The deferred-removal test ([L311-L330](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/build-implementation-review.spec.ts#L311-L330)) sets `links: []` and checks `expect(resolveSymbolReferences).not.toHaveBeenCalled()`. Adding a case with both active symbol `links` and symbol-level `removedLinks` would further prove that active symbols are resolved while removed symbols are excluded from the batch.

---

## 2. Spec Audit: `cli:change-implementation`

**Files audited:**

- [\_implementation-tracking.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/_implementation-tracking.ts)
- [implementation.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts)
- [changes.md](file:///Users/monki/Documents/Proyectos/specd/docs/cli/changes.md)
- [change-implementation.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/test/commands/change-implementation.spec.ts)
- [change-implementation-tracking.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/test/commands/change-implementation-tracking.spec.ts)

| #   | Requirement                         | Status    | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | ----------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Command signature                   | Compliant | All 8 subcommands (`list`, `review`, `start`, `add`, `remove`, `ignore`, `resolve`, `unresolve`) registered under `implementation` ([implementation.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L36-L193)). `--symbol` uses shared `collect` helper; `--file <paths...>` uses Commander variadic parsing without comma splitting or trimming.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2   | List subcommand                     | Compliant | Uses `enrichImplementationTracking` (backed by `buildImplementationReview`) with no fallback resolution and zero direct `spec-lock.json` reads. Renders `trackedFiles` grouped by `open`/`resolved`/`ignored`/`removed`, `outOfScopeSpecIds` covering both `links` and `removedLinks` ([L213-L218](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L213-L218)), `links` with `symbolResolutions`, and `removedLinks` ([L286-L301](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L286-L301), [L306-L317](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L306-L317)). Help schema updated ([L10-L19](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L10-L19)). |
| 3   | Add subcommand                      | Compliant | Delegates raw `--spec`, `--file`, and repeatable `--symbol` to `kernel.changes.updateImplementationTracking.execute` with `action: 'add'` ([L79-L102](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L79-L102), [L360-L372](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L360-L372)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 4   | Resolve subcommand                  | Compliant | Delegates variadic/repeated `--file` values raw to `UpdateImplementationTracking` with `action: 'resolve'` ([L152-L171](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L152-L171)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 5   | Unresolve subcommand                | Compliant | Delegates variadic/repeated `--file` values raw to `UpdateImplementationTracking` with `action: 'unresolve'` ([L173-L192](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L173-L192)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 6   | Ignore subcommand                   | Compliant | Delegates variadic/repeated `--file` values raw to `UpdateImplementationTracking` with `action: 'ignore'` ([L131-L150](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L131-L150)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 7   | Remove subcommand                   | Compliant | Delegates raw `--spec`, `--file`, and optional repeatable `--symbol` to `UpdateImplementationTracking` with `action: 'remove'` ([L104-L129](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L104-L129), [L360-L372](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L360-L372)). Does not check file existence on disk or read `spec-lock.json`. Returns `implementationTracking` (including `removedLinks`) in JSON/TOON output ([L390-L404](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L390-L404)).                                                                                                                                                                                                        |
| 8   | Review subcommand                   | Compliant | Shares `renderImplementationState` with `list` ([L53-L63](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L53-L63)); read-only; renders `removedLinks`, `outOfScopeSpecIds`, `links`, `symbolResolutions`, `graphHealth`, and `graphHint` in text/json/toon.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 9   | Start subcommand                    | Compliant | Delegates `action: 'start'` exclusively to `UpdateImplementationTracking`, supports `--format` and `--config`, outputs `trackingActive: true` and `startedAt` ([L65-L77](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L65-L77), [L354-L404](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L354-L404)).                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 10  | Shared path semantics               | Compliant | Uses raw project-relative paths throughout; never requires `workspace:path`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 11  | Raw values and unambiguous listings | Compliant | Passes `--file`, `--symbol`, and `--spec` raw without splitting/trimming; text listings print every tracked file, out-of-scope spec ID, link, symbol, candidate, and removed link/symbol one per line; JSON/TOON keep arrays ([L228-L317](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/implementation.ts#L228-L317)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

---

## 3. Global Specs Audit

| Global Spec                    | Status                         | Findings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture` | Compliant                      | `packages/cli/package.json` depends on `@specd/sdk` only (no direct `@specd/core` or `@specd/code-graph` dependencies). CLI files contain no business logic and no `spec-lock.json` reads. SDK `core-reexports.ts` exports public type `RemovedImplementationLink` only (no concrete adapters).                                                                                                                                                                                                                                                                                              |
| `default:_global/conventions`  | Compliant                      | Strict TypeScript, ESM-only, named exports only, no `any`, `readonly` arrays/properties, explicit return types on all exported functions (`buildImplementationReview`, `enrichImplementationTracking`, `registerChangeImplementation`).                                                                                                                                                                                                                                                                                                                                                      |
| `default:_global/docs`         | **Discrepancy**                | JSDoc is complete on all symbols in audited SDK and CLI files, and [docs/cli/changes.md](file:///Users/monki/Documents/Proyectos/specd/docs/cli/changes.md#L283) is updated. However, [docs/cli/cli-reference.md](file:///Users/monki/Documents/Proyectos/specd/docs/cli/cli-reference.md#L357-L416) was **not** updated for the `changes implementation` output and behavior changes (see Discrepancy #1 below).                                                                                                                                                                            |
| `default:_global/testing`      | **Discrepancy (Pre-existing)** | Vitest is used, test files live in `test/` with `.spec.ts` suffix, no snapshots, no filesystem/process access in unit tests, and cross-platform compatible. However, pre-existing partial mocks with `as unknown as ...` exist in [build-implementation-review.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/build-implementation-review.spec.ts#L19) and [change-implementation-tracking.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/test/commands/change-implementation-tracking.spec.ts#L17) (see Discrepancy #2 below). |

---

## 4. Discrepancies

### Discrepancy #1: `docs/cli/cli-reference.md` not updated for `changes implementation` contract changes (`default:_global/docs`)

- **Spec Requirement:** `default:_global/docs` — _CLI documentation_ ("Output contract changes MUST update the corresponding documentation in the same change") and _Documentation stays aligned with removed/renamed template variables and list/summary contracts_ (Scenario: _CLI output contract change requires cli-reference update in the same change_).
- **Observed State:** While [docs/cli/changes.md](file:///Users/monki/Documents/Proyectos/specd/docs/cli/changes.md#L283) was updated to document deferred removals (`removedLinks`) and `outOfScopeSpecIds`, [docs/cli/cli-reference.md](file:///Users/monki/Documents/Proyectos/specd/docs/cli/cli-reference.md#L357-L416) (`### change implementation`) still states:
  - `list` — "show tracked files and confirmed links" (omits `removedLinks` and `outOfScopeSpecIds`)
  - `review` — omits `removedLinks`
  - `remove` — "remove a file-level link or specific symbols" (omits deferred removal scheduling when persisted)
  - Lines 401–405 state that file existence validation rejects operations when a file does not exist on disk and name `ignore` as the sole exception, omitting that `remove` also does not require the target file to exist on disk.
- **Objective Assessment:**
  - **Code/Docs Bug:** `docs/cli/cli-reference.md` was missed when updating `docs/cli/changes.md` for this change and should be updated in the same change.
  - **Spec Drift:** If `docs/cli/cli-reference.md` is being superseded by per-command `docs/cli/<command>.md` pages, `default:_global/docs` still explicitly requires updating `docs/cli/cli-reference.md` in the same change and would need to be amended.

### Discrepancy #2: Partial port/type mocks using `as unknown as` in unit tests (`default:_global/testing`, pre-existing)

- **Spec Requirement:** `default:_global/testing` — _Port mocks are typed_ ("Port mocks implement the port interface fully. No partial mocks with `as unknown as Port`.").
- **Observed State:** Pre-existing test helpers use type assertions for partial mocks:
  - [build-implementation-review.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/build-implementation-review.spec.ts#L19): `as unknown as GetGraphHealthResult`, [L109](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/build-implementation-review.spec.ts#L109): `as unknown as CodeGraphProvider`, [L114](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/build-implementation-review.spec.ts#L114): `as unknown as SdkHostContext`.
  - [change-implementation-tracking.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/test/commands/change-implementation-tracking.spec.ts#L17): `{} as SdkHostContext`, [L36](file:///Users/monki/Documents/Proyectos/specd/packages/cli/test/commands/change-implementation-tracking.spec.ts#L36): `as unknown as GetGraphHealthResult`.
- **Objective Assessment:**
  - **Code/Test Bug (Pre-existing):** These mocks were not introduced by `change-deferred-implementation-removals`, but they violate the literal wording of `default:_global/testing`.
  - **Spec Drift:** If the rule in `default:_global/testing` is intended strictly for `@specd/core` port interfaces (`SpecRepository`, `ChangeRepository`, etc.) rather than SDK/CLI orchestration test stubs, the spec wording could be clarified accordingly.

---

## 5. Missing Tests (Change-Scoped)

1. **CLI `remove` deferred-removal delegation scenario (`cli:change-implementation/verify.md`):**
   - **Spec Scenario:** _Remove delegates deferred removal for deleted persisted file_ — running `specd changes implementation remove <name> --spec core:change --file packages/core/src/deleted.ts` succeeds and returns `implementationTracking.removedLinks` containing the deferred removal.
   - **Gap:** [change-implementation.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/test/commands/change-implementation.spec.ts) has a test for `remove --symbol "A.b,c"` ([L522-L538](file:///Users/monki/Documents/Proyectos/specd/packages/cli/test/commands/change-implementation.spec.ts#L522-L538)), but no test covering whole-file `remove` (no `--symbol`) asserting that JSON/TOON output returns `implementationTracking.removedLinks`.

2. **CLI `enrichImplementationTracking` passthrough of non-empty `removedLinks`:**
   - **Target:** [change-implementation-tracking.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/cli/test/commands/change-implementation-tracking.spec.ts#L38-L153).
   - **Gap:** All 3 tests stub `removedLinks: []` and never assert `result.removedLinks`. Adding a test (or assertion) with non-empty `removedLinks` would directly verify that [enrichImplementationTracking](file:///Users/monki/Documents/Proyectos/specd/packages/cli/src/commands/change/_implementation-tracking.ts#L45) forwards `result.removedLinks` unchanged from `buildImplementationReview`.
