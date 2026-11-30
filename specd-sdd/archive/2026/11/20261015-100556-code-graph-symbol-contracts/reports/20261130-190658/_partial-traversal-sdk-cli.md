# Partial Compliance Recheck — traversal / hotspots / resolve / SDK / CLI

**Change:** `code-graph-symbol-contracts`  
**Report:** `specd-sdd/changes/20261015-100556-code-graph-symbol-contracts/reports/20261130-190658/_partial-traversal-sdk-cli.md`  
**Mode:** read-only recheck (delta-first); no code/spec modifications  
**CLI:** `node packages/cli/dist/index.js`  
**Graph:** `GRAPH_BUSY` during this session — evidence from merged `spec-preview`, source, and focused vitest (`-t "symbol contracts"`)

**Assigned specs:**

- `code-graph:traversal`
- `code-graph:hotspots`
- `code-graph:resolve-symbol-reference`
- `sdk:run-graph-search`
- `sdk:run-graph-hotspots`
- `sdk:run-graph-impact`
- `cli:graph-search`

---

## Verdict

**CLEAN** for assigned surfaces. Prior Medium (sibling / Static / Logical prose omitting `RETURNS`/`THROWS`) remains **RESOLVED**. CLI `declarationText` help + docs remain present. SDK projections still whitelist/strip correctly. **No NEW Critical / High / Medium / Low** findings with evidence.

| Severity | New open | Notes                                                           |
| -------- | -------: | --------------------------------------------------------------- |
| Critical |    **0** |                                                                 |
| High     |    **0** |                                                                 |
| Medium   |    **0** | prior Medium still resolved                                     |
| Low      |    **0** | prior CLI help Low still resolved; soft leftovers not re-scored |

**Tests (focused):** code-graph `symbol contracts` **12 PASS**; SDK search/hotspots/impact **3 PASS**; CLI graph-search **4 PASS**.

---

## Prior Medium — traversal RETURNS/THROWS sibling prose + shared constant

| Check                                                                                     | Status       | Evidence                                                                          |
| ----------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------- |
| Shared-vocab requirement cites `SYMBOL_TRAVERSAL_RELATION_TYPES` incl. `RETURNS`/`THROWS` | **RESOLVED** | Merged `code-graph:traversal` — _Shared relation vocabulary…_                     |
| Static type dependency impact cites shared constant + enumerates `RETURNS`/`THROWS`       | **RESOLVED** | Merged: forbids hardcoded subset omitting them                                    |
| Logical-target aggregation enumerates full set incl. `RETURNS`/`THROWS`                   | **RESOLVED** | Merged: `SYMBOL_TRAVERSAL_RELATION_TYPES` … (`CALLS`…`OVERRIDES`)                 |
| Impl imports shared constant                                                              | **RESOLVED** | `analyze-impact.ts:31,383,839`; `get-upstream.ts:6,21`; `get-downstream.ts:6,21`  |
| Constant content                                                                          | OK           | `relation-type.ts:39-44` = dependency five + `EXTENDS`/`IMPLEMENTS`/`OVERRIDES`   |
| Impact recall test                                                                        | OK           | `traversal.spec.ts` — `preserves impact recall for RETURNS and THROWS dependents` |

No regression of the Medium remediation.

---

## Spec rechecks (supported — no new findings)

### `code-graph:traversal`

- Shape climb still in `collectShapeMemberContainerIds` (`analyze-impact.ts:58+`); Signature gate + `SHAPE_CONTAINER_KINDS`; no-climb covered by `does not climb from implemented methods or Variable locals`.
- Soft leftover (fail-open empty `catch` on declaration form lookup): **not re-flagged** (prior dismissed Low/info).

### `code-graph:hotspots`

- `getIncomingSymbolDependencies()` → risk-unit `dependentLogicalId ?? dependentSymbolId` with OR-merge cross-workspace (`compute-hotspots.ts:145,202-212,215-227`).
- Tests: CALLS+RETURNS once; mixed same/cross once as cross — still present under `symbol contracts`.

### `code-graph:resolve-symbol-reference`

- `MAX_RETURN_INFERENCE_DEPTH = 3` (`scoped-binding-environment.ts:227`); depth / unwrap / overload / throw-factory scenarios still under `resolve-symbol-reference.spec.ts` `symbol contracts`.

### `sdk:run-graph-search`

- Hit projection allowlists `declarationText` only among new contracts (`run-graph-search.ts:288-308`); type declares optional `declarationText` only (`:119`).
- Helper `projectGraphSearchSymbolSummary` still mirrors whitelist; search still inlines equivalent shape — **maintainability only, not scored**.
- Test: `exposes flat declarationText without leaking other contract fields` — PASS.

### `sdk:run-graph-hotspots`

- `projectGraphSymbolSummary` strips all seven contract fields (`graph-symbol-summary.ts:35-52`; used at `run-graph-hotspots.ts:115`).
- Test under `symbol contracts` — PASS.

### `sdk:run-graph-impact`

- Ambiguous / physical-only use `projectGraphSymbolSummary` (`run-graph-impact.ts:732,831`); deprecated display `symbol` built as explicit `GraphSymbolSummary` without contract fields (`:781-803`).
- Test: `omits all seven contract fields across ambiguous, physical-only, and resolved slots` — PASS.

### `cli:graph-search`

- Text prints `declarationText` when present (`search.ts:311-312,323-324`); json/toon serialize SDK projection via `output(...)`.
- **Help schema enumerates `declarationText?: string`** (`search.ts:141-146`) — prior Low **still RESOLVED**; test `enumerates declarationText in search help schema` — PASS.
- Docs: `docs/cli/graph.md:102` documents `GraphSearchSymbolSummary` + optional `declarationText` and exclusion of internal contract fields.

---

## NEW findings

None.

---

## Soft leftovers (dismissed — not new)

| Item                                                                 | Disposition               |
| -------------------------------------------------------------------- | ------------------------- |
| `directCallers` naming vs RETURNS/THROWS units                       | dismissed (by design)     |
| Search inlines whitelist vs unused `projectGraphSearchSymbolSummary` | dismissed maintainability |
| Method+Signature fail-open on missing forms                          | dismissed                 |
| Resolve verify fluent chain vs assignment-chain tests                | dismissed shape           |

---

## Counts

| Metric                                        |           Value |
| --------------------------------------------- | --------------: |
| Specs audited                                 |               7 |
| Critical (new)                                |               0 |
| High (new)                                    |               0 |
| Medium (new)                                  |               0 |
| Low (new)                                     |               0 |
| Prior Medium (traversal RETURNS/THROWS prose) |        resolved |
| Prior Low (CLI help `declarationText`)        |        resolved |
| Focused tests PASS                            | 19 (12 + 3 + 4) |
| Change-violations                             |               0 |
