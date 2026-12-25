# Partial compliance audit: global specs

- **Change:** `graph-search-file-source-perf`
- **Change path:** `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **Mode:** change-scoped global-spec audit
- **Merged change spec used:** `cli:graph-search` via `changes spec-preview`
- **Graph:** `state: current`, `stale: false`, `lastIndexedRef: f0a04e4ad`
- **Implementation files in scope (working tree vs HEAD):**
  - `packages/code-graph/src/application/use-cases/search-code-graph.ts`
  - `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`
  - `docs/cli/graph.md`
  - `docs/guide/code-graph.md`
- **Audit rule:** neither spec nor code is treated as automatically correct. Discrepancies list both interpretations.

---

## Consistency question: lone CR vs `_global/cross-platform`

This is the primary cross-spec finding for this change.

### Evidence from specs

**`default:_global/cross-platform` — Requirement: Line endings and encoding**

> Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. Content hashes, change detection, and marker files that record installed state MUST compute on content normalized to LF. Text written by specd MUST be UTF-8 without BOM, and readers MUST tolerate a leading BOM. Code MUST NOT use `os.EOL` to decide the format of persisted files.

**`default:_global/testing` — Requirement: Tests are POSIX- and Windows-compatible**

> When logical text identity matters (content hashes, “already installed” marker files), tests and production helpers under test MUST treat CRLF and lone CR as equivalent to LF so Windows checkouts do not spuriously fail.

**Merged `cli:graph-search` — Requirement: Source line endings** (from `changes spec-preview`)

> Source-file match ranges and snippet previews SHALL treat LF (`\n`) and CRLF (`\r\n`) as equivalent line breaks. Indexed source content that differs only in those line endings SHALL produce identical 1-based `startLine`/`endLine` and identical `startColumn`/`endColumn` for corresponding occurrences. A `\r` that belongs to a CRLF pair MUST NOT increment the column. Offsets and columns SHALL remain UTF-16 code units.
>
> A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line. It SHALL remain inside the current line for both match ranges and snippet splitting.

Verify scenario **Lone CR stays inside the line**:

> GIVEN indexed source content `ab\rneedle` whose only `\r` is a lone CR  
> WHEN source-content search runs for `needle`  
> THEN the match range stays on line 1  
> AND the `\r` immediately before `needle` does not increment the start column  
> AND `startColumn` is `2`

### Evidence from `createLineIndex`

`createLineIndex` lives in `packages/code-graph/src/application/use-cases/search-code-graph.ts`. Graph search resolved it as `code-graph:packages/code-graph/src/application/use-cases/search-code-graph.ts:function:createLineIndex` at line 561. Direct caller: `findSourceMatches` at line 650.

Line-start construction only treats `\n` (char code 10) as a break:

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

Snippet splitting keeps a lone CR inside the line. A new line starts only after `\n`; a CRLF pair drops both terminator characters:

```620:636:packages/code-graph/src/application/use-cases/search-code-graph.ts
    lines(): readonly string[] {
      if (cachedLines !== undefined) return cachedLines
      const result: string[] = []
      for (let k = 0; k < lineStarts.length; k += 1) {
        const lineStart = lineStarts[k]
        if (lineStart === undefined) continue
        const nextStart = lineStarts[k + 1]
        if (nextStart === undefined) {
          result.push(content.slice(lineStart))
          continue
        }
        const crlf =
          nextStart >= 2 &&
          content.charCodeAt(nextStart - 2) === 13 &&
          content.charCodeAt(nextStart - 1) === 10
        result.push(content.slice(lineStart, nextStart - (crlf ? 2 : 1)))
      }
```

JSDoc on `LineIndex` states: `Line breaks are \n and \r\n. A lone \r is not a line break.`

Worked result for `ab\rneedle` / query `needle`:

- no `\n`, so `lineStarts = [0]`
- `needle` starts at offset 3
- previous code unit is `\r`, so column becomes `3 - 1 = 2`
- range is line 1, `startColumn` 2 — matches the merged `cli:graph-search` scenario and the test at `search-code-graph.spec.ts` lines 1099–1125

### Interpretation A — global cross-platform spec is the governing rule

If “CRLF, lone CR, and LF are equivalent” means every parser of disk-originated text must treat all three as line breaks, then:

- `cli:graph-search` contradicts `_global/cross-platform` by requiring that a lone CR MUST NOT start a new line.
- `createLineIndex` implements the change spec, and therefore also diverges from the global spec.
- Tests that lock `ab\rneedle` to line 1 / column 2 encode that divergence.
- Docs that say only “LF and CRLF as equivalent line breaks” also omit lone-CR equivalence.

Supporting evidence for A:

- The global requirement names lone CR explicitly, alongside CRLF and LF.
- `_global/testing` also names lone CR for logical text identity.
- Indexed file content originates from disk (`readFileSync(..., 'utf-8')` / `contentBuffer.toString('utf-8')` in `index-code-graph.ts`). Search later parses that persisted text.
- Classic Mac / some Windows tools emit lone CR. A Windows or macOS checkout that stored lone-CR files would get different line numbers than an LF copy of the same logical lines.

### Interpretation B — change spec and implementation are a scoped line-model, and “equivalent” is about identity/readability rather than making lone CR a line break

If “equivalent” means text using any of those endings remains readable and comparable, while line-oriented source locations follow the repository’s existing LF/CRLF line model, then:

- `cli:graph-search` can specialize file-search line arithmetic without rewriting the global hashing rule.
- `createLineIndex` matches the merged change spec and the archived `offsetsToRange` / `split(/\r?\n/)` behavior.
- Lone CR remaining inside the line keeps file-search ranges aligned with parser locations, symbol snippets, and spec/document snippet ranges, which the design says still split on LF/CRLF only.
- Hash helpers elsewhere already treat lone CR as equivalent to LF (`normalizeNewlines` in `packages/core/src/domain/services/normalize-newlines.ts` and `compute-graph-fingerprint.ts` rewrite both `\r\n` and lone `\r` to `\n`). That is a different operation from source-range line numbering.

Supporting evidence for B:

- `_global/cross-platform` verify scenario for line endings is **CRLF checkout does not change identity** and talks about hashes / change detection, not 1-based source columns.
- `_global/testing` scopes lone-CR equivalence to “logical text identity” for hashes and marker files.
- The change design records an explicit decision: keep archived LF/CRLF and lone-CR file-search behaviour; treating lone CR as a line break across the graph is deferred.
- `createLineIndex` still makes CRLF and LF produce identical public ranges, which is the Windows-checkout case the global verify scenario actually describes.

### Reviewer decision needed

The two specs currently give opposite instructions for lone CR in file search:

| Source                                             | Lone CR starts a new line?                              |
| -------------------------------------------------- | ------------------------------------------------------- |
| `default:_global/cross-platform` (literal reading) | Yes — CRLF, lone CR, and LF MUST be equivalent          |
| Merged `cli:graph-search`                          | No — lone CR MUST NOT start a new line                  |
| `createLineIndex`                                  | No — only `\n` pushes a new line start                  |
| Tests / docs for this change                       | No — tests assert line 1; docs mention LF and CRLF only |

Possible resolutions, without assuming which side is wrong:

1. Treat this as a global-spec violation: change `cli:graph-search`, `createLineIndex`, tests, and docs so lone CR is a line break.
2. Treat this as an intentional scoped exception: amend `_global/cross-platform` (or add a documented exception) so source-location parsing may keep lone CR inside the line, while hashes still normalize lone CR to LF.
3. Treat “equivalent” as underspecified: clarify in the global spec whether equivalence means “same line breaks” or “same logical text after normalization.”

---

## Spec: `default:_global/architecture`

### Requirements Summary

- Packages with business logic use `domain` / `application` / `infrastructure`; inner layers never import outer layers.
- Domain is pure (no I/O).
- Application talks to the outside world only through ports.
- Rich entities, value objects, abstract-class ports, pure domain functions, manual DI.
- Optional `composition/` is the only layer that imports infrastructure.
- YAML validated at the infrastructure boundary.
- Adapter packages (`cli`, `mcp`, `plugin-*`) contain no business logic.
- One-way package DAG; curated public barrels.

### Implementation Status

| Requirement                                         | Status                      | Evidence                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layered structure                                   | Implemented for this change | Edits stay in `code-graph` application use case, tests, and docs. No new layer introduced.                                                                                                                                                                                                                             |
| Domain layer is pure                                | N/A / unchanged             | No domain files modified.                                                                                                                                                                                                                                                                                              |
| Application layer uses ports only                   | Implemented                 | `SearchCodeGraph` still depends on abstract `GraphStore`. `graph impact --file code-graph:src/application/use-cases/search-code-graph.ts --direction dependencies` shows domain ports/value objects/services; no new infrastructure import. File header imports `GraphStore` from `../../domain/ports/graph-store.js`. |
| Rich domain entities                                | N/A                         | No entity changes.                                                                                                                                                                                                                                                                                                     |
| Value objects expose behaviour                      | N/A                         | No VO changes. New `LineIndex` is a private application helper, not a domain VO.                                                                                                                                                                                                                                       |
| Ports with shared construction are abstract classes | Unchanged / already true    | `GraphStore` is `export abstract class GraphStore`.                                                                                                                                                                                                                                                                    |
| Pure functions for stateless domain services        | N/A                         | `createLineIndex` is an application helper, not a domain service.                                                                                                                                                                                                                                                      |
| Manual dependency injection                         | Implemented                 | `SearchCodeGraph` constructor still receives `GraphStore`.                                                                                                                                                                                                                                                             |
| Composition layer                                   | N/A                         | Composition files unchanged.                                                                                                                                                                                                                                                                                           |
| YAML validated at infrastructure boundary           | N/A                         | No YAML I/O in this change.                                                                                                                                                                                                                                                                                            |
| Adapter packages contain no business logic          | Implemented                 | Design and git diff: CLI and SDK sources unchanged. Search semantics remain in Code Graph.                                                                                                                                                                                                                             |
| No circular package dependencies                    | Implemented                 | No `package.json` dependency edits.                                                                                                                                                                                                                                                                                    |
| CLI guide delivery adapter                          | N/A                         | Unrelated.                                                                                                                                                                                                                                                                                                             |
| Curated public package entry points                 | Implemented                 | New helpers are module-private; public barrels unchanged.                                                                                                                                                                                                                                                              |

### Discrepancies

None found in the change implementation against architecture requirements.

### Test Coverage

Architecture itself is structural. Application tests instantiate `SearchCodeGraph` with `InMemoryGraphStore`, which is a store double rather than a concrete SQLite adapter. That matches “use cases receive ports.”

### Missing Tests

- No architecture-specific tests are required for this performance/line-index change.
- Existing layer-boundary lint remains the enforcement path (`_global/eslint`).

### Summary counts

- Requirements reviewed: 14
- Implemented / unchanged-compliant: 8
- N/A to this change: 6
- Discrepancies: 0
- Missing tests: 0

---

## Spec: `default:_global/conventions`

### Requirements Summary

- Strict TypeScript, ESM / NodeNext, named exports, kebab-case files.
- No `any`; explicit return types on public functions.
- Domain/application errors extend `SpecdError`.
- Private backing fields use `_`.
- Collection `list`/`search` return metadata first; content loaded on demand.
- Prefer `readonly` / `as const`.

### Implementation Status

| Requirement                               | Status                   | Evidence                                                                                                                                                                                                                 |
| ----------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TypeScript strict mode                    | Implemented              | `packages/code-graph/tsconfig.json` extends `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. New code uses `lineStarts[mid]` guards consistent with unchecked index access. |
| ESM only                                  | Implemented              | `@specd/code-graph` has `"type": "module"`. New imports keep `.js` suffixes.                                                                                                                                             |
| Named exports only                        | Implemented              | New symbols are private (`LineIndex`, `createLineIndex`, page-size constant). Existing exports remain named.                                                                                                             |
| File naming                               | Implemented              | `search-code-graph.ts` and `search-code-graph.spec.ts` under mirrored `test/`.                                                                                                                                           |
| No `any`                                  | Implemented              | Graph file search for `: any` in the use-case file returned no file hits.                                                                                                                                                |
| Explicit return types on public functions | Implemented              | `SearchCodeGraph.execute` / `searchFiles` already annotated. New private helpers also have explicit return types.                                                                                                        |
| Error types                               | N/A                      | No new errors.                                                                                                                                                                                                           |
| Underscore backing fields                 | Unchanged                | No new getter-backed fields.                                                                                                                                                                                             |
| Lazy loading — metadata before content    | Implemented / consistent | File search still uses persisted `FileNode.content` from the store. `--snippet` remains opt-in. Change does not add speculative live-file reads.                                                                         |
| Immutability preference                   | Implemented              | New types use `readonly` arrays (`readonly string[]`, `SourceRange` fields).                                                                                                                                             |

### Discrepancies

None found in the changed production code.

### Test Coverage

Conventions are mostly compile/lint enforced. The new tests live at `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`.

### Missing Tests

- No dedicated convention tests; enforcement is `tsc` + ESLint.

### Summary counts

- Requirements reviewed: 10
- Implemented / unchanged-compliant: 9
- N/A: 1
- Discrepancies: 0
- Missing tests: 0

---

## Spec: `default:_global/cross-platform`

### Requirements Summary

- Equivalent production behaviour on macOS, Linux, and Windows.
- Paths via `node:path`; logical IDs keep `/`.
- No case-sensitivity assumptions; disk names Windows-valid.
- **Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.**
- Hashes / markers normalize to LF; UTF-8 without BOM on write; readers tolerate BOM.
- Portable process spawning; no POSIX-only permission/symlink assumptions; atomic replace; OS dirs from `os.*`.

### Implementation Status

| Requirement                            | Status                                | Evidence                                                                                                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portability is a baseline requirement  | Partial / contested                   | LF vs CRLF file-search output is implemented and tested as identical. Lone CR is intentionally **not** treated as a line break. See consistency question.                                                                                                                               |
| Filesystem paths                       | N/A / unchanged                       | Search uses persisted logical `FileNode.path` values. New code does not concatenate host paths.                                                                                                                                                                                         |
| Case sensitivity                       | N/A                                   | No path-identity changes.                                                                                                                                                                                                                                                               |
| Names valid on every platform          | N/A                                   | No new disk names.                                                                                                                                                                                                                                                                      |
| Line endings and encoding              | **Discrepancy / consistency finding** | CRLF and LF ranges/snippets are equivalent. Lone CR is not treated as a line break. Indexer still reads source as UTF-8 without a BOM-strip in the sampled `contentBuffer.toString('utf-8')` path; that path is outside this change’s edit set. Search itself does not read live files. |
| Processes and shell                    | N/A                                   | No process spawning added.                                                                                                                                                                                                                                                              |
| Permissions and symlinks               | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                              |
| File locking, replacement, path length | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                              |
| Directories and environment            | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                              |
| Enforcement                            | Partial                               | New Vitest cases cover LF/CRLF identity and lone-CR non-break. CI still runs the three-OS matrix. There is no test that lone CR, LF, and CRLF copies of the same logical lines produce identical file-search ranges.                                                                    |

Hash/marker LF normalization is not part of this change. Existing helpers such as `normalizeNewlines` still rewrite both CRLF and lone CR to LF for digests.

### Discrepancies

1. **Lone CR line-break policy (primary).**
   - Global spec: CRLF, lone CR, and LF MUST be equivalent when parsing text read from disk.
   - Change spec + `createLineIndex` + tests: lone CR MUST NOT start a new line.
   - Both interpretations are in the consistency section above.

2. **BOM on persisted source (out of change edit set, noted only as context).**  
   Cross-platform requires readers to tolerate a leading BOM. This change does not modify indexer reads. File search parses whatever string is already stored. Not scored as a regression introduced here.

### Test Coverage

Present:

- LF vs CRLF identical ranges, scores, totals, omitted counts.
- CRLF `\r` does not increment column (`ab\r\nX` → line 2, column 0).
- Lone CR stays on line 1 with `startColumn` 2.
- Snippets for LF/CRLF join with `\n` and contain no `\r`.
- Lone-CR snippet retains `\r`.
- CRLF ranges remain without `--snippet`.
- Mixed-ending oracle using `split('\n')` and trailing-`\r` strip.

Absent relative to a strict global reading:

- No test that a lone-CR copy of a multi-line file yields the same line numbers as LF/CRLF copies.

### Missing Tests

- If Interpretation A is accepted: add LF / CRLF / lone-CR equivalence tests for file-search ranges and snippets.
- If Interpretation B is accepted: current lone-CR tests match the change spec; a comment or spec note that file-search line arithmetic is exempt from “lone CR is a line break” would make the global contract auditable.
- No Windows-path tests are needed for the new helpers; they operate on UTF-16 string offsets, not host paths.

### Summary counts

- Requirements reviewed: 10
- Implemented: 1 (CRLF/LF file-search identity)
- Partial / contested: 2 (portability baseline; line endings)
- N/A: 7
- Discrepancies: 1 primary consistency finding
- Missing tests: 1 (lone-CR equivalence), depending on interpretation

---

## Spec: `default:_global/testing`

### Requirements Summary

- Vitest only; tests in mirrored `test/` with `.spec.ts`.
- Unit-test use cases with mocked ports; no FS/network in unit tests.
- Port mocks fully implement the port; unused methods throw.
- Infra integration uses unique `os.tmpdir()` dirs and cleanup.
- Tests POSIX- and Windows-compatible; `node:path`; no sole `chmod 0o000`.
- Logical text identity treats CRLF and lone CR as equivalent to LF.
- Tests must also verify `_global/cross-platform` production rules.
- Given/When/Then names; no snapshots.

### Implementation Status

| Requirement                                   | Status                     | Evidence                                                                                                                                                  |
| --------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test runner                                   | Implemented                | New cases use Vitest `describe` / `it` / `expect` / `vi`.                                                                                                 |
| Unit tests for domain and application layers  | Implemented                | New tests call `SearchCodeGraph.execute` against `InMemoryGraphStore`. No filesystem.                                                                     |
| Port mocks are typed                          | Implemented / pre-existing | Tests use the existing `InMemoryGraphStore` helper, not `as unknown as GraphStore`.                                                                       |
| Integration tests for infrastructure adapters | N/A                        | Store adapter unchanged.                                                                                                                                  |
| Tests are POSIX- and Windows-compatible       | Implemented for new cases  | Fixtures are in-memory strings with explicit `\n` / `\r\n` / `\r`. No host temp paths, no `chmod`, no process spawn.                                      |
| Fixtures are valid on Windows                 | Implemented                | No hardcoded `/tmp` or `file:///tmp`.                                                                                                                     |
| Tests verify the cross-platform contract      | Partial                    | LF/CRLF production rule is tested. Lone-CR equivalence is tested as a **non**-break, which verifies the change spec and may fail a strict global reading. |
| Test naming                                   | Implemented for new cases  | New `it(...)` titles use `given … when … then …`. Older tests in the same file still use other phrasing; that pre-exists this change.                     |
| No snapshot tests                             | Implemented                | New assertions are explicit.                                                                                                                              |

### Discrepancies

1. **Lone CR vs “CRLF and lone CR equivalent to LF”.** Same consistency question. The testing spec’s lone-CR sentence is scoped to hashes and marker files. File-search ranges are a different identity. If reviewers read the sentence as applying to any logical text identity, the new tests contradict it. If they keep the hash/marker scope, the tests are compliant with testing and with `cli:graph-search`.

2. **LF/CRLF identity test is narrower than the change-spec scenario.** The scenario requires identical ranking and occurrence suppression as well as ranges and counts. The new test searches each copy as an exact single file, so it compares per-file ranges/score/counts, not a combined ranking of LF vs CRLF files and not suppression against returned symbols.

### Test Coverage

New tests added by this change:

- `given LF and CRLF copies of the same source, when file search runs, then match ranges ranking and counts are identical`
- `given lone CR content, when file search runs, then the match stays on line 1 with startColumn 2`
- `given LF and CRLF copies, when snippet search runs, then previews share content range and LF joins`
- `given lone CR content, when snippet search runs, then the snippet line still contains CR`
- `given CRLF content, when snippet search is off, then precise ranges remain and snippets are omitted`
- `given mixed line endings, when file search returns matches, then every range equals the split oracle`
- `given a file-category search, when candidate pages are requested, then the store limit is 512`

Pre-existing related coverage kept:

- `ranks later source candidate pages before applying the file limit`

### Missing Tests

- Combined LF vs CRLF ranking/suppression in one result set (change-spec scenario; also the testing rule that tests verify production line-ending behaviour).
- Lone-CR vs LF/CRLF line-number equivalence, if Interpretation A is accepted.
- No CLI/SDK test was added; design says those hosts only project Code Graph ranges. Acceptable if Code Graph tests are the contract tests.

### Summary counts

- Requirements reviewed: 9
- Implemented: 7
- Partial: 1
- N/A: 1
- Discrepancies: 2
- Missing tests: 2

---

## Spec: `default:_global/continuous-integration`

### Requirements Summary

- Track `.github/workflows/ci.yml`.
- Same job on macOS, Ubuntu, and Windows; any failure blocks merge.
- PR + push to `main`; do not call Gemini workflows.
- pnpm 10.6.5, Node 22, frozen lockfile; native modules from install.
- `pnpm build` → `pnpm typecheck` → `pnpm test`.
- Vitest includes `@specd/code-graph`; excludes mcp/public-web.

### Implementation Status

| Requirement                             | Status                | Evidence                                                                                         |
| --------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| Workflow file is tracked                | Unchanged / compliant | `.github/workflows/ci.yml` still present. This change does not edit CI files.                    |
| Three operating systems                 | Unchanged / compliant | Matrix remains `macos-latest`, `ubuntu-latest`, `windows-latest`.                                |
| Matrix enforces cross-platform contract | Unchanged             | New tests will run on all three runners once CI executes this branch. No runner exclusion added. |
| When the workflow runs                  | Unchanged / compliant | `pull_request` and `push` to `main`.                                                             |
| Toolchain install                       | Unchanged / compliant | pnpm 10.6.5, Node 22, `pnpm install --frozen-lockfile`.                                          |
| Checks                                  | Unchanged / compliant | build → typecheck → test. `@specd/code-graph` remains in the test set via package `vitest run`.  |

### Discrepancies

None introduced by this change.

Residual risk: the lone-CR / cross-platform consistency question is not something CI can decide. CI can only show that the new tests pass on all three OS runners.

### Test Coverage

CI coverage is workflow-level. This audit did not re-run the full three-OS matrix.

### Missing Tests

- None required of the CI spec itself.
- The new Vitest file is already on the CI test path for `@specd/code-graph`.

### Summary counts

- Requirements reviewed: 6
- Implemented / unchanged-compliant: 6
- Discrepancies: 0
- Missing tests: 0

---

## Spec: `default:_global/docs`

### Requirements Summary

Relevant to this change:

- Docs live under `docs/` in the prescribed tree.
- `docs/guide/` requires `title`, `description`, integer `sidebar_position`.
- Code Graph capabilities MUST be prominently documented.
- Every CLI command has a `docs/cli/` page; **output contract changes MUST update the corresponding documentation in the same change**.
- `docs/cli/index.md` completeness; sidebar reachability.
- Hand-written SDK-collection docs (`docs/code-graph/`, etc.) need the same frontmatter.
- JSDoc on functions/methods/classes/types/interfaces.
- Documentation stays aligned when public contracts change; follow-up-only doc fixes are rejected.
- Illustrative doc list is not exhaustive.

Other requirements (ADR format/numbering, MCP, SDK tombstone, skills guide, guide-sdk) are project-wide and not modified by this change.

### Implementation Status

| Requirement                             | Status                                 | Evidence                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory structure                     | Implemented                            | Updates are in `docs/cli/graph.md` and `docs/guide/code-graph.md`.                                                                                                                                                                                                                                                          |
| User guide frontmatter                  | Implemented                            | `docs/guide/code-graph.md` still has `title`, `description`, `sidebar_position: 10`.                                                                                                                                                                                                                                        |
| Code Graph prominently documented       | Implemented                            | `--files` section remains; line-ending sentence added.                                                                                                                                                                                                                                                                      |
| CLI documentation / output contract     | Partial                                | `docs/cli/graph.md` Files bullet now says file `line`/`col` and snippet ranges treat LF and CRLF as equivalent line breaks. `docs/cli/cli-reference.md` still describes graph-search file matches without that line-ending sentence, and still talks about a zero-based half-open `range` rather than compact `line`/`col`. |
| Guide recipes                           | Partial / unchanged                    | `docs/guide/code-graph.md` was updated. `docs/guide/cli.md` was not inspected as a required target by the change design; global docs say CLI recipes live there.                                                                                                                                                            |
| SDK collection frontmatter              | N/A for the two edited files           | `docs/guide/code-graph.md` is a user guide, not an SDK-collection root. `docs/cli/graph.md` is a command reference.                                                                                                                                                                                                         |
| JSDoc on all symbols                    | Implemented for new production symbols | `LineIndex`, `range`, `lines`, `createLineIndex`, nested `resolve`, page-size constant, and updated `buildSnippet` have JSDoc with `@param` / `@returns`. Tests are JSDoc-exempt.                                                                                                                                           |
| Docs stay aligned with contract changes | Partial                                | Design required the two files that were updated. Global docs also say any in-repo doc that documents the old shape is in scope.                                                                                                                                                                                             |
| ADR creation                            | Observation                            | Design chose a non-obvious line-ending rule (lone CR is not a break) and rejected the alternative. No new ADR was added. `_global/docs` says significant decisions include non-obvious choices between real alternatives. This may be considered already covered by existing architecture ADRs, or it may need an ADR.      |

Checked docs against the change:

**`docs/cli/graph.md`**

- Frontmatter present.
- Output Schema Files bullet: `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.
- Does **not** claim lone CR is a line break.
- Matches design docs check: mention LF/CRLF; do not claim lone CR is a line break.

**`docs/guide/code-graph.md`**

- Frontmatter present.
- **Source File Content Search (`--files`)**: `Source ranges and snippets treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.

**`docs/cli/cli-reference.md`** (graph search section around line 1430)

- Still describes file matches with original matched text and a zero-based half-open `range`.
- No LF/CRLF sentence.
- This file was not in the change diff.

### Discrepancies

1. **Docs document LF/CRLF equivalence and omit lone CR.**
   - Aligns with Interpretation B and the change design.
   - Under Interpretation A, docs also fail to state that lone CR is equivalent to LF/CRLF.
   - Even under Interpretation B, a reader of `_global/cross-platform` cannot tell from these docs that file search keeps lone CR inside the line.

2. **`docs/cli/cli-reference.md` not updated.**
   - `_global/docs`: output contract changes MUST update corresponding documentation in the same change; the illustrative list is not exhaustive.
   - Counter-evidence: the dedicated command page `docs/cli/graph.md` was updated, and the change design named only `graph.md` and `code-graph.md`.
   - Pre-existing compact-output drift in `cli-reference.md` (`range` vs `line`/`col`) is outside this change’s intended contract delta, but the new line-ending sentence is part of the output contract.

3. **Possible missing ADR** for the lone-CR line-model decision. Both sides: the decision is non-obvious and rejected a real alternative; it is also an implementation restoration of archived behaviour rather than a new architecture.

### Test Coverage

Docs requirements are not unit-tested in this change. Design listed a manual docs check.

### Missing Tests

- No automated docs assertion that `graph.md` / `code-graph.md` mention LF/CRLF and do not claim lone CR is a line break.
- No docs test that `cli-reference.md` matches the command page.

### Summary counts

- Requirements reviewed: 12 (change-relevant subset of the global docs spec)
- Implemented: 7
- Partial: 3
- N/A / unchanged project-wide: 2
- Discrepancies: 3
- Missing tests: 2

---

## Spec: `default:_global/error-handling-conventions`

### Requirements Summary

- User-facing errors follow the Specd Error Contract (`specd: true`, stable `code`, actionable message).
- Core and dependent packages extend `SpecdError`.
- `UPPER_SNAKE_CASE` codes; optional metadata; JSDoc on error classes.
- Expected validation failures MUST NOT use generic `Error`.

### Implementation Status

| Requirement              | Status | Evidence                                                                                            |
| ------------------------ | ------ | --------------------------------------------------------------------------------------------------- |
| Specd Error Contract     | N/A    | No new error classes.                                                                               |
| core Mandate             | N/A    | Core untouched.                                                                                     |
| Monorepo Package Mandate | N/A    | No new code-graph errors.                                                                           |
| Error Code Naming        | N/A    | Unchanged.                                                                                          |
| Actionable Messaging     | N/A    | Unchanged. Store failures still propagate.                                                          |
| Metadata Extraction      | N/A    | Unchanged.                                                                                          |
| JSDoc Documentation      | N/A    | No new error classes. New helpers document parameters and returns; they do not throw domain errors. |

### Discrepancies

None. Design states: no new error classes; store failures propagate unchanged.

### Test Coverage

No new error-path tests were required for this change.

### Missing Tests

None for this spec.

### Summary counts

- Requirements reviewed: 7
- Implemented / N/A: 7
- Discrepancies: 0
- Missing tests: 0

---

## Spec: `default:_global/eslint`

### Requirements Summary

- No `any`; named exports; explicit public return types; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces, including internal helpers: description, `@param`, `@returns` (omit for void), `@throws` when applicable.
- Layer boundaries via `no-restricted-imports`.
- Tests exempt from JSDoc; `dist/` and `node_modules/` excluded.
- Lint errors resolved before commit.

### Implementation Status

| Requirement                         | Status                                 | Evidence                                                                                                                                                              |
| ----------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `any`                            | Implemented                            | No `: any` in the changed use-case file.                                                                                                                              |
| Named exports only                  | Implemented                            | New helpers are not exported.                                                                                                                                         |
| Explicit return types on public API | Implemented                            | Public methods already annotated; new private helpers also annotated.                                                                                                 |
| Kebab-case filenames                | Implemented                            | `search-code-graph.ts`.                                                                                                                                               |
| JSDoc on all functions and classes  | Implemented for new production symbols | Interface, methods, `createLineIndex`, nested `resolve`, constant, and `buildSnippet` have descriptions and required tags. Nested `resolve` is a function with JSDoc. |
| Layer boundary enforcement          | Implemented                            | Application file still imports domain ports/services/VOs only.                                                                                                        |

This audit did not re-run `pnpm lint`. Status is from source inspection.

### Discrepancies

None found in the new production symbols.

### Test Coverage

ESLint is the enforcement mechanism. Test helpers such as `oracleRange` are in `*.spec.ts` and exempt from JSDoc.

### Missing Tests

- Lint was not executed in this read-only audit.

### Summary counts

- Requirements reviewed: 6
- Implemented: 6
- Discrepancies: 0
- Missing tests: 0 (lint run not part of this partial)

---

## Spec: `default:_global/logging`

### Requirements Summary

- Console-compatible `log` / `info` / `debug` / `warn` / `error`.
- `log` aliases `info`.
- Minimal implementations map `fatal` → `error` + `[FATAL]`, `trace` → `debug`/`log` + `[TRACE]`.
- Level semantics.
- Production code SHOULD avoid direct global `console` in favour of the logging abstraction.

### Implementation Status

| Requirement             | Status      | Evidence                                                                                                  |
| ----------------------- | ----------- | --------------------------------------------------------------------------------------------------------- |
| Console Compatibility   | N/A         | No logging interface added.                                                                               |
| Method Aliasing         | N/A         | Unchanged.                                                                                                |
| Level Mapping           | N/A         | Unchanged.                                                                                                |
| Log Level Semantics     | N/A         | Unchanged.                                                                                                |
| Policy on Console Usage | Implemented | Graph file search for `console.` in `search-code-graph.ts` returned no file hits. New helpers do not log. |

### Discrepancies

None.

### Test Coverage

No logging tests apply.

### Missing Tests

None.

### Summary counts

- Requirements reviewed: 5
- Implemented: 1
- N/A: 4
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

The open issue is conformance of that change spec to `_global/cross-platform`, not a mismatch between `createLineIndex` and `cli:graph-search`.

### Other docs checked

- `docs/cli/graph.md`: updated; LF/CRLF sentence present; lone CR not mentioned.
- `docs/guide/code-graph.md`: updated; LF/CRLF sentence present; frontmatter intact; lone CR not mentioned.

---

## Aggregate summary counts

| Spec                                         | Reviewed | Implemented / compliant | Partial / contested |    N/A | Discrepancies | Missing tests |
| -------------------------------------------- | -------: | ----------------------: | ------------------: | -----: | ------------: | ------------: |
| `default:_global/architecture`               |       14 |                       8 |                   0 |      6 |             0 |             0 |
| `default:_global/conventions`                |       10 |                       9 |                   0 |      1 |             0 |             0 |
| `default:_global/cross-platform`             |       10 |                       1 |                   2 |      7 |             1 |             1 |
| `default:_global/testing`                    |        9 |                       7 |                   1 |      1 |             2 |             2 |
| `default:_global/continuous-integration`     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| `default:_global/docs`                       |       12 |                       7 |                   3 |      2 |             3 |             2 |
| `default:_global/error-handling-conventions` |        7 |                       0 |                   0 |      7 |             0 |             0 |
| `default:_global/eslint`                     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| `default:_global/logging`                    |        5 |                       1 |                   0 |      4 |             0 |             0 |
| **Total**                                    |   **79** |                  **45** |               **6** | **28** |         **6** |         **5** |

**Highest-priority finding:** lone CR. `_global/cross-platform` says CRLF, lone CR, and LF MUST be equivalent when parsing disk text. Merged `cli:graph-search` and `createLineIndex` require and implement the opposite for file-search lines. Both interpretations are recorded above for reviewer decision.
