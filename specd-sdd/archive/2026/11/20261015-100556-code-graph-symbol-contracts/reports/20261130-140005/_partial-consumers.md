# Partial: consumers

Change: `code-graph-symbol-contracts`  
Audit mode: read-only, graph-first, delta-focused  
Specs: `code-graph:traversal`, `code-graph:hotspots`, `sdk:run-graph-search`, `sdk:run-graph-hotspots`, `sdk:run-graph-impact`, `cli:graph-search`  
Focus: shared relation vocabulary (RETURNS/THROWS), member→container impact climb, distinct-dependent hotspots, contract-aware search projection, SDK summary vs raw `SymbolNode`, CLI output schema, tests  
Neither spec nor code assumed correct.

---

## Spec: code-graph:traversal

### Requirements Summary

Delta adds **Shared relation vocabulary and shape-member-to-container impact propagation**:

1. `getUpstream`, `getDownstream`, `analyzeImpact`, and `analyzeResolvedSymbolImpact` MUST use `SYMBOL_TRAVERSAL_RELATION_TYPES` (dependency set + hierarchy), including `RETURNS` and `THROWS`, so splitting those edges out of `USES_TYPE`/`CONSTRUCTS` preserves impact recall.
2. In dependents/`upstream` BFS, when a **shape member** is reached — (a) `Property` under a type container (`class`/`interface`/`type`/`enum`), or (b) `Method` with `DeclarationOccurrenceForm.Signature` — climb via `parentId` to the container at `depth + 1`, including declaration-merged sibling container declarations.
3. Implemented methods (`Definition`/`Implementation`) and `Variable` locals MUST NOT climb.

### Implementation Status

**Implemented** against the delta reading.

| Target                         | Evidence                                                                                                                                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared vocab import            | `packages/code-graph/src/domain/value-objects/relation-type.ts:39-44` freezes `SYMBOL_TRAVERSAL_RELATION_TYPES`; `get-upstream.ts:21`, `get-downstream.ts:21`, `analyze-impact.ts:383` / `:839` pass it into batch / `queryImpactFrontier` |
| RETURNS/THROWS in frontier     | In-memory and SQLite frontiers filter by supplied `relationTypes` (`in-memory-graph-store.ts:604-611`; `sqlite-graph-database.ts:647+`)                                                                                                    |
| Shape-member climb             | `collectShapeMemberContainerIds` (`analyze-impact.ts:58-128`); invoked only for `upstream`/`both` (`:413-416`, `:847-850`)                                                                                                                 |
| Property + type-container gate | `SHAPE_CONTAINER_KINDS` + `parentId` check (`:36-41`, `:82-88`)                                                                                                                                                                            |
| Method+Signature gate          | `findLogicalDeclarationsByDeclarationIds` + `DeclarationOccurrenceForm.Signature` (`:91-107`)                                                                                                                                              |
| Sibling merge expansion        | `findDeclarations(logicalIds)` adds sibling declaration symbol ids (`:112-125`)                                                                                                                                                            |
| Non-climb                      | Variables never candidates; Definition methods fail Signature check (tests assert `service` absent)                                                                                                                                        |

### Discrepancies (Critical/High/Medium/Low)

#### Medium — Sibling requirements still enumerate relation sets without RETURNS/THROWS

- **Type:** spec-ambiguity / incomplete delta MODIFY
- **Evidence:** Merged `code-graph:traversal` still says Static type dependency impact uses `CALLS`, `CONSTRUCTS`, `USES_TYPE` (preview ~L134) and Logical-target aggregation continues over `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `EXTENDS`, `IMPLEMENTS`, `OVERRIDES` (preview ~L216 / base `specs/code-graph/traversal/spec.md:133,215`). The new requirement mandates `SYMBOL_TRAVERSAL_RELATION_TYPES` including `RETURNS`/`THROWS`. Implementation follows the new constant (superset).
- **Judgment:** Spec drift, not an implementation bug. Delta should MODIFY those sibling lists (or replace them with “all of `SYMBOL_TRAVERSAL_RELATION_TYPES`”) so readers cannot treat the older enumerations as authoritative.

#### Low — Method+Signature climb fails open when declaration lookup throws

- **Type:** spec-ambiguity / resilience choice
- **Evidence:** `collectShapeMemberContainerIds` empty-`catch`es `findLogicalDeclarationsByDeclarationIds` / `findDeclarations` (`analyze-impact.ts:94-98`, `:123-125`). Without declaration forms, Signature methods never climb.
- **Judgment:** Acceptable for minimal stores lacking reference facts; production SQLite+facts path is covered by tests. Document or fail loudly if Signature climb is required whenever methods exist.

### Test Coverage

| Scenario (delta verify)                             | Status  | Evidence                                                                                          |
| --------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| Impact recall after RETURNS/THROWS split            | covered | `packages/code-graph/test/domain/services/traversal.spec.ts:1799-1859` (`analyzeImpact` upstream) |
| Property → container + merged siblings depths 1/2/3 | covered | `traversal.spec.ts:1861-2019`                                                                     |
| Method+Signature climbs to interface                | covered | `traversal.spec.ts:2021-2131`                                                                     |
| Implemented method / Variable do not climb          | covered | `traversal.spec.ts:2133-2273`                                                                     |

### Missing Tests

1. **coverage-gap (medium):** Requirement text also binds `getUpstream` / `getDownstream` to `SYMBOL_TRAVERSAL_RELATION_TYPES`, but delta verify scenarios only exercise `analyzeImpact` / `analyzeResolvedSymbolImpact`. No test found that `getUpstream(store, Change.id)` returns a `RETURNS` dependent (or `getDownstream` walks a `RETURNS`/`THROWS` edge). A hardcoded CALLS-only regression in upstream/downstream helpers would not be caught by current cases.
2. **coverage-gap (low):** No explicit test that `direction: 'downstream'` alone never climbs shape members (implementation gates on `upstream`/`both`; scenario omitted).

### Spec Dependency Consistency

Depends on `code-graph:symbol-model` shared relation sets and declaration forms. Aligns with store `queryImpactFrontier(relationTypes)`. **Inconsistent** with unmodified sibling relation enumerations inside the same traversal spec (see Medium above).

---

## Spec: code-graph:hotspots

### Requirements Summary

Delta adds **Distinct-dependent scoring across symbol-dependency relations**:

1. Obtain incoming deps via `GraphStore.getIncomingSymbolDependencies()` covering `SYMBOL_DEPENDENCY_RELATION_TYPES` (`CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, `THROWS`).
2. Deduplicate per target by risk-unit key `dependentLogicalId ?? dependentSymbolId`.
3. Cross-workspace if **any** linking row for that unit is cross-workspace; still count once.
4. Preserve existing weights, hierarchy, and default views.

### Implementation Status

**Implemented.**

| Target                           | Evidence                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Incoming deps API                | `compute-hotspots.ts:145` → `store.getIncomingSymbolDependencies()`                                                  |
| Risk-unit dedupe                 | `compute-hotspots.ts:173-213` (`riskUnitKey = dependentLogicalId ?? dependentSymbolId`; OR-merge `isCrossWorkspace`) |
| Counts                           | sameWs/crossWs from unique units (`:215-227`); `directCallers`/`crossWorkspaceCallers` remain output fields          |
| Domain still embeds `SymbolNode` | `hotspot-result.ts:22-23` — correct for this domain spec; SDK projects away contracts                                |

### Discrepancies (Critical/High/Medium/Low)

#### Low — Output prose still says “caller” while units include RETURNS/THROWS

- **Type:** spec-ambiguity (terminology)
- **Evidence:** Output requirement still describes `directCallers` as same-workspace **caller** count; Distinct-dependent expands counting to all five dependency relation types. Implementation + new tests match the distinct-dependent reading.
- **Judgment:** Soften Output wording to “distinct dependents (risk units)” or keep “directCallers” as a legacy field name with updated definition.

### Test Coverage

| Scenario                                              | Status  | Evidence                                                                                        |
| ----------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------- |
| CALLS+RETURNS (+ overload sibling) counted once       | covered | `compute-hotspots.spec.ts:622-669` expects `directCallers === 1`                                |
| Mixed same/cross-workspace unit counted once as cross | covered | `compute-hotspots.spec.ts:671-729` expects `directCallers === 0`, `crossWorkspaceCallers === 1` |

### Missing Tests

None material for the two delta verify scenarios. Optional: CONSTRUCTS/USES_TYPE/THROWS-only multi-edge dedupe (behavior covered by shared key logic + CALLS+RETURNS case).

### Spec Dependency Consistency

Consistent with `graph-store` incoming-deps port and `symbol-model` `SYMBOL_DEPENDENCY_RELATION_TYPES`. Domain `HotspotEntry.symbol: SymbolNode` intentionally differs from SDK summary projection (next specs).

---

## Spec: sdk:run-graph-search

### Requirements Summary

Delta adds **Explicit symbol summary with declarationText**: project each hit to a flat summary including optional `declarationText`; do **not** expose the other six contract fields (`returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`).

### Implementation Status

**Implemented** (behavioral).

| Target          | Evidence                                                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Hit projection  | `run-graph-search.ts:288-308` explicit field allowlist + conditional `declarationText`                                             |
| Shared helper   | `projectGraphSearchSymbolSummary` in `graph-symbol-summary.ts:61-69` — **not called** by `run-graph-search.ts` (duplicated inline) |
| Leak prevention | Only listed fields copied; contract fields omitted                                                                                 |

Contract-aware FTS ranking itself is owned by store/indexer specs; this consumer correctly forwards `provider.search` results and projects paths/`declarationText`.

### Discrepancies (Critical/High/Medium/Low)

#### Low — Search projection duplicates `projectGraphSearchSymbolSummary` instead of using it

- **Type:** change-violation risk / maintainability (not currently behavioral)
- **Evidence:** `rg` shows `projectGraphSearchSymbolSummary` only defined in `graph-symbol-summary.ts`; `run-graph-search.ts` inlines the same shape. Tasks 5.3 introduced the shared helper for search+hotspots+impact.
- **Judgment:** Observable contract currently holds (tests pass). Drift risk if one path gains/drops a field. Prefer calling the helper (and aligning optional vs always-present `parentId`/`endLine` semantics).

### Test Coverage

| Scenario                                            | Status  | Evidence                                                           |
| --------------------------------------------------- | ------- | ------------------------------------------------------------------ |
| declarationText present; six contract fields absent | covered | `packages/sdk/test/orchestration/run-graph-search.spec.ts:373-450` |

### Missing Tests

1. **coverage-gap (low):** No direct unit test of `projectGraphSearchSymbolSummary` (dead for production call graph today).

### Spec Dependency Consistency

Depends on `code-graph:composition` search surface and symbol-model contract fields. Aligns with `cli:graph-search` consuming projected summaries.

---

## Spec: sdk:run-graph-hotspots

### Requirements Summary

Delta adds **Explicit stable symbol summary**: replace embedded raw `SymbolNode` with flat summary (`id`…`comment` only); none of the seven new contract fields (including `declarationText`) may leak.

### Implementation Status

**Implemented.**

| Target                  | Evidence                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| Projection              | `run-graph-hotspots.ts:115` → `projectGraphSymbolSummary(e.symbol, projectRelativePath)` |
| Helper strips contracts | `graph-symbol-summary.ts:35-52` copies only stable fields                                |

### Discrepancies (Critical/High/Medium/Low)

None material. Domain hotspots still return `SymbolNode` (per `code-graph:hotspots`); SDK boundary performs the required projection.

### Test Coverage

| Scenario                                      | Status  | Evidence                                                        |
| --------------------------------------------- | ------- | --------------------------------------------------------------- |
| Hotspot entry omits all seven contract fields | covered | `run-graph-hotspots.spec.ts:214+` (`symbol contracts` describe) |

### Missing Tests

None for the delta scenario.

### Spec Dependency Consistency

Consistent with `code-graph:hotspots` (domain SymbolNode → SDK summary) and shared helper used by impact.

---

## Spec: sdk:run-graph-impact

### Requirements Summary

Delta adds **Explicit stable symbol summary** for `candidates[].symbol`, physical-only `declaration`, and deprecated resolved `symbol` — same stable field set; no seven contract fields.

### Implementation Status

**Implemented.**

| Target                    | Evidence                                                             |
| ------------------------- | -------------------------------------------------------------------- |
| Ambiguous candidates      | `run-graph-impact.ts:732` `projectGraphSymbolSummary`                |
| Physical-only affected    | `:831` `projectGraphSymbolSummary(target.declaration, …)`            |
| Deprecated display symbol | `:781-803` manually builds `GraphSymbolSummary` (no contract fields) |
| AffectedSymbol rows       | Project path fields only (`:854-858`) — not raw SymbolNode           |

### Discrepancies (Critical/High/Medium/Low)

#### Low — Deprecated `symbol` summary built ad hoc instead of `projectGraphSymbolSummary`

- **Type:** maintainability (behavior OK)
- **Evidence:** Logical/public resolved path constructs `sym` manually (`:781-803`) with `parentId: undefined`, `comment: undefined`, rather than projecting a hydrated SymbolNode via the helper.
- **Judgment:** Satisfies “no contract leak” and display-only rules; slight inconsistency with ambiguous/physical-only paths. Not a functional defect.

### Test Coverage

| Scenario                                                             | Status  | Evidence                         |
| -------------------------------------------------------------------- | ------- | -------------------------------- |
| No contract fields across ambiguous / physical-only / resolved slots | covered | `run-graph-impact.spec.ts:1207+` |

### Missing Tests

None for the delta scenario.

### Spec Dependency Consistency

Consistent with `code-graph:traversal` impact results and summary helper shared with hotspots.

---

## Spec: cli:graph-search

### Requirements Summary

Delta adds **Declaration text in search output**: surface flat `declarationText` from `runGraphSearch` in `text`/`json`/`toon`; update CLI output schema and `docs/cli/graph.md` to the explicit summary shape (not raw `SymbolNode`).

### Implementation Status

**Implemented.**

| Target             | Evidence                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Delegation         | `packages/cli/src/commands/graph/search.ts:271` `runGraphSearch(...)`                                                |
| Text rendering     | `:304-317` prints `declarationText` when present                                                                     |
| Structured formats | `:else output(result, fmt)` passes SDK result through (`~:410`) — inherits projection                                |
| Help schema        | `:141` `hits: Array<{ symbol: GraphSearchSymbolSummary, ... }>`                                                      |
| Docs               | `docs/cli/graph.md:~102` documents `GraphSearchSymbolSummary` + `declarationText` and names excluded contract fields |

### Discrepancies (Critical/High/Medium/Low)

#### Low — CLI help schema names the type but does not enumerate `declarationText`

- **Type:** partial documentation completeness
- **Evidence:** Help block references `GraphSearchSymbolSummary` without listing fields; `docs/cli/graph.md` fully describes `declarationText` and non-leakage.
- **Judgment:** Meets “update schema + docs” at docs; help is weaker. Optional: expand help to mention `declarationText?: string` explicitly.

### Test Coverage

| Scenario                                                              | Status  | Evidence                                                  |
| --------------------------------------------------------------------- | ------- | --------------------------------------------------------- |
| text / json / toon show declarationText; other contract fields absent | covered | `packages/cli/test/commands/graph-search.spec.ts:821-930` |

Note: CLI tests mock provider search with contract fields present; stripping is asserted on CLI stdout, which exercises SDK projection through the command path.

### Missing Tests

None for the delta verify scenario. Contract-aware FTS ranking remains out of scope here (store/indexer).

### Spec Dependency Consistency

Depends on `sdk:run-graph-search`. Consistent. No CLI re-introduction of raw `SymbolNode` observed.

---

## Batch Summary

| Metric                                      | Count |
| ------------------------------------------- | ----- |
| Specs audited                               | 6     |
| Critical discrepancies                      | 0     |
| High discrepancies                          | 0     |
| Medium discrepancies                        | 2     |
| Low discrepancies                           | 5     |
| Coverage gaps (medium)                      | 1     |
| Coverage gaps (low)                         | 3     |
| Delta verify scenarios unsupported by tests | 0     |

### Medium findings (unique)

1. **`code-graph:traversal`:** Sibling requirements still omit `RETURNS`/`THROWS` from enumerated relation lists while the new shared-vocab requirement includes them (spec drift; implementation uses shared constant).
2. **`code-graph:traversal` coverage:** `getUpstream`/`getDownstream` bound by requirement to shared vocab but lack RETURNS/THROWS recall tests (only impact paths covered).

### Low findings (unique)

1. Method+Signature climb swallows declaration-lookup errors.
2. Hotspots “caller” wording vs all-dependency risk units.
3. `runGraphSearch` duplicates `projectGraphSearchSymbolSummary`.
4. Impact deprecated `symbol` summary built ad hoc.
5. CLI help schema does not spell out `declarationText` (docs do).

### Recommendation

**Consumer batch is implementation-ready for the delta scenarios.** No Critical/High implementation violations found for RETURNS/THROWS recall, shape-member climb, hotspot risk-unit dedupe, or SDK/CLI summary isolation.

Before archive, prefer:

1. MODIFY traversal sibling relation enumerations to `SYMBOL_TRAVERSAL_RELATION_TYPES` (or list RETURNS/THROWS).
2. Add `getUpstream`/`getDownstream` RETURNS/THROWS recall tests.
3. Optionally route `runGraphSearch` through `projectGraphSearchSymbolSummary` to eliminate dual projection paths.

Contract-aware FTS weighting is correctly out of scope for this consumer batch (covered under store/indexer). Exhaustive whole-project `specd-compliance` is **not** required solely due to these findings; fix/reconcile and re-run change-lite is enough.
