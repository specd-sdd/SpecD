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
