# Partial audit: global specs (scoped to change)

**Change:** `graph-flows-03b-php-unqualified-hierarchy`  
**Mode:** change audit, project-wide global specs scoped to this change  
**Date:** 2026-12-21  
**Auditor stance:** neither spec nor code is source of truth. Each discrepancy records both interpretations.

## Scope and method

Graph bootstrap: `node packages/cli/dist/index.js graph stats --format toon` reported `stale: false`, `state: current`, `lastIndexedRef: e66e68fb1` at audit start. Later `graph search` / `graph impact` calls reported `CONTENT_KNOWN_STALE` because the working tree for this change is uncommitted. Navigation still used graph search/impact; file reads confirmed current disk contents.

CLI loads:

- `specs show` succeeded for `default:_global/architecture`, `conventions`, `testing`, `docs`, `eslint`, `commits`, `error-handling-conventions`, `logging`, `cross-platform`, `continuous-integration`.
- `specs show default:_global/spec-layout` returned `SPEC_NOT_FOUND`. That spec is absent and is not audited.
- `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter --format toon` loaded the change spec/verify preview.
- Change state: `verifying`. Affected spec: `code-graph:php-language-adapter`.

Scoped files (current disk):

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
- `packages/code-graph/test/helpers/make-mock-spec-repository.ts`
- `docs/code-graph/index.md`
- `docs/code-graph/language-adapters.md`
- change deltas under `specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy/`

Graph anchors used:

- `PhpLanguageAdapter` at `php-language-adapter.ts:1619`
- `resolveWrittenType` at line 2707; dependents risk **HIGH**; direct caller `extractHierarchyRelationsFromState`
- `hydratePersistedFile` at `in-memory-index-session.ts:278`; dependents risk **MEDIUM**
- helpers: `isPhpLeadingBackslashSimpleName` (186), `phpLeadingBackslashSimpleName` (195), `getOrBuildHierarchyCandidateGroups` (2332), `lookupUniqueHierarchyCandidate` (2388), `hierarchyClauseMetadata` (2652)
- `SpecRepository` abstract class at `packages/core/src/application/ports/spec-repository.ts:103`
- `GraphStore.getExtendedTargets` at `packages/code-graph/src/domain/ports/graph-store.ts:768`

ESLint on the six TypeScript scoped files exited 0 with no diagnostics.

Re-check of previously flagged items (current files, not copied from an earlier report):

| Previous flag                                                                        | Current evidence                                                                                                                                                                                                                                        | Recheck                                                                                                                                            |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session test title not given/when/then                                               | `in-memory-index-session.spec.ts:76` is `given a hydrated namespace-less PHP file, when analysis is restored, then compact analysis is stored without filling the qualified-name map`                                                                   | **Resolved** for the change-introduced session test                                                                                                |
| Indexer test using partial `SpecRepository` mock and store-internal `relations` cast | PHP fallback test at `index-code-graph.spec.ts:212-276` uses `makeMockSpecRepository()` and `store.getExtendedTargets` / `getOverriddenTargets`. Shared helper `MockSpecRepository` extends `SpecRepository` and implements every abstract port method. | **Resolved** for the change-introduced PHP indexer test. A pre-existing test in the same file still casts `relations` (see testing discrepancies). |
| `docs/code-graph/language-adapters.md` missing the PHP hierarchy fallback            | Line 318 now names unqualified and `\Parent` same-workspace resolution and links to imported hierarchy evidence                                                                                                                                         | **Resolved**                                                                                                                                       |

---

## `default:_global/architecture`

### Requirements Summary (scoped)

Applicable to this change:

1. Layered structure for packages with business logic — `@specd/code-graph` has `domain/`, `application/`, `infrastructure/`, `composition/`. Inner layers must not import outer layers.
2. Application layer uses ports only — `InMemoryIndexSession` is application code and must not import infrastructure adapters.
3. Manual dependency injection — indexer construction in tests wires `IndexCodeGraph` with store, registry, and sources.
4. Curated public package entry points — public `"."` must not export concrete adapters; this change did not edit barrels.

Not applicable in scoped files: domain purity, rich entities, value-object encapsulation, port abstract-class shape, domain services, composition/kernel wiring, YAML validation, adapter-package business-logic ban, circular workspace deps, CLI guide adapter.

Change-spec consistency: the PHP adapter remains an infrastructure `LanguageAdapter`. Session hydration stays in application `InMemoryIndexSession`. No global architecture contradiction in the delta.

### Implementation Status

- `php-language-adapter.ts` imports domain value objects, domain services, and sibling infrastructure helpers. No `application/` or `composition/` imports.
- `in-memory-index-session.ts` imports domain types/ports and `./in-memory-parser-resource-scope.js`. No `infrastructure/` or `composition/` imports.
- `hydratePersistedFile` stores compact analysis on the session; Pass 2 PHP resolution reads session analysis/symbols, not another file’s parser state.
- `packages/code-graph/src/index.ts` (internal barrel) still exports `PhpLanguageAdapter` and `InMemoryIndexSession`. `public.ts` does not export those concrete classes.
- Indexer tests construct `IndexCodeGraph` with explicit constructor arguments.

### Discrepancies

None in scoped production files.

### Test Coverage

Layering is enforced by TypeScript/ESLint import rules rather than a dedicated architecture unit test. Application session tests instantiate `InMemoryIndexSession` directly. Indexer tests wire the use case with `InMemoryGraphStore` and adapter instances.

### Missing Tests

None required by this global spec for the scoped change. Architecture verify scenarios are compiler/lint fitness functions.

**Counts:** checked 4, conformant 4, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/conventions`

### Requirements Summary (scoped)

Applicable:

1. TypeScript strict mode
2. ESM only
3. Named exports only
4. File naming (`kebab-case.ts`, `.spec.ts` under `test/`)
5. No `any`
6. Explicit return types on public functions/methods
7. Immutability preference on new types (`readonly` maps/fields)

Not applicable: new error types, underscore backing fields, lazy collection loading.

### Implementation Status

- `packages/code-graph/tsconfig.json` extends `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `NodeNext`).
- `packages/code-graph/package.json` has `"type": "module"`.
- Scoped source files use named exports (`PhpLanguageAdapter`, `InMemoryIndexSession`, `makeMockSpecRepository`, `makeListResult`). No `export default`.
- Filenames are kebab-case; tests live under `test/` with `.spec.ts`.
- No `: any` / `as any` in scoped production files. Grep hits for `any` are English prose in comments/JSDoc.
- Public methods inspected (`hydratePersistedFile`, adapter public getters, mock overrides) have explicit return types. New private helpers also annotate returns.
- New hierarchy cache types use `ReadonlyMap` / `readonly` fields.
- No `@ts-ignore` / `@ts-expect-error` in scoped production files.
- Helper `readMetadataSnapshot` uses `meta as never`. That is a type assertion, not `any`.

### Discrepancies

None that violate the written conventions in scoped production code.

Note, both interpretations, not counted as a conventions discrepancy:

- **Spec interpretation:** `any` is forbidden; wrap third-party looseness.
- **Code interpretation:** `as never` in the test helper bypasses metadata typing without using `any`. ESLint `no-explicit-any` is also off for `packages/*/test/**/*.ts`.

### Test Coverage

Conventions are enforced by `tsc` and ESLint. Scoped ESLint run passed.

### Missing Tests

None. Convention verify scenarios are compiler/lint checks.

**Counts:** checked 7, conformant 7, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/testing`

### Requirements Summary (scoped)

Applicable:

1. Vitest runner; tests under `test/` mirroring `src/`
2. Unit tests for application/domain with mocked ports; no real FS in unit tests
3. Port mocks implement the port fully; no `as unknown as Port`
4. Infrastructure/indexer integration tests use temp dirs and clean up
5. POSIX and Windows compatible tests; `node:path` / `os.tmpdir()`
6. Fixtures valid on Windows
7. Tests verify the cross-platform contract where production path/platform branches exist
8. Test naming: `.spec.ts`; behaviour titles `given …, when …, then …`; setup/teardown `setup<Thing>` / `cleanup<Thing>`
9. No snapshot tests

### Implementation Status

- Scoped tests import from `vitest` and live at the mirrored `test/` paths.
- Adapter and session tests are in-memory. Indexer tests use `mkdtempSync(join(tmpdir(), …))`, `path.join` for fixture files, and `afterEach` cleanup.
- Change-introduced titles in all three spec files follow given/when/then, including the previously flagged session hydration test and the PHP indexer test.
- `makeMockSpecRepository` now constructs `MockSpecRepository extends SpecRepository`. Abstract methods present: `get`, `list`, `count`, `reindex`, `artifact`, `save`, `publish`, `delete`, `readPersistedState`, `writePersistedState`, `artifactMeta`, `persistedStateMeta`, `generatedMetadataMeta`, `readMetadataSnapshot`, `writeMetadataSnapshot`, `specFingerprint`, `search`, `resolveFromPath`. Unused methods throw `notImplemented`. The previous `as unknown as SpecRepository` cast is gone from this helper and from the PHP indexer test.
- PHP indexer assertions use `GraphStore.getExtendedTargets` and `getOverriddenTargets`.
- No `toMatchSnapshot` / `toMatchInlineSnapshot` in scoped tests.
- Adapter tests use graph identity paths such as `ws:src/Parent.php` (logical `/` identifiers), not host filesystem paths.

### Discrepancies

**D-T1. Pre-existing behaviour titles in touched test files are not given/when/then.**

Evidence:

- `in-memory-index-session.spec.ts`: `Hydrated files fill the qualified-name lookup`; `Production importers never resolve to a test symbol`; `A test importer resolves to a test helper, and production wins duplicates`
- `index-code-graph.spec.ts`: `exhaustively links all supermethod overload signatures…`; `persists property symbols with container parentId…`
- `php-language-adapter.spec.ts`: many older titles such as `does not guess trait precedence when adaptation syntax is present`

Interpretations:

- **Spec:** `_global/testing` requires behaviour tests to follow `given <state>, when <action>, then <outcome>`. Touched files remain non-conformant for those older titles.
- **Code/change:** the follow-up only required renaming the new session hydration test. New tests added by this change already use given/when/then. Older titles predate this change.

**D-T2. Pre-existing indexer test still reads store-internal `relations`.**

Evidence: `index-code-graph.spec.ts:185-186`:

```ts
const fileDefinesRelations = (
  store as unknown as { relations: readonly Relation[] }
).relations.filter(...)
```

This is in `persists property symbols…`, not in the PHP fallback test.

Interpretations:

- **Spec:** tests should observe ports, not store internals. The file is in this change’s touch set, and a previous audit treated store-internal reads as a testing-convention problem.
- **Code/change:** the PHP fallback case was rewritten to `getExtendedTargets`. The remaining cast is a pre-existing property-index assertion. `GraphStore` exposes typed queries, but this older test still reaches a private `InMemoryGraphStore.relations` field through a structural cast. The cast is not `as unknown as GraphStore`.

**D-T3. Mock `SpecRepository` uses `configPath: '/tmp'`.**

Evidence: `make-mock-spec-repository.ts:69`.

Interpretations:

- **Spec:** tests must not hardcode POSIX absolute paths such as `/tmp` when the host may differ; fixtures should use `os.tmpdir()`.
- **Code:** this string is a dummy repository config path. The indexer tests that touch disk use `os.tmpdir()`. The mock does not create `/tmp` files. Whether `Repository.configPath()` is later treated as a real filesystem path is outside the scoped production edits.

**D-T4. Adapter test helper casts (`as unknown as TestAdapter`, parser-state casts).**

Evidence: `php-language-adapter.spec.ts:72` and later parser-state casts. These casts predate or sit outside the new hierarchy describe, except insofar as the file was edited.

Interpretations:

- **Spec:** the written rule names port mocks (`as unknown as Port`), not every test cast.
- **Code:** these casts narrow adapter/parser-state shapes for assertions. They are not `SpecRepository` / `GraphStore` partial port mocks.

### Test Coverage

Change behaviour is covered by:

- session hydration test for namespace-less compact analysis and qualified-name omission
- PHP adapter describe `unqualified and global hierarchy resolution` (same-namespace, implements/trait, mismatched kinds, global, `\Parent`, use-alias ignore, ambiguity, missing, import precedence, same-file, qualified path, function homonym, test category, workspace isolation including `\Parent`, compact session, compact resolution step, hydrated parents, cache reuse)
- indexer test for fallback `EXTENDS` plus derived `OVERRIDES`

Global testing rules themselves are not separately unit-tested.

### Missing Tests

- No missing tests for the previously flagged session title, PHP indexer port query, or complete `SpecRepository` mock.
- Optional follow-up, not a global-spec hole: rename remaining pre-existing titles in touched files if the project treats `_global/testing` naming as file-wide rather than change-delta-wide.
- Optional follow-up: replace the remaining `relations` cast in the property-index test with a `GraphStore` query.

**Counts:** checked 9, conformant 7, partial 2, missing 0, discrepancies 4, missing tests 0.

Partial requirements: test naming (D-T1); POSIX/Windows fixtures note (D-T3) kept as partial only if `/tmp` is read as a fixture path. Counted partial: naming, and port-mock/integration observation for D-T2. POSIX fixtures remain conformant for disk tests.

Revised testing status used in totals: conformant 6, partial 3 (`Port mocks` because the touched indexer file still has a store-internal cast; `Test naming`; `POSIX/Windows` because of helper `/tmp`). If `/tmp` is accepted as a dummy config string, POSIX/Windows stays conformant and partial drops to 2.

This report treats D-T3 as a discrepancy with dual interpretation and keeps **POSIX/Windows** as **partial** because the helper still hardcodes `/tmp`.

---

## `default:_global/docs`

### Requirements Summary (scoped)

Applicable:

1. Directory structure — package reference lives under `docs/code-graph/`
2. Core/code-graph documentation — `docs/code-graph/index.md` must call out SDK hosts
3. SDK collection source documents — hand-written `docs/code-graph/` pages need `title`, `description`, `sidebar_position`
4. JSDoc on all symbols in source
5. Documentation stays aligned when documented behaviour changes (PHP hierarchy is now documented on the two scoped pages)

Not applicable: guide frontmatter, skills guide, ADR authoring, CLI/MCP command docs, SDK tombstone, composition-surface docs, template-variable lists.

Change-spec consistency: deltas require PHP hierarchy behaviour; they do not contradict global docs rules. Tasks 5.3 and 7.11 required the two code-graph docs updates.

### Implementation Status

- Both scoped docs live under `docs/code-graph/`.
- `docs/code-graph/index.md` frontmatter: title, description, `sidebar_position: 1`. Hosts callout points to SDK / `@specd/sdk`.
- `docs/code-graph/language-adapters.md` frontmatter: title, description, `sidebar_position: 4`.
- `index.md` “Imported hierarchy evidence” now states PHP unqualified and `\Parent` unique same-workspace resolution, and that the edge is not import provenance.
- `language-adapters.md:318` now names the same PHP fallback and links to the index section. Previous missing-fallback flag is closed.
- New/edited production symbols inspected (`hydratePersistedFile`, hierarchy helpers, `resolveWrittenType`, `hierarchyClauseMetadata`, cache types) have JSDoc with descriptions and `@param`/`@returns` where required. ESLint JSDoc rules passed on scoped source.

### Discrepancies

**D-D1. `docs/code-graph/index.md` describes the PHP fallback as running only after a matching `use` import, including for `\Parent`.**

Evidence (`docs/code-graph/index.md:397-401`):

> PHP also resolves an unqualified hierarchy name, and a leading-backslash global name such as `\Parent`, to exactly one class-like declaration… That fallback runs only after a matching `use` import and a same-file declaration miss.

Implementation (`resolveWrittenType`): unqualified names consult `importMap` first; `\Parent` does **not** consult a `use` alias of the short name. Same-file lookup for `\Parent` applies only when the caller has no namespace.

Change spec preview: a leading-backslash simple name MUST NOT consult a `use` alias of the short name.

Interpretations:

- **Spec/docs:** the global docs spec does not restate PHP resolution order. A short package-reference paragraph may omit alias-skipping and still satisfy “docs exist under `docs/code-graph/`”.
- **Code/change spec:** the published paragraph currently groups `\Parent` with the unqualified “after `use`” order. Readers can infer that `use Other\Ns\Parent` would redirect `extends \Parent`. Implementation and the change spec reject that inference. `language-adapters.md` is shorter and also omits the alias-skip rule, but it points at the index section.

**D-D2. Docs JSDoc verify scenario vs docs/eslint requirement text.**

Not a scoped code defect. Recorded because the two global texts differ:

- **Docs spec / ESLint spec:** all functions, methods, classes, type aliases, and interfaces need JSDoc, including internal helpers.
- **Docs verify scenario:** “Internal helper without JSDoc — the linter must not report an error.”

Scoped production helpers do have JSDoc, so this internal spec tension does not create a code finding here.

### Test Coverage

No automated test asserts the PHP sentences in the two docs pages. Frontmatter and JSDoc are tooling-enforced.

### Missing Tests

- No docs test is required by `_global/docs` for this adapter paragraph.
- A documentation review check for the `\Parent` / `use` distinction is missing if D-D1 is accepted as a docs defect.

**Counts:** checked 5, conformant 4, partial 1, missing 0, discrepancies 2, missing tests 0.

Partial requirement: documentation alignment of the updated PHP hierarchy paragraph (D-D1). D-D2 is a spec-internal tension, not an implementation miss.

---

## `default:_global/eslint`

### Requirements Summary (scoped)

1. No `any`
2. Named exports only
3. Explicit return types on public API
4. Kebab-case filenames
5. JSDoc on functions, methods, classes, type aliases, interfaces in source
6. Layer boundary `no-restricted-imports`

Test files are JSDoc-exempt. Lint errors must be resolvable before commit.

### Implementation Status

`pnpm exec eslint` on the six scoped TypeScript files exited 0.

- No explicit `any` in production sources
- Named exports only
- Public/session/adapter methods inspected have return types
- Filenames kebab-case
- New helpers and edited methods have JSDoc descriptions, `@param`, and `@returns` (void/`hydratePersistedFile` omits `@returns`, which the JSDoc rule allows)
- Application file does not import infrastructure; infrastructure file does not import composition

### Discrepancies

None on current scoped files.

### Test Coverage

ESLint is the fitness function. The scoped run is the evidence for this audit.

### Missing Tests

None.

**Counts:** checked 6, conformant 6, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/commits`

### Requirements Summary (scoped)

Conventional Commits, allowed types, package scope, imperative description, granularity, breaking-change markers, commitlint enforcement, optional body format.

### Implementation Status

`git status` shows the scoped implementation and docs files as uncommitted modifications. The change directory is untracked. No commit for this change exists on `HEAD` (`e66e68fb1 chore(root): archive graph-cli-compact-output change materials`).

Commitlint/husky enforcement is a repository concern and was not re-tested here.

### Discrepancies

None observable: there is no change commit to accept or reject.

Interpretations:

- **Spec:** every commit must match the convention.
- **Working tree:** the work is not committed, so commit-message requirements are not yet applicable.

### Test Coverage

Not applicable until a commit exists. Hook enforcement is outside this read-only change audit.

### Missing Tests

None for this change’s uncommitted state.

**Counts:** checked 8, conformant 0, partial 0, missing 0, discrepancies 0, missing tests 0. All 8 treated as not-yet-applicable; they are included in “checked” and excluded from conformant/partial/missing.

For the overall conformant tally below, not-yet-applicable commit requirements are **not** counted as conformant.

---

## `default:_global/spec-layout`

### Requirements Summary (scoped)

`node packages/cli/dist/index.js specs show default:_global/spec-layout --format toon` returned:

```
error: Spec 'default:_global/spec-layout' not found
code: SPEC_NOT_FOUND
```

`specs/_global/` contains architecture, commits, continuous-integration, conventions, cross-platform, docs, error-handling-conventions, eslint, logging, testing. No `spec-layout` spec directory.

### Implementation Status

Not audited. Spec does not exist.

### Discrepancies

None. Absence is recorded because the audit request asked to include it if it exists.

### Test Coverage

None.

### Missing Tests

None.

**Counts:** checked 0, conformant 0, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/error-handling-conventions`

### Requirements Summary (scoped)

Specd error contract, core/package mandates, `UPPER_SNAKE_CASE` codes, actionable messages, optional metadata, JSDoc on error classes, use-case `@throws`.

Scoped production edits add resolution fallbacks that return `undefined` / omit edges. They do not introduce new error classes.

### Implementation Status

- No new error class in scoped files.
- `hydratePersistedFile` returns `void` and does not throw a new expected-failure error.
- `lookupUniqueHierarchyCandidate` returns `undefined` for zero or many candidates.
- Pre-existing `DuplicateDeclarationMappingError` import in the session file is unchanged by this audit’s hierarchy hydration edit.
- Test helper `notImplemented` throws generic `Error('not implemented: …')`. That is test-only, not a user-facing package error.

### Discrepancies

None in scoped production error handling.

### Test Coverage

No new error paths to cover.

### Missing Tests

None.

**Counts:** checked 7, conformant 7, partial 0, missing 0, discrepancies 0, missing tests 0.

The seven requirements are satisfied vacuously for this change: no new user-facing errors were added, and inspected session/adapter paths do not throw generic errors for the new fallback misses.

---

## `default:_global/logging`

### Requirements Summary (scoped)

Console-compatible logger, `log()` alias, fatal/trace mapping, level semantics, avoid direct `console` in production code.

### Implementation Status

No `console.log/info/debug/warn/error` in the two scoped production files. The change does not add or alter a logger implementation.

### Discrepancies

None.

### Test Coverage

Not applicable.

### Missing Tests

None.

**Counts:** checked 5, conformant 5, partial 0, missing 0, discrepancies 0, missing tests 0.

Four interface requirements are not exercised by this change; the console-usage policy is the live check and it holds. All five counted conformant because the change neither violates nor needs to reimplement the logger contract.

---

## `default:_global/cross-platform`

### Requirements Summary (scoped)

Production portability on macOS, Linux, and Windows: `node:path` for filesystem paths; logical identifiers normalized to `/`; no case-sensitivity assumptions; Windows-valid names; LF-normalized text identity; portable process spawn; no POSIX permission reliance; atomic replace where needed; `os.tmpdir`/`homedir`; isolated `process.platform` checks.

### Implementation Status

- New PHP hierarchy code compares PHP names and namespace strings. `\\` is PHP syntax, not a host filesystem separator.
- Graph file identities in adapter/session tests use portable `workspace:relative/path` keys with `/`.
- Indexer fixture paths use `join('src', 'Parent.php')` and `os.tmpdir()`.
- No new process spawn, chmod, symlink, or `process.platform` branch in scoped production edits.
- Pre-existing `resolveRelativeImportPath` splits portable graph paths on `/` after `toPortableGraphPath`. That helper is outside the new hierarchy logic; this change did not rewrite it.

### Discrepancies

None in scoped production hierarchy/hydration code.

See D-T3 for the test helper `configPath: '/tmp'`. That is recorded under testing, not as a production cross-platform defect.

### Test Coverage

Indexer tests create host temp directories and join fixture paths. Adapter tests do not claim host filesystem behaviour. `_global/testing` requires Windows-branch tests when production code has a platform-specific branch; this change adds none.

### Missing Tests

None required by the production cross-platform rules for this change.

**Counts:** checked 10, conformant 10, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/continuous-integration`

### Requirements Summary (scoped)

Tracked `ci.yml`; three OS matrix; matrix enforces cross-platform contract; runs on PRs and `main`; pnpm 10.6.5, Node 22, frozen lockfile; `pnpm build`, `typecheck`, `test`; code-graph Vitest included.

### Implementation Status

This change does not modify `.github/workflows/ci.yml` or root `package.json` test filters.

Current workflow:

- `on: pull_request` and `push` to `main`
- matrix `macos-latest`, `ubuntu-latest`, `windows-latest`
- pnpm `10.6.5`, Node 22, `pnpm install --frozen-lockfile`
- `pnpm build`, `pnpm typecheck`, `pnpm test`
- root `test` script includes `@specd/code-graph`

Scoped tests will run in CI once committed. This audit did not execute the three-OS workflow.

### Discrepancies

None introduced by this change.

### Test Coverage

CI is the gate. Local targeted Vitest was not re-run by this read-only global audit.

### Missing Tests

None at the workflow level.

**Counts:** checked 6, conformant 6, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## Change deltas vs global specs

The previewed `code-graph:php-language-adapter` delta adds PHP hierarchy resolution and cache requirements. Those rules sit in infrastructure/application code-graph layers, keep named TypeScript modules, and add given/when/then verify scenarios. No delta requirement instructs a default export, `any`, application→infrastructure import, snapshot test, partial port mock, or undocumented public CLI/SDK contract change.

Verify delta scenarios use GIVEN/WHEN/THEN, which matches `_global/testing` naming for the new behaviour tests.

---

## Overall Summary

Requirement accounting uses **applicable** global requirements for this change. Commit requirements were inspected and classified not-yet-applicable because the work is uncommitted. `spec-layout` does not exist.

| Spec                       | Checked | Conformant | Partial | Missing | Discrepancies | Missing tests |
| -------------------------- | ------: | ---------: | ------: | ------: | ------------: | ------------: |
| architecture               |       4 |          4 |       0 |       0 |             0 |             0 |
| conventions                |       7 |          7 |       0 |       0 |             0 |             0 |
| testing                    |       9 |          6 |       3 |       0 |             4 |             0 |
| docs                       |       5 |          4 |       1 |       0 |             2 |             0 |
| eslint                     |       6 |          6 |       0 |       0 |             0 |             0 |
| commits                    |       8 |          0 |       0 |       0 |             0 |             0 |
| spec-layout                |       0 |          0 |       0 |       0 |             0 |             0 |
| error-handling-conventions |       7 |          7 |       0 |       0 |             0 |             0 |
| logging                    |       5 |          5 |       0 |       0 |             0 |             0 |
| cross-platform             |      10 |         10 |       0 |       0 |             0 |             0 |
| continuous-integration     |       6 |          6 |       0 |       0 |             0 |             0 |
| **Total**                  |  **67** |     **55** |   **4** |   **0** |         **6** |         **0** |

Commit requirements (8) are checked and not-yet-applicable, so they are in **checked** and not in **conformant**.

**Previous flags, current status**

- Session test given/when/then: **fixed**
- PHP indexer complete `SpecRepository` mock and `getExtendedTargets`: **fixed**
- `language-adapters.md` PHP hierarchy fallback: **fixed**

**Open findings (scoped)**

1. Pre-existing non-GWT titles remain in touched test files.
2. Pre-existing `index-code-graph.spec.ts` property test still casts store-internal `relations`.
3. Mock helper still passes `configPath: '/tmp'`.
4. Adapter tests still use non-port `as unknown as` casts.
5. `docs/code-graph/index.md` applies the “after `use` import” fallback sentence to `\Parent`, while implementation and the change spec skip `use` aliases for leading-backslash simple names.
6. Docs JSDoc verify text disagrees with the docs/eslint JSDoc requirement; scoped source still has JSDoc.

No global requirement is unimplemented in the scoped production hierarchy/hydration code. Remaining issues are test-convention leftovers in touched files and one docs-accuracy gap on `\Parent` versus `use`.
