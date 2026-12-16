# Partial: globals and dependencies

Change: `graph-flows-02-go-package-and-method-calls`

Question: do this change's implementation and its spec deltas contradict the listed dependency and global specs?

Scope is this change only. Unchanged contracts were used as context, not re-audited.

## Specs loaded

| Spec                               | Role       |
| ---------------------------------- | ---------- |
| `code-graph:symbol-model`          | dependency |
| `code-graph:workspace-integration` | dependency |
| `default:_global/architecture`     | global     |
| `default:_global/conventions`      | global     |
| `default:_global/testing`          | global     |
| `default:_global/eslint`           | global     |
| `default:_global/docs`             | global     |

Implementation read through the graph, then the new helpers and their call sites:

- `goPackageFreeCallTargets` — `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:997`, called from `GoLanguageAdapter.buildRelations` (`:1862`)
- `goNamedTypeName` — same file `:1046`, called from `emitNameToTypeBindings` (`:2555`)
- `GO_FREE_CALL_AMBIGUOUS` — same file `:986`, consumed in the free-call map and in `buildRelations` (`:1874`)

Deltas read: `deltas/code-graph/go-language-adapter/spec.md.delta.yaml`, `deltas/code-graph/language-adapter/spec.md.delta.yaml`.

## Checklist the audit was asked to settle

| Check                                                                            | Result                    |
| -------------------------------------------------------------------------------- | ------------------------- |
| Hexagonal layer: adapter stays in infrastructure                                 | Pass                      |
| JSDoc on `goPackageFreeCallTargets`, `goNamedTypeName`, `GO_FREE_CALL_AMBIGUOUS` | Pass                      |
| Tests are Vitest `.spec.ts`, Given/When/Then-shaped, no snapshots                | Pass                      |
| `docs/code-graph/language-adapters.md` left unchanged                            | Not a docs-spec violation |

## What agrees

### `default:_global/architecture`

`GoLanguageAdapter` remains in `packages/code-graph/src/infrastructure/tree-sitter/`. The new helpers are module-private functions in that file. Imports stay on `node:path`, `@ast-grep/napi`, and `domain/` value objects and services (`split-workspace-identity`, `parse-member-reference`). The file does not import `application/` or `composition/`. Call-resolution policy stays in the language adapter, which is the infrastructure edge of the `LanguageAdapter` port. The deltas describe adapter behavior, not a new domain or composition type.

`withOwnerParents` still sets method `parentId` to the declaring type's symbol id (`reference-fact-helpers.ts:795`), including named non-struct receivers via `collectTypeInfo` (`go-language-adapter.ts:2282`). That is owner identity, not a file path.

### `default:_global/conventions` and `default:_global/eslint`

`goPackageFreeCallTargets` and `goNamedTypeName` are `FunctionDeclaration`s with a description, `@param` for every parameter, and `@returns`. Neither throws, so `@throws` is not required (`eslint` spec: a `@throws` tag for each error type that can be thrown). Both have explicit return types. `GO_FREE_CALL_AMBIGUOUS` is a string constant, not a function, method, class, type alias, or interface. The JSDoc rule does not apply to it. It still has a one-line description. No `any`, no default export, source file remains `kebab-case.ts`.

The nested `addCallable` arrow inside `goPackageFreeCallTargets` has no JSDoc. `eslint.config.js` `jsdoc/require-jsdoc` contexts are `FunctionDeclaration`, `ClassDeclaration`, `MethodDefinition`, `TSTypeAliasDeclaration`, and `TSInterfaceDeclaration`, which matches the symbol kinds named in the eslint and docs specs. Arrow expressions are outside that set.

### `default:_global/testing`

New and touched tests:

- `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts` mirrors `src/infrastructure/tree-sitter/go-language-adapter.ts`.
- `packages/code-graph/test/application/use-cases/index-code-graph.go-method-calls.spec.ts` sits under `test/application/use-cases/` next to `IndexCodeGraph`.

Both import `vitest`. New scenario titles are `given …, when …, then …` (adapter) or `Given …, When …, Then …` (indexer). No `toMatchSnapshot` or `toMatchInlineSnapshot`. The indexer test builds paths with `node:path` `join`, uses `os.tmpdir()` plus a unique prefix, and removes the temp directory in `afterEach`.

### `code-graph:symbol-model` (the parts this change keeps)

- Free `CALLS` are emitted only for `CallForm.Free`, and only when the package map holds one symbol id. `GO_FREE_CALL_AMBIGUOUS` and a missing name produce no edge (`buildRelations` `:1868`).
- Candidates are package-level (`parentId === undefined`) functions, variables, or classes. Methods are not free-call targets.
- `_test.go` files are excluded in `goPackageFiles`.
- Method `CALLS` are not invented in `buildRelations`. The comment at `:1860` leaves them to `resolveDependencyFacts`, which keeps a member only when the receiver resolves and exactly one symbol has that name and `parentId === receiver.id` (`scoped-binding-environment.ts:851`). Zero or many candidates yield no edge.
- The deltas say the same thing: unique package-level callee, or no edge; member edges only from the shared owner-aware path; no guessed target.

That matches symbol-model: owner-aware member `CALLS` use name plus physical `parentId`, and zero or ambiguous results are not guessed.

### `code-graph:workspace-integration` (ordinary identities)

For a normal graph identity `ws:pkg/file.go`, `goPackageFreeCallTargets` and `goPackageFiles` both key the directory as `ws:pkg`. Root files key as `ws:`. Paths go through `toPortableGraphPath` (forward slashes). Package grouping uses the directory, not a package name stuffed into logical identity. symbol-model's "logical identity carries no package name" is intact.

### `default:_global/docs`

No public-doc update is required for this change.

`default:_global/docs` requires a same-change doc edit only when:

- a `specd` command's output, caching, or documented response contract changes (`docs/cli/`);
- `@specd/core` public composition factories change;
- a public template token is removed or renamed, cascade semantics change, or a listing/summary use case's inputs, outputs, or dependency-resolution contract changes;
- the decision is a new ADR (multi-package, future-constraining, or a non-obvious choice between real alternatives).

Package-scoped Go free `CALLS` and member `CALLS` are internal adapter resolution. They do not change a CLI contract, a core composition factory, a template token, or a listing/summary use case. The spec says implementation detail that follows from prior decisions does not need its own ADR. `docs/code-graph/language-adapters.md` "Go selectors" still describes qualified `pkg.Name` facts and says an unresolved selector is dropped. It does not claim that unqualified free calls stay in one file, or that value-selector calls never become `CALLS`. Leaving that page unchanged does not leave a documented contract false, and the docs spec does not require it to mention this detail.

## Findings

### F1 — Qualified Go types are reduced to a simple name, then resolved workspace-wide

- **Type:** implementation contradicts `code-graph:symbol-model` (conservative resolution; no guess). The deltas do not require the strip. They say to bind a receiver, parameter, or field to its declared type when that type is present.
- **Severity:** medium
- **Where:** `goNamedTypeName` (`go-language-adapter.ts:1046-1053`) → `emitNameToTypeBindings` (`:2550-2558`) → `resolveBindingTarget` / `findTargetCandidates` (`scoped-binding-environment.ts:660-696`) → member `CALLS` in `resolveCallTarget` (`:851-861`).

`goNamedTypeName` strips one leading `*` and then keeps only the text after the last `.`:

```1046:1053:packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts
function goNamedTypeName(typeNode: SgNode): string | undefined {
  let raw = typeNode.text().trim()
  if (raw.startsWith('*')) raw = raw.slice(1).trim()
  if (nodeKind(typeNode) === 'pointer_type') {
    raw = typeNode.text().replace(/^\*/, '').trim()
  }
  const base = raw.includes('.') ? (raw.split('.').pop() ?? raw) : raw
  return /^[A-Z][A-Za-z0-9_]*$/.test(base) ? base : undefined
}
```

`emitNameToTypeBindings` stores that base name as `targetName` on the parameter, receiver, field, or var binding. `findTargetCandidates` then calls `symbolLookup.findByName(fact.targetName, workspacePrefix)` whenever `targetFilePath` is unset. One symbol with that simple name in the workspace becomes the receiver type. `resolveCallTarget` then emits `CALLS` to the unique method whose `parentId` is that symbol.

So `func Run(u models.User) { u.Save() }` binds `u` to `User`. If the workspace has exactly one declaration named `User`, `Run` gets a `CALLS` edge to that `User.Save`, including when `models.User` is a different type or an external type. Two or zero `User` symbols produce no edge. The unique case is a guess. symbol-model says owner-aware member resolution does not guess, score, or pick, and that unresolved evidence stays non-persisted.

Unqualified `User` and `*User` are unaffected. Builtins and `interface{}` fail the uppercase check and stay unbound. Package-qualified call selectors (`models.NewUser()`) are a separate path: they are also labeled `CallForm.Member`, but the shared resolver fail-closes unless the qualifier name itself resolves to a type. That mislabel is a change-spec tension already noted elsewhere. It does not by itself create this false edge. The false edge comes from the type-binding strip.

The new indexer tests cover unqualified param, interface, field, and unknown receivers. They do not cover a qualified type that shares a simple name with one workspace type.

**Either side could move.** The implementation can refuse a type spelling that still contains `.` (leave the binding unset, and keep the qualified reference fact). Or symbol-model could explicitly allow simple-name binding after a qualifier is dropped. As written today, the model forbids the guess and the code performs it.

### F2 — Free-call package grouping parses a drive letter as a workspace name

- **Type:** implementation contradicts `code-graph:workspace-integration` (drive-letter paths must not be parsed as a workspace name). Same-file package surfaces already avoid this. The new free-call parser does not.
- **Severity:** low
- **Where:** `goPackageFreeCallTargets` (`go-language-adapter.ts:1024-1031`) feeding `goPackageFiles` (`:981`).

`goPackageSurface` uses `splitWorkspaceIdentity`, which returns null for `^[A-Za-z]:/` so `C:/repo/src/a.go` stays a drive path (`go-language-adapter.ts:1105`, tests at `go-language-adapter.spec.ts:230` and `:240`). The new free-call helper does not:

```1024:1031:packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts
  const portable = toPortableGraphPath(analysisFilePath)
  const colon = portable.indexOf(':')
  if (colon === -1) return map
  const workspace = portable.slice(0, colon)
  const after = portable.slice(colon + 1)
  const slash = after.lastIndexOf('/')
  const relativeDir = slash === -1 ? '' : after.slice(0, slash)
  for (const peer of goPackageFiles(session, workspace, relativeDir)) {
```

workspace-integration says a drive-letter path must not be parsed by taking the character before the first `:`, and a workspace filter `C` must not match a drive-letter path. `C:/a.go` is split into workspace `C` and an empty relative directory. `goPackageFiles` keys that directory as `C:`. A real workspace named `C` with a root file `C:main.go` uses the same key (`separator === -1` branch at `:971-973`). Those files become one free-call candidate set, so a unique name can emit a `CALLS` edge across the drive path and workspace `C`.

Ordinary identities `workspace:relative` are keyed correctly and are what the indexer persists. The collision shows up when a raw drive path is analyzed in the same session as workspace `C`, which is the case the drive-letter rule and the existing surface tests exist for. Deeper drive paths (`C:/repo/a.go` → key `C:/repo`) do not share a bucket with `C:repo/...`.

**Fix on the implementation side:** derive the directory with `splitWorkspaceIdentity` / `goPackageSurface`, and do not treat a drive-letter path as workspace `C`. The deltas do not ask for drive-letter parsing.

## Not findings

- Dual emission (free `CALLS` in `buildRelations`, member `CALLS` in `resolveDependencyFacts`) matches the language-adapter delta and symbol-model's rule that both fact paths may persist `CALLS` when the target is proven. Ambiguous and missing free names emit nothing.
- Labeling every selector call as `CallForm.Member`, including `pkg.Name()`, is a change-spec wording tension. Against symbol-model it fail-closes unless the qualifier resolves to a typed owner, so it is not a second guessed-edge finding here.
- Cross-file methods whose receiver type is declared in another file do not get `parentId` (`collectTypeInfo` only sees the current file). The shared path then emits no member edge. That is fail-closed, which symbol-model requires when the owner is not proven.
- `docs/code-graph/language-adapters.md` staying unchanged is consistent with `default:_global/docs`. No doc task follows from that spec.

## Counts

|                                                         |                                                                              |
| ------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Specs audited                                           | 7                                                                            |
| Findings                                                | 2                                                                            |
| Medium                                                  | 1 (F1, `code-graph:symbol-model`)                                            |
| Low                                                     | 1 (F2, `code-graph:workspace-integration`)                                   |
| Pass (architecture, conventions, eslint, testing, docs) | 5 specs, no discrepancy                                                      |
| Deltas contradicting these specs                        | 0. Both findings are implementation behavior beyond what the deltas require. |
