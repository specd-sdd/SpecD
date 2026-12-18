# Tasks: archive-merge-persisted-implementation

## 1. Shared persisted implementation mutation helper

- [x] 1.1 Deduplicate symbols on initial insert in `applyPersistedImplementationMutation`
      `packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts`:
      `applyPersistedImplementationMutation` — deduplicate `input.symbols` when `action === 'add'` and `existing === undefined`
      Approach: compute `const uniqueSymbols = input.symbols !== undefined && input.symbols.length > 0 ? [...new Set(input.symbols)] : undefined` and omit `symbols` when `undefined` (respecting `exactOptionalPropertyTypes`), matching the existing `Set`-based deduplication on update
      (Req: `core:spec-lock` — Archived implementation links)

## 2. ArchiveChange canonical deduplication and additive merge

- [x] 2.1 Deduplicate and merge raw paths by canonical `workspace:path` in `_materializeImplementationLinks`
      `packages/core/src/application/use-cases/archive-change.ts`:
      `ArchiveChange._materializeImplementationLinks` — fold each normalized `{ file: "${workspace}:${relativeToCodeRoot}", symbols? }` entry per `specId` through `applyPersistedImplementationMutation(current, { action: 'add', ... })` instead of calling `existing.push(entry)`
      Approach: import `applyPersistedImplementationMutation` from `./_shared/apply-persisted-implementation-mutation.js`; store `readonly PersistedImplementationLink[]` per `specId` in `bySpecId` so multiple raw paths normalizing to the same canonical `workspace:path` collapse into one entry with deduplicated symbols in insertion order
      (Req: `core:archive-change` — Implementation materialization into spec-lock; `core:spec-lock` — Archive-time materialization)
- [x] 2.2 Merge materialized links additively onto existing persisted `implementation` in `_prepareSpecPublicationPreflight`
      `packages/core/src/application/use-cases/archive-change.ts`:
      `ArchiveChange._prepareSpecPublicationPreflight` — build `publicationPersistedImplementation` by folding `implementationLinks` additively onto `persistedState?.implementation ?? []` instead of replacing it
      Approach: start from a defensive copy of `persistedState?.implementation ?? []` (already loaded via `specRepo.readPersistedState(spec)` — never read `spec-lock.json` directly from disk), reduce each entry in `args.implementationBySpecId.get(args.publication.specId) ?? []` through `applyPersistedImplementationMutation(acc, { action: 'add', file: entry.file, ...(entry.symbols !== undefined ? { symbols: entry.symbols } : {}) })`, pass the result to `applyPersistedSpecStatePatch`, and publish atomically via `specRepo.publish(spec, { artifacts, persistedState })`
      (Req: `core:archive-change` — spec-lock sidecar persistence, Implementation materialization into spec-lock; `core:spec-lock` — Archive-time materialization)

## 3. Automated unit tests

- [x] 3.1 Add fresh-insert symbol deduplication unit test
      `packages/core/test/application/use-cases/_shared/apply-persisted-implementation-mutation.spec.ts`:
      `applyPersistedImplementationMutation` — verify duplicate symbols in `input.symbols` (e.g. `['Foo', 'Bar', 'Foo']`) are deduplicated to `['Foo', 'Bar']` in insertion order when inserting a new file entry
      Approach: invoke `applyPersistedImplementationMutation([], { action: 'add', file: 'core:src/a.ts', symbols: ['Foo', 'Bar', 'Foo'] })` and assert exact deep equality
      (Req: `core:spec-lock` — Archived implementation links)
- [x] 3.2 Add unit tests for additive symbol merge and existing-file preservation on archive
      `packages/core/test/application/use-cases/archive-change.spec.ts`:
      new `describe` block for additive persisted implementation merge — test (a) same file with new symbols (`['Foo']` + `['Bar']` → `['Foo', 'Bar']`) and (b) linking `fileC` against persisted `[fileA, fileB]` preserves `[fileA, fileB]` in order and appends `fileC`
      Approach: mock `SpecRepository.readPersistedState` returning a `PersistedSpecStateSnapshot` with existing `implementation` links and assert `persistedState.implementation` passed to `SpecRepository.publish`
      (Req: `core:archive-change` — Implementation materialization into spec-lock; `core:spec-lock` — Archive-time materialization)
- [x] 3.3 Add unit tests for spec-only changes (no new links) and lock-less specs
      `packages/core/test/application/use-cases/archive-change.spec.ts`:
      additive persisted implementation merge suite — test (a) archiving a spec with persisted `[fileA, fileB]` and zero `implementationLinks` preserves `[fileA, fileB]` unchanged, and (b) archiving a lock-less spec (`readPersistedState` returns `null`) with zero links publishes `[]`
      Approach: configure mocked `SpecRepository.readPersistedState` accordingly and assert `specRepo.publish` receives the expected `persistedState.implementation`
      (Req: `core:archive-change` — spec-lock sidecar persistence; `core:spec-lock` — Archive-time materialization)
- [x] 3.4 Add unit test for `--allow-out-of-scope` additive merge
      `packages/core/test/application/use-cases/archive-change.spec.ts`:
      additive persisted implementation merge suite — verify an out-of-scope spec with existing persisted `{ file: 'default:src/existing.ts', symbols: ['OldSym'] }` merges an incoming link `src/new.ts` additively when `allowOutOfScope: true`
      Approach: mock `readPersistedState` for the out-of-scope spec and assert `specRepo.publish` receives both `default:src/existing.ts` (with `['OldSym']`) and `default:src/new.ts`
      (Req: `core:archive-change` — spec-lock sidecar persistence, Implementation materialization into spec-lock)
- [x] 3.5 Add unit test for duplicate raw paths normalizing to the same canonical `workspace:path`
      `packages/core/test/application/use-cases/archive-change.spec.ts`:
      additive persisted implementation merge suite — verify `./packages/core/src/a.ts` (`['Foo']`) and `packages/core/src/a.ts` (`['Bar', 'Foo']`) in the same change collapse into a single `{ file: 'core:src/a.ts', symbols: ['Foo', 'Bar'] }` entry
      Approach: add both raw links to the archivable `Change` fixture and assert `specRepo.publish` receives a single deduplicated entry
      (Req: `core:archive-change` — Implementation materialization into spec-lock; `core:spec-lock` — Archived implementation links)
- [x] 3.6 Add unit tests for file-level vs symbol-level merge precedence
      `packages/core/test/application/use-cases/archive-change.spec.ts`:
      additive persisted implementation merge suite — verify (a) persisted symbol-level `{ file: 'core:src/sym.ts', symbols: ['Existing'] }` + incoming file-level link retains `symbols: ['Existing']` without duplicating, and (b) persisted file-level `{ file: 'core:src/file.ts' }` + incoming symbol-level `['Refined']` refines to `symbols: ['Refined']`
      Approach: configure mocked `readPersistedState` with both entries, confirm corresponding links on the change, and assert exact `persistedState.implementation` passed to `specRepo.publish`
      (Req: `core:archive-change` — Implementation materialization into spec-lock; `core:spec-lock` — Archive-time materialization)

## 4. Build, typecheck, test, and lint verification

- [x] 4.1 Build, typecheck, test, and lint the workspace
      `packages/core`: verify all changes compile cleanly under strict TypeScript and pass tests and ESLint
      Approach: run `pnpm build`, `pnpm typecheck`, `pnpm --filter @specd/core test`, and `pnpm lint`; ensure zero errors or warnings introduced, and reference `Refs #67` in commit footers (never `Closes #67`)

## 5. Operational recovery of historically dropped `spec-lock.json` links

- [x] 5.1 Restore verified historical implementation links via `specd specs implementation add`
      `specs/**/spec-lock.json` (outside `change.specIds`, via CLI only) — re-add the verified, relevance-filtered historical implementation links (144 specs, 709 links documented in `proposal.md`) that were dropped by prior archive commits on `main`
      Approach: after `pnpm build`, iterate through the verified 144-spec recovery inventory and invoke `node packages/cli/dist/index.js specs implementation add <specId> --file <file> [--symbol <sym>...]` for each entry (delegating to `UpdatePersistedSpecImplementation` → `SpecRepository.writePersistedState`); never edit `spec-lock.json` directly on disk and never add those 144 specs to `change.specIds`; log and inspect any single entry rejected by confinement/existence checks
- [x] 5.2 Validate all updated `spec-lock.json` files and verify diff cleanliness
      `specs/**/spec-lock.json` — confirm structural validity and intact `schema`, `dependsOn`, and `optimizations` across all updated locks
      Approach: run `node packages/cli/dist/index.js specs validate --format text` and inspect `git diff specs/core/archive-change/spec-lock.json specs/core/spec-lock/spec-lock.json` plus `git diff --stat specs/`
