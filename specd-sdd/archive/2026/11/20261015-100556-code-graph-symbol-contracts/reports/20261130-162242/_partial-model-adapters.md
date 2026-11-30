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
