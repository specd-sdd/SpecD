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
