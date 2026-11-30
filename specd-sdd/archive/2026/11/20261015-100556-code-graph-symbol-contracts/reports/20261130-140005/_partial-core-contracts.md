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
