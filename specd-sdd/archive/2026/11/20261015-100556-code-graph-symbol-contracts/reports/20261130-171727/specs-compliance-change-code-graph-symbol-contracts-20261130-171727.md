# Specs Compliance Report — change `code-graph-symbol-contracts`

- **Mode:** change (full-verify re-audit after Both remediation)
- **Timestamp:** 20261130-171727
- **Change path:** `specd-sdd/changes/20261015-100556-code-graph-symbol-contracts`
- **Prior report:** `reports/20261130-162242`

## Executive Summary

| Bucket                         |                                         Count |
| ------------------------------ | --------------------------------------------: |
| Critical / High                |                                             0 |
| Medium open                    | **1** (new residual; prior 2 Medium resolved) |
| Low open (in-scope)            |                                             0 |
| Prior Low §8 remediations      |                                  5/5 resolved |
| Scenario verification (vitest) |                                      all PASS |

Implementation and prior Medium remediations (sqlite recreate-as-17; traversal RETURNS/THROWS sibling prose) are clean. One residual Medium **spec-ambiguity** remains: historical sqlite verify scenarios still treat schema 15 as openable / rebuild target while the bumped contract rejects ≠17.

## Aggregated Findings

### Medium (1)

1. **sqlite-graph-store verify** — After fixing “Version 15 rejected… recreate as 17”, adjacent historical scenarios still assert contradictory live behaviour:
   - “Version 15 opens without rebuild”
   - “Unsupported schema versions…” framed around schema **15**
   - “SQLite schema 14 rebuilds safely as **15**”

   Spec drift / incomplete delta cleanup — implementation correctly rejects 15/16 and recreates as 17.

### Prior Medium → resolved

1. recreate-as-16 → **17** (THEN + tests)
2. traversal sibling enumerations omit RETURNS/THROWS → shared `SYMBOL_TRAVERSAL_RELATION_TYPES` prose + imports

### Prior Low §8 → resolved

- getIncoming five-type contract test
- RETURNS/THROWS → public_bindings endpoint test
- TS `export default` declarationText
- Go `interface{}` top-type omit
- CLI help enumerates `declarationText`

### Dismissed Low/info (unchanged intent)

- `directCallers` naming soft-drift; Method+Signature fail-open; fluent-vs-assignment fixture shape; PHP cleaned-comment soft-gap

## Scenario verification (this run)

| Suite                                                                 | Result                    |
| --------------------------------------------------------------------- | ------------------------- |
| `@specd/code-graph` tree-sitter / domain / sqlite / ports / use-cases | 46 files, **1323** passed |
| `@specd/sdk` graph search/hotspots/impact                             | 3 files, **34** passed    |
| `@specd/cli` graph-search                                             | 1 file, **24** passed     |
| §8 named contract/sqlite filters                                      | **13** passed             |

## Detailed Findings

Complete contents of every `_partial-*.md` follow.

---

### Source: `_partial-store-indexer.md`

---

# Partial compliance re-audit — store / indexer / symbol-model

| Field          | Value                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Change         | `code-graph-symbol-contracts`                                                                               |
| Report         | `reports/20261130-171727`                                                                                   |
| Mode           | read-only re-audit after Medium remediation + Low §8 test gaps                                              |
| Assigned specs | `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:indexer`, `code-graph:symbol-model`  |
| Method         | `changes spec-preview` (merged) + graph/file evidence; no code/spec edits                                   |
| Overall        | **PASS** for remediations under test; one residual Medium `spec-ambiguity` remains in sqlite verify history |

## Prior findings — remediation status

| Prior                                                | Severity | Status       | Evidence                                                                                                     |
| ---------------------------------------------------- | -------- | ------------ | ------------------------------------------------------------------------------------------------------------ |
| sqlite verify “Version 15 rejected…” recreate as v16 | Medium   | **RESOLVED** | Merged THEN: recreates as version **17**. `SQLITE_SCHEMA_VERSION = 17`. Test rejects 16 and recreates as 17. |
| getIncoming five-type coverage                       | Low (§8) | **RESOLVED** | `graph-store.contract.ts` — `returns dependent identity across all five dependency relation types`           |
| RETURNS/THROWS → `public_bindings` endpoint          | Low (§8) | **RESOLVED** | `graph-store.contract.ts` — `persists RETURNS and THROWS relations targeting a public_bindings entry`        |

## Focus checks

### 1. Schema v17 + reject 16→17 — PASS

| Claim                         | Evidence                                                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Merged verify recreate target | `code-graph:sqlite-graph-store` verify — Scenario “Version 15 database is rejected after the bump” → `graph index` recreates as version **17**             |
| Requirement                   | Reference schema upgrade: MUST be **17**; opening v16+ older → `GRAPH_STORAGE_RECOVERY_REQUIRED`; inserts use version **17** columns                       |
| Constant                      | `packages/code-graph/src/infrastructure/sqlite/schema.ts:1` — `SQLITE_SCHEMA_VERSION = 17`                                                                 |
| Reject matrix                 | `sqlite-graph-store.spec.ts:1752–1785` — `it.each(['10'..'16'])` rejects without altering tables                                                           |
| 16→17 recreate                | `sqlite-graph-store.spec.ts:1892–1955` — rejects schema 16; `recreate()` + open → meta `17`, `description` present, no `embedding`, seven contract columns |

### 2. graph-store getIncoming + RETURNS/THROWS endpoints — PASS

| Claim            | Evidence                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spec             | Merged graph-store: five-type `getIncomingSymbolDependencies`; RETURNS/THROWS share endpoint rules with symbol or `public_bindings` target                                |
| Impl             | `sqlite-graph-database.ts:1109+` (`getIncomingSymbolDependencies`); `relationEndpointsExist` folds `Returns`/`Throws` with `Calls`/`Constructs`/`UsesType` (`:4897–4905`) |
| Five types       | `graph-store.contract.ts:1554–1615` — CALLS, CONSTRUCTS, USES_TYPE, RETURNS, THROWS → length 5                                                                            |
| public_bindings  | `graph-store.contract.ts:1617–1728` — `addRelations` RETURNS/THROWS with `target: binding.id`; outgoing + stats assert persist                                            |
| Logical/physical | `graph-store.contract.ts:1422–1552` — RETURNS/THROWS with `dependentLogicalId` when declared; physical-only undefined                                                     |

### 3. Round-trip / FTS / indexer / symbol-model — PASS (no new gaps)

| Area             | Evidence                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract persist | Domain: `file-node.ts` `description` (no embedding); `symbol-node.ts` seven contract fields. Tests: `file-node.spec.ts:31+`, `symbol-node.spec.ts` contract fields; store contract round-trip + `sqlite-graph-store.spec.ts` DDL assertions |
| Weighted FTS     | `sqlite-graph-database.ts:1616` — `bm25(symbol_fts, 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)`; verify scenarios for declaration > supplement + description isolation covered in sqlite tests                                                          |
| Shared vocab     | `relation-type.ts:27+` — `SYMBOL_DEPENDENCY_RELATION_TYPES` = five types; `relation-type.spec.ts` frozen equality                                                                                                                           |
| Indexer          | Merged “Symbol contract indexing…”; tests `index-code-graph-incremental.spec.ts:425` cross-chunk principals, `:486` return-contract incremental ≡ rebuild                                                                                   |
| getCallers prose | Merged graph-store now lists RETURNS/THROWS on getCallers/getCallees (prior Medium prose understatement remediated)                                                                                                                         |

## Findings

### 1. `spec-ambiguity` — medium (residual)

**issue-key:** `specs/code-graph/sqlite-graph-store/verify.md#reference-schema-upgrade:stale-v15-openable-scenarios`

**Target:** `code-graph:sqlite-graph-store` — Requirement “Reference schema upgrade” verify scenarios that still describe schema **15** as the live openable revision.

**Reason:** Requirements and the remediations correctly require current schema **17** and reject ≠17 (including the fixed “Version 15 … rejected after the bump → recreate as 17”). Adjacent historical verify scenarios still assert current runtime behaviour that contradicts that contract:

- “Version 15 opens without rebuild” (open read must succeed / no recreate)
- “Unsupported schema versions are incompatible” (window framed as older than 14 or newer than **15**; “no rows beside schema 15”)
- “SQLite schema 14 rebuilds safely as **15**”

Implementation and the v17 scenarios follow the bumped contract. Merged verify still contains mutually exclusive expected outcomes for a v15 meta row. Incomplete delta cleanup of historical scenarios — not an implementation defect.

**Evidence:**

- `spec::code-graph:sqlite-graph-store/verify (merged)::Version 15 opens without rebuild`
- `spec::code-graph:sqlite-graph-store/verify (merged)::Unsupported schema versions… newer than 15`
- `spec::code-graph:sqlite-graph-store/verify (merged)::SQLite schema 14 rebuilds safely as 15`
- `spec::code-graph:sqlite-graph-store (merged)::reference schema MUST be 17; Version 15 rejected → recreate as 17`
- `implementation::packages/code-graph/src/infrastructure/sqlite/schema.ts:1::SQLITE_SCHEMA_VERSION = 17`
- `test::packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts:1752,1892::rejects 15/16; recreates as 17`

**Recommendation:** MODIFY or REMOVE the stale “opens without rebuild” / “rebuilds as 15” / “newer than 15” scenarios so only the v17 rejection+recreate narrative remains authoritative (retain column-shape history only as non-behavioural notes if needed).

## Coherence (no extra findings)

- Endpoint validation, incoming-deps query, affected-file closure, and traversal share `SYMBOL_DEPENDENCY_RELATION_TYPES`.
- Indexer Pass 2 principal-before-relations remains covered by cross-chunk + incremental equivalence tests.
- No residual `FileNode.embedding` or `getSymbolCallers` in store/domain sources checked for this batch.

## Counts

| Metric              | Value                                      |
| ------------------- | ------------------------------------------ |
| Specs audited       | 4                                          |
| change-violation    | 0                                          |
| coverage-gap        | 0 (prior 2 Low → resolved)                 |
| spec-ambiguity      | 1 Medium (residual historical verify)      |
| possible-regression | 0                                          |
| baseline-debt       | 0                                          |
| scope-unknown       | 0                                          |
| Critical / High     | 0                                          |
| Medium open         | 1 (prior Medium recreate-as-16 → resolved) |
| Low open            | 0                                          |

## Result

Remediation of the prior Medium (recreate as **17**) and Low §8 tests (five-type getIncoming + RETURNS/THROWS→`public_bindings`) is **verified clean**. Implementation of assigned store/indexer/symbol-model contracts matches the change. One residual Medium `spec-ambiguity` remains: historical sqlite verify scenarios still claim schema 15 is openable / rebuild target.

---

### Source: `_partial-lang-adapters.md`

---

# Partial Audit: language adapters (symbol-contract recheck)

**Change:** `code-graph-symbol-contracts`  
**Mode:** read-only change compliance (focused recheck)  
**Date:** 2026-11-30  
**REPORT_DIR:** `specd-sdd/changes/20261015-100556-code-graph-symbol-contracts/reports/20261130-171727`  
**Prior context:** `reports/20261130-162242` (remediation + py/go/php), `reports/20261130-171727/_partial-full-verify-recheck.md`

## Assigned specs

| Spec ID                                  | Role                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `code-graph:language-adapter`            | Shared port: cleaned comments, contract text, ReturnType → RETURNS, top-type principal omit, call-initialized / rethrow rules  |
| `code-graph:typescript-language-adapter` | Declarator-only `declarationText` (no `export` / `export default`); PublicBinding for export; Promise/await; JSDoc supplements |
| `code-graph:python-language-adapter`     | Terminal ReturnType walk; cleaned docs; `.pyi` surface                                                                         |
| `code-graph:go-language-adapter`         | Multi-return principal; omit `interface{}` / `any` / error-only; no throws for panic                                           |
| `code-graph:php-language-adapter`        | Terminal ReturnType for `?T` / `T\|null`; PHPDoc; cleaned comments                                                             |

## Method

1. Merged previews via `changes spec-preview code-graph-symbol-contracts <specId>` (cached under `_preview-cache/`).
2. Graph index refreshed (`graph index`); symbol search for `declarationStartIndex`, `extractDeclarationText`, `collectPythonTypeReferenceNames`, `collectPhpReturnTypeReferenceNames`, `extractGoReturnPrincipal`, `cleanCommentText` / `cleanPythonDocstringText`.
3. Targeted reads of emission sites + paired adapter / conformance tests.
4. Vitest filter on remediation scenarios: **PASS 30 / FAIL 0**.
5. Code and specs were **not** modified; only this report file is written.

---

## Focus remediation recheck

| #   | Prior Low / remediation                                                | Status       | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | ---------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | TS `export default function`: `declarationText` omits `export default` | **RESOLVED** | Spec: TS contracts — declarator-only header, exclude module-export keywords. Impl: `extractDeclarationText` slices from declarator via `declarationStartIndex` (decorators only), never the parent `export_statement` (`typescript-language-adapter.ts:318–383`, `:1999`). Tests: `Given export default function…` → `'function hidden(): void'`; also `export function helper` → `'function helper(): number'` (`typescript-language-adapter.spec.ts:3177–3211`).                                  |
| R2  | Export status via **PublicBinding**, not `declarationText`             | **RESOLVED** | PublicBinding suite binds `export default` under exported name `default` (target `hidden`), and plain `export function plain` under `plain` (`typescript-language-adapter.spec.ts:1570–1601`). Declaration text remains declarator-only (R1).                                                                                                                                                                                                                                                       |
| R3  | Go `interface{}` top-type omit (conformance)                           | **RESOLVED** | Merged language-adapter: top types include `interface{}`; omit principal. Impl: `extractGoReturnPrincipal` returns `undefined` for non-`type_identifier` / non-`qualified_type` results (empty `interface_type` falls through) (`go-language-adapter.ts:770–821`); `any`/`error`/primitives in `GO_NON_PRINCIPAL_TYPES`. Test: conformance `Given language top-type returns…` includes Go `func a() interface{}` → empty `returnPrincipalFacts` (`language-adapter-conformance.spec.ts:1865–1894`). |
| R4  | ReturnType terminal walk (Py / PHP)                                    | **RESOLVED** | Spec: MUST NOT emit whole annotation / whole-union as sole target. Impl: `collectPythonTypeReferenceNames` AST walk skips wrappers/`None` (`python-language-adapter.ts:1115–1150`, emit `:2911–2917`); `collectPhpReturnTypeReferenceNames` strips `?`, skips `null`, keeps simple type (`php-language-adapter.ts:1138–1159`, emit `:2642–2644`). Tests: Optional/union → `Change`; `?Change`/`Change\|null` → `Change` (adapter specs ~L2604 / ~L3261).                                            |
| R5  | `declarationText` declarator-only / cleaned comments across adapters   | **RESOLVED** | Shared `cleanCommentText` / `normalizeContractText` (`comment-and-doc-helpers.ts`); TS/Py/Go assert cleaned comments (`Greets.` / `Greets the user.` / `Greets someone.`); PHP emit path `cleanCommentText(extractRawComment(...))` (`php-language-adapter.ts:3264+`). Headers exclude export/decorators/attributes/bodies per language helpers. Helper unit test covers markdown `*` column strip.                                                                                                 |

---

## Per-spec audit matrix (symbol-contract surface)

### `code-graph:language-adapter`

| Target behavior                                                                                        | Status        | Implementation / tests                                                                   | Confidence |
| ------------------------------------------------------------------------------------------------------ | ------------- | ---------------------------------------------------------------------------------------- | ---------- |
| File description + column-aware cleaned comments                                                       | **supported** | Shared helpers + per-adapter emit; helper + TS/Py/Go comment tests; conformance fixtures | high       |
| Contract text producers (`declarationText`, return/throws + supplements)                               | **supported** | All four adapters emit native headers + supplements per precedence                       | high       |
| ReturnType → RETURNS pipeline; principal unwrap; top-type omit (`any`/`unknown`/`mixed`/`interface{}`) | **supported** | Conformance top-type case covers TS/Py/PHP/Go                                            | high       |
| Reassigned CallInitialized omit; rethrown catch omit                                                   | **supported** | Conformance + adapter contract suites (Go reassignment added; TS/Py rethrow)             | high       |

### `code-graph:typescript-language-adapter`

| Target behavior                                                    | Status        | Evidence                                      | Confidence |
| ------------------------------------------------------------------ | ------------- | --------------------------------------------- | ---------- |
| Declarator-only `declarationText` (no `export` / `export default`) | **supported** | R1 tests + `extractDeclarationText`           | high       |
| PublicBinding for exports                                          | **supported** | R2 PublicBinding suite                        | high       |
| Abstract method Signature + Promise principal unwrap               | **supported** | Contract suite abstract_method_signature case | high       |
| JSDoc supplements when header omits types                          | **supported** | `@returns`/`@throws` contract test            | high       |

### `code-graph:python-language-adapter`

| Target behavior                                                                   | Status        | Evidence                                            | Confidence |
| --------------------------------------------------------------------------------- | ------------- | --------------------------------------------------- | ---------- |
| Module docstring / cleaned comments / native `def` headers                        | **supported** | Contract + earlier comment tests                    | high       |
| Optional/union ReturnType → terminal `Change`                                     | **supported** | R4                                                  | high       |
| `.pyi` shared logical surface + stub return                                       | **supported** | Contract suite                                      | high       |
| `await` → `unwrappedAtCallSite`; Awaitable/Coroutine unwrap; tuple unpack exclude | **supported** | Contract tests present (prior coverage gaps closed) | high       |

### `code-graph:go-language-adapter`

| Target behavior                                                                    | Status        | Evidence                                    | Confidence |
| ---------------------------------------------------------------------------------- | ------------- | ------------------------------------------- | ---------- |
| Package doc; multi-return `declarationText`; ReturnType; first non-error principal | **supported** | Contract suite + `extractGoReturnPrincipal` | high       |
| No throws / ignore panic                                                           | **supported** | Contract suite                              | high       |
| `ch, err :=` CallInitialized; reassignment suppress                                | **supported** | Contract suite including reassign case      | high       |
| `interface{}` principal omit                                                       | **supported** | R3 conformance                              | high       |

### `code-graph:php-language-adapter`

| Target behavior                                            | Status               | Evidence                                                                                           | Confidence            |
| ---------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------- | --------------------- |
| Header PHPDoc; `@return`/`@throws`; throw operand / dedupe | **supported**        | Contract suite                                                                                     | high                  |
| `?Change` / `Change\|null` ReturnType → `Change`           | **supported**        | R4                                                                                                 | high                  |
| CallInitialized + reassignment                             | **supported**        | Contract suite                                                                                     | high                  |
| Cleaned `SymbolNode.comment`                               | **supported** (impl) | `cleanCommentText` on emit; no PHP-adapter assertion of cleaned comment string (see residual note) | high / medium on test |

---

## Findings

### Critical / High / Medium

_None._

### Low (new)

_None introduced by this recheck._

### Residual note (pre-existing, non-blocking)

- **PHP adapter suite still lacks an explicit cleaned-`SymbolNode.comment` expect** (TS/Py/Go have them; PHP only asserts `fileDescription` / contracts). Implementation cleans via shared helper; language-adapter markdown-list cleaning is covered in `comment-and-doc-helpers.spec.ts`. Treat as leftover coverage soft-gap from earlier audits, not a change-violation and not a regression of the remediating Lows above.

---

## Coherence (cross-adapter)

- Export keywords stay out of `declarationText`; export visibility is PublicBinding-only (TS).
- ReturnType targets align with principal terminal identifiers (Py/PHP remediation; Go uppercase type ids; TS `extractTypeReferenceNames`).
- Top-type principal omission is shared across four languages in one conformance test including Go `interface{}`.
- Comment cleaning is centralized; adapters call the same strip/dedent rules.

No cross-adapter contradiction found between merged requirements and implementation for the remediation set.

---

## Test evidence (this cycle)

```
vitest … -t "export default|declarationText|Optional and union|Nullable and null-union|top-type|Greets|interface\{\}|ReturnType|symbol contracts"
→ PASS (30) FAIL (0) skipped (578)
```

---

## Counts

| Severity | New open                                                       | Prior focus remediations |
| -------- | -------------------------------------------------------------- | ------------------------ |
| Critical | 0                                                              | —                        |
| High     | 0                                                              | —                        |
| Medium   | 0                                                              | —                        |
| Low      | 0 new (1 residual PHP comment coverage soft-gap, pre-existing) | R1–R5 **RESOLVED**       |

**Verdict:** remediation recheck **PASS**. No new Critical/High/Medium/Low change-violations against merged language-adapter requirements for the assigned specs.

---

### Source: `_partial-traversal-hotspots.md`

---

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

---

### Source: `_partial-sdk-cli.md`

---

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

---

### Source: `_partial-full-verify-recheck.md`

---

# Partial Audit: Full-verify recheck after Both remediation

**Change:** `code-graph-symbol-contracts`  
**Mode:** change compliance (recheck after design+implement §8)  
**Date:** 2026-11-30  
**Prior report:** `reports/20261130-162242`

## Prior Medium findings

| Finding                                              | Status       | Evidence                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sqlite verify “Version 15 rejected…” recreate as v16 | **RESOLVED** | Merged THEN: recreates as version **17**. Impl: `SQLITE_SCHEMA_VERSION = 17`; test rejects 16 and recreates as 17.                                                                                                                                                            |
| traversal sibling enumerations omit RETURNS/THROWS   | **RESOLVED** | Merged Static type dependency impact lists CALLS/CONSTRUCTS/USES_TYPE/**RETURNS**/**THROWS**; Logical-target aggregation cites `SYMBOL_TRAVERSAL_RELATION_TYPES` including RETURNS/THROWS. Impl: `analyze-impact` / `get-upstream` / `get-downstream` import shared constant. |

## Prior Low findings (Both implement pass)

| Finding                                   | Status       | Evidence                                                                                              |
| ----------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------- |
| getIncoming five-type coverage            | **RESOLVED** | `graph-store.contract.ts` — `returns dependent identity across all five dependency relation types`    |
| RETURNS/THROWS → public_bindings endpoint | **RESOLVED** | `graph-store.contract.ts` — `persists RETURNS and THROWS relations targeting a public_bindings entry` |
| export default declarationText            | **RESOLVED** | TS adapter test — omits `export default`                                                              |
| Go `interface{}` top-type omit            | **RESOLVED** | conformance top-type test includes Go                                                                 |
| CLI help enumerates declarationText       | **RESOLVED** | `graph-search.spec.ts` help schema assertion + search.ts help text                                    |

## Remaining Low / info (non-blocking)

Maintainability/terminology items from prior audit intentionally skipped per tasks §8.5 (unused helper, “caller” field naming soft-drift). No Critical/High/Medium open.

## Counts

- Critical/High: 0
- Medium: 0 (2 prior → resolved)
- Low open: 0 in-scope; soft maintainability left dismissed
