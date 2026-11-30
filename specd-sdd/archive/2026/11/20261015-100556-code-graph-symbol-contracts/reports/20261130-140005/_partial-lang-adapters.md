# Partial: lang-adapters

Audit of change `code-graph-symbol-contracts` deltas for:

- `code-graph:python-language-adapter`
- `code-graph:go-language-adapter`
- `code-graph:php-language-adapter`

Method: merged `changes spec-preview` deltas; graph search/impact for adapters and helpers; targeted reads of adapter implementations and `*language-adapter.spec.ts` contract suites. Neither spec nor code assumed correct.

Shared implementation surfaces:

- `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts`
- `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`
- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
- `packages/code-graph/src/infrastructure/tree-sitter/comment-and-doc-helpers.ts` (`cleanCommentText`, `extractFileDescription`, `normalizeContractText`)
- Tests: `packages/code-graph/test/infrastructure/tree-sitter/{python,go,php}-language-adapter.spec.ts` (`describe('symbol contracts')`)

---

## Spec: code-graph:python-language-adapter

### Requirements Summary

Delta requirement **Python symbol contracts and file descriptions** requires:

- Module docstring as `FileNode.description` (skip shebang / PEP 263), else header-comment rule; column-aware cleaned comments/docstrings.
- Native `declarationText` for `def`/`async def`/classes/attrs (no decorators, trailing `:`, bodies, initializers).
- Shape members continue as Property/Method under `parentId`.
- Prefer native `->` over docstring Returns; `returnTypeSupplement` only from docs; emit `BindingSourceKind.ReturnType`; unwrap `Coroutine`/`Awaitable`/`async def` with `requiresUnwrap=true`, `Optional`/`T|None` with `false`; `unwrappedAtCallSite` on `await`; omit principal for `None`/`Any`/`object`/primitives/unresolvable unions.
- Throws from own-body `raise` + docstring Raises, canonicalized/deduped; direct throw operand/call flags; no bare/`except` rethrow facts.
- Call-initialized bindings only for single-assignment never-reassigned locals (no tuple unpacking).
- `.pyi` shares extensionless surface / logical identity with `.py`.

Verify scenarios: decorated async `Optional[Change]` + Raises; `.py`/`.pyi` shared surface.

### Implementation Status

Largely implemented in `PythonLanguageAdapter`:

- File description: `extractPythonFileDescription` → shared `extractFileDescription` with module docstring + meta-comment skip (`isPythonMetaComment`) — lines ~310–404.
- Contracts in `walk` for `function_definition`: `declarationText`, native vs doc return, `throwsText`/`throwsSupplement`, principals via `unwrapPythonReturnPrincipal` — ~3225–3288.
- `await` → `unwrappedAtCallSite` — ~3041–3072.
- Raise body collection + `isDirectThrowOperand` — `collectOwnBodyPythonRaises`, call extraction ~3052–3073.
- Call-initialized + reassignment — `resolvePythonAssignedBindingName` / scope write cache.
- `.pyi` surface sharing asserted in tests (~2456–2479).
- Comments cleaned via `cleanCommentText` / `cleanPythonDocstringText`.

### Discrepancies

#### Critical

_None observed._

#### High

1. **change-violation — `BindingSourceKind.ReturnType` uses whole annotation text, not resolvable type references**
   - Spec: emit ReturnType for return-position type references so shared pipeline can emit `RETURNS`.
   - Code (`python-language-adapter.ts` ~2837–2847): one fact with `normalizePythonTypeName(returnTypeNode.text())`, which only strips dotted qualifiers (`split('.')`).
   - Evidence: `Optional[Change]` → targetName `"Optional[Change]"`; `Change | None` → `"Change | None"` (simulated). Contrast TypeScript `extractTypeReferenceNames` and Go `findTypeIdentifiers` AST walk.
   - Classification: **implementation bug** (or underspecified vs TS/Go peers). Prevents reliable `RETURNS` edges for generic/union/nullable annotations. Principals are unwrapped separately and work; ReturnType facts do not.

#### Medium

2. **coverage-gap — no test asserts Python `BindingSourceKind.ReturnType`**
   - Contract suite never mentions `BindingSourceKind.ReturnType` (unlike Go ~2681).
   - Would have caught High #1.

3. **coverage-gap — `unwrappedAtCallSite` on `await` unimplemented in tests**
   - Implemented ~3041–3072; TS adapter tests assert it; Python contract suite does not.

4. **coverage-gap — docstring-only `returnTypeSupplement` (no `->`)**
   - Code path exists (`extractPythonDocstringReturnType` ~668–735; supplement when `nativeReturnType === undefined` ~3244–3245).
   - No scenario covering `Returns:` / `:returns:` / `:rtype:` without header annotation.

#### Low

5. **coverage-gap — shebang / PEP 263 skip for file description**
   - Implemented via `isPythonMetaComment`; no dedicated test.

6. **coverage-gap — `Awaitable[T]` / parameterized `Coroutine[..., T]` principal unwrap**
   - `unwrapPythonReturnPrincipal` handles wrappers (~598–609); test uses bare `async def coro() -> Coroutine` (~2359–2370), not `Coroutine[..., Change]` / `Awaitable[Change]`.

7. **coverage-gap — tuple-unpacking exclusion for CallInitialized**
   - Spec excludes unpacking; no negative test in contract suite (positive reassignment coverage exists ~2415–2454).

### Test Coverage

| Scenario / behavior                                                     | Status                                      |
| ----------------------------------------------------------------------- | ------------------------------------------- |
| Module docstring + decorated async declarationText + principal + throws | Covered (~2314–2344)                        |
| Optional / `T\|None` vs async unwrap flags                              | Partial (~2346–2370; bare Coroutine only)   |
| raise / factory / bare+rethrow omit                                     | Covered (~2373–2413)                        |
| CallInitialized + reassignment suppress                                 | Covered (~2415–2454)                        |
| `.py` / `.pyi` shared surface + pyi return                              | Covered (~2456–2479)                        |
| ReturnType binding facts                                                | Missing                                     |
| await `unwrappedAtCallSite`                                             | Missing                                     |
| Docstring-only return supplement                                        | Missing                                     |
| Cleaned `#` comments                                                    | Pre-existing (~379–382), not contract-suite |
| Shape members Property                                                  | Pre-existing (~728+)                        |

### Missing Tests

- Assert `BindingSourceKind.ReturnType` targets terminal type ids inside `Optional[T]`, unions, etc.
- `await load(...)` → `unwrappedAtCallSite === true`.
- Def without `->` + Google/Sphinx Returns → `returnTypeText === returnTypeSupplement`.
- `Awaitable[Change]` / `Coroutine[Any, Any, Change]` principal → `Change`, `requiresUnwrap: true`.
- Tuple unpack `a, b = f()` does not emit CallInitialized.
- Shebang + encoding comment then docstring → description from docstring only.

### Spec Dependency Consistency

- Aligns with `code-graph:language-adapter` file-description precedence, cleaned comments, contract text, principal/throw/call-initialized facts.
- Aligns with `code-graph:symbol-model` cleaned (non-verbatim) `SymbolNode.comment` — Python strips `#` / docstring quotes via shared helpers; example comment in symbol-model is delimiter-free.
- `throwsSupplement === throwsText` when throws absent from header matches language-adapter supplement rule.
- Async+Optional `requiresUnwrap: true` matches scenario and language-adapter “explicit unwrap (`await`)” rule.

---

## Spec: code-graph:go-language-adapter

### Requirements Summary

Delta **Go symbol contracts and file descriptions**:

- `// Package` / block package doc as description; cleaned comments.
- Native `declarationText` including receivers and multi/named results; `returnTypeText` from signature; `returnTypeSupplement` undefined.
- Shape members: struct fields Property; interface methods Method/Signature.
- Migrate return-position types to `BindingSourceKind.ReturnType`; principal = first non-`error` (unwrap `*T`), `requiresUnwrap=false`; omit when only error/any/interface{}/primitives/void.
- No throws / no `THROWS` / ignore `panic`.
- Call-initialized for never-reassigned `:=`/`var`, including `x, err := f()`.

### Implementation Status

Strong match:

- `extractGoFileDescription` (~686–746); `cleanCommentText` on symbol comments (~1280).
- Headers via `extractGoCallableHeader`; `returnTypeText` from result node (~1300–1308+).
- `emitResultBindings` → `BindingSourceKind.ReturnType` (~2463–2465, 2493–2495).
- `extractGoReturnPrincipal` skips `error`, unwraps pointer/paren (~770–821); always `requiresUnwrap: false` (~1246).
- No throw facts emitted; panic ignored (test ~2648–2691).
- `resolveGoAssignedBindingName` + `isGoBindingReassigned` (~359–460).

### Discrepancies

#### Critical

_None observed._

#### High

_None observed for implementation correctness of the delta scenarios._

#### Medium

1. **coverage-gap — reassignment suppresses CallInitialized**
   - Positive multi-value case covered (~2694–2722); `isGoBindingReassigned` exists (~359–411) but no test that later `ch = ...` / redeclaration drops the fact (language-adapter scenario “Reassigned local binding omits call-initialized binding fact”).

#### Low

2. **coverage-gap — `returnTypeText` value not asserted** in contract scenario (declarationText + supplement undefined asserted; returnTypeText implied by header).
3. **coverage-gap — named multi-result headers** / interface method `declarationText` not in contract suite (shape members covered earlier ~650+).

### Test Coverage

| Scenario / behavior                                                         | Status                  |
| --------------------------------------------------------------------------- | ----------------------- |
| Package doc + `(*Change, error)` + ReturnType + principal + no throws/panic | Covered (~2648–2691)    |
| `ch, err := repo.Load` CallInitialized                                      | Covered (~2694–2722)    |
| Reassignment omit CallInitialized                                           | Missing                 |
| Cleaned `//` symbol comments                                                | Pre-existing (~391–395) |
| Struct field Property                                                       | Pre-existing (~650+)    |

### Missing Tests

- After `ch, err := f()` then `ch = g()`, no CallInitialized / no `assignedBindingName`.
- Explicit `expect(load.returnTypeText).toBe('(*Change, error)')`.
- Optional: named results `(change *Change, err error)` declarationText verbatim.

### Spec Dependency Consistency

- Matches language-adapter: errors-as-values stay in return types, never throws; ReturnType → RETURNS migration called out explicitly for Go.
- Cleaned comments consistent with language-adapter + symbol-model (no verbatim `//` in stored comment — test expects `'Greets someone.'`).
- `requiresUnwrap: false` for pointer principals matches Go delta (no explicit unwrap operator analogous to await).

---

## Spec: code-graph:php-language-adapter

### Requirements Summary

Delta **PHP symbol contracts and file descriptions**:

- Header PHPDoc after `<?php` / optional `declare`; cleaned comments.
- Native `declarationText` for callables/types/properties (no attributes/bodies/`;`/initializers).
- Shape members Property / Method+Signature continue.
- Prefer native return type over `@return`; supplement only when no native; ReturnType facts; strip `?T`/`T|null` with `requiresUnwrap=false`; omit void/never/mixed/object/primitives/unresolvable unions.
- Throws from `throw new` / factory / `@throws`, namespace/import-qualified dedupe; direct throw flags; no catch rethrows.
- Call-initialized for never-reassigned `$var = call()`; exclude array/list destructuring.

### Implementation Status

Mostly implemented:

- `extractPhpFileDescription` + `cleanCommentText` (~441 area, emit ~3239–3281).
- Contracts in `emitPhpCallableSymbol` (~3212–3288): native vs `@return`, throws canonicalization via `resolvePhpQualifiedTypeKey`.
- Principals via `extractPhpReturnPrincipal` (nullable/union strip, `requiresUnwrap: false`) (~758–810).
- `collectOwnBodyThrows` only `throw new` object creation (~834–884); rethrown `$e` ignored by construction.
- `isDirectThrowOperandNode` on constructs/calls (~930+, ~2836–2885).
- CallInitialized + reassignment (~1040+, ~2726–2759); destructuring excluded (~1078).

### Discrepancies

#### Critical

_None observed._

#### High

1. **change-violation — native nullable/union return types break `BindingSourceKind.ReturnType` emission**
   - Code (`php-language-adapter.ts` ~2607–2618): `getPhpClassTail(retTypeNode.text()...)` then `/^[A-Z]/.test(targetName)`.
   - Evidence:
     - `?Change` → `"?Change"` → **no fact** (`^[A-Z]` fails).
     - `Change|null` → `"Change|null"` → fact with non-resolvable target name.
   - Simple `Change` works. Contrast principal extractor which correctly strips `?` / null unions (~769–775).
   - Classification: **implementation bug**. Doc-only `@return ?Change` scenario never exercises native ReturnType facts, so suite misses this.

#### Medium

2. **coverage-gap — native return type suppresses `@return` supplement**
   - Code sets supplement only when native absent (~3247–3250); no test with both native `: Change` and `@return`.

3. **coverage-gap — catch rethrow emits no throw fact**
   - Behavior by omission in `collectOwnBodyThrows`; language-adapter scenario exists; PHP contract suite has no catch/`throw $e` case.

4. **coverage-gap — no PHP assertion of cleaned `SymbolNode.comment`**
   - Emit path cleans (~3239); Python/Go have explicit cleaned-comment expects; PHP contract suite only checks `fileDescription`.

5. **coverage-gap — no PHP `BindingSourceKind.ReturnType` assertion**
   - Would catch High #1 for native returns.

#### Low

6. **coverage-gap — array/`list(...)` destructuring negative case** for CallInitialized.
7. **coverage-gap — omit principal for `void`/`never`/`mixed`/`object`** not in contract suite (`PHP_OMITTED_RETURN_TYPES` exists ~324).
8. **spec-ambiguity (low) — `throw $factory()` listed among throwsText sources**
   - Body collector only records `object_creation_expression` types; factory contributes via `isDirectThrowOperand` on calls, not throwsText entries. Likely intent is throw _facts_, not throwsText tokens — ambiguous wording vs implementation.

### Test Coverage

| Scenario / behavior                                              | Status                    |
| ---------------------------------------------------------------- | ------------------------- |
| Header PHPDoc + `@return ?Change` + throws dedupe + direct throw | Covered (~3185–3222)      |
| CallInitialized + reassignment                                   | Covered (~3224–3259)      |
| Native ReturnType binding facts                                  | Missing / broken for `?T` |
| Native suppresses supplement                                     | Missing                   |
| Catch rethrow omit                                               | Missing                   |
| Cleaned symbol PHPDoc comment                                    | Missing                   |
| Shape Property / enum_case                                       | Pre-existing (~1499–1547) |

### Missing Tests

- `public function load($id): ?Change` → ReturnType fact `targetName === 'Change'` (and/or union `Change|null`).
- Native `: Change` + `@return Foo` → `returnTypeSupplement` undefined, `returnTypeText === 'Change'`.
- `catch (Exception $e) { throw $e; }` → no throw fact / no throwsText entry for `$e`.
- `expect(load.comment)` equals cleaned PHPDoc body without `/**` / `*`.
- `[$a, $b] = foo();` / `list($a, $b) = foo();` → no CallInitialized.

### Spec Dependency Consistency

- File-description / comment-cleaning rules match language-adapter (PHP uses standard precedence after language-defined module doc absence).
- Cleaned comments required by language-adapter + symbol-model; PHP implements cleaning but lacks comment assertion (consistency risk is test, not code).
- Throws dedupe by namespace/import-qualified key matches PHP delta; display name may prefer body `NotFoundError` over `\App\Domain\NotFoundError` (own-body > PHPDoc) — consistent with language-adapter canonical order.
- `requiresUnwrap: false` for nullable matches language-adapter (nullable ≠ explicit unwrap operator).

---

## Batch Summary

| Metric                             | Count                                                                                                                                                                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Specs audited                      | 3                                                                                                                                                                                                                            |
| Critical findings                  | 0                                                                                                                                                                                                                            |
| High findings                      | 2 (Python ReturnType text; PHP nullable/union ReturnType)                                                                                                                                                                    |
| Medium findings                    | 7 (mostly coverage-gap)                                                                                                                                                                                                      |
| Low findings                       | 6 (coverage-gap + 1 mild ambiguity)                                                                                                                                                                                          |
| Spec-ambiguity                     | 1 (low — PHP `throw $factory()` vs throwsText)                                                                                                                                                                               |
| Change-violations (implementation) | 2                                                                                                                                                                                                                            |
| Supported / mostly aligned areas   | File descriptions, declarationText, principals/unwrap rules, throws text + direct-throw flags, Go ReturnType migration, call-init + reassignment (impl), .pyi surface, cleaned comments (impl), shape members (pre-existing) |

### Recommendation

**Do not treat these three adapter deltas as fully compliant yet.** Fix the two High ReturnType emission bugs first (walk AST type identifiers / strip `?` and union/null branches the same way principals already do; mirror Go/TS). Then close Medium coverage gaps: Python/PHP ReturnType assertions, Python `unwrappedAtCallSite`, PHP native-vs-doc supplement + catch rethrow, Go reassignment CallInitialized.

Exhaustive whole-project `specd-compliance` is **not** required for this batch; impact is bounded to adapter ReturnType fact quality and missing scenario tests within the change.
