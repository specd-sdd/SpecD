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
