# Proposal: change-deferred-implementation-removals

## Motivation

Phase 1 (`archive-merge-persisted-implementation`, `Refs #67`) fixed silent data loss during `ArchiveChange` by merging `change.implementationLinks` additively onto each spec's persisted `spec-lock.json.implementation` array. However, an active change still has no atomic, reviewable way to express **intentional removals** of previously persisted implementation links (for example, when a file or symbol is deleted, renamed, or refactored out of a spec during a change).

Completing the Delta model with explicit deferred removals in active changes finishes [#67](https://github.com/specd-sdd/SpecD/issues/67) (`Closes #67`) so that both additions and removals of implementation links are reviewable before archive and applied atomically during `ArchiveChange`.

## Current behaviour

Today, across the change lifecycle:

- `Change` and `manifest.json` only store `trackedImplementationFiles` and additive `implementationLinks`.
- `UpdateImplementationTracking` (`action: 'remove'`) only removes entries from `change.implementationLinks` (links added during the current change). It has no representation for scheduling the removal of a link that already exists in a spec's persisted `spec-lock.json`.
- `ArchiveChange._prepareSpecPublicationPreflight` starts from `persistedState?.implementation ?? []` and folds only `change.implementationLinks` via `applyPersistedImplementationMutation(acc, { action: 'add', ... })`.
- Removing a historical persisted implementation link requires running an out-of-band command (`specd specs implementation remove <specId> --file <path> [--symbol ...]`), which mutates canonical `spec-lock.json` immediately rather than transactionally with `ArchiveChange`, and is invisible in `specd changes implementation list|review`.

## Proposed solution

Complete the Delta model for implementation links across `Change`, `manifest.json`, `UpdateImplementationTracking`, `GetImplementationReview`, `ArchiveChange`, SDK review orchestration, and CLI:

1. **Change entity & manifest (`core:change`, `core:change-manifest`):**
   - Extend `Change` with a backward-compatible `removedImplementationLinks` collection (defaulting to `[]` in `manifest.json` when absent) storing raw project-relative logical file paths, target `specId`, and optional `symbols` (when `symbols` is omitted, the entire file link is scheduled for removal; when `symbols` is present, only those symbols are scheduled for removal).
   - Enforce clean domain invariants between pending additions (`implementationLinks`) and pending removals (`removedImplementationLinks`):
     - Recording a whole-file removal for `(specId, file)` subsumes any narrower symbol-level removal for the same `(specId, file)` and clears in-change `implementationLinks` for `(specId, file)`.
     - Recording a symbol-level removal for `(specId, file, symbols)` merges into an existing symbol-level removal (or is a no-op if a whole-file removal is already scheduled).
     - Re-adding via `addImplementationLink` cancels/prunes matching deferred removals (a file-level add cancels a pending removal for `(specId, file)`; a symbol-level add removes matching symbols from a pending symbol-level removal, while preserving a whole-file removal when replacing a file-level link with specific symbols).

2. **Automatic deferred-removal detection in `UpdateImplementationTracking` (`core:update-implementation-tracking`):**
   - When `action: 'remove'` is invoked for `(specId, file, symbols?)`:
     - Always remove matching in-change entries from `change.implementationLinks` (preserving existing behavior for newly added links).
     - Query the target spec's persisted state exclusively through `SpecRepository.readPersistedState(spec)` (never reading `spec-lock.json` directly from disk), converting the raw project-relative logical path to canonical `workspace:path` using the workspace's `codeRoot`.
     - Record a deferred removal in `change.removedImplementationLinks` **only** if a matching persisted link (or matching persisted symbol(s)) currently exists in `spec-lock.json`. This avoids spurious deferred removals when undoing an accidental `add` that was never persisted.
     - Do **not** require the target file to exist on disk for `action: 'remove'` (essential when files are deleted or renamed).
   - Include `removedLinks` in `ImplementationTrackingProjection`.

3. **Atomic archive-time application (`core:archive-change`):**
   - Materialize both `change.removedImplementationLinks` and `change.implementationLinks` into canonical `workspace:path` entries grouped by `specId`.
   - Include spec IDs referenced by `removedImplementationLinks` in `publicationSpecIds` and in the out-of-scope guard (`outOfScopeImplementationSpecIds`, gated by `--allow-out-of-scope`).
   - In `_prepareSpecPublicationPreflight`, starting from `persistedState?.implementation ?? []`:
     1. Apply deferred removals **first** via `applyPersistedImplementationMutation(acc, { action: 'remove', file, symbols })`.
     2. Apply confirmed additions **second** via `applyPersistedImplementationMutation(acc, { action: 'add', file, symbols })`.
   - Construct the final persisted state via `applyPersistedSpecStatePatch(...)` and publish atomically via `specRepo.publish(spec, { artifacts, persistedState })`.

4. **Review & CLI surfaces (`core:get-implementation-review`, `sdk:build-implementation-review`, `cli:change-implementation`):**
   - `GetImplementationReview` exposes `removedLinks` via `ImplementationTrackingProjection` without scanning `spec-lock.json` across specs.
   - `buildImplementationReview` (SDK) passes through `removedLinks` cleanly without attempting Code Graph symbol resolution on links slated for removal.
   - `specd changes implementation list|review` renders pending deferred removals (in text, JSON, and TOON output) and includes deferred-removal targets in `outOfScopeSpecIds`.

## Specs affected

### New specs

None.

### Modified specs

- `core:change`: Add `removedImplementationLinks` state, domain types (`RemovedImplementationLink`), mutation methods, and cross-collection invariants with `implementationLinks` on the `Change` entity.
  - Depends on (added): none
  - Depends on (removed): none
- `core:change-manifest`: Add optional `removedImplementationLinks` field to `manifest.json` schema and serialization/deserialization (defaulting to `[]` for backward compatibility).
  - Depends on (added): none
  - Depends on (removed): none
- `core:update-implementation-tracking`: Extend `action: 'remove'` to automatically detect matching persisted links via `SpecRepository.readPersistedState` and schedule deferred removals without requiring the file to exist on disk; extend `ImplementationTrackingProjection` with `removedLinks`; wire workspace `codeRoot` resolution through composition.
  - Depends on (added): `core:spec-lock`
  - Depends on (removed): none
- `core:get-implementation-review`: Include `removedLinks` in the returned `ImplementationTrackingProjection` (focused strictly on explicit change state without scanning `spec-lock.json`).
  - Depends on (added): none
  - Depends on (removed): none
- `core:archive-change`: Materialize deferred removals, enforce out-of-scope guards for deferred removal targets, and apply deferred removals atomically before additive merges in `_prepareSpecPublicationPreflight` using `applyPersistedImplementationMutation`.
  - Depends on (added): none
  - Depends on (removed): none
- `sdk:build-implementation-review`: Expose `removedLinks` in `BuildImplementationReviewResult` (both via `review.implementationTracking.removedLinks` and top-level projection) without running Code Graph symbol resolution on removals.
  - Depends on (added): none
  - Depends on (removed): none
- `cli:change-implementation`: Surface pending deferred removals (`removedLinks`) in `specd changes implementation list|review` (text/json/toon), account for deferred removal targets in `outOfScopeSpecIds`, and document automatic deferred-removal behavior in `remove` help/output.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

Code graph impact analysis (`specd graph impact` on `change.ts`, `update-implementation-tracking.ts`, `get-implementation-review.ts`, `archive-change.ts`) reports **CRITICAL** risk (`125` direct dependents, `221` affected non-test files), driven primarily by `Change` (hotspot score `254`, `107` direct callers, `40` file importers). Keeping all new fields additive/optional with backward-compatible defaults isolates blast radius strictly to implementation-tracking touchpoints:

- **Core domain:**
  - `packages/core/src/domain/entities/change.ts` — `RemovedImplementationLink`, `ChangeProps.removedImplementationLinks`, getters/mutators, invariants.
- **Core infrastructure:**
  - `packages/core/src/infrastructure/fs/change-repository.ts` — Zod schema (`manifest.json`), read/write serialization defaulting `removedImplementationLinks` to `[]`.
- **Core application & composition:**
  - `packages/core/src/application/use-cases/_shared/implementation-tracking.ts` — `ImplementationTrackingProjection.removedLinks`.
  - `packages/core/src/application/use-cases/update-implementation-tracking.ts` & `packages/core/src/composition/use-cases/update-implementation-tracking.ts` — persisted-state lookup via `SpecRepository.readPersistedState`, optional `workspaceCodeRoots` dependency for canonical `workspace:path` matching.
  - `packages/core/src/application/use-cases/archive-change.ts` — materialize deferred removals, include in `publicationSpecIds` and `outOfScopeImplementationSpecIds`, apply removals before additions via existing `applyPersistedImplementationMutation`.
- **SDK:**
  - `packages/sdk/src/orchestration/build-implementation-review.ts` — expose `removedLinks` in `BuildImplementationReviewResult`.
- **CLI:**
  - `packages/cli/src/commands/change/_implementation-tracking.ts` & `packages/cli/src/commands/change/implementation.ts` — project and render `removedLinks` and include removal targets in `outOfScopeSpecIds`.

## Technical context

- **Issue & prerequisite:** Completes GitHub issue `#67` (`Closes #67`). Builds directly on Phase 1 (`archive-merge-persisted-implementation`), which is already archived and merged in `archive-change.ts`.
- **Mandatory `SpecRepository` boundary:** Never read or write `spec-lock.json` directly from disk or construct `spec-lock.json` paths manually in domain, application, SDK, or CLI layers. All persisted state access must go through `SpecRepository.readPersistedState(spec)`, `applyPersistedSpecStatePatch(...)`, and atomic `SpecRepository.publish(spec, { artifacts, persistedState })`.
- **Resolved design decisions:**
  1. **Automatic detection on `remove`:** `UpdateImplementationTracking` (`action: 'remove'`) removes from `change.implementationLinks` and queries `SpecRepository.readPersistedState(spec)` to record a deferred removal in `change.removedImplementationLinks` only when a matching persisted link/symbol exists.
  2. **Path format:** `removedImplementationLinks` stores raw project-relative logical paths (consistent with `implementationLinks` and `trackedImplementationFiles`), normalized to canonical `workspace:path` at archive time and when matching against `spec-lock.json` in `UpdateImplementationTracking`.
  3. **Review scope:** `GetImplementationReview` stays focused on explicit change state (`trackedFiles`, `links`, `removedLinks`) and does not scan `spec-lock.json` across specs for `removed` tracked files.
- **Rejected alternative:** A Snapshot model (preloading `spec-lock.json.implementation` into `Change` at creation/edit time) was rejected because it causes lost updates across concurrent/overlapping changes, does not cover out-of-scope specs, and pollutes `implementationTracking`/`review` with historical untouched files.

## Open questions

None — all design questions have been resolved with the user prior to spec authoring.
