# Design: graph-flows-01-owner-aware-call-resolution

## Non-goals

- Go package-qualified method calls, PHP `$this`/namespace resolution, Python/TS call-recall heuristics (graph-flows-02…04).
- Edge resolution provenance / confidence scores (graph-flows-05).
- Impact dispatch hop, call arguments, annotations, entry points, flows CLI (graph-flows-07…14).
- Changing `SymbolLookup` public shape, SQLite schema, or LogicalSymbol identity.
- Using logical `ownerId` / `declaringOwner` inside the in-memory Member/Static filter (indexing still keys off physical `SymbolNode.parentId`).
- Softening determinism: never emit a low-confidence or “best guess” `CALLS` edge.

## Affected areas

### `resolveCallTarget` — `packages/code-graph/src/domain/services/scoped-binding-environment.ts`

- **Symbol:** private function `resolveCallTarget(call, environment, symbolLookup)`.
- **Before (Member / Static branch):**

```ts
const symbols = receiverTargets.flatMap((receiver) =>
  symbolLookup.findByFile(receiver.filePath).filter((symbol) => symbol.name === call.name),
)
return selectSingleSymbol(symbols)
```

- **After:**

```ts
const symbols = receiverTargets.flatMap((receiver) =>
  symbolLookup
    .findByFile(receiver.filePath)
    .filter((symbol) => symbol.name === call.name && symbol.parentId === receiver.id),
)
return selectSingleSymbol(symbols)
```

- **Behavioral change:** when the receiver resolves to one `SymbolNode`, only members whose physical `parentId` equals that receiver’s `id` compete. Same-named methods in the same file under other owners are excluded. Zero or many remaining ids still yield `undefined` (no edge) via existing `selectSingleSymbol`.
- **Unchanged:** Free and Constructor paths; `selectSingleSymbolOrSameFileOverloadPrimary` (free-call overloads only); signature of `resolveCallTarget` / `SymbolLookup`; cycle detection; return-principal typing elsewhere in the file.
- **Callers & risk:** used only through `resolveDependencyFacts` → `buildScopedBindingEnvironment` → `IndexCodeGraph` / in-memory session. File-level dependents risk **HIGH** (indexer path). No cross-workspace signature break; consumers see denser `CALLS` after reindex.
- **Backwards compatibility:** additive edge quality; no API breakage. Existing tests that assumed file-wide member ambiguity may start resolving when a unique owner exists — update assertions to the owner-aware contract.

### Tests — `packages/code-graph/test/domain/services/scoped-binding-environment.spec.ts`

- Extend the existing `describe('scoped binding environment'…)` / call-resolution suites with owner-aware Member (and Static if fixtures are cheap) cases using the local `lookup` / `resolveCall` / `resolveDependencyFacts` helpers already in the file.
- Keep Given/When/Then style; mock ports only; no filesystem.

### Optional integration assertion

- If a thin integration fixture already indexes multi-class one-file TypeScript in `packages/code-graph/test/application/use-cases/`, prefer asserting a persisted `CALLS` edge there **only** when unit coverage cannot construct the same call-fact + symbol graph. Default is unit-level in `scoped-binding-environment.spec.ts`.

### Documentation — `docs/adr/0020-deterministic-code-graph-dependency-relations.md`

- Under **The rule** (or Consequences), add one bullet: Member/Static call targets are selected by the receiver’s physical owner (`SymbolNode.parentId === receiver.id`), not by file co-location; ambiguity still drops the edge.
- Do not invent a new ADR; refine the accepted decision in place.

## New constructs

None. No new files, types, ports, or exports. The filter is an additional boolean on the existing `.filter` callback.

If a tiny private helper improves readability, it MAY be added in the same file only:

```ts
/**
 * Selects Member/Static candidates owned by a resolved receiver.
 * @param receiver - Unique resolved receiver symbol.
 * @param callName - Call simple name.
 * @param symbolLookup - In-memory symbol lookup.
 * @returns Symbols whose parentId is the receiver and whose name matches.
 */
function findOwnedMemberCandidates(
  receiver: SymbolNode,
  callName: string,
  symbolLookup: SymbolLookup,
): readonly SymbolNode[] {
  return symbolLookup
    .findByFile(receiver.filePath)
    .filter((symbol) => symbol.name === callName && symbol.parentId === receiver.id)
}
```

Prefer the inline filter unless the helper is reused. JSDoc required on any new exported or non-trivial private function per global docs conventions.

## Data models & Contracts

No schema or VO field changes.

- **`SymbolNode.parentId`:** already `string | undefined`; methods/properties under a type have `parentId` set to the container symbol id (from language adapters / symbol-contracts).
- **Receiver:** the resolved type/class/interface `SymbolNode` for the call’s receiver; its `id` is the owner key.
- **Return-typed receivers:** when binding typing has already resolved the receiver to a declaration whose identity matches the return principal’s declaration occurrence(s), the same `parentId === receiver.id` filter applies. Do not special-case return principals inside `resolveCallTarget`; ownership is expressed through the resolved `SymbolNode`.
- **`CALLS` edge:** still emitted only when `selectSingleSymbol` returns one symbol; relation type and persistence path unchanged.

## Approach & Execution flow

1. `resolveDependencyFacts` iterates call facts for the file as today.
2. For each call with `form === CallForm.Member` or `CallForm.Static`, invoke `resolveCallTarget`.
3. `environment.resolveReceiver(call)` → binding facts for the receiver name in scope.
4. Map each fact through `environment.resolveTargetSymbol` → `SymbolNode | undefined`; drop undefined.
5. If `receiverTargets` is empty → return `undefined` (no edge).
6. For each unique receiver symbol `R`, collect symbols `S` in `R.filePath` where `S.name === call.name` **and** `S.parentId === R.id`.
7. Flatten across receivers; dedupe by id inside `selectSingleSymbol`.
8. If exactly one id remains → that symbol is the call target → emit `CALLS` from caller to target (existing emission path).
9. Otherwise → no edge (ambiguous or missing).
10. Free / Constructor forms keep current logic unchanged.

Multiple distinct receivers that each contribute candidates: if flattened distinct ids ≠ 1, still no edge (existing determinism).

## Error handling & Edge cases

| Case                                                                    | Behaviour                                                                                                                |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Receiver unresolved                                                     | No `CALLS` edge                                                                                                          |
| Receiver unique; no member with matching name + `parentId`              | No edge                                                                                                                  |
| Receiver unique; one matching owned member                              | Emit `CALLS`                                                                                                             |
| Receiver unique; two owned overloads / duplicate ids after filter       | `selectSingleSymbol` → undefined → no edge (do **not** apply `selectSingleSymbolOrSameFileOverloadPrimary` on this path) |
| Two types in one file, both have `run`; receiver is `A`                 | Only `A.run` competes → edge to `A.run`                                                                                  |
| Interface + class both declare `execute` in one file; receiver is class | Only class method competes → edge                                                                                        |
| Member with `parentId === undefined`                                    | Never matches an owned filter (`undefined === receiver.id` is false) → excluded                                          |
| Static call                                                             | Same owner filter as Member                                                                                              |
| Circular scope walk elsewhere                                           | Unchanged cycle abort; not altered by this filter                                                                        |

No new error classes or codes. Failures remain silent omission of edges (conservative indexing), consistent with existing unresolved call behaviour.

## Key decisions

- **Decision: filter with physical `parentId`, not logical `ownerId`.** In-memory indexing already works on `SymbolNode` + `SymbolLookup`. Logical owners are for `ResolveSymbolReference` / LogicalSymbol; wiring them into this hot path would require extra maps and is unnecessary for same-file homonyms.
  - **Rejected:** resolve via `qualified_name` / logical owner inside `resolveCallTarget` for this change.
- **Decision: keep scanning `findByFile` then filter.** Avoids new `SymbolLookup` methods; file-local sets are small; behaviour stays local to one function.
  - **Rejected:** new `findByParentId` API on `SymbolLookup` (wider blast radius).
- **Decision: do not reuse overload-primary selection for Member/Static.** Overload primary is for free-call same-file signature/impl pairs. Member ambiguity after owner filter stays “no edge”.
  - **Rejected:** prefer largest range among owned methods.
- **Decision: narrow spec deltas** on `code-graph:symbol-model` (new requirement) and `code-graph:resolve-symbol-reference` (generalize owner-based bullet), not adapter specs.

## Trade-offs

- **Inherited members not on the child type** → still no edge if the method’s `parentId` is only the base type and the receiver is the derived type. Mitigation: later hierarchy-aware call resolution / impact dispatch (out of scope); adapters already emit `OVERRIDES` / hierarchy for other features.
- **Cross-file members** → `findByFile(receiver.filePath)` still limits to the receiver’s declaration file. Methods declared only in another file under the same logical owner remain unresolved here. Mitigation: later flows / lookup by owner id if needed.
- **More `CALLS` after reindex** → impact/hotspots numbers change. Mitigation: expected; reindex required; no migration of stored edges beyond normal incremental/full index.
- **Overlap on `symbol-model` with other active changes** → narrow delta reduces merge pain. Mitigation: archive this change before broad `symbol-model` edits when possible.

## Spec impact

- **`code-graph:symbol-model`:** adds Requirement: Owner-aware member and static call resolution; cross-links `CALLS` bullet under Scoped binding relation output. Spec dependents are many (CRITICAL fan-out of the _spec_), but this delta only constrains Member/Static candidate selection — dependent specs’ requirements remain valid without further deltas.
- **`code-graph:resolve-symbol-reference`:** generalizes the owner-based member resolution bullet so all proven unique receivers (not only return-typed) avoid per-file bias. No new dependencies. Downstream CLI/SDK selector behaviour unchanged for this indexing fix.
- **No additional specs** required in scope (adapters already emit `parentId` for methods).

## Dependency map

```mermaid
flowchart LR
  callFact[CallFact Member/Static] --> resolveCallTarget
  resolveCallTarget --> resolveReceiver
  resolveCallTarget --> findByFile
  resolveCallTarget --> parentFilter["filter name + parentId === receiver.id"]
  parentFilter --> selectSingleSymbol
  selectSingleSymbol -->|one id| CALLS
  selectSingleSymbol -->|0 or many| drop[No edge]
  resolveDependencyFacts --> resolveCallTarget
  IndexCodeGraph --> resolveDependencyFacts
  symbolModel[code-graph:symbol-model] -. constrains .-> resolveCallTarget
  rsr[code-graph:resolve-symbol-reference] -. constrains .-> resolveCallTarget
```

```
┌────────────────────┐
│ IndexCodeGraph     │
└─────────┬──────────┘
          │
          ▼
┌────────────────────┐     ┌──────────────────────┐
│ resolveDependency  │────▶│ resolveCallTarget    │
│ Facts              │     │  [HIGH file risk]    │
└────────────────────┘     └──────────┬───────────┘
                                      │ parentId filter
                                      ▼
                           ┌──────────────────────┐
                           │ selectSingleSymbol   │
                           │ → CALLS or drop      │
                           └──────────────────────┘
```

## Migration / Rollback

- **Deploy:** ship code + tests; operators reindex (`node packages/cli/dist/index.js graph index`). Incremental index regenerates edges for touched files; full reindex for global CALLS metrics.
- **Schema:** none.
- **Rollback:** revert the `resolveCallTarget` filter; reindex. Stored graphs from the new behaviour are not invalid under the old code — they simply contain edges the old code would have omitted; optional full reindex after rollback for bit-identical legacy graphs.

## Testing

### Automated — unit (`packages/code-graph/test/domain/services/scoped-binding-environment.spec.ts`)

Add cases (names may be adjusted to match file style):

1. **Same-file homonyms by owner** — symbols: class `A` + method `A.run` (`parentId: A.id`), class `B` + method `B.run`; binding/receiver resolves to `A`; Member call `run` → `CALLS` to `A.run` only (assert via `resolveDependencyFacts` relation list or `resolveCall` helper if it exposes target).
2. **Interface + impl in one file** — interface method `execute` and class method `execute` with distinct parentIds; receiver = class → edge to class method.
3. **File co-location excluded** — assert that with owner filter, the competing file-local method is not selected (regression vs old `findByFile`+name-only behaviour: old code would return undefined when two candidates; new code returns the owned one).
4. **Ambiguous after owner filter** — two methods under the same parent with same name / distinct ids → no edge.
5. **Unresolved receiver** — existing coverage may already assert empty receiver facts; keep or extend that no `CALLS` is emitted.

Also run existing suite to ensure Free/Constructor paths unchanged.

### Automated — package

```bash
pnpm --filter @specd/code-graph test -- test/domain/services/scoped-binding-environment.spec.ts
```

### Manual / E2E

1. Build CLI if needed: `pnpm --filter @specd/cli build` (or monorepo build).
2. Reindex: `node packages/cli/dist/index.js graph index --format toon`
3. Spot-check: pick a known same-file multi-type fixture or repo file; `graph impact` / search for a method that previously had 0 incoming `CALLS` due to a homonym sibling — expect a caller edge when the receiver type is unique.
4. Failure indicators: Member calls still missing when receiver type is unique and `parentId` is set on the method; or Free-call tests regressing.

### Docs check

- ADR-0020 bullet present after edit; guide/index not required unless ADR cross-links demand it.

## Open questions

- none
