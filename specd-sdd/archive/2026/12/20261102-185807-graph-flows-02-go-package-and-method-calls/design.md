# Design: graph-flows-02-go-package-and-method-calls

## Non-goals

- Unifying the two `CALLS` emitters so only one path writes edges (`resolveDependencyFacts` vs adapter `buildRelations`) — owned by `graph-flows-05` (D6 / C3).
- Function-as-value / callback-argument facts (`http.HandleFunc("/x", h)`) — `graph-flows-08`.
- PHP `$this` / namespace, Python/TS recall heuristics — `graph-flows-03` / `04`.
- Impact dispatch hop, provenance columns, flows CLI, entry-point recognizers — later graph-flows-\*.
- Changing `SymbolLookup`, SQLite schema, LogicalSymbol identity, or public CLI/SDK APIs.
- Softening determinism: never emit a low-confidence or “best guess” `CALLS` edge.
- Re-doing cross-package `pkg.Name` resolution (already shipped via qualified reference facts).

## Affected areas

### `GoLanguageAdapter.buildRelations` — free-call candidate set

**File:** `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`  
**Symbol:** `GoLanguageAdapter.buildRelations` (package-level free-call block ~1790–1823).

**Before:**

```ts
const packageCallablesByName = new Map<string, string>()
for (const s of analysis.symbols) {
  if (
    s.parentId === undefined &&
    (s.kind === SymbolKind.Function ||
      s.kind === SymbolKind.Variable ||
      s.kind === SymbolKind.Class)
  ) {
    packageCallablesByName.set(s.name, s.id)
  }
}
// Free calls only; selectors ignored
```

**After:**

1. `goPackageFiles` builds the directory index. Before bucketing a path by the last `/`, run `splitWorkspaceIdentity` on the portable path. When that split returns null (a drive-letter path such as `C:/helper.go`), omit the path from the index. Do not derive a directory key from the text before the first `:`. A workspace file `C:run.go` must not see `C:/helper.go` as a peer, and `C:/helper.go` must not see workspace `C` as its package.
2. `goPackageFreeCallTargets` derives `workspace` and `relativeDir` with `splitWorkspaceIdentity` (the same split `goPackageSurface` uses). A null identity returns the current file's callables only.
3. Call `goPackageFiles(context.session, workspace, relativeDir)` where `relativeDir` is the package directory relative to that workspace (empty string for package-at-workspace-root files).
4. For each peer path in that list (already excludes `_test.go`):
   - Prefer `context.session.getAnalysis(peerPath)?.symbols` when present.
   - Collect package-level callables: `parentId === undefined` and kind ∈ `{Function, Variable, Class}` (same filter as today).
5. Build `Map<string, string | 'ambiguous'>`:
   - first id for a name → store id;
   - second distinct id for the same name → mark `'ambiguous'`;
   - further hits on an ambiguous name stay `'ambiguous'`.
6. For each `call` with `callerSymbolId` and `form === CallForm.Free`:
   - Resolve via `context.resolvedImports.importMap.get(call.name)` first (unchanged).
   - Else look up the package map; emit `CALLS` only when the value is a concrete symbol id (not missing, not `'ambiguous'`) and that id is not `call.callerSymbolId`. A recursive `helper()` that calls `helper()` emits no self edge.
7. Do **not** emit method/selector `CALLS` from this loop. Remove the comment that permanently dismisses selectors; replace with a note that Member `CALLS` come from the shared dependency-fact path.

**Impact & risk:** file dependents risk **CRITICAL** via composition registration; behaviour change is denser Go `CALLS` after reindex. No signature change to `buildRelations`.

**Backwards compatibility:** additive edges; existing same-file free calls keep working (same unique id). Cases that were silently missing cross-file edges start resolving when unique.

### `GoLanguageAdapter.extractCallFactsFromData` — Member form for value selectors

**File:** same.  
**Symbol:** private `extractCallFactsFromData` / inner `walkCalls` (~2595–2624).

**Before:** every `call_expression` whose function is a `selector_expression` emits `CallForm.Static`.

**After:** emit `CallForm.Member` only when the selector operand is a value. `receiverName` is the operand text and `name` is the field text. Do not invent a new CallForm.

**Interaction with qualified refs:** a selector whose operand is an unshadowed identifier is a qualified call fact (`extractQualifiedReferences`). That same call MUST NOT also be `CallForm.Member`. The check is the qualified-fact condition, not the import's last path segment. `import "…/go-auth"` with package clause `auth` and a call `auth.NewUser()` stays a qualified fact only. An import's `ImportedType` binding MUST NOT become the Member receiver. A shadowed name (a parameter or local that hides the import) remains a value selector and may be Member. Qualified-ref `CALLS` remain the only CALLS for package exports.

**Impact:** feeds `resolveDependencyFacts` → `resolveCallTarget` (already owner-aware after graph-flows-01). No change to `scoped-binding-environment.ts` required in this change.

### Binding facts for typed receivers / params / fields

**File:** same.  
**Symbols:** `extractBindingFactsFromData` and related helpers (~2400+).

**Required behaviour:**

- Receivers, named parameters, and locals with an unqualified declared named type in the analyzed file MUST produce binding facts whose target resolves to that type symbol (existing BindingSourceKind vocabulary — Parameter / local / etc. as already used).
- A package-qualified spelling (`models.User`, `*models.User`) MUST NOT be stripped to `User`. `goNamedTypeName` returns undefined when the spelling contains `.` after one leading pointer strip, so the name-to-type binding for the parameter, receiver, or field stays unset.
- `emitUppercaseTypeIds` MUST NOT publish a nested `type_identifier` that sits inside that qualified spelling. `models.User` must not become a binding whose name and target are `User`, because `resolveBindingTarget` would `findByName` a single workspace `User` and emit `USES_TYPE`.
- A composite literal `models.User{}` stays a qualified construct fact. `extractCallFactsFromData` MUST NOT `split('.').pop()` that type into an unqualified `CallForm.Constructor` named `User`.
- Struct fields used as `s.repo.Find()` require the field’s declared type to be available as a binding or resolvable receiver chain consistent with how `resolveReceiver` already walks Member receivers in other languages. If Go today only binds simple identifiers, extend binding emission so a proven field type on a typed receiver/param is available for the Member hop used by `s.repo` **only when** the design can prove it without interprocedural flow. Minimum bar for this change:
  - `st.Save()` with `st` a typed param/local/receiver → MUST work.
  - `s.B()` inside method with receiver type owning `B` → MUST work (receiver binding).
  - Interface-typed param `st Store; st.Save()` → MUST work (binds to interface type; CALLS targets interface method).
  - `s.repo.Find()` when `repo` is a struct field with a declared type in the same package analysis → MUST work when field type + method ownership are proven from indexed symbols; if a chained field receiver cannot be proven deterministically, emit no edge (do not guess).

Do not add numeric confidence. Prefer extending existing binding extraction over a parallel Go-only resolver in `buildRelations`.

### Method `parentId` for non-struct named types

**File:** same.  
**Symbols:** `analyzeFile` owner map construction (~1419–1425) and `withOwnerParents` / `reference-fact-helpers` application already used to stamp `parentId`.

**Gap:** `ownerByMemberId` is filled from `methodReceivers` × `typeByName` where `typeByName` comes from `typeInfos`. Ensure named non-struct types (`type MyInt int`) appear in the owner map so `func (m MyInt) Mm()` gets `parentId === MyInt.symbolId`. If `collectTypeInfo` already records those types, wire receivers to them; if not, extend type collection so the declaring named type is present before owner stamping.

**Do not** use raw syntax ids. Keep omitting methods whose owner cannot be proven.

### Tests

- **Primary:** `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts` — unit/analyze + relation fixtures for free cross-file, ambiguity, `_test.go` exclusion, Member form, non-struct `parentId`.
- **Indexing path:** extend or add under `packages/code-graph/test/application/use-cases/` (pattern from `index-code-graph.package-imports.languages.spec.ts` / existing Go indexer specs) asserting persisted `CALLS` after full Pass 2 for Member cases (shared path).
- **Optional:** assert Member call facts still do not invent edges when receiver type is unknown.

### Documentation

- Do not edit `docs/code-graph/language-adapters.md`. Dual emitters and change-to-change sequencing are internal. Public language-adapter docs stay as they are.
- No new ADR. If `docs/adr/0020-deterministic-code-graph-dependency-relations.md` mentions Go same-file-only calls, add a one-line update that Go free calls are package-scoped with deterministic uniqueness. Otherwise leave the ADR unchanged.

## New constructs

No new packages, ports, or public exports.

### Private helper (same file, recommended)

```ts
/**
 * Builds a deterministic map of package-level free-call callees for one Go package directory.
 * Ambiguous names (two or more distinct symbol ids) map to the sentinel `'ambiguous'`.
 * @param session - Index session holding peer file analyses.
 * @param analysisFilePath - Workspace-prefixed path of the file being related.
 * @returns Name to unique symbol id, or `'ambiguous'` when uniqueness fails.
 */
function goPackageFreeCallTargets(
  session: IndexSession,
  analysisFilePath: string,
): ReadonlyMap<string, string | 'ambiguous'>
```

Implementation details:

- Reuse `goPackageFiles` + `session.getAnalysis`.
- Kind filter identical to today’s same-file loop.
- Exclude peers whose analysis is missing (do not invent symbols).
- Stable iteration order from `goPackageFiles` (already sorted).

Optional second helper for readability when classifying selector calls:

```ts
/**
 * Returns whether a call_expression function node is a value-selector call (Member),
 * as opposed to a bare identifier (Free) or composite literal (Constructor).
 */
```

Prefer inline `nodeKind` checks if a helper adds no clarity.

## Data models & Contracts

No schema bump. No new persisted fields on `SymbolNode` / relations.

| Fact / field            | Contract                                                                                                                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `CallFact.form`         | Value-receiver selector calls: `CallForm.Member`. Free unqualified: `CallForm.Free`. Composite literals: `CallForm.Constructor` (unchanged). |
| `CallFact.receiverName` | Operand text for Member selectors (unchanged field).                                                                                         |
| `SymbolNode.parentId`   | Set for every proven receiver method including non-struct named types.                                                                       |
| `CALLS` free            | Emitted from Go `buildRelations` when unique package-level callee proven.                                                                    |
| `CALLS` Member          | Emitted from shared `resolveDependencyFacts` when unique owned member proven.                                                                |
| Ambiguity               | Zero or many candidates → no edge; never pick arbitrarily.                                                                                   |

`RelationBuildContext` unchanged: `{ session, resolvedImports, codeRoot?, repoRoot? }`.

## Approach & Execution flow

### A. Package-scoped free `CALLS` (Pass 2, adapter)

1. Indexer calls `adapter.buildRelations(analysis, context)` as today.
2. Adapter builds DEFINES / hierarchy / IMPLEMENTS as today, except an interface embed whose resolved parent symbol id equals the embedding type's symbol id: skip both the `EXTENDS` relation and the extends hierarchy descriptor.
3. Build `goPackageFreeCallTargets(context.session, analysis.filePath)`.
4. For each free call with `callerSymbolId`:
   - importMap hit → emit `CALLS` (dedupe with existing `seen` set).
   - else package map hit with concrete id → emit `CALLS`.
   - else skip.
5. `appendQualifiedRelations` skips `CALLS`, `CONSTRUCTS`, `USES_TYPE`, and `RETURNS` when the fact's source symbol id equals the resolved target.
6. Return relations. Indexer still also runs `resolveDependencyFacts` for the file.

### B. Method `CALLS` (Pass 1 facts + shared Pass 2)

1. During `analyzeFile` / `extractCallFactsFromData`, selector call operands emit `CallForm.Member` with receiver + name.
2. Binding extraction attaches typed bindings for receivers, params, and proven locals/fields.
3. Owner map stamps `parentId` on methods (including non-struct named types).
4. Indexer Pass 2: `buildScopedBindingEnvironment` + `resolveDependencyFacts`:
   - Member → `resolveCallTarget` → receiver resolve → filter `parentId === receiver.id` (graph-flows-01).
   - Unique owned member → `CALLS` with metadata.reason as today.
5. Go `buildRelations` does **not** add a second method edge for the same call.

### C. Determinism rules (both paths)

- Local lexical shadowing of a free-call name → do not use package map (existing free-call exclusion / shadow helpers remain).
- Dot-import contribution to free-call candidates only when a unique indexed target is proven; otherwise do not widen the set.
- `_test.go` never in `goPackageFiles` → never a free-call candidate.
- Build-tag / dual files declaring the same name → `'ambiguous'` → no edge.

## Error handling & Edge cases

| Case                                                                                                    | Behaviour                                                                                  |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Unique helper in other package file                                                                     | Emit free `CALLS`                                                                          |
| Two helpers same name different files                                                                   | No free `CALLS`                                                                            |
| Helper only in `_test.go`                                                                               | No free `CALLS`                                                                            |
| Free call shadowed by local                                                                             | No package lookup / no edge from package map                                               |
| `st.Save()` typed uniquely                                                                              | Member fact + shared `CALLS` to owned method                                               |
| Interface `Store.Save` via `st Store`                                                                   | `CALLS` to interface method; no impl guess                                                 |
| Receiver type unknown / untyped                                                                         | Member fact may exist; no `CALLS`                                                          |
| Non-struct `MyInt.Mm`                                                                                   | `parentId` set; Member resolution can own-filter                                           |
| `pkg.Name()` package export                                                                             | Qualified-ref `CALLS` only; no `CallForm.Member` fact                                      |
| Declared package name differs from the path segment (`…/go-auth`, clause `auth`, call `auth.NewUser()`) | Qualified call fact only; no Member fact                                                   |
| `models.User` / `*models.User` parameter                                                                | No simple-name binding, no `USES_TYPE` from `User`, no `CALLS` to a same-named `User.Save` |
| `models.User{}`                                                                                         | Qualified construct fact only; no unqualified constructor fact named `User`                |
| `C:run.go` calls `helper` and `C:/helper.go` declares it                                                | `C:/helper.go` is absent from workspace `C`'s package index; no `CALLS`                    |
| `func helper() { helper() }`                                                                            | No `CALLS` edge with that function as both source and target                               |
| Qualified call whose source id equals the resolved target                                               | `appendQualifiedRelations` skips `CALLS`, `CONSTRUCTS`, `USES_TYPE`, and `RETURNS`         |
| Interface embed whose parent id equals the embedding type                                               | No `EXTENDS` and no extends hierarchy descriptor for that pair                             |
| Missing peer analysis in session                                                                        | Peer contributes no candidates                                                             |
| Function value as argument                                                                              | Out of scope; no new edge                                                                  |

Failures are silent drops (no throw), matching existing adapter policy.

## Key decisions

1. **Hybrid emission (TS-like), not full unification now**
   - **Decision:** free package calls in Go `buildRelations`; method calls via shared dependency-fact path.
   - **Rejected:** rewrite Go to PHP-style “adapter never emits CALLS” in this change (needs graph-flows-05 provenance/unification).
   - **Rejected:** invent a Go-only method resolver in `buildRelations` that duplicates owner-aware logic from graph-flows-01.

2. **`CallForm.Member` for value selectors**
   - **Decision:** stop labeling all selectors as `Static`.
   - **Rejected:** teaching Static-only Go facts to mean “maybe method” in the shared resolver (lies about form; breaks cross-language meaning of Static).

3. **Ambiguity → no edge**
   - **Decision:** categorical non-emission for multi-candidate package names.
   - **Rejected:** numeric confidence or “pick any”.

## Trade-offs

| Risk / limitation                                                                         | Mitigation                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dual `CALLS` paths remain until graph-flows-05                                            | Document clearly; avoid emitting method edges from both paths for the same call                                                                                                                |
| Chained field receivers (`s.repo.Find`) may stay unresolved if bindings lack field typing | Fail closed; cover param/receiver/local first; field case only when proven                                                                                                                     |
| Package free-call map scans peer analyses per file                                        | Reuse `goPackageFiles` index; peer symbol walks are small; memoize map per package directory in a local const during `buildRelations` only (no adapter-instance mutable cache across sessions) |
| Overlap with active `code-graph-file-outline` / later graph-flows on same specs           | Keep deltas narrow; archive order of flows chain still applies                                                                                                                                 |

## Spec impact

- **`code-graph:go-language-adapter`** — modified in this change (package free calls, Member facts, non-struct `parentId`).
- **`code-graph:language-adapter`** — modified (Call resolution clarification). The equal-id ban applies to qualified reference relations only. Dependents that only consume the adapter port keep working; no requirement forces other languages' unqualified free-call writers to change.
- **`code-graph:symbol-model`** — not modified; owner-aware Member rules already present from graph-flows-01.
- Trace dependents of `language-adapter` / `go-language-adapter` via graph: indexer, other language adapters, composition. No additional spec scope required unless implementation discovers a missing shared contract (then stop and add via `changes edit --add-spec`).

## Dependency map

```mermaid
graph LR
  extractCallFacts["Go extractCallFacts Member"] --> resolveDeps["resolveDependencyFacts"]
  bindings["Go typed bindings"] --> resolveDeps
  parentId["Go method parentId"] --> resolveCallTarget["resolveCallTarget owner filter"]
  resolveDeps --> resolveCallTarget
  resolveCallTarget --> callsShared["CALLS shared path"]
  goPackageFiles["goPackageFiles"] --> freeMap["goPackageFreeCallTargets"]
  freeMap --> buildRel["Go buildRelations free CALLS"]
  qualRefs["qualifiedReferenceFacts"] --> appendQual["appendQualifiedRelations"]
```

```
┌──────────────────────┐     ┌─────────────────────────┐
│ extractCallFacts     │────▶│ resolveDependencyFacts  │
│ CallForm.Member      │     │ + resolveCallTarget     │──▶ CALLS (methods)
└──────────────────────┘     └─────────────────────────┘

┌──────────────────────┐     ┌─────────────────────────┐
│ goPackageFiles       │────▶│ buildRelations free map │──▶ CALLS (package free)
└──────────────────────┘     └─────────────────────────┘

┌──────────────────────┐
│ qualified refs       │──▶ appendQualifiedRelations ──▶ CALLS (pkg.Name)
└──────────────────────┘
```

## Migration / Rollback

- **Deploy:** ship code; operators reindex (`specd graph index` / project graph index). No schema migration.
- **Rollback:** revert adapter commit and reindex; graph loses the new Go edges only.
- **Partial index:** new edges appear for reindexed Go files; stale files keep old missing edges until touched.

## Testing

### Automated

**Unit — `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`**

| Scenario               | Assertion                                                                     |
| ---------------------- | ----------------------------------------------------------------------------- |
| Cross-file free call   | `Run` → `helper` `CALLS` after `buildRelations` with both analyses in session |
| Ambiguous helpers      | no `CALLS`                                                                    |
| `_test.go` only helper | no `CALLS`                                                                    |
| Selector call form     | `st.Save()` → `CallForm.Member`, not Static                                   |
| Non-struct parentId    | `Mm.parentId === MyInt.id`                                                    |
| Receiver method Member | binding + fact present for `s.B()`                                            |

**Integration — application use-case Go fixture**

| Scenario                                            | Assertion                                                                         |
| --------------------------------------------------- | --------------------------------------------------------------------------------- |
| Typed param method                                  | persisted `CALLS` caller → method after index                                     |
| Interface param                                     | `CALLS` → interface method                                                        |
| Field method when proven                            | `CALLS` → field type method                                                       |
| Unknown receiver                                    | no method `CALLS`                                                                 |
| Package selector vs local method                    | no `CALLS` to the local method                                                    |
| `…/go-auth` package clause `auth`                   | `auth.NewUser()` is not Member                                                    |
| Qualified `models.User` param, one workspace `User` | no simple-name binding, no `USES_TYPE`, no `CALLS` to `User.Save`                 |
| `models.User{}`                                     | no unqualified constructor fact named `User`                                      |
| Drive-letter peer of workspace `C`                  | `C:run.go` does not `CALLS` `helper` in `C:/helper.go`                            |
| Recursive `helper()`                                | no self `CALLS`                                                                   |
| Qualified self call                                 | no relation whose source and target are that function                             |
| Interface embeds its own name                       | no `EXTENDS` and no extends hierarchy descriptor with that interface on both ends |

Use Vitest Given/When/Then; tmp dirs for multi-file packages; register `GoLanguageAdapter` only; no network.

### Manual / E2E

```bash
node packages/cli/dist/index.js graph index --format toon
node packages/cli/dist/index.js graph impact --symbol "<GoMethodOrHelper>" --direction dependents --format toon
```

Expect new Go `CALLS` dependents where fixtures proved unique targets. Compare relation counts for Go workspaces before/after on a fixed corpus if available; do not treat 2026-10-26 exploration metrics as hard gates.

### Docs check

- `docs/code-graph/language-adapters.md` is unchanged. Test titles for new behaviour use `given …, when …, then …`.

## Open questions

- none
