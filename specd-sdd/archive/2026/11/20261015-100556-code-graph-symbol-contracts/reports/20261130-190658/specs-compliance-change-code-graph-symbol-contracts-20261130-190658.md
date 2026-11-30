# Specs Compliance Report — change `code-graph-symbol-contracts`

- **Mode:** change (full-verify after §9 residual Medium remediation)
- **Timestamp:** 20261130-190658
- **Change path:** `specd-sdd/changes/20261015-100556-code-graph-symbol-contracts`
- **Prior reports:** `20261130-162242`, `20261130-171727`

## Executive Summary

| Bucket                |                                                 Count |
| --------------------- | ----------------------------------------------------: |
| Critical / High       |                                                     0 |
| Medium open           | **0** (prior residual schema-15 ambiguity → resolved) |
| Low open (in-scope)   |                                                     0 |
| Scenario verification |                                              all PASS |

§9 sqlite verify cleanup removed contradictory “Version 15 opens without rebuild” and retargeted unsupported/14-rebuild/missing-column scenarios to ≠**17** public recovery + recreate-as-**17**. Tests reject 10–16 and recreate 14/15/16 → 17.

## Aggregated Findings

### Medium — none open

Prior residual Medium (historical schema-15 openable/rebuild verify) **RESOLVED**.

### Prior remediations still holding

- recreate-as-17 / traversal RETURNS·THROWS sibling prose
- §8 Lows (five-type getIncoming, public_bindings endpoints, export default declarationText, Go interface{}, CLI help)

### Dismissed Low/info

Soft maintainability leftovers (`directCallers` naming, PHP cleaned-comment soft-gap) unchanged by intent.

## Scenario verification (this run)

See vitest summaries in verify session: code-graph adapters/domain/sqlite/ports, sdk orchestration, cli graph-search, §9 schema reject/recreate filters — all PASS.

## Detailed Findings

Complete contents of every `_partial-*.md` follow.

---

### Source: `_partial-store-indexer.md`

---

# Partial compliance recheck — store / indexer / symbol-model

| Field          | Value                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Change         | `code-graph-symbol-contracts`                                                                              |
| Report         | `reports/20261130-190658`                                                                                  |
| Mode           | read-only recheck of residual Medium from `reports/20261130-171727`                                        |
| Assigned specs | `code-graph:sqlite-graph-store`, `code-graph:graph-store`, `code-graph:indexer`, `code-graph:symbol-model` |
| Method         | `changes spec-preview … --artifact verify` + implementation/test evidence; no code/spec edits              |
| Overall        | **PASS** — prior residual Medium cleared; no new Critical/High/Medium/Low findings                         |

## Prior residual — remediation status

| Prior (`171727`)                                                                                                        | Severity                | Status       | Evidence                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Historical sqlite verify scenarios treating schema **15** as openable / rebuild target (`stale-v15-openable-scenarios`) | Medium `spec-ambiguity` | **RESOLVED** | Merged verify no longer contains contradictory openable-v15 scenarios; rejection + recreate narrative is authoritative at **17** |

## Focus confirmations (`code-graph:sqlite-graph-store` merged verify)

Source: `node packages/cli/dist/index.js changes spec-preview code-graph-symbol-contracts code-graph:sqlite-graph-store --artifact verify --format text`

| #   | Claim                                                                                                                  | Result   | Evidence                                                                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | NO scenario titled **“Version 15 opens without rebuild”**                                                              | **PASS** | Zero matches for `opens without rebuild` / `rebuilds safely as 15` / `newer than 15` in merged verify                                                                                    |
| 2   | **“Unsupported schema versions are incompatible”** = any value other than **17** → `GraphStorageRecoveryRequiredError` | **PASS** | GIVEN `meta.schemaVersion` is any value other than 17; THEN public error `GraphStorageRecoveryRequiredError` / `SCHEMA_INCOMPATIBLE`; no rows read; no `ALTER TABLE`                     |
| 3   | **“SQLite schema 14 rebuilds safely as 17”**                                                                           | **PASS** | GIVEN schema 14 / expect 17; read → recovery error without empty recreation; index rotates epoch and opens schema **17**; no in-place `ALTER TABLE`                                      |
| 4   | Missing-column v15 → public recovery + recreate as **17**                                                              | **PASS** | Scenario **“Version 15 database missing a required column is recreated”**: open → `GraphStorageRecoveryRequiredError` / `SCHEMA_INCOMPATIBLE`; `graph index` recreates as version **17** |
| 5   | Tests reject 10–16; recreate 14/15/16 → **17** with `GRAPH_STORAGE_RECOVERY_REQUIRED`                                  | **PASS** | See test matrix below                                                                                                                                                                    |

### Related scenarios still present (not contradictory)

These keep “schema 15” in titles but describe **column/payload shape**, not openable-as-current behaviour. They do **not** revive the prior Medium:

- “Version 15 persists occurrence form and project-relative paths”
- “Worker row uses schema 15 declaration columns”
- “Version 15 persists local binding source ranges”
- “SQLite batches reverse coverage…” (WHEN bulk schema 15 generation…)
- “Version 15 database is rejected after the bump” → recreate as **17** (aligned)

Also present: “Schema v17 persists contract columns… and rejects v16 stores” under “Symbol contract schema v17 and weighted FTS”.

## Implementation + test matrix

| Claim                              | Evidence                                                                                                                                                                                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current schema constant            | `packages/code-graph/src/infrastructure/sqlite/schema.ts:1` — `SQLITE_SCHEMA_VERSION = 17`; test asserts `toBe(17)` at `sqlite-graph-store.spec.ts:1690`                                                                                 |
| Reject ≠17 without mutate          | `sqlite-graph-store.spec.ts:1752–1789` — `it.each(['10'..'16'])` open → `GraphStorageRecoveryRequiredError` / `GRAPH_STORAGE_RECOVERY_REQUIRED` / `SCHEMA_INCOMPATIBLE`; table shape + meta version unchanged                            |
| Recreate 14/15/16 → 17             | `sqlite-graph-store.spec.ts:1896–1961` — `it.each(['14','15','16'])` reject with recovery code; `recreate()` + open → meta `17`, `files.description` present, no `embedding`, seven symbol contract columns; storage epoch rotated       |
| Missing required column → recovery | `sqlite-graph-store.spec.ts:1584–1607` — same-version DB with dropped required column → `GraphStorageRecoveryRequiredError` / `SCHEMA_INCOMPATIBLE`; `recreate()` then open succeeds (covers public recovery path paired with verify #4) |
| Current 17 reopen                  | `sqlite-graph-store.spec.ts:1792+` — reopens schema 17 without rebuilding stored member rows                                                                                                                                             |

## Spot-check — `code-graph:graph-store` (prior Low §8)

| Claim                                     | Spec (merged verify)                                                                                                                                              | Test                                                                                                          |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Five-type `getIncomingSymbolDependencies` | Scenario **“getIncomingSymbolDependencies returns dependent identity across all five dependency relation types”** — CALLS, CONSTRUCTS, USES_TYPE, RETURNS, THROWS | `packages/code-graph/test/domain/ports/graph-store.contract.ts:1554` — asserts length 5 across all five types |
| RETURNS/THROWS → `public_bindings`        | Scenario **“RETURNS and THROWS follow symbol-dependency endpoint validation”** — targets indexed symbol or `public_bindings` entry                                | `graph-store.contract.ts:1617` — `persists RETURNS and THROWS relations targeting a public_bindings entry`    |

## Assigned-spec note (indexer / symbol-model)

No new deltas re-audited beyond the residual Medium scope and the graph-store spot-check. Prior `171727` pass for indexer/symbol-model remediations was not reopened; nothing in the corrected sqlite verify history contradicts those contracts.

## Findings

**None.** Prior Medium `spec-ambiguity` (`stale-v15-openable-scenarios`) is cleared. No change-violation, coverage-gap, possible-regression, baseline-debt, or scope-unknown recorded for this partial.

## Counts

| Severity | Count                             |
| -------- | --------------------------------- |
| Critical | 0                                 |
| High     | 0                                 |
| Medium   | 0 (prior residual → **RESOLVED**) |
| Low      | 0                                 |

| Category            | Count |
| ------------------- | ----- |
| change-violation    | 0     |
| coverage-gap        | 0     |
| spec-ambiguity      | 0     |
| possible-regression | 0     |
| baseline-debt       | 0     |
| scope-unknown       | 0     |

## Result

Store/indexer partial recheck **PASS**. Historical sqlite verify no longer treats schema 15 as openable or as the rebuild target; unsupported versions are ≠17; schema 14 rebuilds as 17; missing-column recovery is public + recreate-as-17; tests reject 10–16 and recreate 14/15/16 → 17 with `GRAPH_STORAGE_RECOVERY_REQUIRED`. Graph-store five-type getIncoming + RETURNS/THROWS→`public_bindings` remain present.

---

### Source: `_partial-lang-adapters.md`

---

# Partial Audit: language adapters (post–§9 sqlite verify cleanup recheck)

**Change:** `code-graph-symbol-contracts`  
**Mode:** read-only change compliance (focused recheck)  
**Date:** 2026-11-30  
**REPORT_DIR:** `specd-sdd/changes/20261015-100556-code-graph-symbol-contracts/reports/20261130-190658`  
**Prior context:** `reports/20261130-171727/_partial-lang-adapters.md`, `reports/20261130-171727/_partial-full-verify-recheck.md`  
**Trigger:** recheck after §9 sqlite verify cleanup (store schema recreate path); language-adapter surface should be unaffected but remediations re-verified.

## Assigned specs

| Spec ID                                  | Role                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `code-graph:language-adapter`            | Shared port: cleaned comments, contract text, ReturnType → RETURNS, top-type principal omit, call-initialized / rethrow rules  |
| `code-graph:typescript-language-adapter` | Declarator-only `declarationText` (no `export` / `export default`); PublicBinding for export; Promise/await; JSDoc supplements |
| `code-graph:python-language-adapter`     | Terminal ReturnType walk; cleaned docs; `.pyi` surface                                                                         |
| `code-graph:go-language-adapter`         | Multi-return principal; omit `interface{}` / `any` / error-only; no throws for panic                                           |
| `code-graph:php-language-adapter`        | Terminal ReturnType for `?T` / `T\|null`; PHPDoc; cleaned comments                                                             |

## Method

1. Graph reindexed (`graph index`) after `stale: true` / `CONTENT_KNOWN_STALE` on `code-graph`.
2. Merged previews via `changes spec-preview code-graph-symbol-contracts <specId>` (cached under `_preview-cache/`).
3. Graph search for `declarationStartIndex`, `extractDeclarationText`, `extractGoReturnPrincipal`, `collectPythonTypeReferenceNames`, `collectPhpReturnTypeReferenceNames`, `cleanCommentText`.
4. Targeted reads of emission sites + paired adapter / conformance tests.
5. Vitest filter on remediation scenarios: **PASS 30 / FAIL 0**.
6. Code and specs were **not** modified; only this report file (and preview cache) written.

---

## Focus remediation recheck (prior Lows)

| #   | Prior Low / remediation                                                | Status       | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | ---------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | TS `export default function`: `declarationText` omits `export default` | **RESOLVED** | Merged TS: declarator-only header, exclude module-export keywords. Impl: `declarationStartIndex` skips decorators only (`typescript-language-adapter.ts:318–325`); `extractDeclarationText` slices declarator (`:355–383`); emit uses declarator node (`:1999`). Test: `Given export default function…` → `'function hidden(): void'` (`typescript-language-adapter.spec.ts:3203–3211`); also `export function helper` → `'function helper(): number'` (`:3181–3190`).                                            |
| R2  | Export status via **PublicBinding**, not `declarationText`             | **RESOLVED** | PublicBinding fixtures bind `export default` under exported name `default` (target `hidden`) and plain `export function plain` (`typescript-language-adapter.spec.ts:1476–1601` region). Declaration text remains declarator-only (R1).                                                                                                                                                                                                                                                                           |
| R3  | Go `interface{}` top-type omit (conformance)                           | **RESOLVED** | Merged language-adapter: top types include `interface{}`; omit principal. Impl: `extractGoReturnPrincipal` returns `undefined` for non-`type_identifier` / non-`qualified_type` (empty `interface_type` falls through) (`go-language-adapter.ts:770–821`); `any`/`error`/primitives in `GO_NON_PRINCIPAL_TYPES` (`:601–624`). Conformance: `Given language top-type returns…` includes Go `func a() interface{}` → empty `returnPrincipalFacts` (`language-adapter-conformance.spec.ts:1865–1894`).               |
| R4  | ReturnType terminal walk (Py / PHP)                                    | **RESOLVED** | Spec: MUST NOT emit whole annotation / whole-union as sole target. Impl: `collectPythonTypeReferenceNames` AST walk skips wrappers/`None` (`python-language-adapter.ts:1115–1150`, emit `:2911–2917`); `collectPhpReturnTypeReferenceNames` strips `?`, skips `null`, keeps simple type (`php-language-adapter.ts:1138–1159`, emit `:2642–2644`). Tests: Optional/union → `Change` (`python-language-adapter.spec.ts:2604–2627`); `?Change`/`Change\|null` → `Change` (`php-language-adapter.spec.ts:3261–3278`). |
| R5  | `declarationText` declarator-only / cleaned comments across adapters   | **RESOLVED** | Shared `cleanCommentText` / `normalizeContractText` (`comment-and-doc-helpers.ts:73+`); TS/Py/Go assert cleaned comments (`Greets.` / `Greets the user.` / `Greets someone.`); PHP emit path `cleanCommentText(extractRawComment(...))` (`php-language-adapter.ts:3264`). Headers exclude export/decorators/attributes/bodies per language helpers.                                                                                                                                                               |

§9 sqlite verify cleanup does **not** touch language-adapter emit paths; no adapter regression observed relative to `20261130-171727`.

---

## Per-spec audit matrix (symbol-contract surface)

### `code-graph:language-adapter`

| Target behavior                                                                                        | Status        | Confidence |
| ------------------------------------------------------------------------------------------------------ | ------------- | ---------- |
| File description + column-aware cleaned comments                                                       | **supported** | high       |
| Contract text producers (`declarationText`, return/throws + supplements)                               | **supported** | high       |
| ReturnType → RETURNS pipeline; principal unwrap; top-type omit (`any`/`unknown`/`mixed`/`interface{}`) | **supported** | high       |
| Reassigned CallInitialized omit; rethrown catch omit                                                   | **supported** | high       |

### `code-graph:typescript-language-adapter`

| Target behavior                                                    | Status        | Confidence |
| ------------------------------------------------------------------ | ------------- | ---------- |
| Declarator-only `declarationText` (no `export` / `export default`) | **supported** | high       |
| PublicBinding for exports                                          | **supported** | high       |
| Abstract method Signature + Promise principal unwrap               | **supported** | high       |
| JSDoc supplements when header omits types                          | **supported** | high       |

### `code-graph:python-language-adapter`

| Target behavior                                             | Status        | Confidence |
| ----------------------------------------------------------- | ------------- | ---------- |
| Module docstring / cleaned comments / native `def` headers  | **supported** | high       |
| Optional/union ReturnType → terminal `Change`               | **supported** | high       |
| `.pyi` shared logical surface + stub return                 | **supported** | high       |
| `await` → `unwrappedAtCallSite`; Awaitable/Coroutine unwrap | **supported** | high       |

### `code-graph:go-language-adapter`

| Target behavior                                                        | Status        | Confidence |
| ---------------------------------------------------------------------- | ------------- | ---------- |
| Package doc; multi-return `declarationText`; first non-error principal | **supported** | high       |
| No throws / ignore panic                                               | **supported** | high       |
| `ch, err :=` CallInitialized; reassignment suppress                    | **supported** | high       |
| `interface{}` principal omit                                           | **supported** | high       |

### `code-graph:php-language-adapter`

| Target behavior                                            | Status               | Confidence            |
| ---------------------------------------------------------- | -------------------- | --------------------- |
| Header PHPDoc; `@return`/`@throws`; throw operand / dedupe | **supported**        | high                  |
| `?Change` / `Change\|null` ReturnType → `Change`           | **supported**        | high                  |
| CallInitialized + reassignment                             | **supported**        | high                  |
| Cleaned `SymbolNode.comment`                               | **supported** (impl) | high / medium on test |

---

## Findings

### Critical / High / Medium

_None._

### Low (new)

_None introduced by this recheck._

### Residual note (pre-existing, non-blocking)

- **PHP adapter suite still lacks an explicit cleaned-`SymbolNode.comment` expect** (TS/Py/Go have them; PHP only asserts `fileDescription` / contracts). Implementation cleans via shared helper; language-adapter markdown-list cleaning covered in `comment-and-doc-helpers.spec.ts`. Leftover coverage soft-gap from earlier audits — not a change-violation and not a regression of R1–R5.

---

## Coherence (cross-adapter)

- Export keywords stay out of `declarationText`; export visibility is PublicBinding-only (TS).
- ReturnType targets align with principal terminal identifiers (Py/PHP; Go uppercase type ids; TS type-reference extract).
- Top-type principal omission shared across four languages in one conformance test including Go `interface{}`.
- Comment cleaning centralized; adapters call the same strip/dedent rules.

No cross-adapter contradiction vs merged requirements for the remediation set after §9.

---

## Test evidence (this cycle)

```
vitest … typescript|python|go|php-language-adapter + language-adapter-conformance + comment-and-doc-helpers
  -t "export default|declarationText|Optional/union|Nullable|?Change|top-type|Greets|interface\{\}|ReturnType tar|…"
→ PASS (30) FAIL (0) skipped (590)
```

---

## Counts

| Severity | New open                                                       | Prior focus remediations |
| -------- | -------------------------------------------------------------- | ------------------------ |
| Critical | 0                                                              | —                        |
| High     | 0                                                              | —                        |
| Medium   | 0                                                              | —                        |
| Low      | 0 new (1 residual PHP comment coverage soft-gap, pre-existing) | R1–R5 **RESOLVED**       |

**Verdict:** post–§9 lang-adapter recheck **PASS**. No new Critical/High/Medium/Low change-violations against merged language-adapter requirements for the assigned specs.

---

### Source: `_partial-traversal-sdk-cli.md`

---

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
