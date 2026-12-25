# Partial compliance audit: global specs

- **Change:** `graph-search-file-source-perf`
- **Change path:** `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **Mode:** change-scoped global-spec audit
- **Merged change specs:** `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store` via `changes spec-preview`
- **Graph:** `state: current`, `stale: false`, `lastIndexedRef: f0a04e4ad`
- **Working tree:** implementation and docs for this change are uncommitted. Graph queries were used for discovery; source, tests, and docs were then read from the working tree.
- **Skipped:** `default:_global/commits` (excluded from context)
- **Audit rule:** neither spec nor code is treated as automatically correct. Discrepancies list both interpretations.
- **User decision already recorded for this change:** lone CR stays as currently implemented. The contradiction with `default:_global/cross-platform` is still recorded below.

---

## Consistency question: lone CR vs `_global/cross-platform`

This is the primary cross-spec finding for this change.

### Evidence from specs

**`default:_global/cross-platform` — Requirement: Line endings and encoding**

> Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. Content hashes, change detection, and marker files that record installed state MUST compute on content normalized to LF. Text written by specd MUST be UTF-8 without BOM, and readers MUST tolerate a leading BOM. Code MUST NOT use `os.EOL` to decide the format of persisted files.

**`default:_global/testing` — Requirement: Tests are POSIX- and Windows-compatible**

> When logical text identity matters (content hashes, “already installed” marker files), tests and production helpers under test MUST treat CRLF and lone CR as equivalent to LF so Windows checkouts do not spuriously fail.

**`default:_global/testing` — Requirement: Tests verify the cross-platform contract**

> tests MUST also verify the production rules defined by `_global/cross-platform`. Code that handles paths, names reaching disk, line endings, external processes, permissions, or file replacement MUST have tests that exercise the platform-specific branch

**Merged `cli:graph-search` — Requirement: Source line endings**

> Source-file match ranges and snippet previews SHALL treat LF (`\n`) and CRLF (`\r\n`) as equivalent line breaks. Indexed source content that differs only in those line endings SHALL produce identical 1-based `startLine`/`endLine` and identical `startColumn`/`endColumn` for corresponding occurrences. A `\r` that belongs to a CRLF pair MUST NOT increment the column. Offsets and columns SHALL remain UTF-16 code units.
>
> A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line. It SHALL remain inside the current line for both match ranges and snippet splitting.

Verify scenario **Lone CR stays inside the line**:

> GIVEN indexed source content `ab\rneedle` whose only `\r` is a lone CR  
> WHEN source-content search runs for `needle`  
> THEN the match range stays on line 1  
> AND the `\r` immediately before `needle` does not increment the start column  
> AND `startColumn` is `2`

`sdk:run-graph-search` forwards Code Graph file-match ranges unchanged. `code-graph:graph-store` persists full file content and does not define a separate line-break rule. The line-model contradiction therefore sits between the global cross-platform spec and `cli:graph-search` plus `LineIndex`.

### Evidence from `LineIndex` / `createLineIndex`

Graph search resolved `createLineIndex` at `packages/code-graph/src/application/use-cases/search-code-graph.ts:561` and `LineIndex` at line 538. Direct caller: `findSourceMatches` at line 650.

JSDoc on `LineIndex`: `Line breaks are \n and \r\n. A lone \r is not a line break.`

Line-start construction treats only `\n` (char code 10) as a break:

```561:566:packages/code-graph/src/application/use-cases/search-code-graph.ts
function createLineIndex(content: string): LineIndex {
  const lineStarts: number[] = [0]
  for (let i = 0; i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10) {
      lineStarts.push(i + 1)
    }
  }
```

Column mapping decrements when the previous code unit is `\r` (char code 13), including a lone CR immediately before the offset:

```589:593:packages/code-graph/src/application/use-cases/search-code-graph.ts
    const lineStart = lineStarts[lineIndex] ?? 0
    let column = pos - lineStart
    if (pos > lineStart && content.charCodeAt(pos - 1) === 13) {
      column -= 1
    }
```

Snippet splitting keeps a lone CR inside the line. A new line starts only after `\n`; a CRLF pair drops both terminator characters. JSDoc says splitting matches `content.split(/\r?\n/)`.

Worked result for `ab\rneedle` / query `needle`:

- no `\n`, so `lineStarts = [0]`
- `needle` starts at offset 3
- previous code unit is `\r`, so column becomes `3 - 1 = 2`
- range is line 1, `startColumn` 2 — matches the merged `cli:graph-search` scenario and the test at `search-code-graph.spec.ts` lines 1099–1125

Indexed source originates from disk (`contentBuffer.toString('utf-8')` in `index-code-graph.ts`). Search later parses that persisted text. Hash helpers elsewhere already treat lone CR as equivalent to LF (`normalizeNewlines` in `packages/core/src/domain/services/normalize-newlines.ts` rewrites both `\r\n` and lone `\r` to `\n`). That is a different operation from source-range line numbering.

### Interpretation A — global cross-platform spec is the governing rule

If “CRLF, lone CR, and LF are equivalent” means every parser of disk-originated text must treat all three as line breaks, then:

- `cli:graph-search` contradicts `_global/cross-platform` by requiring that a lone CR MUST NOT start a new line.
- `createLineIndex` implements the change spec, and therefore also diverges from the global spec.
- Tests that lock `ab\rneedle` to line 1 / column 2 encode that divergence.
- Docs that say only “LF and CRLF as equivalent line breaks” also omit lone-CR equivalence.

Supporting evidence for A:

- The global requirement names lone CR explicitly, alongside CRLF and LF.
- `_global/testing` also names lone CR for logical text identity, and requires tests to verify `_global/cross-platform` line-ending rules.
- Classic Mac / some Windows tools emit lone CR. A checkout that stored lone-CR files would get different line numbers than an LF copy of the same logical lines.

### Interpretation B — change spec and implementation are a scoped line-model

If “equivalent” means text using any of those endings remains readable and comparable, while line-oriented source locations follow the repository’s existing LF/CRLF line model, then:

- `cli:graph-search` can specialize file-search line arithmetic without rewriting the global hashing rule.
- `createLineIndex` matches the merged change spec and the archived `offsetsToRange` / `split(/\r?\n/)` behavior.
- Lone CR remaining inside the line keeps file-search ranges aligned with parser locations, symbol snippets, and spec/document snippet ranges.
- `_global/cross-platform` verify scenario for line endings is **CRLF checkout does not change identity** and talks about hashes / change detection, not 1-based source columns.
- `_global/testing` scopes lone-CR equivalence to “logical text identity” for hashes and marker files.
- The change design records an explicit decision: keep archived LF/CRLF and lone-CR file-search behaviour; treating lone CR as a line break across the graph is deferred.
- `createLineIndex` still makes CRLF and LF produce identical public ranges, which is the Windows-checkout case the global verify scenario actually describes.

### Reviewer status

The two specs currently give opposite instructions for lone CR in file search:

| Source                                             | Lone CR starts a new line?                              |
| -------------------------------------------------- | ------------------------------------------------------- |
| `default:_global/cross-platform` (literal reading) | Yes — CRLF, lone CR, and LF MUST be equivalent          |
| Merged `cli:graph-search`                          | No — lone CR MUST NOT start a new line                  |
| `createLineIndex` / `LineIndex`                    | No — only `\n` pushes a new line start                  |
| Tests / docs for this change                       | No — tests assert line 1; docs mention LF and CRLF only |

**User decision for this change:** lone CR stays as currently implemented. This finding remains open as a spec-consistency issue. Possible later resolutions, without treating either side as automatically wrong:

1. Treat this as a global-spec violation: change `cli:graph-search`, `createLineIndex`, tests, and docs so lone CR is a line break.
2. Treat this as an intentional scoped exception: amend `_global/cross-platform` (or add a documented exception) so source-location parsing may keep lone CR inside the line, while hashes still normalize lone CR to LF.
3. Treat “equivalent” as underspecified: clarify in the global spec whether equivalence means “same line breaks” or “same logical text after normalization.”

---

# Partial: default:\_global/architecture

## Requirements Summary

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

## Implementation Status

| Requirement                                         | Status                      | Evidence                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layered structure                                   | Implemented for this change | Edits stay in `code-graph` application use case, CLI adapter, tests, and docs. No new layer introduced. `code-graph` already has `domain` / `application` / `infrastructure`.                                                                                                                                                             |
| Domain layer is pure                                | N/A / unchanged             | No domain production files modified. `GraphStore` remains a domain port.                                                                                                                                                                                                                                                                  |
| Application layer uses ports only                   | Implemented                 | `SearchCodeGraph` still depends on abstract `GraphStore`. File header imports `GraphStore` from `../../domain/ports/graph-store.js`. `graph impact --file code-graph:src/application/use-cases/search-code-graph.ts --direction dependencies` shows domain ports/value objects/services. New `LineIndex` is a private application helper. |
| Rich domain entities                                | N/A                         | No entity changes.                                                                                                                                                                                                                                                                                                                        |
| Value objects expose behaviour                      | N/A                         | No VO production changes. `LineIndex` is not a domain VO.                                                                                                                                                                                                                                                                                 |
| Ports with shared construction are abstract classes | Unchanged / already true    | `export abstract class GraphStore` in `packages/code-graph/src/domain/ports/graph-store.ts`.                                                                                                                                                                                                                                              |
| Pure functions for stateless domain services        | N/A                         | `createLineIndex` is an application helper, not a domain service.                                                                                                                                                                                                                                                                         |
| Manual dependency injection                         | Implemented                 | `SearchCodeGraph` constructor still receives `GraphStore`. CLI still calls `runGraphSearch` from `@specd/sdk`.                                                                                                                                                                                                                            |
| Composition layer                                   | N/A                         | Composition files unchanged.                                                                                                                                                                                                                                                                                                              |
| YAML validated at infrastructure boundary           | N/A                         | No YAML I/O in this change.                                                                                                                                                                                                                                                                                                               |
| Adapter packages contain no business logic          | Implemented                 | CLI `search.ts` still resolves context, calls `runGraphSearch` once, and projects compact output. Ranking, line indexing, and candidate paging remain in Code Graph. SDK `runGraphSearch` still forwards provider results and projects paths.                                                                                             |
| No circular package dependencies                    | Implemented                 | No `package.json` dependency edits. `packages/cli/package.json` declares `@specd/sdk` and does not declare `@specd/core` or `@specd/code-graph`. `packages/sdk/package.json` depends on `@specd/code-graph` and `@specd/core`.                                                                                                            |
| CLI guide delivery adapter                          | N/A                         | Unrelated.                                                                                                                                                                                                                                                                                                                                |
| Curated public package entry points                 | Implemented                 | New helpers (`LineIndex`, `createLineIndex`, `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE`) are module-private. Public barrels unchanged.                                                                                                                                                                                                          |

## Discrepancies

None found in the change implementation against architecture requirements.

## Test Coverage

Architecture itself is structural. Application tests instantiate `SearchCodeGraph` with `InMemoryGraphStore`, which extends `GraphStore`. SDK tests now construct a typed `CodeGraphProvider` and `SdkHostContext` rather than importing infrastructure adapters.

## Missing Tests

- No architecture-specific tests are required for this performance/line-index/docs change.
- Existing layer-boundary lint remains the enforcement path (`_global/eslint`). This audit did not re-run lint.

## Spec Dependency Chain

- This spec: `_none — this is a global constraint spec_`
- Change spec `code-graph:graph-store` depends on `default:_global/architecture`.
- Change specs `cli:graph-search` and `sdk:run-graph-search` do not list architecture directly; they reach it through Code Graph composition/store and project context.
- Downstream of this audit: architecture constrains `code-graph:graph-store` (abstract port) and CLI/SDK host import policy.

## Summary counts

- Requirements reviewed: 14
- Implemented / unchanged-compliant: 7
- N/A to this change: 7
- Discrepancies: 0
- Missing tests: 0

---

# Partial: default:\_global/conventions

## Requirements Summary

- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). No `@ts-ignore` / `@ts-expect-error` without a co-located comment.
- ESM / `NodeNext`. Named exports only. `kebab-case.ts` source files; tests in mirrored `test/` as `.spec.ts`.
- No `any`; use `unknown` at boundaries.
- Explicit return types on public functions.
- Domain/application errors extend `SpecdError`.
- Private backing fields use `_`.
- Collection `list`/`search` return metadata first; content loaded on demand.
- Prefer `readonly` / `as const`.

## Implementation Status

| Requirement                               | Status                                                        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript strict mode                    | Implemented                                                   | `tsconfig.base.json` has `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. `packages/code-graph/tsconfig.json` and `packages/sdk/tsconfig.json` extend it. New `createLineIndex` guards `lineStarts[mid]` / `lineStarts[k]`. No `@ts-ignore` in the changed use-case file.                                                                                                                                                               |
| ESM only                                  | Implemented                                                   | `@specd/code-graph`, `@specd/cli`, and `@specd/sdk` have `"type": "module"`. New imports keep `.js` suffixes.                                                                                                                                                                                                                                                                                                                                              |
| Named exports only                        | Implemented                                                   | New symbols are private. Existing exports remain named.                                                                                                                                                                                                                                                                                                                                                                                                    |
| File naming                               | Implemented                                                   | `search-code-graph.ts`, `search-code-graph.spec.ts`, `run-graph-search.spec.ts`, `graph-search.spec.ts` follow kebab-case / mirrored `test/`.                                                                                                                                                                                                                                                                                                              |
| No `any`                                  | Implemented in change-touched production and SDK search tests | Graph/file search of changed production files found no `: any` / `as any`. `packages/sdk/test/orchestration/run-graph-search.spec.ts` contains neither `as any` nor `as unknown as`. ESLint turns `no-explicit-any` off for `packages/*/test/**/*.ts`, so lint would not catch test `any`; the SDK search test file is clean by inspection. Other SDK test files still contain `as any` / `as unknown as`; those files are outside this change’s edit set. |
| Explicit return types on public functions | Implemented                                                   | `SearchCodeGraph.execute` / `searchFiles` already annotated. New private helpers also have explicit return types.                                                                                                                                                                                                                                                                                                                                          |
| Error types                               | N/A                                                           | No new errors.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Underscore backing fields                 | Unchanged                                                     | No new getter-backed fields.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Lazy loading — metadata before content    | Implemented / consistent                                      | File search still uses persisted `FileNode.content` from the store. `--snippet` remains opt-in. Change does not add speculative live-file reads. Compact CLI file matches still expose matched `text`, which is the existing search contract.                                                                                                                                                                                                              |
| Immutability preference                   | Implemented                                                   | New types use `readonly` arrays (`readonly string[]`, `SourceRange` fields).                                                                                                                                                                                                                                                                                                                                                                               |

## Discrepancies

None found in the changed production code or in `run-graph-search.spec.ts` for the `any` ban.

Observation, not scored as a change regression: other SDK orchestration tests still use `as any` / `as unknown as`. ESLint exempts test files from `no-explicit-any`.

## Test Coverage

Conventions are mostly compile/lint enforced. The rewritten SDK search tests use typed fixtures (`satisfies CodeGraphProvider`, complete `SpecdConfig`, typed `Kernel`).

## Missing Tests

- No dedicated convention tests; enforcement is `tsc` + ESLint.
- This audit did not re-run `pnpm typecheck` or `pnpm lint`.

## Spec Dependency Chain

- This spec: `_none — this is a global constraint spec_`, plus a link to `default:_global/error-handling-conventions`.
- `default:_global/eslint` and `default:_global/docs` depend on conventions.
- `default:_global/testing` depends on conventions (ESM-only → Vitest).
- Change specs do not list conventions directly; project context includes it.

## Summary counts

- Requirements reviewed: 10
- Implemented / unchanged-compliant: 8
- N/A: 2
- Discrepancies: 0
- Missing tests: 0

---

# Partial: default:\_global/cross-platform

## Requirements Summary

- Equivalent production behaviour on macOS, Linux, and Windows.
- Paths via `node:path`; logical IDs keep `/`.
- No case-sensitivity assumptions; disk names Windows-valid.
- **Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.**
- Hashes / markers normalize to LF; UTF-8 without BOM on write; readers tolerate BOM.
- Portable process spawning; no POSIX-only permission/symlink assumptions; atomic replace; OS dirs from `os.*`.
- Tests and the three-OS CI job enforce these rules.

## Implementation Status

| Requirement                            | Status                                | Evidence                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portability is a baseline requirement  | Partial / contested                   | LF vs CRLF file-search output is implemented and tested as identical. Lone CR is intentionally **not** treated as a line break. See consistency question. User decision: keep current lone-CR implementation for this change.                                                                                                     |
| Filesystem paths                       | N/A / unchanged for new helpers       | `LineIndex` operates on UTF-16 string offsets, not host paths. SDK path projection still uses `node:path` `join` / `relative`. Search uses persisted logical `FileNode.path` values.                                                                                                                                              |
| Case sensitivity                       | N/A                                   | No path-identity changes.                                                                                                                                                                                                                                                                                                         |
| Names valid on every platform          | N/A                                   | No new disk names.                                                                                                                                                                                                                                                                                                                |
| Line endings and encoding              | **Discrepancy / consistency finding** | CRLF and LF ranges/snippets are equivalent. Lone CR is not treated as a line break. Search parses persisted indexed content that originated from disk. Indexer still reads source as UTF-8 via `contentBuffer.toString('utf-8')`; that path is outside this change’s production edit set. Search itself does not read live files. |
| Processes and shell                    | N/A                                   | No process spawning added.                                                                                                                                                                                                                                                                                                        |
| Permissions and symlinks               | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                                                                        |
| File locking, replacement, path length | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                                                                        |
| Directories and environment            | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                                                                        |
| Enforcement                            | Partial                               | New Vitest cases cover LF/CRLF identity and lone-CR non-break. CI still runs the three-OS matrix. There is no test that lone CR, LF, and CRLF copies of the same logical lines produce identical file-search ranges.                                                                                                              |

Hash/marker LF normalization is not part of this change. Existing helpers such as `normalizeNewlines` still rewrite both CRLF and lone CR to LF for digests.

## Discrepancies

1. **Lone CR line-break policy (primary).**
   - Global spec: CRLF, lone CR, and LF MUST be equivalent when parsing text read from disk.
   - Change spec + `createLineIndex` + tests: lone CR MUST NOT start a new line.
   - Both interpretations are in the consistency section above.
   - User already decided lone CR stays as currently implemented for this change. The contradiction remains recorded.

2. **BOM on persisted source (out of change edit set, noted only as context).**
   Cross-platform requires readers to tolerate a leading BOM. This change does not modify indexer reads. File search parses whatever string is already stored. Not scored as a regression introduced here.

## Test Coverage

Present:

- LF vs CRLF identical ranges, scores, totals, omitted counts (`search-code-graph.spec.ts` lines 964–1097).
- CRLF `\r` does not increment column (`ab\r\nX` → line 2, column 0).
- Lone CR stays on line 1 with `startColumn` 2 (lines 1099–1125).
- Snippets for LF/CRLF join with `\n` and contain no `\r`.
- Lone-CR snippet retains `\r`.
- CRLF ranges remain without `--snippet`.
- Mixed-ending oracle using `split('\n')` and trailing-`\r` strip.

Absent relative to a strict global reading:

- No test that a lone-CR copy of a multi-line file yields the same line numbers as LF/CRLF copies.

## Missing Tests

- If Interpretation A is accepted: add LF / CRLF / lone-CR equivalence tests for file-search ranges and snippets.
- If Interpretation B / the recorded user decision is accepted: current lone-CR tests match the change spec; a comment or spec note that file-search line arithmetic is exempt from “lone CR is a line break” would make the global contract auditable.
- No Windows-path tests are needed for the new `LineIndex` helpers; they operate on UTF-16 string offsets.

## Spec Dependency Chain

- This spec: `_none — this is a global constraint spec_`
- `default:_global/testing` depends on this spec (tests must verify production portability rules).
- `default:_global/continuous-integration` depends on this spec (three-OS job is the gate).
- Change specs do not list cross-platform directly; `cli:graph-search` Source line endings is the change-level specialization that currently conflicts with the literal global rule.

## Summary counts

- Requirements reviewed: 10
- Implemented: 1 (CRLF/LF file-search identity)
- Partial / contested: 2 (portability baseline; line endings)
- N/A: 7
- Discrepancies: 1 primary consistency finding
- Missing tests: 1 (lone-CR equivalence), depending on interpretation

---

# Partial: default:\_global/testing

## Requirements Summary

- Vitest only; tests in mirrored `test/` with `.spec.ts`.
- Unit-test use cases with mocked ports; no FS/network in unit tests.
- Port mocks fully implement the port; no partial mocks with `as unknown as Port`; unused methods throw `new Error('not implemented')`.
- Infra integration uses unique `os.tmpdir()` dirs and cleanup.
- Tests POSIX- and Windows-compatible; `node:path`; no sole `chmod 0o000`.
- Logical text identity treats CRLF and lone CR as equivalent to LF.
- Tests must also verify `_global/cross-platform` production rules.
- Given/When/Then names; no snapshots.

## Implementation Status

| Requirement                                   | Status                              | Evidence                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test runner                                   | Implemented                         | New/updated cases use Vitest `describe` / `it` / `expect` / `vi`.                                                                                                                                                                                                                                                                                                                      |
| Unit tests for domain and application layers  | Implemented                         | New code-graph tests call `SearchCodeGraph.execute` against `InMemoryGraphStore`. No filesystem. SDK tests mock the provider; they do not open SQLite.                                                                                                                                                                                                                                 |
| Port mocks are typed                          | Partial                             | `run-graph-search.spec.ts` no longer uses `as any` or `as unknown as`. `createMockGraphProvider` builds a full `CodeGraphProvider` with `satisfies CodeGraphProvider`. Unused **kernel** members throw `not implemented`. Unused **provider** methods are silent `vi.fn()` stubs, which return `undefined` rather than throwing. `InMemoryGraphStore` is a full `GraphStore` subclass. |
| Integration tests for infrastructure adapters | Implemented for the new SQLite case | Clamp test uses `mkdtempSync(join(tmpdir(), ...))`. File-level `afterEach` removes `tempDir`.                                                                                                                                                                                                                                                                                          |
| Tests are POSIX- and Windows-compatible       | Partial                             | New code-graph line-ending fixtures are in-memory strings with explicit `\n` / `\r\n` / `\r`. SQLite clamp test uses `os.tmpdir()` + `path.join`. Rewritten SDK tests still hardcode POSIX absolute fixture roots (`/repo`, `/repo/packages/core`). Production `toProjectRelativePath` calls host `relative` / `join` on those config paths.                                           |
| Fixtures are valid on Windows                 | Partial                             | SQLite test does not hardcode `/tmp`. SDK search tests do not create temp dirs, but they do embed `/repo/...` absolute paths in `SpecdConfig`.                                                                                                                                                                                                                                         |
| Tests verify the cross-platform contract      | Partial                             | LF/CRLF production rule is tested. Lone-CR equivalence is tested as a **non**-break, which verifies the change spec and the recorded user decision, and may fail a strict global reading.                                                                                                                                                                                              |
| Test naming                                   | Partial                             | New code-graph cases use `given … when … then …`. Rewritten SDK tests, new CLI exit-3 tests, and the SQLite clamp test use other phrasing.                                                                                                                                                                                                                                             |
| No snapshot tests                             | Implemented                         | New assertions are explicit.                                                                                                                                                                                                                                                                                                                                                           |

## Discrepancies

1. **Lone CR vs “CRLF and lone CR equivalent to LF” / “tests verify cross-platform”.** Same consistency question. The testing spec’s lone-CR sentence is scoped to hashes and marker files. File-search ranges are a different identity. The later requirement that tests verify `_global/cross-platform` pulls line endings back in. User decision: keep current lone-CR implementation. Finding still recorded.

2. **SDK provider mock unused methods do not throw.**
   - Spec: unused port methods throw `new Error('not implemented')`.
   - Code: unused `CodeGraphProvider` methods are `vi.fn()`. Kernel unused members do throw.
   - Interpretation A: testing-spec violation in the rewritten SDK tests.
   - Interpretation B: `vi.fn()` still implements every method, and accidental calls would surface as unexpected `undefined` rather than a typed success. The previous `as unknown as` violation is gone.

3. **SDK tests use hardcoded POSIX `/repo` roots while production projection uses host `path.relative` / `path.join`.**
   - Spec: tests that touch filesystem paths must use `node:path`; tests must pass on Windows.
   - Code: fixtures set `projectRoot: '/repo'` and workspace `codeRoot` values under `/repo`. `toProjectRelativePath` calls `relative(config.projectRoot, join(workspace.codeRoot, identity.relativePath))`.
   - Interpretation A: Windows CI risk; fixtures should be host-resolved.
   - Interpretation B: these tests never touch the real filesystem; Node often accepts `/repo` as a path on Windows; assertions compare projected relative strings such as `packages/core/src/auth.ts`. This audit did not run the suite on Windows.

4. **LF/CRLF identity test is narrower than the change-spec scenario.** The scenario requires identical ranking and occurrence suppression as well as ranges and counts. The new test searches each copy as an exact single file, so it compares per-file ranges/score/counts, not a combined ranking of LF vs CRLF files in one result set and not suppression against returned symbols.

5. **Test naming.** Spec requires `"given <state>, when <action>, then <outcome>"` for behaviour tests. New code-graph tests comply. Rewritten SDK tests (`projects canonical paths…`, `forwards file match range…`) and new CLI tests (`exits with code 3 when…`) do not.

## Test Coverage

New/updated tests added by this change:

- `given LF and CRLF copies of the same source, when file search runs, then match ranges ranking and counts are identical`
- `given lone CR content, when file search runs, then the match stays on line 1 with startColumn 2`
- `given LF and CRLF copies, when snippet search runs, then previews share content range and LF joins`
- `given lone CR content, when snippet search runs, then the snippet line still contains CR`
- `given CRLF content, when snippet search is off, then precise ranges remain and snippets are omitted`
- `given mixed line endings, when file search returns matches, then every range equals the split oracle`
- `given a file-category search, when candidate pages are requested, then the store limit is 512`
- `given snippet search, when candidate pages are requested, then the query omits snippet preference`
- SQLite: `clamps a source-content candidate page size above 512`
- CLI: help header `JSON/TOON output schema:`; exit 3 on open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`; successful search does not call `process.exit(0)`
- SDK: typed fixtures; `forwards file match range, text, kind, token, and snippet unchanged`

Pre-existing related coverage kept:

- `ranks later source candidate pages before applying the file limit`

SDK search-test cast check requested by the auditor:

- `packages/sdk/test/orchestration/run-graph-search.spec.ts`: **no** `as any`, **no** `as unknown as`
- Other SDK test files still contain those casts; they were not modified by this change

## Missing Tests

- Combined LF vs CRLF ranking/suppression in one result set.
- Lone-CR vs LF/CRLF line-number equivalence, if Interpretation A is accepted.
- Windows run of rewritten SDK path-projection fixtures, if `/repo` host-path behaviour is in doubt.
- Assertion that unused SDK provider mock methods throw, if the strict testing-spec reading is accepted.
- No CLI/SDK line-ending contract test; design says those hosts only project Code Graph ranges. Acceptable if Code Graph tests are the contract tests.

## Spec Dependency Chain

- Depends on `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`.
- `default:_global/continuous-integration` depends on this spec (CI runs the Vitest suite).
- Change implementation tests live in `@specd/code-graph`, `@specd/cli`, and `@specd/sdk`, all on the CI test path.

## Summary counts

- Requirements reviewed: 9
- Implemented: 4
- Partial: 5
- N/A: 0
- Discrepancies: 5
- Missing tests: 4

---

# Partial: default:\_global/docs

## Requirements Summary

Relevant to this change:

- Docs live under `docs/` in the prescribed tree.
- `docs/guide/` requires `title`, `description`, integer `sidebar_position`.
- Code Graph capabilities MUST be prominently documented.
- Every CLI command has a `docs/cli/` page; **output contract changes MUST update the corresponding documentation in the same change**.
- `docs/cli/cli-reference.md` is explicitly listed when a listing/summary or CLI output contract changes.
- User-facing CLI recipes live in `docs/guide/cli.md`.
- JSDoc on functions/methods/classes/types/interfaces.
- Documentation stays aligned when public contracts change; follow-up-only doc fixes are rejected.
- Illustrative doc list is not exhaustive.

Change-spec documentation requirement (`cli:graph-search`):

> The CLI `--help` schema, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` SHALL document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors.

Design docs check: mention LF/CRLF; do not claim lone CR is a line break. Also rewrite `cli-reference.md` compact contract.

Other requirements (ADR format/numbering, MCP, SDK tombstone, skills guide, guide-sdk) are project-wide and not modified by this change.

## Implementation Status

| Requirement                             | Status                                                            | Evidence                                                                                                                                                                                                                                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory structure                     | Implemented                                                       | Updates are in `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md`.                                                                                                                                                                                                           |
| User guide frontmatter                  | Implemented                                                       | `docs/guide/code-graph.md` still has `title`, `description`, `sidebar_position: 10`.                                                                                                                                                                                                                       |
| Code Graph prominently documented       | Implemented                                                       | `--files` section remains; LF/CRLF sentence present. Compact default output section remains.                                                                                                                                                                                                               |
| CLI documentation / output contract     | Implemented for the three named files, with residual wording gaps | See docs check below. `cli-reference.md` now documents compact `line`/`col`/`text`, `--docs`, `--detailed`, `otherMatches`, selectors, and LF/CRLF.                                                                                                                                                        |
| Guide recipes                           | Partial / unchanged                                               | `docs/guide/cli.md` still lists graph-search flags and does not document compact schema or LF/CRLF. Change design named the three files above, not `cli.md`.                                                                                                                                               |
| SDK collection frontmatter              | N/A for the three edited files                                    | `docs/guide/code-graph.md` is a user guide. `docs/cli/*` are command references.                                                                                                                                                                                                                           |
| JSDoc on all symbols                    | Implemented for new production symbols                            | `LineIndex`, `range`, `lines`, `createLineIndex`, nested `resolve`, page-size constant, and updated `buildSnippet` have JSDoc with `@param` / `@returns`. Tests are JSDoc-exempt. SDK test helpers added JSDoc even though tests are exempt.                                                               |
| Docs stay aligned with contract changes | Mostly implemented                                                | The three required files were updated in this working tree. Residual: user-guide `--files` prose still describes “match kind, source range”.                                                                                                                                                               |
| ADR creation                            | Observation                                                       | Design chose a non-obvious line-ending rule (lone CR is not a break) and rejected the alternative. No new ADR was added. `_global/docs` says significant decisions include non-obvious choices between real alternatives. This may be considered restoration of archived behaviour, or it may need an ADR. |

### Docs check requested by the auditor

**`docs/cli/cli-reference.md` (`### graph search`, lines 1380–1535)**

- Options table includes `--docs` and `--detailed`.
- Compact default: `exactSymbols` / `relatedSymbols` with `workspace`, `selector`, `line`.
- Compact file matches: `line`, `col`, `text`, plus `snippet` with `--snippet`.
- Documents `otherMatches`, `meta`, and `omitted`.
- Documents universal selectors: `<projectRelativePath>:<kind>:<qualifiedIdentifier>`.
- JSON example uses compact `{ "line": 8, "col": 3, "text": "implementation review" }`.
- States: `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.
- Does **not** claim lone CR is a line break.
- Nested `range` / `provenance` example from the previous audit is gone.

**`docs/cli/graph.md`**

- Frontmatter present.
- Output Schema documents compact symbols, files (`line`, `col`, `text`), `otherMatches`, `--docs`, `--detailed`, selectors.
- Files bullet: `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.
- Options table still omits `--snippet` (and several other search flags that `cli-reference.md` lists). `--snippet` appears only in the Files output bullet.

**`docs/guide/code-graph.md`**

- Frontmatter present.
- Compact Default Output section documents selectors, `otherMatches`, `--docs`, `--detailed`.
- **Source File Content Search (`--files`)**: `Source ranges and snippets treat LF and CRLF as equivalent line breaks.`
- The same `--files` paragraph still says: `Each hit reports the file, match kind, source range, and matched text.` That wording describes the detailed/internal match shape more than compact `line` / `col` / `text`.
- Does **not** mention lone CR.

**Help schema (`packages/cli/src/commands/graph/search.ts`)**

- Header is exactly `JSON/TOON output schema:`.
- Compact typed block includes `files[].matches` with `line`, `col`, `text`, `snippet?`, plus `otherMatches`, `meta`, `omitted`.
- Help text does not mention LF/CRLF or lone CR. The change-spec docs requirement names `--help` for compact schema, not for the line-ending sentence.

## Discrepancies

1. **Docs document LF/CRLF equivalence and omit lone CR.**
   - Aligns with Interpretation B, the change design, and the recorded user decision.
   - Under Interpretation A, docs also fail to state that lone CR is equivalent to LF/CRLF.
   - Even under Interpretation B, a reader of `_global/cross-platform` cannot tell from these docs that file search keeps lone CR inside the line.

2. **`docs/guide/code-graph.md` `--files` prose still uses “match kind, source range”.**
   - Change spec requires that file to document the compact default schema.
   - Compact schema is documented in the earlier Compact Default Output section, but the `--files` subsection was not rewritten to `line` / `col` / `text`.
   - Counter-evidence: LF/CRLF sentence was added; compact selectors/`otherMatches`/`--docs`/`--detailed` are documented higher on the page.

3. **`docs/cli/graph.md` options table omits `--snippet`.**
   - Compact output schema mentions `--snippet`.
   - `cli-reference.md` lists `--snippet`.
   - This gap likely pre-exists the two-line LF/CRLF edit; it still leaves the dedicated command page incomplete relative to `_global/docs` CLI documentation.

4. **`docs/guide/cli.md` not updated.**
   - Global docs: CLI recipes live there.
   - Current text lists flags, not compact schema or line endings.
   - Counter-evidence: change design and `cli:graph-search` named three other files, all of which were updated.

5. **Possible missing ADR** for the lone-CR line-model decision. Both sides: the decision is non-obvious and rejected a real alternative; it is also an implementation restoration of archived behaviour rather than a new architecture.

Previous-audit finding that `cli-reference.md` still described nested `range` is **resolved** in the current working tree.

## Test Coverage

Docs requirements are not unit-tested in this change. CLI help tests assert the schema header and `--docs` / `--detailed`, not the docs files.

## Missing Tests

- No automated docs assertion that the three files mention LF/CRLF and do not claim lone CR is a line break.
- No docs test that `cli-reference.md`, `graph.md`, and `code-graph.md` all describe compact `line`/`col`/`text`.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- Change spec `cli:graph-search` imposes the concrete doc targets: `--help`, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md`.
- `_global/docs` CLI documentation and “documentation stays aligned” requirements are the global counterparts of that change-spec docs clause.

## Summary counts

- Requirements reviewed: 12 (change-relevant subset of the global docs spec)
- Implemented: 7
- Partial: 3
- N/A / unchanged project-wide: 2
- Discrepancies: 5
- Missing tests: 2

---

# Partial: default:\_global/eslint

## Requirements Summary

- No `any`; named exports; explicit public return types; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces, including internal helpers: description, `@param`, `@returns` (omit for void), `@throws` when applicable.
- Layer boundaries via `no-restricted-imports`.
- Tests exempt from JSDoc; `dist/` and `node_modules/` excluded.
- Lint errors resolved before commit.
- Verify scenario: `: any` or `as any` in a `.ts` file must be reported. ESLint config currently turns `no-explicit-any` **off** for `packages/*/test/**/*.ts`.

## Implementation Status

| Requirement                         | Status                                  | Evidence                                                                                                                                                              |
| ----------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `any`                            | Implemented in changed production files | No `: any` / `as any` in `search-code-graph.ts` or CLI `search.ts`. SDK search tests also contain no `as any`, even though test lint would allow it.                  |
| Named exports only                  | Implemented                             | New helpers are not exported.                                                                                                                                         |
| Explicit return types on public API | Implemented                             | Public methods already annotated; new private helpers also annotated.                                                                                                 |
| Kebab-case filenames                | Implemented                             | `search-code-graph.ts`, `run-graph-search.spec.ts`.                                                                                                                   |
| JSDoc on all functions and classes  | Implemented for new production symbols  | Interface, methods, `createLineIndex`, nested `resolve`, constant, and `buildSnippet` have descriptions and required tags. Nested `resolve` is a function with JSDoc. |
| Layer boundary enforcement          | Implemented                             | Application file still imports domain ports/services/VOs only.                                                                                                        |

This audit did not re-run `pnpm lint`. Status is from source inspection.

## Discrepancies

None found in the new production symbols.

Observation: the ESLint verify scenario says `as any` in a `.ts` file must be reported, but test files disable `no-explicit-any`. That is a pre-existing spec/config mismatch, not introduced by this change. The rewritten SDK search tests do not rely on that exemption.

## Test Coverage

ESLint is the enforcement mechanism. Test helpers such as `oracleRange` are in `*.spec.ts` and exempt from JSDoc.

## Missing Tests

- Lint was not executed in this read-only audit.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- Enforces architecture layer import rules from `default:_global/architecture`.
- Change production edits are in packages covered by root `eslint.config.js`.

## Summary counts

- Requirements reviewed: 6
- Implemented: 6
- Discrepancies: 0
- Missing tests: 0 (lint run not part of this partial)

---

# Partial: default:\_global/error-handling-conventions

## Requirements Summary

- User-facing errors follow the Specd Error Contract (`specd: true`, stable `code`, actionable message).
- Core and dependent packages extend `SpecdError`.
- `UPPER_SNAKE_CASE` codes; optional metadata; JSDoc on error classes.
- Expected validation failures MUST NOT use generic `Error`.

## Implementation Status

| Requirement              | Status          | Evidence                                                                                                                    |
| ------------------------ | --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Specd Error Contract     | N/A / unchanged | No new error classes. CLI tests construct busy/stale failures with `specd: true` and `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE`. |
| core Mandate             | N/A             | Core untouched.                                                                                                             |
| Monorepo Package Mandate | N/A             | No new code-graph errors.                                                                                                   |
| Error Code Naming        | N/A / unchanged | Existing `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` remain `UPPER_SNAKE_CASE`.                                                 |
| Actionable Messaging     | N/A / unchanged | Store/provider failures still propagate. CLI tests use the existing busy message.                                           |
| Metadata Extraction      | N/A             | Unchanged.                                                                                                                  |
| JSDoc Documentation      | N/A             | No new error classes. New helpers document parameters and returns; they do not throw domain errors.                         |

CLI `search.ts` still routes failures through `handleError` / `cliError`. `search.ts` contains no `process.exit`. Merged `cli:graph-search` requires exit 3 for open failure, busy, and stale; tests cover those paths.

## Discrepancies

None. Design states: no new error classes; store failures propagate unchanged; `handleError` mapping stays as-is.

## Test Coverage

- CLI: provider open failure exits 3.
- CLI: `GRAPH_BUSY` after open exits 3.
- CLI: `GRAPH_PROVIDER_STALE` after open exits 3.

## Missing Tests

None required by this global spec beyond the change-spec exit-3 scenarios, which now exist.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- `code-graph:graph-store` constraints require store errors to extend `SpecdCodeGraphError` → `SpecdError`.
- Change spec `cli:graph-search` Error cases depend on the existing infrastructure error path.

## Summary counts

- Requirements reviewed: 7
- Implemented / N/A: 7
- Discrepancies: 0
- Missing tests: 0

---

# Partial: default:\_global/logging

## Requirements Summary

- Console-compatible `log` / `info` / `debug` / `warn` / `error`.
- `log` aliases `info`.
- Minimal implementations map `fatal` → `error` + `[FATAL]`, `trace` → `debug`/`log` + `[TRACE]`.
- Level semantics.
- Production code SHOULD avoid direct global `console` in favour of the logging abstraction.

## Implementation Status

| Requirement             | Status      | Evidence                                                                                          |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------------- |
| Console Compatibility   | N/A         | No logging interface added.                                                                       |
| Method Aliasing         | N/A         | Unchanged.                                                                                        |
| Level Mapping           | N/A         | Unchanged.                                                                                        |
| Log Level Semantics     | N/A         | Unchanged.                                                                                        |
| Policy on Console Usage | Implemented | Search of `search-code-graph.ts` and CLI `search.ts` found no `console.`. New helpers do not log. |

## Discrepancies

None.

## Test Coverage

No logging tests apply.

## Missing Tests

None.

## Spec Dependency Chain

- This spec: `_none — this is a global constraint spec_`
- Change specs do not list logging; production search path remains silent except existing CLI output/error handling.

## Summary counts

- Requirements reviewed: 5
- Implemented: 1
- N/A: 4
- Discrepancies: 0
- Missing tests: 0

---

# Partial: default:\_global/continuous-integration

## Requirements Summary

- Track `.github/workflows/ci.yml`.
- Same job on macOS, Ubuntu, and Windows; any failure blocks merge.
- PR + push to `main`; do not call Gemini workflows.
- pnpm 10.6.5, Node 22, frozen lockfile; native modules from install.
- `pnpm build` → `pnpm typecheck` → `pnpm test`.
- Vitest includes `@specd/code-graph`, `@specd/cli`, and `@specd/sdk`; excludes mcp/public-web.

## Implementation Status

| Requirement                             | Status                | Evidence                                                                                                                                                                                                      |
| --------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow file is tracked                | Unchanged / compliant | `.github/workflows/ci.yml` still present. This change does not edit CI files.                                                                                                                                 |
| Three operating systems                 | Unchanged / compliant | Matrix remains `macos-latest`, `ubuntu-latest`, `windows-latest`.                                                                                                                                             |
| Matrix enforces cross-platform contract | Unchanged             | New tests will run on all three runners once CI executes this branch. No runner exclusion added. Residual: lone-CR policy is not something CI can decide; Windows would only show whether current tests pass. |
| When the workflow runs                  | Unchanged / compliant | `pull_request` and `push` to `main`.                                                                                                                                                                          |
| Toolchain install                       | Unchanged / compliant | pnpm 10.6.5, Node 22, `pnpm install --frozen-lockfile`.                                                                                                                                                       |
| Checks                                  | Unchanged / compliant | build → typecheck → test. `@specd/code-graph`, `@specd/cli`, and `@specd/sdk` remain in the test set via package `vitest run`.                                                                                |

## Discrepancies

None introduced by this change.

Residual risk: rewritten SDK tests use POSIX `/repo` fixture roots while production projection uses host `path.relative`. If that fails only on Windows, the CI matrix is the gate that would catch it. This audit did not run the three-OS matrix.

## Test Coverage

CI coverage is workflow-level. This audit did not re-run the full three-OS matrix.

## Missing Tests

- None required of the CI spec itself.
- The new Vitest files are already on the CI test path for `@specd/code-graph`, `@specd/cli`, and `@specd/sdk`.

## Spec Dependency Chain

- Depends on `default:_global/testing` and `default:_global/cross-platform`.
- Enforcement path for the lone-CR / cross-platform consistency question is review, not a CI rule of its own.
- Change tests added under code-graph, CLI, and SDK packages are included by `pnpm test`.

## Summary counts

- Requirements reviewed: 6
- Implemented / unchanged-compliant: 6
- Discrepancies: 0
- Missing tests: 0

---

## Cross-cutting notes

### Change implementation vs merged `cli:graph-search` line-ending requirement

For LF/CRLF and lone-CR **file search**, implementation matches the merged change spec:

- LF and CRLF copies produce identical ranges in tests.
- `\r` of a CRLF pair does not increment the column.
- Lone CR stays inside the line (`ab\rneedle` → line 1, column 2).
- Snippets split with `/\r?\n/` semantics and join with `\n`.
- Ranges remain present without snippets.
- Search still uses persisted content; page size is 512; later pages can still win.
- Candidate queries omit snippet preference.
- SQLite clamps a requested page of 513 to 512.

The open issue is conformance of that change spec to `_global/cross-platform`, not a mismatch between `createLineIndex` and `cli:graph-search`. The user already decided lone CR stays as currently implemented for this change.

### SDK tests cast check

`packages/sdk/test/orchestration/run-graph-search.spec.ts` contains no `as any` and no `as unknown as`. Typed provider, config, and host fixtures replaced the previous casts. Remaining testing-spec questions are unused provider methods using `vi.fn()` rather than throwing, POSIX `/repo` fixtures, and test naming.

### Docs updates vs previous global audit

`docs/cli/cli-reference.md` is now updated for compact schema and LF/CRLF. The earlier finding that it still described nested `range` is closed. Remaining docs gaps are lone-CR omission, user-guide `--files` wording, and the `graph.md` options table omitting `--snippet`.

### Tasks artifact drift (not a global spec, noted for reviewers)

`tasks.md` sections 1.3 and 3.2 still describe lone CR as a line start. Section 6 records the follow-up that restored archived lone-CR-inside-line behaviour. Implementation and merged specs follow section 6.

---

## Aggregate summary counts

| Spec                                         | Reviewed | Implemented / compliant | Partial / contested |    N/A | Discrepancies | Missing tests |
| -------------------------------------------- | -------: | ----------------------: | ------------------: | -----: | ------------: | ------------: |
| `default:_global/architecture`               |       14 |                       7 |                   0 |      7 |             0 |             0 |
| `default:_global/conventions`                |       10 |                       8 |                   0 |      2 |             0 |             0 |
| `default:_global/cross-platform`             |       10 |                       1 |                   2 |      7 |             1 |             1 |
| `default:_global/testing`                    |        9 |                       4 |                   5 |      0 |             5 |             4 |
| `default:_global/docs`                       |       12 |                       7 |                   3 |      2 |             5 |             2 |
| `default:_global/eslint`                     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| `default:_global/error-handling-conventions` |        7 |                       0 |                   0 |      7 |             0 |             0 |
| `default:_global/logging`                    |        5 |                       1 |                   0 |      4 |             0 |             0 |
| `default:_global/continuous-integration`     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| **Total**                                    |   **79** |                  **40** |              **10** | **29** |        **11** |         **7** |

**Highest-priority finding:** lone CR. `_global/cross-platform` says CRLF, lone CR, and LF MUST be equivalent when parsing disk text. Merged `cli:graph-search` and `LineIndex` require and implement the opposite for file-search lines. The user already decided lone CR stays as currently implemented for this change; the contradiction is still recorded for reviewer traceability.
