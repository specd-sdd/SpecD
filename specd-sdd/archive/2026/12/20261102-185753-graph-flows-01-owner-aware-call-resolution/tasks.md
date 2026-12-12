# Tasks: graph-flows-01-owner-aware-call-resolution

## 1. Owner-aware call resolution

- [x] 1.1 Filter Member/Static candidates by receiver `parentId`
      `packages/code-graph/src/domain/services/scoped-binding-environment.ts`:
      `resolveCallTarget` — stop using name-only `findByFile` matches for Member/Static
      Approach: in the `CallForm.Member || CallForm.Static` branch, change the filter to
      `symbol.name === call.name && symbol.parentId === receiver.id` after
      `symbolLookup.findByFile(receiver.filePath)`; keep `selectSingleSymbol` (do not use
      `selectSingleSymbolOrSameFileOverloadPrimary` on this path); leave Free/Constructor
      branches unchanged; optional private `findOwnedMemberCandidates` helper only if it
      improves clarity, with JSDoc
      (Req: Owner-aware member and static call resolution; Scoped binding relation output CALLS;
      Owner-based member resolution and throw factory)

## 2. Unit tests

- [x] 2.1 Same-file homonymous methods resolve by owner
      `packages/code-graph/test/domain/services/scoped-binding-environment.spec.ts`:
      new test — two classes `A`/`B` each with method `run`; receiver `A` → `CALLS` to `A.run` only
      Approach: reuse existing `lookup` / `mockAnalysis` / `resolveDependencyFacts` helpers;
      set method `parentId` to each class id; Member call with receiver bound to `A`
      (Req: Owner-aware… scenario: Same-file homonymous methods resolve by receiver owner)

- [x] 2.2 Interface + implementation methods in one file
      `packages/code-graph/test/domain/services/scoped-binding-environment.spec.ts`:
      new test — interface + class both declare `execute`; receiver = class → edge to class method
      Approach: distinct `parentId` values; assert exactly one `CALLS` target after resolution
      (Req: Owner-aware… scenario: Interface and implementation methods in one file…)

- [x] 2.3 File co-location alone does not select candidates
      `packages/code-graph/test/domain/services/scoped-binding-environment.spec.ts`:
      new test — competing same-named method in same file under other owner is excluded
      Approach: assert the non-owned method is not the resolved target when receiver owner is unique
      (Req: Owner-aware… scenario: File co-location alone does not select member candidates;
      Return-typed receiver resolves member by owner not by file)

- [x] 2.4 Ambiguous owned candidates emit no edge
      `packages/code-graph/test/domain/services/scoped-binding-environment.spec.ts`:
      new test — two distinct method ids under same `parentId` + name → no `CALLS`
      Approach: after owner filter, `selectSingleSymbol` returns undefined; assert no CALLS relation
      (Req: Owner-aware… scenario: Ambiguous owner-filtered candidates emit no CALLS edge;
      Proven receiver without unique owner-filtered target emits no edge)

- [x] 2.5 Unresolved receiver emits no speculative CALLS
      `packages/code-graph/test/domain/services/scoped-binding-environment.spec.ts`:
      extend or assert — Member call with unresolved receiver → no CALLS
      Approach: keep/align with existing empty-receiver coverage; assert relation list has no CALLS
      for that call
      (Req: Owner-aware… scenario: Unresolved receiver emits no speculative CALLS edge)

- [x] 2.6 Run scoped-binding unit suite
      `packages/code-graph`:
      verify Free/Constructor paths and new cases pass
      Approach: `pnpm --filter @specd/code-graph test -- test/domain/services/scoped-binding-environment.spec.ts`

## 3. Documentation

- [x] 3.1 Document owner-aware Member/Static rule in ADR-0020
      `docs/adr/0020-deterministic-code-graph-dependency-relations.md`:
      The rule / Consequences — add bullet that Member/Static targets use
      `parentId === receiver.id`, not file co-location; ambiguity drops the edge
      Approach: edit accepted ADR in place; no new ADR
      (Req: Owner-aware member and static call resolution)

## 4. Manual verification

- [x] 4.1 Reindex and spot-check CALLS after the fix
      workspace root via CLI:
      confirm denser/correct CALLS for a known same-file multi-type case
      Approach: build if needed; `node packages/cli/dist/index.js graph index --format toon`;
      use graph search/impact on a method that shared a file with a homonym; expect a caller
      edge when the receiver type is unique; watch for Free-call regressions
