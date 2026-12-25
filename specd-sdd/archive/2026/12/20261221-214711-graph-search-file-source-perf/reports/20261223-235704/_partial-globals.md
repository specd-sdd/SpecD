# Partial audit: project-wide globals

- Change: `graph-search-file-source-perf`
- Mode: change audit (globals batch)
- Spec fetch: `node packages/cli/dist/index.js specs show <specId> --format toon`
- Change specs: `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format toon`
- Neither archived specs nor code is treated as source of truth. Discrepancies list both interpretations.
- Scope: implementation and docs touched by this change, plus consistency of change-spec previews against these globals.
- Graph: current; no reindex.

Touched surfaces verified:

- `packages/code-graph/src/application/use-cases/search-code-graph.ts`
- `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`
- `packages/code-graph/src/composition/code-graph-provider.ts`
- `packages/code-graph/src/application/services/resolve-graph-selector.ts` (exact `--file` normalization)
- `packages/cli/src/commands/graph/search.ts`
- `packages/cli/src/commands/graph/with-provider.ts`
- `packages/cli/src/index.ts`
- `packages/sdk/src/orchestration/run-graph-search.ts`
- `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md`, `docs/code-graph/services.md`
- related tests under `packages/code-graph/test`, `packages/cli/test`, `packages/sdk/test`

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

## Requirements Summary

Hexagonal layers (`domain` / `application` / `infrastructure` / `composition`), application uses ports only, composition is the only layer that may import infrastructure, adapter packages contain no business logic, manual DI, curated public barrels, CLI/MCP hosts import `@specd/sdk` rather than mixing `@specd/core` and `@specd/code-graph`.

Relevant to this change: search orchestration lives in `@specd/code-graph` application + composition; CLI is a delivery adapter; SDK orchestrates host search.

## Implementation Status

| Requirement                                | Status                               | Evidence                                                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Layered structure                          | Implemented                          | `SearchCodeGraph` is in `application/use-cases`; SQLite matcher is in `infrastructure/sqlite`; `CodeGraphProviderImpl.search` is in `composition`.                                                                             |
| Domain purity                              | N/A for new search files             | Touched search use case does not add domain I/O.                                                                                                                                                                               |
| Application uses ports only                | Implemented                          | `search-code-graph.ts` imports `GraphStore` from `domain/ports/graph-store.js`. No `infrastructure/` import.                                                                                                                   |
| Composition wires adapters                 | Implemented                          | `code-graph-provider.ts` constructs `SearchCodeGraph` and may import infrastructure lock helpers.                                                                                                                              |
| Adapter packages contain no business logic | Implemented with presentation caveat | `packages/cli/src/commands/graph/search.ts` delegates to `runGraphSearch` from `@specd/sdk`. Ranking, file-pattern matching, and limits stay in Code Graph. Compact projection lives in CLI `compact-views.ts` (presentation). |
| Manual DI                                  | Implemented                          | Use case constructed with store; CLI/SDK open provider through SDK helpers.                                                                                                                                                    |
| No circular package deps                   | Implemented                          | `@specd/cli` depends on `@specd/sdk`; `@specd/sdk` depends on `@specd/core` and `@specd/code-graph`. CLI `package.json` has no `@specd/core` or `@specd/code-graph`.                                                           |
| Curated public entry points                | Implemented                          | CLI source imports search types from `@specd/sdk`.                                                                                                                                                                             |
| YAML validation at infrastructure boundary | N/A                                  | This change does not add YAML readers.                                                                                                                                                                                         |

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

## Test Coverage

- Application search tests use an in-memory store double (`packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`).
- Composition tests cover unified `provider.search` and exact file/document selector normalization (`packages/code-graph/test/composition/code-graph-provider.spec.ts`).
- CLI tests mock `withProvider` and assert one `runGraphSearch`/`provider.search` call.

## Missing Tests

- No architecture-specific missing test beyond the layering already implied by existing unit/composition tests.

## Spec Dependency Chain / Change-spec consistency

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

## Requirements Summary

Strict TypeScript, ESM, named exports, kebab-case files, no `any`, explicit public return types, `SpecdError` for expected failures, underscore backing fields, lazy collection loading, immutability preference.

## Implementation Status

| Requirement           | Status                              | Evidence                                                                                                                                                                                           |
| --------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESM / kebab-case      | Implemented                         | Touched sources are `.ts` kebab-case; packages are `"type": "module"`.                                                                                                                             |
| Named exports         | Implemented                         | No `export default` in touched production files.                                                                                                                                                   |
| No `any`              | Implemented with a nearby assertion | Grep of touched production files found no `: any` / `as any`. `sqlite-graph-database.ts:1993` uses `row.kind as never` when applying kind filters. That is not `any`, but it bypasses kind typing. |
| Explicit return types | Implemented on inspected exports    | `SearchCodeGraph.execute`, `runGraphSearch`, `withProvider`, `parseFormat` have return types.                                                                                                      |
| Error types           | Implemented                         | CLI validation uses `cliError` / `InvalidFormatError`. Search use case does not throw generic `Error` for empty query; it returns empty categories.                                                |
| Lazy loading          | Conformant for search               | Search returns match rows/snippets by design; this is not a repository `list()`.                                                                                                                   |
| File naming of tests  | Implemented                         | Tests live under `test/` with `.spec.ts`.                                                                                                                                                          |

## Discrepancies

### C1. `as never` on SQLite kind filter (low)

- **Code:** `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:1993` — `options.kinds.includes(row.kind as never)`.
- **If conventions are right:** `row.kind` should be narrowed to `SymbolKind` without a blanket assertion.
- **If code is right:** SQLite row typing is wider than `SymbolKind`, and `as never` is a local escape that still avoids `any`.
- Pre-existing relative to file-pattern work; flagged because this file is in the touched set.

## Test Coverage

Convention rules are mainly compile/lint properties. Related tests exist and use Vitest `.spec.ts` files.

## Missing Tests

- None required specifically for conventions beyond lint/typecheck.

## Spec Dependency Chain / Change-spec consistency

- Change specs do not override kebab-case, ESM, or `SpecdError` rules.
- `cli:graph-search` validation failures are expected to exit through CLI error handling, consistent with conventions + error-handling globals.

## Summary counts

- Requirements reviewed: 10
- Implemented / conformant: 9
- Discrepancies: 1 (low)
- Missing tests: 0

---

# Spec: default:\_global/cross-platform

## Requirements Summary

Portable production behaviour on macOS, Linux, and Windows. Filesystem paths use `node:path`. Persisted/logical identifiers normalize to `/`. Text parsing treats CRLF, lone CR, and LF as equivalent. No hardcoded separators when building host paths.

Audit focus: `--file` / `filePattern` matching, `\` vs `/`, CRLF/LF, `node:path`.

## Implementation Status

| Concern                                     | Status                                                        | Evidence                                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logical path matching normalizes `\` to `/` | Implemented                                                   | Application, SQLite, in-memory test double, and SDK otherMatches all `replaceAll('\\','/')` or `replace(/\\/g,'/')` before compare.                |
| Host filesystem paths use `node:path`       | Implemented                                                   | `resolve-graph-selector.ts` uses `isAbsolute` + `relative`. SQLite store uses `join(storagePath, 'graph')`. SDK projection uses `relative`/`join`. |
| Exact selector path forms                   | Implemented                                                   | Composition resolves non-wildcard selectors through `resolveFileSelector`, which accepts canonical, project-relative, and absolute forms.          |
| Wildcard selectors stay patterns            | Implemented                                                   | `hasWildcard` treats `*`, `?`, `[` as patterns; matching is case-insensitive anchored glob after separator normalization.                          |
| CRLF vs LF for source-file ranges           | Implemented                                                   | `createLineIndex` treats `\n` as the line break and subtracts a preceding `\r` from the column.                                                    |
| Lone CR                                     | Implemented against the change spec; tension with this global | See D1.                                                                                                                                            |
| Case sensitivity of wildcards               | Implemented                                                   | Pattern compiled with `'i'`. Exact host-path identity is a separate selector-resolution path.                                                      |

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

```428:432:packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts
  async open(storagePath: string, runtime?: SqliteRuntimeDescriptor): Promise<void> {
    this.storagePath = storagePath
    this.graphDir = join(storagePath, 'graph')
    this.tmpDir = join(storagePath, 'tmp')
```

## Discrepancies

### D1. Lone CR: global “equivalent line endings” vs change-spec scoped rule (medium)

- **Global (`_global/cross-platform`, Line endings and encoding):** “Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.”
- **Change spec (`cli:graph-search` Requirement: Source line endings):** “A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line.” Verify scenario: `ab\rneedle` stays on line 1 with `startColumn` 2. The same requirement says hash/marker normalization remain owned by the global.
- **Code:** `createLineIndex` starts a new line only on `\n`. A lone CR stays in the line. Column math subtracts one if the previous code unit is `\r`. Tests in `search-code-graph.spec.ts` assert the change-spec behaviour.
- **If the global is right:** source-content search should treat lone CR as a line break, matching LF. Current ranges would be wrong for classic Mac / lone-CR files.
- **If the change spec is right:** this is an intentional scoped exception for source-content locations; the global still owns hashes and markers. The change spec itself records that split of ownership.
- Reviewer decision needed: keep the scoped exception, or amend the change spec to match the global.

### D2. Windows absolute / backslash `--file` selectors lack a host-path test (medium, coverage adjacent)

- Production code normalizes backslashes for logical matching and uses host `isAbsolute` for absolute selectors.
- On Windows, `C:\repo\packages\core\src\index.ts` is absolute; on POSIX hosts the same string is not absolute under host `path.isAbsolute`.
- `resolve-graph-selector.spec.ts` covers POSIX absolute `/project/packages/core/src/index.ts` only.
- Search/filePattern tests use forward-slash patterns only (`packages/sdk/**`, `*/composition/*`).
- **If the global/testing contract is right:** Windows drive-letter and backslash `--file` forms need a `path.win32` or Windows-host test.
- **If current tests are enough:** CI Windows job will execute the same tests, but those tests never feed backslash or drive-letter selectors, so a Windows-only selector bug can still ship.

### D3. `replaceAll('\\','/')` vs `node:path` (low / likely conformant)

- Global: code that builds, splits, or compares **filesystem** paths must use `node:path`; logical identifiers must be stored/compared with `/`.
- Search matchers compare graph logical paths and user selectors, not host filesystem walks. Normalizing `\` to `/` is the logical-identifier rule.
- **If someone reads the matcher as filesystem comparison:** it should use `node:path`.
- **If matchers are logical-path comparison:** current normalization is the required technique.

## Test Coverage

- LF/CRLF identity of source-file ranges, snippets, and lone-CR column: covered in `search-code-graph.spec.ts` (given/when/then names).
- Forward-slash wildcards and project-relative `filePattern`: covered in use-case, SQLite, and CLI tests.
- POSIX absolute selector: covered in `resolve-graph-selector.spec.ts`.

## Missing Tests

- Backslash `filePattern` (`packages\\sdk\\**` or `src\\foo.ts`) against stored `/` paths.
- Windows drive-letter absolute `--file` via `path.win32` on POSIX hosts.
- Exact `--file` with mixed separators after composition normalization.

## Spec Dependency Chain / Change-spec consistency

- `cli:graph-search` Source line endings intentionally scopes lone CR and points hash/marker rules back to this global. That is consistent internally, and inconsistent with a literal reading of the global parse rule (D1).
- `code-graph:graph-store` / `document-model` / `composition` require `filePattern` to match canonical path or `projectRelativePath`. They do not mention backslash normalization; implementation adds it, which supports this global.
- `core:config` merged preview now names `{configPath}/graph`. Implementation joins with `node:path`. Consistent with this global’s path-building rule.

## Summary counts

- Requirements reviewed: 10
- Conformant for touched search/path code: 7
- Discrepancies: 3 (1 medium spec-vs-global, 1 medium coverage/Windows, 1 low interpretation)
- Missing tests: 3

---

# Spec: default:\_global/testing

## Requirements Summary

Vitest only; tests in `test/` mirroring `src/`; unit tests mock ports; infrastructure tests use temp dirs; POSIX and Windows compatible; `node:path` in path tests; Given/When/Then names for behaviour tests; no snapshots; tests must also verify `_global/cross-platform` production rules.

## Implementation Status

| Requirement                            | Status      | Evidence                                                                                                                                                                                             |
| -------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest                                 | Implemented | Related tests import from `vitest`. Package test scripts run `vitest run`.                                                                                                                           |
| `test/` + `.spec.ts`                   | Implemented | e.g. `packages/cli/test/commands/graph-search.spec.ts`.                                                                                                                                              |
| No snapshots                           | Implemented | Repo grep found no `toMatchSnapshot` / `toMatchInlineSnapshot`.                                                                                                                                      |
| CRLF/LF identity tests                 | Implemented | Five given/when/then tests in `search-code-graph.spec.ts` (LF/CRLF ranges, lone CR, snippets, no-snippet ranges, mixed oracle).                                                                      |
| Path tests use portable selectors      | Partial     | Forward-slash and POSIX absolute selectors are tested. Backslash/Windows selectors are not.                                                                                                          |
| Given/When/Then names                  | Partial     | New line-ending and some filePattern tests use the pattern. Most older CLI/SDK/composition/SQLite tests do not.                                                                                      |
| Full port mocks                        | Partial     | SDK `createMockGraphProvider` uses `satisfies CodeGraphProvider`. CLI search tests pass `mockProvider as never`. Graph CLI context tests use `{} as CodeGraphProvider` and `as never` on a VCS stub. |
| Cross-platform production verification | Partial     | CRLF production rule is tested. Windows path branch is not exercised with `path.win32`.                                                                                                              |

Given/When/Then sample counts in related files:

| File                          | Tests | GWT names |
| ----------------------------- | ----- | --------- |
| `search-code-graph.spec.ts`   | 33    | 14        |
| `graph-search.spec.ts`        | 32    | 1         |
| `run-graph-search.spec.ts`    | 12    | 0         |
| `code-graph-provider.spec.ts` | 34    | 0         |
| `sqlite-graph-store.spec.ts`  | 66    | 0         |

## Discrepancies

### T1. Behaviour tests often omit Given/When/Then names (low)

- Spec: “Test descriptions follow the pattern `"given <state>, when <action>, then <outcome>"` for behaviour tests.”
- Many touched-area tests use prose names such as `delegates exactly once to unified Code Graph search...`.
- **If the spec is right:** rename behaviour tests.
- **If existing names are accepted as descriptive enough:** this is baseline naming debt, not a search-behaviour bug. New CRLF tests already follow the required pattern.

### T2. Partial provider mocks via `as never` / empty object (medium)

- Spec: “No partial mocks with `as unknown as Port`. If a port has 5 methods, the mock implements all 5”.
- `packages/cli/test/commands/graph-search.spec.ts:131` — `fn(mockProvider as never)` with a handful of methods.
- `packages/cli/test/commands/graph-cli-context.spec.ts:10` — `fn({} as CodeGraphProvider)`.
- **If the spec is right:** CLI tests should use a full `CodeGraphProvider` double like the SDK helper.
- **If CLI tests are adapter tests:** they only need `search` because `withProvider` is mocked; the assertion rule still names ports, and `CodeGraphProvider` is the surface under stub.

### T3. Windows path branch not tested (medium)

- Spec: production path rules “MUST have tests that exercise the platform-specific branch, using `path.win32` or a stubbed `process.platform` when the host cannot run it natively.”
- No related search/selector test feeds `\` or `C:\...`.
- See cross-platform D2.

### T4. Hardcoded POSIX fixture roots in SDK search tests (low)

- `run-graph-search.spec.ts` builds config with `projectRoot: '/repo'`.
- Spec forbids hardcoded POSIX absolute temp paths such as `/tmp` when asserting host paths. These fixtures are logical projection inputs, not `os.tmpdir()` results.
- **If fixtures never hit host FS APIs:** acceptable.
- **If projection uses host `relative`/`join`:** `/repo` can still work on Windows as a POSIX-looking absolute path under some Node path interpretations, but it is not a host-native fixture.

## Test Coverage

Covered well:

- Unified search, filePattern on symbols/files/documents, project-relative wildcards
- CRLF/LF/lone CR source-file ranges and snippets
- CLI compact vs detailed, `--file` vs `--files`, GRAPH_BUSY / STALE exit 3
- SDK path projection, aliases, otherMatches, caller-owned provider

## Missing Tests

- Windows/backslash `--file` and `filePattern`
- `graph search --format <invalid>` asserting `INVALID_FORMAT` (formatter tests cover `parseFormat` globally; graph-search.spec.ts does not)
- Full provider mock in CLI search tests
- Given/When/Then rename is process, not a missing assertion

## Spec Dependency Chain / Change-spec consistency

- Change verify scenarios for source line endings are implemented as Vitest tests with explicit assertions.
- `cli:graph-search` verify uses POSIX paths such as `--config /tmp/other/specd.yaml`. That is a change-spec example, and it sits uneasily with this testing global’s ban on hardcoded POSIX temp paths. Both interpretations: the scenario is illustrative CLI input, or the scenario should use a host temp path.
- Testing depends on architecture, conventions, and cross-platform; those dependencies are respected except for the Windows-branch gap.

## Summary counts

- Requirements reviewed: 9
- Fully conformant: 4
- Partial: 5
- Discrepancies: 4
- Missing tests: 3

---

# Spec: default:\_global/continuous-integration

## Requirements Summary

Tracked `.github/workflows/ci.yml`; same job on macOS, Ubuntu, and Windows; PR + `main`; pnpm 10.6.5, Node 22, frozen lockfile; `pnpm build`, `pnpm typecheck`, `pnpm test`; listed packages including core, cli, code-graph, sdk; no mcp/public-web.

## Implementation Status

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

Root `package.json` `test` filters the packages named by the spec, including `@specd/cli`, `@specd/code-graph`, and `@specd/sdk`.

The three-OS matrix is the enforcement gate for `_global/cross-platform`. Because search tests never feed Windows separators, a Windows-only `--file` bug could still pass CI (see cross-platform D2 / testing T3). That is a test-design gap, not a workflow-file violation.

## Discrepancies

None in the workflow file for this change.

Residual risk: CI cannot enforce untested Windows selector forms.

## Test Coverage

CI runs the Vitest suites that contain the new CRLF and filePattern tests.

## Missing Tests

- Same Windows selector tests listed under testing/cross-platform. CI itself is not missing a job.

## Spec Dependency Chain / Change-spec consistency

- CI depends on testing + cross-platform. Change specs do not alter CI.
- No change-spec requirement contradicts the workflow.

## Summary counts

- Requirements reviewed: 6
- Conformant: 6
- Discrepancies: 0 workflow; 1 residual enforcement risk carried from testing
- Missing tests: 0 CI-specific

---

# Spec: default:\_global/docs

## Requirements Summary

Docs live under `docs/`. CLI commands have `docs/cli/` pages. Output-contract changes update docs in the same change. `docs/cli/cli-reference.md` stays aligned. Guide pages carry frontmatter. Code Graph search is documented. Configuration docs must match implementation. SDK collection docs (`docs/code-graph/`) need frontmatter. JSDoc on symbols.

Audit focus: CLI graph search docs; graph storage path `{configPath}/graph`.

## Implementation Status

| Surface                                  | Status                         | Evidence                                                                                                                                                                                  |
| ---------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/cli/graph.md` search options       | Updated                        | Documents `--files` vs `--file`, documents category, `--docs`, `--detailed`, compact schema, `otherMatches`, `omitted` vs `omittedCounts`, LF/CRLF/lone CR. Frontmatter present.          |
| `docs/cli/cli-reference.md` graph search | Updated                        | Same contract: `--file` filters symbols, source files, and documents; compact vs detailed omission keys; line endings.                                                                    |
| `docs/guide/code-graph.md`               | Updated                        | `--file` filter, compact selectors, `--docs`/`--detailed`, source-file `line`/`col`/`text`, LF/CRLF. Frontmatter present. Storage sentence: “stores the graph in `.specd/config/graph/`”. |
| `docs/guide/configuration.md`            | Aligned to merged config       | Documents `{configPath}/graph` for persisted graph backend databases.                                                                                                                     |
| `docs/code-graph/services.md`            | Frontmatter present            | Isolated-index example `storageRoot: '/absolute/path/to/.specd/config/graph'`. See D4.                                                                                                    |
| JSDoc on touched search symbols          | Present on inspected functions | Search helpers, provider.search, runGraphSearch, withProvider.                                                                                                                            |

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
- Isolated index lock: `join(storagePath, 'graph', 'index.lock')`
- CLI `graph index` passes `storageRoot: context.config.configPath` (`.specd/config` by default)

## Discrepancies

### D4. Isolated-index `storageRoot` examples point at `{configPath}/graph` (high)

- **Docs:** `docs/code-graph/services.md:68` — `storageRoot: '/absolute/path/to/.specd/config/graph'`. Related: `docs/sdk/index.md:290` — `storageRoot: '.specd/config/graph'`.
- **API / implementation:** `RunIsolatedGraphIndexInput.storageRoot` is “Graph storage root used to derive the exclusive index lock.” Lock helper treats that root as store `storagePath` and appends `graph/index.lock`. CLI passes `config.configPath`, not `configPath/graph`.
- **Change design/tasks:** asked to replace `.specd/graph` with `.specd/config/graph` in the services example, without moving the database.
- **If `{configPath}/graph` is the persistence directory:** docs correctly name where SQLite files live, but they assign that directory to `storageRoot`, which the implementation treats as the parent (`configPath`). A host following the example would lock/open one directory too deep (`.../config/graph/graph`).
- **If `storageRoot` really should be the SQLite directory:** CLI `index-graph.ts` and `createCodeGraphProvider` would be wrong, and the live DB path would not match. Evidence from CLI tests (`storageRoot: config.configPath`) and `join(storagePath, 'graph')` supports the implementation, not the example.
- Same-change docs update improved the old `.specd/graph` example and still does not match the `storageRoot` contract.

### D5. Guide storage sentence uses the default expansion, not `{configPath}/graph` (low)

- `docs/guide/code-graph.md:61` — “stores the graph in `.specd/config/graph/`”.
- That equals `{configPath}/graph` only for default `specdPath`. `docs/guide/configuration.md` correctly uses `{configPath}/graph`.
- **If guide docs may use defaults:** acceptable for the common layout.
- **If configuration parameters must match implementation for custom `specdPath`:** the guide should name `{configPath}/graph`.

### D6. `docs/cli/graph.md` search intro omits documents (low)

- Line 103: “Perform full-text search across symbols, files, and specifications”
- Later sections document `--documents` and document `filePattern`.
- **If intro is stale:** update it to four categories.
- **If intro is historical shorthand:** later sections already carry the contract required by `cli:graph-search`.

### D7. Archived `core:config` verify still names `{specdPath}/graph` (info / workflow)

- Merged change preview verify scenarios now say `{configPath}/graph`.
- Archived `specs/core/config/verify.md` still says `{specdPath}/graph`.
- Expected until archive; not an implementation bug. Reviewers using `specs show` without preview will see the old path.

## Test Coverage

Docs alignment is review-based. CLI help schema in `search.ts` includes compact fields. `graph-search.spec.ts` asserts help enumerates `declarationText`.

## Missing Tests

- No automated docs test asserts `storageRoot` examples against `configPath` vs `{configPath}/graph`.
- No docs test asserts guide storage path wording.

## Spec Dependency Chain / Change-spec consistency

- `cli:graph-search` requires `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` to document compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted`/`omittedCounts`, and `--file` for symbols, source files, and documents. Those three files currently do so.
- `core:config` merged derived directories match configuration.md and the live store path `{configPath}/graph`.
- services.md / sdk index `storageRoot` examples conflict with that same `{configPath}` vs `{configPath}/graph` distinction (D4).
- Docs global requires configuration guide parameters to match core implementation. configuration.md matches merged `core:config`. Archived spec does not, until the change is archived.

## Summary counts

- Requirements reviewed: 16 (docs global is large; scored those relevant to this change plus obvious touched-file issues)
- Conformant / updated: 11
- Discrepancies: 4
- Missing tests: 2

---

# Spec: default:\_global/error-handling-conventions

## Requirements Summary

User-facing errors follow the Specd Error Contract (`specd: true`, `code`, message). Core owns `SpecdError`. Packages extend it. Codes are `UPPER_SNAKE_CASE`. Messages are actionable. CLI structured formats emit machine-readable errors. `INVALID_FORMAT` is the format-validation code.

## Implementation Status

| Path               | Status      | Evidence                                                                                                                                                                                                                       |
| ------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Invalid `--format` | Implemented | `parseFormat` throws `InvalidFormatError` with code `INVALID_FORMAT`. `graph search` calls `parseFormat(opts.format)` first. Process-level `index.ts` catches `parseAsync` failures and `handleError`s them using argv format. |
| CLI validation     | Implemented | `--spec-content` with text, bad `--limit`, `--config`+`--path`, invalid `--kind` go through `cliError` / typed errors.                                                                                                         |
| Provider failures  | Implemented | `withProvider` catches and `handleError(err, format)`. Search tests expect exit 3 for open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`.                                                                                      |
| Structured output  | Implemented | `cliError` writes `{ result, code, message, exitCode }` for json/toon. `handleError` recognizes `specd: true`.                                                                                                                 |
| Package error base | Implemented | `InvalidFormatError` extends `SpecdCliError` extends `SpecdError` (via `@specd/sdk`).                                                                                                                                          |

```22:26:packages/cli/src/formatter.ts
export function parseFormat(raw: string): OutputFormat {
  if (!VALID_FORMATS.includes(raw)) {
    throw new InvalidFormatError(`invalid format '${raw}' — must be one of: text, json, toon`)
  }
  return raw as OutputFormat
}
```

```40:42:packages/cli/src/commands/graph/with-provider.ts
  } catch (err) {
    handleError(err, format)
  }
```

`cli:graph-cli-context` merged preview requires format-aware reporting when SDK host-context construction fails. `withProvider` wraps `createGraphHostContext` in the same try/catch. Test: `reports host-context construction failure as structured JSON`.

## Discrepancies

### E1. `cliError` default code is `CLI_ERROR` (low / likely acceptable)

- Search validation uses `cliError(...)` without a dedicated code (`--limit`, `--spec-content`, mutual exclusion).
- Global: codes unique and `UPPER_SNAKE_CASE`. `CLI_ERROR` satisfies the shape.
- **If every validation needs a specific code:** these paths are underspecified.
- **If `CLI_ERROR` is the CLI catch-all:** conformant. `INVALID_FORMAT` remains specific.

### E2. Search use case empty-query returns empty results rather than a typed error (info)

- Not a user-facing CLI path by itself; CLI requires `<query>`. No convention break observed.

No touched production path throws a bare `Error` for expected search validation.

## Test Coverage

- `formatter.spec.ts` / `handle-error.spec.ts` cover `INVALID_FORMAT` and structured json.
- `graph-search.spec.ts` covers invalid `--limit`/`--kind`/`--category`/`--spec-content` and provider busy/stale exit 3.
- `graph-cli-context.spec.ts` covers structured JSON for host-context failure before open.

## Missing Tests

- `graph search --format xml` (or other invalid format) asserting `INVALID_FORMAT` on this command specifically.
- TOON structured error for host-context failure (`withProvider` test covers JSON only).

## Spec Dependency Chain / Change-spec consistency

- `cli:entrypoint` preview is no-op; search still uses shared formatter/handleError.
- `cli:graph-cli-context` format-aware host-context failure matches this global’s structured CLI errors.
- Change specs do not introduce a new error class in the touched search files.

## Summary counts

- Requirements reviewed: 7
- Conformant: 6
- Discrepancies: 1 low + 1 info
- Missing tests: 2

---

# Spec: default:\_global/eslint

## Requirements Summary

ESLint enforces no `any`, named exports, explicit public return types, kebab-case filenames, JSDoc on functions/classes/types, and layer import boundaries.

## Implementation Status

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

None observed in the touched files that would clearly fail the listed ESLint requirements.

JSDoc completeness of every private helper in the 5k-line SQLite file was not exhaustively line-checked. Spot checks of the new file-pattern helpers show JSDoc.

## Test Coverage

ESLint exempts `test/**/*.spec.ts` from JSDoc. N/A.

## Missing Tests

- N/A (lint gate, not unit tests)

## Spec Dependency Chain / Change-spec consistency

- ESLint depends on conventions. Change specs do not relax lint rules.
- Layer-boundary lint matches architecture and the actual search-file imports.

## Summary counts

- Requirements reviewed: 6
- Conformant on inspected touched files: 6
- Discrepancies: 0
- Missing tests: 0

---

# Spec: default:\_global/logging

## Requirements Summary

Logging interface compatible with console methods; `log` aliases `info`; fatal/trace mapping; level semantics; production code should use the logging abstraction rather than global `console`.

## Implementation Status

- Touched production files (`search-code-graph.ts`, `sqlite-graph-database.ts`, `code-graph-provider.ts`, `search.ts`, `with-provider.ts`, `index.ts`, `run-graph-search.ts`) contain no `console.log/warn/error/debug/info`.
- Search is a query path; it does not add a new logger.
- Docs examples in `docs/code-graph/services.md` show `console.log(progress)` in a host snippet. That is documentation of host presentation, not production package logging.

## Discrepancies

None in touched production code.

## Test Coverage

N/A for this change’s search path.

## Missing Tests

- None for this change.

## Spec Dependency Chain / Change-spec consistency

- Change specs do not introduce logging requirements that conflict with this global.
- CLI search writes results through `output()` / formatter, not `console`.

## Summary counts

- Requirements reviewed: 5
- Conformant / N/A: 5
- Discrepancies: 0
- Missing tests: 0

---

# Batch totals

| Spec                       | Reviewed | Conformant / N/A | Discrepancies | Missing tests |
| -------------------------- | -------: | ---------------: | ------------: | ------------: |
| architecture               |       14 |               14 |             0 |             0 |
| conventions                |       10 |                9 |             1 |             0 |
| cross-platform             |       10 |                7 |             3 |             3 |
| testing                    |        9 |                4 |             4 |             3 |
| continuous-integration     |        6 |                6 |             0 |             0 |
| docs                       |       16 |               11 |             4 |             2 |
| error-handling-conventions |        7 |                6 |             1 |             2 |
| eslint                     |        6 |                6 |             0 |             0 |
| logging                    |        5 |                5 |             0 |             0 |
| **Total**                  |   **83** |           **68** |        **13** |        **10** |

## Highest-signal findings

1. **Docs `storageRoot` examples vs `{configPath}/graph` (docs D4, high).** Persistence directory is `{configPath}/graph`. Isolated-index `storageRoot` in CLI is `configPath`. `docs/code-graph/services.md` and `docs/sdk/index.md` pass `.specd/config/graph` as `storageRoot`.
2. **Lone CR line model (cross-platform D1, medium).** Global parse rule vs `cli:graph-search` scoped “lone CR is not a line break”. Code and tests follow the change spec.
3. **Windows `--file` / backslash selectors untested (cross-platform D2, testing T3, medium).** Production normalizes `\` to `/`; tests only use `/` and POSIX absolute paths.
4. **CLI tests use partial provider mocks (testing T2, medium).**
5. **Given/When/Then naming incomplete (testing T1, low).** New CRLF tests comply; most older related tests do not.

## Change-spec vs global consistency (batch)

- Merged `core:config` `{configPath}/graph` matches implementation and `docs/guide/configuration.md`. Archived spec/verify still say `{specdPath}/graph` until archive.
- Merged `cli:graph-search` docs requirements are largely met in the three required CLI/guide files.
- `sdk:run-graph-search` and `cli:entrypoint` previews are no-ops; SDK search still projects `projectRelativePath` and normalizes separators for otherMatches keys.
- `document-model` / `graph-store` / `composition` filePattern rules match implementation for `/` paths; they do not document backslash normalization, which the implementation adds for portability.

## Method notes

- Read-only. No source or spec files modified.
- Graph search/impact used for symbol and file navigation.
- Change-spec content taken from `changes spec-preview`, not archived `specs show`, where they differ.
