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
