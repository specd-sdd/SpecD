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
