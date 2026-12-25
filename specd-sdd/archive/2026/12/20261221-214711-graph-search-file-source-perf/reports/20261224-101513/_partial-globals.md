# Partial audit: project-wide globals

- Change: `graph-search-file-source-perf`
- Mode: change audit (globals batch)
- Spec fetch: `node packages/cli/dist/index.js specs show <specId> --format text`
- Change specs: `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format text`
- Neither archived specs nor code is treated as source of truth. Discrepancies list both interpretations.
- Scope: implementation and docs touched by this change, plus consistency of change-spec previews against these globals.
- Graph: current (`stale: false`); no reindex.
- Read-only. No source or spec files modified.

Touched surfaces verified:

- `packages/code-graph/src/application/use-cases/search-code-graph.ts`
- `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`
- `packages/code-graph/src/composition/code-graph-provider.ts`
- `packages/code-graph/src/application/services/resolve-graph-selector.ts`
- `packages/cli/src/commands/graph/search.ts`
- `packages/cli/src/commands/graph/with-provider.ts`
- `packages/cli/src/index.ts`
- `packages/cli/src/handle-error.ts`
- `packages/sdk/src/orchestration/run-graph-search.ts`
- `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md`, `docs/guide/configuration.md`, `docs/code-graph/services.md`, `docs/sdk/index.md`
- related tests under `packages/code-graph/test`, `packages/cli/test`, `packages/sdk/test`, `packages/core/test`

Change-spec preview status:

| Spec                        | Preview status |
| --------------------------- | -------------- |
| `cli:graph-search`          | merged         |
| `sdk:run-graph-search`      | no-op          |
| `code-graph:graph-store`    | merged         |
| `core:config`               | merged         |
| `code-graph:composition`    | merged         |
| `code-graph:document-model` | merged         |
| `cli:graph-cli-context`     | merged         |
| `cli:entrypoint`            | no-op          |

---

# Spec: default:\_global/architecture

## Requirements Summary (relevant subset + full consistency check)

Hexagonal layers (`domain` / `application` / `infrastructure` / `composition`), application uses ports only, composition is the only layer that may import infrastructure, adapter packages contain no business logic, manual DI, curated public barrels, CLI/MCP hosts import `@specd/sdk` rather than mixing `@specd/core` and `@specd/code-graph`.

Relevant to this change: search orchestration lives in `@specd/code-graph` application + composition; CLI is a delivery adapter; SDK orchestrates host search. Full consistency check: no change-spec requirement asks CLI to import infrastructure or reconstruct category searches.

## Implementation Status relative to this change

| Requirement                                | Status                               | Evidence                                                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Layered structure                          | Implemented                          | `SearchCodeGraph` is in `application/use-cases`; SQLite matcher is in `infrastructure/sqlite`; `CodeGraphProviderImpl.search` is in `composition`.                                                                             |
| Domain purity                              | N/A for new search files             | Touched search use case does not add domain I/O.                                                                                                                                                                               |
| Application uses ports only                | Implemented                          | `search-code-graph.ts` imports `GraphStore` from `domain/ports/graph-store.js`. No `infrastructure/` import.                                                                                                                   |
| Composition wires adapters                 | Implemented                          | `code-graph-provider.ts` constructs `SearchCodeGraph` and may import infrastructure lock helpers.                                                                                                                              |
| Adapter packages contain no business logic | Implemented with presentation caveat | `packages/cli/src/commands/graph/search.ts` delegates to `runGraphSearch` from `@specd/sdk`. Ranking, file-pattern matching, and limits stay in Code Graph. Compact projection lives in CLI `compact-views.ts` (presentation). |
| Manual DI                                  | Implemented                          | Use case constructed with store; CLI/SDK open provider through SDK helpers.                                                                                                                                                    |
| No circular package deps                   | Implemented                          | `@specd/cli` depends on `@specd/sdk`; CLI `package.json` has no `@specd/core` or `@specd/code-graph`.                                                                                                                          |
| Curated public entry points                | Implemented                          | CLI source imports search types from `@specd/sdk`. Grep of `packages/cli/src` found no `@specd/core` or `@specd/code-graph` imports.                                                                                           |
| YAML validation at infrastructure boundary | N/A                                  | This change does not add YAML readers.                                                                                                                                                                                         |
| CLI guide delivery adapter                 | N/A                                  | This change does not touch guide delivery.                                                                                                                                                                                     |

`SearchCodeGraph` constructor receives the store port:

```175:180:packages/code-graph/src/application/use-cases/search-code-graph.ts
export class SearchCodeGraph {
  /**
   * Creates a unified graph-search use case.
   * @param store - Open graph store.
   */
  constructor(private readonly store: GraphStore) {}
```

CLI search delegates:

```302:319:packages/cli/src/commands/graph/search.ts
            const result = await runGraphSearch(hostContext, {
              query,
              categories,
              limit,
              snippet: opts.snippet === true,
              specContent: opts.specContent === true,
              ...(kinds !== undefined ? { kinds } : {}),
              ...(opts.file ? { file: opts.file } : {}),
```

Exact `--file` normalization is in composition, as `code-graph:composition` requires:

```1001:1021:packages/code-graph/src/composition/code-graph-provider.ts
  async search(input: SearchCodeGraphInput): Promise<SearchCodeGraphResult> {
    await this.assertAvailable()
    if (input.filePattern === undefined || hasWildcard(input.filePattern)) {
      return this.referenceSearch.execute(input)
    }
    const resolved = await this.resolveFileSelector(input.filePattern)
    ...
        filePattern: match.canonicalPath,
        exactFile: true,
```

## Discrepancies

None that clearly violate hexagonal import rules in the touched files.

Possible interpretation notes (not counted as architecture violations):

- Application `resolve-graph-selector.ts` imports `node:path`. Architecture forbids application importing infrastructure adapters, not Node path utilities. Cross-platform path rules are audited under `_global/cross-platform`.
- CLI `search.ts` still contains a large `--detailed` text renderer. That is delivery formatting, not search ranking.
- Architecture text says application ports live in `application/ports/`. Code Graph `SearchCodeGraph` uses `GraphStore` from `domain/ports/`. That is a pre-existing package pattern, not introduced by this change.

## Test Coverage

- Application search tests use an in-memory store double (`packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`).
- Composition tests cover unified `provider.search` and exact file/document selector normalization (`packages/code-graph/test/composition/code-graph-provider.spec.ts`).
- CLI tests mock `withProvider` and assert one `runGraphSearch`/`provider.search` call.

## Missing Tests

- No architecture-specific missing test beyond the layering already implied by existing unit/composition tests.

## Spec Dependency Chain

- Architecture has no spec dependencies.
- `code-graph:graph-store`, `core:config`, and `code-graph:composition` depend on this global.
- `code-graph:composition` merged search surface matches composition-layer ownership of unified search.
- `cli:graph-search` and `sdk:run-graph-search` keep CLI/SDK as adapters over Code Graph search.
- `cli:graph-cli-context` keeps provider lifecycle in `withProvider` → `withOpenGraphProvider`.
- No change-spec requirement asks CLI to import infrastructure or reconstruct category searches.

## Summary counts

- Requirements reviewed: 14
- Implemented / conformant for this change: 9
- N/A: 5
- Discrepancies: 0
- Missing tests: 0

---

# Spec: default:\_global/conventions

## Requirements Summary (relevant subset + full consistency check)

Strict TypeScript, ESM, named exports, kebab-case files, no `any`, explicit public return types, `SpecdError` for expected failures, underscore backing fields, lazy collection loading, immutability preference.

Full consistency check: change specs do not override kebab-case, ESM, or `SpecdError` rules. `cli:graph-search` validation failures are expected to exit through CLI error handling.

## Implementation Status relative to this change

| Requirement           | Status                                              | Evidence                                                                                                                                                                                           |
| --------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESM / kebab-case      | Implemented                                         | Touched sources are `.ts` kebab-case; packages are `"type": "module"`.                                                                                                                             |
| Named exports         | Implemented                                         | No `export default` in touched production files.                                                                                                                                                   |
| No `any`              | Implemented in production; nearby assertion remains | Grep of touched production files found no `: any` / `as any`. `sqlite-graph-database.ts:1993` uses `row.kind as never` when applying kind filters. That is not `any`, but it bypasses kind typing. |
| Explicit return types | Implemented on inspected exports                    | `SearchCodeGraph.execute`, `runGraphSearch`, `withProvider`, `parseFormat`, `formatFromArgv` have return types.                                                                                    |
| Error types           | Implemented                                         | CLI validation uses `cliError` / `InvalidFormatError` / `CliValidationError`. Search use case does not throw generic `Error` for empty query; it returns empty categories.                         |
| Lazy loading          | Conformant for search as a content query            | Search returns match rows/snippets by design; this is not a repository `list()`. Conventions constraint still says collection `search()` returns metadata only. See C2.                            |
| File naming of tests  | Implemented                                         | Tests live under `test/` with `.spec.ts`.                                                                                                                                                          |
| Immutability          | Implemented on inspected result types               | Search result arrays and option objects use `readonly`.                                                                                                                                            |

## Discrepancies

### C1. `as never` on SQLite kind filter (low)

- **Code:** `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:1993` — `options.kinds.includes(row.kind as never)`.
- **If conventions are right:** `row.kind` should be narrowed to `SymbolKind` without a blanket assertion.
- **If code is right:** SQLite row typing is wider than `SymbolKind`, and `as never` is a local escape that still avoids `any`.
- Pre-existing relative to file-pattern work; flagged because this file is in the touched set.

### C2. Collection `search()` returns content-bearing matches (info / interpretation)

- **Conventions constraint:** “Collection methods (`list`, `search`) return metadata/reference types only — no content pre-loading.”
- **Change specs / implementation:** source-content search verifies matches against persisted `FileNode.content` and may return snippets. `cli:graph-search` requires precise occurrences from indexed content.
- **If conventions are right:** search should return identifiers and load content through an explicit get.
- **If change specs are right:** source-content search is a content query by contract; the lazy-loading rule is aimed at repository listing, not ranked content search.

### C3. Test `as any` in `handle-error.spec.ts` (low)

- **Test:** `packages/cli/test/handle-error.spec.ts:300-301` — `(customError as any).specd = true`.
- **If conventions apply to tests:** replace with a typed Specd-like object.
- **If tests may use `as any` for discriminator fixtures:** the production `isSpecdErrorLike` path is still covered. Testing global separately forbids `as unknown as Port`, not every test assertion.

## Test Coverage

Convention rules are mainly compile/lint properties. Related tests exist and use Vitest `.spec.ts` files. SDK search tests use `satisfies CodeGraphProvider`.

## Missing Tests

- None required specifically for conventions beyond lint/typecheck.

## Spec Dependency Chain

- Conventions depends on `default:_global/error-handling-conventions`.
- Change specs do not override kebab-case, ESM, or `SpecdError` rules.
- `cli:entrypoint` no-op preview still requires typed CLI errors, consistent with conventions + error-handling globals.

## Summary counts

- Requirements reviewed: 10
- Implemented / conformant: 8
- Discrepancies: 3 (1 low production assertion, 1 info lazy-loading interpretation, 1 low test `as any`)
- Missing tests: 0

---

# Spec: default:\_global/cross-platform

## Requirements Summary (relevant subset + full consistency check)

Portable production behaviour on macOS, Linux, and Windows. Filesystem paths use `node:path`. Persisted/logical identifiers normalize to `/`. Text parsing treats CRLF, lone CR, and LF as equivalent. No hardcoded separators when building host paths. Two paths that differ only in case MUST NOT be treated as distinct files by logic that must run on Windows and macOS.

Audit focus: `--file` / `filePattern` matching, `\` vs `/`, CRLF/LF/lone CR, `node:path`, case sensitivity of exact selectors.

Full consistency check: `cli:graph-search` Source line endings intentionally scopes lone CR and points hash/marker rules back to this global. Design states: do not amend `_global/cross-platform`. User deferred fixing the global/change-spec tension; this audit still reports it.

## Implementation Status relative to this change

| Concern                                     | Status                                                        | Evidence                                                                                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logical path matching normalizes `\` to `/` | Implemented                                                   | Application, SQLite, in-memory test double, and SDK otherMatches all `replaceAll('\\','/')` before compare.                                                                         |
| Host filesystem paths use `node:path`       | Implemented                                                   | `resolve-graph-selector.ts` uses `isAbsolute` + `relative`. SQLite store uses `join(storagePath, 'graph')`. Isolated lock uses `join(resolve(storagePath), 'graph', 'index.lock')`. |
| Exact selector path forms                   | Implemented                                                   | Composition resolves non-wildcard selectors through `resolveFileSelector`, which accepts canonical, project-relative, and absolute forms.                                           |
| Wildcard selectors stay patterns            | Implemented                                                   | `hasWildcard` treats `*`, `?`, `[` as patterns; matching is case-insensitive anchored glob after separator normalization.                                                           |
| CRLF vs LF for source-file ranges           | Implemented                                                   | `createLineIndex` treats `\n` as the line break and subtracts a preceding `\r` from the column.                                                                                     |
| Lone CR                                     | Implemented against the change spec; tension with this global | See D1.                                                                                                                                                                             |
| Case sensitivity of wildcards               | Implemented                                                   | Pattern compiled with `'i'`.                                                                                                                                                        |
| Case sensitivity of exact selectors         | Tension with this global                                      | `findFilesByProjectRelativePath` uses SQL `project_relative_path = ?`. See D2.                                                                                                      |

Path matching in the use case:

```135:142:packages/code-graph/src/application/use-cases/search-code-graph.ts
function matchesSearchFilePattern(filePath: string, filePattern: string): boolean {
  const normalizedPath = filePath.replaceAll('\\', '/')
  const normalizedPattern = filePattern.replaceAll('\\', '/')
  const pattern = new RegExp(
    '^' + normalizedPattern.replaceAll('.', '\\.').replaceAll('*', '.*') + '$',
    'i',
  )
  return pattern.test(normalizedPath)
```

SQLite equivalent:

```174:186:packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts
function compileSearchFilePattern(filePattern: string): RegExp {
  const normalized = filePattern.replaceAll('\\', '/')
  return new RegExp('^' + normalized.replaceAll('.', '\\.').replaceAll('*', '.*') + '$', 'i')
}

function matchesSearchFilePattern(filePath: string, pattern: RegExp): boolean {
  return pattern.test(filePath.replaceAll('\\', '/'))
}
```

Absolute selector conversion:

```469:476:packages/code-graph/src/application/services/resolve-graph-selector.ts
function toProjectRelativePath(input: string, projectRoot?: string): string | null {
  if (isAbsolute(input)) {
    if (projectRoot === undefined) {
      return null
    }
    return normalizeRelativePath(relative(projectRoot, input))
  }
  return normalizeRelativePath(input)
}
```

Line-ending model in search:

```647:649:packages/code-graph/src/application/use-cases/search-code-graph.ts
 * Line breaks are `\n` and `\r\n`. A lone `\r` is not a line break.
 */
interface LineIndex {
```

Storage path uses `node:path`:

```428:434:packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts
  async open(storagePath: string, runtime?: SqliteRuntimeDescriptor): Promise<void> {
    this.storagePath = storagePath
    this.runtime = runtime
    this.graphDir = join(storagePath, 'graph')
    this.tmpDir = join(storagePath, 'tmp')
```

Exact lookup is case-sensitive equality:

```584:586:packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts
  findFilesByProjectRelativePath(projectRelativePath: string): FileNode[] {
    const rows = this.statement(
      'SELECT path, project_relative_path, language, content_hash, workspace, category, description, content, namespace, namespace_separator FROM files WHERE project_relative_path = ?',
```

## Discrepancies

### D1. Lone CR: global “equivalent line endings” vs change-spec scoped rule (medium) — deferred, still reported

- **Global (`_global/cross-platform`, Line endings and encoding):** “Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.”
- **Change spec (`cli:graph-search` Requirement: Source line endings):** “A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line.” Verify scenario: `ab\rneedle` stays on line 1 with `startColumn` 2. The same requirement says hash/marker normalization remain owned by the global.
- **Design:** keep archived lone-CR file-search behaviour; do not amend `_global/cross-platform`. User deferred a graph-wide lone-CR change.
- **Code:** `createLineIndex` starts a new line only on `\n`. A lone CR stays in the line. Column math subtracts one if the previous code unit is `\r`. Tests in `search-code-graph.spec.ts` assert the change-spec behaviour. Docs in `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` now state that a lone CR stays inside the line.
- **If the global is right:** source-content search should treat lone CR as a line break, matching LF. Current ranges would be wrong for classic Mac / lone-CR files. Docs that document the non-break would also be wrong relative to the global.
- **If the change spec is right:** this is an intentional scoped exception for source-content locations; the global still owns hashes and markers. The change spec itself records that split of ownership. Tree-sitter and archived file search also do not treat CR as a line break.
- Reviewer decision needed: keep the scoped exception, or amend the change spec / global so they agree. User deferred the global fix; the contradiction remains.

### D2. Exact `--file` lookup is case-sensitive (medium)

- **Global Case sensitivity:** “Two paths that differ only in case MUST NOT be treated as distinct files by logic that must run on Windows and macOS.”
- **Wildcard path:** `matchesSearchFilePattern` / `compileSearchFilePattern` compare case-insensitively (`'i'`).
- **Exact path:** composition rewrites a unique selector through `resolveFileSelector`, which calls `findFilesByProjectRelativePath`. SQLite uses `WHERE project_relative_path = ?` with no case fold.
- **If the global is right:** exact `--file packages/Core/src/Index.ts` on Windows/macOS should still resolve the stored `packages/core/src/index.ts` identity.
- **If current lookup is right:** graph identities are stored with on-disk casing, and exact selectors are identity lookups rather than filesystem opens. Wildcard matching already ignores case; exact rewrite does not.
- No related test feeds a case-different exact selector.

### D3. Windows drive-letter absolute `--file` still lacks a host-path test (medium, coverage adjacent)

- Production code normalizes backslashes for logical matching and uses host `isAbsolute` for absolute selectors.
- On Windows, `C:\repo\packages\core\src\index.ts` is absolute; on POSIX hosts the same string is not absolute under host `path.isAbsolute`.
- `resolve-graph-selector.spec.ts` covers POSIX absolute `/project/packages/core/src/index.ts` only. Grep of that file found no `C:\`, `win32`, or backslash cases.
- Backslash wildcard matching is now covered in the use case (`packages\\core\\src\\index*`) and CLI forwarding. That closes the earlier wildcard-backslash gap. Drive-letter absolute selectors remain untested for search.
- **If the global/testing contract is right:** Windows drive-letter `--file` forms need a `path.win32` or Windows-host test.
- **If current tests are enough:** CI Windows job will execute the same tests, but those tests never feed drive-letter selectors, so a Windows-only absolute-selector bug can still ship.

### D4. `replaceAll('\\','/')` vs `node:path` (low / likely conformant)

- Global: code that builds, splits, or compares **filesystem** paths must use `node:path`; logical identifiers must be stored/compared with `/`.
- Search matchers compare graph logical paths and user selectors, not host filesystem walks. Normalizing `\` to `/` is the logical-identifier rule.
- **If someone reads the matcher as filesystem comparison:** it should use `node:path`.
- **If matchers are logical-path comparison:** current normalization is the required technique.

## Test Coverage

- LF/CRLF identity of source-file ranges, snippets, and lone-CR column: covered in `search-code-graph.spec.ts` (given/when/then names).
- Forward-slash wildcards and project-relative `filePattern`: covered in use-case, SQLite, contract, and CLI tests.
- Backslash wildcard `filePattern`: covered in use-case symbol search; CLI test only asserts the raw selector is forwarded.
- POSIX absolute selector: covered in `resolve-graph-selector.spec.ts`.

## Missing Tests

- Windows drive-letter absolute `--file` via `path.win32` on POSIX hosts.
- Exact `--file` with mixed separators after composition normalization.
- Case-different exact `--file` selector against stored casing.
- SQLite / GraphStore contract cases for backslash `filePattern` (use-case covers it; store tests use `/` only).
- Lone-CR behaviour is tested against the change spec, not against the global “equivalent line endings” rule.

## Spec Dependency Chain

- Cross-platform has no spec dependencies. Testing and CI depend on it.
- `cli:graph-search` Source line endings intentionally scopes lone CR and points hash/marker rules back to this global. That is consistent internally, and inconsistent with a literal reading of the global parse rule (D1).
- `code-graph:graph-store` / `document-model` / `composition` require `filePattern` to match canonical path or `projectRelativePath`. They do not mention backslash normalization; implementation adds it, which supports this global.
- `core:config` merged preview names `{configPath}/graph`. Implementation joins with `node:path`. Consistent with this global’s path-building rule.

## Summary counts

- Requirements reviewed: 10
- Conformant for touched search/path code: 6
- Discrepancies: 4 (1 medium deferred spec-vs-global lone CR, 1 medium case-sensitive exact lookup, 1 medium Windows absolute coverage, 1 low interpretation)
- Missing tests: 5

---

# Spec: default:\_global/testing

## Requirements Summary (relevant subset + full consistency check)

Vitest only; tests in `test/` mirroring `src/`; unit tests mock ports; infrastructure tests use temp dirs; POSIX and Windows compatible; `node:path` in path tests; Given/When/Then names for behaviour tests; no snapshots; tests must also verify `_global/cross-platform` production rules, including CRLF/CR/LF identity for logical text.

Full consistency check: change verify scenarios for source line endings are implemented as Vitest tests. Those tests encode the change-spec lone-CR non-break, which conflicts with this testing global’s CRLF/CR identity rule (see T5 / cross-platform D1).

## Implementation Status relative to this change

| Requirement                            | Status                              | Evidence                                                                                                                                                                                                      |
| -------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest                                 | Implemented                         | Related tests import from `vitest`. Package test scripts run `vitest run`.                                                                                                                                    |
| `test/` + `.spec.ts`                   | Implemented                         | e.g. `packages/cli/test/commands/graph-search.spec.ts`.                                                                                                                                                       |
| No snapshots                           | Implemented                         | Repo grep of `packages/**/*.{ts,tsx}` found no `toMatchSnapshot` / `toMatchInlineSnapshot`.                                                                                                                   |
| CRLF/LF identity tests                 | Implemented against the change spec | Five given/when/then tests in `search-code-graph.spec.ts` (LF/CRLF ranges, lone CR, snippets, no-snippet ranges, mixed oracle).                                                                               |
| Path tests use portable selectors      | Partial                             | Forward-slash, backslash wildcards, and POSIX absolute selectors are tested. Drive-letter selectors are not.                                                                                                  |
| Given/When/Then names                  | Partial                             | New line-ending, filePattern, and some CLI tests use the pattern. Most older CLI/SDK/composition/SQLite tests do not.                                                                                         |
| Full port mocks                        | Partial                             | SDK `createMockGraphProvider` uses `satisfies CodeGraphProvider`. CLI search tests pass `mockProvider as never`. Graph CLI context tests use `{} as CodeGraphProvider` and `as never` on a VCS stub.          |
| Cross-platform production verification | Partial                             | CRLF production rule is tested against the change spec. Windows drive-letter branch is not exercised with `path.win32`. Lone CR is tested as a non-break, which is the opposite of this spec’s identity rule. |
| Integration temp dirs                  | Implemented for provider tests      | Composition search tests use `mkdtempSync(join(tmpdir(), ...))`.                                                                                                                                              |

Given/When/Then sample counts in related files:

| File                          | Notes                                                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `search-code-graph.spec.ts`   | New line-ending and filePattern tests use GWT; many older ranking tests do not.                                            |
| `graph-search.spec.ts`        | A few new tests use GWT (`given a backslash --file selector...`, `given zero omitted counts...`); most names remain prose. |
| `run-graph-search.spec.ts`    | Two new barrel `--file` tests use GWT; most names remain prose.                                                            |
| `code-graph-provider.spec.ts` | Prose names.                                                                                                               |
| `sqlite-graph-store.spec.ts`  | Prose names.                                                                                                               |

## Discrepancies

### T1. Behaviour tests often omit Given/When/Then names (low)

- Spec: “Test descriptions follow the pattern `"given <state>, when <action>, then <outcome>"` for behaviour tests.”
- Many touched-area tests use prose names such as `delegates exactly once to unified Code Graph search...`.
- **If the spec is right:** rename behaviour tests.
- **If existing names are accepted as descriptive enough:** this is baseline naming debt. New CRLF and some `--file` tests already follow the required pattern.

### T2. Partial provider mocks via `as never` / empty object (medium)

- Spec: “No partial mocks with `as unknown as Port`. If a port has 5 methods, the mock implements all 5”.
- `packages/cli/test/commands/graph-search.spec.ts:131` — `fn(mockProvider as never)` with a handful of methods.
- `packages/cli/test/commands/graph-cli-context.spec.ts:10` — `fn({} as CodeGraphProvider)`.
- **If the spec is right:** CLI tests should use a full `CodeGraphProvider` double like the SDK helper.
- **If CLI tests are adapter tests:** they only need `search` because `withProvider` is mocked; the assertion rule still names ports, and `CodeGraphProvider` is the surface under stub.

### T3. Windows drive-letter path branch not tested (medium)

- Spec: production path rules “MUST have tests that exercise the platform-specific branch, using `path.win32` or a stubbed `process.platform` when the host cannot run it natively.”
- Backslash wildcards are now tested. No related search/selector test feeds `C:\...`.
- See cross-platform D3.

### T4. Hardcoded POSIX fixture roots in SDK and CLI search tests (low)

- `run-graph-search.spec.ts` builds config with `projectRoot: '/repo'`.
- `graph-search.spec.ts` mock config uses `/project/...`.
- `graph-cli-context.spec.ts` bootstrap fixture uses `/repository`.
- Spec forbids hardcoded POSIX absolute temp paths such as `/tmp` when asserting host paths. These fixtures are logical projection inputs, not `os.tmpdir()` results.
- **If fixtures never hit host FS APIs:** acceptable.
- **If projection uses host `relative`/`join`:** `/repo` can still work on Windows as a POSIX-looking absolute path under some Node path interpretations, but it is not a host-native fixture.

### T5. Lone CR tests assert non-equivalence with LF (medium) — same deferred conflict as cross-platform D1

- **Testing global:** “When logical text identity matters (content hashes, “already installed” marker files), tests and production helpers under test MUST treat CRLF and lone CR as equivalent to LF.” Also: tests MUST verify `_global/cross-platform`.
- **Change tests:** `given lone CR content, when file search runs, then the match stays on line 1 with startColumn 2` asserts lone CR is not a line break, so lone-CR text is not equivalent to LF text `ab\nneedle`.
- **If the testing/cross-platform globals are right:** these tests lock in a portability violation.
- **If the change spec is right:** source-content locations are a scoped exception; hash/marker identity remains with the globals. The tests correctly lock the scoped rule.
- User deferred fixing the global; still reported.

### T6. `cli:graph-search` verify scenarios use hardcoded POSIX paths (low)

- Verify: `--config /tmp/other/specd.yaml` and `--path /tmp/repo`.
- Testing global forbids hardcoded POSIX absolute temp paths in tests.
- **If scenarios are illustrative CLI input:** acceptable as spec examples.
- **If tests copy those strings as host paths:** they would violate this testing global. Current CLI tests mock context resolution rather than opening `/tmp`.

## Test Coverage

Covered well:

- Unified search, filePattern on symbols/files/documents, project-relative wildcards
- Backslash wildcard matching at the use case
- CRLF/LF/lone CR source-file ranges and snippets (change-spec rule)
- CLI compact vs detailed, `--file` vs `--files`, GRAPH_BUSY / STALE exit 3
- SDK path projection, aliases, otherMatches, caller-owned provider
- Process-level `--format json --format invalid` structured `INVALID_FORMAT`
- Derived `{configPath}/graph` assertions in config-loader tests

## Missing Tests

- Windows drive-letter `--file`
- Case-different exact `--file`
- SQLite/contract backslash `filePattern`
- `graph search --format json` invalid `--kind` asserting preserved `CLI_VALIDATION_ERROR` (text stderr is asserted)
- TOON structured error for host-context failure (`withProvider` test covers JSON only)
- Full provider mock in CLI search tests
- Given/When/Then rename is process, not a missing assertion

## Spec Dependency Chain

- Testing depends on architecture, conventions, and cross-platform.
- Change verify scenarios for source line endings are implemented as Vitest tests with explicit assertions.
- `cli:graph-search` verify uses POSIX paths such as `--config /tmp/other/specd.yaml`. That is a change-spec example, and it sits uneasily with this testing global’s ban on hardcoded POSIX temp paths (T6).
- Testing’s CRLF/CR identity rule conflicts with the change-spec lone-CR non-break (T5).

## Summary counts

- Requirements reviewed: 9
- Fully conformant: 3
- Partial: 6
- Discrepancies: 6
- Missing tests: 6

---

# Spec: default:\_global/docs

## Requirements Summary (relevant subset + full consistency check)

Docs live under `docs/`. CLI commands have `docs/cli/` pages. Output-contract changes update docs in the same change. `docs/cli/cli-reference.md` stays aligned. Guide pages carry frontmatter. Code Graph search is documented. Configuration docs must match implementation. SDK collection docs (`docs/code-graph/`) need frontmatter. JSDoc on symbols.

Audit focus: CLI graph search docs; graph storage path `{configPath}/graph`; isolated-index `storageRoot`; line-ending and `--file` contract.

Full consistency check: `cli:graph-search` requires `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` to document compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted`/`omittedCounts`, and `--file` for symbols, source files, and documents.

## Implementation Status relative to this change

| Surface                                  | Status                                           | Evidence                                                                                                                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/cli/graph.md` search options       | Updated                                          | Documents `--files` vs `--file`, documents category, `--docs`, `--detailed`, compact schema, `otherMatches`, `omitted` vs `omittedCounts`, LF/CRLF/lone CR. Frontmatter present. Intro now names symbols, files, specifications, and documents. |
| `docs/cli/cli-reference.md` graph search | Updated                                          | Same contract: `--file` filters symbols, source files, and documents; compact vs detailed omission keys; line endings; documented `packages/sdk/**` example.                                                                                    |
| `docs/guide/code-graph.md`               | Updated                                          | `--file` filter, compact selectors, `--docs`/`--detailed`, source-file `line`/`col`/`text`, LF/CRLF/lone CR. Frontmatter present. Storage sentence: “stores the graph in `.specd/config/graph/`”.                                               |
| `docs/guide/configuration.md`            | Aligned to merged config                         | Documents `{configPath}/graph` and `{configPath}/tmp`.                                                                                                                                                                                          |
| `docs/code-graph/services.md`            | Frontmatter present; storageRoot example updated | Isolated-index example `storageRoot: '/absolute/path/to/.specd/config'`. Matches CLI `storageRoot: context.config.configPath`.                                                                                                                  |
| `docs/sdk/index.md`                      | storageRoot example updated                      | `storageRoot: '.specd/config'`.                                                                                                                                                                                                                 |
| JSDoc on touched search symbols          | Present on inspected functions                   | Search helpers, provider.search, runGraphSearch, withProvider, formatFromArgv. `CliErrorOptions` has an empty description block. See docs/eslint note.                                                                                          |

CLI graph search docs (excerpt):

```117:117:docs/cli/graph.md
| `--file <path>`               | Filter symbols, source files, and documents by path (supports `*` wildcards). A wildcard matches the canonical graph path or `projectRelativePath`. |
```

Merged `core:config` (change preview) now says:

- `{configPath}/graph` — graph persistence root
- `{configPath}/tmp` — temporary scratch directory

Archived `specs/core/config/spec.md` and `verify.md` still say `{specdPath}/graph`. This audit uses the merged preview, as instructed.

Implementation:

- `createCodeGraphProvider(SpecdConfig)` sets store `storagePath` to `config.configPath`
- SQLite opens `join(storagePath, 'graph')` → `{configPath}/graph`
- Isolated index lock: `join(resolve(storagePath), 'graph', 'index.lock')`
- CLI `graph index` passes `storageRoot: context.config.configPath` (`.specd/config` by default)

## Discrepancies

### D5. Guide storage sentence uses the default expansion, not `{configPath}/graph` (low)

- `docs/guide/code-graph.md:61` — “stores the graph in `.specd/config/graph/`”.
- That equals `{configPath}/graph` only for default `specdPath`. `docs/guide/configuration.md` correctly uses `{configPath}/graph`.
- **If guide docs may use defaults:** acceptable for the common layout.
- **If configuration parameters must match implementation for custom `specdPath`:** the guide should name `{configPath}/graph`.

### D6. Guide compact `omitted` wording omits the empty-key MAY (low)

- `docs/cli/graph.md` and `docs/cli/cli-reference.md` document that compact JSON/TOON MAY omit `omitted` when every count is zero and there is no `expandCommand`.
- `docs/guide/code-graph.md:242-247` says compact JSON/TOON “Includes an `omitted` object reporting non-zero omitted counts” and does not mention the MAY-omit-empty-key rule.
- Change spec `cli:graph-search` requires those three documents to describe compact JSON/TOON omission as `omitted`. The guide does that, and is silent on the empty-key MAY.
- **If silence is acceptable:** the MAY is optional behaviour already documented in the CLI pages.
- **If the three named docs must stay aligned:** the guide should mention the empty-key MAY.

### D7. Guide search section does not repeat the `packages/sdk/**` example (low)

- Design/docs check asked to keep the documented `packages/sdk/**` example on the guide.
- `docs/cli/cli-reference.md:1517` still has `specd graph search "implementation review" --files --file "packages/sdk/**" --snippet`.
- Grep of `docs/guide/code-graph.md` found no `packages/sdk/**`.
- **If the CLI reference is the example owner:** the contract is still documented.
- **If the guide must keep the example:** add it back to the search section.

### D8. Archived `core:config` verify still names `{specdPath}/graph` (info / workflow)

- Merged change preview verify scenarios now say `{configPath}/graph`.
- Archived `specs/core/config/spec.md` and `verify.md` still say `{specdPath}/graph`.
- Expected until archive; not an implementation bug. Reviewers using `specs show` without preview will see the old path.
- Docs global requires configuration guide parameters to match core implementation. `configuration.md` matches merged `core:config` and the live store path.

### D9. Structured CLI error contract is not documented on the touched CLI pages (low / baseline)

- This change fixed the global CLI error path so `--format json|toon` emits structured stdout.
- Grep of `docs/cli/graph.md` and `docs/cli/cli-reference.md` found no `INVALID_FORMAT` / structured-error contract text.
- **If docs must describe every user-visible CLI contract changed in the same change:** add a short structured-error note.
- **If structured errors are owned by `cli:entrypoint` docs elsewhere:** the search pages can stay focused on search output. `_global/docs` still says output-contract changes update the corresponding CLI docs in the same change.

## Test Coverage

Docs alignment is review-based. CLI help schema in `search.ts` includes compact fields. `graph-search.spec.ts` asserts help enumerates `declarationText` and the exact schema header.

## Missing Tests

- No automated docs test asserts `storageRoot` examples against `configPath` vs `{configPath}/graph`.
- No docs test asserts guide storage path wording or the empty-`omitted` MAY.

## Spec Dependency Chain

- Docs depends on conventions.
- `cli:graph-search` requires `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` to document compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted`/`omittedCounts`, and `--file` for symbols, source files, and documents. Those three files currently do so, with the guide gaps in D6/D7.
- `core:config` merged derived directories match configuration.md and the live store path `{configPath}/graph`.
- services.md / sdk index `storageRoot` examples now name `.specd/config`, matching `configPath` rather than `{configPath}/graph`. Previous high-severity storageRoot mismatch is no longer present.
- Docs global requires configuration guide parameters to match core implementation. configuration.md matches merged `core:config`. Archived spec does not, until the change is archived.

## Summary counts

- Requirements reviewed: 16 (docs global is large; scored those relevant to this change plus obvious touched-file issues)
- Conformant / updated: 12
- Discrepancies: 5 (4 low, 1 info)
- Missing tests: 2

---

# Spec: default:\_global/error-handling-conventions

## Requirements Summary (relevant subset + full consistency check)

User-facing errors follow the Specd Error Contract (`specd: true`, `code`, message). Core owns `SpecdError`. Packages extend it. Codes are `UPPER_SNAKE_CASE`. Messages are actionable. CLI structured formats emit machine-readable errors. `INVALID_FORMAT` is the format-validation code.

Full consistency check: `cli:entrypoint` (no-op preview) requires typed validation errors and JSON/TOON structured stdout. `cli:graph-cli-context` requires format-aware reporting when SDK host-context construction fails. This change implements that global CLI path.

## Implementation Status relative to this change

| Path                     | Status                                          | Evidence                                                                                                                                                                                                                                                  |
| ------------------------ | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invalid `--format`       | Implemented                                     | `parseFormat` throws `InvalidFormatError` with code `INVALID_FORMAT`. `graph search` calls `parseFormat(opts.format)` first. Process-level `index.ts` catches `parseAsync` failures and `handleError`s them using `formatFromArgv`.                       |
| Process format discovery | Implemented with a structured-format preference | `formatFromArgv` prefers the last `json` or `toon` value so `--format json --format invalid` still emits structured stdout. See E3.                                                                                                                       |
| CLI validation           | Implemented                                     | `--spec-content` with text, bad `--limit`, `--config`+`--path`, invalid `--kind` go through `cliError` / typed errors. Invalid `--kind` throws `CliValidationError` (`CLI_VALIDATION_ERROR`); `search.ts` preserves typed Specd errors via `handleError`. |
| Provider failures        | Implemented                                     | `withProvider` catches and `handleError(err, format)`. Search tests expect exit 3 for open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`.                                                                                                                 |
| Host-context failure     | Implemented                                     | `withProvider` builds host context inside `try` and reports with the active format.                                                                                                                                                                       |
| Structured output        | Implemented                                     | `cliError` writes `{ result, code, message, exitCode }` for json/toon. `handleError` recognizes `specd: true`.                                                                                                                                            |
| Package error base       | Implemented                                     | `InvalidFormatError` and `CliValidationError` extend `SpecdCliError` extends `SpecdError` (via `@specd/sdk`).                                                                                                                                             |

```22:26:packages/cli/src/formatter.ts
export function parseFormat(raw: string): OutputFormat {
  if (!VALID_FORMATS.includes(raw)) {
    throw new InvalidFormatError(`invalid format '${raw}' — must be one of: text, json, toon`)
  }
  return raw as OutputFormat
}
```

```14:36:packages/cli/src/index.ts
function formatFromArgv(argv: readonly string[]): string | undefined {
  let format: string | undefined
  let structuredFormat: string | undefined
  ...
  return structuredFormat ?? format
}

const program = createProgram()
program.parseAsync(process.argv).catch((err: unknown) => {
  handleError(err, formatFromArgv(process.argv))
})
```

```35:42:packages/cli/src/commands/graph/with-provider.ts
  try {
    const ctx = options?.host ?? (await createGraphHostContext(config, options?.kernel))
    await withOpenGraphProvider(ctx, fn, {
      ...(options?.beforeOpen !== undefined ? { beforeOpen: options.beforeOpen } : {}),
    })
  } catch (err) {
    handleError(err, format)
  }
```

`cli:graph-cli-context` merged preview requires format-aware reporting when SDK host-context construction fails. Test: `reports host-context construction failure as structured JSON`.

## Discrepancies

### E1. `cliError` default code is `CLI_ERROR` (low / likely acceptable)

- Search validation uses `cliError(...)` without a dedicated code (`--limit`, `--spec-content`, mutual exclusion).
- Global: codes unique and `UPPER_SNAKE_CASE`. `CLI_ERROR` satisfies the shape.
- **If every validation needs a specific code:** these paths are underspecified.
- **If `CLI_ERROR` is the CLI catch-all:** conformant. `INVALID_FORMAT` and `CLI_VALIDATION_ERROR` remain specific.

### E2. Search use case empty-query returns empty results rather than a typed error (info)

- Not a user-facing CLI path by itself; CLI requires `<query>`. No convention break observed.

### E3. `formatFromArgv` prefers json/toon over a later invalid format (low / interpretation)

- Design originally said last `--format` wins.
- Implementation prefers the last `json` or `toon` so `--format json --format invalid` still emits structured stdout. Process test asserts that.
- `cli:entrypoint` verify: invalid format with `--format json` emits structured stdout and `INVALID_FORMAT`.
- **If last-wins is the contract:** a later `invalid` would suppress structured stdout, and the process test would be documenting a special case.
- **If structured reporting should survive a later invalid flag:** current preference matches the verify scenario and the user-facing structured-error requirement.

### E4. `cli:entrypoint` says errors always go to stderr, while structured errors also go to stdout (info / pre-existing spec tension)

- Entrypoint: “Errors always go to stderr as plain `error:` or `fatal:` text” and also “JSON format produces structured error on stdout”.
- Implementation writes both stderr text and, for json/toon, structured stdout.
- **If stderr-only is literal:** structured stdout violates the first sentence.
- **If the structured-error requirement is additive:** current dual-write is the intended CLI contract. This change did not introduce the dual-write; it made format discovery work for process-level throws.

No touched production path throws a bare `Error` for expected search validation.

## Test Coverage

- `formatter.spec.ts` / `handle-error.spec.ts` cover `INVALID_FORMAT` and structured json/toon.
- Process-level test: `graph search kernel --format json --format invalid` emits structured JSON with `INVALID_FORMAT`.
- `graph-search.spec.ts` covers invalid `--limit`/`--kind`/`--category`/`--spec-content` and provider busy/stale exit 3.
- `graph-cli-context.spec.ts` covers structured JSON for host-context failure before open.

## Missing Tests

- `graph search --kind unknownKind --format json` asserting preserved `CLI_VALIDATION_ERROR` on stdout.
- TOON structured error for host-context failure (`withProvider` test covers JSON only).
- Process-level `--format toon --format invalid`.

## Spec Dependency Chain

- Error-handling depends on conventions.
- `cli:entrypoint` depends on this global. Preview is no-op; search still uses shared formatter/`handleError`.
- `cli:graph-cli-context` format-aware host-context failure matches this global’s structured CLI errors.
- Change specs do not introduce a new error class in the touched search files.

## Summary counts

- Requirements reviewed: 7
- Conformant: 5
- Discrepancies: 2 low + 2 info
- Missing tests: 3

---

# Spec: default:\_global/eslint

## Requirements Summary (relevant subset + full consistency check)

ESLint enforces no `any`, named exports, explicit public return types, kebab-case filenames, JSDoc on functions/classes/types, and layer import boundaries.

Full consistency check: ESLint depends on conventions. Change specs do not relax lint rules.

## Implementation Status relative to this change

Inspected touched production files:

- No `any` / default export
- Filenames kebab-case
- Public functions inspected have return types and JSDoc (`@param` / `@returns` where applicable)
- `application/use-cases/search-code-graph.ts` does not import infrastructure or composition
- `infrastructure/sqlite/sqlite-graph-database.ts` does not import composition
- `composition/code-graph-provider.ts` imports application + infrastructure, which composition may do

ESLint config enables type-aware lint for `packages/*/src/**/*.ts` and jsdoc plugin. This audit did not re-run `pnpm lint`; findings are from source inspection.

`row.kind as never` is not an ESLint `no-explicit-any` hit.

## Discrepancies

### L1. Empty JSDoc on `CliErrorOptions` (low)

- `packages/cli/src/handle-error.ts:12-14` has `/**\n *\n */` above `interface CliErrorOptions`.
- ESLint JSDoc rule requires a description of what the symbol represents.
- **If lint is the gate:** this should fail or be filled in. The file is on the error-handling path touched by this change, even though design said mapping stays unchanged.
- **If the empty block is accepted because members have comments:** the interface-level description is still missing.

JSDoc completeness of every private helper in the 5k-line SQLite file was not exhaustively line-checked. Spot checks of the new file-pattern helpers show JSDoc.

## Test Coverage

ESLint exempts `test/**/*.spec.ts` from JSDoc. N/A.

## Missing Tests

- N/A (lint gate, not unit tests)

## Spec Dependency Chain

- ESLint depends on conventions.
- Layer-boundary lint matches architecture and the actual search-file imports.
- Change specs do not relax lint rules.

## Summary counts

- Requirements reviewed: 6
- Conformant on inspected touched files: 5
- Discrepancies: 1 (low)
- Missing tests: 0

---

# Spec: default:\_global/logging

## Requirements Summary (relevant subset + full consistency check)

Logging interface compatible with console methods; `log` aliases `info`; fatal/trace mapping; level semantics; production code should use the logging abstraction rather than global `console`.

Full consistency check: change specs do not introduce logging requirements that conflict with this global.

## Implementation Status relative to this change

- Touched production files (`search-code-graph.ts`, `sqlite-graph-database.ts`, `code-graph-provider.ts`, `search.ts`, `with-provider.ts`, `index.ts`, `run-graph-search.ts`, `handle-error.ts`) contain no `console.log/warn/error/debug/info`.
- `handleError` uses `Logger.error` for unexpected failures.
- Search is a query path; it does not add a new logger.
- Docs examples in `docs/code-graph/services.md` and `docs/sdk/index.md` show `console.log(progress)` in a host snippet. That is documentation of host presentation, not production package logging.

## Discrepancies

None in touched production code.

## Test Coverage

N/A for this change’s search path.

## Missing Tests

- None for this change.

## Spec Dependency Chain

- Logging has no spec dependencies.
- Change specs do not introduce logging requirements that conflict with this global.
- CLI search writes results through `output()` / formatter, not `console`.

## Summary counts

- Requirements reviewed: 5
- Conformant / N/A: 5
- Discrepancies: 0
- Missing tests: 0

---

# Spec: default:\_global/continuous-integration

## Requirements Summary (relevant subset + full consistency check)

Tracked `.github/workflows/ci.yml`; same job on macOS, Ubuntu, and Windows; PR + `main`; pnpm 10.6.5, Node 22, frozen lockfile; `pnpm build`, `pnpm typecheck`, `pnpm test`; listed packages including core, cli, code-graph, sdk; no mcp/public-web.

Full consistency check: CI depends on testing + cross-platform. Change specs do not alter CI.

## Implementation Status relative to this change

This change does not modify CI files. Current workflow matches the spec:

```9:28:.github/workflows/ci.yml
jobs:
  check:
    strategy:
      fail-fast: false
      matrix:
        os: [macos-latest, ubuntu-latest, windows-latest]
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10.6.5
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - run: pnpm typecheck
      - run: pnpm test
```

Root `package.json` `test` filters the packages named by the spec, including `@specd/cli`, `@specd/code-graph`, and `@specd/sdk`. `.gitignore` re-includes `.github/workflows/`.

The three-OS matrix is the enforcement gate for `_global/cross-platform`. Backslash wildcard tests now exist, so a Windows `\` selector bug is more likely to be caught if those tests run on Windows. Drive-letter absolute `--file` and case-different exact selectors are still untested, so those Windows-only bugs can still pass CI (see cross-platform D2/D3 / testing T3). That is a test-design gap, not a workflow-file violation.

## Discrepancies

None in the workflow file for this change.

Residual risk: CI cannot enforce untested Windows drive-letter or case-different exact selectors.

## Test Coverage

CI runs the Vitest suites that contain the new CRLF, filePattern, backslash, and structured-error tests.

## Missing Tests

- Same Windows drive-letter / case-different selector tests listed under testing/cross-platform. CI itself is not missing a job.

## Spec Dependency Chain

- CI depends on testing + cross-platform. Change specs do not alter CI.
- No change-spec requirement contradicts the workflow.

## Summary counts

- Requirements reviewed: 6
- Conformant: 6
- Discrepancies: 0 workflow; 1 residual enforcement risk carried from testing
- Missing tests: 0 CI-specific

---

# Batch totals

| Spec                       | Reviewed | Conformant / N/A | Discrepancies | Missing tests |
| -------------------------- | -------: | ---------------: | ------------: | ------------: |
| architecture               |       14 |               14 |             0 |             0 |
| conventions                |       10 |                8 |             3 |             0 |
| cross-platform             |       10 |                6 |             4 |             5 |
| testing                    |        9 |                3 |             6 |             6 |
| docs                       |       16 |               12 |             5 |             2 |
| error-handling-conventions |        7 |                5 |             4 |             3 |
| eslint                     |        6 |                5 |             1 |             0 |
| logging                    |        5 |                5 |             0 |             0 |
| continuous-integration     |        6 |                6 |             0 |             0 |
| **Total**                  |   **83** |           **64** |        **23** |        **16** |

Discrepancy counts include interpretation/info items so both readings stay visible. Highest-signal items are listed below.

## Highest-signal findings

1. **Lone CR line model (cross-platform D1, testing T5, medium, deferred).** Global parse rule and testing identity rule say CRLF, lone CR, and LF are equivalent. `cli:graph-search` scopes file search so a lone CR is not a line break. Code, tests, and the three search docs follow the change spec. User deferred fixing the global; still reported with both interpretations.
2. **Exact `--file` lookup is case-sensitive (cross-platform D2, medium).** Wildcard matching is case-insensitive. Exact selector rewrite uses SQL `project_relative_path = ?`. Global case-sensitivity rule says case-different paths must not be treated as distinct files on Windows/macOS.
3. **Windows drive-letter `--file` untested (cross-platform D3, testing T3, medium).** Backslash wildcards are now tested. Drive-letter absolute selectors and `path.win32` coverage are still absent.
4. **CLI tests use partial provider mocks (testing T2, medium).**
5. **Guide docs gaps (docs D6/D7, low).** Guide compact `omitted` prose omits the empty-key MAY; guide search section does not repeat the `packages/sdk/**` example.
6. **Given/When/Then naming incomplete (testing T1, low).** New CRLF and some `--file` tests comply; most older related tests do not.

## Change-spec vs global consistency (batch)

- Merged `core:config` `{configPath}/graph` matches implementation and `docs/guide/configuration.md`. Archived spec/verify still say `{specdPath}/graph` until archive.
- Merged `cli:graph-search` docs requirements are largely met in the three required CLI/guide files. Lone-CR non-break is now documented there, which records the scoped exception and still conflicts with a literal `_global/cross-platform` reading.
- `sdk:run-graph-search` and `cli:entrypoint` previews are no-ops. SDK search still projects `projectRelativePath` and normalizes separators for otherMatches keys. Entrypoint structured-error requirements are implemented on the global CLI path.
- `document-model` / `graph-store` / `composition` filePattern rules match implementation for `/` paths and project-relative wildcards. Implementation also normalizes `\`, which supports cross-platform logical identifiers.
- `cli:graph-cli-context` host-context format-aware reporting matches error-handling and is tested for JSON.

## Resolved since the previous globals partial (20261223-235704)

- Isolated-index `storageRoot` examples now point at `.specd/config` / `configPath`, matching CLI and lock-path derivation.
- `docs/cli/graph.md` search intro now names documents.
- Backslash wildcard `--file` now has use-case matching coverage and a CLI forwarding test.
- Process-level structured `INVALID_FORMAT` coverage now exists.

## Method notes

- Read-only. No source or spec files modified.
- Graph search/impact used for symbol and file navigation.
- Change-spec content taken from `changes spec-preview`, not archived `specs show`, where they differ.
- Lint was not re-run; ESLint findings are from source inspection.
