# Partial audit: global specs

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit of project-wide globals against this change's implementation, tests, docs, and spec deltas.  
Neither spec nor code is treated as source of truth.

## Scope and method

- Change state: `verifying`. Affected spec: `code-graph:php-language-adapter`.
- Implementation under audit is the working tree (uncommitted):
  - `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
  - `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
  - `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
  - `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
  - `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
  - `docs/code-graph/index.md`
  - `specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy/`
- Graph: `node packages/cli/dist/index.js graph stats --format toon` reported `stale: false`, `state: current`. Graph search located `hydratePersistedFile`, `resolveWrittenType`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`, and `PhpHierarchyCandidateGroups`. Working-tree files were then read because the implementation is uncommitted.
- Globals fetched with `specs show`. `default:_global/spec-layout` is not present (`Spec not found`). `default:_global/portability` is not present. Live equivalents: ADR-0011 (spec-layout neutralized) and `default:_global/cross-platform`.
- Targeted Vitest: 3 files, 188 tests passed. ESLint on the five changed `.ts` files: exit 0.
- This is not a full-repo audit of every global requirement. Only requirements that this change can violate are scored.

---

## default:\_global/architecture

### Requirements Summary (scoped to this change)

- Packages with business logic keep `domain` / `application` / `infrastructure` layers; inner layers never import outer layers.
- Domain stays free of I/O.
- Application talks to the outside world through ports and does not import infrastructure adapters.
- Infrastructure does not import composition.
- No new circular package dependencies.
- No module-level singletons for use-case wiring; session state stays on the indexing session.
- Public barrels do not gain concrete adapter exports.

### Implementation Status

- PHP hierarchy fallback lives in `PhpLanguageAdapter` under `packages/code-graph/src/infrastructure/tree-sitter/`. Graph search places `resolveWrittenType` at line 2707 and the new cache helpers on the same adapter.
- Hydration change lives in `InMemoryIndexSession.hydratePersistedFile` under `packages/code-graph/src/application/use-cases/`. The session file imports domain types and another application helper (`in-memory-parser-resource-scope.js`). Grep of `packages/code-graph/src/application` found no `infrastructure/` imports.
- The adapter imports `IndexSession` from domain, not from application.
- Hierarchy candidate groups are cached with `session.getAdapterState` / `session.setAdapterState`, not a module singleton.
- No `package.json` dependency change. Public `"."` / `"./internal"` exports are unchanged.
- Domain sources were not edited.

### Discrepancies

None against architecture for this change.

Note: the architecture spec still says `@specd/core` is currently the only layered business package. `@specd/code-graph` already uses the same layers. This change stays inside that existing layout. That wording is pre-existing spec drift, not introduced here.

### Test Coverage

Layering is enforced by existing ESLint `no-restricted-imports` and by the adapter/session tests exercising infrastructure and application separately. No new architecture-specific test is required for this change.

### Missing Tests

None required by the architecture spec for this change.

### Summary counts

- Requirements checked: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/conventions

### Requirements Summary (scoped to this change)

- Strict TypeScript; no unexplained `@ts-ignore` / `@ts-expect-error`.
- ESM only.
- Named exports only.
- Source files `kebab-case.ts`; tests `.spec.ts` under mirrored `test/`.
- No `any`.
- Explicit return types on exported functions and class methods.
- Expected domain/application failures extend `SpecdError`.
- Prefer `readonly` on new data shapes.

### Implementation Status

- Touched source files remain `php-language-adapter.ts` and `in-memory-index-session.ts`.
- New constructs (`PhpHierarchySurface`, `PhpHierarchyCandidateGroups`, helpers, private methods) are not default-exported. The new types are file-private.
- New methods declare return types, including `resolveWrittenType`'s expanded result and `lookupUniqueHierarchyCandidate(): string | undefined`.
- `hydratePersistedFile` remains a public method returning `void`.
- New cache maps are `ReadonlyMap`.
- Grep of the two source files found no `: any` / `as any`. ESLint on those files passed.
- No new thrown expected errors. Unresolved hierarchy remains a missing edge.
- No `@ts-ignore` in the change diff.

### Discrepancies

None against conventions for this change.

### Test Coverage

Conventions are enforced by the compiler and ESLint. The change's tests live at:

- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`

### Missing Tests

None required by the conventions spec for this change.

### Summary counts

- Requirements checked: 8
- Implemented: 8
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/testing

### Requirements Summary (scoped to this change)

- Vitest only; tests under `test/` with `.spec.ts`.
- Application behaviour has unit tests without real FS/network.
- Port mocks implement the port fully; no `as unknown as Port`.
- Infrastructure/indexer tests that touch disk use `os.tmpdir()`, unique folders, and cleanup.
- Tests are POSIX- and Windows-compatible; filesystem paths use `node:path`.
- Behaviour test names follow `given <state>, when <action>, then <outcome>`.
- No snapshot tests.

### Implementation Status

- New tests use Vitest and live in the mirrored `test/` files listed above.
- Adapter hierarchy tests are in-memory (`InMemoryIndexSession`, including `{ compactMemory: true }`) and do not touch disk.
- Session hydration test is an application unit test with in-memory symbols and no filesystem.
- Indexer PHP case creates `mkdtempSync(join(tmpdir(), 'specd-index-php-hierarchy-'))`, writes fixtures with `join('src', 'Parent.php')`, and removes the temp dir in `afterEach`.
- New adapter and indexer test titles use given/when/then.
- No `toMatchSnapshot` / `toMatchInlineSnapshot` in the new tests.
- Targeted Vitest run passed: 188 tests.

### Discrepancies

1. **Test naming (session hydration case)**
   - Spec: behaviour tests follow `"given <state>, when <action>, then <outcome>"`.
   - Code: new test is named `'Hydrated namespace-less files keep analysis without filling the qualified-name map'` (`in-memory-index-session.spec.ts` line 76).
   - Evidence for spec-as-written: the new adapter/indexer tests in this same change already use given/when/then.
   - Evidence for code/local convention: the surrounding session file already uses non-GWT titles such as `'Hydrated files fill the qualified-name lookup'`.
   - Neither side is assumed correct. Reviewer should decide whether the global naming rule or the file's existing titles win.

2. **Port mock completeness in the new indexer test**
   - Spec: port mocks implement the port fully; no partial mocks with `as unknown as Port`. Unused methods throw.
   - Code: the new PHP indexer case calls `makeMockSpecRepository()`, whose helper returns a partial object `as unknown as SpecRepository` (`packages/code-graph/test/helpers/make-mock-spec-repository.ts`).
   - Evidence for spec-as-written: the helper implements only a subset of `SpecRepository` methods.
   - Evidence for code: the same helper is already used by the existing `IndexCodeGraph` tests in this file; the new case reused the local fixture rather than introducing a new mock style.
   - The change did not create the helper, but the new test depends on it.

3. **Indexer assertion bypasses `GraphStore` query methods**
   - Spec: assertions should stay explicit; unit/application tests should use ports rather than internals.
   - Code: the new test reads `(store as unknown as { relations: readonly Relation[] }).relations` to assert `EXTENDS`. `GraphStore` already exposes hierarchy queries such as outgoing/incoming `EXTENDS`.
   - Evidence for treating this as a violation: the cast is the same `as unknown as` pattern the testing spec rejects for ports.
   - Evidence against: this is a test helper field, not a port mock, and the previous test in the same file already uses that cast for `DEFINES`. The `OVERRIDES` assertion uses the port method `getOverriddenTargets`.

### Test Coverage

Global testing rules that apply here are covered as follows:

- Vitest / file layout: present.
- Application hydration unit test: present.
- Indexer temp-dir integration: present, with cleanup.
- Portable path construction in the new indexer fixtures: present (`join`, `tmpdir`).
- No snapshots: present.
- Given/When/Then: present on new adapter and indexer tests; absent on the new session test.

### Missing Tests

- No missing global-testing test for runner, layout, snapshots, or temp-dir cleanup.
- The session hydration case has a behavioural test; only the title form is at issue.
- No dedicated test asserts that `makeMockSpecRepository` implements every `SpecRepository` method. That gap is in the shared helper, reused by this change.

### Summary counts

- Requirements checked: 9
- Implemented: 6
- Partial: 3
- Missing: 0
- Discrepancies: 3
- Missing tests: 0 (naming/mock issues are discrepancies, not absent tests)

---

## default:\_global/docs

### Requirements Summary (scoped to this change)

- Documentation lives under `docs/`; code-graph package reference belongs in `docs/code-graph/`.
- Internal adapter behaviour stays out of `docs/guide/` unless it is user-facing guide material.
- `docs/code-graph/index.md` keeps the hosts-start-at-SDK callout and valid SDK-collection frontmatter.
- JSDoc on functions, methods, classes, type aliases, and interfaces: description, `@param`, `@returns` when non-void.
- Behaviour/docs that this change makes user-visible in the package reference are updated in the same change.

### Implementation Status

- `docs/code-graph/index.md` was updated in the imported-hierarchy section:

  > PHP also resolves an unqualified hierarchy name, and a leading-backslash global name such as `\Parent`, to exactly one class-like declaration on the applicable namespace surface of the same workspace. That fallback runs only after a matching `use` import and a same-file declaration miss. The resulting `EXTENDS`, `IMPLEMENTS`, or trait `USES_TYPE` edge is unique same-workspace resolution. It is not import provenance.

- Frontmatter still has `title`, `description`, and `sidebar_position: 1`.
- Hosts callout remains at the top of the file.
- `docs/guide/` was not changed. Design records that this is package-reference behaviour.
- New/changed symbols carry JSDoc: `isPhpLeadingBackslashSimpleName`, `phpLeadingBackslashSimpleName`, `PhpHierarchySurface`, `PhpHierarchyCandidateGroups`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`, `hierarchyClauseMetadata`, `resolveWrittenType`, `hydratePersistedFile`.
- ESLint (JSDoc rules) passed on the changed source files.
- Docs verify scenario "Internal helper without JSDoc → linter must not report an error" conflicts with the docs spec body and the ESLint spec, both of which require JSDoc on internal helpers. This change satisfies the stricter rule.

### Discrepancies

None that this change introduces.

Residual observation, not scored as a change defect: `docs/_global` JSDoc verify text disagrees with the JSDoc requirement body. The implementation followed the requirement body and ESLint.

### Test Coverage

JSDoc is lint-enforced. Docs content is review-checked, not unit-tested. Frontmatter and the SDK callout remain in `docs/code-graph/index.md`.

### Missing Tests

None required by the docs spec for this change.

### Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/eslint

### Requirements Summary (scoped to this change)

- No `any`.
- Named exports only.
- Explicit return types on public API.
- Kebab-case source filenames.
- JSDoc on functions, methods, classes, type aliases, and interfaces, including internal helpers: description, `@param`, `@returns` except `void`.
- Layer-boundary `no-restricted-imports`.
- Tests exempt from JSDoc.

### Implementation Status

- `pnpm exec eslint` on the two source files and three test files exited 0 with no output.
- New private methods and helpers have JSDoc with `@param` / `@returns`.
- `hydratePersistedFile` JSDoc was extended for the always-store-analysis rule; return is `void`.
- Filenames unchanged and already kebab-case.
- No default exports added.

### Discrepancies

None. Lint on the change surface is clean.

### Test Coverage

ESLint itself is the enforcement mechanism. Test files are JSDoc-exempt per this spec.

### Missing Tests

None.

### Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/commits

### Requirements Summary (scoped to this change)

Relevant only if the change already produced commits. Conventional Commits, package scope, imperative subject, granularity, commitlint.

### Implementation Status

Not applicable yet. `git status` shows the implementation files as uncommitted modifications. Latest commit is `e66e68fb1 chore(root): archive graph-cli-compact-output change materials`. No commit for this change exists to score.

### Discrepancies

None. Commit conventions cannot be evaluated until a commit is made.

### Test Coverage

N/A.

### Missing Tests

N/A.

### Summary counts

- Requirements checked: 0 (not relevant until commit)
- Implemented: 0
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/spec-layout

### Requirements Summary (scoped to this change)

Requested global. `node packages/cli/dist/index.js specs show default:_global/spec-layout` returned not found. `specs list --workspace default` has 10 globals and does not include spec-layout. ADR-0011 records that spec-layout was neutralized after schema-std took over markdown/delta structure.

Checked instead: change artifact layout and delta YAML shape against `specd guide deltas` and the change schema.

### Implementation Status

- Change directory contains `proposal.md`, `design.md`, `tasks.md`, `manifest.json`, and deltas:
  - `deltas/code-graph/php-language-adapter/spec.md.delta.yaml`
  - `deltas/code-graph/php-language-adapter/verify.md.delta.yaml`
- Spec delta: one `added` requirement with `position.after` the hierarchy provenance requirement, and one `modified` requirement with a section selector.
- Verify delta: matching `added` scenarios and a `modified` cached-resolution requirement.
- Operations use `op`, `description`, `content`, and the required `selector` / `position` fields.
- Change status reports specs and verify artifacts complete, no drift.
- Canonical `specs/code-graph/php-language-adapter/spec.md` was not edited as an ad hoc write; the change owns the deltas. `spec-lock.json` is modified in the working tree and is listed as ignored in implementation tracking.

### Discrepancies

None in delta layout. The requested spec id does not exist as an active global.

### Test Coverage

N/A. Schema/status validation covers artifact completeness.

### Missing Tests

N/A.

### Summary counts

- Requirements checked: 1 (layout of this change's deltas)
- Implemented: 1
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Spec absent: yes

---

## default:\_global/error-handling-conventions

### Requirements Summary (scoped to this change)

- User-facing / expected domain and application failures follow the Specd Error Contract and extend `SpecdError`.
- Expected validation does not use generic `Error`.
- New error classes need JSDoc with code and metadata.
- Unexpected system errors may remain generic `Error`.

### Implementation Status

- Design and code: this change emits no new thrown errors. Zero or ambiguous hierarchy candidates produce no edge.
- Missing caller workspace identity likewise emits no fallback edge.
- No new error classes.
- Pre-existing `registerAnalysis` still throws generic `Error` if the file was not registered. That path was not changed.

### Discrepancies

None introduced by this change.

### Test Coverage

Zero-candidate and ambiguous-candidate tests assert that no `EXTENDS` edge is emitted, matching the "missing edge, not thrown error" contract.

### Missing Tests

None required by the error-handling spec for this change.

### Summary counts

- Requirements checked: 3
- Implemented: 3
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/logging

### Requirements Summary (scoped to this change)

- Production logging uses the project logging abstraction.
- Direct `console.log/warn/error` in production code should be avoided.

### Implementation Status

- Grep of the two changed production files found no `console.` calls.
- The change adds no logging.

### Discrepancies

None.

### Test Coverage

N/A. No logging behaviour was added.

### Missing Tests

None.

### Summary counts

- Requirements checked: 1
- Implemented: 1
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/portability

### Requirements Summary (scoped to this change)

Requested "if present". `default:_global/portability` is not in `specs/_global/` and is not in the default workspace spec list. Production portability lives in `default:_global/cross-platform`. Test portability lives in `default:_global/testing`.

### Implementation Status

Spec absent. Cross-platform checks that this change can affect:

- Adapter lookup uses `splitWorkspaceIdentity` on logical file ids, not host path separators.
- PHP namespace separator `\` is language syntax, not a filesystem path.
- Indexer fixtures use `os.tmpdir()` and `node:path` `join`.
- Logical fixture ids such as `ws:src/Parent.php` keep `/`.
- No new `process.platform` branches, shell spawns, or hardcoded `/tmp` in production code.

### Discrepancies

None against the live cross-platform rules for this change surface.

### Test Coverage

Indexer test is the only new disk-touching test; it uses portable temp paths. Adapter tests use logical ids, not host absolute paths.

### Missing Tests

None required for this change. No new platform-specific production branch was added.

### Summary counts

- Requirements checked: 4 (cross-platform rules scoped to this change; portability spec absent)
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Spec absent: yes (`portability`); audited `cross-platform` instead

---

## default:\_global/continuous-integration

### Requirements Summary (scoped to this change)

Relevant only if the change touches CI or adds tests that must run on the three-OS matrix. The workflow must keep macos/ubuntu/windows, Node 22, pnpm 10.6.5, and `pnpm test` including `@specd/code-graph`. Failures must be fixed in code, not by skipping runners.

### Implementation Status

- No `.github/workflows/ci.yml` change.
- New tests were added to existing `@specd/code-graph` Vitest files, so they remain inside the CI package list.
- Local targeted Vitest passed on this macOS host. Windows/Linux were not executed in this audit.

### Discrepancies

None in workflow files. Cross-OS execution of the new tests is unverified here; the fixtures look portable.

### Test Coverage

CI coverage is the existing three-OS job. This audit did not run that job.

### Missing Tests

None. CI does not require extra tests beyond the package suite.

### Summary counts

- Requirements checked: 3
- Implemented: 3
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## Change spec deltas vs globals

The merged `code-graph:php-language-adapter` deltas do not contradict the globals above:

- Adapter work stays in infrastructure; hydration stays in application.
- Tests stay in Vitest `.spec.ts` files.
- Docs update is package reference, not a new CLI contract.
- Unresolved names stay missing edges, not new error types.
- Verify scenarios use GIVEN/WHEN/THEN.

---

## Combined totals

| Global                                      | Checked | Implemented | Partial | Missing | Discrepancies | Missing tests |
| ------------------------------------------- | ------: | ----------: | ------: | ------: | ------------: | ------------: |
| architecture                                |       7 |           7 |       0 |       0 |             0 |             0 |
| conventions                                 |       8 |           8 |       0 |       0 |             0 |             0 |
| testing                                     |       9 |           6 |       3 |       0 |             3 |             0 |
| docs                                        |       6 |           6 |       0 |       0 |             0 |             0 |
| eslint                                      |       6 |           6 |       0 |       0 |             0 |             0 |
| commits                                     |       0 |           0 |       0 |       0 |             0 |             0 |
| spec-layout (absent; delta layout checked)  |       1 |           1 |       0 |       0 |             0 |             0 |
| error-handling-conventions                  |       3 |           3 |       0 |       0 |             0 |             0 |
| logging                                     |       1 |           1 |       0 |       0 |             0 |             0 |
| portability (absent; cross-platform scoped) |       4 |           4 |       0 |       0 |             0 |             0 |
| continuous-integration                      |       3 |           3 |       0 |       0 |             0 |             0 |
| **Total**                                   |  **48** |      **45** |   **3** |   **0** |         **3** |         **0** |

All three discrepancies are in `default:_global/testing`:

1. New session test title is not given/when/then.
2. New indexer test reuses partial `SpecRepository` mock `as unknown as SpecRepository`.
3. New indexer test reads store internals through `as unknown as { relations }`.

No production layering, JSDoc, kebab-case, `any`, docs, error-handling, or logging violations were found on this change surface. Targeted tests passed (188). ESLint on the changed TypeScript files passed.
