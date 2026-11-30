# Partial: store-indexer

Change: `code-graph-symbol-contracts`  
Audit mode: read-only, graph-first, delta-focused  
Specs: `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:indexer`, `code-graph:resolve-symbol-reference`  
Neither spec nor code assumed correct.

---

## Spec: code-graph:graph-store

### Requirements Summary

Delta adds three requirements:

1. **Symbol contract and file description persistence** — existing GraphStore reads/writes persist `FileNode.description` and seven optional `SymbolNode` contract fields; no `FileNode.embedding`; no new outline/detail read APIs; `findSymbols({ filePath })` ordered `line ASC, column ASC, id ASC`; `RETURNS`/`THROWS` share `SYMBOL_DEPENDENCY_RELATION_TYPES` endpoint rules with `CALLS`/`CONSTRUCTS`/`USES_TYPE`.
2. **Incoming symbol dependencies query** — replace `getSymbolCallers()` with `getIncomingSymbolDependencies()` returning `{ symbol, dependentSymbolId, dependentLogicalId?, dependentFilePath }` for all five dependency relation types; store only joins; hotspot dedupe stays in domain.
3. **Contract-aware symbol search** — FTS indexes `declarationText`, `returnTypeSupplement`, `throwsSupplement` with name/comment; file `description` excluded from symbol FTS; identity/name tiers outrank textual bm25.

### Implementation Status

**Largely implemented.**

| Target                            | Evidence                                                                                                                                                                                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract fields on port/model     | `packages/code-graph/src/domain/value-objects/symbol-node.ts` (`returnPrincipalRequiresUnwrap` ~L45); `FileNode` has `description`, no `embedding` (domain/sqlite greps empty for embedding)                                                       |
| `getIncomingSymbolDependencies`   | Abstract on `GraphStore` (`graph-store.ts:893`); SQLite DB join (`sqlite-graph-database.ts:1109-1161`); store RPC (`sqlite-graph-store.ts:723`); in-memory helper (`in-memory-graph-store.ts:1269`); hotspots consumer (`compute-hotspots.ts:145`) |
| Shared vocabulary                 | `SYMBOL_DEPENDENCY_RELATION_TYPES` in `relation-type.ts:27-34` includes Returns/Throws; `getCallers`/`getCallees`/`findDirectlyAffectedFiles`/`getIncomingSymbolDependencies` all use it                                                           |
| Deterministic `findSymbols` order | `sqlite-graph-database.ts:1496` appends `ORDER BY line ASC, column_number ASC, id ASC` when file-path filtered                                                                                                                                     |
| Ranking tiers ahead of bm25       | `sqlite-graph-database.ts:1616` + `ORDER BY identity_tier DESC ... text_score DESC` (~L1663)                                                                                                                                                       |

`getCallers(symbolId)` remains as a separate per-symbol API (`graph-store.ts:624`). Design (`design.md`) confirms the replaced batch API was named `getSymbolCallers`, not `getCallers`. Retention of `getCallers` is consistent with unchanged verify scenarios for callers/callees.

### Discrepancies (Critical/High/Medium/Low)

#### Medium — Spec doc for `getCallers`/`getCallees` understates RETURNS/THROWS

- **Type:** spec-ambiguity (stale prose vs shared vocabulary)
- **Evidence:** merged `graph-store` still documents getCallers/getCallees as “at minimum … CALLS, CONSTRUCTS, and USES_TYPE” while implementation returns all of `SYMBOL_DEPENDENCY_RELATION_TYPES` (`sqlite-graph-database.ts:935-947`). New persistence requirement says RETURNS/THROWS share those rules, but the API surface description was not updated.
- **Judgment:** Implementation is the stronger reading of the delta; prose should be MODIFYed to list all five types or explicitly say “all `SYMBOL_DEPENDENCY_RELATION_TYPES`”.

#### Low — Requirement text names `getSymbolCallers()` while port historically also exposes `getCallers`

- **Type:** spec-ambiguity (naming)
- **Evidence:** delta/design speak of replacing `getSymbolCallers`; code + hotspots use `getIncomingSymbolDependencies`; `getCallers` remains. No leftover `getSymbolCallers` symbol in `packages/code-graph/src`.
- **Judgment:** Not an implementation bug; clarify naming in the requirement to avoid readers thinking `getCallers` was removed.

### Test Coverage

| Scenario                                                                | Status      | Evidence                                                                                                                                                                                           |
| ----------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Round-trip description + seven contract fields; findSymbols order       | covered     | `graph-store.contract.ts` ~L1319, ~L1353                                                                                                                                                           |
| getIncomingSymbolDependencies across five types + logical/physical-only | covered     | `graph-store.contract.ts` ~L1422–1551                                                                                                                                                              |
| Exact name outranks signature; description excluded from symbol search  | covered     | `sqlite-graph-store.spec.ts` ~L3324–3387 (`ZxqvExactSymbol`, `UniqueFileOverviewToken`)                                                                                                            |
| RETURNS/THROWS endpoint validation incl. `public_bindings` target       | **partial** | Validation implemented (`relationEndpointsExist` L4897–4905); contract test persists RETURNS/THROWS to **symbols** for incoming-deps, not explicitly asserting `public_bindings` target acceptance |

### Missing Tests

1. **coverage-gap (medium):** Scenario “RETURNS and THROWS follow symbol-dependency endpoint validation” — no test found that inserts `RETURNS`/`THROWS` with `target` = `public_bindings` id and asserts persist (and rejects invalid endpoints). Symbol-target path is exercised indirectly via incoming-deps setup.
2. **coverage-gap (low):** getCallers/getCallees scenarios still only assert Constructs+UsesType (`graph-store.contract.ts` ~L1803–1813); no assertion that Returns/Throws appear in getCallers after this change (behavior is implied by shared vocabulary).

### Spec Dependency Consistency

Aligns with `code-graph:symbol-model` (`SYMBOL_DEPENDENCY_RELATION_TYPES`) and `code-graph:hotspots` (consumes `getIncomingSymbolDependencies`). No contradiction found with indexer persistence of contract fields.

---

## Spec: code-graph:sqlite-graph-store

### Requirements Summary

Delta adds **Symbol contract schema v17 and weighted FTS**:

- Bump `SQLITE_SCHEMA_VERSION` 16→17
- `files`: add `description`, remove `embedding`
- `symbols`: seven nullable contract columns
- Use shared `SYMBOL_DEPENDENCY_RELATION_TYPES` for validation, incoming deps, `findDirectlyAffectedFiles`
- Deterministic findSymbols ordering
- Extend `symbol_fts` columns; weighted bm25 with `search_text` > `declaration_text` > (`comment` = supplements)
- Opening v16 (or older) → `GRAPH_STORAGE_RECOVERY_REQUIRED`

### Implementation Status

**Implemented for the new requirement; conflicts with unpatched baseline text still saying v16.**

| Claim                            | Evidence                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Schema version 17                | `schema.ts:1` `SQLITE_SCHEMA_VERSION = 17`                                                                                      |
| DDL columns / no embedding       | `schema.ts:6-52`, FTS L187–195                                                                                                  |
| Weighted bm25                    | `sqlite-graph-database.ts:1616` `bm25(symbol_fts, 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)` — 0.0 for UNINDEXED `id`, then 10>5>2=2=2     |
| Shared dependency types          | imported at `sqlite-graph-database.ts:27`; used in callers/affected/incoming                                                    |
| v16+ rejection                   | open path compares meta to `SQLITE_SCHEMA_VERSION` (~L2747); tests `it.each(['10'..'16'])` at `sqlite-graph-store.spec.ts:1752` |
| Inserts include contract columns | `INSERT INTO symbols` ~L3039–3089; files insert includes `description` ~L2869                                                   |

### Discrepancies (Critical/High/Medium/Low)

#### High — Merged spec still requires schema/worker “version 16” alongside new v17

- **Type:** spec-ambiguity (conflicting merged contracts; incomplete delta MODIFY)
- **Evidence (merged preview via `changes spec-preview … --diff`):**
  - Unchanged requirement still: “Inserts, selects, and the worker row shape MUST use the **version 16** columns in the same revision.”
  - Unchanged verify still: “`graph index` recreates derived storage as **version 16** and rotates `storage.epoch`”
  - New requirement/verify: `SQLITE_SCHEMA_VERSION` is **17**; reject v16 stores
- **Code:** correctly implements 17 (`schema.ts:1`; recreate/open paths write current version).
- **Judgment:** Neither “code wrong” nor “new requirement wrong” — the delta failed to MODIFY the prior v16 statements. Archive would leave contradictory requirements. Patch the baseline bullets/scenarios to v17 (or supersede them explicitly).

#### Low — Design bm25 arity vs implementation

- **Type:** documentation drift (design vs code; merged spec allows either)
- **Evidence:** `design.md` shows `bm25(symbol_fts, 10.0, 5.0, 2.0, 2.0, 2.0)`; code prefixes `0.0` for UNINDEXED `id`. Relative weights still match the merged requirement. No finding against code.

### Test Coverage

| Scenario                                                   | Status  | Evidence                                            |
| ---------------------------------------------------------- | ------- | --------------------------------------------------- |
| Schema v17 columns; no embedding; reject v16               | covered | `sqlite-graph-store.spec.ts` L1689–1784, L3392–3438 |
| Weighted FTS declaration > supplement                      | covered | same file L3324–3380                                |
| Exact name > signature text; description not in symbol FTS | covered | L3382–3387                                          |

### Missing Tests

None material beyond the graph-store public_bindings endpoint gap (validation lives in this adapter). Recovery recreate-as-v17 after `graph index` is covered by schema constant + open path; the stale verify text saying “version 16” is a **spec** defect, not a missing test for current code.

### Spec Dependency Consistency

Depends on `graph-store` port and `symbol-model` vocabulary — satisfied. Conflict is **internal** to this spec’s merged base+delta (v16 vs v17), not a cross-spec dependency error.

---

## Spec: code-graph:indexer

### Requirements Summary

**Symbol contract indexing and cross-file principal resolution:**

- Language-neutral orchestration only (adapter + domain services)
- **Pass 1:** collect description/contracts/principal facts/throw/call-init facts; hydrate unchanged files
- **Pass 2:** resolve return principals **before** chunked relation building; then return-driven bindings/chains (depth 3) before typed member/`throw factory()`; RETURNS/THROWS through shared pipeline
- **Incremental:** `collectAffectedFileClosure` includes RETURNS/THROWS via shared vocabulary and maps `resolution_steps` (incl. rejections) back to caller files; incremental ≡ clean rebuild for return-contract edits

### Implementation Status

**Implemented.**

| Claim                                                                    | Evidence                                                                                                                                                                  |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pass 2.1 imports across chunks, then 2.2 principal pass before relations | `index-code-graph.ts` ~L1607–1766 (comments + code)                                                                                                                       |
| Signature-governing overload consensus                                   | ~L1740–1765 (`DeclarationOccurrenceForm.Signature`, `OverloadReturnMismatch`)                                                                                             |
| Persist principals onto symbols at write                                 | ~L2384–2393 enrich `returnPrincipalLogicalId` / `requiresUnwrap` before `writeSymbols`                                                                                    |
| Return-driven typing depth 3 + unwrap + throw factory                    | `scoped-binding-environment.ts` `MAX_RETURN_INFERENCE_DEPTH = 3` (L227); depth/unwrap/throw paths L331–460                                                                |
| `collectAffectedFileClosure` + reverse `resolution_steps`                | `index-code-graph.ts:2555–2621`; affected files via `store.findDirectlyAffectedFiles` which includes all dependency types in SQLite (`sqlite-graph-database.ts:975–1007`) |
| No language branching in indexer for this feature                        | Pass 2 principal loop uses adapter facts + `buildScopedBindingEnvironment`; no `.ts`/language switches found in this path                                                 |

### Discrepancies (Critical/High/Medium/Low)

#### Low — Unresolved principal reference recorded as `return-principal-ambiguous`

- **Type:** change-violation (mild) / spec-ambiguity
- **Evidence:** when `resolveTargetSymbol` fails for a `returnPrincipalFact`, indexer pushes `RETURN_INFERENCE_REASONS.PrincipalAmbiguous` (`index-code-graph.ts:1718–1724`). Spec reason list also has `callee-unresolved` / implies distinct “missing” semantics; ambiguous is defined for disagreeing occurrences.
- **Judgment:** Prefer a dedicated or `return-type-missing`-class reason for unresolved targets; or widen the spec’s definition of `return-principal-ambiguous`.

No other indexer implementation contradictions found against the delta.

### Test Coverage

| Scenario                                             | Status      | Evidence                                                                                               |
| ---------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| Incremental return-contract change ≡ clean rebuild   | covered     | `index-code-graph-incremental.spec.ts` ~L486–548                                                       |
| Cross-file principal before chunked relations        | covered     | same file ~L460–484 (`chunkBytes: 1`)                                                                  |
| Closure via `resolution_steps` specifically observed | **partial** | Equality tests prove outcome; do not assert that file A was admitted solely through reverse step edges |

### Missing Tests

1. **coverage-gap (low):** Assert that after a return-contract edit, the affected-file set includes the caller **because** a persisted `resolution_steps.fromId` maps to that file (not only that final graphs match).

### Spec Dependency Consistency

Indexer correctly depends on GraphStore contract persistence and on return-driven resolution behavior also described under `resolve-symbol-reference`. Shared implementation in `scoped-binding-environment.ts` + Pass 2 in `IndexCodeGraph` is coherent. No circular or contradictory dependency found.

---

## Spec: code-graph:resolve-symbol-reference

### Requirements Summary

**Return principal resolution and return-driven binding typing:**

- Derive `returnPrincipalLogicalId` with signature-occurrence governance; ignore empty principals; unanimous agreement only
- Call-initialized bindings adopt principal iff deterministic callee + unwrap rule + depth ≤ 3
- Owner-based member resolution; `throw factory()` → `THROWS` to principal target
- Record named `resolution_steps` reasons with file-mappable `fromId`

### Implementation Status

**Implemented in domain resolution used by indexing** (not inside `resolve-symbol-reference.ts` path-walking, which still uses `MAX_PATH_DEPTH = 32` for unrelated path expansion).

| Claim                  | Evidence                                                                                                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Depth 3 / depth-4 stop | `scoped-binding-environment.ts:227,345-351`; test `resolve-symbol-reference.spec.ts:1684-1757` — depth-4 assignment records `inference-depth-exceeded` and does **not** emit `CALLS` to `finish` |
| Unwrap required        | L370–376; test L1759–1791                                                                                                                                                                        |
| Overload mismatch      | indexer L1760–1764 + test L1794–1840                                                                                                                                                             |
| Throw factory → THROWS | L431–457; test L1843–1869                                                                                                                                                                        |
| Owner-based members    | `getMembersByOwnerLogicalId` context; test L1871–1899                                                                                                                                            |
| Reason constants       | `call-fact.ts` `RETURN_INFERENCE_REASONS` L96–110                                                                                                                                                |

### Discrepancies (Critical/High/Medium/Low)

#### Low — Spec situates behavior under “symbol resolver” while runtime entry is indexer Pass 2

- **Type:** spec-ambiguity (ownership wording)
- **Evidence:** requirement text says “The symbol resolver SHALL…”; executable path is `IndexCodeGraph` + `resolveDependencyFacts`. Tests live in `resolve-symbol-reference.spec.ts` but drive `IndexCodeGraph`.
- **Judgment:** Acceptable if this spec owns the resolution _semantics_; consider a `coversSymbol` link to `resolveDependencyFacts` / Pass 2 for clarity. Not an implementation defect.

No contradiction found between verify scenarios and observed behavior for depth/unwrap/overload/throw.

### Test Coverage

All four new verify scenarios have direct tests in `resolve-symbol-reference.spec.ts` (L1684–1869). Additional owner-bias test beyond the delta (L1871).

### Missing Tests

None for the four delta scenarios. Optional: fluent `a().b().c().d()` without intermediate `const` bindings (spec example uses that spelling; tests use assignment chains). Behavior for fluent form depends on adapter-emitted `assignedBindingName` facts — **coverage-gap (low)** if adapters do not emit synthetic bindings for fluent chains.

### Spec Dependency Consistency

Consistent with indexer orchestration and symbol-model/call-fact reason vocabulary. Depends on GraphStore persisting principals and steps for incremental closure — satisfied by graph-store/sqlite/indexer work in this change.

---

## Batch Summary

### Finding counts

| Severity | Count | Keys                                                                                                                                                       |
| -------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critical | **0** | —                                                                                                                                                          |
| High     | **1** | sqlite-graph-store merged v16 vs v17 conflict (spec delta incompleteness)                                                                                  |
| Medium   | **2** | getCallers/getCallees prose understates RETURNS/THROWS; RETURNS/THROWS→`public_bindings` endpoint scenario under-tested                                    |
| Low      | **4** | getSymbolCallers vs getCallers naming; design bm25 arity; PrincipalAmbiguous for unresolved principal refs; resolve-spec ownership / fluent-chain coverage |

| Category                                       | Count                                      |
| ---------------------------------------------- | ------------------------------------------ |
| change-violation (code)                        | 0 hard; 1 mild (PrincipalAmbiguous misuse) |
| spec-ambiguity / spec drift                    | 4                                          |
| coverage-gap                                   | 3 (1 medium, 2 low)                        |
| Supported changed targets (no exception filed) | majority of delta scenarios                |

### Recommendation

1. **Must-fix before archive:** MODIFY `code-graph:sqlite-graph-store` baseline text/verify that still say **version 16** so the merged spec is exclusively **v17**.
2. **Should-fix:** Update graph-store getCallers/getCallees docs to `SYMBOL_DEPENDENCY_RELATION_TYPES`; add a contract/SQLite test for RETURNS/THROWS targeting `public_bindings`.
3. **Nice-to-fix:** Tighten unresolved-principal reason codes; document that return-driven typing is owned by indexer Pass 2 + `resolveDependencyFacts` under the resolve-symbol-reference semantic contract.

**Overall:** Implementation of store/indexer/resolution contracts is largely compliant with the _new_ deltas. The blocking compliance issue in this batch is **spec self-contradiction (v16 leftovers)**, not missing schema/FTS/incoming-deps/principal-resolution code. Exhaustive whole-project `specd-compliance` is not required for this bounded batch; re-run this lite/partial audit after the v16 MODIFY and optional coverage patches.
