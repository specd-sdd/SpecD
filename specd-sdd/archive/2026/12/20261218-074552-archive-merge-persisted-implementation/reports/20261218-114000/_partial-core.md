# Partial Compliance Audit — `core` (`archive-merge-persisted-implementation`)

## Scope

- `core:archive-change` (merged via `spec-preview`)
- `core:spec-lock` (merged via `spec-preview`)
- Cross-checked against direct dependencies (`core:update-persisted-spec-implementation`, `core:spec-repository-port`) and global specs (`default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/eslint`).

## `core:archive-change`

### Requirements Summary (Changed Requirements)

- `spec-lock sidecar persistence`: Preflight reads `persistedState` via `SpecRepository.readPersistedState`, folds materialized links additively onto `persistedState.implementation` (or `[]` when lock-less) using shared `UpdatePersistedSpecImplementation` add/merge semantics, passes the merged list to `applyPersistedSpecStatePatch`, and publishes atomically via `SpecRepository.publish`. Applies identically to `--allow-out-of-scope` specs.
- `Implementation materialization into spec-lock`: Normalizes raw paths to canonical `workspace:path`, deduplicates/merges multiple raw paths normalizing to the same canonical `file`, merges additively onto existing persisted links, preserves untouched files in order, preserves persisted links on spec-only changes, unions/deduplicates `symbols` in insertion order, and preserves file-level vs symbol-level precedence.

### Implementation Status

- `packages/core/src/application/use-cases/archive-change.ts` (`_materializeImplementationLinks`, `_prepareSpecPublicationPreflight`): **Compliant** for all requirements introduced/modified by this change.
- `packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts`: **Compliant** (fresh-insert symbol deduplication via `new Set`, order-preserving symbol union, file-level vs symbol-level precedence).

### Discrepancies

- **New / introduced by this change:** None (`0`).
- **Pre-existing / out-of-scope observations (already documented in `proposal.md`):**
  1. `graph.excludePaths` filtering during `_materializeImplementationLinks`: `core:archive-change` states excluded paths are ignored, while `archive-change.ts` L1180–1188 carries a pre-existing TODO noting `graph.excludePaths` is not yet wired into `_materializeImplementationLinks`. (Either code needs `graph.excludePaths` wired in a separate change, or spec should note deferral.)
  2. `SpecRepository.publish()` `expectedRevision`: `core:archive-change` step 6 mentions `expectedRevision` passed to `publish()`, while `SpecPublication` in `spec-repository.ts` currently accepts `{ artifacts, persistedState }`. (Pre-existing spec/port drift, explicitly out of scope for Phase 1.)

### Test Coverage

- `packages/core/test/application/use-cases/archive-change.spec.ts` (`70/70` tests passing, including 7 new tests covering all 5 data-loss/duplication cases, file-level vs symbol-level precedence, `--allow-out-of-scope`, and lock-less specs).
- **Missing tests for this change:** None.

## `core:spec-lock`

### Requirements Summary (Changed Requirements)

- `Archived implementation links`: At most one entry per canonical `workspace:path`; `symbols`, when present, is a non-empty array of unique symbol names.
- `Archive-time materialization`: Additive merge onto existing persisted `implementation`, canonical `workspace:path` deduplication, preservation on empty incoming links, `--allow-out-of-scope` parity, and file-level vs symbol-level precedence matching `UpdatePersistedSpecImplementation`.

### Implementation Status

- `packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts` and `packages/core/src/application/use-cases/archive-change.ts`: **Compliant**.
- Historical recovery of 708 verified links across 144 `spec-lock.json` files executed exclusively through `specd specs implementation add` (`UpdatePersistedSpecImplementation` → `SpecRepository.writePersistedState`); `specs validate --all` reported zero `spec-lock.json` errors across all 300 specs.

### Discrepancies

- **New / introduced by this change:** None (`0`).
- **Pre-existing / out-of-scope observations:** Same pre-existing `graph.excludePaths` TODO in `_materializeImplementationLinks` noted above.

### Test Coverage

- `packages/core/test/application/use-cases/_shared/apply-persisted-implementation-mutation.spec.ts` (`5/5` passing, including fresh-insert symbol deduplication).
- `packages/core/test/application/use-cases/archive-change.spec.ts` (`70/70` passing).
- **Missing tests for this change:** None.

## Global & Dependency Consistency

- `default:_global/architecture`: **Pass** — persisted state read/written strictly via `SpecRepository`; zero direct `fs` access; `applyPersistedSpecStatePatch` stays pure.
- `default:_global/conventions`: **Pass** — strict TS (`exactOptionalPropertyTypes`), ESM `.js` imports, named exports, no `any`; `pnpm typecheck` and `pnpm lint` exit 0.
- `default:_global/cross-platform`: **Pass** — `path.resolve` + `toPortableRelativePath` produces forward-slash canonical `workspace:path`.
- `default:_global/testing`: **Pass** — Vitest `.spec.ts` under mirrored `test/`, mocked `SpecRepository`, full 13-package `pnpm test` passes (25/25 tasks).

## Summary Counts

- Specs audited: 2 (`core:archive-change`, `core:spec-lock`)
- Change-scoped discrepancies: 0
- Pre-existing out-of-scope observations: 2
- Missing tests for change requirements: 0
