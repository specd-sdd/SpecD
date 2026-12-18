# Design: archive-merge-persisted-implementation

## Overview

This document is the complete, self-contained implementation contract for Phase 1 of GitHub Issue #67: fixing `ArchiveChange` so that archive-time materialization merges confirmed `implementationLinks` additively onto each target spec's persisted `spec-lock.json.implementation` array and deduplicates raw paths normalizing to the same canonical `workspace:path`.

It also defines the operational recovery procedure to restore verified, spec-relevant implementation links that were previously dropped across 144 specs (709 links) by this bug, exclusively via the `specd specs implementation add` CLI command (without adding those specs to `change.specIds`).

Every commit for this Phase 1 change MUST include `Refs #67` in its footer and MUST NOT close `#67` (closing `#67` is reserved for Phase 2, `change-deferred-implementation-removals`).

## Affected areas

### 1. `packages/core/src/application/use-cases/archive-change.ts`

- **Symbols modified:**
  - `ArchiveChange._prepareSpecPublicationPreflight` (private method, currently lines ~836–918)
  - `ArchiveChange._materializeImplementationLinks` (private method, currently lines ~1155–1205)
- **New import:**
  - `import { applyPersistedImplementationMutation } from './_shared/apply-persisted-implementation-mutation.js'`
  - Ensure `PersistedImplementationLink` type is imported from `../../domain/services/apply-persisted-spec-state-patch.js` (or reused alongside `applyPersistedSpecStatePatch`).
- **Before / After signatures:**
  - `ArchiveChange` constructor, `execute()`, `_prepareSpecPublicationPreflight()`, and `_materializeImplementationLinks()` keep identical signatures. Zero public API or port signature changes.
- **Behavioral changes:**
  1. `_materializeImplementationLinks`: instead of blindly pushing normalized entries onto `bySpecId.get(link.specId)`, fold each normalized `{ file: "${workspace}:${relativeToCodeRoot}", symbols? }` through `applyPersistedImplementationMutation(current, { action: 'add', ... })`. This guarantees at most one entry per canonical `workspace:path` per spec and deduplicated `symbols` in insertion order within the change itself.
  2. `_prepareSpecPublicationPreflight`: instead of building `publicationPersistedImplementation` solely from `args.implementationBySpecId.get(args.publication.specId) ?? []`, initialize the accumulator from `persistedState?.implementation ?? []` (already read on line 836 via `args.publication.specRepo.readPersistedState(args.publication.spec)`) and fold each materialized link for `args.publication.specId` through `applyPersistedImplementationMutation(acc, { action: 'add', file: entry.file, ...(entry.symbols !== undefined ? { symbols: entry.symbols } : {}) })`. Pass the resulting array into `applyPersistedSpecStatePatch(base, patch)` and publish atomically via `publication.specRepo.publish(publication.spec, { artifacts, persistedState })`.
  3. Because out-of-scope specs (under `allowOutOfScope: true`) flow through the exact same `_prepareSpecPublicationPreflight` method, they automatically inherit additive merge onto their existing persisted `implementation` list.
- **Blast radius (`specd graph impact --file`):** `CRITICAL` (8 direct dependents, 10 indirect, 61 transitive, 74 affected files) due to barrel re-exports through `packages/core/src/index.ts`, `packages/core/src/public.ts`, and `packages/sdk/src/index.ts`. Direct non-barrel consumers are `packages/core/src/composition/use-cases/archive-change.ts` and `packages/core/src/composition/kernel.ts`. Backwards compatibility is 100% preserved.

### 2. `packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts`

- **Symbol modified:** `applyPersistedImplementationMutation(current, input)` (lines 17–71)
- **Before / After signature:** Unchanged:
  ```typescript
  export function applyPersistedImplementationMutation(
    current: readonly PersistedImplementationLink[],
    input: PersistedImplementationMutationInput,
  ): readonly PersistedImplementationLink[]
  ```
- **Behavioral change:** When `input.action === 'add'` and `existing === undefined` (initial insert of a new file entry), deduplicate `input.symbols` using `[...new Set(input.symbols)]` instead of `[...input.symbols]`, preserving first-seen insertion order. This matches the `Set`-based deduplication already used on the update path (`existing !== undefined`).
- **Callers & blast radius (`specd graph impact --symbol`):** `HIGH` (2 direct logical callers: `UpdatePersistedSpecImplementation.execute` and `UpdatePersistedSpecImplementation._createAndMutate` in `packages/core/src/application/use-cases/update-persisted-spec-implementation.ts`; 9 affected files via barrel re-exports). Deduplicating repeated symbols on fresh insert is strictly safer and consistent with the existing uniqueness invariant.

### 3. `packages/core/src/domain/services/apply-persisted-spec-state-patch.ts` (Unchanged — Verified Contract)

- Remains pure field-level replacement (`implementation: patch.implementation ?? state.implementation`). Callers (`ArchiveChange`, `UpdatePersistedSpecImplementation`) compute the final `implementation` array before calling `applyPersistedSpecStatePatch`. No changes needed.

### 4. Test files to update

- `packages/core/test/application/use-cases/archive-change.spec.ts` — add comprehensive unit tests under `implementation archive guards` / additive merge describe block covering all 5 data-loss/duplication cases, file-level vs symbol-level precedence, lock-less specs, and `--allow-out-of-scope`.
- `packages/core/test/application/use-cases/_shared/apply-persisted-implementation-mutation.spec.ts` — add unit test verifying duplicate symbols in `input.symbols` are deduplicated on fresh insert.

### 5. Documentation (`docs/`) assessment

- No CLI flags, command options, exit codes, output schemas, or public composition/factory signatures change in Phase 1. `docs/cli/archive.md` and `docs/cli/spec-implementation.md` remain accurate; no `docs/` edits are required for this change.

## New constructs

None. This change intentionally reuses the existing `applyPersistedImplementationMutation` helper and `PersistedImplementationLink` / `MaterializedImplementationLink` types without introducing new files, classes, or ports.

## Data models & Contracts

### `PersistedImplementationLink` (existing, `packages/core/src/domain/services/spec-optimization.ts`)

```typescript
export interface PersistedImplementationLink {
  readonly file: string
  readonly symbols?: readonly string[]
}
```

Invariants enforced on `spec-lock.json.implementation`:

- `file` is a forward-slash-normalized canonical `workspace:path` string relative to the target workspace's `codeRoot`.
- At most one entry exists per canonical `file` identity.
- When `symbols` is absent (`undefined`), the entry is a file-level link.
- When `symbols` is present, it is a non-empty array of unique symbol names in insertion order.
- Under `exactOptionalPropertyTypes: true`, `symbols` MUST be omitted (never set to `undefined` or `[]`) for file-level links.

### `PersistedImplementationMutationInput` (existing, `apply-persisted-implementation-mutation.ts`)

```typescript
export interface PersistedImplementationMutationInput {
  readonly action: 'add' | 'remove'
  readonly file: string
  readonly symbols?: readonly string[]
}
```

### Merge Semantics Contract (`action: 'add'`)

| Existing persisted entry              | Incoming materialized entry            | Resulting entry                                                                        |
| ------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------- |
| Absent                                | `{ file: A }`                          | Appends `{ file: A }`                                                                  |
| Absent                                | `{ file: A, symbols: ["Foo", "Foo"] }` | Appends `{ file: A, symbols: ["Foo"] }`                                                |
| `{ file: A, symbols: ["Foo"] }`       | _(no incoming entry for `A`)_          | Preserves `{ file: A, symbols: ["Foo"] }` in original position                         |
| `{ file: A, symbols: ["Foo"] }`       | `{ file: A, symbols: ["Bar"] }`        | Replaces in-place with `{ file: A, symbols: ["Foo", "Bar"] }`                          |
| `{ file: A, symbols: ["Foo"] }`       | `{ file: A, symbols: ["Foo", "Bar"] }` | Replaces in-place with `{ file: A, symbols: ["Foo", "Bar"] }`                          |
| `{ file: A, symbols: ["Foo"] }`       | `{ file: A }` _(file-level)_           | Preserves `{ file: A, symbols: ["Foo"] }` in-place (no symbol stripping, no duplicate) |
| `{ file: A }` _(file-level)_          | `{ file: A, symbols: ["Foo"] }`        | Refines in-place to `{ file: A, symbols: ["Foo"] }`                                    |
| `{ file: A }` _(file-level)_          | `{ file: A }` _(file-level)_           | Preserves `{ file: A }` in-place (idempotent)                                          |
| `[fileA, fileB]`                      | `[]` _(spec/docs-only change)_         | Preserves `[fileA, fileB]` unchanged                                                   |
| `persistedState === null` (lock-less) | `[]`                                   | `[]`                                                                                   |

## Approach & Execution flow

### Step 1: Deduplicate during `ArchiveChange._materializeImplementationLinks`

1. Initialize `bySpecId = new Map<string, readonly PersistedImplementationLink[]>()`.
2. Iterate `for (const link of change.implementationLinks)`:
   a. Parse `{ workspace } = parseSpecId(link.specId)`.
   b. Resolve `ws = workspaceMap.get(workspace)`; if `undefined`, throw `ArchiveImplementationStateError`.
   c. Compute `rawAbsolute = path.resolve(this._projectRoot, link.file)` and `relativeToCodeRoot = toPortableRelativePath(ws.codeRoot, rawAbsolute)`; if `null`, throw `ArchiveImplementationStateError`.
   d. Build canonical file identity `canonicalFile = `${workspace}:${relativeToCodeRoot}``.
e. Read `current = bySpecId.get(link.specId) ?? []`.
f. Compute `next = applyPersistedImplementationMutation(current, { action: 'add', file: canonicalFile, ...(link.symbols !== undefined && link.symbols.length > 0 ? { symbols: link.symbols } : {}) })`.
g. Store `bySpecId.set(link.specId, next)`.
3. Return `bySpecId`.

### Step 2: Merge additively in `ArchiveChange._prepareSpecPublicationPreflight`

1. Read existing persisted state via `const persistedState = await args.publication.specRepo.readPersistedState(args.publication.spec)` (already present at line 836 — never read `spec-lock.json` directly from disk).
2. Keep `persistedImplementation` mapped from `persistedState?.implementation` (lines 839–843).
3. When `sidecarActive` is `true`:
   a. Initialize `baseImplementation: readonly PersistedImplementationLink[] = persistedState?.implementation ?? []`.
   b. Retrieve `implementationLinks = args.implementationBySpecId.get(args.publication.specId) ?? []`.
   c. Fold sequentially:
   ```typescript
   const publicationPersistedImplementation = sidecarActive
     ? implementationLinks.reduce<readonly PersistedImplementationLink[]>(
         (acc, entry) =>
           applyPersistedImplementationMutation(acc, {
             action: 'add',
             file: entry.file,
             ...(entry.symbols !== undefined ? { symbols: entry.symbols } : {}),
           }),
         baseImplementation,
       )
     : undefined
   ```
   d. Note: when `implementationLinks` is empty (`[]`), `reduce` returns `baseImplementation` (cloned defensively if needed, e.g., `baseImplementation.map(...)` so `publicationPersistedState` never aliases `persistedState.implementation`).
4. Pass `publicationPersistedImplementation` into `applyPersistedSpecStatePatch(base, patch, { specId: args.publication.specId })` (lines 881–900).
5. Commit phase (lines 458–465) publishes atomically through `publication.specRepo.publish(publication.spec, { artifacts, persistedState })` (never `writePersistedState` or direct `fs`).

### Step 3: Deduplicate fresh-insert symbols in `applyPersistedImplementationMutation`

In `applyPersistedImplementationMutation`:

```typescript
if (existing === undefined) {
  const uniqueSymbols =
    input.symbols !== undefined && input.symbols.length > 0
      ? [...new Set(input.symbols)]
      : undefined
  return [
    ...current,
    {
      file: input.file,
      ...(uniqueSymbols !== undefined ? { symbols: uniqueSymbols } : {}),
    },
  ]
}
```

### Step 4: Operational recovery of historically dropped links (non-code task)

After the code fix is built and tests pass, recover the verified historical links dropped on `main` **without adding any of those 144 specs to `change.specIds`**:

1. Use the verified, relevance-filtered recovery inventory (144 specs, 709 links — excluding 33 deleted files, 126 obsolete symbols, and 136 generic/incidental entries).
2. For each `(specId, file, symbols)` entry:
   - Convert canonical `workspace:path` to workspace-relative path (or pass the canonical `workspace:path` directly — note `UpdatePersistedSpecImplementation` accepts both `workspace:path` and codeRoot-relative paths, validating workspace confinement).
   - Run:
     ```bash
     node packages/cli/dist/index.js specs implementation add <specId> --file <file> [--symbol <sym1> --symbol <sym2> ...]
     ```
   - This routes exclusively through `UpdatePersistedSpecImplementation` → `applyPersistedImplementationMutation` → `applyPersistedSpecStatePatch` → `SpecRepository.writePersistedState` (preserving `schema`, `dependsOn`, `optimizations`, and optimistic concurrency checks).
3. If any single link fails validation (e.g., an edge-case symbol mismatch or boundary issue), log it, inspect, and skip only if truly invalid — never edit `spec-lock.json` by hand.
4. Run `node packages/cli/dist/index.js specs validate --format text` (or verify via `git diff --stat specs/`) to confirm all updated `spec-lock.json` files remain structurally valid.

## Error handling & Edge cases

- **Unknown workspace in `link.specId`:** `_materializeImplementationLinks` throws `ArchiveImplementationStateError` (unchanged).
- **Raw file outside target workspace `codeRoot`:** `toPortableRelativePath` returns `null` → throws `ArchiveImplementationStateError` (unchanged).
- **Empty `symbols: []` on an incoming link:** Treated as file-level (`symbols` omitted); never writes `"symbols": []` to `spec-lock.json` (which would violate `spec-lock` schema non-empty constraint).
- **Duplicate symbols in a single incoming link (`["Foo", "Foo"]`):** Deduplicated to `["Foo"]` via `new Set`.
- **Duplicate raw paths in the same change (`./packages/core/src/a.ts` and `packages/core/src/a.ts`):** Both normalize to `core:src/a.ts` via `path.resolve` + `toPortableRelativePath` and fold into a single entry.
- **Lock-less spec (`persistedState === null`):** `baseImplementation` defaults to `[]`; incoming links materialize cleanly, or `[]` if none.
- **Spec/docs-only change (`implementationLinks` empty for spec):** `baseImplementation` is preserved verbatim (defensively copied).
- **Out-of-scope spec with `allowOutOfScope: true`:** Flows through `_prepareSpecPublicationPreflight`, reads its own `persistedState`, and merges incoming links additively onto its existing `implementation` array.
- **Immutability / aliasing:** Defensive cloning ensures mutating or publishing `publicationPersistedState` never mutates `persistedState.implementation` in-place.
- **Global constraints compliance (`default:_global/*`):**
  - `default:_global/architecture`: All persisted-state reads/writes stay behind `SpecRepository`; no `fs` I/O in domain or application; no circular imports.
  - `default:_global/conventions`: Strict TypeScript (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), ESM `.js` imports, named exports, no `any`, explicit return types, full JSDoc.
  - `default:_global/cross-platform`: `path.resolve` + `toPortableRelativePath` ensures forward-slash canonical IDs across macOS/Linux/Windows.
  - `default:_global/testing`: Vitest `.spec.ts` under mirrored `test/`, Given/When/Then, complete mocked ports, zero real filesystem I/O in unit tests.

## Key decisions

- **Reuse `applyPersistedImplementationMutation` as the single merge engine:** Guarantees 100% behavioral parity between `ArchiveChange` and `UpdatePersistedSpecImplementation` (symbol union, deduplication, file-level vs symbol-level precedence) and makes Phase 2 (`change-deferred-implementation-removals`) a clean prepend of `action: 'remove'` before Phase 1's `action: 'add'` fold.
  - _Alternative rejected:_ Preloading `spec-lock.json.implementation` into `Change` during `CreateChange`/`EditChange` (Snapshot model). Rejected due to lost updates under concurrent/overlapping changes, inability to cover out-of-scope specs, and polluting `changes implementation review` with untouched historical files.
  - _Alternative rejected:_ Mutating `applyPersistedSpecStatePatch` to merge `implementation` arrays internally. Rejected because `UpdatePersistedSpecImplementation` needs `applyPersistedSpecStatePatch` to accept a fully computed replacement array (e.g. after `remove` mutations).
- **Deduplicate both in `_materializeImplementationLinks` and during preflight merge:** Calling `applyPersistedImplementationMutation` in `_materializeImplementationLinks` ensures the intermediate `Map<string, readonly MaterializedImplementationLink[]>` itself obeys the canonical uniqueness invariant, and folding it onto `baseImplementation` in `_prepareSpecPublicationPreflight` merges cleanly against persisted state.
- **Recover historical links via `specd specs implementation add` rather than direct JSON edits:** Preserves the mandatory `SpecRepository` boundary, validates file existence and workspace confinement for every restored link, and keeps `schema`, `dependsOn`, and `optimizations` untouched.

## Trade-offs

- **No in-change removal of historical persisted links in Phase 1** → Mitigated by keeping `specd specs implementation remove` available for immediate explicit removals, while Phase 2 (`change-deferred-implementation-removals`) adds deferred in-change removals.
- **Operational recovery touches up to 144 `spec-lock.json` files in git diff** → Mitigated by applying the two-tier relevance filter (excluding 33 deleted files, 126 obsolete symbols, and 136 generic/incidental links) and keeping recovery in a separate commit (`Refs #67`) from the core bugfix commit so code review stays focused.

## Spec impact

Traced via `specd graph impact --spec core:archive-change --direction dependents` (9 direct, 30 indirect, 82 transitive dependents) and `specd graph impact --spec core:spec-lock --direction dependents` (8 direct, 43 indirect, 91 transitive dependents):

- **Direct dependents of `core:archive-change` & `core:spec-lock`** (including `cli:change-archive`, `core:update-persisted-spec-implementation`, `core:spec-repository-port`, `core:generate-metadata`, `core:regenerate-spec-metadata`, `core:spec-metadata`, `core:initialize-persisted-spec-state`):
  - **Assessment:** All downstream specs remain 100% valid without modification. The change strengthens `spec-lock.json` preservation and canonical uniqueness without altering the JSON schema, `SpecRepository` port contract, metadata projection rules, or CLI archive interface.

## Dependency map

```mermaid
graph LR
  ArchiveChange["_prepareSpecPublicationPreflight / _materializeImplementationLinks"] -. calls .-> ApplyMut["applyPersistedImplementationMutation"]
  UpdateImpl["UpdatePersistedSpecImplementation"] -. calls .-> ApplyMut
  ArchiveChange -. calls .-> ApplyPatch["applyPersistedSpecStatePatch"]
  ArchiveChange -. reads/publishes .-> SpecRepo["SpecRepository (readPersistedState / publish)"]
  SpecArchive["core:archive-change"] -. depends on .-> SpecLock["core:spec-lock"]
```

```
┌──────────────────────────────────────────────┐
│ ArchiveChange                                │
│  ├─ _materializeImplementationLinks()        │──▶ applyPersistedImplementationMutation() [HIGH]
│  └─ _prepareSpecPublicationPreflight()       │       ▲
│       ├─ specRepo.readPersistedState()       │       │ (also called by)
│       ├─ applyPersistedImplementationMutation│   UpdatePersistedSpecImplementation
│       ├─ applyPersistedSpecStatePatch()      │
│       └─ specRepo.publish({ persistedState })│
└──────────────────────────────────────────────┘
```

## Migration / Rollback

- **Data migration (historical link recovery):** Additive only via `specd specs implementation add` across the 144 affected specs (709 links). Fully reversible via `git checkout -- specs/` or `specd specs implementation remove`.
- **Code rollback:** Reverting the Phase 1 code commit restores prior behavior with zero schema or storage format migration required.

## Testing

### Automated tests

1. **`packages/core/test/application/use-cases/archive-change.spec.ts`** (unit tests, mocked `SpecRepository` with `readPersistedState` returning an existing `PersistedSpecStateSnapshot`, asserting the `persistedState.implementation` passed to `specRepo.publish`):
   - _Same file with new symbols:_ persisted `{ file: 'core:src/a.ts', symbols: ['Foo'] }` + change link `packages/core/src/a.ts` with `['Bar']` → published `[{ file: 'core:src/a.ts', symbols: ['Foo', 'Bar'] }]`. (Covers `core:archive-change` & `core:spec-lock` additive symbol merge scenarios.)
   - _Other files of the same spec:_ persisted `[core:src/a.ts, core:src/b.ts]` + change link `packages/core/src/c.ts` → published `[core:src/a.ts, core:src/b.ts, core:src/c.ts]` preserving order. (Covers new-file preservation scenarios.)
   - _Spec/docs-only change (no new links):_ persisted `[core:src/a.ts, core:src/b.ts]` + empty `implementationLinks` → published `[core:src/a.ts, core:src/b.ts]` unchanged. (Covers spec-only preservation scenarios.)
   - _Out-of-scope spec with `allowOutOfScope: true`:_ out-of-scope spec has persisted `{ file: 'default:src/existing.ts', symbols: ['OldSym'] }` + change links `src/new.ts` → published out-of-scope lock contains both entries. (Covers out-of-scope additive merge scenario.)
   - _Duplicate raw paths in the same change:_ `./packages/core/src/a.ts` (`['Foo']`) and `packages/core/src/a.ts` (`['Bar', 'Foo']`) → published single entry `{ file: 'core:src/a.ts', symbols: ['Foo', 'Bar'] }`. (Covers canonical deduplication scenarios.)
   - _File-level vs symbol-level precedence:_ persisted `{ file: 'core:src/sym.ts', symbols: ['Existing'] }` + incoming file-level `packages/core/src/sym.ts` keeps `symbols: ['Existing']`; persisted `{ file: 'core:src/file.ts' }` + incoming `packages/core/src/file.ts` (`['Refined']`) refines to `symbols: ['Refined']`. (Covers precedence scenarios in both specs.)
   - _Lock-less spec (`readPersistedState` returns `null`):_ empty links → `[]`; incoming links → materialized links.
2. **`packages/core/test/application/use-cases/_shared/apply-persisted-implementation-mutation.spec.ts`**:
   - Adding a new file entry with duplicate symbols `['Foo', 'Bar', 'Foo']` returns `[{ file, symbols: ['Foo', 'Bar'] }]`.

### Verification commands

```bash
pnpm --filter @specd/core test -- test/application/use-cases/archive-change.spec.ts test/application/use-cases/_shared/apply-persisted-implementation-mutation.spec.ts
pnpm build
pnpm typecheck
pnpm --filter @specd/core test
pnpm lint
```

### Manual / E2E verification (including operational recovery)

1. Run the recovery script invoking `node packages/cli/dist/index.js specs implementation add <specId> --file <path> [--symbol ...]` for the verified 144-spec inventory.
2. Inspect `git diff specs/core/archive-change/spec-lock.json specs/core/spec-lock/spec-lock.json` to confirm recovered links appear cleanly while `schema`, `dependsOn`, and `optimizations` remain untouched.
3. Run `node packages/cli/dist/index.js specs validate --format text` to confirm all specs and lock files remain valid.
