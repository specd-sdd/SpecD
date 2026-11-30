# Partial Audit: SDK + CLI graph projections (`code-graph-symbol-contracts`)

**Change:** `code-graph-symbol-contracts`  
**Report dir:** `specd-sdd/changes/20261015-100556-code-graph-symbol-contracts/reports/20261130-171727`  
**Assigned specs:** `sdk:run-graph-search`, `sdk:run-graph-hotspots`, `sdk:run-graph-impact`, `cli:graph-search`  
**Mode:** read-only change compliance (delta-first)  
**CLI:** `node packages/cli/dist/index.js`  
**Merged via:** `changes spec-preview code-graph-symbol-contracts <specId>`

## Scope (delta targets)

| Spec                     | New / changed requirement                      | Scenario                                                                                        |
| ------------------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `sdk:run-graph-search`   | Explicit symbol summary with `declarationText` | Search hit exposes flat `declarationText` without leaking other contract fields                 |
| `sdk:run-graph-hotspots` | Explicit stable symbol summary                 | Hotspot entry omits all seven new `SymbolNode` contract fields                                  |
| `sdk:run-graph-impact`   | Explicit stable symbol summary                 | Impact result omits all seven contract fields across ambiguous / physical-only / resolved slots |
| `cli:graph-search`       | Declaration text in search output              | CLI surfaces `declarationText` in text / json / toon; help schema + docs updated                |

**Members:** not part of these four merged requirements (outline/member APIs are out of this partial).  
**Prior Low remediation:** CLI help enumerates `declarationText` — rechecked below (resolved).

Contract fields under test (seven):  
`declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`.

Search policy: expose optional `declarationText` only; omit the other six.  
Hotspots / impact policy: omit all seven.

---

## Findings

**No Critical / High / Medium / Low compliance findings** for the assigned delta targets.

Prior Low (CLI help enumerates `declarationText`) remains **RESOLVED**.

---

## Per-spec evidence

### `sdk:run-graph-search` — supported

**Merged contract:** project search hits as a flat TOON-friendly summary including `declarationText?: string` plus established fields; do **not** expose return/throws/principal contract fields.

**Implementation**

- `packages/sdk/src/orchestration/run-graph-search.ts` (~288–308): hit `symbol` object is built field-by-field; includes `declarationText` when present; never copies `returnTypeText` / `throwsText` / principal fields.
- Result type (`ProjectedSymbolHit.symbol`, ~100–120) declares optional `declarationText` only among the new contract fields.
- Shared helper `projectGraphSearchSymbolSummary` in `packages/sdk/src/orchestration/_shared/graph-symbol-summary.ts` mirrors the same whitelist (declarationText only). Search currently inlines the same projection rather than calling the helper — behavior matches the contract; unused-helper drift is maintainability-only (not scored).

**Tests**

- `packages/sdk/test/orchestration/run-graph-search.spec.ts` — `symbol contracts` → `exposes flat declarationText without leaking other contract fields`
- Ran: `vitest … -t "symbol contracts"` on search/hotspots/impact → **3 passed**.

**Verdict:** change-compliant. No coverage gap for the new scenario.

### `sdk:run-graph-hotspots` — supported

**Merged contract:** project each entry `symbol` through a stable summary of today’s fields only; none of the seven new contract fields may leak.

**Implementation**

- `packages/sdk/src/orchestration/run-graph-hotspots.ts` (~111–115): `symbol: projectGraphSymbolSummary(e.symbol, projectRelativePath)`.
- `projectGraphSymbolSummary` (`graph-symbol-summary.ts` ~35–52) whitelists id/name/kind/paths/ranges/parentId/comment only — no `declarationText`, return, throws, or principal fields.
- `ProjectedHotspotEntry.symbol` typed as `GraphSymbolSummary`.

**Tests**

- `packages/sdk/test/orchestration/run-graph-hotspots.spec.ts` — asserts all seven fields absent after projection while preserving cleaned `comment`.

**Orchestration alignment:** still opens via `withOpenGraphProvider` / caller-owned provider, forwards options to `provider.getHotspots`, projects paths via config — unchanged by this delta beyond symbol summary shaping.

**Verdict:** change-compliant.

### `sdk:run-graph-impact` — supported

**Merged contract:** project `candidates[].symbol`, `ProjectedPhysicalOnlyAffectedTarget.declaration`, and deprecated `ResolvedSymbolImpactResult.symbol` through the same stable summary; none of the seven fields may leak.

**Implementation**

- Imports `projectGraphSymbolSummary` / `GraphSymbolSummary`.
- Ambiguous candidates (~732): `projectGraphSymbolSummary(sym, …)`.
- Physical-only semantic targets (~831): `declaration: projectGraphSymbolSummary(target.declaration, …)`.
- Resolved deprecated `symbol` (~781–803): constructed as an explicit `GraphSymbolSummary` object (display-only, after `analyzeResolvedSymbolImpact`) — no contract-field spread from `SymbolNode`.
- Legacy `impact.affectedSymbols` uses domain `AffectedSymbol` (`id/name/filePath/line/depth`) via path remap (`…s` spread) — not a `SymbolNode`; cannot carry the seven contract fields.

**Resolution-preserving orchestration (adjacent, still intact):** symbol path calls `provider.analyzeResolvedSymbolImpact(resolvedTarget, …)` with the full discriminated target; no `declarations[0]` collapse for traversal selection (first declaration used only for post-traversal display summary).

**Tests**

- `packages/sdk/test/orchestration/run-graph-impact.spec.ts` — `omits all seven contract fields across ambiguous, physical-only, and resolved slots`.

**Verdict:** change-compliant.

### `cli:graph-search` — supported

**Merged contract:** surface flat `declarationText` from `runGraphSearch` in text / json / toon; update CLI output schema help and `docs/cli/graph.md`; omit other internal contract fields from serialized output.

**Implementation**

- Command delegates to `runGraphSearch` (`packages/cli/src/commands/graph/search.ts` ~278–295).
- **text:** prints `declarationText` when defined (~311–312, ~323–324).
- **json/toon:** `output(result, fmt)` (~421) serializes the SDK-projected result as-is.
- **Help schema:** `addHelpText` JSON/TOON schema lists `declarationText?: string` (~143–145).
- **Docs:** `docs/cli/graph.md` Output Schema documents `GraphSearchSymbolSummary` + optional `declarationText` and exclusion of internal contract fields.

**Tests**

- `packages/cli/test/commands/graph-search.spec.ts` — `symbol contracts`:
  - text / json / toon include `declarationText` and exclude leaked fields
  - `enumerates declarationText in search help schema`
- Ran: `vitest … graph-search.spec.ts -t "symbol contracts"` → **4 passed**.

**Prior Low remediation:** confirmed still present (help schema + test). **RESOLVED.**

**Verdict:** change-compliant.

---

## Coherence (SDK ↔ CLI)

| Concern                                                                                | Status                                                           |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Search exposes `declarationText`; hotspots/impact deliberately omit it                 | Aligned with per-spec policies                                   |
| Return/throws/principal fields stripped at SDK projection before CLI serialize         | CLI json/toon inherit strip; text never prints field names       |
| Shared whitelist helper used by hotspots + impact; search inlines equivalent whitelist | Behavior OK; helper unused by search (maintainability note only) |
| Impact still resolution-preserving + path projection                                   | No regression observed in assigned slots                         |

---

## Soft note (not scored)

`projectGraphSearchSymbolSummary` is exported from `graph-symbol-summary.ts` but has **zero call sites**; `run-graph-search.ts` duplicates the whitelist inline. Same pattern previously dismissed as soft maintainability. No requirement violation.

---

## Counts

| Severity                               |    Count |
| -------------------------------------- | -------: |
| Critical                               |        0 |
| High                                   |        0 |
| Medium                                 |        0 |
| Low (open)                             |        0 |
| Prior Low (CLI help `declarationText`) | resolved |

**Specs audited:** 4  
**Delta targets reviewed:** 4 requirements / 4 scenarios  
**Compliance verdict:** clean for assigned SDK/CLI scope
