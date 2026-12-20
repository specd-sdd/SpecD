# Spec Compliance Report: `graph-cli-compact-output`

**Timestamp:** 2026-12-19 13:28:00
**Mode:** `--change graph-cli-compact-output`
**Specs Audited:** `sdk:run-graph-search`, `sdk:run-graph-impact`, `sdk:run-graph-hotspots`, `cli:graph-search`, `cli:graph-impact`, `cli:graph-hotspots` (+ `default:_global/*`)

## Executive Summary

| Batch     | Specs | Requirements (New/Mod) | Code Bugs | Spec Drift |            Doc Bugs             | New/Mod Scenarios (Covered / Partial / Missing) |
| --------- | :---: | :--------------------: | :-------: | :--------: | :-----------------------------: | :---------------------------------------------: |
| SDK       |   3   |           5            | 1 (major) |     0      |                0                |                    4 / 2 / 1                    |
| CLI       |   3   |           7            | 4 (minor) | 1 (minor)  | 7 (1 high, 2 med, 4 minor/info) |                    2 / 6 / 7                    |
| **Total** | **6** |         **12**         |   **5**   |   **1**    |              **7**              |                  **6 / 8 / 8**                  |

Global specs (`architecture`, `conventions`, `cross-platform`, `testing`): **PASS** across all new production code.

---

## Detailed Findings

# Spec Compliance Audit — Batch 1: SDK Specs (`graph-cli-compact-output`)

**Scope:**

- `sdk:run-graph-search`
- `sdk:run-graph-impact`
- `sdk:run-graph-hotspots`
- Global specs: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`

**Audited Files:**

- [graph-selector.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/graph-selector.ts) & [graph-selector.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/graph-selector.spec.ts)
- [run-graph-search.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-search.ts) & [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts)
- [run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts) & [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts)
- [run-graph-hotspots.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-hotspots.ts) & [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts)
- [index.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/index.ts)

**Test Execution:** `pnpm --filter @specd/sdk test` — 15 test files, 149 tests passed (0 failed).

---

## 1. `sdk:run-graph-search`

### Requirements Summary

| #   | Requirement                                    | Delta Status | Implementation Status |
| --- | ---------------------------------------------- | ------------ | --------------------- |
| 1   | `runGraphSearch orchestration`                 | Existing     | Satisfied             |
| 2   | `Elimination of legacy path properties`        | Existing     | Satisfied             |
| 3   | `Pure path projection`                         | Existing     | Satisfied             |
| 4   | `No presenter formatting`                      | Existing     | Satisfied             |
| 5   | `Explicit symbol summary with declarationText` | Existing     | Satisfied             |
| 6   | `Universal selector projection`                | **Added**    | Satisfied             |
| 7   | `Cross-category secondary matches`             | **Added**    | Satisfied             |
| 8   | `Limit and truncation metadata`                | **Added**    | Satisfied             |

### Implementation Status

- **Universal selector projection** ([run-graph-search.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-search.ts#L255-L312)): Projects `selector` onto every `ProjectedSymbolHit.symbol` and `ProjectedSymbolGroup` using `formatUniversalSelector` with `projectRelativePath`, `kind`, `name`, and optional `group.logicalTarget.qualifiedName`. Pure projection with zero extra graph store reads.
- **Cross-category secondary matches** ([run-graph-search.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-search.ts#L422-L574)): When `input.categories` is a strict subset of the four categories, executes a secondary `provider.search` over `remainingCategories` with `limit: 5` and `includeSnippet: false`. Deduplicates `file` secondary matches falling on the exact normalized `projectRelativePath:line` of any returned primary symbol declaration or hit, caps each non-requested category at 5, omits empty categories, and omits `otherMatches` entirely when all four categories are requested or `input.categories` is omitted.
- **Limit and truncation metadata** ([run-graph-search.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-search.ts#L230-L234), [run-graph-search.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-search.ts#L415-L420), [run-graph-search.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-search.ts#L582)): Computes `effectiveLimit = input.limit ?? 20` and sets `meta: { limit: effectiveLimit, hasMore }` where `hasMore` is `true` if any category hits `effectiveLimit` or any file has `omittedMatches > 0`.

### Discrepancies

- **None (code bug / spec drift).**
- _Observation (minor edge case):_ When `group.logicalTarget` is `null` (physical-only symbol without a logical target), `qualifiedName` is unavailable on `SymbolNode`, so `formatUniversalSelector` falls back to `name`. This is unavoidable under the "no extra graph store queries" constraint.

### Test Coverage

| Scenario (`verify.md`)                                                                        | Delta Status | Covered?               | Test Reference                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------- | ------------ | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full graph search with transient provider                                                     | Existing     | Yes                    | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L162-L185)                                                                                                                                                                                      |
| Graph search with caller-owned open provider                                                  | Existing     | Yes                    | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L187-L209)                                                                                                                                                                                      |
| Symbols expose projectRelativePath on declarations, hits, and logical targets                 | Existing     | Yes                    | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L114-L143)                                                                                                                                                                                      |
| Files and documents expose projectRelativePath                                                | Existing     | Yes                    | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L144-L153)                                                                                                                                                                                      |
| All search options forwarded to provider                                                      | Existing     | Yes                    | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L211-L261)                                                                                                                                                                                      |
| Aliases file/filePattern and snippet/includeSnippet behave identically                        | Existing     | Yes                    | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L263-L294)                                                                                                                                                                                      |
| configRelativePath is not present                                                             | Existing     | Yes                    | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L147-L152)                                                                                                                                                                                      |
| displayPath is not present                                                                    | Existing     | Partial (pre-existing) | Not explicitly asserted                                                                                                                                                                                                                                                                                                           |
| Path projection does not invoke provider or store reads                                       | Existing     | Yes (implicit)         | Mock provider only exposes `search`/`open`/`close`                                                                                                                                                                                                                                                                                |
| Pure structured data returned                                                                 | Existing     | Yes                    | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L132-L160)                                                                                                                                                                                      |
| Search hit exposes flat declarationText without leaking other contract fields                 | Existing     | Yes                    | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L383-L450)                                                                                                                                                                                      |
| **Root and member symbols receive deterministic universal selectors**                         | **Added**    | **Partial**            | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L454-L480) (root only; member formatting tested only in [graph-selector.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/graph-selector.spec.ts#L21-L42)) |
| **Filtered --symbols search returns up to 5 deduplicated matches per non-requested category** | **Added**    | **Yes**                | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L482-L569)                                                                                                                                                                                      |
| **Unfiltered search does not populate otherMatches**                                          | **Added**    | **Partial**            | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L479) (omitted `categories` only; explicit all-4-categories case not tested)                                                                                                                    |
| **Result exposes effective limit and hasMore flag**                                           | **Added**    | **Yes**                | [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts#L472-L478)                                                                                                                                                                                      |

### Missing Tests

1. **Member symbol selector through `runGraphSearch`**: `run-graph-search.spec.ts` only verifies a root symbol (`Auth` -> `packages/core/src/auth.ts:class:Auth`). It does not test a member symbol with `logicalTarget.qualifiedName` (e.g., `Reader.read` -> `packages/core/src/service.ts:method:Reader.read`) end-to-end through `runGraphSearch`.
2. **Explicit all-four-categories unfiltered search**: `run-graph-search.spec.ts` checks `otherMatches === undefined` when `categories` is omitted, but does not test `categories: ['symbols', 'files', 'specs', 'documents']` explicitly.

### Summary Counts (`sdk:run-graph-search`)

- **Requirements:** 8 total | 8 satisfied | 0 partial | 0 failed (3/3 new satisfied)
- **Scenarios:** 15 total | 12 covered | 3 partial (2 new, 1 pre-existing) | 0 uncovered
- **Discrepancies:** 0 code bugs | 0 spec drift | 2 missing/partial new tests

---

## 2. `sdk:run-graph-impact`

### Requirements Summary

| #   | Requirement                                            | Delta Status | Implementation Status              |
| --- | ------------------------------------------------------ | ------------ | ---------------------------------- |
| 1   | `runGraphImpact orchestration`                         | Existing     | Satisfied                          |
| 2   | `Resolution-preserving symbol impact orchestration`    | Existing     | Satisfied                          |
| 3   | `Elimination of displayPath and displayTargets`        | Existing     | Satisfied                          |
| 4   | `Pure path projection`                                 | Existing     | Satisfied                          |
| 5   | `No presenter formatting`                              | Existing     | Satisfied                          |
| 6   | `Explicit stable symbol summary`                       | Existing     | Satisfied                          |
| 7   | `Universal selector projection and ambiguity metadata` | **Added**    | **Partially Satisfied (Code Bug)** |

### Implementation Status

- **Resolved symbol target `selector`** ([run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts#L866-L873), [run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts#L899)): Implemented. Projects `selector` onto `ResolvedSymbolImpactResult` using `formatUniversalSelector` with `projectRelativePath`, `sym.kind`, `sym.name`, and optional `targetLogical.qualifiedName`.
- **Ambiguous candidate `selector` and `directionApplied: false`** ([run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts#L741-L764)): Implemented. Exposes `directionApplied: false`, preserves `direction: input.direction ?? 'dependents'`, projects `selector` onto each candidate, and returns without invoking `analyzeResolvedSymbolImpact`.
- **Affected symbols `selector`**: **NOT IMPLEMENTED.** Neither `ProjectedAffectedSymbol` ([run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts#L81-L88)) nor `ProjectedLogicalAffectedTarget` / `ProjectedPhysicalOnlyAffectedTarget` ([run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts#L248-L263)) exposes a `selector` field.

### Discrepancies

1. **[CODE BUG — Major] Missing `selector` projection on affected symbols in impact results:**
   - **Spec (`sdk:run-graph-impact/spec.md`):**
     > `runGraphImpact` SHALL project a deterministic, reusable `selector` string in `<projectRelativePath>:<kind>:<qualifiedIdentifier>` format onto:
     >
     > 1. Resolved symbol targets (`selector` derived from the target's `projectRelativePath`, `kind`, and qualified symbol name).
     > 2. **Affected symbols in impact results.**
     > 3. Every candidate in `SymbolAmbiguousImpactResult.candidates` (`candidates[].selector`).
   - **Verify (`sdk:run-graph-impact/verify.md`):**
     > Scenario: Resolved symbol impact exposes universal selector on target and affected symbols
     >
     > - **AND** affected symbols expose deterministic `selector` values without extra graph store queries
   - **Actual code:**
     - `ProjectedAffectedSymbol` ([run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts#L81-L88)) has no `selector` property, and none of the four affected-symbol projection sites (lines 633–639, 885–889, 941–945, 1071–1075) compute or attach `selector`.
     - `ProjectedLogicalAffectedTarget` and `ProjectedPhysicalOnlyAffectedTarget` ([run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts#L248-L263), [run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts#L831-L857)) also lack `selector`, even though both already carry `kind` and `qualifiedName`/`name` without requiring extra graph store queries.
     - Note: `@specd/code-graph`'s `AffectedSymbol` ([impact-result.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/domain/value-objects/impact-result.ts#L83-L89)) carries `{ id, name, filePath, line, depth }` (no `kind` field), so projecting `selector` onto `ProjectedAffectedSymbol` requires either carrying `kind` on `AffectedSymbol` or projecting `selector` onto `semanticAffectedTargets` (and/or deriving `kind` from `semanticAffectedTargets` / `id` where available).
2. **[OBSERVATION — Minor / Data-model constraint] Ambiguous candidate selectors lack `<Owner>.` qualifier for member symbols:**
   - [run-graph-impact.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-impact.ts#L741-L745) calls `formatUniversalSelector({ projectRelativePath: candidateRelPath, kind: sym.kind, name: sym.name })`. Because `SymbolNode` returned by `getSymbolsByIds` does not include `ownerName` or `qualifiedName`, member-symbol candidates produce `<path>:<kind>:<name>` rather than `<path>:<kind>:<Owner>.<member>`.

### Test Coverage

| Scenario (`verify.md`)                                                                   | Delta Status | Covered?      | Test Reference                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------- | ------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File impact with transient provider                                                      | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L74-L130), [L499-L539](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L499-L539)                                                                                                                  |
| Multi-file impact exposes projectRelativeTargets                                         | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L132-L202)                                                                                                                                                                                                                                                |
| Symbol impact analysis                                                                   | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L204-L288)                                                                                                                                                                                                                                                |
| Spec impact analysis                                                                     | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L582-L636)                                                                                                                                                                                                                                                |
| Public export route impact analysis                                                      | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L692-L848)                                                                                                                                                                                                                                                |
| Provider filter forwarding across targets                                                | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L850-L906)                                                                                                                                                                                                                                                |
| Traversal direction and depth forwarding                                                 | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L850-L906)                                                                                                                                                                                                                                                |
| Impact analysis with caller-owned open provider                                          | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L541-L580)                                                                                                                                                                                                                                                |
| Logical target is not collapsed to one declaration                                       | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L290-L497)                                                                                                                                                                                                                                                |
| Legacy first-declaration provider fallback is unavailable                                | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L493-L495)                                                                                                                                                                                                                                                |
| Ambiguous or unresolved selector does not traverse                                       | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L1018-L1038), [L1441-L1504](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L1441-L1504)                                                                                                           |
| Every evidence path is projected without graph reads                                     | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L461-L495)                                                                                                                                                                                                                                                |
| Legacy summary fields are derived after traversal                                        | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L486-L487)                                                                                                                                                                                                                                                |
| displayPath and displayTargets are omitted                                               | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L125), [L198-L200](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L198-L200), [L283](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L283) |
| Impact projection uses configuration alone                                               | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L495)                                                                                                                                                                                                                                                     |
| Export and covering-spec locations are projected                                         | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L815-L844)                                                                                                                                                                                                                                                |
| Pure structured data returned                                                            | Existing     | Yes           | All tests                                                                                                                                                                                                                                                                                                                                                                                   |
| Impact result omits all new SymbolNode contract fields across all symbol slots           | Existing     | Yes           | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L1236-L1439)                                                                                                                                                                                                                                              |
| **Resolved symbol impact exposes universal selector on target and affected symbols**     | **Added**    | **Uncovered** | **No test asserts `result.selector` on a resolved symbol target OR `selector` on affected symbols**                                                                                                                                                                                                                                                                                         |
| **Ambiguous symbol impact exposes exact candidate selectors and directionApplied false** | **Added**    | **Yes**       | [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L1441-L1504)                                                                                                                                                                                                                                              |

### Missing Tests

1. **Resolved symbol impact `selector` on target and affected symbols**: Despite its name (`'projects universal selectors on resolved targets and directionApplied false on ambiguous symbols'`), the test at [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts#L1441-L1504) only tests the ambiguous case. There is zero test coverage asserting `result.selector` on a `ResolvedSymbolImpactResult` or `selector` on affected symbols.

### Summary Counts (`sdk:run-graph-impact`)

- **Requirements:** 7 total | 6 satisfied | 1 partial (code bug) | 0 failed (0/1 new fully satisfied)
- **Scenarios:** 20 total | 19 covered | 0 partial | 1 uncovered (new)
- **Discrepancies:** 1 major code bug | 1 minor observation | 1 missing new test

---

## 3. `sdk:run-graph-hotspots`

### Requirements Summary

| #   | Requirement                                        | Delta Status | Implementation Status |
| --- | -------------------------------------------------- | ------------ | --------------------- |
| 1   | `runGraphHotspots orchestration`                   | Existing     | Satisfied             |
| 2   | `Elimination of displayPath`                       | Existing     | Satisfied             |
| 3   | `Pure path projection`                             | Existing     | Satisfied             |
| 4   | `No presenter formatting`                          | Existing     | Satisfied             |
| 5   | `Explicit stable symbol summary`                   | Existing     | Satisfied             |
| 6   | `Universal selector and limit metadata projection` | **Added**    | Satisfied             |

### Implementation Status

- **Universal selector projection** ([run-graph-hotspots.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-hotspots.ts#L121-L140)): Projects `entries[].selector` via `formatUniversalSelector` using projected `projectRelativePath`, `e.symbol.kind`, and `e.symbol.name` without extra graph store queries.
- **Limit and truncation metadata** ([run-graph-hotspots.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-hotspots.ts#L118), [run-graph-hotspots.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-hotspots.ts#L145-L148)): Exposes `meta: { limit: effectiveLimit, hasMore: raw.totalSymbols > entries.length && entries.length >= effectiveLimit }` with default `effectiveLimit = 20`.

### Discrepancies

- **None (code bug / spec drift).**
- _Observation (minor / data-model constraint):_ `HotspotEntry.symbol` (`SymbolNode`) does not carry `ownerName` or `qualifiedName`, so [run-graph-hotspots.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/run-graph-hotspots.ts#L124-L128) formats selectors using `e.symbol.name`. For member symbols, `<qualifiedIdentifier>` falls back to `<name>` under the no-extra-store-reads constraint.

### Test Coverage

| Scenario (`verify.md`)                                                 | Delta Status | Covered?               | Test Reference                                                                                                                                                                           |
| ---------------------------------------------------------------------- | ------------ | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hotspots ranked with transient provider                                | Existing     | Yes                    | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L70-L93)                                           |
| Hotspots with caller-owned open provider                               | Existing     | Yes                    | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L95-L117)                                          |
| Entries include projectRelativePath and workspace                      | Existing     | Yes                    | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L39-L68)                                           |
| All hotspot options forwarded to provider                              | Existing     | Yes                    | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L119-L167)                                         |
| Aliases file and filePath behave identically                           | Existing     | Partial (pre-existing) | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L140) (`filePath` tested; `file` alias not tested) |
| displayPath is omitted from hotspot entries                            | Existing     | Yes                    | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L64)                                               |
| Hotspot projection uses configuration alone                            | Existing     | Yes                    | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L169-L212)                                         |
| Pure structured data returned                                          | Existing     | Yes                    | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L57-L68)                                           |
| Hotspot entry omits all new SymbolNode contract fields                 | Existing     | Yes                    | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L225-L291)                                         |
| **Hotspot entries expose universal selectors and truncation metadata** | **Added**    | **Yes**                | [run-graph-hotspots.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-hotspots.spec.ts#L293-L318)                                         |

### Missing Tests

- No missing tests for newly added requirements (optional enhancement: test `meta.hasMore === false` when `entries.length < limit` or `totalSymbols <= entries.length`).
- Pre-existing minor gap: `file` alias (alongside `filePath`) not explicitly tested.

### Summary Counts (`sdk:run-graph-hotspots`)

- **Requirements:** 6 total | 6 satisfied | 0 partial | 0 failed (1/1 new satisfied)
- **Scenarios:** 10 total | 9 covered | 1 partial (pre-existing) | 0 uncovered
- **Discrepancies:** 0 code bugs | 0 spec drift | 0 missing new tests

---

## 4. Global Specs Compliance

| Global Spec                      | Status               | Notes                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture`   | Compliant            | Curated public exports in [index.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/index.ts); pure helpers in [graph-selector.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/src/orchestration/graph-selector.ts); no circular dependencies or adapter leaks.                                                                                         |
| `default:_global/conventions`    | Compliant (prod)     | Strict TS, ESM `.js` extensions, named exports only, kebab-case filenames, explicit return types, `readonly` types, zero `any` in all audited production files. _(Pre-existing test files use `as any` for mock `kernel` objects; new [graph-selector.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/graph-selector.spec.ts) has zero `any`.)_ |
| `default:_global/cross-platform` | Compliant            | `formatUniversalSelector` normalizes `\` to `/`; `normalizeDeclarationText` normalizes CRLF, lone CR (via `\s+`), and LF; `run-graph-search.ts` normalizes deduplication keys to `/`; `run-graph-impact.ts` handles Windows drive-letter paths.                                                                                                                                        |
| `default:_global/testing`        | Compliant (new code) | Vitest in `test/` mirroring `src/`, no snapshots, cross-platform cases tested in [graph-selector.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/graph-selector.spec.ts#L44-L66). _(Pre-existing partial mocks with `as unknown as CodeGraphProvider` remain in `run-graph-search.spec.ts` and `run-graph-hotspots.spec.ts`.)_                  |

---

## Overall Batch 1 Summary

- **Total Requirements Audited:** 21 (5 new) — **20 satisfied, 1 partially satisfied (major code bug)**
- **Total Scenarios Audited:** 45 (7 new) — **40 covered, 4 partial (2 new, 2 pre-existing), 1 uncovered (new)**
- **Actionable Findings:**
  1. **[Major — Code Bug]** `sdk:run-graph-impact`: Project `selector` onto affected symbols in impact results (`ProjectedAffectedSymbol` and/or `ProjectedLogicalAffectedTarget` / `ProjectedPhysicalOnlyAffectedTarget`) to satisfy `Universal selector projection and ambiguity metadata` item 2.
  2. **[Major — Missing Test]** `sdk:run-graph-impact`: Add test assertions covering `result.selector` on `ResolvedSymbolImpactResult` and `selector` on affected symbols in [run-graph-impact.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-impact.spec.ts).
  3. **[Minor — Partial Test]** `sdk:run-graph-search`: Add a member-symbol (`qualifiedName`) selector test and an explicit all-four-categories `otherMatches === undefined` test in [run-graph-search.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/sdk/test/orchestration/run-graph-search.spec.ts).

---

# Spec Compliance Audit — Batch 2: CLI Specs (`graph-cli-compact-output`)

**Audited specs:** `cli:graph-search`, `cli:graph-impact`, `cli:graph-hotspots`
**Global specs checked:** `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`

---

## 1. `cli:graph-search`

### Requirements Summary (New & Modified)

| Requirement                                      | Delta Op | Summary                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compact default output and `--detailed` flag     | ADDED    | Support `--detailed` and `--docs`; unified compact default across `text`/`json`/`toon` with identical `json`/`toon` object via `serializeOutput`; `exactSymbols`/`relatedSymbols` rows (`workspace`, `selector`, `line`); flat file matches; omit empty arrays; `meta: { limit, hasMore }` + `omitted` (`expandCommand`); `--docs` adds cleaned comments; `--detailed` restores full SDK payload. |
| Cross-category `otherMatches` in filtered search | ADDED    | When category flags restrict search to a strict subset, render SDK-provided `otherMatches` (up to 5 per non-requested category) with `type`, `path`, `line`, `label` in `text`, `json`, and `toon`.                                                                                                                                                                                               |
| Declaration text in search output                | MODIFIED | Compact default includes single-line `declarationText` (max 120 chars) on `exactSymbols` only and omits it on `relatedSymbols`; `--detailed` surfaces full `declarationText` on all symbol summaries; `--help`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` document compact schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors.                                     |

### Implementation Status

- **Code (`packages/cli/src/commands/graph/search.ts`, `packages/cli/src/commands/graph/compact-views.ts`):**
  - `--docs` and `--detailed` registered (`search.ts:120-121`).
  - `projectCompactSearch` (`compact-views.ts:234-342`) groups `exactSymbols`/`relatedSymbols`, emits `workspace`/`selector`/`line`, applies `normalizeDeclarationText(..., 120)` only on `exactSymbols`, flattens `files[].matches`, omits empty arrays, includes `meta`, `omitted` (omitting zero counts + `expandCommand`), and `otherMatches`.
  - `formatCompactSearchText` (`compact-views.ts:349-453`) renders compact text including `otherMatches` and omission/expand notices.
  - `--detailed` emits full SDK payload in `json`/`toon` (`search.ts:405`) and detailed text (`search.ts:281-403`).
- **Docs:**
  - `search.ts:123-147` (`--help`), `docs/cli/graph.md:122-148`, and `docs/guide/code-graph.md:144-153` document compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors.

### Discrepancies

1. **[Code Bug — Minor] `json` vs `toon` object parity broken when `meta.hasMore` is `true`:**
   - `search.ts:266` appends `...(fmt !== 'text' ? ['--format ' + fmt] : [])` into `expandFlags`, which `projectCompactSearch` embeds into `omitted.expandCommand` (`compact-views.ts:325`).
   - Consequently, when results are truncated (`hasMore: true`), `--format json` and `--format toon` do **not** serialize the exact same object (`expandCommand` contains `--format json` vs `--format toon`).
2. **[Code Bug — Minor] `--detailed --format text` omits `otherMatches`:**
   - `cli:graph-search` requires rendering `otherMatches` in `text`, `json`, and `toon` when category flags filter to a strict subset. While compact text (`compact-views.ts:423-429`) and `--detailed --format json|toon` (`search.ts:405`) emit `otherMatches`, the `--detailed --format text` branch (`search.ts:281-403`) does not render `result.otherMatches`.
3. **[Doc Drift — Info] `docs/cli/cli-reference.md` (`### graph search`, lines 1380-1520) not updated:**
   - Not strictly mandated by `cli:graph-search` (which names `--help`, `docs/cli/graph.md`, and `docs/guide/code-graph.md`), but `cli-reference.md` is now out of date for `graph search` (missing `--docs`, `--detailed`, compact default schema, `otherMatches`; still documents `omittedCounts` and nested `range`/`provenance` as default).

### Test Coverage (`packages/cli/test/commands/graph-search.spec.ts`)

| Verify Scenario (New / Modified)                                                        | Status      | Evidence                                                                                                                                                                                                   |
| --------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compact default includes single-line truncated `declarationText` only on `exactSymbols` | **MISSING** | Lines 904-945 only test short `'class Change'` on `exactSymbols`; no 180-char multiline truncation check and no `relatedSymbols` omission check.                                                           |
| Detailed mode surfaces full `declarationText` on all symbol summaries                   | **MISSING** | No test runs `--detailed --format json` checking full `declarationText` on both exact and related symbols.                                                                                                 |
| JSON and TOON serialize identical compact default payloads                              | **MISSING** | No test compares compact JSON vs TOON output or asserts omission of `logical\|2\|...`, `selectionRange`, `publicBindings`, `matchedPublicBindings`, `score`, empty arrays, and `meta: { limit, hasMore }`. |
| Detailed flag restores full extended SDK payload across formats                         | **PARTIAL** | Lines 372-458 test `--files --detailed --format json` and assert `publicBindings`/`matchedPublicBindings`, but do not assert `logicalTarget`, `declarations`, `matchTier`, `matchReasons`, or `score`.     |
| Docs flag adds cleaned comments to compact output                                       | **MISSING** | `--docs` is never invoked in any test (only checked in `--help` at line 958).                                                                                                                              |
| Filtered search renders balanced `otherMatches` across non-requested categories         | **MISSING** | `otherMatches` is not tested in `graph-search.spec.ts` (neither `toon`/`json` nor `text`).                                                                                                                 |

### Missing Tests (`cli:graph-search`)

1. Compact `declarationText` normalization/120-char truncation on `exactSymbols` and omission on `relatedSymbols` (`--format toon`/`json`).
2. `--detailed --format json` surfacing full `declarationText` on both exact and related symbols, plus asserting `logicalTarget`, `declarations`, `matchTier`, `matchReasons`, and `score`.
3. Compact JSON vs TOON parity test verifying identical flat objects, `meta: { limit, hasMore }`, `omitted.expandCommand`, and omission of opaque IDs/`selectionRange`/`publicBindings`/`matchedPublicBindings`/`score`/empty arrays.
4. `--docs` in compact mode (`--format toon`/`json`) verifying cleaned comments included while internal fields stay omitted.
5. Filtered search (`--symbols`) rendering `otherMatches` in both `toon`/`json` and `text` modes.

### Summary Counts (`cli:graph-search`)

- **Requirements audited (new/modified):** 3 (2 fully satisfied with minor caveats, 1 satisfied with minor caveats — 2 minor code bugs, 1 info doc drift)
- **Verify scenarios (new/modified):** 6 total — **0 covered, 1 partial, 5 missing**

---

## 2. `cli:graph-impact`

### Requirements Summary (New & Modified)

| Requirement                                                          | Delta Op | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compact default output, transitive collapsing, and `--detailed` flag | ADDED    | Support `--detailed` and `--all-files`; unified flat compact default across `text`/`json`/`toon` with identical `json`/`toon` object; eliminate root-vs-`impact:` duplication, opaque IDs, zero counters, repeated physical edges; reusable `selector` + `line`; all `depth=1` callers shown; `depth>=2` capped at 5 + workspace summary + `expandCommand`; `--depth` orthogonal to `--all-files`; `--detailed` restores full SDK payload; docs in `--help`, `docs/cli/graph.md`, `docs/guide/code-graph.md`. |
| Actionable symbol ambiguity with exact selectors                     | ADDED    | Ambiguous `--symbol` emits `status: "ambiguous"`, `symbol`, `directionApplied: false`, and `candidates` (`selector`, `line`, copy-pasteable `command` preserving `--direction`) in `json`/`toon`; `text` explicitly states traversal was not performed and `--direction` was not applied, listing retry commands.                                                                                                                                                                                             |

### Implementation Status

- **Code (`packages/cli/src/commands/graph/impact.ts`, `packages/cli/src/commands/graph/compact-views.ts`):**
  - `--all-files` and `--detailed` registered (`impact.ts:355-356`).
  - `projectCompactResolvedImpact` (`compact-views.ts:522-661`) and `formatCompactResolvedImpactText` (`compact-views.ts:668-734`) implement flat compact resolved symbol impact: full `directCallers`, `DEFAULT_TRANSITIVE_CAP = 5` for `depth >= 2`, `transitiveByWorkspace`, `omitted.expandCommand` with `--all-files`, orthogonal `--depth` vs `--all-files`.
  - `projectCompactAmbiguousImpact` (`compact-views.ts:462-486`) and `formatCompactAmbiguousImpactText` (`compact-views.ts:494-510`) implement actionable ambiguity with `directionApplied: false` and retry commands preserving `--direction`.
  - Note: `--file`, `--spec`, and `--export` handlers (`impact.ts:521-790, 1023-1065`) do not branch on `--detailed`/`--all-files` (compact view is scoped to `--symbol`, matching `--help`, `docs/cli/graph.md`, and verify scenarios).
- **Docs:**
  - `impact.ts:354-388` (`--help`), `docs/cli/graph.md:167-189`, and `docs/guide/code-graph.md:144-153` document `--detailed`, `--all-files`, `--depth` orthogonality, compact schema, and actionable ambiguity.

### Discrepancies

1. **[Code Bug — Minor] `json` vs `toon` object parity broken when `expandCommand` or ambiguous `candidates[].command` is emitted:**
   - `compact-views.ts:468` (ambiguous) and `compact-views.ts:631-636` (resolved truncated) append `--format ${format}` into `command` / `expandCommand`, causing `json` and `toon` to serialize slightly different objects (`--format json` vs `--format toon`).
2. **[Spec Drift — Minor] `verify.md` names `logicalTarget` instead of `logicalSymbol`:**
   - `deltas/cli/graph-impact/verify.md.delta.yaml:32` asserts `logicalTarget` in `--detailed --format json`, whereas `impact.ts:986` and `RunGraphImpactResult` expose `logicalSymbol` (and `resolvedTarget`).
3. **[Doc Drift — Minor] `docs/cli/graph.md:205` contradicts compact default symbol output:**
   - Line 205 states `JSON and TOON symbol output always carries kind: "symbol" and a status:`, which is only true for `--detailed`, `not_found`, and `unresolved` — compact default `resolved` and `ambiguous` views (`compact-views.ts:126-163`) omit `kind: "symbol"`.
4. **[Test Bug — Minor] `graph-impact.spec.ts:2862-2877` false-positive assertion:**
   - The `--format toon` call at line 2862 omits `--detailed` (so it emits compact output without `resolvedTarget`), yet asserts `expect(toon).toContain('resolvedTarget')` at line 2874. It only passes because `getStdout()` retains output from the preceding `--detailed --format json` call in the same `it(...)` block.
5. **[Doc Drift — Info] `docs/cli/cli-reference.md` (`### graph impact`, lines 1702-1826) not updated:**
   - Not mandated by `cli:graph-impact`, but `cli-reference.md` is missing `--all-files`, `--detailed`, compact default schema, and actionable ambiguity.

### Test Coverage (`packages/cli/test/commands/graph-impact.spec.ts`)

| Verify Scenario (New / Modified)                                                      | Status      | Evidence                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Compact default removes root-vs-impact duplication and collapses transitives to top 5 | **MISSING** | No test asserts compact resolved symbol output (`directCallers`, top-5 `transitiveFiles`, `transitiveByWorkspace`, `omitted.expandCommand`, JSON/TOON parity, absence of `impact:` duplication / opaque IDs).                                                                              |
| Explicit `--depth` keeps transitive cap while `--all-files` uncollapses it            | **MISSING** | `--all-files` is never passed in any test (only checked in `--help` at line 1152).                                                                                                                                                                                                         |
| Detailed flag restores full SDK impact output                                         | **COVERED** | Lines 2732-2860 test `--detailed --format json` (`logicalSymbol`, `resolvedTarget`, `declarations`, `semanticCounts`, `physicalEvidence`, `coveringSpecs`); lines 2593-2730 test `--detailed` text with non-empty `coveringSpecs`.                                                         |
| Ambiguous symbol lists exact reusable selectors and states direction was not applied  | **PARTIAL** | Lines 985-1044 test `text` mode (`--direction was not applied`, copy-pasteable command with selector), but structured `--format json` and `--format toon` compact ambiguous output (`status: "ambiguous"`, `directionApplied: false`, `candidates[].selector/line/command`) is not tested. |

### Missing Tests (`cli:graph-impact`)

1. Compact resolved symbol impact with 4 direct callers (`depth=1`) and 25 transitive dependents (`depth=2..3`) verifying all 4 direct callers shown, top-5 transitive cap, `transitiveByWorkspace`, `omitted.expandCommand` containing `--all-files`, no `impact:` duplication or opaque IDs, and JSON/TOON parity.
2. `--depth 2` keeping the top-5 cap vs `--depth 2 --all-files` uncollapsing all 25 transitive entries.
3. Ambiguous symbol impact in `--format json` and `--format toon` asserting `status: "ambiguous"`, `directionApplied: false`, and `candidates` with `selector`, `line`, and `command` preserving `--direction`.

### Summary Counts (`cli:graph-impact`)

- **Requirements audited (new/modified):** 2 (both implemented in code; 1 minor code bug, 1 minor spec drift, 1 minor doc drift, 1 minor test bug, 1 info doc drift)
- **Verify scenarios (new/modified):** 4 total — **1 covered, 1 partial, 2 missing**

---

## 3. `cli:graph-hotspots`

### Requirements Summary (New & Modified)

| Requirement                 | Delta Op | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Output format               | MODIFIED | Delegate to `sdk:run-graph-hotspots`; support `--detailed` and `--docs`; compact default `json`/`toon` serialize identical flat object (`totalSymbols`, `entries` with `score`, `risk`, `selector`, `line`, `directCallers`, `fileImporters`, `meta: { limit, hasMore }`, `omitted` with `expandCommand`); compact ranked table in `text` (`No hotspots found.` when empty); `--docs` adds cleaned comments; `--detailed` returns full SDK payload without `displayPath`. |
| CLI reference documentation | MODIFIED | `--help`, `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` must document `--detailed`, `--docs`, `--kind` (comma-separated, default `class,method,function`, explicit replaces default), `--include-importer-only`, compact schema (`selector`, `line`, `meta`, `omitted`) vs `--detailed`/`--docs`, and `--config`/`--path` bootstrap-only behavior.                                                                                     |

### Implementation Status

- **Code (`packages/cli/src/commands/graph/hotspots.ts`, `packages/cli/src/commands/graph/compact-views.ts`):**
  - `--docs` and `--detailed` registered (`hotspots.ts:98-99`); `CLI_DEFAULT_HOTSPOT_KINDS = [Class, Method, Function]` (`hotspots.ts:30-34`).
  - `projectCompactHotspots` (`compact-views.ts:744-790`) and `formatCompactHotspotsText` (`compact-views.ts:797-844`) emit the compact schema, table, empty-state message, and `--docs` comments.
  - `--detailed` emits full SDK payload without `displayPath` (`hotspots.ts:235-274`).
- **Help text (`hotspots.ts:46-127`):** Documents all required items.
- **Reference docs:** Multiple discrepancies across `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` (detailed below).

### Discrepancies

1. **[Code Bug — Minor] `json` vs `toon` object parity broken when `meta.hasMore` is `true`:**
   - `hotspots.ts:221` appends `...(fmt !== 'text' ? ['--format ' + fmt] : [])` into `expandFlags`, so `omitted.expandCommand` differs between `--format json` and `--format toon` when truncated.
2. **[Doc Bug — High] `docs/guide/code-graph.md:439,463` states the wrong default kind set (`interface` included):**
   - Lines 439 and 463 state the default kind set is `class, method, function, and interface`. Both the spec (`cli:graph-hotspots`) and the code (`hotspots.ts:30-34`) define the default kind set as `class, method, function` (no `interface`).
3. **[Doc Bug — Medium] `docs/cli/graph.md:258-300` missing required `graph hotspots` documentation:**
   - Does not state the default kind set (`class`, `method`, `function`) when `--kind` is omitted.
   - Does not state that an explicit `--kind` value fully replaces the default kind set.
   - Does not document `--include-importer-only` at all.
4. **[Doc Bug — Medium] `docs/guide/code-graph.md:458-470` missing required hotspot options & bootstrap semantics:**
   - Section 6 (`### Hotspot Options`) does not document `--detailed`, `--docs`, or `--config`/`--path` bootstrap-only behavior for `graph hotspots`.
5. **[Doc Bug — Minor] `docs/cli/cli-reference.md:1534,1552,1562` broken Markdown table & stale `omittedCounts` note:**
   - Unescaped pipes in `--format text|json|toon` broke the options table (extra columns `| ----- | -------------- |`).
   - Line 1562 states `In JSON and TOON format, an omittedCounts object ... is returned` without qualifying that `omittedCounts` is `--detailed`-only (compact default uses `omitted`).

### Test Coverage (`packages/cli/test/commands/graph-hotspots.spec.ts`)

| Verify Scenario (New / Modified)                                                  | Status      | Evidence                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compact default JSON and TOON share identical flat rows without JSDoc comments    | **PARTIAL** | Lines 365-408 verify compact JSON rows, `meta: { limit: 1, hasMore: true }`, and comment omission; lines 437-472 check TOON `selector` and no `displayPath`. Missing: `omitted` (`entries`/`expandCommand`) assertion on truncated result, `selectionRange` omission assertion, and JSON/TOON parity assertion. |
| Text output shows compact ranked table and empty-state message                    | **COVERED** | Lines 437-485 verify compact text output with selector and `No hotspots found.` empty-state.                                                                                                                                                                                                                    |
| Docs and detailed flags expand hotspot metadata                                   | **PARTIAL** | Lines 409-435 test `--docs --format json` (not `--format toon`) and `--detailed --format json`, but fixture omits `selectionRange`, so `selectionRange` preservation in `--detailed` is untested.                                                                                                               |
| Command help documents compact output, `--detailed`, `--docs`, and kind semantics | **PARTIAL** | Lines 229-245 verify default kinds and `--include-importer-only` in `--help`, but do not assert `--detailed`, `--docs`, or compact schema (`selector`, `line`, `meta`, `omitted`).                                                                                                                              |
| CLI reference documents `graph hotspots` compact output and bootstrap semantics   | **PARTIAL** | Lines 247-260 only check `docs/cli/cli-reference.md` for default kinds and `--include-importer-only`; do not check `--detailed`, `--docs`, compact schema, `--config`/`--path` bootstrap behavior, or `docs/cli/graph.md` / `docs/guide/code-graph.md`.                                                         |

### Missing Tests (`cli:graph-hotspots`)

1. Compact JSON vs TOON parity test with `selectionRange` and multiline JSDoc comment in fixture, asserting `omitted.entries` + `omitted.expandCommand` and omission of `comment`, `selectionRange`, and `displayPath`.
2. `--docs --format toon` test verifying cleaned comments on compact entries, and `--detailed --format json` asserting `selectionRange` is returned.
3. `--help` assertions for `--detailed`, `--docs`, and compact default schema (`selector`, `line`, `meta`, `omitted`).
4. Documentation alignment checks covering `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` for `--detailed`, `--docs`, compact schema, default kinds (`class,method,function`), `--include-importer-only`, and `--config`/`--path` bootstrap semantics.

### Summary Counts (`cli:graph-hotspots`)

- **Requirements audited (new/modified):** 2 (1 implemented with 1 minor code bug; 1 non-compliant in docs with 4 doc bugs across all 3 doc files)
- **Verify scenarios (new/modified):** 5 total — **1 covered, 4 partial, 0 missing**

---

## 4. Global Specs Compliance

| Global Spec                      | Status   | Notes                                                                                                                              |
| -------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture`   | **PASS** | CLI delegates all graph querying and path projection to `@specd/sdk`; `compact-views.ts` is pure presentation logic with zero I/O. |
| `default:_global/conventions`    | **PASS** | Strict TS, `readonly` interfaces, JSDoc on exported symbols, ESM `.js` extensions, no `any`.                                       |
| `default:_global/cross-platform` | **PASS** | `compact-views.ts` normalizes `\\` to `/` and handles `\r?\n` line endings.                                                        |
| `default:_global/testing`        | **PASS** | Uses Vitest, `*.spec.ts` under `packages/cli/test/`, no snapshots.                                                                 |

---

## Overall Summary Counts (Batch 2: CLI Specs)

| Spec                 | Req (New/Mod) | Code Bugs | Spec Drift |         Doc Bugs / Drift         | Scenarios Total | Covered | Partial | Missing |
| -------------------- | :-----------: | :-------: | :--------: | :------------------------------: | :-------------: | :-----: | :-----: | :-----: |
| `cli:graph-search`   |       3       | 2 (minor) |     0      |             1 (info)             |        6        |    0    |    1    |    5    |
| `cli:graph-impact`   |       2       | 1 (minor) | 1 (minor)  | 2 (1 minor, 1 info) + 1 test bug |        4        |    1    |    1    |    2    |
| `cli:graph-hotspots` |       2       | 1 (minor) |     0      |    4 (1 high, 2 med, 1 minor)    |        5        |    1    |    4    |    0    |
| **Total**            |     **7**     |   **4**   |   **1**    |       **7 (+1 test bug)**        |     **15**      |  **2**  |  **6**  |  **7**  |
