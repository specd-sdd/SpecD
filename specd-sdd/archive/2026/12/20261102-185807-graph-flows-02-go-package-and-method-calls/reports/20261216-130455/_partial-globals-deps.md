# Globals and dependencies audit

Change `graph-flows-02-go-package-and-method-calls`. Scope is only:

- `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`

`docs/code-graph/language-adapters.md` is unchanged. No public-docs note about dual `CALLS` emitters is required.

## Per spec

### code-graph:symbol-model

Requirements touched:

- **Scoped binding relation output** — fail. Qualified `CALLS` / `CONSTRUCTS` / `USES_TYPE` / `RETURNS` comply. One other writer in this file still persists a symbol-to-symbol edge with identical ids.
- **Qualified reference facts** — pass. Facts stay syntax-only. A relation is emitted only after `qualifiedTargets` resolution, and a missing target emits nothing.

The qualified writer drops a fact before it chooses a relation type when `fact.sourceSymbolId` equals the resolved target (`go-language-adapter.ts:1911`). That covers `CALLS`, `CONSTRUCTS`, `USES_TYPE`, and `RETURNS` (`go-language-adapter.ts:1912-1923`). Package free calls in the same function already skip `calleeId === call.callerSymbolId` (`go-language-adapter.ts:1874`). `DEFINES` uses the file path as source and a symbol id as target.

The new test (`go-language-adapter.spec.ts:1019-1059`) builds `package auth` / `func NewUser() { auth.NewUser() }`, checks the qualified call fact's `sourceSymbolId` is `NewUser`'s id, injects that same id as the resolved target, and expects no `CALLS` whose source and target are both that id.

`createRelation` does not drop equal endpoints. `InMemoryIndexSession.addRelations` does not either. The shared `addDependency` choke point (`scoped-binding-environment.ts`) is outside this change and does not see relations this adapter pushes from `buildRelations`. This change was not required to add a single persistence choke point.

Out of scope: member `CALLS` still go through shared `resolveDependencyFacts`, which already returns before recording `sourceSymbolId === targetSymbolId`. Other language adapters are outside these files.

Findings:

- **GD-001** — medium — `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:1812` (same gap at `:1631`). Spec: scoped binding relation output says symbol-to-symbol dependency relations whose source and target symbol ids are identical must not be persisted. Code: an interface whose embed name is its own declared name resolves through `typeByName` to itself. `buildRelations` then `createRelation`s `EXTENDS` with `source: info.symbolId` and `target: target.symbolId` and no equality check (`:1806-1818`). `buildReferenceFacts` pushes an `extends` hierarchy descriptor with the same pair (`:1628-1636`). `IMPLEMENTS` is not the same gap: struct and interface ids differ by kind.

### code-graph:workspace-integration

Requirements touched:

- **Drive letters are not workspace names** — pass. Package file grouping still refuses a drive-letter path. `goPackageFiles` skips any path for which `splitWorkspaceIdentity` returns null (`go-language-adapter.ts:968-970`). That helper returns null for `^[A-Za-z]:(?:[/\\]|$)`. `goPackageFreeCallTargets` returns before using a workspace name when the file under analysis is a drive-letter path (`:1025-1027`). This edit does not parse the character before `:` as a workspace name.
- **SymbolNode ID includes workspace** — pass. The new test uses workspace-prefixed ids (`ws:auth.go`). No new id formula.
- **Cross-workspace import resolution** — pass. Qualified targets still come from `resolvePackageExport` (`targetSymbolId` is the primary declaration id). The new guard only drops the emission when that id equals the source symbol id. It does not resolve by global same-name match.

Findings: none.

### default:\_global/architecture

Requirements touched:

- **Layered structure / infrastructure must not import composition** — pass. The edited adapter stays under `infrastructure/tree-sitter/` and imports domain value objects, domain services, `node:path`, and the parser. No `composition/` import.
- **No circular workspace dependencies** — pass. No package manifest change.
- **Delivery adapters contain no business logic** — pass. The edit is inside `@specd/code-graph`, not `@specd/cli`, `@specd/mcp`, or a plugin package. No public barrel or kernel factory change.

Findings: none.

### default:\_global/conventions

Requirements touched:

- **No `any`** — pass. The new guard is a string comparison. No new `any`.
- **Explicit return types on public functions** — pass. No new export. `appendQualifiedRelations` already returns `void`.
- **Named exports only** — pass. No default export added.
- **File naming** — pass. Both files stay `kebab-case.ts` / `.spec.ts` under the mirrored `test/` tree.
- **JSDoc on the edited method** — pass. `appendQualifiedRelations` documents that a fact whose source symbol id equals the resolved target is dropped (`:1891-1898`).

Findings: none.

### default:\_global/testing

Requirements touched:

- **Test runner, location, and suffix** — pass. The new case is in `test/infrastructure/tree-sitter/go-language-adapter.spec.ts`, Vitest `it`, mirroring `src/`.
- **Test naming** — pass. Description is `given a function that calls itself through a qualified selector, when qualified relations are built, then it emits no self CALLS` (`go-language-adapter.spec.ts:1019`).
- **No snapshot tests** — pass. Assertions are explicit `expect`s.
- **POSIX and Windows compatibility** — pass. The case uses in-memory graph identities (`ws:auth.go`). It does not build filesystem paths, assert `/tmp`, or spawn a shell.
- **Infrastructure temp-directory integration** — pass. This case does not open a filesystem. It does not add a temp directory that would need cleanup.

The case covers the `CALLS` self-edge the change adds. The same guard runs before `CONSTRUCTS`, `USES_TYPE`, and `RETURNS`, so those types are not a separate testing-convention miss.

Findings: none.

### default:\_global/eslint

Requirements touched:

- **No `any`, named exports, explicit return types, kebab-case filenames** — pass. Same evidence as conventions. No new source file.
- **JSDoc on functions and classes** — pass. The modified method keeps a description, `@param` tags, and a `void` return (no `@returns`). Test files are exempt.
- **Layer boundary enforcement** — pass. The infrastructure file does not import `composition/`.

Findings: none.

### default:\_global/docs

Requirements touched:

- **Documentation stays aligned with public contracts** — pass. No composition factory, CLI output, template token, or listing contract changed. `docs/code-graph/language-adapters.md` stays unchanged, which is the required outcome for this edit.
- **JSDoc on all symbols** — pass for the edited method (see conventions).
- **ADR creation** — pass. Dropping a self-edge is an implementation of the existing symbol-model rule, not a new architectural decision.
- **User-guide / CLI / MCP / SDK docs** — pass. None of those surfaces change.

Findings: none.

## Totals

- Specs: **6 pass, 1 fail** (`code-graph:symbol-model`).
- Touched requirements: **21 pass, 1 fail** (scoped binding relation output).
- Findings: **GD-001** (medium) — `go-language-adapter.ts:1812` and `:1631` still emit a self-`EXTENDS` for an interface that embeds its own name. The qualified writer at `:1911` complies.
