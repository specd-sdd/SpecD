# Partial audit: global specs and config

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Change path: `specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit of project-wide globals and `core:config` against this change's current implementation surface.  
Neither spec nor code is treated as source of truth. Each discrepancy records both interpretations.

## Scope and evidence

Assigned specs:

- `default:_global/architecture`
- `default:_global/conventions`
- `default:_global/testing`
- `default:_global/docs`
- `default:_global/eslint`
- `default:_global/cross-platform`
- `default:_global/error-handling-conventions`
- `default:_global/logging`
- `default:_global/spec-layout`
- `default:_global/continuous-integration`
- `core:config`

Scoped files (current disk, uncommitted):

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts`
- `packages/code-graph/test/helpers/make-mock-spec-repository.ts`
- `docs/code-graph/index.md`
- `docs/code-graph/language-adapters.md`

Graph freshness:

- `node packages/cli/dist/index.js graph stats --format toon` reported `stale: false`, `state: current`, `lastIndexedRef: e66e68fb1`, `fingerprintMismatch: false`, `contentFresh: true`.
- Working tree is dirty. Graph workspace reasons still say `VCS_UNMODIFIED`. Current graph search line numbers match disk: `hydratePersistedFile` 278, `hierarchyClauseMetadata` 2735, `resolveWrittenType` 2812, `extractNamespaceUse` 3643, `registerAnalysis` 364, `findSymbolByQualifiedName` 641.
- Coverage warning: `file-too-large` count 3. Indexed languages: javascript, typescript. PHP sources are not graph-indexed; PHP behaviour was checked through the TypeScript adapter, tests, and docs.

CLI loads:

- `specs show <id> --format text` succeeded for the ten live assigned specs, including `core:config`.
- `specs show default:_global/spec-layout --format text` failed: `Spec 'default:_global/spec-layout' not found`. `specs list` shows ten `default:_global/*` specs and no `spec-layout`. The live `specs/_global/` tree has no `spec-layout/` directory. Archive deltas exist under `specd-sdd/archive/2026/09/20260923-132206-retire-spec-layout/`.
- `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter --format text` loaded the merged change spec.

Graph anchors:

- `InMemoryIndexSession.hydratePersistedFile` at `in-memory-index-session.ts:278`
- `PhpLanguageAdapter.hierarchyClauseMetadata` at `php-language-adapter.ts:2735`
- `PhpLanguageAdapter.resolveWrittenType` at `php-language-adapter.ts:2812`
- `PhpLanguageAdapter.extractNamespaceUse` at `php-language-adapter.ts:3643`
- `graph impact --file code-graph:src/application/use-cases/in-memory-index-session.ts --direction dependencies` listed domain types and `in-memory-parser-resource-scope.ts`. Direct session imports are domain plus the same-folder parser scope. No `infrastructure/` import on the session file.
- `qualifiedNameSymbolMap` is a `Map<string, string>` keyed by `namespace + separator + simple name` with no workspace prefix (`in-memory-index-session.ts:154`, `:327`, `:470`).

Checks run:

- ESLint on the seven TypeScript surface files, including `make-mock-spec-repository.ts`: exit 0, no diagnostics.
- Vitest on the four scoped test files: 4 files, 216 tests passed (macOS host only). Previous globals audit at `20261221-204048` recorded 215.
- `@specd/code-graph` `tsconfig.json` extends `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.
- `.github/workflows/ci.yml` still matrices macos/ubuntu/windows and runs `pnpm build`, `pnpm typecheck`, then `pnpm test`. This change does not edit the workflow. Windows and Ubuntu were not run in this audit.
- `git diff` of the four test files and helper: every newly added `it(...)` title uses `given <state>, when <action>, then <outcome>`.

Re-evaluation versus the previous globals audit (`20261221-204048`):

- Leftover non-GWT titles remain in all four touched test files. Counts are unchanged except `php-language-adapter.spec.ts` now has 173 titles (was 172) after one added GWT test.
- Indexer tmpdir tests, `as unknown as` casts, Windows path literals, generic `Error` in `registerAnalysis`, `makeListResult` missing return type, and mock `/tmp` still apply to files this change touched.
- `make-mock-spec-repository.ts` is now in the assigned file list. The rewrite introduced `configPath: '/tmp'`. `makeListResult` still has no return type; that omission predates this change (`HEAD` already exported it without a return annotation).
- Namespace-less hydration docs remain present and accurate.
- Latest `docs/code-graph/index.md` closing-sentence rewrite is **not** fully accurate: it now calls no-`use` qualified-name hierarchy edges "unique same-workspace resolution". Qualified-name lookup is identity lookup on a session-wide map, and the PHP adapter spec says an exact qualified-name match in any workspace is the target.

This is not a full-repo audit of every global requirement. Requirements that this change surface can violate are scored. Unrelated global requirements are marked not applicable.

---

# Partial audit: default:\_global/architecture

## Requirements Summary

- Packages with business logic keep `domain` / `application` / `infrastructure`. Inner layers never import outer layers.
- Domain stays free of I/O.
- Application talks to the outside world through ports and does not import infrastructure adapters.
- Infrastructure does not import composition.
- No new circular package dependencies.
- Session/run state stays on the indexing session. Use cases receive dependencies via constructor; no module-level singleton.
- Public barrels do not gain concrete adapter exports.

## Implementation Status

- PHP unqualified/global hierarchy fallback lives in `PhpLanguageAdapter` under `infrastructure/tree-sitter/`. Graph search places `resolveWrittenType` at line 2812.
- Hydration change lives in `InMemoryIndexSession.hydratePersistedFile` under `application/use-cases/`. The session file imports domain types and `InMemoryParserResourceScope` from the same application folder. No `infrastructure/` import.
- The adapter imports `IndexSession` from domain, not from application. The adapter file has no `application/` import.
- Hierarchy candidate groups are cached with `session.getAdapterState` / `session.setAdapterState`, not a module singleton.
- No `package.json` dependency change. Public `"."` / `"./internal"` exports are unchanged.
- Domain sources were not edited.

## Discrepancies

None introduced by this change against architecture layering.

Note (pre-existing spec drift, not introduced here): the architecture requirement text still says `@specd/core` is currently the only layered business package. `@specd/code-graph` already uses the same layers. This change stays inside that existing layout.

## Test Coverage

Layering is enforced by existing ESLint `no-restricted-imports`. Adapter tests and session tests exercise infrastructure and application separately. No new architecture-specific test is required.

## Missing Tests

None.

## Spec Dependency Chain

- Spec dependencies: none (global constraint spec).
- This change spec depends on `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, and `code-graph:graph-path-identity`. Those package specs inherit this global.

## Summary counts

- Requirements checked: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/conventions

## Requirements Summary

- Strict TypeScript; no unexplained `@ts-ignore` / `@ts-expect-error`.
- ESM only.
- Named exports only.
- Source files `kebab-case.ts`; tests `.spec.ts` under mirrored `test/`.
- No `any`.
- Explicit return types on exported functions and class methods.
- Domain/application errors extend `SpecdError`.
- Private backing fields use underscore prefix where they back getters.
- Immutability preference on domain values.

## Implementation Status

- Surface source files are kebab-case. Tests use `.spec.ts` under `test/` mirroring `src/`. Helper `make-mock-spec-repository.ts` is kebab-case under `test/helpers/`.
- No `export default`, no `: any` / `as any`, no `@ts-ignore` / `@ts-expect-error` in the two source files or the mock helper.
- New helpers and methods on the PHP adapter and `hydratePersistedFile` have explicit return types. `hydratePersistedFile` is a public method with `: void`.
- `PhpLanguageAdapter` and `InMemoryIndexSession` are named exports.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError`, which extends `SpecdError`.
- New candidate-group types use `readonly` maps and arrays.
- `makeMockSpecRepository` has an explicit return type. `makeListResult` does not.

## Discrepancies

1. **Application generic `Error` (pre-existing in a modified file).**  
   `InMemoryIndexSession.registerAnalysis` throws `new Error(...)` when the file was not registered first (`in-memory-index-session.ts:367`). JSDoc documents `@throws Error`.
   - If conventions/error-handling are right: application code must throw a `SpecdError` subclass with a machine-readable code.
   - If the code is right: this is an unexpected programmer-contract failure, which error-handling allows to remain a generic `Error`.  
     The change did not introduce this throw. It remains in a file this change edits.

2. **Exported test helper without explicit return type.**  
   `makeListResult` is exported from `make-mock-spec-repository.ts:34` with no return type annotation. The new PHP indexer test calls `makeMockSpecRepository()`. Conventions require explicit return types on exported functions. ESLint on the assigned TypeScript files, including this helper, exited 0 because `eslint.config.js` turns `@typescript-eslint/explicit-module-boundary-types` off for `packages/*/test/**/*.ts`. Tests are not exempt from the conventions return-type rule; ESLint exempts tests from that lint rule and from JSDoc.
   - If conventions are right: add a return type.
   - If lint is the enforcement source: current CI would not catch it.

## Test Coverage

Conventions are mostly lint/typecheck enforced. No dedicated conventions test is required.

## Missing Tests

None.

## Spec Dependency Chain

- Spec dependencies: none as a global constraint; conventions also points at `default:_global/error-handling-conventions`.
- Error-type findings are shared with that dependency.

## Summary counts

- Requirements checked: 9
- Implemented: 7
- Partial: 2
- Missing: 0
- Discrepancies: 2
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/testing

## Requirements Summary

- Vitest; tests in `test/` with `.spec.ts`.
- Application/domain unit tests mock ports and do not touch the filesystem.
- Port mocks implement the port fully; unused methods throw `new Error('not implemented')`. No `as unknown as Port`.
- Infrastructure integration tests use `os.tmpdir()` plus a unique subfolder and clean up after each test.
- POSIX and Windows path rules: `node:path`; no hardcoded `/tmp` assertions; Windows path rules go through `path.win32` on non-Windows hosts.
- Behaviour tests use `given <state>, when <action>, then <outcome>`.
- No snapshot tests.
- Tests must also verify production cross-platform rules.

## Implementation Status

- All four scoped test files import Vitest and live under `test/` with `.spec.ts`.
- No `toMatchSnapshot` / `toMatchInlineSnapshot` in the scoped tests.
- **New tests added by this change all use given/when/then.** Current title counts with a complete given/when/then sentence (case-insensitive):

  | File                                   | Total `it` | Complete GWT | Leftover |
  | -------------------------------------- | ---------: | -----------: | -------: |
  | `php-language-adapter.spec.ts`         |        173 |           35 |      138 |
  | `in-memory-index-session.spec.ts`      |          4 |            1 |        3 |
  | `index-code-graph.spec.ts`             |          3 |            1 |        2 |
  | `index-code-graph-incremental.spec.ts` |         12 |            3 |        9 |

  Adapter complete-GWT titles are 32 change-introduced hierarchy tests, one pre-existing `given php adapter, when asked for manifests, then returns composer.json`, and three pre-existing `Given ..., When ..., Then ...` titles. Strict lowercase `given/when/then` on the adapter file is 32. Session leftover titles remain `Hydrated files fill the qualified-name lookup`, `Production importers never resolve to a test symbol`, and `A test importer resolves to a test helper, and production wins duplicates`.

- Indexer and incremental tests create temp dirs with `mkdtempSync(join(tmpdir(), ...))` and remove them in `afterEach`. Composer/PSR-4 adapter tests that create temp dirs also clean up.
- Require/include adapter tests call `join(tmpdir(), ...)` only to build path strings; they do not create those directories.
- New PHP indexer test uses `makeMockSpecRepository()`. `MockSpecRepository` extends `SpecRepository` and implements every abstract `SpecRepository` method. Unused writes throw `notImplemented`, which throws `new Error(...)`, matching the testing spec's mock rule.
- New PHP indexer test reads `EXTENDS` through `store.getExtendedTargets` and `OVERRIDES` through `store.getOverriddenTargets`.
- New PHP hierarchy tests do not assert hardcoded POSIX `/tmp` paths.
- Scoped Vitest run passed on macOS: 216 tests.

## Discrepancies

1. **Leftover non-GWT titles remain in touched files. New tests comply.**  
   Leftovers remain: 138 in `php-language-adapter.spec.ts`, 3 in `in-memory-index-session.spec.ts`, 2 in `index-code-graph.spec.ts`, 9 in `index-code-graph-incremental.spec.ts`. Adapter leftovers include `reports supported languages`, `Scenario: ...` titles, and other non-GWT sentences. Incremental leftovers include `removes an indexed file when it grows past the limit` and several `Given ...` titles that omit `when`/`then`.
   - If testing spec is right: remaining titles in these files should be renamed.
   - If current titles are accepted: the spec's "follow the pattern" rule is treated as advisory for older tests.  
     Change-introduced tests comply. The files as a whole do not.

2. **Application indexer tests touch the real filesystem.**  
   `index-code-graph.spec.ts` and `index-code-graph-incremental.spec.ts` write PHP fixtures under `os.tmpdir()` and run `IndexCodeGraph`. Testing spec: unit tests for domain and application layers must not touch the filesystem; filesystem belongs in infrastructure integration tests.
   - If testing spec is right: these are application-layer tests using real FS.
   - If the code is right: indexer tests are treated as integration tests because indexing is I/O. The spec does not grant that exception for application use cases.  
     The change added another tmpdir indexer test and two incremental PHP hydration tests in this pattern.

3. **Partial / internal casts in scoped tests.**
   - `index-code-graph.spec.ts:185` reads `(store as unknown as { relations: readonly Relation[] }).relations`. The new PHP fallback test in the same file uses `store.getExtendedTargets` / `getOverriddenTargets` instead.
   - `php-language-adapter.spec.ts:72` casts `baseAdapter as unknown as TestAdapter` to reach helper methods that are not on `LanguageAdapter`.
   - `php-language-adapter.spec.ts:4928`, `:5005`, `:5117` cast `parserState as unknown as { ... }`. Line numbers moved since the previous audit (`4829`, `:4906`, `:5018`).  
     Testing spec forbids `as unknown as Port`. The store cast is an internal-field cast, not a port mock. The adapter cast is a test-only widening of the adapter under test.
   - If testing spec is applied strictly to any `as unknown as` widening: these are violations.
   - If the rule is limited to port mocks: the store cast is still a leak of store internals; the adapter cast is a pre-existing helper pattern.

4. **Hardcoded Windows path literals in adapter tests.**  
   `php-language-adapter.spec.ts:1873-1887` feeds `C:\\Users\\...` and `\\\\server\\share\\...` strings to the adapter on any host. Testing spec: a unit test that exercises Windows drive-letter or backslash rules on a non-Windows host MUST route those inputs through `path.win32` (or an equivalent `node:path` mock). These tests pre-exist in a file this change edits. The change-introduced hierarchy tests do not add new hardcoded Windows paths. No `path.win32` usage exists in this test file.

5. **Mock helper uses hardcoded POSIX `/tmp` and type assertions.**  
   `MockSpecRepository` constructs with `configPath: '/tmp'` (`make-mock-spec-repository.ts:69`). `artifact` returns `{ content: '# Spec Content' } as SpecArtifact`. Testing spec forbids depending on hardcoded `/tmp`. The mock does not write to `/tmp`; the string is a constructor argument. This change rewrote the helper and introduced that `/tmp` constructor argument. The new indexer PHP test uses this helper.
   - If testing/cross-platform path rules apply to any `/tmp` literal in tests: this is a violation.
   - If the rule applies only to paths the test actually touches: the mock never opens that path.

## Test Coverage

Change-introduced behaviour is covered by given/when/then tests, including unresolved simple/grouped `use` suppression, `use function` / `use const` non-occupancy, workspace isolation, test-category exclusion, compact-session resolution steps, hydrated parents, and incremental namespace-less parent hydration. Scoped Vitest run passed on macOS (216 tests).

## Missing Tests

None for the change-introduced hierarchy behaviour against this global. Naming and isolation gaps remain in the same files and are scored as discrepancies, not missing tests.

## Spec Dependency Chain

- Depends on `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`.
- Continuous-integration depends on this spec.

## Summary counts

- Requirements checked: 9
- Implemented: 4
- Partial: 5
- Missing: 0
- Discrepancies: 5
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/docs

## Requirements Summary

- Package-reference docs live under `docs/code-graph/`.
- `docs/code-graph/index.md` keeps the hosts-start-at-SDK callout.
- Hand-written `docs/code-graph/` documents carry `title`, `description`, and positive integer `sidebar_position`.
- Developer-internal graph mechanics stay out of `docs/guide/`.
- JSDoc on functions, methods, classes, type aliases, and interfaces in source (requirement text). Verify scenarios disagree: exported missing JSDoc is a lint error; internal helper without JSDoc must not be a lint error.
- Documentation stays aligned when public contracts change. The named alignment requirement is about template variables and listing/summary shapes; package-reference accuracy is still required by the documentation purpose.

## Implementation Status

- Both scoped docs have frontmatter with non-empty `title`, non-empty `description`, and positive integer `sidebar_position` (`index.md`: 1; `language-adapters.md`: 4).
- `docs/code-graph/index.md` keeps the SDK host callout.
- `language-adapters.md` names PHP unqualified and `\Parent` same-workspace hierarchy fallback, states that the fallback is not import provenance, and links to imported hierarchy evidence. That sentence is about the unqualified fallback and remains accurate.
- `index.md` "Imported hierarchy evidence" still states that unqualified fallback runs only when there is no matching class-like `use`, including simple, qualified, aliased, and grouped forms; an unresolved matching class-like `use` emits no fallback; `use function` / `use const` do not occupy that step; `\Parent` does not consult a `use` alias of the short name; `Other\Base` and `\A\Base` stay on the qualified-name path.
- Latest closing-sentence rewrite (`index.md:409-413`):
  - "A qualified-name hierarchy hit with no matching class-like `use` is unique identity resolution." This matches the change spec's qualified-name identity path and `resolveWrittenType` returning `qualifiedId` from `session.findSymbolByQualifiedName`.
  - "Import provenance kind `import` is written only when a matching class-like `use` resolved to that hierarchy target." This matches `hierarchyClauseMetadata`.
  - "Fallback edges and no-`use` qualified-name edges are unique same-workspace resolution and are not import provenance." Fallback edges are same-workspace. No-`use` qualified-name edges are not documented by the change spec as same-workspace. `findSymbolByQualifiedName` looks up a session-wide map keyed only by qualified name. The PHP adapter spec says a qualified name is the language's symbol identity, so an exact match in any workspace is the target. Adapter tests for `Other\Base` and `\A\Base` stay inside one `ws:` workspace and do not prove same-workspace restriction.
  - "A resolved matching class-like `use` still writes import provenance." This matches the imported-id branch.
- Hydration leftover remains resolved. `index.md` lines 339-340 still say: "Hydration also stores compact analysis even when the persisted file has no namespace, so language and symbols remain available for Pass 2." That matches `hydratePersistedFile` and the session/incremental tests.
- `docs/guide/` was not edited.
- JSDoc on the methods named for this audit:
  - `resolveWrittenType` (2812): description, `@param` for all five parameters, `@returns`.
  - `hierarchyClauseMetadata` (2735): description, `@param` for `input` and nested fields, `@returns`.
  - `extractNamespaceUse` (3643): description, `@param` for both parameters; `@returns` omitted because the method is `void`.
  - `hydratePersistedFile` (278): description covering namespace-less compact analysis and the qualified-name map rule; `@param` for `file`, nested file fields, and `symbols`; `@returns` omitted because the method is `void`.
- New adapter helpers (`isPhpLeadingBackslashSimpleName`, `phpLeadingBackslashSimpleName`, `isPhpClassLikeKind`, `isPhpFunctionOrConstUse`, `collectPhpClassLikeUseClauses`, `phpNamespaceUseGroupPrefix`, `parsePhpClassLikeUseClause`, `phpClassLikeUseSpecifier`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`) have JSDoc. ESLint on source files exited 0.

## Discrepancies

1. **Docs closing sentence claims no-`use` qualified-name hierarchy is same-workspace (change-surface, after latest rewrite).**  
   `docs/code-graph/index.md:411-412` says fallback edges **and** no-`use` qualified-name edges are unique same-workspace resolution.  
   Evidence against that claim:
   - `resolveWrittenType` sends names containing `\` to `context.session.findSymbolByQualifiedName(qualified)` with no workspace filter (`php-language-adapter.ts:2895-2916`).
   - `qualifiedNameSymbolMap` keys are `App\Demo\Parent`-style names, not workspace-prefixed identities (`in-memory-index-session.ts:470`, `:651`).
   - Change spec: unqualified fallback is same-workspace; a qualified name is language identity and an exact match in any workspace is the target; `Other\Base` and `\A\Base` stay on the qualified-name path.
   - `language-adapters.md:318` correctly limits "same-workspace" to the unqualified/`\Parent` fallback.
   - If docs global is right: the closing sentence must stop calling qualified-name hits same-workspace, and should keep the earlier accurate claim that those hits are identity resolution without import provenance.
   - If the rewrite is right: qualified-name hierarchy would have to be workspace-scoped, which current session lookup and the PHP adapter spec do not do.

2. **Docs JSDoc requirement vs docs verify scenarios (global-internal).**  
   Requirement text: all functions/methods/classes/types/interfaces need JSDoc. Verify: internal helper without JSDoc must not be a lint error. ESLint global requires JSDoc on internal helpers. Surface source currently has JSDoc on the inspected helpers, so this change is not blocked by the contradiction. The globals still disagree with each other.

Hydration docs remain aligned. Frontmatter and the SDK host callout remain valid.

## Test Coverage

Docs accuracy is not a Vitest concern. Adapter tests cover unqualified fallback, `\A\Base` without import provenance, and `Other\Base` staying on the qualified path inside one workspace. No scoped test asserts that a no-`use` qualified-name hierarchy edge is same-workspace, which matches the code: that restriction is not implemented.

## Missing Tests

None required by this global. The inaccurate closing sentence is a docs discrepancy, not a missing test.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- JSDoc overlap with `default:_global/eslint`.

## Summary counts

- Requirements checked: 6
- Implemented: 4
- Partial: 2
- Missing: 0
- Discrepancies: 2 (1 change-surface docs accuracy; 1 global-internal JSDoc contradiction)
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/eslint

## Requirements Summary

- No `any`; named exports; explicit return types on public API; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces in source, including `@param`, `@returns`, `@throws`.
- Layer boundary `no-restricted-imports`.
- Test files exempt from JSDoc.

## Implementation Status

- ESLint on all seven TypeScript surface files, including the mock helper, exited 0.
- New adapter helpers and the four named methods have JSDoc as described under docs.
- `PhpHierarchySurface` and `PhpHierarchyCandidateGroups` have one-line JSDoc descriptions.
- `hydratePersistedFile` JSDoc states that compact analysis is always stored and that simple names such as `Parent` are never inserted into the qualified-name map.
- No default exports in surface source. No `any`. Filenames are kebab-case.
- Session and adapter files respect layer imports.

## Discrepancies

None that ESLint currently reports. Conventions still flags `makeListResult` missing return type; lint of test helpers does not enforce `@typescript-eslint/explicit-module-boundary-types`.

`registerAnalysis` documents `@throws Error`, which satisfies the JSDoc `@throws` presence rule while remaining a conventions/error-handling question.

## Test Coverage

ESLint itself is the enforcement. No dedicated ESLint unit test is required on this surface.

## Missing Tests

None.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- Overlaps docs JSDoc requirement and architecture layer rules.

## Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/error-handling-conventions

## Requirements Summary

- User-facing errors follow the Specd Error Contract (`specd: true`, `code`, message).
- Packages depending on `@specd/core` extend `SpecdError`; code-graph has `SpecdCodeGraphError`.
- Codes are `UPPER_SNAKE_CASE`.
- Messages are actionable.
- Error classes have JSDoc; use cases document `@throws`.
- Expected domain/application failures must not use generic `Error`. System/unexpected bugs may.

## Implementation Status

- This change adds no new error class.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError` with code `DUPLICATE_DECLARATION_MAPPING`.
- PHP hierarchy fallback emits no edge rather than throwing when candidates are missing or ambiguous.
- Mock unused methods throw generic `Error('not implemented: ...')`, which testing spec requires and error-handling classifies as test/system-style failures rather than user-facing domain errors.

## Discrepancies

1. **`registerAnalysis` throws generic `Error`.** Same evidence as conventions finding 1.
   - If error-handling is right and this is an expected caller mistake: it should be a typed code-graph error.
   - If this is an unexpected internal contract break: generic `Error` is allowed.

2. **Testing vs error-handling on mock throws.** Testing requires unused mock methods to throw `new Error('not implemented')`. Error-handling says domain logic must not use generic `Error` for expected failures. The mock is test code, not domain logic. No change-spec contradiction. This is a global-internal note, not a change-surface failure.

## Test Coverage

No new error class to test. Existing session tests cover registration flow. No new error-handling test is required.

## Missing Tests

None.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.

## Summary counts

- Requirements checked: 7
- Implemented: 6
- Partial: 1
- Missing: 0
- Discrepancies: 1
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/cross-platform

## Requirements Summary

- Production code portable on macOS, Linux, and Windows.
- Filesystem paths use `node:path`. Persisted/logical identifiers use `/`.
- No hardcoded `/tmp` in production.
- Line endings, process spawn, permissions, locking as applicable.
- Tests and CI enforce these rules; production rules themselves live here.

## Implementation Status

- PHP adapter imports `node:path`. Relative import resolution converts through `toPortableGraphPath` and splits/joins logical `/` identifiers, which this spec allows for persisted/logical paths.
- CodeIgniter candidate strings use `/` as logical relative graph paths, then prefix workspace identity. Those strings are graph identities, not host filesystem paths.
- Hierarchy lookup uses workspace identity and simple names, not host path concatenation. Leading-backslash PHP names are language syntax, not host paths.
- Session hydration stores the persisted path strings it is given; it does not build host paths.
- Production surface files do not hardcode `/tmp`.
- `splitWorkspaceIdentity` is the existing helper used to read the caller workspace. New hierarchy code does not parse drive letters as workspace names.
- `extractNamespaceUse` splits PHP `use` specifiers on `\`, which is PHP language syntax.

## Discrepancies

None in production surface code. Test-side Windows literals and `/tmp` mock config are scored under testing.

## Test Coverage

Existing adapter tests cover Windows drive-letter and UNC require/include paths. New hierarchy tests use workspace-prefixed logical identities (`ws:src/Parent.php`, `ws-a:...`, `ws-b:...`). Indexer tests build host paths with `node:path` `join`. This macOS run passed. Windows CI was not executed here.

## Missing Tests

None required by this global for the new hierarchy lookup, which does not construct host filesystem paths.

## Spec Dependency Chain

- Spec dependencies: none (global constraint spec).
- Testing and continuous-integration depend on this spec for enforcement.

## Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/logging

## Requirements Summary

- Logging interface is console-compatible; `log()` aliases `info()`; fatal/trace mapping; level semantics.
- Production code avoids direct `console` logging in favour of the project abstraction.

## Implementation Status

- No `console.log/warn/error/debug/info` in the two source files.
- This change does not add logging.

## Discrepancies

None.

## Test Coverage

No new logging behaviour to test.

## Missing Tests

None.

## Spec Dependency Chain

- Spec dependencies: none (global constraint spec).

## Summary counts

- Requirements checked: 5
- Implemented: 1 (console policy on the surface)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 4 (no new logging interface)

---

# Partial audit: default:\_global/spec-layout

## Requirements Summary

- Assigned as `default:_global/spec-layout`.
- `node packages/cli/dist/index.js specs show default:_global/spec-layout --format text` returned `Spec 'default:_global/spec-layout' not found`.
- Current `specs list` for workspace `default` contains architecture, commits, continuous-integration, conventions, cross-platform, docs, error-handling-conventions, eslint, logging, and testing. `spec-layout` is absent.
- Archive history includes `20260923-132206-retire-spec-layout`.

## Implementation Status

Not applicable. There is no live spec text to score against this change surface. This change does not add or edit spec files under `specs/`.

## Discrepancies

None against a live spec. The assigned ID is stale relative to the current catalog.

## Test Coverage

Not applicable.

## Missing Tests

None.

## Spec Dependency Chain

- Live spec dependencies: none, because the spec is not in the catalog.
- Historical retirement change: `20260923-132206-retire-spec-layout`.

## Summary counts

- Requirements checked: 0
- Implemented: 0
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: all (spec retired / not found)

---

# Partial audit: default:\_global/continuous-integration

## Requirements Summary

- `.github/workflows/ci.yml` tracked; same job on macOS, Ubuntu, Windows.
- pnpm 10.6.5, Node 22, frozen lockfile.
- `pnpm build`, `pnpm typecheck`, and `pnpm test` in that order.
- `@specd/code-graph` Vitest is included. Failures on one OS must be fixed, not skipped.

## Implementation Status

- This change does not modify `ci.yml`. The workflow still matrices three OSes and runs build, typecheck, then test.
- Scoped Vitest passed on the local macOS host. Windows and Ubuntu were not run here.
- Cross-platform test findings (hardcoded Windows strings) could surface as CI risk, but current tests passed locally.

## Discrepancies

None in the workflow. CI enforcement of the new tests on Windows remains unverified in this audit.

## Test Coverage

CI is the gate. Local scoped Vitest passed. Full `pnpm test` and the Windows/Ubuntu matrix were not run.

## Missing Tests

None in the workflow definition. Cross-OS execution of the new tests is unverified here.

## Spec Dependency Chain

- Depends on `default:_global/testing` and `default:_global/cross-platform`.

## Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: core:config

## Requirements Summary

Included because `code-graph:workspace-integration` depends on `core:config`. `specs show core:config` exists and loaded. Relevant slices for this change:

- Workspace names and reserved `root` / `default` names.
- Workspace-level and project-level `graph` configuration, including `testPaths`, `excludePaths`, `package`.
- Project-relative graph path semantics: graph paths and patterns are project-root-relative and use `/`.
- Categorization precedence: exclude, then ignore, then test, then source.
- Config file location, cascade, storage, plugins, and other unrelated keys are out of scope for this surface.

## Implementation Status

- This change does not edit `specd.yaml`, config loaders, or `core:config` itself.
- PHP hierarchy candidate grouping reads `session.getFileCategory(filePath)` and skips `'test'`. Category is assigned earlier by the indexer from config `testPaths` / `ignorePaths`. Adapter unit tests register category `'test'` directly on the session.
- Workspace isolation uses `splitWorkspaceIdentity` on graph identities such as `ws-a:src/Parent.php`. Workspace names come from configured workspaces via workspace-integration.
- Indexer PHP tests construct `IndexOptions` with a workspace `codeRoot` and `graphConfig: { includePaths: [], workspaces: new Map() }`. They do not load `specd.yaml`. Default test classification still applies inside the indexer.
- Graph identities in adapter tests use `/` separators, matching project-relative / workspace-relative identity rules.
- Composer `graph.package` is not changed by this hierarchy work.

## Discrepancies

None introduced by this change against `core:config`. The surface consumes already-resolved workspace identity and file category. It does not reinterpret config paths or invent workspace names.

## Test Coverage

- Adapter test: `given the only Parent is a test file, when a production child extends Parent, then no EXTENDS is emitted` covers category `'test'` on the session.
- Adapter tests cover workspace isolation for unqualified `Parent` and `\Parent`.
- Indexer and incremental tests index a workspace `codeRoot` with host paths from `node:path`. They do not assert `specd.yaml` `graph.testPaths` classification.

## Missing Tests

None required by `core:config` itself. Config loading and `testPaths` matching are owned by config/indexer specs, not by this PHP hierarchy surface. An indexer test that classifies a PHP parent through `graph.testPaths` would strengthen the chain from config to candidate exclusion, but the adapter already honours the category the session stores.

## Spec Dependency Chain

- `core:config` depends on `core:vcs-adapter-port`, `default:_global/architecture`, and `core:spec-id-format`.
- `code-graph:workspace-integration` depends on `core:config` for workspace `graph` fields.
- Change spec `code-graph:php-language-adapter` depends on `code-graph:workspace-integration`.

## Summary counts

- Requirements checked: 5 (workspaces, workspace graph config, project graph config, project-relative path semantics, categorization precedence)
- Implemented: 5
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: remaining config requirements (privacy, cascade, storage, plugins, approvals, and similar)

---

## Batch discrepancies

Neither spec nor code is source of truth. Interpretations are listed for each item. Identical leftover findings are listed once.

### D1 — Testing: leftover given/when/then titles in scoped files (medium)

- Testing spec requires behaviour-test titles `given/when/then`.
- Newly added tests in the four touched test files comply.
- Leftovers remain: 138 in `php-language-adapter.spec.ts`, 3 in `in-memory-index-session.spec.ts`, 2 in `index-code-graph.spec.ts`, 9 in `index-code-graph-incremental.spec.ts`.
- **If testing spec is right:** remaining titles should be renamed.
- **If older titles are accepted:** the spec is applied only to new tests.

### D2 — Testing: application indexer tests use real tmpdir filesystem (medium)

- Testing spec: application unit tests must not touch the filesystem.
- `index-code-graph.spec.ts` and `index-code-graph-incremental.spec.ts` write fixtures under `os.tmpdir()`.
- Change spec verify scenarios require full and incremental indexing of PHP workspaces, which currently implies filesystem fixtures.
- **If testing spec is right:** these indexer tests violate application-layer isolation.
- **If change spec / current tests are right:** indexer tests are integration tests despite living next to the application use case.
- **Change spec vs global:** change verify scenarios require indexing behaviour that the current tests implement with real files; testing global does not classify `IndexCodeGraph` tests as integration tests.

### D3 — Testing: `as unknown as` casts in scoped tests (medium)

- `index-code-graph.spec.ts:185` store-internal `relations` cast (pre-existing; new PHP test avoids it).
- `php-language-adapter.spec.ts:72` adapter widened with `as unknown as TestAdapter`.
- Parser-state casts at `php-language-adapter.spec.ts:4928`, `:5005`, `:5117`.
- **If testing spec is right:** replace with typed store APIs / public adapter surface.
- **If current tests are right:** the casts are test-only access to helpers and internals.

### D4 — Testing/cross-platform: Windows path literals without `path.win32` (medium)

- Adapter tests pass hardcoded `C:\` and UNC strings on any host.
- **If testing spec is right:** route through `path.win32`.
- **If tests are right:** the adapter's portable-path logic is the subject, and literal Windows strings are the fixture.

### D5 — Conventions/error-handling: generic `Error` in `registerAnalysis` (low, pre-existing)

- Application session throws `new Error` for unregistered file analysis.
- **If globals are right:** use a typed `SpecdCodeGraphError`.
- **If code is right:** this is an unexpected contract break allowed as generic `Error`.

### D6 — Conventions: `makeListResult` missing explicit return type (low)

- Exported helper used by the new PHP indexer test has no return annotation.
- ESLint does not flag it because test files disable `explicit-module-boundary-types`.
- **If conventions are right:** add a return type.
- **If lint is the enforcement source:** current CI would not catch it.

### D7 — Testing: mock `configPath: '/tmp'` and artifact assertions (low)

- Helper rewritten by this change uses `/tmp` as a constructor string and `as SpecArtifact`.
- The new PHP indexer test uses this helper.
- **If testing path rules apply to literals:** replace `/tmp` with a host temp path or a non-path token.
- **If only touched paths matter:** the mock never opens `/tmp`.

### D8 — Docs: closing sentence calls no-`use` qualified-name hierarchy same-workspace (medium, new)

- Latest `docs/code-graph/index.md` rewrite says fallback edges and no-`use` qualified-name edges are unique same-workspace resolution.
- Fallback is same-workspace. Qualified-name lookup is session-wide identity lookup. PHP adapter spec: exact qualified-name match in any workspace is the target.
- `language-adapters.md` still correctly limits same-workspace wording to the unqualified fallback.
- **If docs global is right:** rewrite the closing sentence so qualified-name hits stay identity resolution without import provenance, without calling them same-workspace.
- **If the rewrite is right:** session qualified-name lookup and the PHP adapter spec would need to become workspace-scoped.

### D9 — Global-internal contradictions (notes, not change-introduced)

- Architecture text says `@specd/core` is the only layered package; `code-graph` is layered.
- Docs JSDoc requirement vs docs verify scenario vs ESLint JSDoc-on-internals.
- Testing mock `new Error('not implemented')` vs error-handling SpecdError mandate.
- Assigned `default:_global/spec-layout` is not in the live catalog.

### Resolved or still resolved since earlier globals audits

- **Docs hydration leftover:** `docs/code-graph/index.md` still documents that hydration stores compact analysis even when the persisted file has no namespace.

### Change spec vs globals

| Topic                                  | Result                                                                                                                                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hexagonal layers                       | Change spec behaviour is implemented in infrastructure adapter + application session; no layer contradiction.                                                                                              |
| Testing given/when/then                | Change spec does not override testing titles; new tests follow testing spec. Leftover titles remain in the same files.                                                                                     |
| Testing FS isolation                   | Change verify scenarios require indexing/incremental PHP workspaces; testing global forbids application unit tests from touching FS. Tension, not an explicit change-spec override.                        |
| Docs accuracy                          | Frontmatter, host callout, unresolved-`use` paragraph, and namespace-less hydration sentence match. Latest closing sentence incorrectly groups no-`use` qualified-name edges with same-workspace fallback. |
| JSDoc                                  | `resolveWrittenType`, `hierarchyClauseMetadata`, `extractNamespaceUse`, and `hydratePersistedFile` have the required JSDoc.                                                                                |
| Cross-platform                         | Change spec portable hierarchy lookup does not contradict cross-platform rules.                                                                                                                            |
| core:config                            | Change consumes workspace identity and file category; it does not contradict config path or testPaths rules.                                                                                               |
| Error handling / logging / CI / ESLint | No change-spec requirement contradicts these globals.                                                                                                                                                      |
| spec-layout                            | Assigned spec is not live; no change-surface contradiction can be scored.                                                                                                                                  |

---

## Summary counts

| Spec                                        | Checked | Implemented | Partial | Missing |                             Discrepancies | Missing tests |                                     N/A |
| ------------------------------------------- | ------: | ----------: | ------: | ------: | ----------------------------------------: | ------------: | --------------------------------------: |
| default:\_global/architecture               |       7 |           7 |       0 |       0 |                                         0 |             0 |                                       0 |
| default:\_global/conventions                |       9 |           7 |       2 |       0 |                                         2 |             0 |                                       0 |
| default:\_global/testing                    |       9 |           4 |       5 |       0 |                                         5 |             0 |                                       0 |
| default:\_global/docs                       |       6 |           4 |       2 |       0 |                                         2 |             0 |                                       0 |
| default:\_global/eslint                     |       6 |           6 |       0 |       0 |                                         0 |             0 |                                       0 |
| default:\_global/error-handling-conventions |       7 |           6 |       1 |       0 |                                         1 |             0 |                                       0 |
| default:\_global/cross-platform             |       6 |           6 |       0 |       0 |                                         0 |             0 |                                       0 |
| default:\_global/logging                    |       5 |           1 |       0 |       0 |                                         0 |             0 |                                       4 |
| default:\_global/spec-layout                |       0 |           0 |       0 |       0 |                                         0 |             0 |                    all (spec not found) |
| default:\_global/continuous-integration     |       6 |           6 |       0 |       0 |                                         0 |             0 |                                       0 |
| core:config                                 |       5 |           5 |       0 |       0 |                                         0 |             0 | remaining unrelated config requirements |
| **Total**                                   |  **66** |      **52** |  **10** |   **0** | **8 unique change-surface / 10 per-spec** |         **0** |                                  **4+** |

Discrepancy tally:

- High: 0
- Medium: 5 (D1, D2, D3, D4, D8)
- Low: 3 (D5, D6, D7)
- Global-internal notes: 1 group (D9), plus the docs JSDoc contradiction counted under docs
- Unique change-surface discrepancies: 8 (D1–D8)
- Per-spec discrepancy field sum: 10, because D5 (`registerAnalysis` generic `Error`) is listed under both conventions and error-handling, and docs counts both the closing-sentence inaccuracy and the global-internal JSDoc contradiction
- Missing tests: 0
- Change spec vs global contradictions: 1 remaining tension (D2 testing FS isolation vs change verify indexing scenarios)
- Previous docs hydration leftover: still resolved
- New tests GWT: compliant. Leftover non-GWT titles: still present
- Previous leftovers re-checked: all still apply to files this change touched
- New since `20261221-204048`: D8 docs closing-sentence same-workspace claim

Evidence commands: graph stats/search/impact; `specs show` for assigned specs; change spec-preview; ESLint exit 0 on seven TypeScript files; Vitest 216 passed on macOS.
