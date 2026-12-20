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
