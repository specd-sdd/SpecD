# Tasks: change-deferred-implementation-removals

## 1. Core domain (`Change` entity)

- [x] 1.1 Define `RemovedImplementationLink` interface and extend `ChangeProps`
      `packages/core/src/domain/entities/change.ts`: `RemovedImplementationLink`, `ChangeProps` — add `RemovedImplementationLink` (`specId`, `file`, optional `symbols`) and optional `removedImplementationLinks?: readonly RemovedImplementationLink[]` on `ChangeProps`
      Approach: declare readonly interface with full JSDoc; initialize `_removedImplementationLinks: Map<string, RemovedImplementationLink>` in `Change` constructor via `addRemovedImplementationLink` for each provided entry
      (Req: `core:change` — Implementation tracking state, Deferred implementation link removals)
- [x] 1.2 Add `removedImplementationLinks` getter, `addRemovedImplementationLink`, and `clearRemovedImplementationLink` on `Change`
      `packages/core/src/domain/entities/change.ts`: `Change` — expose getter returning defensive clones, validate non-empty `specId`/`file`/optional non-empty `symbols` via `_assertRemovedImplementationLink` (throwing `InvalidChangeError`), enforce whole-file subsumption and symbol deduplication
      Approach: whole-file removal replaces narrower symbol-level removal and deletes matching `(specId, file)` from `_implementationLinks`; symbol-level removal is a no-op under existing whole-file removal and otherwise unions deduplicated symbols; `clearRemovedImplementationLink` removes whole entry or prunes matching symbols from symbol-level entry without touching `_implementationLinks`
      (Req: `core:change` — Deferred implementation link removals)
- [x] 1.3 Update `Change.addImplementationLink` to cancel or prune matching deferred removals
      `packages/core/src/domain/entities/change.ts`: `Change.addImplementationLink` — maintain cross-collection invariant when re-adding links
      Approach: when `link.fileLinkExplicit` is `true`, delete any pending deferred removal for `(specId, file)`; when `fileLinkExplicit` is `false` and the pending removal is symbol-level, prune matching symbols (deleting the entry if empty); preserve a pending whole-file deferred removal when adding symbol-level links so archive-time ordering replaces old persisted symbols
      (Req: `core:change` — Deferred implementation link removals)
- [x] 1.4 Re-export `RemovedImplementationLink` from `@specd/core` domain barrel
      `packages/core/src/domain/index.ts`: barrel exports — export `type RemovedImplementationLink` alongside `type ImplementationLink`
      Approach: add `type RemovedImplementationLink` to the existing `./entities/change.js` export list
      (Req: `core:change` — Deferred implementation link removals)

## 2. Core infrastructure (`FsChangeRepository` manifest)

- [x] 2.1 Add optional `removedImplementationLinks` to manifest Zod schema and hydration/serialization
      `packages/core/src/infrastructure/fs/change-repository.ts`: `manifestSchema`, manifest hydration, manifest serialization — support backward-compatible `removedImplementationLinks`
      Approach: add `manifestRemovedImplementationLinkSchema` (`specId: min(1)`, `file: min(1)`, `symbols: array(min(1)).min(1).optional()`) as optional field on `manifestSchema`; default missing field to `[]` when hydrating `Change`; serialize `removedImplementationLinks` when persisting the manifest
      (Req: `core:change-manifest` — Manifest structure)

## 3. Core application & composition

- [x] 3.1 Extract shared `resolveWorkspaceCanonicalFile` helper
      `packages/core/src/application/use-cases/_shared/resolve-workspace-canonical-file.ts`: `resolveWorkspaceCanonicalFile` — convert raw project-relative logical file path to canonical `workspace:path` using workspace `codeRoot`
      Approach: resolve `path.resolve(projectRoot, rawFile)`, compute `path.relative(codeRoot, rawAbsolute)`, return `null` if empty/`.`/`..`/escaping/absolute, else return `${workspace}:${relative.split(path.sep).join('/')}`
      (Req: `core:update-implementation-tracking` — Remove mutation removes implementation links; `core:archive-change` — Implementation materialization into spec-lock)
- [x] 3.2 Extend `ImplementationTrackingProjection` with `removedLinks`
      `packages/core/src/application/use-cases/_shared/implementation-tracking.ts`: `ImplementationTrackingProjection`, `projectImplementationTracking` — include `readonly removedLinks: readonly RemovedImplementationLink[]`
      Approach: populate `removedLinks: change.removedImplementationLinks` in `projectImplementationTracking(change)` so both `UpdateImplementationTracking` and `GetImplementationReview` expose it automatically
      (Req: `core:update-implementation-tracking` — Persistence and result projection; `core:get-implementation-review` — Result projection)
- [x] 3.3 Update `UpdateImplementationTracking` (`action: 'remove'`) to automatically detect persisted links via `SpecRepository.readPersistedState`
      `packages/core/src/application/use-cases/update-implementation-tracking.ts`: `UpdateImplementationTracking` — add optional `workspaceCodeRoots?: ReadonlyMap<string, string>` constructor param, include `removedImplementationLinks` in `_recordedSpelling`, make `_applyRemove` async to inspect `SpecRepository.readPersistedState(spec)`
      Approach: remove matching in-change links from `change.implementationLinks`; look up `spec` via `repo.get(SpecPath.parse(capPath))` and read persisted state exclusively via `repo.readPersistedState(spec)` (never reading `spec-lock.json` from disk); match canonical `workspace:path` via `resolveWorkspaceCanonicalFile`; record whole-file or matched-symbols deferred removal on `change.removedImplementationLinks` only when a persisted match exists; never require on-disk file existence for `remove`
      (Req: `core:update-implementation-tracking` — Remove mutation removes implementation links)
- [x] 3.4 Wire `workspaceCodeRoots` in `resolveUpdateImplementationTrackingDeps`
      `packages/core/src/composition/use-cases/update-implementation-tracking.ts`: `UpdateImplementationTrackingDeps`, `resolveUpdateImplementationTrackingDeps`, `createUpdateImplementationTracking` — resolve `workspaceCodeRoots` from `resolver.config.workspaces`
      Approach: add optional `readonly workspaceCodeRoots?: ReadonlyMap<string, string>` to `UpdateImplementationTrackingDeps`, build map `ws.name -> ws.codeRoot` in `resolveUpdateImplementationTrackingDeps(resolver)`, pass to `new UpdateImplementationTracking(...)`
      (Req: `core:update-implementation-tracking` — Config-based factory delegates through resolveUpdateImplementationTrackingDeps)
- [x] 3.5 Materialize deferred removals and enforce out-of-scope guard in `ArchiveChange`
      `packages/core/src/application/use-cases/archive-change.ts`: `_prepareArchivePlan`, `_materializeRemovedImplementationLinks`, `_materializeImplementationLinks` — canonicalize `change.removedImplementationLinks` and include removal targets in publication & out-of-scope guards
      Approach: reuse `resolveWorkspaceCanonicalFile` in both `_materializeImplementationLinks` and `_materializeRemovedImplementationLinks`; fail preflight with `ArchiveImplementationStateError` on unknown workspace or path outside `codeRoot`; discard nonexistent out-of-scope specs; include both addition and removal target specs in `publicationSpecIds` and `outOfScopeImplementationSpecIds`
      (Req: `core:archive-change` — Implementation materialization into spec-lock, Out-of-scope sidecar update guard)
- [x] 3.6 Apply deferred removals before confirmed additions in `ArchiveChange._prepareSpecPublicationPreflight`
      `packages/core/src/application/use-cases/archive-change.ts`: `_prepareSpecPublicationPreflight` — fold `removedLinks` first (`action: 'remove'`), then `addedLinks` second (`action: 'add'`) via `applyPersistedImplementationMutation`
      Approach: start from `persistedImplementation ?? []` (read exclusively via `specRepo.readPersistedState(spec)`), reduce `removedLinks` with `action: 'remove'`, then reduce `addedLinks` with `action: 'add'`, pass result to `applyPersistedSpecStatePatch(...)` and publish atomically via `specRepo.publish(spec, { artifacts, persistedState })`
      (Req: `core:archive-change` — spec-lock sidecar persistence, Implementation materialization into spec-lock)

## 4. SDK (`buildImplementationReview`)

- [x] 4.1 Re-export `RemovedImplementationLink` from `@specd/sdk`
      `packages/sdk/src/core-reexports.ts`: type re-exports — export `type RemovedImplementationLink` from `@specd/core`
      Approach: add `type RemovedImplementationLink` next to `type ImplementationLink`
      (Req: `sdk:build-implementation-review` — Stable review projection)
- [x] 4.2 Expose `removedLinks` unchanged in `buildImplementationReview`
      `packages/sdk/src/orchestration/build-implementation-review.ts`: `BuildImplementationReviewResult`, `buildImplementationReview` — pass through `review.implementationTracking.removedLinks` without symbol resolution
      Approach: add `readonly removedLinks: readonly RemovedImplementationLink[]` to `BuildImplementationReviewResult`; keep `buildResolutionRequests` reading only `review.implementationTracking.links`; return `removedLinks: review.implementationTracking.removedLinks`
      (Req: `sdk:build-implementation-review` — Stable review projection)

## 5. CLI (`specd changes implementation`) & Docs

- [x] 5.1 Pass `removedLinks` through CLI enrichment adapter
      `packages/cli/src/commands/change/_implementation-tracking.ts`: `EnrichedImplementationTracking`, `enrichImplementationTracking` — expose `removedLinks: result.removedLinks`
      Approach: add `readonly removedLinks: BuildImplementationReviewResult['removedLinks']` to `EnrichedImplementationTracking` and include it in the returned object
      (Req: `cli:change-implementation` — List subcommand, Review subcommand)
- [x] 5.2 Render `removedLinks` and removal-driven `outOfScopeSpecIds` in CLI `list`, `review`, and `remove`
      `packages/cli/src/commands/change/implementation.ts`: `reviewOutputSchema`, `registerChangeImplementation`, `renderImplementationState` — render `removed links:` in text output, include `removedLinks` in JSON/TOON output, include `enriched.removedLinks` in `outOfScopeSpecIds`, update `remove` help description
      Approach: union `enriched.links` and `enriched.removedLinks` specIds when computing `outOfScopeSpecIds`; append `removed links:` section after `links:` in text mode printing one item/symbol per line; include `removedLinks` in structured JSON/TOON payload
      (Req: `cli:change-implementation` — List subcommand, Remove subcommand, Review subcommand)
- [x] 5.3 Update CLI documentation in `docs/cli/` if applicable
      `docs/cli/`: inspect existing CLI docs for `changes implementation` and document `removedLinks` in `list`/`review` plus automatic deferred-removal behavior in `remove`
      Approach: verify whether a `changes implementation` doc exists in `docs/cli/`; update it (or `docs/cli/index.md` if referenced there) to keep user-facing CLI docs in sync per `default:_global/docs`
      (Req: `default:_global/docs`)

## 6. Automated tests

- [x] 6.1 Add unit tests for `Change` deferred-removal invariants
      `packages/core/test/domain/entities/change.spec.ts`: new describe block for `removedImplementationLinks` — test whole-file subsumption, symbol merge/no-op, `addImplementationLink` cancel/prune/preserve rules, `clearRemovedImplementationLink`, and `InvalidChangeError` cases
      Approach: follow Given/When/Then structure covering all 5 scenarios in `core:change` verify delta
      (Req: `core:change` — Deferred implementation link removals)
- [x] 6.2 Add integration tests for `FsChangeRepository` `removedImplementationLinks` round-trip and legacy default
      `packages/core/test/infrastructure/fs/change-repository.spec.ts`: new test cases — verify save/load round-trip of whole-file and symbol-level `removedImplementationLinks` and legacy manifest omitting the field defaulting to `[]`
      Approach: use unique `os.tmpdir()` directory with cleanup
      (Req: `core:change-manifest` — Manifest structure)
- [x] 6.3 Add unit tests for `UpdateImplementationTracking` automatic deferred-removal detection and composition wiring
      `packages/core/test/application/use-cases/update-implementation-tracking.spec.ts`: new test cases — test whole-file deferred removal for missing-on-disk persisted file, symbol-level partial match, in-change-only no-deferred-removal, and `resolveUpdateImplementationTrackingDeps` wiring `workspaceCodeRoots`
      Approach: mock complete `SpecRepository` returning `readPersistedState` snapshot and `FileReader` returning `null`
      (Req: `core:update-implementation-tracking` — Remove mutation removes implementation links, Persistence and result projection, Config-based factory delegates through resolveUpdateImplementationTrackingDeps)
- [x] 6.4 Add unit test for `GetImplementationReview` exposing `removedLinks`
      `packages/core/test/application/use-cases/get-implementation-review.spec.ts`: new test case — verify `implementationTracking.removedLinks` is returned directly from `ChangeRepository`
      Approach: construct a `Change` with `removedImplementationLinks` and assert `GetImplementationReview.execute` returns them unchanged
      (Req: `core:get-implementation-review` — Result projection)
- [x] 6.5 Add unit tests for `ArchiveChange` deferred removals, ordering, codeRoot guard, and out-of-scope guard
      `packages/core/test/application/use-cases/archive-change.spec.ts`: new test cases — test whole-file removal, symbol-level removal + last-symbol deletion, removals-before-additions ordering, absent-link no-op, outside-`codeRoot` failure, and out-of-scope guard with/without `allowOutOfScope: true`
      Approach: assert `SpecRepository.publish` receives the expected `persistedState.implementation` array in every scenario
      (Req: `core:archive-change` — spec-lock sidecar persistence, Implementation materialization into spec-lock, Out-of-scope sidecar update guard)
- [x] 6.6 Add unit test for `buildImplementationReview` passing through `removedLinks` without symbol resolution
      `packages/sdk/test/orchestration/build-implementation-review.spec.ts`: new test case — verify `result.removedLinks` matches Core output and `resolveSymbolReferences` is never called for deferred-removal symbols
      Approach: mock Core `getImplementationReview` returning `removedLinks` and spy on provider `resolveSymbolReferences`
      (Req: `sdk:build-implementation-review` — Stable review projection)
- [x] 6.7 Add unit tests for CLI `changes implementation list|review|remove` with `removedLinks`
      `packages/cli/test/commands/change/implementation.spec.ts`: new test cases — verify `remove` delegates deferred removal for deleted persisted file, and `list`/`review` render `removedLinks` and removal-driven `outOfScopeSpecIds` in text, JSON, and TOON formats
      Approach: follow existing CLI command test harness and assertions
      (Req: `cli:change-implementation` — List subcommand, Remove subcommand, Review subcommand)

## 7. Verification & quality gates

- [x] 7.1 Run full build, typecheck, unit/integration test suite, and lint
      Workspace root: execute `pnpm build && pnpm typecheck && pnpm test && pnpm lint`
      Approach: verify zero compilation errors, zero TypeScript strict-mode violations, 100% passing Vitest suites, and zero ESLint/JSDoc/layer-boundary violations
      (Req: `default:_global/continuous-integration`, `default:_global/eslint`, `default:_global/testing`)
- [x] 7.2 Run manual E2E smoke test of deferred removal through archive
      CLI (`node packages/cli/dist/index.js`): test removing a persisted link for a deleted file in a temp workspace, inspecting `changes implementation list|review`, archiving, and confirming `specs implementation list` reflects the removal
      Approach: verify end-to-end atomic removal via `SpecRepository.publish` with no direct `spec-lock.json` disk access outside `SpecRepository`
      (Req: `core:archive-change`, `cli:change-implementation`)

## 8. Compliance audit follow-ups

- [x] 8.1 Fix `applyPersistedImplementationMutation` symbol-level remove on file-level persisted entry
      `packages/core/src/application/use-cases/_shared/apply-persisted-implementation-mutation.ts`: `applyPersistedImplementationMutation` — return `current` unchanged when `action === 'remove'`, `input.symbols` is non-empty, and `existing.symbols === undefined`
      Approach: check `if (existing.symbols === undefined) return current` before filtering `existing.symbols` so an absent-symbol deferred removal never deletes a file-level persisted entry
      (Req: `core:archive-change` — Implementation materialization into spec-lock)
- [x] 8.2 Update `docs/cli/cli-reference.md` for `changes implementation` deferred-removal contract
      `docs/cli/cli-reference.md`: `### change implementation` — document `removedLinks` and removal-driven `outOfScopeSpecIds` on `list`/`review`, automatic deferred-removal scheduling on `remove`, and that `remove` (like `ignore` for tracked files) does not require the target file to exist on disk
      Approach: align `docs/cli/cli-reference.md` lines 357–416 with `docs/cli/changes.md` per `default:_global/docs`
      (Req: `default:_global/docs`, `cli:change-implementation`)
- [x] 8.3 Add composition test for `resolveUpdateImplementationTrackingDeps` `workspaceCodeRoots` wiring
      `packages/core/test/composition/use-cases/update-implementation-tracking.spec.ts`: assert `resolveUpdateImplementationTrackingDeps(resolver)` populates `workspaceCodeRoots` from `resolver.config.workspaces`
      Approach: verify the returned `workspaceCodeRoots` map contains each configured workspace's `codeRoot`
      (Req: `core:update-implementation-tracking` — Config-based factory delegates through resolveUpdateImplementationTrackingDeps)
- [x] 8.4 Add missing `ArchiveChange` deferred-removal edge-case tests
      `packages/core/test/application/use-cases/archive-change.spec.ts`: add tests for (a) absent-symbol deferred removal no-op on both symbol-level and file-level persisted entries, (b) nonexistent out-of-scope spec deferred removal discard, and (c) duplicate raw-path normalization merging/subsumption for deferred removals
      Approach: reuse `makeCoreArchiveSetup` and `makeSpecLockJson` to assert `specRepo.saved` lock payloads
      (Req: `core:archive-change` — Implementation materialization into spec-lock)
- [x] 8.5 Add CLI test for whole-file `remove` returning `implementationTracking.removedLinks`
      `packages/cli/test/commands/change-implementation.spec.ts`: test `changes implementation remove <name> --spec core:change --file packages/core/src/deleted.ts --format json` returns `implementationTracking.removedLinks`
      Approach: stub `kernel.changes.updateImplementationTracking.execute` returning `removedLinks` and assert JSON output preserves it
      (Req: `cli:change-implementation` — Remove subcommand)
- [x] 8.6 Add CLI test asserting `enrichImplementationTracking` forwards non-empty `removedLinks`
      `packages/cli/test/commands/change-implementation-tracking.spec.ts`: assert `enrichImplementationTracking` passes non-empty `removedLinks` from `buildImplementationReview` unchanged
      Approach: provide non-empty `removedLinks` in the `buildImplementationReview` mock and assert `expect(result.removedLinks).toEqual(...)`
      (Req: `cli:change-implementation` — List subcommand, Review subcommand)
- [x] 8.7 Re-run targeted build, tests, and lint for modified packages
      Workspace root: execute `pnpm --filter @specd/core --filter @specd/sdk --filter @specd/cli build && pnpm --filter @specd/core --filter @specd/sdk --filter @specd/cli test && pnpm lint`
      Approach: confirm zero regressions across core, sdk, cli, and ESLint
      (Req: `default:_global/testing`, `default:_global/eslint`)
