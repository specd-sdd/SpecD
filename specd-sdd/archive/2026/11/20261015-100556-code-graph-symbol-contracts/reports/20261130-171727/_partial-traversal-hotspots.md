# Partial Audit: traversal / hotspots / resolve-symbol-reference

**Change:** `code-graph-symbol-contracts`  
**Assigned specs:** `code-graph:traversal`, `code-graph:hotspots`, `code-graph:resolve-symbol-reference`  
**Mode:** read-only change compliance (recheck after Medium remediation)  
**Date:** 2026-11-30  
**Report:** `reports/20261130-171727/_partial-traversal-hotspots.md`  
**Merged via:** `node packages/cli/dist/index.js changes spec-preview code-graph-symbol-contracts <specId>`

## Verdict

No Critical / High / Medium open on these three specs. Prior Medium (sibling / Static / Logical enumerations omitting `RETURNS`/`THROWS`) is **RESOLVED** in merged prose and matched by shared-constant imports. Distinct-dependent hotspot scoring and return-principal depth/signature behaviors match merged verify. Soft maintainability leftovers remain dismissed Low/info per tasks §8.5.

---

## Prior Medium recheck — traversal sibling / RETURNS·THROWS

| Check                                                                                                   | Status       | Evidence                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sibling / shared-vocab requirement cites `SYMBOL_TRAVERSAL_RELATION_TYPES` including `RETURNS`/`THROWS` | **RESOLVED** | Merged `code-graph:traversal` — Requirement _Shared relation vocabulary and shape-member-to-container impact propagation_ opens with shared constant “(including `RETURNS` and `THROWS`)” |
| Static type dependency impact enumerates `RETURNS`/`THROWS` (or cites shared constant)                  | **RESOLVED** | Merged: cites `SYMBOL_TRAVERSAL_RELATION_TYPES` and bullet list `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, `THROWS`; forbids hardcoded subset omitting them                           |
| Logical-target aggregation enumerates full set including `RETURNS`/`THROWS`                             | **RESOLVED** | Merged: `SYMBOL_TRAVERSAL_RELATION_TYPES` … (`CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, `THROWS`, `EXTENDS`, `IMPLEMENTS`, `OVERRIDES`)                                               |
| `analyzeImpact` / `getUpstream` / `getDownstream` import shared constant                                | **RESOLVED** | `analyze-impact.ts:31,383,839`; `get-upstream.ts:6,21`; `get-downstream.ts:6,21` → `SYMBOL_TRAVERSAL_RELATION_TYPES`                                                                      |
| Constant content                                                                                        | OK           | `relation-type.ts:39-44` freezes dependency five + `EXTENDS`/`IMPLEMENTS`/`OVERRIDES`                                                                                                     |

Shape-member climb (container + declaration-merged siblings; no climb for Definition/Implementation methods or Variable locals) remains implemented in `collectShapeMemberContainerIds` (`analyze-impact.ts:58-128`) and covered in `traversal.spec.ts` (Property siblings ~1937; Method+Signature ~2097; no-climb ~2209; RETURNS/THROWS recall ~1875).

---

## Spec: `code-graph:traversal`

### Delta focus

1. Shared `SYMBOL_TRAVERSAL_RELATION_TYPES` for upstream / downstream / impact (incl. `RETURNS`/`THROWS`).
2. Dependents-direction shape-member → container climb + sibling physical declarations.
3. Impact recall after RETURNS/THROWS split from USES_TYPE/CONSTRUCTS.

### Implementation matrix

| Target                                 | Result    | Evidence                                                                                                                                    |
| -------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared relation list                   | supported | Upstream/downstream batch helpers pass `SYMBOL_TRAVERSAL_RELATION_TYPES` into `getIncomingSymbolRelations` / `getOutgoingSymbolRelations`   |
| Impact BFS relation filter             | supported | `analyze-impact.ts` both direction paths set `relationTypes: SYMBOL_TRAVERSAL_RELATION_TYPES` (Imports stay separate file edges — expected) |
| Shape-member Property climb + siblings | supported | `collectShapeMemberContainerIds`; `findDeclarations` expands logical containers                                                             |
| Method+Signature only                  | supported | Form gate via `findLogicalDeclarationsByDeclarationIds` + `DeclarationOccurrenceForm.Signature`                                             |
| No climb Definition/Variable           | supported | Spec + test `does not climb from implemented methods or Variable locals`                                                                    |

### Test coverage

| Merged verify scenario                       | Coverage                                                                                  |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Impact recall after RETURNS and THROWS split | covered — `traversal.spec.ts` `preserves impact recall for RETURNS and THROWS dependents` |
| Shape member → container + siblings          | covered — Property + sibling depths 1/2/3                                                 |
| Method+Signature climb / no Definition climb | covered                                                                                   |

### Findings

None blocking.

**Dismissed Low/info (unchanged by intent):** Method+Signature climb fails open when declaration lookup throws (empty `catch` → no form → no climb). Acceptable for minimal stores; production path tested. Tasks §8.5 maintainability skip.

---

## Spec: `code-graph:hotspots`

### Delta focus — Distinct-dependent scoring

Merged requirement: incoming deps via `getIncomingSymbolDependencies()` over `SYMBOL_DEPENDENCY_RELATION_TYPES`; dedupe by `dependentLogicalId ?? dependentSymbolId`; any cross-workspace row marks the unit cross-workspace once.

### Implementation matrix

| Target                           | Result    | Evidence                                                                                                                          |
| -------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Batch incoming deps              | supported | `compute-hotspots.ts:145` → `store.getIncomingSymbolDependencies()`                                                               |
| Store covers five relation types | supported | `sqlite-graph-database.ts:1109+` `WHERE r.type IN (...SYMBOL_DEPENDENCY_RELATION_TYPES)` + `dependent_logical_id` LEFT JOIN       |
| Risk-unit dedupe                 | supported | `compute-hotspots.ts:202-212` (`riskUnitKey`; OR-merge `isCrossWorkspace`)                                                        |
| Counts once same / once cross    | supported | `:215-227` iterate unique units into `sameWs` / `crossWs`                                                                         |
| Output field mapping             | supported | `directCallers: sameWs`, `crossWorkspaceCallers: crossWs` (`:289-290`) — semantic unit is distinct-dependent, field name retained |

### Test coverage

| Merged verify scenario                                     | Coverage                                                                    |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| CALLS+RETURNS (+ overload sibling) → `directCallers === 1` | covered — `compute-hotspots.spec.ts:622-669`                                |
| Mixed same/cross rows → once as cross                      | covered — `:671-729` (`directCallers === 0`, `crossWorkspaceCallers === 1`) |

### Findings

None blocking.

**Dismissed Low/info (unchanged by intent):** Output / risk prose still says “caller” / field `directCallers` while units include RETURNS/THROWS dependents. Distinct-dependent requirement is authoritative; terminology soft-drift intentionally skipped (tasks §8.5).

---

## Spec: `code-graph:resolve-symbol-reference`

### Delta focus — Return principal / depth / signature climb

Merged verify:

1. Depth ≤ 3 resolves; step 4 → no edge + `inference-depth-exceeded`
2. Async unwrap gate (`returnPrincipalRequiresUnwrap` + `unwrappedAtCallSite`)
3. Overload `signature` occurrences govern principal; disagreement → `overload-return-mismatch`
4. `throw factory()` → `THROWS` to return principal

### Implementation matrix

| Target                       | Result    | Evidence                                                                                                        |
| ---------------------------- | --------- | --------------------------------------------------------------------------------------------------------------- |
| Depth budget 3               | supported | `scoped-binding-environment.ts:227` `MAX_RETURN_INFERENCE_DEPTH = 3`; exceed emits `DepthExceeded` (`:345-349`) |
| Signature-governed principal | supported | `index-code-graph.ts:1743-1746` prefers `signatureDecls` when present, else all decls; unanimous principal only |
| Unwrap gate                  | supported | `scoped-binding-environment.ts:370-376` → `UnwrapRequiredMissing`                                               |
| Throw factory → THROWS       | supported | return-driven throw path emits THROWS to principal (tests `:1843-1869`)                                         |
| Reason vocabulary            | supported | `call-fact.ts` `RETURN_INFERENCE_REASONS` (`inference-depth-exceeded`, `overload-return-mismatch`, …)           |

### Test coverage

| Merged verify scenario               | Coverage                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| Depth 1–3 / depth 4 stop             | covered — `resolve-symbol-reference.spec.ts:1684-1757` (assignment-chain fixture) |
| Async unwrap accept/reject           | covered — `:1759-1792`                                                            |
| Overload signatures agree / disagree | covered — `:1794-1841`                                                            |
| Throw factory THROWS                 | covered — `:1843-1869`                                                            |

### Findings

None blocking.

**Dismissed Low/info (unchanged by intent):** Verify wording uses fluent `a().b().c().d()`; tests use sequential typed bindings. Spec text also allows bindings initialized from previously typed bindings — behavioral contract satisfied; optional fluent fixture would mirror verify wording more tightly.

---

## Soft maintainability leftovers (dismissed)

Per user rule 6 and tasks §8.5 (“skip maintainability-only items”):

| Item                                                                                        | Severity | Disposition                                      |
| ------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------ |
| `directCallers` naming vs RETURNS/THROWS units                                              | info     | dismissed — field retained by design             |
| Unused / duplicate search projection helpers (out of primary surface for these three specs) | info     | dismissed if still present — not a contract miss |
| Method+Signature fail-open on missing declaration forms                                     | info     | dismissed — intentional minimal-store fallback   |

---

## Counts

| Severity                          | Open  | Notes                                           |
| --------------------------------- | ----- | ----------------------------------------------- |
| Critical                          | **0** |                                                 |
| High                              | **0** |                                                 |
| Medium                            | **0** | prior Medium → resolved                         |
| Low (in-scope blocking)           | **0** |                                                 |
| Low/info dismissed soft leftovers | **3** | naming / fail-open / fluent-vs-assignment shape |

**Checked targets (approx.):** traversal shared-vocab + shape-member + recall; hotspots distinct-dependent (2 scenarios); resolve return-principal (4 scenarios).  
**Supported / clean:** all assigned delta targets above.  
**Change-violations:** 0.
