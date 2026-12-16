# Partial audit — globals and direct dependencies

Change: `graph-flows-02-go-package-and-method-calls`
Scope: current source of the three touched implementation files, checked against the named specs. Change deltas are requirements, not implementation.
Graph index for `code-graph` was stale (`CONTENT_KNOWN_STALE`); findings are from the current files, not the index.

| Spec                               | Check                                                                                                                            | Verdict |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `code-graph:symbol-model`          | Unqualified free-call self `CALLS` dropped (`calleeId === callerSymbolId`)                                                       | PASS    |
| `code-graph:symbol-model`          | Member `CALLS` are not written by Go `buildRelations`; shared `addDependency` drops identical endpoints                          | PASS    |
| `code-graph:symbol-model`          | Every persisted dependency with identical source and target is dropped, including qualified `CALLS` / `CONSTRUCTS` / `USES_TYPE` | FAIL    |
| `code-graph:symbol-model`          | Qualified type spellings are not reduced to a simple name for bindings                                                           | PASS    |
| `code-graph:workspace-integration` | Drive-letter paths are not workspace names in the Go package-file index                                                          | PASS    |
| `code-graph:language-adapter`      | Free and member calls with no enclosing function/method caller produce no `CALLS`                                                | PASS    |
| `code-graph:language-adapter`      | Qualified-reference `sourceSymbolId` may be a package-level variable or constant                                                 | PASS    |
| `default:_global/architecture`     | Go adapter stays in infrastructure and imports domain only                                                                       | PASS    |
| `default:_global/conventions`      | No `any`, no default export, kebab-case source name, explicit returns on new functions                                           | PASS    |
| `default:_global/cross-platform`   | Host paths use `node:path`; graph identities are portable `/` after `toPortableGraphPath`; tests use `tmpdir` + `join`           | PASS    |
| `default:_global/testing`          | New behaviour tests use given/when/then titles                                                                                   | PASS    |
| `default:_global/testing`          | New index test is Vitest, `.spec.ts`, cleans `os.tmpdir()`, no snapshots                                                         | PASS    |
| `default:_global/docs`             | New functions `goPackageFiles`, `goPackageFreeCallTargets`, and `goNamedTypeName` have JSDoc with `@param` and `@returns`        | PASS    |
| `default:_global/docs`             | `docs/code-graph/language-adapters.md` does not mention dual emitters or `graph-flows-05`                                        | PASS    |
| `default:_global/eslint`           | Same JSDoc / `any` / filename / return-type rules on the touched adapter                                                         | PASS    |

## Discrepancies

### SYM-001

- **Severity:** low
- **Spec:** `code-graph:symbol-model` — scoped binding and call resolution must not persist a dependency whose source symbol id and target symbol id are identical (`spec.md`, dependency-relation rule immediately before owner-aware member resolution). Verify scenario: self-relation is not persisted for `CALLS`, `CONSTRUCTS`, or `USES_TYPE`.
- **Implementation:** `buildRelations` drops that edge for unqualified free calls (`go-language-adapter.ts` around the free-call loop: skip when `calleeId === call.callerSymbolId`). `appendQualifiedRelations` does not. It emits `CALLS`, `CONSTRUCTS`, `USES_TYPE`, or `RETURNS` whenever `fact.sourceSymbolId` and the resolved target are both defined. Nothing later in the graph store filters identical endpoints. Shared member resolution does drop them (`addDependency` in `scoped-binding-environment.ts`), and Go `buildRelations` does not emit member `CALLS` itself.
- **Reachable case:** a qualified call whose innermost containing declaration is the resolved export (a function calling itself through an import of its own package) is persisted as a self `CALLS`. The specified unqualified `func helper() { helper() }` case is dropped. A package-level variable source (`var current = auth.NewUser()`) is a different id from the imported target, so the new variable-source rule does not by itself create this edge.
- **Spec vs code:** the symbol-model rule is the one that matches blast-radius behaviour. The free-call change matches that rule. The qualified writer in the same file does not. The language-adapter delta does not waive identical endpoints for qualified facts; it only allows a package-level variable as `sourceSymbolId`.

## Evidence for passes

- **Qualified types.** `goNamedTypeName` returns undefined when the spelling contains `.` after one leading `*` strip. `findTypeIdentifiers` does not walk into `qualified_type`, so `emitUppercaseTypeIds` does not publish the last segment. Composite literals with `.` are not `CallForm.Constructor`. Unit test: `models.User` parameter and `models.User{}` publish neither a `User` binding nor an unqualified constructor. Index test: `u models.User` / `u.Save()` does not `CALLS` the only `User.Save`.
- **Drive letters.** `goPackageFiles` skips any path for which `splitWorkspaceIdentity` returns null. That helper returns null for `^[A-Za-z]:(?:[/\\]|$)` (`C:`, `C:/...`, `C:\...`). Omitted paths are not inserted under any directory key, including workspace `C`. `C:helper.go` remains workspace `C` plus `helper.go` and is not treated as a drive path. Tests cover both directions (drive-letter file vs workspace `C`) and package surfaces `C:/repo/src` and drive-root `C:` (not workspace name `C`).
- **Caller rule.** Free and member facts take their caller from `GO_CALLABLE_KINDS` (`Function`, `Method` only). Free calls with `callerSymbolId === undefined` are skipped in `buildRelations`. Member facts are not turned into `CALLS` there; the shared path skips a missing source symbol. Qualified facts use `GO_TYPE_CONTAINER_KINDS`, which includes `Variable`. `var` and `const` symbols use the spec node, so an initializer is inside the variable. Test: `var current = auth.NewUser()` and `var value = auth.User{}` use those variables as `sourceSymbolId` and as relation sources. A top-level unqualified free call still has no function caller, so it gets no `CALLS`.
- **Docs.** `docs/code-graph/language-adapters.md` Go selectors paragraph describes one qualified-reference path and a package-level variable source. It has no “dual emitter” wording and no `graph-flows-05`. Frontmatter has `title`, `description`, and `sidebar_position`.
- **Tests.** New adapter cases use `given …, when …, then …`. New index cases use `Given …, When …, Then …` (same three clauses; capitalisation matches other behaviour titles in the Go adapter spec). Index file uses `mkdtempSync(join(tmpdir(), …))` and `rmSync` in `afterEach`.

## Summary

|          |         |
| -------- | ------: |
| Checks   |      15 |
| PASS     |      14 |
| FAIL     |       1 |
| FAIL ids | SYM-001 |
