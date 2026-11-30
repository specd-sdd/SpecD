# Spec Compliance Report — Change: code-graph-symbol-contracts

| Field         | Value                                                           |
| ------------- | --------------------------------------------------------------- |
| Mode          | `--change code-graph-symbol-contracts`                          |
| Timestamp     | 20261130-140005                                                 |
| Change path   | `specd-sdd/changes/20261015-100556-code-graph-symbol-contracts` |
| Change state  | verifying                                                       |
| Specs audited | 16                                                              |
| Graph         | re-indexed before audit (`graph index`)                         |
| Audit type    | READ-ONLY (no code/spec mutations; no lifecycle transition)     |

## Executive Summary

Change `code-graph-symbol-contracts` largely implements adapter-produced symbol/file contracts (schema v17, RETURNS/THROWS, return-driven typing, member→container impact, distinct-dependent hotspots, SDK/CLI summary projection). **Blocking issues are a mix of stale merged-spec leftovers and two language-adapter ReturnType emission bugs.**

### Counts

| Severity | Count  |
| -------- | ------ |
| Critical | **0**  |
| High     | **5**  |
| Medium   | **14** |
| Low      | **18** |

> Counts are the sum of unique findings reported across four batch partials (core-contracts, lang-adapters, store-indexer, consumers). Overlapping themes (cleaned comments, RETURNS/THROWS vocabulary) appear once per batch where they surface in different artifacts.

### Recommendation

**Both** — Update Specs **and** Fix Implementation before archive.

1. **Update Specs (must):** align stale verify/base wording (verbatim JSDoc; TS “retained verbatim”; sqlite v16 leftovers; traversal/graph-store relation enumerations; symbol-model `declarationText` export examples).
2. **Fix Implementation (must):** Python and PHP `BindingSourceKind.ReturnType` emission for generics/nullable/unions (walk terminal type identifiers the way principals already do).
3. **Tests:** close Medium coverage gaps (scoped-binding RETURNS/THROWS, `throw new` e2e, getUpstream/getDownstream recall, Python/PHP ReturnType assertions, await unwrap, Go reassignment CallInitialized).

Do **not** revert cleaned comments to verbatim — design + deltas + current tests agree on cleaned text.

### Known conflict (requested confirmation)

| Artifact                                                                                             | Expectation for `/** Computes the hash. */`      |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Merged `code-graph:symbol-model` **verify** (unchanged base scenario “Comment extracted from JSDoc”) | verbatim `'/** Computes the hash. */'`           |
| Merged symbol-model **spec** + language-adapter / typescript deltas + design                         | cleaned (`'Computes the hash.'`)                 |
| Implementation + TS tests                                                                            | cleaned (`cleanCommentText`; expect `'Greets.'`) |

**Classification:** **High** — contradictory acceptance criteria. **Update Specs** (MODIFY/REMOVE the stale verify scenario; also fix TS base “retained verbatim”). Do **not** Fix Implementation toward verbatim.

### Top findings (max 10)

| #   |    Sev | Spec / area                              | Finding                                                                                                            | Preferred action                          |
| --- | -----: | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| 1   |   High | `code-graph:symbol-model` verify         | “Comment extracted from JSDoc” still expects verbatim `/** ... */`                                                 | Update Specs                              |
| 2   |   High | `code-graph:typescript-language-adapter` | Base “Declaration extraction…” still says comments “retained verbatim” vs cleaned-contract delta                   | Update Specs                              |
| 3   |   High | `code-graph:sqlite-graph-store`          | Merged base still requires schema/worker **version 16** beside new **v17** requirement                             | Update Specs                              |
| 4   |   High | `code-graph:python-language-adapter`     | `ReturnType` facts use whole annotation text (`Optional[Change]`, `Change \| None`) instead of resolvable type ids | Fix Implementation                        |
| 5   |   High | `code-graph:php-language-adapter`        | Native `?Change` skips ReturnType; `Change\|null` emits non-resolvable target                                      | Fix Implementation                        |
| 6   | Medium | `symbol-model` / TS adapter              | Examples show `export` in `declarationText`; impl excludes export parent                                           | Update Specs (or Both if export required) |
| 7   | Medium | `code-graph:traversal`                   | Sibling relation enumerations omit RETURNS/THROWS while shared vocab includes them                                 | Update Specs                              |
| 8   | Medium | `code-graph:graph-store`                 | getCallers/getCallees prose still “CALLS, CONSTRUCTS, USES_TYPE” only                                              | Update Specs                              |
| 9   | Medium | coverage / symbol-model+TS               | Missing scoped-binding unit + `throw new` THROWS-replaces-CONSTRUCTS e2e                                           | Add tests                                 |
| 10  | Medium | coverage / traversal                     | `getUpstream`/`getDownstream` lack RETURNS/THROWS recall tests (impact covered)                                    | Add tests                                 |

### Scope

**Change specs (16):**
`code-graph:symbol-model`, `code-graph:language-adapter`, `code-graph:typescript-language-adapter`, `code-graph:python-language-adapter`, `code-graph:go-language-adapter`, `code-graph:php-language-adapter`, `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:indexer`, `code-graph:traversal`, `code-graph:hotspots`, `code-graph:resolve-symbol-reference`, `sdk:run-graph-search`, `sdk:run-graph-hotspots`, `sdk:run-graph-impact`, `cli:graph-search`

**Also considered:** project context globals (`default:_global/*`) and depth-1 dependencies listed in change status (`document-model`, `workspace-integration`, `composition`, etc.) for consistency checks.

### Batch rollup

| Batch          | Specs | Crit | High | Med | Low | Partial file                 |
| -------------- | ----: | ---: | ---: | --: | --: | ---------------------------- |
| core-contracts |     3 |    0 |    2 |   3 |   3 | `_partial-core-contracts.md` |
| lang-adapters  |     3 |    0 |    2 |   7 |   6 | `_partial-lang-adapters.md`  |
| store-indexer  |     4 |    0 |    1 |   2 |   4 | `_partial-store-indexer.md`  |
| consumers      |     6 |    0 |    0 |   2 |   5 | `_partial-consumers.md`      |

---

## Detailed Findings

The following sections are the complete contents of each `_partial-*.md` file (verbatim), retained for audit traceability.

### Source: `_partial-core-contracts.md`

# Partial: core-contracts

Audit scope: `code-graph:symbol-model`, `code-graph:language-adapter`, `code-graph:typescript-language-adapter` for change `code-graph-symbol-contracts` (verifying).  
Evidence sources: `changes spec-preview` merged artifacts, graph search/impact, domain + adapter implementation, Vitest suites. Graph state: current (`knownStaleSinceLastIndex: false`).

---

## Spec: code-graph:symbol-model

### Requirements Summary

Delta-driven contracts (merged preview):

- `FileNode.description` (cleaned); no `embedding`.
- `SymbolNode` additive optional fields: `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`; `comment` is **cleaned** (delimiters stripped column-aware).
- Shape-member rules: container state → `Property`; interface/abstract method signatures → `Method` + `DeclarationOccurrenceForm.Signature`.
- Relation vocabulary adds `RETURNS` / `THROWS`; shared sets `SYMBOL_DEPENDENCY_RELATION_TYPES` / `SYMBOL_TRAVERSAL_RELATION_TYPES`.
- Scoped binding emits `RETURNS` (not `USES_TYPE`) for return positions; `THROWS` (not `CONSTRUCTS`) for direct throw constructions; throw facts + return-principal facts.

**Stale baseline verify retained in merge:** scenario `Comment extracted from JSDoc` still expects verbatim `'/** Computes the hash. */'`.

### Implementation Status

| Area                                | Status                 | Evidence                                                                                                                                                                  |
| ----------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SymbolNode contract fields          | Implemented            | `packages/code-graph/src/domain/value-objects/symbol-node.ts:17-45`                                                                                                       |
| FileNode description / no embedding | Implemented            | `file-node.spec.ts` asserts no `embedding`; description optional                                                                                                          |
| RelationType + shared sets          | Implemented            | `relation-type.ts:6-7,27-44` includes `RETURNS`/`THROWS` in both frozen sets                                                                                              |
| RETURNS / THROWS emission           | Implemented            | `scoped-binding-environment.ts:248-251` (`ReturnType` → `RETURNS`); `:419-428` (`isDirectThrowOperand` ctor → `THROWS` replaces `CONSTRUCTS`); throw-fact loop `:261-282` |
| Cleaned comment (model intent)      | Implemented downstream | Model JSDoc says cleaned; adapters call `cleanCommentText`                                                                                                                |

### Discrepancies (severity Critical/High/Medium/Low)

#### D1 — High — Stale verify: “Comment extracted from JSDoc” expects verbatim JSDoc

- **Merged verify** (`spec-preview` symbol-model verify ~L497-501):
  - GIVEN `/** Computes the hash. */` before `function computeHash()`
  - THEN `comment` is `'/** Computes the hash. */'`
- **Merged / delta spec** (`Symbol node`, comment bullet): cleaned documentation with delimiters stripped.
- **language-adapter / typescript deltas**: column-aware cleaning; TS must clean `SymbolNode.comment`.
- **Implementation**: `typescript-language-adapter.ts:217-269` `extractComment` → `cleanCommentText(...)`.
- **Test**: `typescript-language-adapter.spec.ts:495-499` expects `'Greets.'` for `/** Greets. */`, not verbatim delimiters.
- **Interpretations**:
  - **Update Specs (preferred):** stale base scenario was never `modified`/`removed` by `verify.md.delta.yaml` (delta only _added_ scenarios). Align THEN to `'Computes the hash.'` (or equivalent cleaned text).
  - **Fix Implementation:** restore verbatim comments — contradicts design.md core invariant and every other delta/test in this change.
- **Recommendation:** **Update Specs** only.

#### D2 — Medium — Examples still show `export` in `declarationText`

- Merged symbol-model Examples (`spec.md.delta.yaml` Examples op):  
  `declarationText: 'export function createChange(...)'`
- TS implementation extracts from the inner `function_declaration` node (`declarationStartIndex` / `extractDeclarationText` at `typescript-language-adapter.ts:318-383`); parent `export_statement` is not included.
- Test asserts `'function helper(): number'` for `export function helper()` (`typescript-language-adapter.spec.ts:3189-3190`).
- **Interpretations**:
  - Spec example / “native syntax” → include export modifiers → **Fix Implementation**.
  - Intentional header-of-declarator (tests + adapter exclude export parent) → **Update Specs** example to drop `export`.
- **Recommendation:** **Update Specs** (example) unless product intent is to include export/default modifiers — then **Both**.

### Test Coverage

- Covered: FileNode description/no embedding; SymbolNode seven optional fields round-trip; frozen shared relation sets; RETURNS presence via incremental indexer (`index-code-graph-incremental.spec.ts:476-481`); THROWS for `throw factory()` (`resolve-symbol-reference.spec.ts:1843-1868`); store/hotspots/traversal consumers of RETURNS/THROWS.
- Partial: symbol-model scenario “Return position emits RETURNS and direct throw construction emits THROWS without duplicates” — factory THROWS covered e2e; `throw new` path covered at adapter flag level + resolver code, not a dedicated “no CONSTRUCTS” e2e assertion in scoped-binding unit tests.

### Missing Tests

- M1 (Medium): Unit test in `scoped-binding-environment.spec.ts` asserting `BindingSourceKind.ReturnType` → `RETURNS` and no `USES_TYPE` for same reference; `isDirectThrowOperand` constructor → `THROWS` and no `CONSTRUCTS`.
- M2 (Low): Domain/model-level scenario asserting cleaned comment string shape (today covered only at adapter helper/adapter layer).

### Spec Dependency Consistency

- Aligns with `language-adapter` cleaned-comment + contract extraction requirements.
- Conflicts with **own** unchanged verify scenario (D1) and with `typescript-language-adapter` base “retained verbatim” wording (see D3).
- Example `export` (D2) conflicts with TS adapter tests/implementation.

---

## Spec: code-graph:language-adapter

### Requirements Summary

Added requirements (merged):

1. **File description and comment cleaning** — 6-step precedence; column-aware delimiter strip for `description`/`comment`.
2. **Symbol contract extraction** — adapters sole producers of contract text + shape members; supplement no-duplication; throws canonical join/dedup.
3. **Return principal, throw, and call-initialized binding facts** — `BindingSourceKind.ReturnType`; principal unwrap + `requiresUnwrap`; throw facts; call-initialized bindings; `unwrappedAtCallSite`.

### Implementation Status

| Area                               | Status                  | Evidence                                                                                                                                        |
| ---------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared cleaners / file description | Implemented             | `comment-and-doc-helpers.ts` (`cleanCommentText` L73, `extractFileDescription` L164, `formatCanonicalThrows` L219, `normalizeContractText` L26) |
| Wired into all four adapters       | Implemented             | graph impact dependents of helpers file include TS/Python/Go/PHP adapters                                                                       |
| Contract + principal/throw facts   | Implemented per adapter | TS: `extractReturnContract` L857+, `extractThrowsContract` L924+, `extractReturnTypeFacts` → `BindingSourceKind.ReturnType` ~L3850              |

### Discrepancies (severity Critical/High/Medium/Low)

No change-violation found against the **new** language-adapter requirements for the shared helpers + TS wiring in this batch. Remaining issues are cross-spec stale wording (D1/D3) and coverage gaps below.

### Test Coverage

- Strong unit coverage in `comment-and-doc-helpers.spec.ts`: markdown list cleaning, `@fileoverview`+license, license-only skip, attached-decl skip, blank-line header, throws dedup helper, normalizeContractText.
- Conformance: header vs JSDoc supplement (`language-adapter-conformance.spec.ts:1847-1862`); top-type omits principal (`:1865-1887`); rethrow omits catch variable (`:1890-1924`).
- Reassignment / call-initialized covered in TS adapter suite (`typescript-language-adapter.spec.ts:3253-3290`).

### Missing Tests

- M3 (Medium): End-to-end “language adapter analyzes the file” for tagged `@fileoverview` + license → `draft.fileDescription` on **TypeScriptLanguageAdapter.analyzeFile** (helpers covered; TS wiring at `analyzeFile` ~L1977 not asserted in TS suite).
- M4 (Low/Medium): Adapter-level throws dedup scenario (`ValidationError`×2 body + `@throws ValidationError` + `@throws StorageError` → `"ValidationError, StorageError"`) — only `formatCanonicalThrows` unit-tested today.
- M5 (Low): Combined license-only header + first-decl doc comment as one analyzeFile case (pieces unit-tested separately).

### Spec Dependency Consistency

- Consistent with symbol-model cleaned `comment` / contract fields and with typescript delta “clean delimiters”.
- Downstream consumers of shared helpers are CRITICAL blast radius (`graph impact --file code-graph:src/infrastructure/tree-sitter/comment-and-doc-helpers.ts`).

---

## Spec: code-graph:typescript-language-adapter

### Requirements Summary

New requirement **TypeScript and JavaScript symbol contracts and file descriptions**: file description + cleaned comments; native `declarationText`; `abstract_method_signature` as Method+Signature; Promise unwrap + await flag; throws from body/JSDoc; call-initialized for non-reassigned locals; `.d.ts` literal surface.

**Unchanged base requirement** “Declaration extraction and ranges” still says:

> Immediately preceding JSDoc, block, or contiguous line comments SHALL be **retained verbatim** when attached to the declaration.

(merged preview ~L22)

### Implementation Status

| Area                               | Status      | Evidence                                                                                                                     |
| ---------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Cleaned comments                   | Implemented | `extractComment` → `cleanCommentText` (`typescript-language-adapter.ts:217-269`); test expects `'Greets.'`                   |
| File description                   | Implemented | `extractTsFileDescription` L172-207 → `extractFileDescription`; used in `analyzeFile` ~L1977                                 |
| declarationText                    | Implemented | `extractDeclarationText` L355+; abstract/native forms tested                                                                 |
| abstract_method_signature          | Implemented | test `typescript-language-adapter.spec.ts:3154-3174` — Method, Signature, `Promise<Change>` principal `requiresUnwrap: true` |
| Throws / await / call-init / .d.ts | Implemented | tests `:3203-3311`                                                                                                           |
| ReturnType binding facts           | Implemented | `extractReturnTypeFacts` → `BindingSourceKind.ReturnType`                                                                    |

### Discrepancies (severity Critical/High/Medium/Low)

#### D3 — High — Intra-spec contradiction: “retained verbatim” vs cleaned contracts

- Base requirement (unchanged by delta): comments **retained verbatim**.
- New requirement (delta): clean delimiters column-aware for `FileNode.description` and `SymbolNode.comment`.
- Implementation + tests follow **cleaned** semantics (matches language-adapter + symbol-model deltas + design.md).
- **Interpretations**:
  - **Update Specs (preferred):** rewrite base “Declaration extraction and ranges” sentence to “attached then cleaned per File description and comment cleaning / language-adapter rules” (or remove “verbatim”).
  - **Fix Implementation:** emit verbatim — would regress D1’s intended contract and break existing tests.
- **Recommendation:** **Update Specs**.

#### D4 — Medium — `declarationText` vs export keyword (same as D2)

See D2. TS-specific evidence: `export function helper()` → `'function helper(): number'`.

#### D5 — Medium — Coverage gap for verify scenario “Direct throw construction replaces CONSTRUCTS…”

- Adapter test asserts `ctorCall?.isDirectThrowOperand === true` and throwsText (`:3226-3250`) but does **not** run resolution to assert persisted `THROWS` and absence of `CONSTRUCTS`.
- E2E exists for `throw factory()` THROWS (`resolve-symbol-reference.spec.ts:1843`), not clearly for `throw new NotFoundError(...)`.
- Resolver implements the replace rule (`scoped-binding-environment.ts:419-428`).
- **Classification:** coverage-gap (implementation appears aligned). Recommendation: add e2e or scoped-binding unit test — **not** Fix Implementation unless that test fails.

### Test Coverage

- Covered well: abstract method + Promise principal; declarationText forms; JSDoc supplements; await/call-init/reassign; `.d.ts` literal surface; cleaned simple JSDoc comment.
- Partial: file overview extraction (shared helpers only); throws dedup (helper only); THROWS-replaces-CONSTRUCTS for `throw new` (flag only).

### Missing Tests

- M3, M4, D5 as above.
- M6 (Low): multiline markdown JSDoc cleaning asserted through `analyzeFile` (helper unit-tested; adapter path uses same cleaner).

### Spec Dependency Consistency

- New TS requirement correctly references `code-graph:language-adapter` cleaning/contract rules.
- Base “verbatim” sentence is inconsistent with language-adapter + symbol-model + design (D3).
- symbol-model verify D1 still encodes the old verbatim expectation that this adapter no longer satisfies.

---

## Known conflict classification (requested)

| Artifact                                             | Expectation for `/** Computes the hash. */` |
| ---------------------------------------------------- | ------------------------------------------- |
| Merged symbol-model **verify** (unchanged base)      | verbatim `'/** Computes the hash. */'`      |
| Merged symbol-model **spec** + LA/TS deltas + design | cleaned (`'Computes the hash.'`)            |
| Implementation + TS tests                            | cleaned                                     |

**Severity:** High (contradictory acceptance criteria for the same behavior; blocks honest verify).  
**Action:** **Update Specs** — modify/remove `Comment extracted from JSDoc` in symbol-model verify; also fix TS base “retained verbatim” (D3). Do **not** revert implementation to verbatim.

---

## Batch Summary

- **critical:** 0
- **high:** 2 (D1 stale verbatim verify; D3 TS “verbatim” vs cleaned)
- **medium:** 3 (D2/D4 export-in-declarationText example; D5 throw-new THROWS e2e gap; M1/M3 scoped-binding + TS fileDescription e2e)
- **low:** 3 (M2 cleaned-comment domain test; M4 throws-dedup adapter e2e; M5/M6 combined/markdown analyzeFile cases)

**Unique issue keys (for aggregation):**

1. `specs/code-graph/symbol-model/verify.md#Comment-extracted-from-JSDoc:verbatim-vs-cleaned` — High — Update Specs
2. `specs/code-graph/typescript-language-adapter/spec.md#Declaration-extraction-and-ranges:retained-verbatim` — High — Update Specs
3. `specs/code-graph/symbol-model/spec.md#Examples:declarationText-export-keyword` — Medium — Update Specs (or Both if export required)
4. `coverage:code-graph:symbol-model:Return-position-emits-RETURNS` / throw-new THROWS — Medium — add tests
5. `coverage:code-graph:language-adapter:file-description-analyzeFile` — Medium — add TS analyzeFile assertion
6. `coverage:code-graph:language-adapter:throws-dedup-adapter` — Low — add adapter test

**Recommendation:** Prefer **Update Specs** for D1+D3 immediately (stale verify + base verbatim wording). Implementation of cleaned comments, contract fields, RETURNS/THROWS vocabulary, abstract_method_signature, Promise unwrap, and shared helpers looks **aligned with the deltas**. Next: fill Medium coverage gaps (scoped-binding RETURNS/THROWS unit tests; `throw new` e2e; TS `fileDescription` analyzeFile). No Critical change-violations found in this core-contracts batch.

---

### Source: `_partial-lang-adapters.md`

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

---

### Source: `_partial-store-indexer.md`

# Partial: store-indexer

Change: `code-graph-symbol-contracts`  
Audit mode: read-only, graph-first, delta-focused  
Specs: `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:indexer`, `code-graph:resolve-symbol-reference`  
Neither spec nor code assumed correct.

---

## Spec: code-graph:graph-store

### Requirements Summary

Delta adds three requirements:

1. **Symbol contract and file description persistence** — existing GraphStore reads/writes persist `FileNode.description` and seven optional `SymbolNode` contract fields; no `FileNode.embedding`; no new outline/detail read APIs; `findSymbols({ filePath })` ordered `line ASC, column ASC, id ASC`; `RETURNS`/`THROWS` share `SYMBOL_DEPENDENCY_RELATION_TYPES` endpoint rules with `CALLS`/`CONSTRUCTS`/`USES_TYPE`.
2. **Incoming symbol dependencies query** — replace `getSymbolCallers()` with `getIncomingSymbolDependencies()` returning `{ symbol, dependentSymbolId, dependentLogicalId?, dependentFilePath }` for all five dependency relation types; store only joins; hotspot dedupe stays in domain.
3. **Contract-aware symbol search** — FTS indexes `declarationText`, `returnTypeSupplement`, `throwsSupplement` with name/comment; file `description` excluded from symbol FTS; identity/name tiers outrank textual bm25.

### Implementation Status

**Largely implemented.**

| Target                            | Evidence                                                                                                                                                                                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract fields on port/model     | `packages/code-graph/src/domain/value-objects/symbol-node.ts` (`returnPrincipalRequiresUnwrap` ~L45); `FileNode` has `description`, no `embedding` (domain/sqlite greps empty for embedding)                                                       |
| `getIncomingSymbolDependencies`   | Abstract on `GraphStore` (`graph-store.ts:893`); SQLite DB join (`sqlite-graph-database.ts:1109-1161`); store RPC (`sqlite-graph-store.ts:723`); in-memory helper (`in-memory-graph-store.ts:1269`); hotspots consumer (`compute-hotspots.ts:145`) |
| Shared vocabulary                 | `SYMBOL_DEPENDENCY_RELATION_TYPES` in `relation-type.ts:27-34` includes Returns/Throws; `getCallers`/`getCallees`/`findDirectlyAffectedFiles`/`getIncomingSymbolDependencies` all use it                                                           |
| Deterministic `findSymbols` order | `sqlite-graph-database.ts:1496` appends `ORDER BY line ASC, column_number ASC, id ASC` when file-path filtered                                                                                                                                     |
| Ranking tiers ahead of bm25       | `sqlite-graph-database.ts:1616` + `ORDER BY identity_tier DESC ... text_score DESC` (~L1663)                                                                                                                                                       |

`getCallers(symbolId)` remains as a separate per-symbol API (`graph-store.ts:624`). Design (`design.md`) confirms the replaced batch API was named `getSymbolCallers`, not `getCallers`. Retention of `getCallers` is consistent with unchanged verify scenarios for callers/callees.

### Discrepancies (Critical/High/Medium/Low)

#### Medium — Spec doc for `getCallers`/`getCallees` understates RETURNS/THROWS

- **Type:** spec-ambiguity (stale prose vs shared vocabulary)
- **Evidence:** merged `graph-store` still documents getCallers/getCallees as “at minimum … CALLS, CONSTRUCTS, and USES_TYPE” while implementation returns all of `SYMBOL_DEPENDENCY_RELATION_TYPES` (`sqlite-graph-database.ts:935-947`). New persistence requirement says RETURNS/THROWS share those rules, but the API surface description was not updated.
- **Judgment:** Implementation is the stronger reading of the delta; prose should be MODIFYed to list all five types or explicitly say “all `SYMBOL_DEPENDENCY_RELATION_TYPES`”.

#### Low — Requirement text names `getSymbolCallers()` while port historically also exposes `getCallers`

- **Type:** spec-ambiguity (naming)
- **Evidence:** delta/design speak of replacing `getSymbolCallers`; code + hotspots use `getIncomingSymbolDependencies`; `getCallers` remains. No leftover `getSymbolCallers` symbol in `packages/code-graph/src`.
- **Judgment:** Not an implementation bug; clarify naming in the requirement to avoid readers thinking `getCallers` was removed.

### Test Coverage

| Scenario                                                                | Status      | Evidence                                                                                                                                                                                           |
| ----------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Round-trip description + seven contract fields; findSymbols order       | covered     | `graph-store.contract.ts` ~L1319, ~L1353                                                                                                                                                           |
| getIncomingSymbolDependencies across five types + logical/physical-only | covered     | `graph-store.contract.ts` ~L1422–1551                                                                                                                                                              |
| Exact name outranks signature; description excluded from symbol search  | covered     | `sqlite-graph-store.spec.ts` ~L3324–3387 (`ZxqvExactSymbol`, `UniqueFileOverviewToken`)                                                                                                            |
| RETURNS/THROWS endpoint validation incl. `public_bindings` target       | **partial** | Validation implemented (`relationEndpointsExist` L4897–4905); contract test persists RETURNS/THROWS to **symbols** for incoming-deps, not explicitly asserting `public_bindings` target acceptance |

### Missing Tests

1. **coverage-gap (medium):** Scenario “RETURNS and THROWS follow symbol-dependency endpoint validation” — no test found that inserts `RETURNS`/`THROWS` with `target` = `public_bindings` id and asserts persist (and rejects invalid endpoints). Symbol-target path is exercised indirectly via incoming-deps setup.
2. **coverage-gap (low):** getCallers/getCallees scenarios still only assert Constructs+UsesType (`graph-store.contract.ts` ~L1803–1813); no assertion that Returns/Throws appear in getCallers after this change (behavior is implied by shared vocabulary).

### Spec Dependency Consistency

Aligns with `code-graph:symbol-model` (`SYMBOL_DEPENDENCY_RELATION_TYPES`) and `code-graph:hotspots` (consumes `getIncomingSymbolDependencies`). No contradiction found with indexer persistence of contract fields.

---

## Spec: code-graph:sqlite-graph-store

### Requirements Summary

Delta adds **Symbol contract schema v17 and weighted FTS**:

- Bump `SQLITE_SCHEMA_VERSION` 16→17
- `files`: add `description`, remove `embedding`
- `symbols`: seven nullable contract columns
- Use shared `SYMBOL_DEPENDENCY_RELATION_TYPES` for validation, incoming deps, `findDirectlyAffectedFiles`
- Deterministic findSymbols ordering
- Extend `symbol_fts` columns; weighted bm25 with `search_text` > `declaration_text` > (`comment` = supplements)
- Opening v16 (or older) → `GRAPH_STORAGE_RECOVERY_REQUIRED`

### Implementation Status

**Implemented for the new requirement; conflicts with unpatched baseline text still saying v16.**

| Claim                            | Evidence                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Schema version 17                | `schema.ts:1` `SQLITE_SCHEMA_VERSION = 17`                                                                                      |
| DDL columns / no embedding       | `schema.ts:6-52`, FTS L187–195                                                                                                  |
| Weighted bm25                    | `sqlite-graph-database.ts:1616` `bm25(symbol_fts, 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)` — 0.0 for UNINDEXED `id`, then 10>5>2=2=2     |
| Shared dependency types          | imported at `sqlite-graph-database.ts:27`; used in callers/affected/incoming                                                    |
| v16+ rejection                   | open path compares meta to `SQLITE_SCHEMA_VERSION` (~L2747); tests `it.each(['10'..'16'])` at `sqlite-graph-store.spec.ts:1752` |
| Inserts include contract columns | `INSERT INTO symbols` ~L3039–3089; files insert includes `description` ~L2869                                                   |

### Discrepancies (Critical/High/Medium/Low)

#### High — Merged spec still requires schema/worker “version 16” alongside new v17

- **Type:** spec-ambiguity (conflicting merged contracts; incomplete delta MODIFY)
- **Evidence (merged preview via `changes spec-preview … --diff`):**
  - Unchanged requirement still: “Inserts, selects, and the worker row shape MUST use the **version 16** columns in the same revision.”
  - Unchanged verify still: “`graph index` recreates derived storage as **version 16** and rotates `storage.epoch`”
  - New requirement/verify: `SQLITE_SCHEMA_VERSION` is **17**; reject v16 stores
- **Code:** correctly implements 17 (`schema.ts:1`; recreate/open paths write current version).
- **Judgment:** Neither “code wrong” nor “new requirement wrong” — the delta failed to MODIFY the prior v16 statements. Archive would leave contradictory requirements. Patch the baseline bullets/scenarios to v17 (or supersede them explicitly).

#### Low — Design bm25 arity vs implementation

- **Type:** documentation drift (design vs code; merged spec allows either)
- **Evidence:** `design.md` shows `bm25(symbol_fts, 10.0, 5.0, 2.0, 2.0, 2.0)`; code prefixes `0.0` for UNINDEXED `id`. Relative weights still match the merged requirement. No finding against code.

### Test Coverage

| Scenario                                                   | Status  | Evidence                                            |
| ---------------------------------------------------------- | ------- | --------------------------------------------------- |
| Schema v17 columns; no embedding; reject v16               | covered | `sqlite-graph-store.spec.ts` L1689–1784, L3392–3438 |
| Weighted FTS declaration > supplement                      | covered | same file L3324–3380                                |
| Exact name > signature text; description not in symbol FTS | covered | L3382–3387                                          |

### Missing Tests

None material beyond the graph-store public_bindings endpoint gap (validation lives in this adapter). Recovery recreate-as-v17 after `graph index` is covered by schema constant + open path; the stale verify text saying “version 16” is a **spec** defect, not a missing test for current code.

### Spec Dependency Consistency

Depends on `graph-store` port and `symbol-model` vocabulary — satisfied. Conflict is **internal** to this spec’s merged base+delta (v16 vs v17), not a cross-spec dependency error.

---

## Spec: code-graph:indexer

### Requirements Summary

**Symbol contract indexing and cross-file principal resolution:**

- Language-neutral orchestration only (adapter + domain services)
- **Pass 1:** collect description/contracts/principal facts/throw/call-init facts; hydrate unchanged files
- **Pass 2:** resolve return principals **before** chunked relation building; then return-driven bindings/chains (depth 3) before typed member/`throw factory()`; RETURNS/THROWS through shared pipeline
- **Incremental:** `collectAffectedFileClosure` includes RETURNS/THROWS via shared vocabulary and maps `resolution_steps` (incl. rejections) back to caller files; incremental ≡ clean rebuild for return-contract edits

### Implementation Status

**Implemented.**

| Claim                                                                    | Evidence                                                                                                                                                                  |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pass 2.1 imports across chunks, then 2.2 principal pass before relations | `index-code-graph.ts` ~L1607–1766 (comments + code)                                                                                                                       |
| Signature-governing overload consensus                                   | ~L1740–1765 (`DeclarationOccurrenceForm.Signature`, `OverloadReturnMismatch`)                                                                                             |
| Persist principals onto symbols at write                                 | ~L2384–2393 enrich `returnPrincipalLogicalId` / `requiresUnwrap` before `writeSymbols`                                                                                    |
| Return-driven typing depth 3 + unwrap + throw factory                    | `scoped-binding-environment.ts` `MAX_RETURN_INFERENCE_DEPTH = 3` (L227); depth/unwrap/throw paths L331–460                                                                |
| `collectAffectedFileClosure` + reverse `resolution_steps`                | `index-code-graph.ts:2555–2621`; affected files via `store.findDirectlyAffectedFiles` which includes all dependency types in SQLite (`sqlite-graph-database.ts:975–1007`) |
| No language branching in indexer for this feature                        | Pass 2 principal loop uses adapter facts + `buildScopedBindingEnvironment`; no `.ts`/language switches found in this path                                                 |

### Discrepancies (Critical/High/Medium/Low)

#### Low — Unresolved principal reference recorded as `return-principal-ambiguous`

- **Type:** change-violation (mild) / spec-ambiguity
- **Evidence:** when `resolveTargetSymbol` fails for a `returnPrincipalFact`, indexer pushes `RETURN_INFERENCE_REASONS.PrincipalAmbiguous` (`index-code-graph.ts:1718–1724`). Spec reason list also has `callee-unresolved` / implies distinct “missing” semantics; ambiguous is defined for disagreeing occurrences.
- **Judgment:** Prefer a dedicated or `return-type-missing`-class reason for unresolved targets; or widen the spec’s definition of `return-principal-ambiguous`.

No other indexer implementation contradictions found against the delta.

### Test Coverage

| Scenario                                             | Status      | Evidence                                                                                               |
| ---------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| Incremental return-contract change ≡ clean rebuild   | covered     | `index-code-graph-incremental.spec.ts` ~L486–548                                                       |
| Cross-file principal before chunked relations        | covered     | same file ~L460–484 (`chunkBytes: 1`)                                                                  |
| Closure via `resolution_steps` specifically observed | **partial** | Equality tests prove outcome; do not assert that file A was admitted solely through reverse step edges |

### Missing Tests

1. **coverage-gap (low):** Assert that after a return-contract edit, the affected-file set includes the caller **because** a persisted `resolution_steps.fromId` maps to that file (not only that final graphs match).

### Spec Dependency Consistency

Indexer correctly depends on GraphStore contract persistence and on return-driven resolution behavior also described under `resolve-symbol-reference`. Shared implementation in `scoped-binding-environment.ts` + Pass 2 in `IndexCodeGraph` is coherent. No circular or contradictory dependency found.

---

## Spec: code-graph:resolve-symbol-reference

### Requirements Summary

**Return principal resolution and return-driven binding typing:**

- Derive `returnPrincipalLogicalId` with signature-occurrence governance; ignore empty principals; unanimous agreement only
- Call-initialized bindings adopt principal iff deterministic callee + unwrap rule + depth ≤ 3
- Owner-based member resolution; `throw factory()` → `THROWS` to principal target
- Record named `resolution_steps` reasons with file-mappable `fromId`

### Implementation Status

**Implemented in domain resolution used by indexing** (not inside `resolve-symbol-reference.ts` path-walking, which still uses `MAX_PATH_DEPTH = 32` for unrelated path expansion).

| Claim                  | Evidence                                                                                                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Depth 3 / depth-4 stop | `scoped-binding-environment.ts:227,345-351`; test `resolve-symbol-reference.spec.ts:1684-1757` — depth-4 assignment records `inference-depth-exceeded` and does **not** emit `CALLS` to `finish` |
| Unwrap required        | L370–376; test L1759–1791                                                                                                                                                                        |
| Overload mismatch      | indexer L1760–1764 + test L1794–1840                                                                                                                                                             |
| Throw factory → THROWS | L431–457; test L1843–1869                                                                                                                                                                        |
| Owner-based members    | `getMembersByOwnerLogicalId` context; test L1871–1899                                                                                                                                            |
| Reason constants       | `call-fact.ts` `RETURN_INFERENCE_REASONS` L96–110                                                                                                                                                |

### Discrepancies (Critical/High/Medium/Low)

#### Low — Spec situates behavior under “symbol resolver” while runtime entry is indexer Pass 2

- **Type:** spec-ambiguity (ownership wording)
- **Evidence:** requirement text says “The symbol resolver SHALL…”; executable path is `IndexCodeGraph` + `resolveDependencyFacts`. Tests live in `resolve-symbol-reference.spec.ts` but drive `IndexCodeGraph`.
- **Judgment:** Acceptable if this spec owns the resolution _semantics_; consider a `coversSymbol` link to `resolveDependencyFacts` / Pass 2 for clarity. Not an implementation defect.

No contradiction found between verify scenarios and observed behavior for depth/unwrap/overload/throw.

### Test Coverage

All four new verify scenarios have direct tests in `resolve-symbol-reference.spec.ts` (L1684–1869). Additional owner-bias test beyond the delta (L1871).

### Missing Tests

None for the four delta scenarios. Optional: fluent `a().b().c().d()` without intermediate `const` bindings (spec example uses that spelling; tests use assignment chains). Behavior for fluent form depends on adapter-emitted `assignedBindingName` facts — **coverage-gap (low)** if adapters do not emit synthetic bindings for fluent chains.

### Spec Dependency Consistency

Consistent with indexer orchestration and symbol-model/call-fact reason vocabulary. Depends on GraphStore persisting principals and steps for incremental closure — satisfied by graph-store/sqlite/indexer work in this change.

---

## Batch Summary

### Finding counts

| Severity | Count | Keys                                                                                                                                                       |
| -------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critical | **0** | —                                                                                                                                                          |
| High     | **1** | sqlite-graph-store merged v16 vs v17 conflict (spec delta incompleteness)                                                                                  |
| Medium   | **2** | getCallers/getCallees prose understates RETURNS/THROWS; RETURNS/THROWS→`public_bindings` endpoint scenario under-tested                                    |
| Low      | **4** | getSymbolCallers vs getCallers naming; design bm25 arity; PrincipalAmbiguous for unresolved principal refs; resolve-spec ownership / fluent-chain coverage |

| Category                                       | Count                                      |
| ---------------------------------------------- | ------------------------------------------ |
| change-violation (code)                        | 0 hard; 1 mild (PrincipalAmbiguous misuse) |
| spec-ambiguity / spec drift                    | 4                                          |
| coverage-gap                                   | 3 (1 medium, 2 low)                        |
| Supported changed targets (no exception filed) | majority of delta scenarios                |

### Recommendation

1. **Must-fix before archive:** MODIFY `code-graph:sqlite-graph-store` baseline text/verify that still say **version 16** so the merged spec is exclusively **v17**.
2. **Should-fix:** Update graph-store getCallers/getCallees docs to `SYMBOL_DEPENDENCY_RELATION_TYPES`; add a contract/SQLite test for RETURNS/THROWS targeting `public_bindings`.
3. **Nice-to-fix:** Tighten unresolved-principal reason codes; document that return-driven typing is owned by indexer Pass 2 + `resolveDependencyFacts` under the resolve-symbol-reference semantic contract.

**Overall:** Implementation of store/indexer/resolution contracts is largely compliant with the _new_ deltas. The blocking compliance issue in this batch is **spec self-contradiction (v16 leftovers)**, not missing schema/FTS/incoming-deps/principal-resolution code. Exhaustive whole-project `specd-compliance` is not required for this bounded batch; re-run this lite/partial audit after the v16 MODIFY and optional coverage patches.

---

### Source: `_partial-consumers.md`

# Partial: consumers

Change: `code-graph-symbol-contracts`  
Audit mode: read-only, graph-first, delta-focused  
Specs: `code-graph:traversal`, `code-graph:hotspots`, `sdk:run-graph-search`, `sdk:run-graph-hotspots`, `sdk:run-graph-impact`, `cli:graph-search`  
Focus: shared relation vocabulary (RETURNS/THROWS), member→container impact climb, distinct-dependent hotspots, contract-aware search projection, SDK summary vs raw `SymbolNode`, CLI output schema, tests  
Neither spec nor code assumed correct.

---

## Spec: code-graph:traversal

### Requirements Summary

Delta adds **Shared relation vocabulary and shape-member-to-container impact propagation**:

1. `getUpstream`, `getDownstream`, `analyzeImpact`, and `analyzeResolvedSymbolImpact` MUST use `SYMBOL_TRAVERSAL_RELATION_TYPES` (dependency set + hierarchy), including `RETURNS` and `THROWS`, so splitting those edges out of `USES_TYPE`/`CONSTRUCTS` preserves impact recall.
2. In dependents/`upstream` BFS, when a **shape member** is reached — (a) `Property` under a type container (`class`/`interface`/`type`/`enum`), or (b) `Method` with `DeclarationOccurrenceForm.Signature` — climb via `parentId` to the container at `depth + 1`, including declaration-merged sibling container declarations.
3. Implemented methods (`Definition`/`Implementation`) and `Variable` locals MUST NOT climb.

### Implementation Status

**Implemented** against the delta reading.

| Target                         | Evidence                                                                                                                                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared vocab import            | `packages/code-graph/src/domain/value-objects/relation-type.ts:39-44` freezes `SYMBOL_TRAVERSAL_RELATION_TYPES`; `get-upstream.ts:21`, `get-downstream.ts:21`, `analyze-impact.ts:383` / `:839` pass it into batch / `queryImpactFrontier` |
| RETURNS/THROWS in frontier     | In-memory and SQLite frontiers filter by supplied `relationTypes` (`in-memory-graph-store.ts:604-611`; `sqlite-graph-database.ts:647+`)                                                                                                    |
| Shape-member climb             | `collectShapeMemberContainerIds` (`analyze-impact.ts:58-128`); invoked only for `upstream`/`both` (`:413-416`, `:847-850`)                                                                                                                 |
| Property + type-container gate | `SHAPE_CONTAINER_KINDS` + `parentId` check (`:36-41`, `:82-88`)                                                                                                                                                                            |
| Method+Signature gate          | `findLogicalDeclarationsByDeclarationIds` + `DeclarationOccurrenceForm.Signature` (`:91-107`)                                                                                                                                              |
| Sibling merge expansion        | `findDeclarations(logicalIds)` adds sibling declaration symbol ids (`:112-125`)                                                                                                                                                            |
| Non-climb                      | Variables never candidates; Definition methods fail Signature check (tests assert `service` absent)                                                                                                                                        |

### Discrepancies (Critical/High/Medium/Low)

#### Medium — Sibling requirements still enumerate relation sets without RETURNS/THROWS

- **Type:** spec-ambiguity / incomplete delta MODIFY
- **Evidence:** Merged `code-graph:traversal` still says Static type dependency impact uses `CALLS`, `CONSTRUCTS`, `USES_TYPE` (preview ~L134) and Logical-target aggregation continues over `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `EXTENDS`, `IMPLEMENTS`, `OVERRIDES` (preview ~L216 / base `specs/code-graph/traversal/spec.md:133,215`). The new requirement mandates `SYMBOL_TRAVERSAL_RELATION_TYPES` including `RETURNS`/`THROWS`. Implementation follows the new constant (superset).
- **Judgment:** Spec drift, not an implementation bug. Delta should MODIFY those sibling lists (or replace them with “all of `SYMBOL_TRAVERSAL_RELATION_TYPES`”) so readers cannot treat the older enumerations as authoritative.

#### Low — Method+Signature climb fails open when declaration lookup throws

- **Type:** spec-ambiguity / resilience choice
- **Evidence:** `collectShapeMemberContainerIds` empty-`catch`es `findLogicalDeclarationsByDeclarationIds` / `findDeclarations` (`analyze-impact.ts:94-98`, `:123-125`). Without declaration forms, Signature methods never climb.
- **Judgment:** Acceptable for minimal stores lacking reference facts; production SQLite+facts path is covered by tests. Document or fail loudly if Signature climb is required whenever methods exist.

### Test Coverage

| Scenario (delta verify)                             | Status  | Evidence                                                                                          |
| --------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| Impact recall after RETURNS/THROWS split            | covered | `packages/code-graph/test/domain/services/traversal.spec.ts:1799-1859` (`analyzeImpact` upstream) |
| Property → container + merged siblings depths 1/2/3 | covered | `traversal.spec.ts:1861-2019`                                                                     |
| Method+Signature climbs to interface                | covered | `traversal.spec.ts:2021-2131`                                                                     |
| Implemented method / Variable do not climb          | covered | `traversal.spec.ts:2133-2273`                                                                     |

### Missing Tests

1. **coverage-gap (medium):** Requirement text also binds `getUpstream` / `getDownstream` to `SYMBOL_TRAVERSAL_RELATION_TYPES`, but delta verify scenarios only exercise `analyzeImpact` / `analyzeResolvedSymbolImpact`. No test found that `getUpstream(store, Change.id)` returns a `RETURNS` dependent (or `getDownstream` walks a `RETURNS`/`THROWS` edge). A hardcoded CALLS-only regression in upstream/downstream helpers would not be caught by current cases.
2. **coverage-gap (low):** No explicit test that `direction: 'downstream'` alone never climbs shape members (implementation gates on `upstream`/`both`; scenario omitted).

### Spec Dependency Consistency

Depends on `code-graph:symbol-model` shared relation sets and declaration forms. Aligns with store `queryImpactFrontier(relationTypes)`. **Inconsistent** with unmodified sibling relation enumerations inside the same traversal spec (see Medium above).

---

## Spec: code-graph:hotspots

### Requirements Summary

Delta adds **Distinct-dependent scoring across symbol-dependency relations**:

1. Obtain incoming deps via `GraphStore.getIncomingSymbolDependencies()` covering `SYMBOL_DEPENDENCY_RELATION_TYPES` (`CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, `THROWS`).
2. Deduplicate per target by risk-unit key `dependentLogicalId ?? dependentSymbolId`.
3. Cross-workspace if **any** linking row for that unit is cross-workspace; still count once.
4. Preserve existing weights, hierarchy, and default views.

### Implementation Status

**Implemented.**

| Target                           | Evidence                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Incoming deps API                | `compute-hotspots.ts:145` → `store.getIncomingSymbolDependencies()`                                                  |
| Risk-unit dedupe                 | `compute-hotspots.ts:173-213` (`riskUnitKey = dependentLogicalId ?? dependentSymbolId`; OR-merge `isCrossWorkspace`) |
| Counts                           | sameWs/crossWs from unique units (`:215-227`); `directCallers`/`crossWorkspaceCallers` remain output fields          |
| Domain still embeds `SymbolNode` | `hotspot-result.ts:22-23` — correct for this domain spec; SDK projects away contracts                                |

### Discrepancies (Critical/High/Medium/Low)

#### Low — Output prose still says “caller” while units include RETURNS/THROWS

- **Type:** spec-ambiguity (terminology)
- **Evidence:** Output requirement still describes `directCallers` as same-workspace **caller** count; Distinct-dependent expands counting to all five dependency relation types. Implementation + new tests match the distinct-dependent reading.
- **Judgment:** Soften Output wording to “distinct dependents (risk units)” or keep “directCallers” as a legacy field name with updated definition.

### Test Coverage

| Scenario                                              | Status  | Evidence                                                                                        |
| ----------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------- |
| CALLS+RETURNS (+ overload sibling) counted once       | covered | `compute-hotspots.spec.ts:622-669` expects `directCallers === 1`                                |
| Mixed same/cross-workspace unit counted once as cross | covered | `compute-hotspots.spec.ts:671-729` expects `directCallers === 0`, `crossWorkspaceCallers === 1` |

### Missing Tests

None material for the two delta verify scenarios. Optional: CONSTRUCTS/USES_TYPE/THROWS-only multi-edge dedupe (behavior covered by shared key logic + CALLS+RETURNS case).

### Spec Dependency Consistency

Consistent with `graph-store` incoming-deps port and `symbol-model` `SYMBOL_DEPENDENCY_RELATION_TYPES`. Domain `HotspotEntry.symbol: SymbolNode` intentionally differs from SDK summary projection (next specs).

---

## Spec: sdk:run-graph-search

### Requirements Summary

Delta adds **Explicit symbol summary with declarationText**: project each hit to a flat summary including optional `declarationText`; do **not** expose the other six contract fields (`returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`).

### Implementation Status

**Implemented** (behavioral).

| Target          | Evidence                                                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Hit projection  | `run-graph-search.ts:288-308` explicit field allowlist + conditional `declarationText`                                             |
| Shared helper   | `projectGraphSearchSymbolSummary` in `graph-symbol-summary.ts:61-69` — **not called** by `run-graph-search.ts` (duplicated inline) |
| Leak prevention | Only listed fields copied; contract fields omitted                                                                                 |

Contract-aware FTS ranking itself is owned by store/indexer specs; this consumer correctly forwards `provider.search` results and projects paths/`declarationText`.

### Discrepancies (Critical/High/Medium/Low)

#### Low — Search projection duplicates `projectGraphSearchSymbolSummary` instead of using it

- **Type:** change-violation risk / maintainability (not currently behavioral)
- **Evidence:** `rg` shows `projectGraphSearchSymbolSummary` only defined in `graph-symbol-summary.ts`; `run-graph-search.ts` inlines the same shape. Tasks 5.3 introduced the shared helper for search+hotspots+impact.
- **Judgment:** Observable contract currently holds (tests pass). Drift risk if one path gains/drops a field. Prefer calling the helper (and aligning optional vs always-present `parentId`/`endLine` semantics).

### Test Coverage

| Scenario                                            | Status  | Evidence                                                           |
| --------------------------------------------------- | ------- | ------------------------------------------------------------------ |
| declarationText present; six contract fields absent | covered | `packages/sdk/test/orchestration/run-graph-search.spec.ts:373-450` |

### Missing Tests

1. **coverage-gap (low):** No direct unit test of `projectGraphSearchSymbolSummary` (dead for production call graph today).

### Spec Dependency Consistency

Depends on `code-graph:composition` search surface and symbol-model contract fields. Aligns with `cli:graph-search` consuming projected summaries.

---

## Spec: sdk:run-graph-hotspots

### Requirements Summary

Delta adds **Explicit stable symbol summary**: replace embedded raw `SymbolNode` with flat summary (`id`…`comment` only); none of the seven new contract fields (including `declarationText`) may leak.

### Implementation Status

**Implemented.**

| Target                  | Evidence                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| Projection              | `run-graph-hotspots.ts:115` → `projectGraphSymbolSummary(e.symbol, projectRelativePath)` |
| Helper strips contracts | `graph-symbol-summary.ts:35-52` copies only stable fields                                |

### Discrepancies (Critical/High/Medium/Low)

None material. Domain hotspots still return `SymbolNode` (per `code-graph:hotspots`); SDK boundary performs the required projection.

### Test Coverage

| Scenario                                      | Status  | Evidence                                                        |
| --------------------------------------------- | ------- | --------------------------------------------------------------- |
| Hotspot entry omits all seven contract fields | covered | `run-graph-hotspots.spec.ts:214+` (`symbol contracts` describe) |

### Missing Tests

None for the delta scenario.

### Spec Dependency Consistency

Consistent with `code-graph:hotspots` (domain SymbolNode → SDK summary) and shared helper used by impact.

---

## Spec: sdk:run-graph-impact

### Requirements Summary

Delta adds **Explicit stable symbol summary** for `candidates[].symbol`, physical-only `declaration`, and deprecated resolved `symbol` — same stable field set; no seven contract fields.

### Implementation Status

**Implemented.**

| Target                    | Evidence                                                             |
| ------------------------- | -------------------------------------------------------------------- |
| Ambiguous candidates      | `run-graph-impact.ts:732` `projectGraphSymbolSummary`                |
| Physical-only affected    | `:831` `projectGraphSymbolSummary(target.declaration, …)`            |
| Deprecated display symbol | `:781-803` manually builds `GraphSymbolSummary` (no contract fields) |
| AffectedSymbol rows       | Project path fields only (`:854-858`) — not raw SymbolNode           |

### Discrepancies (Critical/High/Medium/Low)

#### Low — Deprecated `symbol` summary built ad hoc instead of `projectGraphSymbolSummary`

- **Type:** maintainability (behavior OK)
- **Evidence:** Logical/public resolved path constructs `sym` manually (`:781-803`) with `parentId: undefined`, `comment: undefined`, rather than projecting a hydrated SymbolNode via the helper.
- **Judgment:** Satisfies “no contract leak” and display-only rules; slight inconsistency with ambiguous/physical-only paths. Not a functional defect.

### Test Coverage

| Scenario                                                             | Status  | Evidence                         |
| -------------------------------------------------------------------- | ------- | -------------------------------- |
| No contract fields across ambiguous / physical-only / resolved slots | covered | `run-graph-impact.spec.ts:1207+` |

### Missing Tests

None for the delta scenario.

### Spec Dependency Consistency

Consistent with `code-graph:traversal` impact results and summary helper shared with hotspots.

---

## Spec: cli:graph-search

### Requirements Summary

Delta adds **Declaration text in search output**: surface flat `declarationText` from `runGraphSearch` in `text`/`json`/`toon`; update CLI output schema and `docs/cli/graph.md` to the explicit summary shape (not raw `SymbolNode`).

### Implementation Status

**Implemented.**

| Target             | Evidence                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Delegation         | `packages/cli/src/commands/graph/search.ts:271` `runGraphSearch(...)`                                                |
| Text rendering     | `:304-317` prints `declarationText` when present                                                                     |
| Structured formats | `:else output(result, fmt)` passes SDK result through (`~:410`) — inherits projection                                |
| Help schema        | `:141` `hits: Array<{ symbol: GraphSearchSymbolSummary, ... }>`                                                      |
| Docs               | `docs/cli/graph.md:~102` documents `GraphSearchSymbolSummary` + `declarationText` and names excluded contract fields |

### Discrepancies (Critical/High/Medium/Low)

#### Low — CLI help schema names the type but does not enumerate `declarationText`

- **Type:** partial documentation completeness
- **Evidence:** Help block references `GraphSearchSymbolSummary` without listing fields; `docs/cli/graph.md` fully describes `declarationText` and non-leakage.
- **Judgment:** Meets “update schema + docs” at docs; help is weaker. Optional: expand help to mention `declarationText?: string` explicitly.

### Test Coverage

| Scenario                                                              | Status  | Evidence                                                  |
| --------------------------------------------------------------------- | ------- | --------------------------------------------------------- |
| text / json / toon show declarationText; other contract fields absent | covered | `packages/cli/test/commands/graph-search.spec.ts:821-930` |

Note: CLI tests mock provider search with contract fields present; stripping is asserted on CLI stdout, which exercises SDK projection through the command path.

### Missing Tests

None for the delta verify scenario. Contract-aware FTS ranking remains out of scope here (store/indexer).

### Spec Dependency Consistency

Depends on `sdk:run-graph-search`. Consistent. No CLI re-introduction of raw `SymbolNode` observed.

---

## Batch Summary

| Metric                                      | Count |
| ------------------------------------------- | ----- |
| Specs audited                               | 6     |
| Critical discrepancies                      | 0     |
| High discrepancies                          | 0     |
| Medium discrepancies                        | 2     |
| Low discrepancies                           | 5     |
| Coverage gaps (medium)                      | 1     |
| Coverage gaps (low)                         | 3     |
| Delta verify scenarios unsupported by tests | 0     |

### Medium findings (unique)

1. **`code-graph:traversal`:** Sibling requirements still omit `RETURNS`/`THROWS` from enumerated relation lists while the new shared-vocab requirement includes them (spec drift; implementation uses shared constant).
2. **`code-graph:traversal` coverage:** `getUpstream`/`getDownstream` bound by requirement to shared vocab but lack RETURNS/THROWS recall tests (only impact paths covered).

### Low findings (unique)

1. Method+Signature climb swallows declaration-lookup errors.
2. Hotspots “caller” wording vs all-dependency risk units.
3. `runGraphSearch` duplicates `projectGraphSearchSymbolSummary`.
4. Impact deprecated `symbol` summary built ad hoc.
5. CLI help schema does not spell out `declarationText` (docs do).

### Recommendation

**Consumer batch is implementation-ready for the delta scenarios.** No Critical/High implementation violations found for RETURNS/THROWS recall, shape-member climb, hotspot risk-unit dedupe, or SDK/CLI summary isolation.

Before archive, prefer:

1. MODIFY traversal sibling relation enumerations to `SYMBOL_TRAVERSAL_RELATION_TYPES` (or list RETURNS/THROWS).
2. Add `getUpstream`/`getDownstream` RETURNS/THROWS recall tests.
3. Optionally route `runGraphSearch` through `projectGraphSearchSymbolSummary` to eliminate dual projection paths.

Contract-aware FTS weighting is correctly out of scope for this consumer batch (covered under store/indexer). Exhaustive whole-project `specd-compliance` is **not** required solely due to these findings; fix/reconcile and re-run change-lite is enough.

---

## Appendix

- CLI: `node packages/cli/dist/index.js`
- Merged content via: `changes spec-preview code-graph-symbol-contracts <specId>`
- Partials retained in this directory (do not delete).
- No change transition performed.
