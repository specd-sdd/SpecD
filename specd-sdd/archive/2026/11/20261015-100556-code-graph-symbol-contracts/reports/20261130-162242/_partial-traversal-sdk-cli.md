# Partial Compliance Audit — traversal / resolve / SDK / CLI

**Change:** `code-graph-symbol-contracts`  
**State:** verifying  
**Audit mode:** read-only, graph-first, delta-focused  
**Graph:** `stale: false`, `contentFresh: true` (indexed `2026-11-30T15:22:15.683Z`)  
**Neither spec nor code assumed correct.**

**Assigned specs:**

- `code-graph:traversal`
- `code-graph:hotspots`
- `code-graph:resolve-symbol-reference`
- `sdk:run-graph-search`
- `sdk:run-graph-hotspots`
- `sdk:run-graph-impact`
- `cli:graph-search`

**Focus:**

1. Impact recall after RETURNS/THROWS split; shape-member upward propagation; implemented methods / routine-local vars do NOT propagate
2. Hotspots: multi-relation dependent counted once; any cross-workspace row counts once
3. Resolve: call-chain depth 3/4; async unwrap; overload principal; throw factory THROWS
4. SDK search exposes flat `declarationText` only; hotspots/impact omit all new SymbolNode contract fields
5. CLI graph search surfaces `declarationText` across text/json/toon
6. Brief check vs `default:_global/conventions` and architecture layering for code-graph

---

## Verdict

**PASS** — no Critical/High change-violations on the assigned focus contracts. Implementation matches the delta scenarios; remaining issues are Medium/Low **spec drift** / maintainability / minor coverage-shape gaps.

| Metric                                                 | Count |
| ------------------------------------------------------ | ----- |
| Specs audited                                          | 7     |
| Critical / High change-violations                      | 0     |
| Medium findings                                        | 1     |
| Low findings                                           | 4     |
| Delta verify scenarios without meaningful test support | 0     |

---

## Spec: `code-graph:traversal`

### Delta requirements (focus)

1. `getUpstream`, `getDownstream`, `analyzeImpact`, `analyzeResolvedSymbolImpact` MUST use shared `SYMBOL_TRAVERSAL_RELATION_TYPES` (includes `RETURNS`, `THROWS`) so the RETURNS/THROWS split preserves impact recall.
2. Dependents-direction BFS: **shape members** climb to container (+ declaration-merged sibling declarations) at `depth + 1`:
   - Property under type container (`class`/`interface`/`type`/`enum`)
   - Method with `DeclarationOccurrenceForm.Signature`
3. Implemented methods (`Definition`/`Implementation`) and `SymbolKind.Variable` MUST NOT climb.

### Implementation evidence

| Target               | Evidence                                                                                                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared vocab         | `packages/code-graph/src/domain/value-objects/relation-type.ts:39-44` freezes `SYMBOL_TRAVERSAL_RELATION_TYPES`; imported by `get-upstream.ts:21`, `get-downstream.ts:21`, `analyze-impact.ts:31` / used at `:383`, `:839` |
| Shape climb          | `collectShapeMemberContainerIds` (`analyze-impact.ts:58-128`); gated to `upstream`/`both` (`:414-415`, `:848-849`)                                                                                                         |
| Property + container | `SHAPE_CONTAINER_KINDS` + `parentId` (`:36-41`, `:82-88`)                                                                                                                                                                  |
| Method+Signature     | `findLogicalDeclarationsByDeclarationIds` + `DeclarationOccurrenceForm.Signature` (`:91-107`)                                                                                                                              |
| Sibling merge        | `findDeclarations(logicalIds)` adds sibling declaration ids (`:112-125`)                                                                                                                                                   |
| Non-climb            | Variables never candidates; Definition methods fail Signature gate                                                                                                                                                         |

### Test coverage

| Delta verify scenario                                     | Status  | Evidence                                                 |
| --------------------------------------------------------- | ------- | -------------------------------------------------------- |
| Impact recall after RETURNS/THROWS split                  | covered | `traversal.spec.ts:1875-1935` (`analyzeImpact` upstream) |
| Shape Property → container + merged siblings depths 1/2/3 | covered | `traversal.spec.ts:1937-2095`                            |
| Method+Signature climbs                                   | covered | `traversal.spec.ts:2097-2207`                            |
| Implemented method / Variable do not climb                | covered | `traversal.spec.ts:2209+`                                |
| `getUpstream`/`getDownstream` RETURNS/THROWS              | covered | `traversal.spec.ts:177-214`, `:467+`                     |

### Findings

#### Medium — Sibling requirements still enumerate relation sets without RETURNS/THROWS

- **Type:** spec-ambiguity / incomplete delta MODIFY
- **Evidence:** Merged `code-graph:traversal` still says Static type dependency impact uses `CALLS`, `CONSTRUCTS`, `USES_TYPE` (~L134) and Logical-target aggregation continues over `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `EXTENDS`, `IMPLEMENTS`, `OVERRIDES` (~L216), while the new requirement mandates `SYMBOL_TRAVERSAL_RELATION_TYPES` including `RETURNS`/`THROWS`. Implementation follows the shared constant (superset).
- **Judgment:** Spec drift, not an implementation bug. Prefer MODIFY sibling enumerations to the shared constant.

#### Low — Method+Signature climb fails open when declaration lookup throws

- **Type:** resilience / ambiguity
- **Evidence:** empty `catch` around `findLogicalDeclarationsByDeclarationIds` / `findDeclarations` (`analyze-impact.ts:94-98`, `:123-125`). Without forms, Signature methods never climb.
- **Judgment:** Acceptable for minimal stores; production path covered by tests.

---

## Spec: `code-graph:hotspots`

### Delta requirements (focus)

1. Incoming deps via `GraphStore.getIncomingSymbolDependencies()` covering `SYMBOL_DEPENDENCY_RELATION_TYPES` (`CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, `THROWS`).
2. Deduplicate by risk-unit key `dependentLogicalId ?? dependentSymbolId` (multi-relation / overload siblings count once).
3. Cross-workspace if **any** linking row for that unit is cross-workspace; still count once.

### Implementation evidence

| Target           | Evidence                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| Incoming deps    | `compute-hotspots.ts:145` → `store.getIncomingSymbolDependencies()`                                           |
| Risk-unit dedupe | `compute-hotspots.ts:173-213` (`riskUnitKey`; OR-merge `isCrossWorkspace`)                                    |
| Counts           | sameWs/crossWs from unique units (`:215-227`)                                                                 |
| Layering         | Pure domain service in `domain/services/`; dependencies are domain ports/VOs (named export `computeHotspots`) |

### Test coverage

| Scenario                                              | Status  | Evidence                                                                                  |
| ----------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------- |
| CALLS+RETURNS (+ overload sibling) counted once       | covered | `compute-hotspots.spec.ts:622-669` → `directCallers === 1`                                |
| Mixed same/cross-workspace unit counted once as cross | covered | `compute-hotspots.spec.ts:671-729` → `directCallers === 0`, `crossWorkspaceCallers === 1` |

### Findings

#### Low — Output prose still says “caller” while units include RETURNS/THROWS

- **Type:** terminology soft-drift
- **Judgment:** Field name `directCallers` retained; Distinct-dependent requirement is authoritative. Soften wording optionally.

---

## Spec: `code-graph:resolve-symbol-reference`

### Delta requirements (focus)

Return principal resolution + return-driven binding typing:

1. Chain depth ≤ 3; depth 4 → no edge + `inference-depth-exceeded`
2. Async unwrap: `returnPrincipalRequiresUnwrap` + `unwrappedAtCallSite`; missing unwrap → no CALLS + `unwrap-required-missing`
3. Overload: disagreeing signature principals → no binding type + `overload-return-mismatch`
4. `throw factory()` → `THROWS` to callee’s return principal

### Implementation evidence

| Target              | Evidence                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Depth budget        | `scoped-binding-environment.ts:227` `MAX_RETURN_INFERENCE_DEPTH = 3`; exceed path `:345-349` emits `RETURN_INFERENCE_REASONS.DepthExceeded` |
| Unwrap gate         | `:370-376` → `UnwrapRequiredMissing`                                                                                                        |
| Throw factory       | `:419-459` emits CALLS to factory + THROWS to return principal (`throw-factory:return-principal`)                                           |
| Adapter unwrap fact | TS adapter sets `unwrappedAtCallSite` (`typescript-language-adapter.ts:3730-3743`)                                                          |
| Reason constants    | `call-fact.ts` (`inference-depth-exceeded`, etc.)                                                                                           |

### Test coverage

| Scenario                                                       | Status                        | Evidence                                     |
| -------------------------------------------------------------- | ----------------------------- | -------------------------------------------- |
| Depth 1–3 resolves; depth 4 records `inference-depth-exceeded` | covered (binding-chain shape) | `resolve-symbol-reference.spec.ts:1684-1757` |
| Async unwrap accept / reject                                   | covered                       | `:1759-1792`                                 |
| Overload unanimous vs mismatch                                 | covered                       | `:1794-1841`                                 |
| Throw factory → THROWS                                         | covered                       | `:1843-1869`                                 |

### Findings

#### Low — Verify scenario frames `a().b().c().d()`; tests use assignment chains

- **Type:** coverage-gap (shape) / not a behavioral miss
- **Evidence:** Requirement text explicitly covers both direct chains (`repo.load(id).archive()`) and bindings initialized from typed bindings. Tests exercise sequential `const a = start(); const b = a.next(); …` rather than a single `a().b().c().d()` expression.
- **Judgment:** Contract satisfied for the binding-chain path; optional direct-chain fixture would mirror the verify wording more tightly.

---

## Spec: `sdk:run-graph-search`

### Delta requirements (focus)

Project each hit to flat summary with optional `declarationText`; do **not** expose `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`.

### Implementation evidence

| Target                   | Evidence                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| Hit projection allowlist | `run-graph-search.ts:288-308` copies only summary fields + conditional `declarationText` |
| Shared helper            | `projectGraphSearchSymbolSummary` in `graph-symbol-summary.ts:61-69`                     |
| Leak prevention          | Contract fields never copied                                                             |

**Graph note:** `graph impact --symbol projectGraphSearchSymbolSummary --direction dependents` reports **0** direct dependents — `runGraphSearch` inlines the same shape instead of calling the helper.

### Test coverage

| Scenario                                                    | Status  | Evidence                           |
| ----------------------------------------------------------- | ------- | ---------------------------------- |
| `declarationText` present; six other contract fields absent | covered | `run-graph-search.spec.ts:373-450` |

### Findings

#### Low — Search projection duplicates `projectGraphSearchSymbolSummary`

- **Type:** maintainability (behavior OK today)
- **Judgment:** Observable contract holds. Prefer calling the helper to avoid dual paths.

---

## Spec: `sdk:run-graph-hotspots`

### Delta requirements (focus)

Stable symbol summary only (`id`…`comment`); **none** of the seven new contract fields (including `declarationText`) may leak.

### Implementation evidence

| Target                  | Evidence                                                               |
| ----------------------- | ---------------------------------------------------------------------- |
| Projection              | `run-graph-hotspots.ts:115` → `projectGraphSymbolSummary(e.symbol, …)` |
| Helper strips contracts | `graph-symbol-summary.ts:35-52`                                        |

### Test coverage

| Scenario                                      | Status  | Evidence                          |
| --------------------------------------------- | ------- | --------------------------------- |
| Hotspot entry omits all seven contract fields | covered | `run-graph-hotspots.spec.ts:214+` |

### Findings

None material.

---

## Spec: `sdk:run-graph-impact`

### Delta requirements (focus)

Same stable summary for `candidates[].symbol`, physical-only `declaration`, and deprecated resolved `symbol`; no seven contract fields.

### Implementation evidence

| Target                    | Evidence                                                    |
| ------------------------- | ----------------------------------------------------------- |
| Ambiguous candidates      | `run-graph-impact.ts:732` `projectGraphSymbolSummary`       |
| Physical-only             | `:831` `projectGraphSymbolSummary`                          |
| Deprecated display symbol | `:781-803` manual `GraphSymbolSummary` (no contract fields) |

### Test coverage

| Scenario                                                             | Status  | Evidence                         |
| -------------------------------------------------------------------- | ------- | -------------------------------- |
| No contract fields across ambiguous / physical-only / resolved slots | covered | `run-graph-impact.spec.ts:1207+` |

### Findings

#### Low — Deprecated `symbol` summary built ad hoc

- **Type:** maintainability
- **Judgment:** Satisfies non-leak; slight inconsistency with helper-based paths.

---

## Spec: `cli:graph-search`

### Delta requirements (focus)

Surface flat `declarationText` in `text` / `json` / `toon`; update CLI schema + `docs/cli/graph.md`; no other internal contract fields in serialized output.

### Implementation evidence

| Target             | Evidence                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| Delegation         | `packages/cli/src/commands/graph/search.ts` → `runGraphSearch`                                                 |
| Text rendering     | `:304-317` prints `declarationText` when present                                                               |
| Structured formats | SDK projected result passed through `output(result, fmt)`                                                      |
| Help schema        | `:141` `hits: Array<{ symbol: GraphSearchSymbolSummary, ... }>`                                                |
| Docs               | `docs/cli/graph.md:~102` documents `GraphSearchSymbolSummary` + `declarationText` and excluded contract fields |

### Test coverage

| Scenario                                                                | Status  | Evidence                                                  |
| ----------------------------------------------------------------------- | ------- | --------------------------------------------------------- |
| text / json / toon show `declarationText`; other contract fields absent | covered | `packages/cli/test/commands/graph-search.spec.ts:821-930` |

### Findings

#### Low — Help schema names the type but does not enumerate `declarationText`

- **Type:** documentation completeness
- **Judgment:** Docs satisfy the delta; help is weaker. Optional expand.

---

## Global conventions & architecture (brief)

Checked against `default:_global/conventions` (strict TS, ESM, named exports) and `default:_global/architecture` (hexagonal layering):

| Check                                                                                                                   | Result                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Named exports on public surfaces (`SYMBOL_TRAVERSAL_RELATION_TYPES`, `computeHotspots`, SDK projectors, CLI registrars) | No `export default` on audited surfaces                                                                                                       |
| Domain purity for traversal/hotspots                                                                                    | `computeHotspots` / `analyzeImpact` / `getUpstream`/`getDownstream` / return-driven typing live in `domain/services`; store I/O via ports     |
| Resolve use case                                                                                                        | Application use case + domain `scoped-binding-environment`; adapters emit facts (`unwrappedAtCallSite`) in infrastructure — correct direction |
| SDK boundary                                                                                                            | Orchestration projects away raw `SymbolNode` contracts; does not re-export infrastructure                                                     |
| Change deltas vs conventions                                                                                            | No contradiction observed (no default-export APIs, no domain→infra imports introduced by these focus deltas)                                  |

---

## Focus checklist

| Focus item                                                                       | Result                                                               |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1. Impact recall RETURNS/THROWS + shape climb + no climb for impl methods/locals | **PASS** (impl + tests)                                              |
| 2. Hotspots multi-relation / cross-ws once                                       | **PASS**                                                             |
| 3. Resolve depth 3/4, unwrap, overload, throw factory THROWS                     | **PASS** (depth scenario shape slightly differs from verify wording) |
| 4. SDK search `declarationText` only; hotspots/impact omit contracts             | **PASS**                                                             |
| 5. CLI text/json/toon `declarationText`                                          | **PASS**                                                             |
| Conventions / layering                                                           | **PASS** (no contradiction)                                          |

---

## Recommendation

Consumer/traversal/resolve batch is **implementation-ready** for the assigned focus. Before archive, prefer reconciling the Medium sibling relation-list drift in `code-graph:traversal` (MODIFY older enumerations to `SYMBOL_TRAVERSAL_RELATION_TYPES`). Optional: route `runGraphSearch` through `projectGraphSearchSymbolSummary`; add a literal chained-call depth fixture.

Exhaustive whole-project `specd-compliance` is **not** required solely due to these findings.
