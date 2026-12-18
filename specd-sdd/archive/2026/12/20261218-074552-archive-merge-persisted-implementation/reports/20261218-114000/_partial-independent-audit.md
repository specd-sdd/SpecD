# Independent Compliance & Verification Audit — `archive-merge-persisted-implementation`

**Verdict:** **PASS** (0 change-scoped compliance or verification blockers)
**Change-scoped findings:** 0 blocking, 2 minor/informational observations
**Pre-existing out-of-scope findings:** 2 documented below

---

## 1. Requirement-to-Implementation Compliance (`core:archive-change` & `core:spec-lock`)

All new and modified requirements introduced by this change's deltas match the implementation in `packages/core/src/application/use-cases/archive-change.ts` and `packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts`.

| Spec & Requirement                                                                                                                                                                                                                           | Code Location                                                                                                                                                                                                                    | Status   | Notes                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core:archive-change` — `spec-lock sidecar persistence` (atomic `publish()`, no separate `writePersistedState()`, additive fold from `persistedState.implementation ?? []`, `applyPersistedSpecStatePatch`)                                  | `packages/core/src/application/use-cases/archive-change.ts` (`_prepareSpecPublicationPreflight`, lines 837–912)                                                                                                                  | **PASS** | Deep-clones `persistedImplementation` into `baseImplementation`, folds materialized links with `applyPersistedImplementationMutation(..., { action: 'add', ... })`, patches via `applyPersistedSpecStatePatch`, publishes atomically via `specRepo.publish()`.                                    |
| `core:archive-change` — `Implementation materialization into spec-lock` (canonical `workspace:path` deduplication, additive merge, order preservation, empty-links preservation, file-level vs symbol-level precedence, out-of-scope parity) | `packages/core/src/application/use-cases/archive-change.ts` (`_materializeImplementationLinks`, lines 1166–1213; `_prepareSpecPublicationPreflight`, lines 874–890) & `apply-persisted-implementation-mutation.ts` (lines 17–55) | **PASS** | `_materializeImplementationLinks` folds each normalized `${workspace}:${relativeToCodeRoot}` through `applyPersistedImplementationMutation`; `_prepareSpecPublicationPreflight` folds the per-spec list onto `baseImplementation`. Out-of-scope specs flow through the exact same preflight path. |
| `core:spec-lock` — `Archived implementation links` (unique canonical `file` identity, non-empty unique `symbols` array in insertion order, `symbols` omitted for file-level links)                                                           | `apply-persisted-implementation-mutation.ts` (lines 21–55), `archive-change.ts` (lines 874–890, 1201–1209)                                                                                                                       | **PASS** | Fresh-insert path now deduplicates `input.symbols` via `[...new Set(input.symbols)]` while preserving insertion order, matching the update path. Empty `symbols: []` is never written (omitted under `exactOptionalPropertyTypes`).                                                               |
| `core:spec-lock` — `Archive-time materialization` (additive merge, deduplication, precedence parity with `UpdatePersistedSpecImplementation`)                                                                                                | `archive-change.ts` & `apply-persisted-implementation-mutation.ts`                                                                                                                                                               | **PASS** | Reusing `applyPersistedImplementationMutation` guarantees identical add/merge semantics across `ArchiveChange` and `UpdatePersistedSpecImplementation`.                                                                                                                                           |

---

## 2. Verification Scenario Coverage (`verify.md` vs Automated Tests)

Ran targeted Vitest suite:

- `pnpm --filter @specd/core exec vitest run test/application/use-cases/archive-change.spec.ts test/application/use-cases/_shared/apply-persisted-implementation-mutation.spec.ts` → **2 test files passed, 75/75 tests passed**.

Every new/modified scenario in both delta `verify.md` files has direct, non-trivial unit test coverage:

| Spec                  | Scenario                                                                               | Test Coverage                                                                                                                                                      | Status   |
| --------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `core:archive-change` | Same file with new symbols merges symbols additively                                   | `archive-change.spec.ts:3132` (`merges new symbols additively onto an existing persisted link for the same file`)                                                  | **PASS** |
| `core:archive-change` | New file link preserves previously persisted files in order                            | `archive-change.spec.ts:3155` (`preserves previously persisted files in order and appends newly linked files`)                                                     | **PASS** |
| `core:archive-change` | Spec-only change with no implementation links preserves existing persisted links       | `archive-change.spec.ts:3182` (`preserves existing persisted implementation links unchanged on spec-only changes with no links`) + `:3202` (lock-less spec → `[]`) | **PASS** |
| `core:archive-change` | Out-of-scope spec merges additively under allow-out-of-scope                           | `archive-change.spec.ts:3212` (`merges additively onto existing persisted links for out-of-scope specs when allowOutOfScope is true`)                              | **PASS** |
| `core:archive-change` | Duplicate raw paths normalizing to the same canonical file are deduplicated and merged | `archive-change.spec.ts:3244` (`deduplicates and merges duplicate raw paths normalizing to the same canonical workspace:path`)                                     | **PASS** |
| `core:archive-change` | File-level and symbol-level merge precedence matches persisted mutation rules          | `archive-change.spec.ts:3271` (`preserves file-level vs symbol-level merge precedence consistently with persisted mutation rules`)                                 | **PASS** |
| `core:spec-lock`      | Canonical file identity is unique with deduplicated symbols                            | `archive-change.spec.ts:3244` & `apply-persisted-implementation-mutation.spec.ts:15` (`deduplicates symbols on initial insert while preserving insertion order`)   | **PASS** |
| `core:spec-lock`      | Archive-time materialization merges additively onto existing persisted links           | `archive-change.spec.ts:3132`, `:3155`                                                                                                                             | **PASS** |
| `core:spec-lock`      | Archive with no incoming links preserves existing persisted links                      | `archive-change.spec.ts:3182`                                                                                                                                      | **PASS** |
| `core:spec-lock`      | File-level and symbol-level merge precedence is preserved on archive                   | `archive-change.spec.ts:3271`                                                                                                                                      | **PASS** |

Additionally, `packages/code-graph/test/infrastructure/tree-sitter/typescript-language-adapter.spec.ts` (lines 2008–2009) was appropriately updated from `expect(expectedCalls).toBe(72)` / `expect(extractedCalls).toBe(72)` to `expect(expectedCalls).toBeGreaterThanOrEqual(72)` / `expect(extractedCalls).toBe(expectedCalls)` because that corpus test reads `archive-change.spec.ts` directly and counts `uc.execute({ name:` calls (which increased when 7 new tests were added).

---

## 3. Edge Cases, Immutability, & Global Spec Compliance

- **Aliasing & immutability:** `baseImplementation` in `_prepareSpecPublicationPreflight` (lines 874–878) clones each entry and its `symbols` array (`[...entry.symbols]`) before folding; `applyPersistedImplementationMutation` returns new arrays/objects without mutating inputs. `persistedState.implementation` is never mutated or aliased.
- **Empty `symbols` handling (`exactOptionalPropertyTypes`):** Both `_materializeImplementationLinks` (`link.symbols !== undefined && link.symbols.length > 0`) and `applyPersistedImplementationMutation` (`input.symbols !== undefined && input.symbols.length > 0`) omit `symbols` rather than writing `symbols: []` or `symbols: undefined`.
- **Cross-platform paths (`default:_global/cross-platform`):** Production code uses `path.resolve(this._projectRoot, link.file)` and `toPortableRelativePath(ws.codeRoot, rawAbsolute)` (splitting on `path.sep` and joining with `/`), producing forward-slash canonical `workspace:path` entries on POSIX and Windows.
- **Architecture & conventions (`default:_global/architecture`, `default:_global/conventions`, `default:_global/testing`):** Persisted-state I/O remains behind `SpecRepository`, no direct `fs` calls in application/domain, strict TS with `.js` ESM imports, Vitest unit tests with typed mocks and no real filesystem I/O.

---

## 4. Operational Recovery Audit (`specs/**/spec-lock.json`)

Programmatic audit of all 144 modified `spec-lock.json` files (`git diff --stat specs/`: 144 files changed, 4567 insertions, 260 deletions) and all 300 `spec-lock.json` files in `specs/`:

- **Field preservation across all 144 modified lock files (`HEAD` vs working tree):**
  - `schema` changes: **0**
  - `dependsOn` changes: **0**
  - `optimizations` changes: **0**
  - Previously existing `implementation` files or symbols dropped: **0**
- **Structural invariants across all 300 `spec-lock.json` files:**
  - Duplicate canonical `file` entries: **0**
  - Duplicate `symbols` entries: **0**
  - Backslashes in `file` paths: **0**
  - Empty or non-array `symbols`: **0**
- **Spot-checked diffs:** `specs/core/archive-change/spec-lock.json`, `specs/core/spec-lock/spec-lock.json`, and `specs/_global/architecture/spec-lock.json` all show clean, additive recovery of verified spec-relevant links with zero unintended edits to other sections.

---

## 5. Minor / Informational & Pre-Existing Out-of-Scope Observations

### Change-Scoped Minor Observations (Non-Blocking)

1. **Hardcoded POSIX-looking fixture roots in `archive-change.spec.ts` (`makeCoreArchiveSetup`, lines 3117 & 3127):** Uses `'/project'` and `'/project/packages/core'` (matching pre-existing tests in the same file at lines 2928, 2958, 2999, 3035). Verified with `path.win32` that both resolve against the same drive so `path.relative` still produces `'src\\a.ts'`, though constructing roots with `path.resolve(...)` would more strictly align with `default:_global/testing`.
2. **Read-time deduplication invariant in `parseSpecLock` (`packages/core/src/domain/services/parse-spec-lock.ts`):** All writers now enforce unique `file` and unique `symbols`, and all 300 existing `spec-lock.json` files have 0 duplicates. `parseSpecLock` itself does not reject duplicate `file` entries or duplicate `symbols` if a lock file were ever hand-corrupted; if a legacy lock had duplicate `file` entries, `applyPersistedImplementationMutation`'s `.map()` would update both rather than collapsing them. Low risk given writer enforcement and clean repo state; optional hardening for a future change.

### Pre-Existing Out-of-Scope Discrepancies (Not Introduced by This Change)

1. **`graph.excludePaths` filtering not implemented in `ArchiveChange._materializeImplementationLinks` (lines 1191–1199):** Both `core:archive-change` and `core:spec-lock` contain a pre-existing requirement/scenario stating that links matching `graph.excludePaths` are ignored during archive-time materialization, while `_materializeImplementationLinks` has a pre-existing TODO comment noting the exclusion check is currently skipped. Unchanged by this change.
2. **5 pre-existing `specs validate --all` failures:** `core:project-metadata`, `core:repository-port`, `core:template-variables`, `core:vcs-actor-resolver`, and `guide:guide-model` fail pre-existing `verify.md` list-item formatting rules (`^WHEN\b`). Zero `spec-lock.json` validation errors across all 300 specs.
