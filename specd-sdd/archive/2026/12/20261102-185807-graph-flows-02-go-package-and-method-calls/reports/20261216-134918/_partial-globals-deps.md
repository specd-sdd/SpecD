# Globals and dependencies audit

Change `graph-flows-02-go-package-and-method-calls`. Scope is only:

- `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`

`docs/code-graph/language-adapters.md` is unchanged. No public-docs note is required.

## Per spec

### code-graph:symbol-model

Requirements touched:

- **Scoped binding relation output** — pass. Every symbol-to-symbol writer in this file drops or cannot form a relation whose source and target symbol ids are identical.
- **Qualified reference facts** — pass. Facts stay syntax-only. A relation is emitted only after `qualifiedTargets` resolution, and a missing target emits nothing.

Writers checked in `go-language-adapter.ts`:

- `DEFINES` (`:1782-1789`) uses the file path as source and a symbol id as target. The symbol id is `{filePath}:{kind}:{name}:{line}:{column}`, so the two ends are not the same symbol id.
- `EXTENDS` hierarchy descriptors (`buildReferenceFacts`, `:1628-1636`) push only when `parent.kind === SymbolKind.Interface` and `parent.symbolId !== child.symbolId` (`:1630`).
- `EXTENDS` relations (`buildRelations`, `:1806-1820`) `continue` when `target.symbolId === info.symbolId` (`:1809`) before `createRelation`.
- `IMPLEMENTS` descriptors (`:1642-1651`) and relations (`:1830-1856`) pair a `class` type info (`SymbolKind.Class`, including named non-struct types stored as `kind: 'class'`) with an `interface` type info. Symbol ids include kind (`computeSymbolId`), so those ends cannot be equal. No extra equality check is required for this writer to satisfy the rule.
- Free `CALLS` (`:1868-1885`) `continue` when `calleeId === call.callerSymbolId` (`:1875`).
- Qualified `CALLS` / `CONSTRUCTS` / `USES_TYPE` / `RETURNS` (`appendQualifiedRelations`, `:1908-1924`) `continue` when `fact.sourceSymbolId === target` (`:1912`) before choosing a relation type.

No other `createRelation` or hierarchy-descriptor writer in this file can emit equal source and target. `createRelation` itself does not drop equal endpoints; the guards are at these call sites. The shared `addDependency` choke point is outside this change.

The self-embed test (`go-language-adapter.spec.ts:428-469`) records `Reader` on `typeInfos.interfaceEmbeds`, expects no hierarchy `extends` fact with `childId === parentId`, and expects no `EXTENDS` relation whose source and target are both that interface id.

Out of scope: member `CALLS` still go through shared `resolveDependencyFacts`. Other language adapters are outside these files.

Findings: none.

### code-graph:workspace-integration

Requirements touched:

- **Drive letters are not workspace names** — pass. Package file grouping still refuses a drive-letter path. `goPackageFiles` skips any path for which `splitWorkspaceIdentity` returns null (`go-language-adapter.ts:968-970`). That helper returns null for `^[A-Za-z]:(?:[/\\]|$)`. `goPackageFreeCallTargets` returns before using a workspace name when the file under analysis is a drive-letter path (`:1025-1027`). This edit does not parse the character before `:` as a workspace name.
- **SymbolNode ID includes workspace** — pass. The self-embed test uses workspace-prefixed ids (`ws:main.go`). No new id formula.
- **Cross-workspace import resolution** — pass. Qualified targets still come from `resolvePackageExport` (`targetSymbolId` is the primary declaration id). The equality guard only drops the emission when that id equals the source symbol id. It does not resolve by global same-name match.

Findings: none.

### default:\_global/architecture

Requirements touched:

- **Layered structure / infrastructure must not import composition** — pass. The edited adapter stays under `infrastructure/tree-sitter/` and imports domain value objects, domain services, `node:path`, and the parser. No `composition/` import.
- **No circular workspace dependencies** — pass. No package manifest change.
- **Delivery adapters contain no business logic** — pass. The edit is inside `@specd/code-graph`, not `@specd/cli`, `@specd/mcp`, or a plugin package. No public barrel or kernel factory change.

Findings: none.

### default:\_global/conventions

Requirements touched:

- **No `any`** — pass. The new guards are string comparisons. No new `any`.
- **Explicit return types on public functions** — pass. No new export. `appendQualifiedRelations` and `buildReferenceFacts` already declare return types.
- **Named exports only** — pass. No default export added.
- **File naming** — pass. Both files stay `kebab-case.ts` / `.spec.ts` under the mirrored `test/` tree.
- **JSDoc on the edited methods** — pass. `appendQualifiedRelations` documents that a fact whose source symbol id equals the resolved target is dropped (`:1892-1899`). `buildReferenceFacts` keeps its method JSDoc (`:1526-1536`).

Findings: none.

### default:\_global/testing

Requirements touched:

- **Test runner, location, and suffix** — pass. The new case is in `test/infrastructure/tree-sitter/go-language-adapter.spec.ts`, Vitest `it`, mirroring `src/`.
- **Test naming** — pass. Description is `given an interface that embeds its own name, when hierarchy facts and relations are built, then it emits no self EXTENDS` (`go-language-adapter.spec.ts:428`).
- **No snapshot tests** — pass. Assertions are explicit `expect`s.
- **POSIX and Windows compatibility** — pass. The case uses in-memory graph identities (`ws:main.go`). It does not build filesystem paths, assert `/tmp`, or spawn a shell.
- **Infrastructure temp-directory integration** — pass. This case does not open a filesystem. It does not add a temp directory that would need cleanup.

Findings: none.

### default:\_global/eslint

Requirements touched:

- **No `any`, named exports, explicit return types, kebab-case filenames** — pass. Same evidence as conventions. No new source file.
- **JSDoc on functions and classes** — pass. The modified methods keep descriptions and `@param` tags. Test files are exempt.
- **Layer boundary enforcement** — pass. The infrastructure file does not import `composition/`.

Findings: none.

### default:\_global/docs

Requirements touched:

- **Documentation stays aligned with public contracts** — pass. No composition factory, CLI output, template token, or listing contract changed. `docs/code-graph/language-adapters.md` stays unchanged, which is the required outcome for this edit.
- **JSDoc on all symbols** — pass for the edited methods (see conventions).
- **ADR creation** — pass. Dropping a self-edge is an implementation of the existing symbol-model rule, not a new architectural decision.
- **User-guide / CLI / MCP / SDK docs** — pass. None of those surfaces change.

Findings: none.

## Totals

- Specs: **7 pass, 0 fail**.
- Touched requirements: **25 pass, 0 fail**.
- Findings: **none**. No remaining `createRelation` or hierarchy-descriptor writer in the Go adapter emits equal source and target symbol ids.
