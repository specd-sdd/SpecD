# Partial audit: global specs

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Change path: `specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit of project-wide globals against this change's implementation surface.  
Neither spec nor code is treated as source of truth. Each discrepancy records both interpretations.

## Graph freshness

- `node packages/cli/dist/index.js graph stats --format toon` at audit start and again after searches reported `stale: false`, `state: current`, `lastIndexedRef: e66e68fb1`, `fingerprintMismatch: false`, `contentFresh: true`.
- `project status --graph` earlier in the same session also reported graph `stale: false`, while one status snapshot listed `fingerprintMismatch: true`. Later `graph stats` reported `fingerprintMismatch: false`.
- Working tree is dirty: the nine implementation-surface files are modified and uncommitted. Graph workspace reasons still say `VCS_UNMODIFIED`. Graph search line numbers for `hydratePersistedFile` (278) and `lookupUniqueHierarchyCandidate` (2388) matched current disk, so navigation used graph first; current disk contents were then read because the change is uncommitted.
- Coverage warning: `file-too-large` count 3. Languages indexed: javascript, typescript. PHP sources are not graph-indexed; PHP behaviour was checked through the TypeScript adapter, tests, and docs.

CLI loads:

- `specs show` succeeded for all ten requested globals.
- `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter --format text` loaded the merged change spec and verify scenarios.

Scoped files (current disk):

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts`
- `packages/code-graph/test/helpers/make-mock-spec-repository.ts`
- `docs/code-graph/index.md`
- `docs/code-graph/language-adapters.md`

Graph anchors:

- `PhpLanguageAdapter` at `php-language-adapter.ts:1619`
- `getOrBuildHierarchyCandidateGroups` at 2332; `lookupUniqueHierarchyCandidate` at 2388; `resolveWrittenType` at 2708
- `InMemoryIndexSession.hydratePersistedFile` at `in-memory-index-session.ts:278`
- `SpecRepository` abstract class at `packages/core/src/application/ports/spec-repository.ts:103`

Checks run:

- ESLint on the seven TypeScript surface files: exit 0, no diagnostics.
- Vitest on the four scoped test files: 4 files, 208 tests passed (macOS host only).
- `@specd/code-graph` `tsconfig.json` extends `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.

This is not a full-repo audit of every global requirement. Requirements that this change surface can violate are scored. Unrelated global requirements are marked not applicable.

---

## Per-spec findings

### default:\_global/architecture

#### Requirements summary (scoped)

- Packages with business logic keep `domain` / `application` / `infrastructure`; inner layers never import outer layers.
- Domain stays free of I/O.
- Application talks to the outside world through ports and does not import infrastructure adapters.
- Infrastructure does not import composition.
- No new circular package dependencies.
- Session/run state stays on the indexing session; no module-level singleton for the new hierarchy cache.
- Public barrels do not gain concrete adapter exports.

#### Implementation status

- PHP unqualified/global hierarchy fallback lives in `PhpLanguageAdapter` under `infrastructure/tree-sitter/`. Graph search places `resolveWrittenType` at line 2708.
- Hydration change lives in `InMemoryIndexSession.hydratePersistedFile` under `application/use-cases/`. The session file imports domain types and `InMemoryParserResourceScope` from the same application folder. No `infrastructure/` import.
- The adapter imports `IndexSession` from domain, not from application.
- Hierarchy candidate groups are cached with `session.getAdapterState` / `session.setAdapterState`, not a module singleton.
- No `package.json` dependency change. Public `"."` / `"./internal"` exports are unchanged.
- Domain sources were not edited.

#### Discrepancies

None introduced by this change against architecture layering.

Note (pre-existing spec drift, not introduced here): the architecture requirement text still says `@specd/core` is currently the only layered business package. `@specd/code-graph` already uses the same layers. This change stays inside that existing layout.

#### Test coverage

Layering is enforced by existing ESLint `no-restricted-imports`. Adapter tests and session tests exercise infrastructure and application separately. No new architecture-specific test is required.

#### Counts

- Requirements checked: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

### default:\_global/conventions

#### Requirements summary (scoped)

- Strict TypeScript; no unexplained `@ts-ignore` / `@ts-expect-error`.
- ESM only.
- Named exports only.
- Source files `kebab-case.ts`; tests `.spec.ts` under mirrored `test/`.
- No `any`.
- Explicit return types on exported functions and class methods.
- Domain/application errors extend `SpecdError`.
- Private backing fields use underscore prefix where they back getters.
- Immutability preference on domain values.

#### Implementation status

- Surface source files are kebab-case. Tests use `.spec.ts` under `test/` mirroring `src/`. Helper `make-mock-spec-repository.ts` is a test helper, not a co-located source test.
- No `export default`, no `: any` / `as any`, no `@ts-ignore` / `@ts-expect-error` in the two source files.
- New helpers and methods on the PHP adapter and `hydratePersistedFile` have explicit return types.
- `PhpLanguageAdapter` and `InMemoryIndexSession` are named exports.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError`, which extends `SpecdError`.
- New candidate-group types use `readonly` maps and arrays.

#### Discrepancies

1. **Application generic `Error` (pre-existing in a modified file).**  
   `InMemoryIndexSession.registerAnalysis` throws `new Error(...)` when the file was not registered first (`in-memory-index-session.ts:367`). JSDoc documents `@throws Error`.
   - If conventions/error-handling are right: application code must throw a `SpecdError` subclass with a machine-readable code.
   - If the code is right: this is an unexpected programmer-contract failure, which error-handling allows to remain a generic `Error`.  
     The change did not introduce this throw. It remains in a file this change edits.

2. **Exported test helper without explicit return type.**  
   `makeListResult` is exported from `make-mock-spec-repository.ts:34` with no return type annotation. Conventions require explicit return types on exported functions. ESLint on this file exited 0, so current lint enforcement does not catch it. Tests are not exempt from the conventions return-type rule; ESLint exempts tests only from JSDoc.

#### Test coverage

Conventions are mostly lint/typecheck enforced. No dedicated conventions test is required.

#### Counts

- Requirements checked: 9
- Implemented: 7
- Partial: 2
- Missing: 0
- Discrepancies: 2
- Missing tests: 0

---

### default:\_global/testing

#### Requirements summary (scoped)

- Vitest; tests in `test/` with `.spec.ts`.
- Application/domain unit tests mock ports and do not touch the filesystem.
- Port mocks implement the port fully; unused methods throw `new Error('not implemented')`. No `as unknown as Port`.
- Infrastructure integration tests use `os.tmpdir()` plus a unique subfolder and clean up after each test.
- POSIX and Windows path rules: `node:path`; no hardcoded `/tmp` assertions; Windows path rules go through `path.win32` on non-Windows hosts.
- Behaviour tests use `given <state>, when <action>, then <outcome>`.
- No snapshot tests.

#### Implementation status

- All four scoped test files import Vitest and live under `test/` with `.spec.ts`.
- No `toMatchSnapshot` / `toMatchInlineSnapshot` in the scoped tests.
- Change-introduced PHP hierarchy tests, the session hydration test, the indexer PHP fallback test, and the incremental namespace-less parent test use given/when/then titles.
- Indexer and incremental tests create temp dirs with `mkdtempSync(join(tmpdir(), ...))` and remove them in `afterEach`. Composer/PSR-4 adapter tests that create temp dirs also clean up.
- Require/include adapter tests call `join(tmpdir(), ...)` only to build path strings; they do not create those directories.
- New PHP indexer test uses `makeMockSpecRepository()`. `MockSpecRepository` extends `SpecRepository` and implements every abstract `SpecRepository` method. Unused writes throw `notImplemented`, which throws `new Error(...)`, matching the testing spec's mock rule.
- New PHP hierarchy tests remap nothing through hardcoded POSIX `/tmp` assertions.

#### Discrepancies

1. **Most behaviour tests in the scoped files do not use given/when/then.**  
   `php-language-adapter.spec.ts` has 166 `it(` titles and 25 titles starting with `given`. Pre-existing titles such as `reports supported languages` remain. `in-memory-index-session.spec.ts` still has three non-conforming titles (`Hydrated files fill the qualified-name lookup`, `Production importers never resolve to a test symbol`, `A test importer resolves to a test helper, and production wins duplicates`). `index-code-graph.spec.ts` still has two pre-existing non-conforming titles. Incremental file mixes `Given`/`when`/`then` with titles such as `removes an indexed file when it grows past the limit`.
   - If testing spec is right: behaviour tests in these files should be renamed.
   - If current titles are accepted: the spec's "follow the pattern" rule is treated as advisory for older tests.  
     Change-introduced tests comply. The files as a whole do not.

2. **Application indexer tests touch the real filesystem.**  
   `index-code-graph.spec.ts` and `index-code-graph-incremental.spec.ts` write PHP fixtures under `os.tmpdir()` and run `IndexCodeGraph`. Testing spec: unit tests for domain and application layers must not touch the filesystem; filesystem belongs in infrastructure integration tests.
   - If testing spec is right: these are application-layer tests using real FS.
   - If the code is right: indexer tests are treated as integration tests because indexing is I/O. The spec does not grant that exception for application use cases.  
     The change added another tmpdir indexer test and an incremental PHP hydration test in this pattern.

3. **Partial / internal casts in scoped tests.**
   - `index-code-graph.spec.ts:185` reads `(store as unknown as { relations: readonly Relation[] }).relations`. The new PHP fallback test in the same file uses `store.getExtendedTargets` / `getOverriddenTargets` instead.
   - `php-language-adapter.spec.ts:72` casts `baseAdapter as unknown as TestAdapter` to reach helper methods that are not on `LanguageAdapter`.  
     Testing spec forbids `as unknown as Port`. The store cast is an internal-field cast, not a port mock. The adapter cast is a test-only widening of the adapter under test.
   - If testing spec is applied strictly to any `as unknown as` widening: both are violations.
   - If the rule is limited to port mocks: the store cast is still a leak of store internals; the adapter cast is a pre-existing helper pattern.

4. **Hardcoded Windows path literals in adapter tests.**  
   `php-language-adapter.spec.ts:1873-1887` feeds `C:\\Users\\...` and `\\\\server\\share\\...` strings to the adapter on any host. Testing spec: a unit test that exercises Windows drive-letter or backslash rules on a non-Windows host MUST route those inputs through `path.win32` (or an equivalent `node:path` mock). These tests pre-exist in a file this change edits. The change-introduced hierarchy tests do not add new hardcoded Windows paths.

5. **Mock helper uses hardcoded POSIX `/tmp` and type assertions.**  
   `MockSpecRepository` constructs with `configPath: '/tmp'` (`make-mock-spec-repository.ts:69`). `artifact` returns `{ content: '# Spec Content' } as SpecArtifact`. `readMetadataSnapshot` uses `metadata: meta as never`. Testing spec forbids depending on hardcoded `/tmp`. The mock does not write to `/tmp`; the string is a constructor argument.
   - If testing/cross-platform path rules apply to any `/tmp` literal in tests: this is a violation.
   - If the rule applies only to paths the test actually touches: the mock never opens that path.

#### Test coverage

Change-introduced behaviour is covered by given/when/then tests, including unresolved-`use` suppression (`php-language-adapter.spec.ts:3161`). Scoped Vitest run passed on macOS.

#### Counts

- Requirements checked: 9
- Implemented: 4
- Partial: 5
- Missing: 0
- Discrepancies: 5
- Missing tests: 0 for the change-introduced hierarchy behaviour; naming and isolation gaps remain in the same files

---

### default:\_global/docs

#### Requirements summary (scoped)

- Package-reference docs live under `docs/code-graph/`.
- `docs/code-graph/index.md` keeps the hosts-start-at-SDK callout.
- Hand-written `docs/code-graph/` documents carry `title`, `description`, and positive integer `sidebar_position`.
- JSDoc on functions, methods, classes, type aliases, and interfaces in source (requirement text). Verify scenarios disagree: exported missing JSDoc is a lint error; internal helper without JSDoc must not be a lint error.
- Documentation stays aligned when public contracts change. The named alignment requirement is about template variables and listing/summary shapes; package-reference accuracy is still required by the code-graph/core documentation purpose.

#### Implementation status

- Both scoped docs have frontmatter with title, description, and sidebar_position.
- `docs/code-graph/index.md` keeps the SDK host callout.
- `language-adapters.md` now names PHP unqualified and `\Parent` same-workspace hierarchy fallback and links to imported hierarchy evidence.
- `index.md` adds an "Imported hierarchy evidence" paragraph for the PHP fallback.
- New source helpers and `hydratePersistedFile` have JSDoc with `@param` / `@returns`. ESLint on source files exited 0.

#### Discrepancies

1. **`docs/code-graph/index.md` contradicts the change spec, tests, and code on unresolved matching `use`.**  
   Lines 397-399: "That fallback runs after a matching `use` import miss, including an unresolved matching `use`, and after a same-file declaration miss."  
   Change spec: a matching `use` occupies step 1 even when unresolved; an unresolved matching `use` MUST NOT fall through to unique same-surface lookup; the adapter MUST emit no hierarchy edge.  
   Code: `resolveWrittenType` returns no fallback when `matchingUse !== undefined` and `importedId` is missing (`php-language-adapter.ts:2752-2756`).  
   Test: `given an unresolved matching use of Parent, when the child extends Parent, then same-namespace fallback is suppressed`.
   - If the change spec, test, and code are right: the new docs sentence is wrong and must say unresolved matching `use` suppresses fallback.
   - If the docs sentence is right: the change spec, test, and implementation are wrong.  
     `language-adapters.md` does not repeat the unresolved-`use` claim, but it points readers to the inaccurate `index.md` section. This sentence was added by this change (`git diff`).

2. **Hydration of namespace-less compact analysis is not documented.**  
   Change spec requires hydration to store compact analysis even when the parent has no namespace, so language and symbols remain available. `hydratePersistedFile` now always stores analysis. `docs/code-graph/index.md` still describes hydration mainly as restoring qualified names from persisted namespace columns (lines 336-339).
   - If docs must describe incremental PHP hierarchy behaviour: the package reference is incomplete.
   - If docs only need the user-visible fallback rule: omission of the hydration detail is acceptable.  
     This is weaker than finding 1 because the docs do not assert the opposite.

3. **Docs JSDoc requirement vs docs verify scenarios (global-internal).**  
   Requirement text: all functions/methods/classes/types/interfaces need JSDoc. Verify: internal helper without JSDoc must not be a lint error. ESLint global requires JSDoc on internal helpers. Surface source currently has JSDoc on the inspected helpers, so this change is not blocked by the contradiction. The globals still disagree with each other.

#### Counts

- Requirements checked: 6
- Implemented: 4
- Partial: 1
- Missing: 0
- Discrepancies: 3
- Missing tests: 0 (docs accuracy is not a Vitest concern)

---

### default:\_global/eslint

#### Requirements summary (scoped)

- No `any`; named exports; explicit return types on public API; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces in source, including `@param`, `@returns`, `@throws`.
- Layer boundary `no-restricted-imports`.
- Test files exempt from JSDoc.

#### Implementation status

- ESLint on all seven TypeScript surface files exited 0.
- New adapter helpers (`isPhpLeadingBackslashSimpleName`, `phpLeadingBackslashSimpleName`, `isPhpClassLikeKind`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`, `hierarchyClauseMetadata`, `resolveWrittenType`) have JSDoc.
- `PhpHierarchySurface` and `PhpHierarchyCandidateGroups` have one-line JSDoc descriptions.
- No default exports in surface source. No `any`. Filenames are kebab-case.
- Session and adapter files respect layer imports.

#### Discrepancies

None that ESLint currently reports. Conventions still flags `makeListResult` missing return type; lint did not.

`registerAnalysis` documents `@throws Error`, which satisfies the JSDoc `@throws` presence rule while remaining a conventions/error-handling question.

#### Counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

### default:\_global/commits

#### Requirements summary (scoped)

- Conventional Commits with allowed types, package scope, imperative description, granularity, breaking-change markers, commitlint enforcement, optional setext body.

#### Implementation status

- This change is uncommitted. `git log -8` shows existing conventional messages (`chore(root): ...`, `feat(cli): ...`, `perf(code-graph): ...`).
- No new commit from this change exists to score for type, scope, mood, or body format.
- Commitlint/husky enforcement was not re-executed.

#### Discrepancies

None observable. Commit conventions cannot be fully scored until the change is committed.

#### Counts

- Requirements checked: 8
- Implemented: 0 (not applicable until commit)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Not applicable: 8

---

### default:\_global/error-handling-conventions

#### Requirements summary (scoped)

- User-facing errors follow the Specd Error Contract (`specd: true`, `code`, message).
- Packages depending on `@specd/core` extend `SpecdError`; code-graph has `SpecdCodeGraphError`.
- Codes are `UPPER_SNAKE_CASE`.
- Messages are actionable.
- Error classes have JSDoc; use cases document `@throws`.
- Expected domain/application failures must not use generic `Error`. System/unexpected bugs may.

#### Implementation status

- This change adds no new error class.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError` with code `DUPLICATE_DECLARATION_MAPPING`.
- PHP hierarchy fallback emits no edge rather than throwing when candidates are missing or ambiguous.
- Mock unused methods throw generic `Error('not implemented: ...')`, which testing spec requires and error-handling classifies as test/system-style failures rather than user-facing domain errors.

#### Discrepancies

1. **`registerAnalysis` throws generic `Error`.** Same evidence as conventions finding 1.
   - If error-handling is right and this is an expected caller mistake: it should be a typed code-graph error.
   - If this is an unexpected internal contract break: generic `Error` is allowed.

2. **Testing vs error-handling on mock throws.** Testing requires unused mock methods to throw `new Error('not implemented')`. Error-handling says domain logic must not use generic `Error` for expected failures. The mock is test code, not domain logic. No change-spec contradiction.

#### Counts

- Requirements checked: 7
- Implemented: 6
- Partial: 1
- Missing: 0
- Discrepancies: 1
- Missing tests: 0

---

### default:\_global/logging

#### Requirements summary (scoped)

- Logging interface is console-compatible; `log()` aliases `info()`; fatal/trace mapping; level semantics.
- Production code avoids direct `console` logging in favour of the project abstraction.

#### Implementation status

- No `console.log/warn/error/debug/info` in the two source files.
- This change does not add logging.

#### Discrepancies

None.

#### Counts

- Requirements checked: 5
- Implemented: 1 (console policy on the surface)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Not applicable: 4 (no new logging interface)

---

### default:\_global/cross-platform

#### Requirements summary (scoped)

- Production code portable on macOS, Linux, and Windows.
- Filesystem paths use `node:path`; persisted/logical identifiers use `/`.
- No hardcoded `/tmp` in production.
- Line endings, process spawn, permissions, locking as applicable.

#### Implementation status

- PHP adapter imports `node:path`. Relative import resolution converts through `toPortableGraphPath` and splits/joins logical `/` identifiers, which cross-platform allows for persisted/logical paths.
- CodeIgniter candidate strings use `/` as logical relative graph paths, then prefix workspace identity.
- `toPhpFileStem` replaces `\\` with `/` while parsing a PHP name, not a host filesystem path.
- Hierarchy lookup uses workspace identity and simple names, not host path concatenation.
- Session hydration stores the persisted path strings it is given; it does not build host paths.
- Production surface files do not hardcode `/tmp`.

#### Discrepancies

None in production surface code. Test-side Windows literals and `/tmp` mock config are scored under testing.

#### Counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0 on this macOS run; Windows CI was not executed in this audit

---

### default:\_global/continuous-integration

#### Requirements summary (scoped)

- `.github/workflows/ci.yml` tracked; same job on macOS, Ubuntu, Windows.
- pnpm 10.6.5, Node 22, frozen lockfile.
- `pnpm build`, `pnpm typecheck`, `pnpm test` in that order.
- `@specd/code-graph` Vitest is included. Failures on one OS must be fixed, not skipped.

#### Implementation status

- This change does not modify `ci.yml`. The workflow still matrices three OSes and runs build, typecheck, then test.
- Scoped Vitest passed on the local macOS host. Windows and Ubuntu were not run here.
- Cross-platform test findings (hardcoded Windows strings) could surface as CI risk, but current tests passed locally.

#### Discrepancies

None in the workflow. CI enforcement of the new tests on Windows remains unverified in this audit.

#### Counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## Discrepancies

Neither spec nor code is source of truth. Interpretations are listed for each item.

### D1 — Change spec vs docs: unresolved matching `use` (high)

- **Globals:** `default:_global/docs` requires package-reference docs to stay accurate.
- **Change spec:** unresolved matching `use` occupies step 1 and MUST NOT fall through; no hierarchy edge.
- **Docs:** `docs/code-graph/index.md:397-399` says fallback runs after a matching `use` import miss, **including an unresolved matching `use`**.
- **Code:** `resolveWrittenType` returns empty fallback when a matching named `use` exists and the import is unresolved.
- **Test:** unresolved matching `use` suppresses same-namespace fallback.
- **If change spec/code/test are right:** docs are wrong.
- **If docs are right:** change spec, test, and implementation are wrong.
- **Change spec vs global:** the change spec does not contradict docs conventions; the change's docs contradict the change spec.

### D2 — Testing: given/when/then titles incomplete in scoped files (medium)

- Testing spec requires behaviour-test titles `given/when/then`.
- Change-introduced tests comply. Many pre-existing titles in the same files do not.
- **If testing spec is right:** remaining titles should be renamed.
- **If older titles are accepted:** the spec is applied only to new tests.

### D3 — Testing: application indexer tests use real tmpdir filesystem (medium)

- Testing spec: application unit tests must not touch the filesystem.
- `index-code-graph.spec.ts` and `index-code-graph-incremental.spec.ts` write fixtures under `os.tmpdir()`.
- Change spec verify scenarios require full and incremental indexing of PHP workspaces, which currently implies filesystem fixtures.
- **If testing spec is right:** these indexer tests violate application-layer isolation.
- **If change spec / current tests are right:** indexer tests are integration tests despite living next to the application use case.
- **Change spec vs global:** change verify scenarios require indexing behaviour that the current tests implement with real files; testing global does not classify `IndexCodeGraph` tests as integration tests.

### D4 — Testing: `as unknown as` casts in scoped tests (medium)

- `index-code-graph.spec.ts:185` store-internal `relations` cast (pre-existing; new PHP test avoids it).
- `php-language-adapter.spec.ts:72` adapter widened with `as unknown as TestAdapter`.
- **If testing spec is right:** replace with typed store APIs / public adapter surface.
- **If current tests are right:** the casts are test-only access to helpers and internals.

### D5 — Testing/cross-platform: Windows path literals without `path.win32` (medium)

- Adapter tests pass hardcoded `C:\` and UNC strings on any host.
- **If testing spec is right:** route through `path.win32`.
- **If tests are right:** the adapter's portable-path logic is the subject, and literal Windows strings are the fixture.

### D6 — Conventions/error-handling: generic `Error` in `registerAnalysis` (low, pre-existing)

- Application session throws `new Error` for unregistered file analysis.
- **If globals are right:** use a typed `SpecdCodeGraphError`.
- **If code is right:** this is an unexpected contract break allowed as generic `Error`.

### D7 — Conventions: `makeListResult` missing explicit return type (low)

- Exported helper has no return annotation. ESLint did not fail.
- **If conventions are right:** add a return type.
- **If lint is the enforcement source:** current CI would not catch it.

### D8 — Testing: mock `configPath: '/tmp'` and artifact assertions (low)

- Helper uses `/tmp` as a constructor string and `as SpecArtifact` / `as never`.
- **If testing path rules apply to literals:** replace `/tmp` with a host temp path or a non-path token.
- **If only touched paths matter:** the mock never opens `/tmp`.

### D9 — Docs incomplete on namespace-less hydration (low)

- Change spec requires compact analysis on hydration even with no namespace.
- Docs still describe hydration mainly as restoring qualified names from namespace columns.
- **If docs must track this contract:** add the namespace-less compact-analysis rule.
- **If docs only describe the user-visible fallback:** omission is acceptable.

### D10 — Global-internal contradictions (notes, not change-introduced)

- Architecture text says `@specd/core` is the only layered package; `code-graph` is layered.
- Docs JSDoc requirement vs docs verify scenario vs ESLint JSDoc-on-internals.
- Testing mock `new Error('not implemented')` vs error-handling SpecdError mandate.

### Change spec vs globals

| Topic                                            | Result                                                                                                                                                                              |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hexagonal layers                                 | Change spec behaviour is implemented in infrastructure adapter + application session; no layer contradiction.                                                                       |
| Testing given/when/then                          | Change spec does not override testing titles; new tests follow testing spec.                                                                                                        |
| Testing FS isolation                             | Change verify scenarios require indexing/incremental PHP workspaces; testing global forbids application unit tests from touching FS. Tension, not an explicit change-spec override. |
| Docs accuracy                                    | Change spec and new `index.md` paragraph contradict each other on unresolved matching `use`.                                                                                        |
| Cross-platform                                   | Change spec portable hierarchy lookup does not contradict cross-platform rules.                                                                                                     |
| Error handling / logging / commits / CI / ESLint | No change-spec requirement contradicts these globals.                                                                                                                               |

---

## Summary counts

| Spec                       | Checked | Implemented | Partial | Missing | Discrepancies |    N/A |
| -------------------------- | ------: | ----------: | ------: | ------: | ------------: | -----: |
| architecture               |       7 |           7 |       0 |       0 |             0 |      0 |
| conventions                |       9 |           7 |       2 |       0 |             2 |      0 |
| testing                    |       9 |           4 |       5 |       0 |             5 |      0 |
| docs                       |       6 |           4 |       1 |       0 |             3 |      0 |
| eslint                     |       6 |           6 |       0 |       0 |             0 |      0 |
| commits                    |       8 |           0 |       0 |       0 |             0 |      8 |
| error-handling-conventions |       7 |           6 |       1 |       0 |             1 |      0 |
| logging                    |       5 |           1 |       0 |       0 |             0 |      4 |
| cross-platform             |       6 |           6 |       0 |       0 |             0 |      0 |
| continuous-integration     |       6 |           6 |       0 |       0 |             0 |      0 |
| **Total**                  |  **69** |      **47** |   **9** |   **0** |        **11** | **12** |

Discrepancy tally:

- High: 1 (D1 docs vs change spec/code/test)
- Medium: 4 (D2, D3, D4, D5)
- Low: 4 (D6, D7, D8, D9)
- Global-internal notes: 1 group (D10), not counted as change-surface failures
- Change spec vs global contradictions: 2 (D1 docs accuracy; D3 testing FS isolation vs change verify indexing scenarios)

Evidence commands: graph stats/search/impact; `specs show` for ten globals; change spec-preview; ESLint exit 0; Vitest 208 passed on macOS.
