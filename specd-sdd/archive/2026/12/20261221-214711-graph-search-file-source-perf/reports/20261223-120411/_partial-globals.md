# Partial compliance audit: core:config, global specs, and listed dependencies

- **Change:** `graph-search-file-source-perf`
- **Change path:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **Report dir:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf/reports/20261223-120411`
- **Mode:** change-scoped audit of `core:config` plus assigned globals/dependencies
- **CLI:** `node packages/cli/dist/index.js ...`
- **Graph:** `state: current`, `stale: false`, `lastIndexedRef: f0a04e4ad`
- **Working tree:** implementation, tests, and docs for this change are uncommitted. Graph queries were used for discovery; source, tests, and docs were then read from the working tree.
- **Audit rule:** neither spec nor code is treated as automatically correct. Discrepancies list both interpretations.
- **User decision already recorded:** file-search line endings are a scoped `cli:graph-search` rule. Lone CR is **not** a line break because Tree-sitter does not treat CR as a line break. `default:_global/cross-platform` says text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. This tension is reported below with both sides. It is **not** treated as a newly introduced implementation bug: file search intentionally preserves archived lone-CR-inside-line behaviour.
- **DB location decision:** derived directories are `{configPath}/graph` and `{configPath}/tmp`. Live DB is `.specd/config/graph`. This change MUST NOT require moving the DB.

---

## Consistency question: lone CR vs `_global/cross-platform`

This remains the primary cross-spec finding for this change.

### Evidence from specs

**`default:_global/cross-platform` — Requirement: Line endings and encoding**

> Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. Content hashes, change detection, and marker files that record installed state MUST compute on content normalized to LF. Text written by specd MUST be UTF-8 without BOM, and readers MUST tolerate a leading BOM. Code MUST NOT use `os.EOL` to decide the format of persisted files.

**`default:_global/testing` — Requirement: Tests are POSIX- and Windows-compatible**

> When logical text identity matters (content hashes, “already installed” marker files), tests and production helpers under test MUST treat CRLF and lone CR as equivalent to LF so Windows checkouts do not spuriously fail.

**`default:_global/testing` — Requirement: Tests verify the cross-platform contract**

> tests MUST also verify the production rules defined by `_global/cross-platform`. Code that handles paths, names reaching disk, line endings, external processes, permissions, or file replacement MUST have tests that exercise the platform-specific branch

**Merged `cli:graph-search` — Requirement: Source line endings** (from `changes spec-preview`)

> Source-file match ranges and snippet previews SHALL treat LF (`\n`) and CRLF (`\r\n`) as equivalent line breaks. Indexed source content that differs only in those line endings SHALL produce identical 1-based `startLine`/`endLine` and identical `startColumn`/`endColumn` for corresponding occurrences. A `\r` that belongs to a CRLF pair MUST NOT increment the column. Offsets and columns SHALL remain UTF-16 code units.
>
> A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line. It SHALL remain inside the current line for both match ranges and snippet splitting. This file-search line model is the scoped rule for source-content locations in this command. Hash and marker normalization remain owned by `default:_global/cross-platform`.

Change design (`design.md` non-goals):

> No graph-wide lone-CR line breaks. Symbol lines, parser locations, symbol snippets, spec/document snippet ranges, `.gitignore` parsing, and `pyproject.toml` scanning stay as they are.
>
> Do not amend `default:_global/cross-platform`. File-search line endings are a scoped rule on `cli:graph-search`.

### Evidence from implementation

Graph search resolved `createLineIndex` at `packages/code-graph/src/application/use-cases/search-code-graph.ts:603` and `LineIndex` at line 580.

JSDoc on `LineIndex`: `Line breaks are \n and \r\n. A lone \r is not a line break.`

Line-start construction treats only `\n` (char code 10) as a break. Column mapping decrements when the previous code unit is `\r`, including a lone CR immediately before the offset. Snippet splitting keeps a lone CR inside the line.

Worked result for `ab\rneedle` / query `needle`:

- no `\n`, so `lineStarts = [0]`
- `needle` starts at offset 3
- previous code unit is `\r`, so column becomes `3 - 1 = 2`
- range is line 1, `startColumn` 2 — matches the merged `cli:graph-search` scenario and the test at `search-code-graph.spec.ts` lines 1103–1130

Hash helpers elsewhere already treat lone CR as equivalent to LF (`normalizeNewlines` in `packages/core/src/domain/services/normalize-newlines.ts` and `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts` rewrite both `\r\n` and lone `\r` to `\n`). That is a different operation from source-range line numbering.

Docs now state the scoped rule explicitly:

- `docs/cli/graph.md`: `A lone CR stays inside the line and is not a line break.`
- `docs/cli/cli-reference.md`: same sentence
- `docs/guide/code-graph.md`: same sentence

### Interpretation A — global cross-platform spec is the governing rule (spec-wrong vs code-wrong: **code and change spec may be wrong**)

If “CRLF, lone CR, and LF are equivalent” means every parser of disk-originated text must treat all three as line breaks, then:

- `cli:graph-search` contradicts `_global/cross-platform` by requiring that a lone CR MUST NOT start a new line.
- `createLineIndex` implements the change spec, and therefore also diverges from the global spec.
- Tests that lock `ab\rneedle` to line 1 / column 2 encode that divergence.
- Docs that say a lone CR is not a line break also contradict the literal global rule.

Supporting evidence for A:

- The global requirement names lone CR explicitly, alongside CRLF and LF.
- `_global/testing` also names lone CR for logical text identity, and requires tests to verify `_global/cross-platform` line-ending rules.
- Classic Mac / some Windows tools emit lone CR. A checkout that stored lone-CR files would get different line numbers than an LF copy of the same logical lines.

### Interpretation B — change spec and implementation are a scoped line-model (spec-wrong vs code-wrong: **global spec may be over-broad**)

If “equivalent” means text using any of those endings remains readable and comparable, while line-oriented source locations follow the repository’s existing LF/CRLF line model, then:

- `cli:graph-search` can specialize file-search line arithmetic without rewriting the global hashing rule.
- `createLineIndex` matches the merged change spec and the archived `split(/\r?\n/)` behavior.
- Lone CR remaining inside the line keeps file-search ranges aligned with parser locations, symbol snippets, and spec/document snippet ranges.
- `_global/cross-platform` verify scenario for line endings is **CRLF checkout does not change identity** and talks about hashes / change detection, not 1-based source columns.
- `_global/testing` scopes lone-CR equivalence to “logical text identity” for hashes and marker files.
- The change design records an explicit decision: keep archived LF/CRLF and lone-CR file-search behaviour; treating lone CR as a line break across the graph is deferred. Tree-sitter does not treat CR as a line break.
- `createLineIndex` still makes CRLF and LF produce identical public ranges, which is the Windows-checkout case the global verify scenario actually describes.

### Reviewer status

The two specs currently give opposite instructions for lone CR in file search:

| Source                                             | Lone CR starts a new line?                                           |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| `default:_global/cross-platform` (literal reading) | Yes — CRLF, lone CR, and LF MUST be equivalent                       |
| Merged `cli:graph-search`                          | No — lone CR MUST NOT start a new line                               |
| `createLineIndex` / `LineIndex`                    | No — only `\n` pushes a new line start                               |
| Tests / docs for this change                       | No — tests assert line 1; docs now say lone CR stays inside the line |

**User decision for this change:** lone CR stays as currently implemented. This finding remains open as a spec-consistency issue. It is **not** scored as a newly introduced implementation bug. Possible later resolutions, without treating either side as automatically wrong:

1. Treat this as a global-spec violation: change `cli:graph-search`, `createLineIndex`, tests, and docs so lone CR is a line break.
2. Treat this as an intentional scoped exception: amend `_global/cross-platform` (or add a documented exception) so source-location parsing may keep lone CR inside the line, while hashes still normalize lone CR to LF.
3. Treat “equivalent” as underspecified: clarify in the global spec whether equivalence means “same line breaks” or “same logical text after normalization.”

---

## Spec: core:config (change spec, merged preview)

Read via `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf core:config --format text`.

Delta (`deltas/core/config/spec.md.delta.yaml`) modifies only **Requirement: Config path and derived directories**. Archived `specs show core:config` still says `{specdPath}/graph` and `{specdPath}/tmp`. The merged preview is the audit source.

### Requirements Summary

`core:config` is the project configuration contract: discovery, cascade, schema, workspaces, graph path semantics, storage, derived directories, context, plugins, and startup validation.

This change’s delta rewrites only the derived-directory list:

- `{configPath}/graph` — graph persistence root used by code-graph backends
- `{configPath}/tmp` — temporary scratch directory for graph/indexing artifacts
- `{configPath}/tmp/change-locks` — change lock files (unchanged)

Verify scenarios now require:

- default layout: `specdPath` → `.specd`, `configPath` → `.specd/config`, derived dirs `{configPath}/graph` and `{configPath}/tmp`
- explicit `specdPath: custom-specd`: `configPath` → `custom-specd/config`, same derived-dir rule

Auditor constraints for this change:

- Live DB is `.specd/config/graph`
- Do not require moving the DB

### Implementation Status

| Requirement                                                                                                                                                                                   | Status                                        | Evidence                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Config file location and format                                                                                                                                                               | Unchanged / not in delta                      | Discovery, `--config`, VCS-bounded walk unchanged by this change.                                   |
| Privacy / env / actor / local cascade / schema / invalidation / workspaces / graph config / storage / plugins / context / approvals / logging / LLM / startup / legacy warnings / size limits | Unchanged / not in delta                      | No production edits in `FsConfigLoader` for these requirements.                                     |
| Workspace names and context patterns use the shared rules                                                                                                                                     | Unchanged                                     | Depends on `core:spec-id-format`. This change does not alter workspace-name validation.             |
| Config path and derived directories                                                                                                                                                           | **Implemented; spec now matches live layout** | See detailed evidence below.                                                                        |
| Change-locks under `{configPath}/tmp/change-locks`                                                                                                                                            | Implemented / unchanged                       | `FsChangeRepository` sets `this._locksPath = path.join(context.configPath, 'tmp', 'change-locks')`. |

**Derived-directory evidence**

1. Loader resolves:
   - `specdPath = path.resolve(configDir, data.specdPath ?? '.specd')`
   - `configPath = path.resolve(configDir, data.configPath ?? path.join(specdPath, 'config'))`
     (`packages/core/src/infrastructure/fs/config-loader.ts` lines 372–376)

2. Code Graph composition uses `config.configPath` as the storage root:
   - `createCodeGraphProvider`: `const storagePath = isSpecdConfig(options) ? options.configPath : options.storagePath`
   - SQLite open: `this.graphDir = join(storagePath, 'graph')`, `this.tmpDir = join(storagePath, 'tmp')`, `this.dbPath = join(this.graphDir, 'code-graph.sqlite')`
   - Index lock: `getGraphIndexLockPath(config)` → `join(resolve(config.configPath), 'graph', 'index.lock')`
   - CLI isolated index: `storageRoot: context.config.configPath`

3. Live filesystem in this repo:
   - `.specd/config/graph/code-graph.sqlite` exists (327831552 bytes, mtime 23 Dec 11:54)
   - `.specd/config/tmp` exists
   - `.specd/graph` does **not** exist

4. Design non-goal: `move the on-disk graph database` is out of scope. Aligning the spec to `{configPath}/graph` documents the live location; it does not require a move.

5. Docs already describe the live layout in `docs/guide/configuration.md` (`{configPath}/graph`, `{configPath}/tmp`) and `docs/guide/code-graph.md` (stores the graph in `.specd/config/graph/`).

### Discrepancies

1. **Archived spec vs live layout (resolved by this change’s delta, recorded for traceability).**
   - Archived `core:config`: `{specdPath}/graph` and `{specdPath}/tmp`.
   - Merged preview / implementation / live DB: `{configPath}/graph` and `{configPath}/tmp`.
   - Spec-wrong possibility (accepted by this change): archived spec drifted from the implemented config root.
   - Code-wrong possibility (rejected by design): implementation should have stored the DB under `.specd/graph`. That would require moving the live DB, which this change explicitly does not do.
   - Current merged spec matches implementation and the live DB. No remaining implementation mismatch on the derived-directory paths themselves.

2. **`docs/code-graph/services.md` `storageRoot` example uses the persistence directory, not the storage root.**
   - This change updated the example from `/absolute/path/to/.specd/graph` to `/absolute/path/to/.specd/config/graph`.
   - Implementation: `storageRoot` / `storagePath` is `config.configPath` (`.specd/config`). SQLite then joins `'graph'` onto that root. Passing `.specd/config/graph` would nest to `.specd/config/graph/graph`.
   - Spec-wrong possibility: `core:config` names `{configPath}/graph` as the persistence root, so a docs author could reasonably paste that path into `storageRoot`.
   - Docs-wrong possibility: `runIsolatedGraphIndex.storageRoot` is the graph storage root (`configPath`), not the SQLite directory. The previous `.specd/graph` example was also the persistence directory, not `specdPath`. The update moved from one persistence-dir example to the live persistence dir, and still does not match the API.
   - `packages/code-graph/README.md` correctly says storage is derived from `config.configPath`, with backend files under `.specd/config/graph`.

3. **Loader does not create or existence-check `{configPath}/graph` or `{configPath}/tmp`.**
   - Spec: loader MUST verify physical existence of resolved absolute directory paths in `SpecdConfig` (`specdPath`, storage staging paths, workspace paths). Graph/tmp are derived directories, not `SpecdConfig` fields.
   - Code: `checkDir` covers `specdPath`, storage paths, and workspace paths. SQLite `open` creates `graph` and `tmp` with `mkdirSync(..., { recursive: true })`.
   - Spec-wrong possibility: derived graph dirs are intentionally created by the backend on first open.
   - Code-wrong possibility: if “all resolved absolute directory paths” includes derived graph dirs, the loader should check or create them.
   - This predates the path-root rewrite; the delta did not add a create/check requirement.

### Test Coverage

`packages/core/test/infrastructure/fs/config-loader.spec.ts` (change-updated):

- `defaults configPath to .specd/config under the config directory` now also asserts `specdPath`, `path.join(config.configPath, 'graph')` → `.specd/config/graph`, and `tmp` → `.specd/config/tmp`. Uses `os.tmpdir()` + `path.join`.
- New `derives graph directories from an explicit specdPath config root` asserts `custom-specd/config/graph` and `custom-specd/config/tmp`.

These tests check path derivation. They do not open SQLite or assert that `code-graph.sqlite` is created under those directories. Backend placement is covered indirectly by existing provider/store tests that pass a storage root and by the live `.specd/config/graph` layout.

Change-locks placement is covered by existing `FsChangeRepository` tests (not rewritten by this delta).

### Missing Tests

- No test that `createCodeGraphProvider(specdConfig)` actually writes `code-graph.sqlite` under `{config.configPath}/graph` for the default and explicit-`specdPath` layouts. The new loader tests only join path strings.
- No test that `runIsolatedGraphIndex({ storageRoot: config.configPath })` locks `{configPath}/graph/index.lock`.
- New config-loader cases are not named `given … when … then …` (`default:_global/testing`).
- Verify scenario **configPath also defines change-locks directory** is not re-asserted in the updated config-loader file.

### Spec Dependency Chain

- `core:config` depends on `core:vcs-adapter-port`, `default:_global/architecture`, `core:spec-id-format`.
- Change specs `cli:graph-search`, `sdk:run-graph-search`, `code-graph:document-model`, `cli:graph-cli-context`, and `cli:entrypoint` depend on `core:config`.
- Downstream consumers of `configPath`: `createCodeGraphProvider`, `getGraphIndexLockPath`, CLI `runIsolatedGraphIndex`, `FsChangeRepository` locks.

### Summary counts

- Requirements reviewed: 30
- Implemented / unchanged-compliant for this change: 29
- Changed requirement implemented against merged spec: 1
- Discrepancies: 2 (services.md `storageRoot` example; optional derived-dir existence check). Archived-vs-live path drift is resolved by the delta and is not counted as an open implementation bug.
- Missing tests: 3

---

## Spec: default:\_global/architecture

### Requirements Summary (relevant subset)

- Packages with business logic use `domain` / `application` / `infrastructure`; inner layers never import outer layers.
- Domain is pure (no I/O).
- Application talks to the outside world only through ports.
- Rich entities enforce invariants; value objects expose behaviour, not structure.
- Ports with shared construction are abstract classes; all port methods are explicit methods.
- Stateless domain services are exported functions.
- Manual dependency injection; no IoC container.
- Optional `composition/` is the only layer that imports infrastructure.
- YAML validated at the infrastructure boundary.
- Adapter packages (`cli`, `mcp`, `plugin-*`) contain no business logic.
- One-way package DAG; CLI/MCP hosts import `@specd/sdk`.
- CLI MAY depend on `@specd/guide` as a delivery adapter.
- Curated public barrels; no concrete adapters on `"."`.

### Implementation Status

| Requirement                                         | Status                      | Evidence                                                                                                                                                                                                                            |
| --------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layered structure                                   | Implemented for this change | Search edits stay in `code-graph` application (`SearchCodeGraph`, `LineIndex`), sqlite infra (`searchDocuments` filePattern), CLI adapter, tests, and docs. `core:config` delta is spec-only; loader already resolved `configPath`. |
| Domain layer is pure                                | N/A / unchanged             | `source-search.ts` remains a domain VO file with no I/O.                                                                                                                                                                            |
| Application layer uses ports only                   | Implemented                 | `SearchCodeGraph` still depends on abstract `GraphStore`. `search-code-graph.ts` imports domain ports/VOs/services only.                                                                                                            |
| Rich domain entities                                | N/A                         | No entity changes.                                                                                                                                                                                                                  |
| Value objects expose behaviour                      | Implemented / unchanged     | `SourceContentCandidateQuery` remains a readonly data contract.                                                                                                                                                                     |
| Ports with shared construction are abstract classes | Unchanged                   | `GraphStore` remains an abstract class.                                                                                                                                                                                             |
| Pure functions for stateless domain services        | N/A                         | `createLineIndex` and `matchesSearchFilePattern` are application helpers.                                                                                                                                                           |
| Manual dependency injection                         | Implemented                 | `SearchCodeGraph` constructor still receives `GraphStore`. CLI still calls `runGraphSearch` from `@specd/sdk`.                                                                                                                      |
| Composition layer                                   | Implemented                 | `createCodeGraphProvider` derives `storagePath` from `config.configPath` and constructs the sqlite factory. Composition imports infrastructure lock helpers, which architecture permits.                                            |
| YAML validated at infrastructure boundary           | N/A / unchanged             | Config loader still validates YAML; this change did not alter that path.                                                                                                                                                            |
| Adapter packages contain no business logic          | Implemented                 | CLI `search.ts` resolves context, calls `runGraphSearch` once, and projects compact output. Ranking, line indexing, and `--file` filtering remain in Code Graph.                                                                    |
| No circular package dependencies                    | Implemented                 | `packages/cli/package.json` declares `@specd/sdk` and does not declare `@specd/core` or `@specd/code-graph`.                                                                                                                        |
| CLI guide delivery adapter                          | N/A                         | Unrelated.                                                                                                                                                                                                                          |
| Curated public package entry points                 | Implemented                 | New helpers remain module-private. Public barrels unchanged.                                                                                                                                                                        |

### Discrepancies

None found in the change implementation against architecture requirements.

Observation, not scored as a change regression: `GraphStore.storagePath` is a getter rather than an explicit method. That predates this change.

### Test Coverage

Architecture itself is structural. Application tests instantiate `SearchCodeGraph` with `InMemoryGraphStore`. SDK tests construct a typed `CodeGraphProvider`. Provider tests construct `createCodeGraphProvider` with a storage root.

### Missing Tests

- No architecture-specific tests are required for this change.
- This audit did not re-run lint.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`
- `core:config` and `code-graph:graph-store` depend on architecture.
- Hexagonal split: application use case vs sqlite infra. Document `--file` filtering now exists in both `SearchCodeGraph.execute` and `SQLiteGraphDatabase.searchDocuments`.

### Summary counts

- Requirements reviewed: 14
- Implemented / unchanged-compliant: 8
- N/A to this change: 6
- Discrepancies: 0
- Missing tests: 0

---

## Spec: default:\_global/conventions

### Requirements Summary (relevant subset)

- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). No `@ts-ignore` / `@ts-expect-error` without a co-located comment.
- ESM / `NodeNext`. Named exports only. `kebab-case.ts` source files; tests in mirrored `test/` as `.spec.ts`.
- No `any`; use `unknown` at boundaries.
- Explicit return types on public functions.
- Domain/application errors extend `SpecdError`.
- Private backing fields use `_`.
- Collection `list`/`search` return metadata first; content loaded on demand.
- Prefer `readonly` / `as const`.

### Implementation Status

| Requirement                               | Status                                         | Evidence                                                                                                                                              |
| ----------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript strict mode                    | Implemented                                    | `createLineIndex` guards indexed `lineStarts[mid]` / `lineStarts[k]`. No `@ts-ignore` observed in changed production files.                           |
| ESM only                                  | Implemented                                    | Changed packages remain `"type": "module"`. Imports keep `.js` suffixes.                                                                              |
| Named exports only                        | Implemented                                    | New helpers are private. Existing exports remain named.                                                                                               |
| File naming                               | Implemented                                    | `search-code-graph.ts`, `config-loader.spec.ts`, `graph-search.spec.ts` follow kebab-case / mirrored `test/`.                                         |
| No `any`                                  | Implemented in change-touched production files | Graph search of `search-code-graph.ts` for `: any` returned no file hits. `run-graph-search.spec.ts` graph search for `as any` returned no file hits. |
| Explicit return types on public functions | Implemented                                    | Public methods already annotated; new private helpers also annotated.                                                                                 |
| Error types                               | N/A / unchanged                                | No new core errors.                                                                                                                                   |
| Underscore backing fields                 | Unchanged                                      | SQLite `private graphDir` / `tmpDir` are not getter-backed public fields.                                                                             |
| Lazy loading — metadata before content    | Implemented / consistent                       | File search still uses persisted `FileNode.content`. `--snippet` remains opt-in. Search MUST NOT read live source files.                              |
| Immutability preference                   | Implemented                                    | New types use `readonly` arrays and fields.                                                                                                           |

### Discrepancies

None found in the changed production code for the `any` ban.

Observation: `graph-cli-context.spec.ts` still uses `} as never` and `{} as CodeGraphProvider` in mocks. That is a test-file typing smell, not a production `any` annotation. Test ESLint currently exempts some `any` rules; `_global/conventions` still forbids `any`.

### Test Coverage

Conventions are mostly compile/lint enforced. This audit did not re-run `pnpm typecheck` or `pnpm lint`.

### Missing Tests

- No dedicated convention tests; enforcement is `tsc` + ESLint.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`, plus a link to `default:_global/error-handling-conventions`.
- `default:_global/eslint` and `default:_global/docs` depend on conventions.
- Change specs do not override these language rules.

### Summary counts

- Requirements reviewed: 10
- Implemented / unchanged-compliant: 8
- N/A: 2
- Discrepancies: 0 (production). Test-mock casts noted under testing.
- Missing tests: 0

---

## Spec: default:\_global/testing

### Requirements Summary (relevant subset)

- Vitest only; tests in mirrored `test/` with `.spec.ts`.
- Unit-test use cases with mocked ports; no FS/network in unit tests.
- Port mocks fully implement the port; no partial mocks with `as unknown as Port`; unused methods throw `new Error('not implemented')`.
- Infra integration uses unique `os.tmpdir()` dirs and cleanup.
- Tests POSIX- and Windows-compatible; `node:path`; no sole `chmod 0o000`.
- Logical text identity treats CRLF and lone CR as equivalent to LF.
- Tests must also verify `_global/cross-platform` production rules.
- Given/When/Then names; no snapshots.

### Implementation Status

| Requirement                                   | Status              | Evidence                                                                                                                                                                                                                                                                      |
| --------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test runner                                   | Implemented         | Updated cases use Vitest `describe` / `it` / `expect` / `vi`.                                                                                                                                                                                                                 |
| Unit tests for domain and application layers  | Implemented         | Code-graph search tests call `SearchCodeGraph` against `InMemoryGraphStore`. Config-loader tests are infrastructure integration tests and correctly use a real temp dir.                                                                                                      |
| Port mocks are typed                          | Partial             | `run-graph-search.spec.ts` uses `createMockGraphProvider` and `notImplemented()` for unused **kernel** members. Unused **provider** methods remain `vi.fn()` stubs. `graph-cli-context.spec.ts` still mocks `createVcsAdapter` with `as never` and `{} as CodeGraphProvider`. |
| Integration tests for infrastructure adapters | Implemented         | Config-loader tests use `mkdtemp(path.join(os.tmpdir(), ...))` and `afterEach` cleanup. SQLite clamp test uses `mkdtempSync(join(tmpdir(), ...))`.                                                                                                                            |
| Tests are POSIX- and Windows-compatible       | Partial             | New config-loader assertions use `path.join`. Line-ending fixtures are in-memory strings. Graph-cli-context bootstrap test still uses POSIX `'/repository'`.                                                                                                                  |
| Fixtures are valid on Windows                 | Partial             | Config-loader and SQLite tests do not hardcode `/tmp`. Some CLI context fixtures still use POSIX absolute strings.                                                                                                                                                            |
| Tests verify the cross-platform contract      | Partial / contested | LF/CRLF identity is tested. Lone CR is tested as a **non**-break, matching the change spec and recorded user decision.                                                                                                                                                        |
| Test naming                                   | Partial             | New/updated code-graph line-ending cases use `given … when … then …`. CLI, SDK, config-loader, SQLite clamp, provider, and handle-error tests do not.                                                                                                                         |
| No snapshot tests                             | Implemented         | Assertions are explicit. No `toMatchSnapshot` / `toMatchInlineSnapshot` in the inspected changed test files.                                                                                                                                                                  |

### Discrepancies

1. **Lone CR vs “CRLF and lone CR equivalent to LF” / “tests verify cross-platform”.** Same consistency question. Testing spec’s lone-CR sentence is scoped to hashes and marker files. File-search ranges are a different identity. User decision: keep current lone-CR implementation. Finding still recorded. Not scored as a new implementation bug.
   - Spec-wrong possibility: testing spec over-applies hash identity to source ranges.
   - Code/test-wrong possibility: tests should assert lone-CR/LF/CRLF range identity.

2. **SDK provider mock unused methods do not throw.**
   - Spec: unused port methods throw `new Error('not implemented')`.
   - Code: unused `CodeGraphProvider` methods are `vi.fn()`. Kernel unused members do throw.
   - Interpretation A: testing-spec violation in the rewritten SDK tests.
   - Interpretation B: `vi.fn()` still implements every method; accidental calls surface as unexpected `undefined`.

3. **CLI/SDK/core tests touched by this change do not use Given/When/Then names.**
   - Spec: behaviour tests follow `"given <state>, when <action>, then <outcome>"`.
   - Code: `config-loader.spec.ts` uses `defaults configPath to .specd/config under the config directory` and `derives graph directories from an explicit specdPath config root`. CLI tests use `exits with code 3 when…`. SDK tests use `forwards file match range…`. SQLite uses `clamps a source-content candidate page size above 512`.
   - Interpretation A: naming violation on tests this change added or edited.
   - Interpretation B: many of those names pre-exist; only the new config-loader case and some search cases were added. Code-graph line-ending tests do comply.

4. **`graph-cli-context.spec.ts` partial mocks.**
   - Spec: port mocks implement the port fully; no `as unknown as Port`.
   - Code: `createVcsAdapter` mock is `as never`; `withOpenGraphProvider` callback receives `{} as CodeGraphProvider`.
   - Interpretation A: testing-spec violation in a file this change tracks.
   - Interpretation B: these casts pre-exist the graph-search work; the file was updated for provider lifecycle, not rewritten as a full mock suite.

### Test Coverage

Present and relevant:

- Config-loader derived `{configPath}/graph` and `{configPath}/tmp` for default and explicit `specdPath`.
- LF vs CRLF identical ranges; CRLF `\r` does not increment column; lone CR stays on line 1 with `startColumn` 2.
- Snippets for LF/CRLF join with `\n`; lone-CR snippet retains `\r`.
- SQLite candidate page clamp above 512.
- CLI exit 3 on open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`.
- SDK forwards file match ranges unchanged.

### Missing Tests

- Backend assertion that the live sqlite file is created under `{configPath}/graph`.
- Combined LF vs CRLF ranking/suppression in one result set.
- Lone-CR vs LF/CRLF line-number equivalence, if Interpretation A is accepted.
- Given/When/Then rename of new config-loader / CLI / SDK cases, if the naming rule is applied strictly to this change.
- Assertion that unused SDK provider mock methods throw, if the strict testing-spec reading is accepted.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`.
- Merged `cli:graph-search` verify scenarios for LF/CRLF and lone CR are covered by Given/When/Then code-graph tests. Those tests intentionally encode the change-spec lone-CR rule rather than the literal global rule.
- Merged `core:config` verify scenarios for derived directories are covered by the updated config-loader tests at the path-join level.

### Summary counts

- Requirements reviewed: 9
- Implemented: 4
- Partial: 5
- N/A: 0
- Discrepancies: 4
- Missing tests: 5

---

## Spec: default:\_global/docs

### Requirements Summary (relevant subset)

- Docs live under `docs/` in the prescribed tree.
- `docs/guide/` requires `title`, `description`, integer `sidebar_position`.
- Code Graph capabilities MUST be prominently documented.
- Every CLI command has a `docs/cli/` page; **output contract changes MUST update the corresponding documentation in the same change**.
- `docs/cli/cli-reference.md` is explicitly listed when a CLI output contract changes.
- JSDoc on functions/methods/classes/types/interfaces.
- Documentation stays aligned when public contracts change; follow-up-only doc fixes are rejected.
- Configuration docs MUST match core implementation (`docs/guide/` requirement).

Change-spec documentation requirement (`cli:graph-search`): CLI `--help`, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` SHALL document compact schema, `otherMatches`, `--detailed`, `--docs`, and `--file`.

### Implementation Status

| Requirement                             | Status                                 | Evidence                                                                                                                                              |
| --------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory structure                     | Implemented                            | Updates are in `docs/cli/cli-reference.md`, `docs/cli/graph.md`, `docs/guide/code-graph.md`, and `docs/code-graph/services.md`.                       |
| User guide frontmatter                  | Implemented                            | `docs/guide/code-graph.md` still has `title`, `description`, `sidebar_position: 10`.                                                                  |
| Code Graph prominently documented       | Implemented                            | Guide still documents indexing, search, and `.specd/config/graph/`.                                                                                   |
| CLI documentation / output contract     | Implemented for the named files        | Compact `line`/`col`/`text`, `--docs`, `--detailed`, `otherMatches`, `--file` covering symbols/files/documents, LF/CRLF, and lone CR are documented.  |
| Configuration docs match core           | Implemented for derived graph dirs     | `docs/guide/configuration.md` already documents `{configPath}/graph` and `{configPath}/tmp`. Merged `core:config` now matches that guide.             |
| JSDoc on all symbols                    | Implemented for new production helpers | `matchesSearchFilePattern`, `LineIndex`, `createLineIndex`, nested `resolve`, `isTypedCliError`, `formatFromArgv` have JSDoc. Tests are JSDoc-exempt. |
| Docs stay aligned with contract changes | Partial                                | Search docs updated. `docs/code-graph/services.md` `storageRoot` example still names the persistence directory rather than `configPath`.              |
| ADR creation                            | Observation                            | Design chose a non-obvious line-ending rule and rejected graph-wide lone CR. No new ADR was added. This may be restoration of archived behaviour.     |

### Docs check

**`docs/cli/cli-reference.md`**

- `--file` now filters symbols, source files, and documents.
- Compact files: `line`, `col`, `text`.
- `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks. A lone CR stays inside the line and is not a line break.`

**`docs/cli/graph.md`**

- Options table now includes `--documents`, `--file`, `--snippet`, `--kind`, `--docs`, `--detailed`.
- Files bullet includes LF/CRLF equivalence and lone-CR non-break.

**`docs/guide/code-graph.md`**

- `--file` documented.
- `--files` compact hits: `line`, `col`, `text`.
- Lone CR stays inside the line.

**`docs/guide/configuration.md`**

- `{configPath}/graph` and `{configPath}/tmp` already documented. No further edit required for the spec-path alignment.

**`docs/code-graph/services.md`**

- Example changed from `.specd/graph` to `.specd/config/graph`.
- CLI actually passes `storageRoot: context.config.configPath` (`.specd/config`). See `core:config` discrepancy 2.

**`docs/core/config.md`**

- Still a plugin/init summary. It does not document derived graph directories. `docs/guide/configuration.md` owns that user-facing contract.

### Discrepancies

1. **`docs/code-graph/services.md` `storageRoot` example.** Same finding as `core:config` discrepancy 2. Docs-wrong vs API; alternatively the isolated-index spec/docs never distinguished storage root from persistence dir.

2. **Docs document the scoped lone-CR rule.** Aligns with Interpretation B and the recorded user decision. Under Interpretation A, docs also fail the global cross-platform rule. Even under Interpretation B, `_global/cross-platform` itself was not amended, matching the design non-goal.

3. **Possible missing ADR** for the lone-CR line-model decision. Both sides: the decision is non-obvious and rejected a real alternative; it is also restoration of archived behaviour.

### Test Coverage

Docs requirements are not unit-tested. CLI help tests assert schema/help text, not the docs files.

### Missing Tests

- No automated docs assertion that the three search docs mention LF/CRLF and lone-CR non-break.
- No docs test that `services.md` `storageRoot` equals `configPath`.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/conventions`.
- `cli:graph-search` names the concrete search doc targets, all of which were updated.
- `core:config` derived-directory rewrite is consistent with `docs/guide/configuration.md` and `docs/guide/code-graph.md`. The remaining docs gap is the isolated-index `storageRoot` example.

### Summary counts

- Requirements reviewed: 12 (change-relevant subset)
- Implemented: 8
- Partial: 2
- N/A / unchanged project-wide: 2
- Discrepancies: 3
- Missing tests: 2

---

## Spec: default:\_global/eslint

### Requirements Summary (relevant subset)

- No `any`; named exports; explicit public return types; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces, including internal helpers: description, `@param`, `@returns` (omit for void), `@throws` when applicable.
- Layer boundaries via `no-restricted-imports`.
- Tests exempt from JSDoc; `dist/` and `node_modules/` excluded.
- Lint errors resolved before commit.

### Implementation Status

| Requirement                         | Status                                                   | Evidence                                                                                                                                                                                                                                                                                            |
| ----------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `any`                            | Implemented in changed production files                  | No `: any` / `as any` found in `search-code-graph.ts`. SDK search tests contain no `as any`.                                                                                                                                                                                                        |
| Named exports only                  | Implemented                                              | New helpers are not exported.                                                                                                                                                                                                                                                                       |
| Explicit return types on public API | Implemented                                              | Public methods annotated; new private helpers annotated.                                                                                                                                                                                                                                            |
| Kebab-case filenames                | Implemented                                              | Changed source files remain kebab-case.                                                                                                                                                                                                                                                             |
| JSDoc on all functions and classes  | Implemented for inspected new/changed production symbols | `matchesSearchFilePattern` has description, both `@param`s, and `@returns`. `LineIndex`, `createLineIndex`, nested `resolve`, `isTypedCliError`, `withProvider` likewise. `SQLiteGraphDatabase.searchDocuments` already had JSDoc; the new `filePattern` branch did not require a signature change. |
| Layer boundary enforcement          | Implemented                                              | Application search file still imports domain ports/services/VOs only.                                                                                                                                                                                                                               |

This audit did not re-run `pnpm lint`. Status is from source inspection.

### Discrepancies

None found in the new production symbols.

Observation: `matchesSearchFilePattern` has no `@throws`. `new RegExp(...)` can throw `SyntaxError` for some patterns. ESLint `jsdoc/require-throws` may or may not flag this; lint was not re-run.

Observation: `packages/cli/src/handle-error.ts` `CliErrorOptions` still has an empty `/** */` block. That file is in the change’s tracked set, but the empty comment predates this search work unless the file was otherwise edited.

### Test Coverage

ESLint is the enforcement mechanism. Test helpers are in `*.spec.ts` and exempt from JSDoc.

### Missing Tests

- Lint was not executed in this read-only audit.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/conventions`.
- Enforces architecture layer import rules.
- Change specs do not override JSDoc or layer-boundary rules.

### Summary counts

- Requirements reviewed: 6
- Implemented: 6
- Discrepancies: 0
- Missing tests: 0 (lint run not part of this partial)

---

## Spec: default:\_global/cross-platform

### Requirements Summary (relevant subset)

- Equivalent production behaviour on macOS, Linux, and Windows.
- Paths via `node:path`; logical IDs keep `/`.
- No case-sensitivity assumptions; disk names Windows-valid.
- **Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.**
- Hashes / markers normalize to LF; UTF-8 without BOM on write; readers tolerate BOM.
- Portable process spawning; no POSIX-only permission/symlink assumptions; atomic replace; OS dirs from `os.*`.
- Tests and the three-OS CI job enforce these rules.

### Implementation Status

| Requirement                            | Status                                                       | Evidence                                                                                                                                                                                                               |
| -------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portability is a baseline requirement  | Partial / contested                                          | LF vs CRLF file-search output is implemented and tested as identical. Lone CR is intentionally **not** treated as a line break. See consistency question.                                                              |
| Filesystem paths                       | Implemented for derived dirs; partial for `--file` wildcards | Graph/tmp/lock paths use `path.join` / `node:path`. Exact `--file` selectors are resolved through `resolveFileSelector`. Wildcard `--file` patterns are matched as raw strings against `/`-normalized canonical paths. |
| Case sensitivity                       | Implemented for `--file` matching                            | `matchesSearchFilePattern` and SQLite document/symbol filters use case-insensitive anchored regex (`'i'`).                                                                                                             |
| Names valid on every platform          | N/A                                                          | No new disk names.                                                                                                                                                                                                     |
| Line endings and encoding              | **Discrepancy / consistency finding**                        | CRLF and LF ranges/snippets are equivalent. Lone CR is not treated as a line break. Hash helpers still normalize lone CR to LF.                                                                                        |
| Processes and shell                    | N/A                                                          | No process spawning added by search. Isolated index worker is unchanged in contract.                                                                                                                                   |
| Permissions and symlinks               | N/A                                                          | Unchanged.                                                                                                                                                                                                             |
| File locking, replacement, path length | Unchanged / compliant for graph lock path                    | Lock path is `join(configPath, 'graph', 'index.lock')`.                                                                                                                                                                |
| Directories and environment            | Implemented                                                  | Config loader uses `path.resolve`. Tests use `os.tmpdir()`. Live graph dir is under project `.specd/config`, not a hardcoded `/tmp`.                                                                                   |
| Enforcement                            | Partial                                                      | New Vitest cases cover LF/CRLF identity and lone-CR non-break.                                                                                                                                                         |

### Discrepancies

1. **Lone CR line-break policy (primary).**
   - Global spec: CRLF, lone CR, and LF MUST be equivalent when parsing text read from disk.
   - Change spec + `createLineIndex` + tests + docs: lone CR MUST NOT start a new line.
   - Both interpretations are in the consistency section above.
   - User already decided lone CR stays as currently implemented. **Do not treat this as a newly introduced implementation bug.**

2. **Wildcard `--file` patterns are not slash-normalized.**
   - Global spec: production behaviour MUST be equivalent on Windows; logical identifiers persist `/`.
   - Code: wildcard selectors skip exact-path resolution and are matched as raw strings. A Windows user passing `--file "*\\composition\\*"` would keep backslashes, while indexed paths use `/`.
   - Spec-wrong possibility: `--file` wildcards are documented as `*` globs over repository paths that already use `/`.
   - Code-wrong possibility: wildcard selectors should normalize `\` to `/` the same way exact selectors do.
   - This matcher dialect predates the change in SQLite `searchSymbols`; this change reuses it for documents and application-level filtering.

### Test Coverage

Present:

- LF vs CRLF identical ranges.
- Lone CR stays on line 1 with `startColumn` 2.
- Config-loader derived paths use `path.join`.

Absent relative to a strict global reading:

- No test that a lone-CR copy of a multi-line file yields the same line numbers as LF/CRLF copies.
- No test that a backslash wildcard `--file` matches `/`-normalized graph paths.

### Missing Tests

- If Interpretation A is accepted: add LF / CRLF / lone-CR equivalence tests for file-search ranges and snippets.
- If Interpretation B / the recorded user decision is accepted: current lone-CR tests match the change spec.
- Windows-path test for wildcard `--file` if slash-normalization is required.

### Spec Dependency Chain / consistency with change specs

- This spec: `_none — this is a global constraint spec_`
- `default:_global/testing` depends on this spec.
- `cli:graph-search` Source line endings is the change-level specialization that currently conflicts with the literal global rule.
- Hash/marker normalization remains owned by this global spec, as the change spec itself states.

### Summary counts

- Requirements reviewed: 10
- Implemented: 3
- Partial / contested: 3
- N/A: 4
- Discrepancies: 2
- Missing tests: 2

---

## Spec: default:\_global/error-handling-conventions

### Requirements Summary (relevant subset)

- User-facing errors follow the Specd Error Contract (`specd: true`, stable `code`, actionable message).
- Core and dependent packages extend `SpecdError`.
- `UPPER_SNAKE_CASE` codes; optional metadata; JSDoc on error classes.
- Expected validation failures MUST NOT use generic `Error`.

### Implementation Status

| Requirement              | Status                                | Evidence                                                                                                 |
| ------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Specd Error Contract     | Implemented / unchanged               | No new error classes. CLI `isTypedCliError` recognizes `SpecdError` or `specd === true`.                 |
| core Mandate             | N/A / unchanged                       | Core config errors still extend `SpecdError` (`ConfigValidationError`, `StorageDirectoryNotFoundError`). |
| Monorepo Package Mandate | N/A                                   | No new code-graph errors.                                                                                |
| Error Code Naming        | Unchanged                             | Existing `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` remain `UPPER_SNAKE_CASE`.                              |
| Actionable Messaging     | Unchanged                             | Store/provider failures still propagate.                                                                 |
| Metadata Extraction      | N/A                                   | Unchanged.                                                                                               |
| JSDoc Documentation      | Implemented for inspected CLI helpers | `isTypedCliError` and `handleError` have JSDoc. No new error classes.                                    |

CLI `search.ts` still routes failures through `handleError`. Merged `cli:graph-search` requires exit 3 for open failure, busy, and stale; tests cover those paths. `cli:entrypoint` depends on this spec; this change implements the existing structured-error path rather than rewriting it.

### Discrepancies

None.

### Test Coverage

- CLI: provider open failure exits 3.
- CLI: `GRAPH_BUSY` after open exits 3.
- CLI: `GRAPH_PROVIDER_STALE` after open exits 3.
- `handle-error.spec.ts` remains the structured-error suite; names are not Given/When/Then (testing-spec issue, not an error-contract issue).

### Missing Tests

None required by this global spec beyond the change-spec exit-3 scenarios, which exist.

### Spec Dependency Chain / consistency with change specs

- Depends on `default:_global/conventions`.
- `cli:entrypoint` depends on this spec.
- Change spec `cli:graph-search` error cases depend on the existing infrastructure error path.

### Summary counts

- Requirements reviewed: 7
- Implemented / N/A: 7
- Discrepancies: 0
- Missing tests: 0

---

## Spec: core:vcs-adapter-port

`core:config` depends on this spec because configuration discovery is bounded by the VCS root.

### Requirements Summary (relevant subset)

- `VcsAdapter` is an abstract class with `cwd`.
- `rootDir()` returns an absolute repository root and throws outside a VCS repo.
- `branch()`, `isClean()`, `ref()`, `refAt()`, `show()`, `modifiedFiles()`, `identity()`, static `detect()`.
- `NullVcsAdapter` fallback.
- Public export from `@specd/core`.

### Implementation Status

| Requirement                                            | Status                 | Evidence                                                                                                |
| ------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------- |
| Abstract class base / public export / method contracts | Unchanged              | This change does not edit `VcsAdapter` or concrete adapters.                                            |
| Config discovery uses VCS bounding                     | Unchanged / consistent | `FsConfigLoader` still uses `this.rootPath` for VCS-root containment of `configPath` and storage paths. |
| Graph CLI bootstrap                                    | Unchanged in contract  | `resolveGraphCliContext` still uses `createVcsAdapter` for bootstrap root. Tests mock that adapter.     |

### Discrepancies

None introduced by this change.

Observation: `graph-cli-context.spec.ts` mocks `createVcsAdapter` with a partial object. That is a testing-spec issue, not a port-contract change.

### Test Coverage

Existing config-loader tests cover VCS-root rejection (`configPath resolves outside VCS root`). This change did not add VCS adapter tests.

### Missing Tests

- None required of this port for the graph-search / config-path alignment.

### Spec Dependency Chain

- Depends on `default:_global/architecture` and `core:vcs-adapter`.
- `core:config` depends on this port for discovery bounding.

### Summary counts

- Requirements reviewed: 12
- Implemented / unchanged-compliant: 12
- Discrepancies: 0
- Missing tests: 0

---

## Spec: core:spec-id-format

`core:config` depends on this spec for workspace names, capability-path segments, and `parseSpecPattern`.

### Requirements Summary (relevant subset)

- Canonical `workspace:capabilityPath` format.
- Bare-path shorthand normalized at use-case boundaries.
- Shared workspace-name and segment rules, including Windows device names.
- Single validator `parseSpecId`.
- Delivery adapters MUST NOT normalize spec IDs themselves.

### Implementation Status

| Requirement                               | Status     | Evidence                                                                                                                                                               |
| ----------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canonical format / parsing / shared rules | Unchanged  | This change does not edit `parseSpecId`, workspace-name validation, or config pattern parsing.                                                                         |
| Graph search identities                   | Consistent | Search results continue to use workspace-qualified canonical paths (`code-graph:src/...`) and project-relative paths. CLI does not re-parse spec IDs for graph search. |
| Config workspace names                    | Unchanged  | Loader still uses `isValidWorkspaceName`.                                                                                                                              |

### Discrepancies

None introduced by this change.

### Test Coverage

No new spec-id tests were required. Existing config-loader workspace-name tests remain.

### Missing Tests

- None required for this change’s config-path and search work.

### Spec Dependency Chain

- `core:config` depends on this spec.
- Graph search uses workspace-qualified file identities defined by Code Graph, not spec IDs, except for the specs category.

### Summary counts

- Requirements reviewed: 14 (relevant subset of a large spec; remaining requirements are unrelated to this change)
- Implemented / unchanged-compliant: 14
- Discrepancies: 0
- Missing tests: 0

---

## Spec: core:composition

Assigned as a listed dependency. `core:config` is consumed by composition (`ConfigLoader`, `SpecdConfig`). Hosts obtain graph providers through SDK/code-graph composition, not by constructing core adapters.

### Requirements Summary (relevant subset)

- Use-case factories are the unit of composition.
- Canonical `createX(deps)` and convenience `createX(config, options?)`.
- Shared composition resolver.
- `ConfigLoader` / `ConfigWriter` are application ports; hosts use factories.
- `SpecdConfig` is a plain typed object, including `configPath`.
- Kernel does not wire config mutation.
- Public barrels; CLI/MCP depend on `@specd/sdk`.

### Implementation Status

| Requirement                          | Status                  | Evidence                                                                                                                                                                    |
| ------------------------------------ | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SpecdConfig is a plain typed object  | Implemented / unchanged | `SpecdConfig.configPath` remains a readonly string. Derived graph dirs are not extra config fields.                                                                         |
| ConfigLoader is an application port  | Unchanged               | Hosts still load config through the loader port.                                                                                                                            |
| Graph provider storage from config   | Implemented             | `createCodeGraphProvider(SpecdConfig)` uses `options.configPath`. That is code-graph composition, consistent with core composition’s “config in, wired provider out” model. |
| Hosts import SDK                     | Implemented             | CLI `search.ts` and `index-graph.ts` import from `@specd/sdk`. `packages/cli/package.json` depends on `@specd/sdk`.                                                         |
| Kernel does not expose config writer | Unchanged               | No kernel mutation changes.                                                                                                                                                 |

### Discrepancies

None found against core composition for this change.

Note: `createCodeGraphProvider` lives in `@specd/code-graph`, not `@specd/core`. Core composition still requires hosts to go through SDK. CLI `graph index` calls `runIsolatedGraphIndex` from `@specd/sdk` with `storageRoot: context.config.configPath`.

### Test Coverage

- Provider tests construct `createCodeGraphProvider` with an explicit `storagePath`.
- Config-loader tests assert resolved `configPath`.
- No new core composition factory tests were required.

### Missing Tests

- No test that a host passing `SpecdConfig` into `createCodeGraphProvider` opens sqlite under `{configPath}/graph`. Existing provider tests use the standalone `storagePath` overload.

### Spec Dependency Chain

- Core composition exposes `SpecdConfig` produced by the config loader defined in `core:config`.
- Change specs depend on `core:config` and, for search, on `code-graph:composition` / `sdk:run-graph-search`.

### Summary counts

- Requirements reviewed: 16 (relevant subset)
- Implemented / unchanged-compliant: 16
- Discrepancies: 0
- Missing tests: 1

---

## Cross-cutting notes

### core:config path alignment vs live DB

| Location                           | Graph persistence root                       |
| ---------------------------------- | -------------------------------------------- |
| Archived `core:config`             | `{specdPath}/graph` → `.specd/graph`         |
| Merged change spec                 | `{configPath}/graph` → `.specd/config/graph` |
| `createCodeGraphProvider` + SQLite | `join(configPath, 'graph')`                  |
| Live repo                          | `.specd/config/graph/code-graph.sqlite`      |
| `.specd/graph`                     | absent                                       |

The spec delta documents the implemented layout. No DB move is required or present.

### Change implementation vs merged `cli:graph-search` line-ending requirement

For LF/CRLF and lone-CR **file search**, implementation matches the merged change spec. The open issue is conformance of that change spec to `_global/cross-platform`, not a mismatch between `createLineIndex` and `cli:graph-search`. The user already decided lone CR stays as currently implemented. This is not a newly introduced implementation bug.

### JSDoc / no any / tests / docs (auditor checklist)

| Check                                                                             | Result                                                                                                                                                                    |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JSDoc on new helpers (`matchesSearchFilePattern`, `LineIndex`, `createLineIndex`) | Present, with description, `@param`, `@returns`                                                                                                                           |
| No `any` in changed production search code                                        | Confirmed by inspection / graph search                                                                                                                                    |
| Tests Given/When/Then                                                             | Code-graph line-ending tests comply. CLI, SDK, config-loader, SQLite clamp tests do not                                                                                   |
| Docs updates                                                                      | Search docs updated, including lone-CR sentence. Config guide already had `{configPath}/graph`. `services.md` `storageRoot` example still names the persistence directory |

### Known decisions verified, not assumed

| Decision                                                     | Result                                                                                                                                                                                             |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Derived dirs are `{configPath}/graph` and `{configPath}/tmp` | Confirmed in merged spec, loader-derived `configPath`, SQLite join, lock path, tests, live DB                                                                                                      |
| Live DB is `.specd/config/graph`                             | Confirmed on disk                                                                                                                                                                                  |
| Do not require moving the DB                                 | Confirmed: design non-goal; `.specd/graph` absent; implementation already uses configPath                                                                                                          |
| Lone CR is not a line break in file search                   | Confirmed in `createLineIndex`, merged `cli:graph-search`, tests, and docs. Contradicts a literal reading of `_global/cross-platform`. Both sides recorded. Not scored as a new implementation bug |

---

## Aggregate summary counts

| Spec                                         | Reviewed | Implemented / compliant | Partial / contested |    N/A | Discrepancies | Missing tests |
| -------------------------------------------- | -------: | ----------------------: | ------------------: | -----: | ------------: | ------------: |
| `core:config`                                |       30 |                      29 |                   1 |      0 |             2 |             3 |
| `default:_global/architecture`               |       14 |                       8 |                   0 |      6 |             0 |             0 |
| `default:_global/conventions`                |       10 |                       8 |                   0 |      2 |             0 |             0 |
| `default:_global/testing`                    |        9 |                       4 |                   5 |      0 |             4 |             5 |
| `default:_global/docs`                       |       12 |                       8 |                   2 |      2 |             3 |             2 |
| `default:_global/eslint`                     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| `default:_global/cross-platform`             |       10 |                       3 |                   3 |      4 |             2 |             2 |
| `default:_global/error-handling-conventions` |        7 |                       7 |                   0 |      0 |             0 |             0 |
| `core:vcs-adapter-port`                      |       12 |                      12 |                   0 |      0 |             0 |             0 |
| `core:spec-id-format`                        |       14 |                      14 |                   0 |      0 |             0 |             0 |
| `core:composition`                           |       16 |                      16 |                   0 |      0 |             0 |             1 |
| **Total**                                    |  **140** |                 **115** |              **11** | **14** |        **11** |        **13** |

**Highest-priority consistency finding:** lone CR. `_global/cross-platform` says CRLF, lone CR, and LF MUST be equivalent when parsing disk text. Merged `cli:graph-search`, `LineIndex`, tests, and docs require and implement the opposite for file-search lines. The user already decided lone CR stays as currently implemented for this change; the contradiction is still recorded. It is not treated as a newly introduced implementation bug.

**Config-path finding:** merged `core:config` now matches implementation and the live DB at `.specd/config/graph`. The change does not require moving the DB.

**Secondary findings:** `docs/code-graph/services.md` `storageRoot` example points at `.specd/config/graph` while the API storage root is `configPath` (`.specd/config`); testing-spec gaps (Given/When/Then outside code-graph, SDK mock throw policy, graph-cli-context partial mocks); wildcard `--file` slash-normalization on Windows.
