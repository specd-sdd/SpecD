# Design: change-deferred-implementation-removals

## Overview

Active changes currently record only additive implementation links (`Change.implementationLinks`), which `ArchiveChange` merges additively onto each spec's persisted `implementation` list. When a file or symbol is deleted, renamed, or refactored out of a spec during a change, there is no atomic, reviewable way to remove its previously persisted implementation link during archive.

This design completes the Delta model for implementation links across the full stack (`@specd/core`, `@specd/sdk`, `@specd/cli`):

1. **`Change` entity & `manifest.json`** gain a backward-compatible `removedImplementationLinks` collection (defaulting to `[]` when absent) storing raw project-relative logical paths, `specId`, and optional `symbols`.
2. **`UpdateImplementationTracking`** (`action: 'remove'`) removes matching in-change links from `change.implementationLinks`, queries the target spec's persisted state exclusively via `SpecRepository.readPersistedState(spec)` (never reading `spec-lock.json` directly from disk), and automatically records a deferred removal in `change.removedImplementationLinks` **only** when a matching persisted link or symbol exists — without requiring the file to exist on disk.
3. **`ArchiveChange`** materializes both `removedImplementationLinks` and `implementationLinks` to canonical `workspace:path` identities, guards out-of-scope targets (`--allow-out-of-scope`) for both, and in `_prepareSpecPublicationPreflight` applies deferred removals **first** and confirmed additions **second** via `applyPersistedImplementationMutation` + `applyPersistedSpecStatePatch` + `SpecRepository.publish(spec, { artifacts, persistedState })`.
4. **`GetImplementationReview`**, **`buildImplementationReview` (SDK)**, and **`specd changes implementation list|review` (CLI)** expose `removedLinks` unchanged without scanning `spec-lock.json` or running Code Graph symbol resolution on removals.

### Mandatory Architectural Boundary (`SpecRepository` Only)

No code in domain, application, SDK, or CLI layers may read or write `spec-lock.json` directly from disk or manually construct `spec-lock.json` file paths. All persisted spec-state operations MUST go exclusively through `SpecRepository`:

- Read persisted state: `specRepo.readPersistedState(spec)`
- Pure state construction: `applyPersistedSpecStatePatch(...)`
- Atomic write during archive: `specRepo.publish(spec, { artifacts, persistedState })`

---

## Affected areas

Blast radius from `specd graph impact` on `core:src/domain/entities/change.ts`, `update-implementation-tracking.ts`, `get-implementation-review.ts`, and `archive-change.ts` is **CRITICAL** (`125` direct dependents, `221` non-test files), driven by `Change` (hotspot score `254`, `107` direct callers, `40` importers). Keeping all new fields optional with backward-compatible defaults (`[]`) and additive return properties ensures zero breaking changes to unrelated callers.

| Package       | File                                                                                         | Symbols / Changes                                                                                                                                                                                                                                                                                                  | Backwards Compatibility                                                                 |
| ------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `@specd/core` | `packages/core/src/domain/entities/change.ts`                                                | Add `RemovedImplementationLink`, `ChangeProps.removedImplementationLinks?`, `_removedImplementationLinks` map, `get removedImplementationLinks()`, `addRemovedImplementationLink(...)`, `clearRemovedImplementationLink(...)`, and update `addImplementationLink(...)` to cancel/prune matching deferred removals. | Optional `ChangeProps.removedImplementationLinks` defaults to `[]`.                     |
| `@specd/core` | `packages/core/src/domain/index.ts`                                                          | Re-export `type RemovedImplementationLink`.                                                                                                                                                                                                                                                                        | Additive export.                                                                        |
| `@specd/core` | `packages/core/src/infrastructure/fs/change-repository.ts`                                   | Add optional `removedImplementationLinks` to Zod manifest schema (defaulting to `[]`), hydrate into `ChangeProps.removedImplementationLinks`, serialize `removedImplementationLinks` on save when non-empty (or always as array matching `implementationLinks` pattern).                                           | Legacy `manifest.json` files without `removedImplementationLinks` load cleanly as `[]`. |
| `@specd/core` | `packages/core/src/application/use-cases/_shared/implementation-tracking.ts`                 | Add `readonly removedLinks: readonly RemovedImplementationLink[]` to `ImplementationTrackingProjection` and populate it in `projectImplementationTracking(change)`.                                                                                                                                                | Additive field on projection.                                                           |
| `@specd/core` | `packages/core/src/application/use-cases/update-implementation-tracking.ts`                  | Add optional `workspaceCodeRoots?: ReadonlyMap<string, string>` constructor parameter; update `_applyRemove` (async) to inspect `SpecRepository.readPersistedState(spec)` and record deferred removals only for persisted matches; update `_recordedSpelling` to also check `removedImplementationLinks`.          | Optional `workspaceCodeRoots` defaults to `undefined` (falls back to `projectRoot`).    |
| `@specd/core` | `packages/core/src/composition/use-cases/update-implementation-tracking.ts`                  | Add optional `readonly workspaceCodeRoots?: ReadonlyMap<string, string>` to `UpdateImplementationTrackingDeps`, resolve from `resolver.config.workspaces` in `resolveUpdateImplementationTrackingDeps(resolver)`, pass to `new UpdateImplementationTracking(...)`.                                                 | Optional field preserves existing explicit-deps callers/tests.                          |
| `@specd/core` | `packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts` | Guard symbol-level `action: 'remove'` when `existing.symbols === undefined` (file-level persisted entry) so removing an absent symbol returns `current` unchanged (safe no-op) instead of deleting the file-level entry.                                                                                           | Preserves existing behavior for symbol-level entries and whole-file removals.           |
| `@specd/core` | `packages/core/src/application/use-cases/archive-change.ts`                                  | Materialize `change.removedImplementationLinks` alongside `change.implementationLinks`; include removal target specIds in `publicationSpecIds` and `outOfScopeImplementationSpecIds`; apply removals first then additions second in `_prepareSpecPublicationPreflight`.                                            | Additive internal fields on `PreparedArchivePlan` and preflight args.                   |
| `@specd/sdk`  | `packages/sdk/src/core-reexports.ts`                                                         | Re-export `type RemovedImplementationLink` from `@specd/core`.                                                                                                                                                                                                                                                     | Additive type export.                                                                   |
| `@specd/sdk`  | `packages/sdk/src/orchestration/build-implementation-review.ts`                              | Add `readonly removedLinks: readonly RemovedImplementationLink[]` to `BuildImplementationReviewResult` populated directly from `review.implementationTracking.removedLinks` without symbol resolution.                                                                                                             | Additive field on result.                                                               |
| `@specd/cli`  | `packages/cli/src/commands/change/_implementation-tracking.ts`                               | Add `readonly removedLinks: BuildImplementationReviewResult['removedLinks']` to `EnrichedImplementationTracking` and populate in `enrichImplementationTracking`.                                                                                                                                                   | Additive field.                                                                         |
| `@specd/cli`  | `packages/cli/src/commands/change/implementation.ts`                                         | Update `reviewOutputSchema`, include `enriched.removedLinks` in `outOfScopeSpecIds` computation, render `removed links:` section in text output, include `removedLinks` in JSON/TOON output, update `remove` command description.                                                                                  | Additive output field; text adds `removed links:` block.                                |
| `docs`        | `docs/cli/changes.md` & `docs/cli/cli-reference.md`                                          | Document `removedLinks` in `list`/`review` output, automatic deferred-removal behavior of `changes implementation remove`, and that `remove` does not require on-disk file existence.                                                                                                                              | Documentation sync per `default:_global/docs`.                                          |

---

## New constructs

### 1. `RemovedImplementationLink` (`packages/core/src/domain/entities/change.ts`)

```typescript
/**
 * One deferred removal of a previously persisted `spec + file` implementation link.
 *
 * When `symbols` is omitted, the entire file link is scheduled for removal at
 * archive time. When `symbols` is present, only those symbols are scheduled for
 * removal.
 */
export interface RemovedImplementationLink {
  /** Canonical spec ID whose persisted implementation link should be removed. */
  readonly specId: string
  /** Raw project-relative logical file path. */
  readonly file: string
  /** Optional non-empty, deduplicated symbol names to remove from the persisted link. */
  readonly symbols?: readonly string[]
}
```

### 2. New methods & getter on `Change` (`packages/core/src/domain/entities/change.ts`)

```typescript
// Backing field on Change:
private readonly _removedImplementationLinks: Map<string, RemovedImplementationLink>

/** Deferred implementation-link removals scheduled for archive time. */
get removedImplementationLinks(): readonly RemovedImplementationLink[]

/**
 * Records a deferred removal of a previously persisted implementation link.
 *
 * Whole-file removals (`symbols` omitted) subsume any existing symbol-level
 * deferred removal for the same `(specId, file)` and clear any pending in-change
 * `implementationLinks` entry for `(specId, file)`.
 *
 * Symbol-level removals (`symbols` non-empty) are a no-op if a whole-file
 * deferred removal is already recorded for `(specId, file)`; otherwise they
 * merge deduplicated symbols into the existing symbol-level deferred removal.
 *
 * @param link - Deferred removal specification
 * @throws {InvalidChangeError} If `specId` or `file` is empty, or `symbols` is an empty array or contains blank entries
 */
addRemovedImplementationLink(link: RemovedImplementationLink): void

/**
 * Explicitly clears a pending deferred removal for `(specId, file)`.
 *
 * When `symbols` is omitted, removes the entire deferred-removal entry.
 * When `symbols` is provided and the pending entry is symbol-level, prunes only
 * those symbols and removes the entry if none remain (does not alter a whole-file
 * deferred removal).
 *
 * @param specId - Canonical spec ID
 * @param file - Raw project-relative logical file path
 * @param symbols - Optional symbols to clear from a symbol-level deferred removal
 */
clearRemovedImplementationLink(
  specId: string,
  file: string,
  symbols?: readonly string[],
): void
```

### 3. Shared portable relative path helper (`packages/core/src/application/use-cases/_shared/resolve-workspace-canonical-file.ts`)

To avoid duplicating the `path.resolve` + `codeRoot` relative-path calculation between `ArchiveChange` and `UpdateImplementationTracking`, extract one pure helper:

```typescript
import * as path from 'node:path'

/**
 * Resolves a raw project-relative logical file path into a canonical
 * `workspace:path` identity relative to a workspace's `codeRoot`.
 *
 * @param projectRoot - Absolute project root path
 * @param workspace - Target workspace name
 * @param codeRoot - Absolute workspace code root path
 * @param rawFile - Raw project-relative logical file path
 * @returns Canonical `workspace:relative/path` string, or `null` if the file falls outside `codeRoot`
 */
export function resolveWorkspaceCanonicalFile(
  projectRoot: string,
  workspace: string,
  codeRoot: string,
  rawFile: string,
): string | null
```

Implementation:

1. `const rawAbsolute = path.resolve(projectRoot, rawFile)`
2. `const relative = path.relative(codeRoot, rawAbsolute)`
3. If `relative.length === 0 || relative === '.' || relative === '..' || relative.startsWith(\`..\${path.sep}\`) || path.isAbsolute(relative)`return`null`.
4. Return `` `${workspace}:${relative.split(path.sep).join('/')}` ``.

---

## Data models & Contracts

### `manifest.json` (`FsChangeRepository`)

Add optional Zod schema field in `packages/core/src/infrastructure/fs/change-repository.ts`:

```typescript
const manifestRemovedImplementationLinkSchema = z.object({
  specId: z.string().min(1),
  file: z.string().min(1),
  symbols: z.array(z.string().min(1)).min(1).optional(),
})
```

In `manifestSchema`:

```typescript
removedImplementationLinks: z.array(manifestRemovedImplementationLinkSchema).optional(),
```

- **Read (hydration):** Pass `removedImplementationLinks: raw.removedImplementationLinks ?? []` into `new Change({ ... })` (respecting `exactOptionalPropertyTypes`).
- **Write (serialization):** When `change.removedImplementationLinks.length > 0`, serialize `removedImplementationLinks` preserving `{ specId, file, ...(link.symbols !== undefined ? { symbols: [...link.symbols] } : {}) }` (matching how `implementationLinks` is serialized).

### `ImplementationTrackingProjection` (`packages/core/src/application/use-cases/_shared/implementation-tracking.ts`)

```typescript
export interface ImplementationTrackingProjection {
  /** Tracked implementation files with explicit review state. */
  readonly trackedFiles: readonly TrackedImplementationFile[]
  /** Confirmed file-level and symbol-level implementation links. */
  readonly links: readonly ImplementationLink[]
  /** Pending deferred removals of previously persisted implementation links. */
  readonly removedLinks: readonly RemovedImplementationLink[]
}
```

### `BuildImplementationReviewResult` (`packages/sdk/src/orchestration/build-implementation-review.ts`)

```typescript
export interface BuildImplementationReviewResult {
  /** Authoritative raw review read from Core. */
  readonly review: GetImplementationReviewResult
  /** Canonical graph-health snapshot shared by the resolution batch. */
  readonly graphHealth: GetGraphHealthResult
  /** Stored links enriched with conservative symbol resolution. */
  readonly links: readonly ReviewedImplementationLink[]
  /** Pending deferred removals passed through unchanged without symbol resolution. */
  readonly removedLinks: readonly RemovedImplementationLink[]
}
```

### CLI `list` / `review` JSON/TOON Output Schema (`packages/cli/src/commands/change/implementation.ts`)

```typescript
{
  name: string
  trackedFiles: TrackedImplementationFile[]
  links: ReviewedImplementationLink[]
  removedLinks: RemovedImplementationLink[]
  graphHealth: GetGraphHealthResult
  graphHint: GraphHint
  outOfScopeSpecIds: string[]
}
```

Text output adds a `removed links:` section immediately after `links:`:

```text
removed links:
  (none)
```

or when present:

```text
removed links:
  - core:change -> packages/core/src/old.ts
    symbols: (file-level)
  - core:change -> packages/core/src/a.ts
    symbols:
      dropFn
```

---

## Approach & Execution flow

### Flow 1: `Change` entity invariants

1. **Validation helper `_assertRemovedImplementationLink(link: RemovedImplementationLink)`:**
   - Reject blank `link.specId.trim().length === 0` with `InvalidChangeError('removed implementation link specId must not be empty')`.
   - Call `this._assertImplementationFile(link.file)`.
   - If `link.symbols !== undefined`:
     - If `link.symbols.length === 0` or any symbol has `s.trim().length === 0`, throw `InvalidChangeError('removed implementation link symbols must be non-empty when provided')`.
2. **Constructor initialization:**
   - Initialize `this._removedImplementationLinks = new Map<string, RemovedImplementationLink>()`.
   - For each item in `props.removedImplementationLinks ?? []`, validate via `_assertRemovedImplementationLink` and insert via `addRemovedImplementationLink` (preserving deduplication and invariants).
3. **`addRemovedImplementationLink(link: RemovedImplementationLink)`:**
   - Validate via `_assertRemovedImplementationLink(link)`.
   - `const key = implementationLinkKey(link.specId, link.file)`.
   - **Branch A — Whole-file removal (`link.symbols === undefined`):**
     - `this._removedImplementationLinks.set(key, { specId: link.specId, file: link.file })`.
     - `this._implementationLinks.delete(key)` (clears any pending in-change addition for the same `(specId, file)`).
   - **Branch B — Symbol-level removal (`link.symbols !== undefined`):**
     - `const existing = this._removedImplementationLinks.get(key)`.
     - If `existing !== undefined && existing.symbols === undefined`: return (whole-file removal already subsumes symbol-level removal).
     - `const merged = [...new Set([...(existing?.symbols ?? []), ...link.symbols])]`.
     - `this._removedImplementationLinks.set(key, { specId: link.specId, file: link.file, symbols: merged })`.
4. **Update `addImplementationLink(link: ImplementationLink)`:**
   - After applying the existing `implementationLinks` merge logic, check `const pendingRemoval = this._removedImplementationLinks.get(key)`.
   - If `pendingRemoval !== undefined`:
     - If `link.fileLinkExplicit` is `true`: `this._removedImplementationLinks.delete(key)` (explicit file-level add cancels any pending deferred removal for `(specId, file)`).
     - Else if `pendingRemoval.symbols !== undefined && link.symbols !== undefined && link.symbols.length > 0`:
       - `const remaining = pendingRemoval.symbols.filter((s) => !link.symbols!.includes(s))`.
       - If `remaining.length === 0`: `this._removedImplementationLinks.delete(key)`.
       - Else: `this._removedImplementationLinks.set(key, { specId: pendingRemoval.specId, file: pendingRemoval.file, symbols: remaining })`.
     - Else (`link.fileLinkExplicit === false` and `pendingRemoval.symbols === undefined`, i.e., whole-file removal pending): preserve `pendingRemoval` unchanged so archive-time ordering (removals first, additions second) cleanly replaces the old persisted entry with the newly added symbols.
5. **`clearRemovedImplementationLink(specId, file, symbols?)`:**
   - `const key = implementationLinkKey(specId, file)`.
   - `const existing = this._removedImplementationLinks.get(key)`.
   - If `existing === undefined`: return.
   - If `symbols === undefined || symbols.length === 0`: `this._removedImplementationLinks.delete(key)`; return.
   - If `existing.symbols === undefined`: return (do not partially clear a whole-file removal).
   - `const remaining = existing.symbols.filter((s) => !symbols.includes(s))`.
   - If `remaining.length === 0`: `this._removedImplementationLinks.delete(key)`.
   - Else: `this._removedImplementationLinks.set(key, { specId: existing.specId, file: existing.file, symbols: remaining })`.

### Flow 2: `UpdateImplementationTracking` (`action: 'remove'`)

1. `_recordedSpelling(change, logical)` includes `change.removedImplementationLinks.map((link) => link.file)` alongside `trackedImplementationFiles` and `implementationLinks` so case-insensitive host spelling preservation is consistent.
2. `_validateMutation`: for `input.action === 'remove'`, return immediately (no on-disk file existence check).
3. In `switch (normalizedInput.action)`, `case 'remove'` calls `await this._applyRemove(change, normalizedInput, file)` for each file in `files`:
   - Step 3a: Remove matching in-change links from `change.implementationLinks`:
     - If `input.symbols !== undefined && input.symbols.length > 0`: call `change.removeImplementationSymbol(specId, file, symbol)` for each symbol.
     - Else: call `change.removeImplementationLink(specId, file)`.
   - Step 3b: Query persisted spec state exclusively through `SpecRepository`:
     - `const { workspace, capPath } = parseSpecId(specId, { workspaces: this._specRepositories.keys() })`.
     - `const repo = this._specRepositories.get(workspace)`. If `repo === undefined`, return.
     - `const spec = await repo.get(SpecPath.parse(capPath))`. If `spec === null`, return (spec does not exist in canonical repo → nothing persisted to remove).
     - `const persistedState = await repo.readPersistedState(spec)`. If `persistedState === null || persistedState.implementation.length === 0`, return.
   - Step 3c: Compute canonical `workspace:path` for `file`:
     - `const codeRoot = this._workspaceCodeRoots?.get(workspace) ?? this._projectRoot`.
     - `const canonicalFile = resolveWorkspaceCanonicalFile(this._projectRoot, workspace, codeRoot, file)`.
     - If `canonicalFile === null`, return (cannot match any valid canonical persisted entry).
   - Step 3d: Match against `persistedState.implementation`:
     - `const persistedEntry = persistedState.implementation.find((entry) => entry.file === canonicalFile)`.
     - If `persistedEntry === undefined`, return (file is not persisted on this spec → no deferred removal needed).
     - If `input.symbols === undefined || input.symbols.length === 0`:
       - Call `change.addRemovedImplementationLink({ specId, file })`.
     - Else:
       - `const persistedSymbols = persistedEntry.symbols ?? []`.
       - `const matchedSymbols = [...new Set(input.symbols.filter((s) => persistedSymbols.includes(s)))]`.
       - If `matchedSymbols.length > 0`:
         - Call `change.addRemovedImplementationLink({ specId, file, symbols: matchedSymbols })`.
4. Return `projectImplementationTracking(change)` (which now includes `removedLinks: change.removedImplementationLinks`).

### Flow 3: `ArchiveChange`

1. In `_prepareArchivePlan(change, schema, workspaceMap)`:
   - Materialize confirmed additions: `const implementationBySpecId = new Map(this._materializeImplementationLinks(change, workspaceMap))`.
   - Materialize deferred removals: `const removedImplementationBySpecId = new Map(this._materializeRemovedImplementationLinks(change, workspaceMap))`.
   - `publicationSpecIds = new Set<string>([...change.specIds, ...implementationBySpecId.keys(), ...removedImplementationBySpecId.keys()])`.
   - When filtering non-existent spec IDs (existing logic around `existingSpec === null && !change.specIds.includes(specId)`), discard entries from both `implementationBySpecId` and `removedImplementationBySpecId` for nonexistent out-of-scope specs so nonexistent specs never trigger sidecar publication.
   - `outOfScopeImplementationSpecIds`: unique specIds across `[...implementationBySpecId.keys(), ...removedImplementationBySpecId.keys()]` that are not in `change.specIds`.
   - Store `removedImplementationBySpecId` on `PreparedArchivePlan`.
2. `_materializeRemovedImplementationLinks(change, workspaceMap)`:
   - Mirrors `_materializeImplementationLinks`:
     - For each `link` in `change.removedImplementationLinks`:
       - Parse `workspace` via `parseSpecId(link.specId)`.
       - Look up `ws = workspaceMap.get(workspace)`. If `ws === undefined`, throw `ArchiveImplementationStateError([link.file], \`Deferred implementation removal "${link.specId}" targets unknown workspace "${workspace}".\`)`.
       - Compute `canonicalFile = resolveWorkspaceCanonicalFile(this._projectRoot, workspace, ws.codeRoot, link.file)`.
       - If `canonicalFile === null`, throw `ArchiveImplementationStateError([link.file], \`Deferred implementation removal "${link.specId}" points outside workspace "${workspace}" codeRoot.\`)`.
       - Deduplicate/merge entries targeting the same `(specId, canonicalFile)` in `bySpecId`:
         - Whole-file removal (`link.symbols === undefined`) subsumes any symbol-level removal for the same `canonicalFile`.
         - Symbol-level removal merges deduplicated symbols in insertion order (or is a no-op if a whole-file removal for `canonicalFile` is already accumulated).
3. In `_prepareSpecPublicationPreflight(args)`:
   - `const baseImplementation: readonly PersistedImplementationLink[] = persistedImplementation?.map(...) ?? []`.
   - `const removedLinks = args.removedImplementationBySpecId.get(args.publication.specId) ?? []`.
   - `const addedLinks = args.implementationBySpecId.get(args.publication.specId) ?? []`.
   - When `sidecarActive`:
     1. Apply deferred removals **first**:
        ```typescript
        const afterRemovals = removedLinks.reduce<readonly PersistedImplementationLink[]>(
          (acc, entry) =>
            applyPersistedImplementationMutation(acc, {
              action: 'remove',
              file: entry.file,
              ...(entry.symbols !== undefined ? { symbols: entry.symbols } : {}),
            }),
          baseImplementation,
        )
        ```
     2. Apply confirmed additions **second**:
        ```typescript
        const publicationPersistedImplementation = addedLinks.reduce<
          readonly PersistedImplementationLink[]
        >(
          (acc, entry) =>
            applyPersistedImplementationMutation(acc, {
              action: 'add',
              file: entry.file,
              ...(entry.symbols !== undefined ? { symbols: entry.symbols } : {}),
            }),
          afterRemovals,
        )
        ```
   - Feed `publicationPersistedImplementation` into `applyPersistedSpecStatePatch(...)` and publish atomically via `specRepo.publish(spec, { artifacts, persistedState })`.

### Flow 4: SDK & CLI

1. **`buildImplementationReview`** (`packages/sdk/src/orchestration/build-implementation-review.ts`):
   - Keep `buildResolutionRequests` reading ONLY `review.implementationTracking.links` (never `removedLinks`).
   - Return `{ review, graphHealth, links, removedLinks: review.implementationTracking.removedLinks }`.
2. **`enrichImplementationTracking`** (`packages/cli/src/commands/change/_implementation-tracking.ts`):
   - Return `removedLinks: result.removedLinks` alongside `links`, `trackedFiles`, `specIds`, `graphHealth`, `graphHint`.
3. **`renderImplementationState`** (`packages/cli/src/commands/change/implementation.ts`):
   - Compute `outOfScopeSpecIds`:
     ```typescript
     const outOfScopeSpecIds = [
       ...new Set([
         ...enriched.links.map((link) => link.specId),
         ...enriched.removedLinks.map((link) => link.specId),
       ]),
     ].filter((specId) => !(enriched.specIds ?? []).includes(specId))
     ```
   - In text output, render `removed links:` after `links:`.
   - In JSON/TOON output, include `removedLinks: enriched.removedLinks`.

---

## Error handling & Edge cases

- **Invalid deferred removal data (`Change`):** `InvalidChangeError` thrown when `specId` is blank, `file` is blank, or `symbols` is an empty array or contains blank strings.
- **Missing file on disk during `remove`:** Allowed — `UpdateImplementationTracking` skips file-existence check for `action: 'remove'`.
- **Removing a link only added in the current change (not persisted):** `SpecRepository.readPersistedState(spec)` has no matching entry, so `change.implementationLinks` is updated and `change.removedImplementationLinks` is NOT polluted.
- **Removing a symbol not present in persisted state:** Only symbols present in `persistedEntry.symbols` are recorded in `removedImplementationLinks`; if none match, no deferred removal is recorded.
- **Removing a symbol from a persisted file-level-only entry (`persistedEntry.symbols === undefined`):** `persistedSymbols` is `[]`, so no symbol matches and no deferred removal is recorded (matching `applyPersistedImplementationMutation` semantics where removing symbols from a file-level entry does not silently delete a whole-file link without intent, or if the user wants to remove the file-level link they omit `--symbol`).
- **Stale deferred removal at archive time (concurrent removal by another archived change or file-level persisted entry):** `applyPersistedImplementationMutation(acc, { action: 'remove', ... })` MUST return `acc` unchanged when the file or symbol is absent — including when `input.symbols` is non-empty and the persisted entry is file-level (`existing.symbols === undefined`), which MUST NOT delete the file-level entry.
- **Deferred removal + symbol-level re-add in same change:** Whole-file deferred removal is preserved on `addImplementationLink({ fileLinkExplicit: false, symbols: ['newFn'] })`; at archive time, removal runs first (clearing old persisted symbols) and addition runs second (writing `['newFn']`).
- **Deferred removal outside workspace `codeRoot` or targeting unknown workspace at archive time:** Throws `ArchiveImplementationStateError` in preflight before any publication begins.
- **Out-of-scope deferred removal at archive time:** Throws `ArchiveImplementationStateError` unless `allowOutOfScope: true` (`--allow-out-of-scope`), in which case the out-of-scope spec's persisted state is published atomically via `SpecRepository.publish`.
- **Windows / macOS case-insensitive paths:** `UpdateImplementationTracking` normalizes separators via `toLogicalFilePath(original, this._platform)` and preserves recorded spelling across `trackedImplementationFiles`, `implementationLinks`, and `removedImplementationLinks` via `sameTrackedFile`.

---

## Key decisions

- **Decision 1 — Automatic persisted-state detection on `remove`:** `UpdateImplementationTracking` checks `SpecRepository.readPersistedState(spec)` and records a deferred removal only when a matching persisted link/symbol exists.
  - _Rejected:_ Explicit `--persisted` flag (extra friction and easy to forget when deleting/renaming files) and always recording deferred removals on every `remove` (pollutes `list`/`review` with spurious removals when undoing an accidental `add`).
- **Decision 2 — Raw project-relative logical paths in `Change` and `manifest.json`:** Consistent with `implementationLinks` and `trackedImplementationFiles`; canonical `workspace:path` normalization happens via `resolveWorkspaceCanonicalFile` when matching persisted state and during archive materialization.
  - _Rejected:_ Storing canonical `workspace:path` in `removedImplementationLinks` (inconsistent with sibling fields in `manifest.json` and `cli:change-implementation` path contract).
- **Decision 3 — Keep `GetImplementationReview` scoped to `ChangeRepository`:** Exposes `trackedFiles`, `links`, and `removedLinks` from persisted change state without scanning `spec-lock.json` across workspaces.
  - _Rejected:_ Scanning persisted spec state for `removed` tracked files inside `GetImplementationReview` (breaks lazy/scoped read boundary and couples `GetImplementationReview` to `SpecRepository`).

---

## Trade-offs

- **Slightly extra `SpecRepository.readPersistedState` call on `action: 'remove'` →** Negligible cost (one targeted spec read per `remove` invocation, only on `remove`, never on `list`/`review`) and strictly respects the `SpecRepository` boundary.
- **No automatic removal-candidate discovery for deleted files in `review` →** Operators/agents explicitly invoke `changes implementation remove` when removing persisted links for deleted files; keeps `GetImplementationReview` fast, pure, and decoupled from `SpecRepository`.

---

## Spec impact

- **Direct dependents of modified specs:**
  - `core:change` → depended on by `core:change-manifest`, `core:update-implementation-tracking`, `core:get-implementation-review`, `core:archive-change`, `cli:change-implementation` (all in scope) and other lifecycle use cases (`core:get-status`, `core:transition-change`, `core:edit-change`, etc., unaffected because `removedImplementationLinks` is additive and defaults to `[]`).
  - `core:update-implementation-tracking` → depended on by `core:get-implementation-review`, `cli:change-implementation` (both in scope).
  - `core:get-implementation-review` → depended on by `sdk:build-implementation-review`, `cli:change-implementation` (both in scope).
  - `sdk:build-implementation-review` → depended on by `cli:change-implementation` (in scope) and `cli:change-status` (unaffected — reads `links` and `graphHealth` only; `removedLinks` is additive).
- **No additional specs need to be added to change scope.**

---

## Dependency map

```mermaid
graph LR
  CLI["cli:change-implementation"] --> SDK["sdk:build-implementation-review"]
  CLI --> UIT["core:update-implementation-tracking"]
  SDK --> GIR["core:get-implementation-review"]
  UIT --> Change["core:change"]
  UIT --> SpecRepo["SpecRepository.readPersistedState"]
  GIR --> Change
  Archive["core:archive-change"] --> Change
  Archive --> ApplyMut["applyPersistedImplementationMutation"]
  Archive --> SpecRepo
  Manifest["core:change-manifest"] --> Change
```

```
┌────────────────────────────┐
│  cli:change-implementation │
└───────┬──────────────┬─────┘
        │              │
        ▼              ▼
┌───────────────┐ ┌─────────────────────────────┐
│ sdk:build-    │ │ core:update-implementation- │
│ impl-review   │ │ tracking                    │
└───────┬───────┘ └──────┬───────────────┬──────┘
        │                │               │
        ▼                ▼               ▼
┌───────────────┐ ┌─────────────┐ ┌─────────────────────────┐
│ core:get-impl │ │ core:change │ │ SpecRepository          │
│ -review       │ │ [CRITICAL]  │ │ .readPersistedState()   │
└───────┬───────┘ └──────▲──────┘ │ .publish()              │
        └────────────────┤        └────────────▲────────────┘
                         │                     │
                  ┌──────┴─────────────────────┴──────┐
                  │ core:archive-change               │
                  │ (removals FIRST, additions SECOND)│
                  └───────────────────────────────────┘
```

---

## Migration / Rollback

- **Migration:** None required. `manifest.json` treats `removedImplementationLinks` as optional and defaults missing values to `[]`. Existing active changes and archived manifests load identically.
- **Rollback:** Reverting the change is safe for any change without `removedImplementationLinks`. Changes that already recorded `removedImplementationLinks` would simply ignore the unknown JSON field on older versions (Zod strips unknown fields by default).

---

## Testing

### Automated tests (Vitest, mirrored `test/` `.spec.ts`, Given/When/Then, complete port mocks)

1. **`packages/core/test/domain/entities/change.spec.ts`:**
   - Whole-file deferred removal subsumes symbol-level deferred removal and clears pending `implementationLinks` for `(specId, file)`.
   - Symbol-level deferred removal merges deduplicated symbols and is a no-op when a whole-file removal is already present.
   - `addImplementationLink` with `fileLinkExplicit: true` cancels pending deferred removal.
   - `addImplementationLink` with `fileLinkExplicit: false` prunes matching symbols from symbol-level deferred removal (deleting when empty), while preserving whole-file deferred removal.
   - `clearRemovedImplementationLink` clears whole entry or prunes symbols without touching `implementationLinks`.
   - Blank `specId`, blank `file`, or empty `symbols: []` throws `InvalidChangeError`.
2. **`packages/core/test/infrastructure/fs/change-repository.spec.ts`:**
   - Round-trip save & load of whole-file and symbol-level `removedImplementationLinks` in temp dir.
   - Legacy `manifest.json` omitting `removedImplementationLinks` loads with `[]`.
3. **`packages/core/test/application/use-cases/update-implementation-tracking.spec.ts`:**
   - `action: 'remove'` without `symbols` when `SpecRepository.readPersistedState` contains the canonical `workspace:path` records whole-file deferred removal even when file does not exist on disk (`FileReader.read` returns `null`), and returns it in `implementationTracking.removedLinks`.
   - `action: 'remove'` with `symbols: ['foo', 'notPersisted']` records deferred removal for `['foo']` only.
   - `action: 'remove'` for an in-change-only link (absent from `SpecRepository.readPersistedState`) removes from `implementationLinks` and leaves `removedImplementationLinks` empty.
   - `resolveUpdateImplementationTrackingDeps` wires `workspaceCodeRoots` from config workspaces.
4. **`packages/core/test/application/use-cases/get-implementation-review.spec.ts`:**
   - Returns `implementationTracking.removedLinks` directly from `ChangeRepository` without touching `SpecRepository`.
5. **`packages/core/test/application/use-cases/archive-change.spec.ts`:**
   - Whole-file deferred removal deletes target persisted file while preserving untouched entries.
   - Symbol-level deferred removal strips targeted symbols and removes the entry when the last symbol is removed.
   - Removals apply **before** additions for the same `(specId, file)` (whole-file removal + symbol addition replaces old symbols with new symbols).
   - Deferred removal for absent file/symbol is a safe no-op.
   - Deferred removal outside target workspace `codeRoot` fails preflight with `ArchiveImplementationStateError`.
   - Out-of-scope deferred removal fails by default with `ArchiveImplementationStateError` and succeeds with `allowOutOfScope: true` publishing the updated persisted state via `SpecRepository.publish`.
6. **`packages/sdk/test/orchestration/build-implementation-review.spec.ts`:**
   - Exposes `removedLinks` unchanged from Core review and does not pass deferred-removal symbols to `resolveSymbolReferences`.
7. **`packages/cli/test/commands/change/implementation.spec.ts`:**
   - `remove` delegates deferred removal for deleted persisted file and returns `implementationTracking.removedLinks`.
   - `list` and `review` render `removedLinks` in text, JSON, and TOON formats and include deferred-removal targets in `outOfScopeSpecIds`.

### Manual / E2E verification

1. `pnpm build && pnpm typecheck && pnpm test` — all packages build, typecheck, and pass Vitest suites cleanly.
2. `pnpm lint` — zero ESLint/JSDoc/layer-boundary violations.
3. End-to-end smoke check in a temp workspace: archive a change adding a file link to `spec-lock.json`, delete the file, create a second change, run `node packages/cli/dist/index.js changes implementation remove <name> --spec <id> --file <path>`, verify `changes implementation list <name>` shows `removed links:`, archive the second change, and verify `specs implementation list <id>` no longer lists the removed file.
