# Proposal: graph-flows-01-owner-aware-call-resolution

## Motivation

Member and static call resolution still selects candidates by the receiver's **file**, not by its **owner type**. Same-named methods in one file (two classes, or interface + implementation) collapse to ambiguity and drop the `CALLS` edge. That systematically under-links methods and blocks every downstream graph-flows change that needs reliable call graphs.

## Current behaviour

In `packages/code-graph/src/domain/services/scoped-binding-environment.ts`, `resolveCallTarget` handles `CallForm.Member` / `CallForm.Static` by resolving the receiver symbol, then:

1. `symbolLookup.findByFile(receiver.filePath)`
2. filter by `symbol.name === call.name`
3. `selectSingleSymbol` (exactly one distinct id, else undefined → no edge)

When two methods share a name in the same file, step 3 fails even if the receiver type uniquely identifies the owner. Free-call same-file overload picking (`selectSingleSymbolOrSameFileOverloadPrimary`) does not apply to this path.

`code-graph:resolve-symbol-reference` already requires owner-based member resolution for return-typed receivers (avoiding per-file bias), but the shared Member/Static path still implements file filtering for all receivers. `code-graph:symbol-model` already defines `parentId` on declaration occurrences and call facts; it does not yet state that Member/Static candidate selection must use that owner link.

After `code-graph-symbol-contracts`, adapters emit interface/abstract method signatures as `Method` symbols with `parentId`, so the owner filter has the members it needs.

## Proposed solution

Change Member/Static resolution so that, once a receiver resolves to a unique `SymbolNode`, candidates are members whose `parentId` equals that receiver's `id` (and whose name matches the call), not every same-named symbol in the receiver's file.

Keep the existing deterministic rule: zero or many remaining candidates → no edge; exactly one → emit `CALLS`. Do not guess, score, or pick an arbitrary homonym.

Minimal code change: one focused update in `resolveCallTarget` (plus unit/integration regression fixtures for same-file homonyms across languages that already exercise this path). No schema bump required if `parentId` is already persisted.

## Specs affected

### New specs

- none

### Modified specs

- `code-graph:symbol-model`: Add / tighten scoped-binding requirements so Member and Static call resolution selects callable candidates by the resolved receiver's physical owner (`parentId`), never by file co-location alone; ambiguity still yields no persisted `CALLS` edge.
  - Depends on (added): none
  - Depends on (removed): none

- `code-graph:resolve-symbol-reference`: Align indexing-time Member/Static call resolution language with the existing owner-based return-principal rule so **all** proven receivers (not only return-typed ones) avoid per-file candidate bias; keep “no unique owner → no edge”.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- **Primary file:** `code-graph:src/domain/services/scoped-binding-environment.ts` (`resolveCallTarget`; risk HIGH on dependents of this file via indexer).
- **Tests:** `code-graph:test/domain/services/scoped-binding-environment.spec.ts` and/or indexing integration specs that assert `CALLS` for same-file interface+impl / two-classes-same-method fixtures.
- **Consumers:** `IndexCodeGraph` / in-memory session edge emission — more `CALLS` edges after reindex; no public CLI/SDK API shape change.
- **Out of scope for this change:** Go package method quirks, PHP `$this`/namespace, Python/TS recall heuristics, provenance scores, impact dispatch hop (later graph-flows-\*).

## Technical context

- Agreed series order: after archived `code-graph-symbol-contracts` (and optional `graph-package-identity-ecosystem`); this is graph-flows-01; next is `graph-flows-02-go-package-and-method-calls`.
- Owner key for in-memory indexing lookup: physical `SymbolNode.parentId` matching `receiver.id`. Logical `declaringOwner` / `ownerId` remain the logical-layer identity from symbol-contracts; they are not required for this SymbolLookup filter.
- “No guessing”: ambiguity or missing owner link → omit edge (never low-confidence edge). Numeric confidence stays out of scope (later provenance change).
- Exploration metrics (methods with 0 incoming `CALLS`) were measured 2026-10-26; revalidate after reindex, do not treat as current acceptance gates.
- Overlap caution: `code-graph-file-outline` and `code-graph-symbol-semantic-context` also touch `code-graph:symbol-model`. Prefer a narrow delta here so archive order stays simple.

## Open questions

- none
