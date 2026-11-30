# Specs Compliance Report — change `code-graph-symbol-contracts`

- **Mode:** change
- **Timestamp:** 20261130-162242
- **Change path:** `specd-sdd/changes/20261015-100556-code-graph-symbol-contracts`
- **Graph:** current (indexed 20261130-162242 window)

## Executive Summary

| Bucket                                 |        Count |
| -------------------------------------- | -----------: |
| Critical / High change-violations      |            0 |
| Medium findings                        |            2 |
| Low / info findings                    |           ~9 |
| Prior remediation items (D1–D4)        | 4/4 resolved |
| Scenario verification (delta + mapped) |     all PASS |

Implementation matches the change’s symbol-contract requirements. Remaining issues are Medium/Low **spec drift / coverage shape**, not blocking implementation bugs.

## Aggregated Findings

### Medium

1. **sqlite-graph-store verify** — Scenario “Version 15 database is rejected…” still says recreate as **version 16** while live schema / v17 requirement expect **17** (spec-ambiguity; impl correct).
2. **traversal** — Sibling requirement prose still enumerates relation sets without `RETURNS`/`THROWS` while the new requirement mandates `SYMBOL_TRAVERSAL_RELATION_TYPES` (spec drift; code uses shared constant).

### Low / info (selected)

- getIncoming contract test covers RETURNS/THROWS more than all five types
- RETURNS/THROWS → public_bindings endpoint case lightly covered
- Signature climb fail-open on declaration lookup errors
- Hotspots field name `directCallers` vs RETURNS/THROWS units (terminology)
- Resolve depth scenario uses assignment chains vs chained-call wording
- SDK search projection duplicates helper; impact deprecated `symbol` ad hoc
- CLI help schema does not enumerate `declarationText`
- Soft coverage: `export default` declarationText case; Go `interface{}` top-type omit

## Detailed Findings

Complete contents of every `_partial-*.md` follow.

---

### Source: `_partial-lang-py-go-php.md`

---

# Partial Audit: python / go / php language adapters

Change: `code-graph-symbol-contracts`  
Auditor: read-only partial worker  
Scope: symbol-contract remediation for assigned specs only  
Assigned:

- `code-graph:python-language-adapter`
- `code-graph:go-language-adapter`
- `code-graph:php-language-adapter`

## Verdict

**PASS 8 / FAIL 0** (symbol-contract verify scenarios)  
**Critical remediation checks: PASS 5 / FAIL 0**

No change-violations, coverage-gaps, or spec-ambiguities found for the audited symbol-contract targets.

---

## Method

1. `changes spec-preview` for each assigned spec (merged requirement + verify text).
2. Graph-first symbol resolution for remediation anchors:
   - `collectPythonTypeReferenceNames` → `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:1115`
   - `collectPhpReturnTypeReferenceNames` → `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:1138`
   - Go helpers: `extractGoFileDescription`, `extractGoCallableHeader`, `extractGoReturnPrincipal`, `resolveGoAssignedBindingName`
3. Direct read of emission sites + paired `symbol contracts` describe blocks in adapter specs tests.
4. Code/specs were **not** modified.

---

## Critical remediation checks

| #   | Check                                                                                                                                 | Result   | Evidence                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Python `Optional[Change]` / `Change\|None` → ReturnType targetName `Change` (not Optional/None) via `collectPythonTypeReferenceNames` | **PASS** | Impl excludes wrappers via `PYTHON_TYPE_WRAPPER_NAMES` (`Optional`, `Union`, …) and non-principals (`None`); emission at `:2911–2917`. Test `Given Optional/union return annotations…` asserts `targetName === 'Change'` and rejects `'Optional[Change]'`, `'Change \| None'`, `'Optional'`, `'None'`.                                                                                |
| 2   | PHP `?Change` / `Change\|null` → ReturnType for `Change` via `collectPhpReturnTypeReferenceNames`                                     | **PASS** | Strips leading `?`, skips `null`, keeps simple type name (`:1138–1159`); emission at `:2642–2644`. Test asserts `targetName === 'Change'` and rejects `'?Change'`, `'Change\|null'`, `'null'`.                                                                                                                                                                                        |
| 3   | Go: package comment, multi-return, no throws for panic; multi-value assignment types non-error binding                                | **PASS** | `extractGoFileDescription` → cleaned package doc; `extractGoCallableHeader` preserves `(*Change, error)`; `extractGoReturnPrincipal` picks first non-`error` (`Change`, unwrap `*`); no throws emitted for `panic`. `resolveGoAssignedBindingName` + `firstEligibleGoBindingName` bind `ch` from `ch, err := …`. Tests cover both scenarios.                                          |
| 4   | `declarationText` excludes export-like wrappers; cleaned comments/docstrings                                                          | **PASS** | Python: rebuilds `def`/`async def` header without decorators/colon (`extractPythonFunctionDeclarationText`). PHP: skips `attribute_list` (`phpDeclarationStartWithoutAttributes`). Go: slices before `{` body. Cleaning via `cleanPythonDocstringText` / `cleanCommentText` + `extractFileDescription` / PHPDoc cleaners. Tests assert cleaned descriptions and wrapper-free headers. |
| 5   | `.pyi` stub shared logical symbol; PHPDoc `@return`/`@throws`                                                                         | **PASS** | Python `.py`/`.pyi` share extensionless surface `ws:src/repo`; stub carries `returnTypeText = "Change"` + principal. PHP: header PHPDoc → `fileDescription`; `@return ?Change` → `returnTypeText`/`returnTypeSupplement`; principal `Change` `requiresUnwrap=false`; `@throws` + body throw dedupe to single `NotFoundError`; `isDirectThrowOperand` true.                            |

---

## Per-spec audit matrix (symbol contracts)

### `code-graph:python-language-adapter`

Requirement: **Python symbol contracts and file descriptions**

| Target                                                         | Op       | Status        | Implementation                                                                                                                                                            | Tests                                    | Confidence |
| -------------------------------------------------------------- | -------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------- |
| Module docstring + decorated `async def … -> Optional[Change]` | scenario | **supported** | `extractPythonFileDescription` / docstring clean; `extractPythonFunctionDeclarationText`; `unwrapPythonReturnPrincipal` (async → `requiresUnwrap=true`); raise/doc throws | `python-language-adapter.spec.ts` ~L2314 | high       |
| `.pyi` stub shares logical surface                             | scenario | **supported** | extensionless module surface for `.py`/`.pyi`; stub contracts on own file                                                                                                 | ~L2579                                   | high       |
| Optional/union ReturnType → terminal `Change`                  | scenario | **supported** | `collectPythonTypeReferenceNames` + ReturnType emission                                                                                                                   | ~L2604                                   | high       |

Notes:

- Terminal-name walk correctly skips typing wrappers (`Optional`) and `None`.
- Principal unwrap: `Optional[T]`/`T|None` keep `requiresUnwrap=false` unless `async def` forces unwrap (matches verify scenario).

### `code-graph:go-language-adapter`

Requirement: **Go symbol contracts and file descriptions**

| Target                                                          | Op       | Status        | Implementation                                                                                                                                | Tests                                | Confidence |
| --------------------------------------------------------------- | -------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---------- |
| Package comment, multi-return, no throws for panic              | scenario | **supported** | `extractGoFileDescription`, `extractGoCallableHeader`, `extractGoReturnPrincipal`, ReturnType via `emitResultBindings`; throws left undefined | `go-language-adapter.spec.ts` ~L2648 | high       |
| Multi-value `ch, err := repo.Load(id)` CallInitialized for `ch` | scenario | **supported** | `resolveGoAssignedBindingName` → first non-`_` LHS; CallInitialized + `assignedBindingName` on call                                           | ~L2694                               | high       |

Notes:

- `panic` produces no `throwsText`/`throwsSupplement`/`throwFacts` (PASS).
- CallInitialized binding fact uses `name=ch` with linkage via call fact (`assignedBindingName`); matches test and idiomatic “first non-error binding” wording in requirement.

### `code-graph:php-language-adapter`

Requirement: **PHP symbol contracts and file descriptions**

| Target                                           | Op       | Status        | Implementation                                                                                          | Tests                                 | Confidence |
| ------------------------------------------------ | -------- | ------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------- |
| PHPDoc `@return`/`@throws` + throw operand       | scenario | **supported** | `extractPhpDocReturnType`, `extractPhpDocThrows`, throw canonicalization/dedupe, `isDirectThrowOperand` | `php-language-adapter.spec.ts` ~L3185 | high       |
| `?Change` / `Change\|null` ReturnType → `Change` | scenario | **supported** | `collectPhpReturnTypeReferenceNames` + ReturnType emission                                              | ~L3261                                | high       |

---

## Findings

_None._

---

## Out of scope (explicit)

This partial does **not** re-audit non-symbol-contract requirements on these specs (Composer/PSR-4, go.mod package resolution, re-export linking, hierarchy, parser-resource registration, etc.). Those remain for other partial workers / full change rollup.

---

## Counts

| Category                         | PASS | FAIL |
| -------------------------------- | ---- | ---- |
| Critical remediation checks      | 5    | 0    |
| Symbol-contract verify scenarios | 8    | 0    |
| Change-violations recorded       | 0    | —    |
| Coverage-gaps recorded           | 0    | —    |

---

### Source: `_partial-model-adapters.md`

---

# Partial Audit: model-adapters

- **Change:** `code-graph-symbol-contracts`
- **Mode:** change audit (post-remediation focus)
- **Assigned specs:** `code-graph:symbol-model`, `code-graph:language-adapter`, `code-graph:typescript-language-adapter`
- **Graph:** fresh (`stale: false`, indexed `2026-11-30T15:22:15.683Z`)
- **Method:** `changes spec-preview` + graph search/impact + targeted reads of implementation/tests (read-only)

## Requirements Summary

### `code-graph:symbol-model`

- `SymbolNode.declarationText` is the declarator header only; `export` / `export default` MUST NOT appear.
- `SymbolNode.comment` is cleaned text (delimiters stripped column-aware).
- Shared sets include `RETURNS`/`THROWS`; return position → `RETURNS` (not `USES_TYPE`); direct throw construction → `THROWS` (not `CONSTRUCTS`).
- `FileNode.description` optional; no `embedding` property; equality remains path-only.

### `code-graph:language-adapter`

- Adapters sole-produce cleaned `FileNode.description` / `SymbolNode.comment` with license/tag precedence rules.
- Contract fields (`declarationText`, supplements, throws text) from own-file parse tree only.
- Emit `BindingSourceKind.ReturnType`, principal unwrap/`requiresUnwrap`, throw facts (no rethrown catch), and `CallInitialized` (suppress on reassignment).

### `code-graph:typescript-language-adapter`

- Declarator-only `declarationText` (no export wrappers); abstract methods as `Method`+`Signature`.
- Promise unwrap + `await` → `unwrappedAtCallSite`; direct throw → `THROWS`.
- `.d.ts` keeps literal `surface`/`filePath` (no `.d.ts`↔`.js`/`.ts` merge).

## Implementation Status

| Focus area                                                                 | Status   | Primary evidence                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. declarationText declarator-only                                         | **PASS** | `extractDeclarationText` slices declarator nodes (`typescript-language-adapter.ts:355+`); test expects `'function helper(): number'` for `export function helper` (`typescript-language-adapter.spec.ts:3177-3200`); symbol-model example uses `'function createChange(...): Change'`   |
| 2. comment cleaned (no `/** */`)                                           | **PASS** | `cleanCommentText` + adapter `extractComment` (`comment-and-doc-helpers.ts:73+`, TS adapter ~254/269); TS test `comment === 'Greets.'`; symbol-model scenario expects `'Computes the hash.'`                                                                                            |
| 3. RETURNS/THROWS relation semantics                                       | **PASS** | Sets in `relation-type.ts:27-44`; resolver maps `ReturnType`→`RETURNS`, throw facts/`isDirectThrowOperand`→`THROWS` (`scoped-binding-environment.ts:248-280`); tests in `relation-type.spec.ts`, `resolve-symbol-reference.spec.ts:1843-1897`, `scoped-binding-environment.spec.ts:376` |
| 4. FileNode.description optional; no embedding                             | **PASS** | `FileNode` interface has optional `description`, no `embedding` (`file-node.ts:10-22`); domain + sqlite tests assert absence                                                                                                                                                            |
| 5. cleaning / license / supplements / top-type / CallInitialized / rethrow | **PASS** | Shared helpers + conformance/adapter tests for fileoverview+license, supplements, top-type omit, CallInitialized suppress, rethrown catch omit                                                                                                                                          |
| 6. abstract method / `.d.ts` / await unwrap                                | **PASS** | TS symbol-contracts tests (`typescript-language-adapter.spec.ts:3154-3349`) match verify scenarios                                                                                                                                                                                      |

## Discrepancies

No change-violations found against the post-remediation focus contracts.

### WARN-1 — Partial coverage: `export default` declarationText not asserted explicitly

- **Label:** coverage-gap (not Impl Bug / Spec Drift)
- **Spec:** `code-graph:typescript-language-adapter` — declarationText excludes `export` / `export default` wrappers; `code-graph:symbol-model` — same rule.
- **Code:** `extractDeclarationText` operates on declarator kinds (`function_declaration`, etc.), not `export_statement`, so export keywords are not included.
- **Evidence:** Named-export case is asserted (`export function helper` → `function helper(): number`). No dedicated assertion for `export default function …`.
- **Severity:** low

### WARN-2 — Partial coverage: Go `interface{}` top-type omitted via AST fallthrough, not named in shared top-type conformance case

- **Label:** coverage-gap
- **Spec:** `code-graph:language-adapter` — omit principal for top types including `interface{}`.
- **Code:** `extractGoReturnPrincipal` returns `undefined` for non-identifier kinds such as `interface_type` (`go-language-adapter.ts:808-821`); comment documents `interface{}` omission.
- **Evidence:** Conformance top-type test covers TS `any`/`unknown`, Python `Any`, PHP `mixed` — not Go `interface{}`.
- **Severity:** low

### WARN-3 — Partial coverage: language-adapter markdown/license scenarios mainly proven via helpers + one TS tagged path

- **Label:** coverage-gap
- **Spec:** verify scenarios under File description / comment cleaning (tagged+license, untagged license-only, markdown list preservation).
- **Code:** `extractFileDescription` / `cleanCommentText` implement the rules; adapters call them.
- **Evidence:** Full matrix in `comment-and-doc-helpers.spec.ts`; TS integration covers `@fileoverview`+license → `fileDescription`, and simple cleaned comment `'Greets.'`. Untagged license-only and markdown-list preservation are not re-asserted end-to-end through every built-in adapter.
- **Severity:** info

## Test Coverage

| Area                                               | Coverage | Key tests                                                                                      |
| -------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------- |
| declarationText (no export)                        | covered  | `typescript-language-adapter.spec.ts` symbol contracts                                         |
| cleaned comments                                   | covered  | TS/Python/Go comment extraction; `comment-and-doc-helpers.spec.ts`                             |
| RETURNS/THROWS sets + edges                        | covered  | `relation-type.spec.ts`; `resolve-symbol-reference.spec.ts`; traversal/hotspot/store contracts |
| FileNode description / no embedding                | covered  | `file-node.spec.ts`; `sqlite-graph-store.spec.ts`; graph-store contract round-trip             |
| supplements / top-type / CallInitialized / rethrow | covered  | `language-adapter-conformance.spec.ts`; TS/Python/PHP adapter specs                            |
| abstract / `.d.ts` / await                         | covered  | `typescript-language-adapter.spec.ts` symbol contracts                                         |

## Missing Tests

1. Explicit `export default function` → declarator-only `declarationText` assertion (WARN-1).
2. Go `func f() interface{}` principal-omit case in conformance/top-type suite (WARN-2).
3. Optional: end-to-end adapter assertions for untagged license-only description skip and markdown-list comment cleaning beyond helper unit tests (WARN-3).

## Counts

| Result   | Count |
| -------- | ----: |
| **pass** |    18 |
| **fail** |     0 |
| **warn** |     3 |

Focus checklist (6/6 pass). Soft coverage warnings do not block the remediations under review.

## Verdict

Post-remediation model/adapter contracts for the three assigned specs are **compliant**. No Spec Drift or Impl Bug discrepancies found in the focus set; remaining items are low/info coverage gaps.

---

### Source: `_partial-remediation-recheck.md`

---

# Partial Audit: Post-verify remediation recheck

**Change:** `code-graph-symbol-contracts`  
**Mode:** change compliance (focused recheck of prior audit findings D1–D4)  
**Date:** 2026-11-30

## Prior findings status

| ID  | Finding                                                                                  | Status       | Evidence                                                                                                                                                                                                                                                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | `declarationText` must not include `export` / `export default`; export via PublicBinding | **RESOLVED** | Merged symbol-model + TS adapter specs require declarator-only. Impl: TS `extractDeclarationText` on declarator node. Tests: `native declarationText is emitted` → `function helper(): number` from `export function helper`. Outline exploration MUST DO documents PublicBinding consumer path. Zero `export function` leftovers in merged symbol-model spec. |
| D2  | Py/PHP ReturnType must walk to terminal type                                             | **RESOLVED** | `collectPythonTypeReferenceNames` + `collectPhpReturnTypeReferenceNames`. Tests: Optional/union → Change; `?Change`/`Change\|null` → Change.                                                                                                                                                                                                                   |
| D3  | Comment scenario cleaned (no `/** */`)                                                   | **RESOLVED** | Merged verify THEN = `'Computes the hash.'`. Adapter tests expect `'Greets.'`.                                                                                                                                                                                                                                                                                 |
| D4  | Schema v17 / no `files.embedding`                                                        | **RESOLVED** | `SQLITE_SCHEMA_VERSION = 17`; sqlite tests persist v17 columns, omit embedding, reject v16.                                                                                                                                                                                                                                                                    |

## Scenario verification (this cycle)

- code-graph suites covering change surface: **1316** + **448** + targeted adapter/sqlite tests — all green
- SDK orchestration: **34** passed
- CLI `graph-search.spec.ts`: **23** passed
- Explore mapping of all delta scenarios: **all PASS** (no FAILs)

## Discrepancies

None identified in remediation scope. VO unit test that stores a raw `/** Greets. */` string when provided is storage-layer fidelity (caller supplies cleaned text); not a contradiction with extraction cleaning.

## Counts

- Requirements rechecked: 4 prior High/Medium findings → 4 resolved
- New discrepancies: 0
- Warnings: 0

---

### Source: `_partial-store-indexer.md`

---

# Partial compliance audit — store / indexer

| Field          | Value                                                                           |
| -------------- | ------------------------------------------------------------------------------- |
| Change         | `code-graph-symbol-contracts`                                                   |
| State          | verifying                                                                       |
| Assigned specs | `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:indexer` |
| Graph          | fresh (`stale: false`, indexed `70f4976c9`)                                     |
| Mode           | read-only; delta-first; graph-first                                             |
| Overall        | **PASS** (implementation satisfies focused contracts; exceptions below)         |

## Focus verdicts

| #   | Focus                                                                                               | Verdict                                |
| --- | --------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | Schema v17: `SQLITE_SCHEMA_VERSION=17`; contract columns; no `files.embedding`; reject v16          | **PASS**                               |
| 2   | Round-trip file `description` + seven symbol contract fields                                        | **PASS**                               |
| 3   | `RETURNS`/`THROWS` endpoint validation; `getIncomingSymbolDependencies` all five types              | **PASS** (impl); partial test coverage |
| 4   | FTS: declaration > supplement; exact name > signature; file description excluded from symbol search | **PASS**                               |
| 5   | Incremental reindex after return-contract change == clean rebuild; Pass 2 order independence        | **PASS**                               |

## Scope (changed contracts)

From `changes spec-preview` deltas:

- **graph-store**: persist/round-trip `FileNode.description` + seven `SymbolNode` contract fields; no embedding; `RETURNS`/`THROWS` in callers/callees + endpoint rules; `getIncomingSymbolDependencies`; contract-aware FTS ranking; deterministic `findSymbols({ filePath })` order.
- **sqlite-graph-store**: schema **17**; DDL for description / seven contract columns / no embedding; shared `SYMBOL_DEPENDENCY_RELATION_TYPES`; weighted `symbol_fts`; reject ≠17 via `GRAPH_STORAGE_RECOVERY_REQUIRED`.
- **indexer**: language-neutral Pass 1 hydrate + Pass 2 principal resolution before chunked relations; incremental closure via `SYMBOL_DEPENDENCY_RELATION_TYPES` + `resolution_steps` ≡ clean rebuild.

## Implementation mapping

| Surface                 | Location                                                                                            | Role                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Schema constant + DDL   | `packages/code-graph/src/infrastructure/sqlite/schema.ts:1–195`                                     | `SQLITE_SCHEMA_VERSION = 17`; `files.description`; seven `symbols` contract cols; no `embedding`; `symbol_fts` columns   |
| Shared dependency vocab | `packages/code-graph/src/domain/value-objects/relation-type.ts:27–33`                               | `CALLS, CONSTRUCTS, USES_TYPE, RETURNS, THROWS`                                                                          |
| Endpoint validation     | `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:4890–4905`                  | `RETURNS`/`THROWS` same as `CALLS`/`CONSTRUCTS`/`USES_TYPE` (symbol → symbol\|public_bindings)                           |
| Incoming deps query     | `…/sqlite-graph-database.ts:1109–1161`; port `…/graph-store.ts:886–893`                             | Join over `SYMBOL_DEPENDENCY_RELATION_TYPES`; row shape matches spec                                                     |
| Persist / hydrate       | `…/sqlite-graph-database.ts:2869–2924` (files), `3037–3097` (symbols), `3984–4038` (`mapSymbolRow`) | All seven fields + description                                                                                           |
| `findSymbols` order     | `…/sqlite-graph-database.ts:~1496`                                                                  | `ORDER BY line ASC, column_number ASC, id ASC` when file-filtered                                                        |
| Weighted FTS + tiers    | `…/sqlite-graph-database.ts:1594–1666`, `3692–3769`                                                 | `bm25(..., 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)`; `ORDER BY identity_tier …, text_score`; file description not in `symbol_fts` |
| Affected-file closure   | `…/sqlite-graph-database.ts:975–1008`; indexer `index-code-graph.ts:2555–2621`                      | Dependency types include `RETURNS`/`THROWS`; resolution_steps reverse walk                                               |
| Pass 2 principals       | `index-code-graph.ts:1607–1799`                                                                     | Imports across chunks → principal pass → then chunked relations                                                          |

## Test evidence

| Scenario intent                                     | Test                                                                                                          | Coverage                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Schema v17 + no embedding + reject v16              | `sqlite-graph-store.spec.ts` (`declares sqlite schema…`, `rejects schema version %s`, `persists schema v17…`) | covered                                                                                      |
| Round-trip description + 7 fields; order            | `graph-store.contract.ts` (`round-trips…`, `orders findSymbols…`)                                             | covered (via `getFile`/`getSymbol`/`bulkLoad`; batch APIs share mapper)                      |
| Incoming deps + RETURNS/THROWS                      | `graph-store.contract.ts` (`includes RETURNS and THROWS dependents…`)                                         | **partial** — RETURNS/THROWS + logical/physical; not CALLS/CONSTRUCTS/USES_TYPE in same case |
| Weighted FTS + name tier + no description pollution | `sqlite-graph-store.spec.ts` (`ranks declarationText above supplements…`)                                     | covered                                                                                      |
| Cross-chunk principals; incremental ≡ rebuild       | `index-code-graph-incremental.spec.ts` (`resolves cross-chunk…`, `Given a return-contract change…`)           | covered                                                                                      |

## Findings

### 1. `spec-ambiguity` — medium

**issue-key:** `specs/code-graph/sqlite-graph-store/verify.md#version-15-rejected:stale-recreate-as-16`

**Target:** sqlite-graph-store — Requirement “Reference schema upgrade” / Scenario “Version 15 database is rejected after the bump” (merged preview still asserts recreate as **version 16**), while Requirement “Symbol contract schema v17…” and `SQLITE_SCHEMA_VERSION` require **17**.

**Reason:** This change’s delta bumped the live schema to 17 and added a v17 verify scenario, but left the adjacent v15-rejection scenario’s recreate target at 16. Implementation correctly opens as 17 / recreates as 17. Specs conflict; not an implementation defect.

**Evidence:**

- `spec::code-graph:sqlite-graph-store/verify (merged)::Version 15… recreates … as version 16`
- `spec::code-graph:sqlite-graph-store/spec (merged)::reference schema MUST be 17`
- `implementation::packages/code-graph/src/infrastructure/sqlite/schema.ts:1::SQLITE_SCHEMA_VERSION = 17`
- `test::packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts:1690,1752–1770::expects 17; rejects 16`

**Recommendation:** Update the stale verify scenario’s recreate clause to version **17** (and optionally refresh older 14→15 narratives in a follow-up).

### 2. `coverage-gap` — low

**issue-key:** `coverage:code-graph:graph-store:getIncomingSymbolDependencies:all-five-types`

**Target:** graph-store — Scenario “getIncomingSymbolDependencies returns dependent identity across all five dependency relation types”.

**Reason:** Implementation queries `SYMBOL_DEPENDENCY_RELATION_TYPES` (all five). Contract test only inserts/asserts `RETURNS`/`THROWS` (plus logical vs physical-only). `CALLS`/`CONSTRUCTS`/`USES_TYPE` are not asserted on this API in the changed scenario suite.

**Evidence:**

- `implementation::packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:1109–1147`
- `test::packages/code-graph/test/domain/ports/graph-store.contract.ts:1422–1551`
- `spec::code-graph:graph-store/verify::all five dependency relation types`

**Recommendation:** Extend the contract test with one incoming relation of each of the five types.

### 3. `coverage-gap` — low

**issue-key:** `coverage:code-graph:graph-store:RETURNS-THROWS:public-bindings-endpoint`

**Target:** graph-store — Scenario “RETURNS and THROWS follow symbol-dependency endpoint validation”.

**Reason:** `relationEndpointsExist` accepts symbol or `public_bindings` targets for `RETURNS`/`THROWS`. Observed tests persist symbol→symbol `RETURNS`/`THROWS`; no dedicated case targets a `public_bindings` id for those types.

**Evidence:**

- `implementation::packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:4897–4905`
- `test::packages/code-graph/test/domain/ports/graph-store.contract.ts:1478–1494`
- `spec::code-graph:graph-store/verify::indexed symbol or public_bindings entry`

**Recommendation:** Add one `RETURNS`/`THROWS` insert whose target is a `public_bindings` id.

## Coherence notes (no extra findings)

- Indexer Pass 2 resolves principals before chunked relation building; `chunkBytes: 1` test confirms order independence.
- `findDirectlyAffectedFiles` and FTS rebuild stay aligned with shared dependency vocab and contract columns.
- No residual `getSymbolCallers` or `FileNode.embedding` in store/domain sources.
- Tasks.md bm25 weight list omits the leading `0.0` for UNINDEXED `id`; runtime `bm25(symbol_fts, 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)` matches the weighted-column requirement (`search_text` > `declaration_text` > comment/supplements).

## Checked-without-exception (summary)

Schema v17 DDL/open/reject-v16; description + seven-field persist/hydrate; deterministic filePath symbol order; shared dependency endpoint rules for `RETURNS`/`THROWS`; identity-before-bm25 FTS ranking and description isolation; Pass 2 principal-before-relations; incremental return-contract reindex ≡ clean rebuild.

## Counts

| Metric              | Value |
| ------------------- | ----- |
| Specs audited       | 3     |
| Focus areas         | 5     |
| change-violation    | 0     |
| coverage-gap        | 2     |
| spec-ambiguity      | 1     |
| possible-regression | 0     |
| baseline-debt       | 0     |
| scope-unknown       | 0     |

## Result

**PASS** — store/indexer implementation matches the change’s focused contracts. Ship blockers: none for implementation. Follow-ups: fix stale “recreate as 16” verify clause; tighten getIncoming / public_bindings endpoint tests.

---

### Source: `_partial-traversal-sdk-cli.md`

---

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
