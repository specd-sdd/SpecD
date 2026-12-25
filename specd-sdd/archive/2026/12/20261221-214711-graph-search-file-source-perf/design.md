# Design: graph-search-file-source-perf

## Non-goals

- No SQLite schema or FTS change. The store already caps a source-content candidate page at 512 with `Math.min(query.limit, 512)`.
- No symbol-search ranking, identity-lane, or memory-bounding work beyond applying `--file` to every symbol lane, source files, and documents, and matching that selector against canonical path or `projectRelativePath`. Ranking and identity-lane work belong to sibling changes `graph-search-bounded-symbol-store` and `graph-search-indexed-identity`.
- No change to ranking, suppression, per-file cap of 10, `otherMatches` cap, or SDK projection of file matches, except that `--file` also constrains `otherMatches` symbol and document paths.
- No persistent cross-request caches.
- No graph-wide lone-CR line breaks. Symbol lines, parser locations, symbol snippets, spec/document snippet ranges, `.gitignore` parsing, and `pyproject.toml` scanning stay as they are.
- Out of scope follow-ups: index symbols by file path inside `isRepresentedByReturnedSymbol`; compute ranges only for retained matches; materialise match arrays only for the top `limit` files; skip content load for dropped file categories; recompute `projectRelativePath` at query time; move the on-disk graph database.
- No rewrite of `cli:entrypoint` requirements. The existing structured-error contract already requires typed validation errors and JSON/TOON stdout. This change implements that global CLI path.
- No change to `handleError` exit-code mapping. `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` already exit 3.
- No change to compact presenter wording. Compact default already emits `omitted` when counts are non-zero and already omits the `omitted` key when every count is zero and there is no `expandCommand`. Compact text already prints `ℹ Excluded: …`. `--detailed` keeps `omittedCounts` and `Excluded from results:`.
- Do not amend `default:_global/cross-platform`. File-search line endings are a scoped rule on `cli:graph-search`.

## Affected areas

### `packages/code-graph/src/application/use-cases/search-code-graph.ts`

**`SearchCodeGraph.searchFiles`**

- Current page size: `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE` (`512`). Keep it.
- Keep the existing `do/while` that consumes every `nextCursor` until the store is exhausted. Do not stop after the first page that fills `input.limit`.
- Keep filters, consumed-file tracking, category admission, suppression, scoring, sorting, and the final `.slice(0, input.limit)`.
- After a candidate page returns, if `input.filePattern` is set, skip a candidate whose `candidate.file.path` and `candidate.file.projectRelativePath` both fail `matchesSearchFilePattern`. This is a safety net if a store implementation still filters only the canonical path.
- Candidate query fields: `normalizedQuery`, `rawTerms`, `expandedTerms`, `limit: 512`, optional `cursor`, and the existing path/workspace/exclusion filters. Do not pass snippet preference or the caller category limit.
- Signature unchanged: private method returning `Promise<SourceFileSearchResult[]>`.
- Direct caller: `SearchCodeGraph.execute`. File-level dependents of this use case are CRITICAL because CLI and SDK search flow through it. Compatibility: public result shapes stay the same; LF/CRLF ranges and snippets stay identical to the archived implementation.

**`findSourceMatches`**

- Current signature: `function findSourceMatches(content: string, plan: ReturnType<typeof expandSearchQuery>, includeSnippet: boolean): SourceContentMatch[]`
- Signature stays the same.
- Build one `LineIndex` per file before scanning tokens.
- Use `lineIndex.range(index, index + token.length)`.
- When `includeSnippet` is true, split snippet lines once via `lineIndex.lines()` and pass those lines to `buildSnippet`.
- Keep case-insensitive `indexOf` scanning, strongest-kind retention per `rangeKey`, and position sort.

**`createLineIndex` / `LineIndex`**

Private helpers already present in this file. Line breaks are only `\n` and `\r\n`. A lone `\r` is not a line break.

- `LineIndex.range(start, end)` returns `SourceRange`.
- `LineIndex.lines()` returns `readonly string[]`.
- Direct callers: `findSourceMatches` only.

**`buildSnippet`**

- Current signature: `function buildSnippet(lines: readonly string[], matchRange: SourceRange): { range: SourceRange; content: string }`
- Keep this signature. Do not split `content` inside this function.
- Keep the ±2 line window, 1-based snippet range, `startColumn: 0`, `endColumn` = last snippet line length, and `join('\n')`.
- Direct caller: `findSourceMatches` only.

**`offsetsToRange`**

- Already removed. Do not restore it. `LineIndex.range` must reproduce its archived results for every offset.

**`SearchCodeGraph.execute` document lane**

- Current signature: `async execute(input: SearchCodeGraphInput): Promise<SearchCodeGraphResult>`
- `execute` already forwards `filePattern` inside `SearchOptions` to `this.store.searchDocuments(options)`.
- After `searchDocuments` returns, keep a document hit only when `matchesSearchFilePattern(document.path, filePattern)` or `matchesSearchFilePattern(document.projectRelativePath, filePattern)` is true. This is a safety net if a store implementation still ignores `filePattern`.
- Apply that keep rule before category limiting of documents and before `otherMatches` document collection.
- Direct callers: `CodeGraphProviderImpl.search`. Compatibility: unfiltered document searches stay unchanged.

**`SearchCodeGraph.executeSymbols`**

- Current signature: `async executeSymbols(options: SearchOptions): Promise<readonly ReferenceAwareSymbolResult[]>`
- Signature stays the same.
- Direct callers: `SearchCodeGraph.execute` and `CodeGraphProviderImpl.searchReferenceSymbols`.
- Keep rule: after grouping and kind filtering, keep a grouped result only when at least one declaration path, hit path, or public-binding surface matches `options.filePattern` on the canonical graph path or the corresponding `projectRelativePath`. Compare declaration `location.filePath` and `location.projectRelativePath` when present, hit `symbol.filePath` and `symbol.projectRelativePath` when present, and public-binding `surface`.
- Keep applying the path filter after kind filtering and before the final sort/slice, so a dropped out-of-path group does not consume the limit.
- Compatibility: unfiltered searches stay unchanged. Filtered searches return a subset of the previous symbol set, except that a barrel whose public surface matches `--file` remains even when the declaration lives elsewhere.

**`SearchCodeGraph.exactQualifiedTargets`**

- Current signature: `private async exactQualifiedTargets(options: SearchOptions): Promise<LogicalSymbol[]>`
- When `filePattern` is present, keep a target only when a declaration `location.filePath`, declaration `location.projectRelativePath`, or the target `surface` matches `matchesSearchFilePattern`. Apply this for wildcard and exact selectors, including canonical paths that do not contain `:` and project-relative wildcards such as `packages/code-graph/src/composition/*`.

**`matchesSearchFilePattern`**

Already present as a module-private helper. Reuse it for symbol, source-file, and document keep checks. A match succeeds when the pattern matches the canonical graph path or `projectRelativePath`. Do not invent a second glob dialect. `*` becomes `.*`; `.` is escaped; the expression is anchored and case-insensitive. `**` is two `*` characters and therefore becomes `.*` twice, which still matches nested path segments.

**Unchanged helpers in the same file:** `isRepresentedByReturnedSymbol`, `scoreFileMatches`, `rangesOverlap`, `rangeKey`, `compareSourceMatchesByPosition`, `compareSourceMatchesByRelevance`.

### `packages/code-graph/src/domain/value-objects/source-search.ts`

`SourceContentCandidateQuery` already has `limit` as the page size and has no snippet field. Do not add a snippet field. `limit` remains the store fetch bound.

### `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`

`searchSourceCandidates` keeps `const pageLimit = Math.min(query.limit, 512)`. Replace the current `lower(f.path) GLOB lower(?)` predicate. When `query.filePattern` is set, keep a candidate only when the same anchored case-insensitive glob used by `searchSymbols` matches `f.path` or `f.project_relative_path`. Apply that filter before OFFSET/LIMIT paging so a project-relative wildcard still fills the 512-row page. Do not change ranking SQL, the 512 clamp, or cursor behaviour.

`searchSymbols` currently post-filters only `row.file_path` with the anchored glob. The selected row already includes `project_relative_path`. Keep a symbol when the same glob matches `row.file_path` or `row.project_relative_path`. Apply the filter before the result slice.

`searchDocuments` keeps the existing dual-path filter:

1. After the existing workspace and exclude filters, if `options.filePattern` is set, keep a row only when the same anchored case-insensitive glob matches `row.path` or `row.project_relative_path`.
2. Apply that filter before `filtered.slice(0, options.limit ?? 20)`.
3. Do not change ranking SQL.

Direct callers: `SQLiteGraphStore.searchDocuments` and the SQLite worker `searchDocuments` case. Worker protocol already forwards `SearchOptions`, so no protocol change is required.

### `packages/code-graph/test/helpers/in-memory-graph-store.ts`

`searchDocuments` keeps a document when `path` or `projectRelativePath` matches the anchored glob, before the result limit. `searchSymbols` and `searchSourceContentCandidates` currently test only the canonical path. Change both to keep a row when the anchored glob matches the canonical path or `projectRelativePath`, before the result limit. Use the anchored expression `^` + escaped `.` + `*` replaced by `.*` + `$`, case-insensitive. This helper is the store double for `SearchCodeGraph` tests.

### `packages/code-graph/src/composition/code-graph-provider.ts`

**`CodeGraphProviderImpl.search`**

- Current signature: `async search(input: SearchCodeGraphInput): Promise<SearchCodeGraphResult>`
- Exact unique selectors already rewrite to one canonical file or document. Keep that rewrite.
- Wildcard selectors remain patterns. Do not expand a wildcard through `resolveFileSelector`. The store and use-case matchers decide whether the pattern matches the canonical path or `projectRelativePath`.
- Direct callers: SDK `runGraphSearch` and CLI `graph search`. Compatibility: source-file exact selectors stay unchanged.

**`CodeGraphProviderImpl.searchDocuments`**

- Forwards `SearchOptions` to the store. After the store honours `filePattern`, this method inherits the filter. No extra mapping is required.

### `packages/code-graph/src/composition/create-code-graph-provider.ts`

No source change. When given `SpecdConfig`, `storagePath` is already `options.configPath`. SQLite then opens `{configPath}/graph`. This change aligns `core:config` wording to that implemented location and does not move the database.

### `packages/cli/src/commands/graph/search.ts`

**`registerGraphSearch` help schema**

- Required header: `JSON/TOON output schema:`
- Keep the TypeScript-style schema with one property per line.
- Change `--file <path>` help from `filter symbols and source files by file path (supports * wildcards)` to `filter symbols, source files, and documents by file path (supports * wildcards)`.
- Signature of `registerGraphSearch(parent: Command): void` stays the same.

Exact help schema block to emit after the options list:

```
JSON/TOON output schema:
  {
    query: string
    exactSymbols?: Array<{
      workspace: string
      selector: string
      line: number
      declarationText?: string
      comment?: string
      snippet?: string
    }>
    relatedSymbols?: Array<{
      workspace: string
      selector: string
      line: number
      comment?: string
      snippet?: string
    }>
    files?: Array<{
      workspace: string
      path: string
      totalMatches: number
      matches: Array<{
        line: number
        col: number
        text: string
        snippet?: string
      }>
    }>
    specs?: Array<{
      workspace: string
      specId: string
      path: string
      line: number
      snippet?: string
      content?: string
    }>
    documents?: Array<{
      workspace: string
      path: string
      line: number
      snippet?: string
    }>
    otherMatches?: Array<{
      type: "symbol" | "file" | "spec" | "document"
      path: string
      line: number
      label: string
    }>
    meta: {
      limit: number
      hasMore: boolean
    }
    omitted?: {
      tests?: number
      ignored?: number
      expandCommand?: string
    }
  }

  selector format: <projectRelativePath>:<kind>:<qualifiedIdentifier>
  Compact default omits empty categories. Pass --docs for cleaned comments. Pass --detailed for the full SDK payload.
```

**Action error handling**

- `parseFormat(opts.format)` currently runs inside the action. If it throws `InvalidFormatError`, Commander rejects and the process-level catch currently calls `handleError(err)` without format.
- Required change: keep `parseFormat`. Do not wrap `InvalidFormatError` as `CLI_ERROR`. After the global CLI catch is format-aware, an invalid `--format` with a `json` or `toon` request still needs a format to report. The process-level catch extracts `--format` from `process.argv` as specified below.
- Validation failures that currently call `cliError(..., opts.format, ...)` already pass format. Keep those calls.
- The `parseGraphKinds` catch and the `resolveGraphCliContext` catch currently rewrap the original error as `CLI_ERROR`. Required change: if the caught value is a `SpecdError` or `{ specd: true, code }`, call `handleError(err, opts.format)` so the typed code is preserved. Otherwise keep `cliError` with the current message and `opts.format`.
- The command MUST NOT call `process.exit(0)`.

### `packages/cli/src/index.ts`

Current process entry:

```ts
program.parseAsync(process.argv).catch((err: unknown) => {
  handleError(err)
})
```

Required change:

1. Add a module-private helper `formatFromArgv(argv: readonly string[]): string | undefined`.
2. Scan `argv` for `--format <value>` and `--format=<value>`. The last occurrence wins.
3. Return the raw value when present.
4. Call `handleError(err, formatFromArgv(process.argv))`.
5. JSDoc is required on the helper.

`handleError` already writes structured stdout only when format is `json` or `toon`. Passing an invalid raw format such as `invalid` leaves structured stdout off, which matches text-mode error reporting. When the user requested `--format json` or `--format toon` and a later validation error is thrown, structured stdout is emitted.

### `packages/cli/src/handle-error.ts`

No mapping change. `handleError(err, format?)` already emits structured JSON/TOON for Specd-like errors. `InvalidFormatError` is already a Specd CLI error with code `INVALID_FORMAT`. The missing piece is passing `format` from the process-level catch.

### `packages/cli/src/commands/graph/with-provider.ts`

Current `withProvider` builds `createGraphHostContext` before the `try`. A host-context failure therefore escapes to the process-level catch without the command format.

Required change: move host-context construction inside the existing `try`. Keep `handleError(err, format)` in the `catch`. Signature stays:

```ts
export async function withProvider(
  config: SpecdConfig,
  format: string,
  fn: (provider: Provider) => Promise<void>,
  options?: {
    readonly beforeOpen?: (provider: Provider) => Promise<void>
    readonly host?: SdkHostContext
    readonly kernel?: Kernel | null
  },
): Promise<void>
```

Direct callers: graph `search`, `hotspots`, `impact`, `stats`, and `why`. Compatibility: successful open/close stays the same. Failures before open now report with the active format.

### `packages/cli/src/commands/graph/compact-views.ts`

No source change. Compact JSON/TOON already add `omitted` only when tests/ignored counts or `expandCommand` exist. Compact text already prints `ℹ Excluded: …`.

### `packages/cli/src/commands/graph/format-omission-notice.ts`

No source change. Detailed text already prints `ℹ Excluded from results: …`.

### `packages/sdk/src/orchestration/run-graph-search.ts`

No production change. It already forwards `file` / `filePattern` to `provider.search`. Secondary `otherMatches` search reuses `searchInput`, including `filePattern`. After document search honours that pattern, `otherMatches` documents inherit the filter.

### Tests

- Modify `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`. Keep LF/CRLF identity, lone-CR-inside-line, snippet, page-size 512, later-page ranking, no-snippet range coverage, existing `--file` symbol coverage, barrel `--file` coverage, and document `--file` coverage. Add a project-relative wildcard case: `filePattern: 'packages/code-graph/src/composition/*'` keeps composition symbols and source files whose `projectRelativePath` matches, and `filePattern: 'packages/sdk/**'` keeps SDK source files whose canonical path is `sdk:src/...`.
- Modify `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts`. Keep the clamp case and `searchDocuments({ filePattern })` coverage. Add `searchSymbols` and `searchSourceContentCandidates` coverage for a project-relative wildcard.
- Modify `packages/code-graph/test/domain/ports/graph-store.contract.ts`. Keep the contract case that `searchDocuments` honours `filePattern` against `path` and `projectRelativePath` before the limit. Add contract cases that `searchSymbols` and `searchSourceContentCandidates` honour `filePattern` against canonical path and `projectRelativePath` before the limit.
- Modify `packages/cli/test/commands/graph-search.spec.ts`. Keep help header, exit-3, and no `process.exit(0)` assertions. Update `--file` help assertion to mention documents. Add unique no-results token, exact omission prefixes, exact selector forms, and barrel `--file` coverage where the CLI test harness can observe them.
- Modify `packages/cli/test/handle-error.spec.ts` only if a process-entry test is not added elsewhere. Prefer a CLI entry test that `graph search --format json --format invalid` or equivalent invalid format emits structured stdout when the requested format is json/toon. Also cover `withProvider` host-context failure with `--format json`.
- Modify `packages/sdk/test/orchestration/run-graph-search.spec.ts`. Keep typed fixtures and the existing `filePattern` forwarding assertion.

### Documentation

- `docs/cli/graph.md`: keep `--file`, `--snippet`, `--kind`, and `--documents` in the graph search options table. State that `--file` filters symbols, source files, and documents, and that a wildcard matches the canonical graph path or `projectRelativePath`. Keep the Files bullet that file `line`/`col` and snippet ranges treat LF and CRLF as equivalent line breaks. Keep the lone-CR non-break sentence. Compact JSON/TOON MAY omit `omitted` when every count is zero and there is no `expandCommand`.
- `docs/guide/code-graph.md`: under search, document `--file` as a path filter for symbols, source files, and documents, matching the canonical graph path or `projectRelativePath`. Keep compact `line`/`col`/`text` wording, plus nested detailed ranges when `--detailed` is passed. Keep the LF/CRLF sentence, the lone-CR non-break sentence, and the already-updated omission notices. Keep the documented `packages/sdk/**` example.
- `docs/cli/cli-reference.md`: keep the compact contract. Keep `--file` wording that names symbols, source files, and documents. Add that `--file` matches the canonical graph path or `projectRelativePath`. Keep the LF/CRLF sentence, the lone-CR non-break sentence, and the compact empty-`omitted` MAY. Keep `specd graph search "implementation review" --files --file "packages/sdk/**" --snippet`.
- `docs/code-graph/services.md`: if the storage-root example still shows `.specd/graph`, change it to `.specd/config/graph`. Do not move any on-disk database.

Compact JSON example already required in the CLI reference:

```json
{
  "query": "implementation review",
  "files": [
    {
      "workspace": "sdk",
      "path": "packages/sdk/src/review.ts",
      "totalMatches": 1,
      "matches": [{ "line": 8, "col": 3, "text": "implementation review" }]
    }
  ],
  "meta": { "limit": 10, "hasMore": false }
}
```

### Not modified

- Graph store ports and SQLite schema.
- Compact presenter wording.
- `createCodeGraphProvider` storage-path derivation.
- `_global/cross-platform`.

## New constructs

No new production modules. The line-index helpers and `matchesSearchFilePattern` already exist as module-private constructs in `packages/code-graph/src/application/use-cases/search-code-graph.ts`. Add one module-private helper in `packages/cli/src/index.ts`. JSDoc is required on every function, interface, and constant.

```ts
/** Store-maximum source-content candidate page size requested by file search. */
const SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512

/**
 * Per-file line index over UTF-16 content offsets.
 * Line breaks are `\n` and `\r\n`. A lone `\r` is not a line break.
 */
interface LineIndex {
  /**
   * Converts a half-open UTF-16 offset pair into a public source range.
   * @param start - Inclusive UTF-16 start offset.
   * @param end - Exclusive UTF-16 end offset.
   * @returns 1-based lines and 0-based columns.
   */
  range(start: number, end: number): SourceRange

  /**
   * Returns snippet lines with terminators removed.
   * Splitting matches `content.split(/\r?\n/)`.
   * A trailing terminator yields a final empty line, matching `String.prototype.split`.
   * @returns Lines in document order.
   */
  lines(): readonly string[]
}

/**
 * Builds a line index for one persisted file.
 * @param content - Complete persisted file content.
 * @returns Index supporting range lookup and snippet line splitting.
 */
function createLineIndex(content: string): LineIndex

/**
 * Returns whether a graph file path matches a search filePattern.
 * Uses the same case-insensitive anchored glob as SQLite `searchSymbols`.
 * @param filePath - Canonical graph file path or project-relative path.
 * @param filePattern - Exact canonical path or wildcard pattern.
 * @returns True when the path matches.
 */
function matchesSearchFilePattern(filePath: string, filePattern: string): boolean

/**
 * Reads the last `--format` value from CLI argv.
 * @param argv - Process argument vector.
 * @returns Raw format string, or `undefined` when `--format` is absent.
 */
function formatFromArgv(argv: readonly string[]): string | undefined
```

`matchesSearchFilePattern` invariants:

- Escape every `.` in `filePattern`.
- Replace every `*` with `.*`.
- Anchor with `^` and `$`.
- Compare case-insensitively.
- An exact canonical path with no `*` matches only that path.
- A caller tests both the canonical graph path and `projectRelativePath`. The resource matches when either form matches.

`createLineIndex` invariants:

- Offsets are UTF-16 code units (`string` indices).
- `\n` is a line break, including the `\n` of a `\r\n` pair.
- `\r\n` is one line break. The `\r` of that pair is not part of the next line.
- A lone `\r` is not a line break. It stays inside the current line for `lines()`.
- Line 1 starts at offset 0 even when `content` is empty.
- `range` uses binary search over line-start offsets.

Line-start construction:

1. `lineStarts = [0]`.
2. Walk `i` from `0` to `content.length - 1`.
3. If `content.charCodeAt(i) === 10` (`\n`), push `i + 1`.
4. Do not push a new line start for `\r`.
5. If `content` ends with `\n`, the last `lineStarts` entry equals `content.length`.

`range(start, end)`:

1. Resolve `start` and `end` independently.
2. For offset `pos`, binary-search the last `lineStarts[k] <= pos`.
3. `line = k + 1`.
4. `column = pos - lineStarts[k]`.
5. If `pos > lineStarts[k]` and `content.charCodeAt(pos - 1) === 13`, decrement `column` by 1. This matches the archived `offsetsToRange` rule `.replace(/\r$/, '')` on the prefix of that offset. It applies to the `\r` of a CRLF pair and to a lone `\r` immediately before `pos`.

`lines()`:

1. If already computed, return the cached array.
2. Produce the same array as `content.split(/\r?\n/)`.
3. Equivalent construction: split on `\n`; if a segment ends with `\r` because that `\r` immediately preceded the `\n`, drop that trailing `\r`; a lone `\r` that is not followed by `\n` stays in the segment; a trailing `\n` yields a final empty string.

Worked examples:

| Content                           | Offset of `X` / `needle` | Range start      |
| --------------------------------- | ------------------------ | ---------------- |
| `ab\nX`                           | 3                        | line 2, column 0 |
| `ab\r\nX`                         | 4                        | line 2, column 0 |
| `ab\rneedle` match `needle`       | 3                        | line 1, column 2 |
| `ab\r\n` match at `\n` (offset 3) | 3                        | line 1, column 2 |
| first character of file           | 0                        | line 1, column 0 |

Snippet examples:

| Content      | `lines()`        |
| ------------ | ---------------- |
| `ab\nX`      | `['ab', 'X']`    |
| `ab\r\nX`    | `['ab', 'X']`    |
| `ab\rneedle` | `['ab\rneedle']` |
| `ab\r`       | `['ab\r']`       |
| `ab\r\n`     | `['ab', '']`     |

SDK test helper already present in `packages/sdk/test/orchestration/run-graph-search.spec.ts`:

```ts
/**
 * Builds a complete CodeGraphProvider mock.
 * Unused methods are `vi.fn()` stubs.
 * @param overrides - Methods exercised by the current test.
 * @returns Provider satisfying `CodeGraphProvider`.
 */
function createMockGraphProvider(overrides: Partial<CodeGraphProvider>): CodeGraphProvider
```

Keep `satisfies CodeGraphProvider`. Unused methods remain `vi.fn()`. Do not use `as any` or `as unknown as`.

## Data models & Contracts

Public contracts stay the existing types:

```ts
interface SourceRange {
  readonly startLine: number // 1-based
  readonly startColumn: number // 0-based
  readonly endLine: number
  readonly endColumn: number
}

interface SourceContentMatch {
  readonly range: SourceRange
  readonly matchedText: string
  readonly matchKind: 'full-query' | 'raw-token' | 'expanded-token'
  readonly sourceToken: string
  readonly snippet?: { readonly range: SourceRange; readonly content: string }
}

interface SourceFileSearchResult {
  readonly file: FileNode
  readonly score: number
  readonly matches: readonly SourceContentMatch[]
  readonly totalMatches: number
  readonly omittedMatches: number
}

interface SourceContentCandidateQuery {
  readonly normalizedQuery: string
  readonly rawTerms: readonly string[]
  readonly expandedTerms: readonly string[]
  readonly limit: number // page size; searchFiles always passes 512
  readonly cursor?: string
  readonly filePattern?: string
  readonly workspace?: string
  readonly excludePaths?: readonly string[]
  readonly excludeWorkspaces?: readonly string[]
}

interface SearchOptions {
  readonly query: string
  readonly limit?: number
  readonly kinds?: readonly SymbolKind[]
  readonly filePattern?: string // symbols and documents
  readonly workspace?: string
  readonly excludePaths?: readonly string[]
  readonly excludeWorkspaces?: readonly string[]
}
```

Behavioural contract for file search:

- Ranking, suppression, ten-match cap, exact-file exhaustive order, `totalMatches` / `omittedMatches`, and page exhaustion stay as they are today.
- LF and CRLF copies of the same logical text produce identical ranges, snippets, ranking, and counts.
- A lone `\r` does not start a new line. For `ab\rneedle`, match `needle` is line 1, `startColumn` 2.
- LF/CRLF snippet `content` joins lines with `\n` and contains no `\r` from those line endings. A lone `\r` remains in snippet text because `split(/\r?\n/)` leaves it there.
- Without snippets, precise match ranges are still returned.
- Search continues to use persisted `FileNode.content` and never reads live files.
- Candidate pages are 512 rows. The caller category limit is applied after ranking.
- This file-search line model is the scoped rule for source-content locations. Hash and marker normalization remain owned by `default:_global/cross-platform`.

Behavioural contract for `--file`:

- Provider `search` normalizes an exact selector to one canonical graph file or one document when that selector uniquely identifies the resource. Wildcard selectors remain patterns.
- `executeSymbols` keeps a grouped result only when at least one of these paths matches `filePattern` on the canonical graph path or `projectRelativePath`:
  - a declaration `location.filePath` or `location.projectRelativePath`
  - a hit `symbol.filePath` or `symbol.projectRelativePath`
  - a public-binding `surface`
- `exactQualifiedTargets` uses the same matcher for every `filePattern`, including wildcards, canonical paths that do not contain `:`, and project-relative wildcards.
- Source-file results MUST match the selector on canonical `path` or `projectRelativePath`.
- Document results MUST match the selector against canonical `path` or `projectRelativePath`.
- A project-relative wildcard such as `packages/sdk/**` MUST return source files whose `projectRelativePath` is under `packages/sdk/` even when the canonical path is `sdk:src/...`.
- `otherMatches` reuses `provider.search` with the same `filePattern`, so symbol and document secondary matches inherit the filter.
- Returned source-file paths and document paths MUST match the selector. A kept symbol group MAY show a declaration path outside the selector when the matched public-binding surface is inside the selector.

CLI compact file matches continue to expose `line`, `col`, `text`, and optional `snippet`. Those fields are projections of `SourceRange`; no CLI mapping change is required.

Compact default JSON/TOON uses `omitted` when any omitted count is greater than zero or when `expandCommand` is present. When every omitted count is zero and there is no `expandCommand`, compact JSON/TOON MAY omit the `omitted` key. Detailed JSON/TOON uses `omittedCounts`. Compact text uses `ℹ Excluded: …`. Detailed text uses `ℹ Excluded from results: …`. Compact empty-result text is `No results found for "<query>".` and MAY also include the compact exclusion notice when files were omitted.

Successful search completion returns after provider close through `withProvider`. The command MUST NOT force `process.exit(0)`.

Graph persistence contract:

- Derived graph persistence root is `{configPath}/graph`.
- Derived graph scratch directory is `{configPath}/tmp`.
- Change locks remain `{configPath}/tmp/change-locks`.
- Live database location stays `.specd/config/graph` for the default `specdPath`.

Structured CLI error contract:

- `--format json` or `--format toon` emits a structured error object on stdout for Specd-like errors, including `INVALID_FORMAT`.
- Typed error codes are preserved. Validation failures MUST NOT be rewrapped as `CLI_ERROR` when the original error already has a Specd code.
- `withProvider` reports host-context construction failures with the active format.

## Approach & Execution flow

1. `SearchCodeGraph.execute` still runs symbol search first, then `searchFiles` when the files category is admitted, and `searchDocuments` when the documents category is admitted.
2. `executeSymbols` loads FTS hits, public bindings, logical-id targets, and qualified targets.
3. After grouping and kind filtering, if `options.filePattern` is set, drop groups that have no matching declaration, hit, or binding surface on the canonical path or `projectRelativePath`.
4. `exactQualifiedTargets` applies the same matcher before returning proven targets.
5. `searchDocuments` applies workspace, exclude, and `filePattern` filters before the store limit. `execute` then drops any remaining document whose `path` and `projectRelativePath` both fail the matcher.
6. `searchFiles` sets `pageSize` to 512 and requests `store.searchSourceContentCandidates({ ..., limit: 512, cursor })`. The store keeps a candidate only when `filePattern` is absent or matches the file canonical path or `projectRelativePath`.
7. For each unseen candidate whose category is admitted, and whose path or `projectRelativePath` matches `filePattern` when that selector is present:
   1. Read `candidate.file.content ?? ''`.
   2. `findSourceMatches` builds `createLineIndex(content)` once.
   3. If snippets are requested, materialise `lineIndex.lines()` once.
   4. Scan full-query, raw tokens, then expanded tokens with case-insensitive `indexOf`.
   5. For each hit, compute `range` from the line index. If snippets are requested, call `buildSnippet(lines, range)`.
   6. Keep the strongest `matchKind` per `rangeKey`.
   7. Drop matches represented by returned symbols, score, cap, and accumulate.
8. Continue paging until `nextCursor` is absent or repeated.
9. Sort files by score then path and apply `input.limit`.

Provider exact-selector flow:

1. If `filePattern` is absent or contains `*`, execute the original input.
2. Resolve the selector.
3. If exactly one file remains, rewrite to that canonical path and set `exactFile: true`.
4. If exactly one document remains, rewrite to that canonical path and leave `exactFile` unset.
5. Otherwise execute the original pattern.

`buildSnippet(lines, matchRange)`:

1. `startLine = max(1, matchRange.startLine - 2)`
2. `endLine = min(lines.length, matchRange.endLine + 2)`
3. `snippetLines = lines.slice(startLine - 1, endLine)`
4. Return `{ range: { startLine, startColumn: 0, endLine, endColumn: last snippet line length or 0 }, content: snippetLines.join('\n') }`

CLI search flow:

1. Parse flags. `--spec-content` with text format exits 1. Invalid `--limit` or `--kind` exits 1.
2. Resolve graph CLI context. Typed context errors keep their Specd code.
3. `withProvider` builds host context inside `try`, opens the provider, runs the action, and closes the provider.
4. Action warns if the graph is stale, then calls `runGraphSearch` once.
5. Compact projection unless `--detailed`.
6. Return. Do not call `process.exit(0)`.
7. If open or search throws, `withProvider` calls `handleError(err, format)`. `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` exit 3. A generic open failure also exits 3 through the default infrastructure path.
8. If Commander or `parseFormat` throws before the action catch, `index.ts` extracts `--format` from argv and calls `handleError(err, format)`.

Help and docs flow:

1. Keep the `graph search` help schema block in Affected areas.
2. Update `--file` help text to mention symbols, source files, and documents.
3. Update `docs/cli/graph.md` search options and lone-CR sentence.
4. Update `docs/guide/code-graph.md` `--file`, compact file-hit wording, and lone-CR sentence.
5. Update `docs/cli/cli-reference.md` `--file` wording, lone-CR sentence, and optional empty `omitted` key.

## Error handling & Edge cases

- Empty content: one line start at 0; `range(0, 0)` is line 1 column 0 to line 1 column 0; `lines()` returns `['']`.
- Empty query tokens are already skipped.
- Missing `candidate.file.content` is treated as `''`, same as today.
- Repeated store cursor: existing guard clears the cursor and stops.
- Store returning fewer than 512 candidates is normal.
- `input.limit > 512`: still request 512-row pages and keep paging; the store cap remains 512.
- Requested store `limit` of 513 or more: SQLite returns at most 512 candidates and a next cursor when more rows remain.
- Match that starts or ends on `\n`: the break character stays on the line it terminates; the next line starts after `\n`.
- File ending with `\n` or `\r\n`: a trailing empty line exists, matching `split('\n')` / `split(/\r?\n/)`.
- File ending with a lone `\r`: range mapping strips that trailing `\r` from the column of an offset at end-of-file; `lines()` keeps the `\r` in the last snippet line.
- Non-BMP characters: offsets and columns remain UTF-16 code units; do not switch to code-point indices.
- `--file` with no matching symbol lane: return an empty symbol list. Do not fall back to unfiltered public-binding hits.
- `--file` with no matching document: return an empty document list.
- `--file` exact selector that the provider cannot resolve to one file or one document: keep current provider behaviour and still apply the remaining pattern in `executeSymbols` and document filtering.
- Public binding whose `surface` matches `--file` but whose target declarations live elsewhere: keep the group, because the public route is in the selected file. Declaration paths shown for that group MAY include the target file; the matched export surface MUST match the selector.
- Exact selector that matches both a file and a document: treat as non-unique; keep pattern semantics.
- Provider cannot be opened: `graph search` exits 3.
- Provider reports `GRAPH_BUSY` or `GRAPH_PROVIDER_STALE` after open: `graph search` exits 3 through `handleError`.
- Invalid `--format`: throw `InvalidFormatError` with code `INVALID_FORMAT`. Process-level catch passes the argv format. Structured stdout is emitted only when that format is `json` or `toon`.
- Host-context construction failure: `withProvider` calls `handleError(err, format)`.
- No new error classes. Failures from the store propagate unchanged.

## Key decisions

- **Line index instead of per-match `slice`/`split`.** Rationale: archived cost is matches × file size. Rejected: keep `offsetsToRange` and only raise page size — snippet and range work would remain quadratic.
- **Keep archived LF/CRLF and lone-CR file-search behaviour.** Rationale: user decision; lone CR as a line break disagrees with parser lines, symbol snippets, Tree-sitter, and spec/document ranges. Rejected: treat lone CR as a line break in this change. Rejected: amend `_global/cross-platform` in this change.
- **Page size 512 owned by `searchFiles`.** Rationale: 512 is already the store maximum; requesting it removes repeated FTS ranking. Rejected: shared exported constant with the SQLite adapter — that would widen this change into the store without a contract need.
- **Keep exhausting pages.** Rationale: a later page can outrank an earlier one. Rejected: stop after the first page that fills `limit`.
- **Helpers stay private in `search-code-graph.ts`.** Rationale: only file search needs them. Rejected: new exported module.
- **Align help to `cli:entrypoint`.** Rationale: the entrypoint already requires the exact header and one property per line. Rejected: changing `cli:entrypoint` to allow the current parenthetical header.
- **Remove `process.exit(0)` from `cli:graph-search`.** Rationale: `cli:graph-cli-context` forbids it and the command already returns after provider close. Rejected: adding `process.exit(0)` back to the command.
- **Add CLI tests for exit 3.** Rationale: `handleError` already maps the codes; the search command tests did not cover the requirement. Rejected: changing `handleError` mapping.
- **Type SDK search-test mocks.** Rationale: `default:_global/testing` requires typed port mocks and `default:_global/conventions` forbids `any`. Rejected: leaving `as unknown as CodeGraphProvider`.
- **Update `docs/cli/cli-reference.md` in this change.** Rationale: the CLI reference must stay current with the command contract. Rejected: leaving the nested `range` example.
- **Apply `--file` in `executeSymbols` after grouping.** Rationale: public-binding and logical-id lookups currently bypass `searchSymbols` filtering. Rejected: adding `filePattern` to `findPublicBindingsByExportedNames` in this change — that would widen the store port; application filtering is enough for the observable CLI contract.
- **Keep a symbol group when the public-binding surface matches.** Rationale: user decision; barrel exports are the public route in the selected file. Rejected: requiring every declaration path to match `--file`.
- **Reuse the SQLite `searchSymbols` glob.** Rationale: one matcher keeps wildcard and exact canonical paths consistent. Rejected: a second path-normalizer in the use case.
- **Match wildcard `--file` against canonical path or `projectRelativePath`.** Rationale: the documented example `--files --file "packages/sdk/**"` must return SDK source files, and documents already use both path forms. Exact unique selectors still rewrite to one canonical identity. Rejected: matching only canonical paths and rewriting the docs example. Rejected: expanding wildcards through `resolveFileSelector`.
- **Apply `filePattern` in `searchDocuments`.** Rationale: user decision; `--file` is a shared search filter. Rejected: filtering documents only in the CLI.
- **Align `core:config` to `{configPath}/graph`.** Rationale: user decision; `createCodeGraphProvider` already opens that directory. Rejected: moving the database to `{specdPath}/graph`.
- **Fix the global CLI error path.** Rationale: user decision; `cli:entrypoint` already requires structured JSON/TOON errors. Rejected: fixing only `graph search`.
- **Compact JSON/TOON MAY omit empty `omitted`.** Rationale: user decision; current compact presenter already does this. Rejected: always emitting `omitted: {}`.
- **Update specs and the user guide to compact default versus `--detailed`.** Rationale: compact output is already the default CLI contract. Rejected: changing compact text back to `Excluded from results:` and `omittedCounts`.

## Trade-offs

- Lone-CR files keep archived file-search ranges, including the column rule that a `\r` immediately before an offset does not increment that offset's column → Acceptable; this preserves LF/CRLF identity and the rest of the graph's line model. A later change can adopt lone CR as a line break everywhere.
- Requesting 512 candidates per page can materialise more file content per store call than a 64-row page → Mitigation: total persisted content on this graph is about 10.7 MB; paging still streams candidates; sibling work addresses symbol-search memory separately.
- Binary search is O(log lines) per offset instead of O(file size), but building the index is O(file size) once per candidate file → Net win when a file has more than a few matches, which is the measured bottleneck.
- File-level blast radius of the remaining implementation set is CRITICAL, 150 affected files and 517 direct dependents, because search, CLI entry, and `handleError` are widely imported → Mitigation: no public search signature changes; equality tests for LF/CRLF; explicit lone-CR preservation tests; `--file` tests for symbols, source files, and documents on both path forms; structured-error tests that typed codes survive.
- Application-level `--file` filtering still loads unfiltered public bindings, then drops them → Mitigation: correctness first; store-port filtering can be a later sibling change.
- The 513-file SQLite clamp fixture is larger than typical unit fixtures → Mitigation: one dedicated case; keep other candidate tests at small limits.
- Graph-store spec impact is CRITICAL because the store is widely depended on → Mitigation: candidate-query wording and document `filePattern` filtering do not alter store method signatures.
- Global CLI error-path change affects every command → Mitigation: `handleError` mapping stays the same; only format discovery and typed-code preservation change.

## Spec impact

Modified specs:

- `cli:graph-search`: source-file ranges and snippets treat LF and CRLF as equivalent line breaks, and a lone CR does not start a new line. That file-search line model is the scoped rule for this command. Output format distinguishes compact default from `--detailed`, and compact JSON/TOON MAY omit empty `omitted`. `--file` constrains symbols, source files, and documents. A wildcard matches the canonical graph path or `projectRelativePath`. A symbol group remains when a declaration path, hit path, or public-binding surface matches. Declaration-text documentation includes `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and compact versus detailed omission fields. Constraints drop `process.exit(0)` and require return after provider close.
- `code-graph:graph-store`: source-content candidate queries carry a bounded page size, not the caller category limit, and do not carry snippet preference. `filePattern` filters symbols, documents, and source-content candidates against canonical path and `projectRelativePath`. File identity wording uses `projectRelativePath`. SQLite still clamps page size to 512.
- `code-graph:composition`: unified search shared filters include `filePattern` for documents. Exact selectors normalize to one file or one document when unique. Wildcard `filePattern` matches canonical path or `projectRelativePath`.
- `code-graph:document-model`: document search honours the unified search path filter.
- `core:config`: derived graph directories are `{configPath}/graph` and `{configPath}/tmp`.
- `cli:graph-cli-context`: `withProvider` format-aware reporting covers host-context construction failures before provider open.
- `cli:entrypoint`: no-op. Existing structured-error requirements already cover the global CLI path.
- `sdk:run-graph-search`: no-op. It forwards Code Graph file results and `filePattern`.

`graph impact --file` on `search-code-graph.ts`, `sqlite-graph-database.ts`, `code-graph-provider.ts`, and `in-memory-graph-store.ts` reports CRITICAL risk, 517 direct dependents, and 150 affected files. Public search result shapes stay the same. CLI commands that already call `handleError(err, format)` keep their current reporting. Commands that relied on the process-level catch gain format-aware structured errors when argv contains `--format json|toon`.

Dependent specs of `cli:graph-search` listed on the change (`cli:entrypoint`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `code-graph:graph-store`, `cli:graph-cli-context`, `code-graph:resolve-symbol-reference`, `sdk:run-graph-search`) are either updated in this change or remain valid. `code-graph:resolve-symbol-reference` does not define search path filters.

Overlap: `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`, `core:config`, and `code-graph:composition` are also targeted by other active changes. Archive order must be coordinated.

## Dependency map

```mermaid
graph LR
  cliSearch["cli: graph search"] --> sdkSearch["sdk: runGraphSearch"]
  sdkSearch --> providerSearch["CodeGraphProviderImpl.search"]
  providerSearch --> execute["SearchCodeGraph.execute"]
  execute --> executeSymbols["SearchCodeGraph.executeSymbols"]
  executeSymbols --> fileFilter["matchesSearchFilePattern"]
  execute --> searchFiles["SearchCodeGraph.searchFiles"]
  execute --> searchDocuments["GraphStore.searchDocuments"]
  searchDocuments --> fileFilter
  searchFiles --> store["GraphStore.searchSourceContentCandidates"]
  searchFiles --> findMatches["findSourceMatches"]
  findMatches --> lineIndex["createLineIndex / LineIndex.range"]
  findMatches --> snippet["buildSnippet"]
  cliSearch --> help["graph search --help schema"]
  cliSearch --> withProvider["withProvider"]
  cliEntry["cli: index.ts"] --> handleErr["handleError"]
  withProvider --> handleErr
  specCli["cli:graph-search"] -.-> sdkSearch
  specStore["code-graph:graph-store"] -.-> store
  specDocs["code-graph:document-model"] -.-> searchDocuments
  specConfig["core:config"] -.-> providerSearch
```

```
cli graph search
  -> sdk runGraphSearch
    -> CodeGraphProviderImpl.search  [exact file or document rewrite]
      -> SearchCodeGraph.execute
        -> executeSymbols  [--file on every symbol lane; canonical or projectRelativePath; keep matching surface]
        -> searchDocuments [--file on path or projectRelativePath]
        -> searchFiles  [page size 512, exhaust pages, no snippet preference]
          -> store.searchSourceContentCandidates  [cap 512; filePattern on path or projectRelativePath]
          -> findSourceMatches
            -> createLineIndex  [LF/CRLF breaks only; lone CR stays in line]
            -> LineIndex.range
            -> buildSnippet(lines)
  -> withProvider close, then return  [no process.exit(0)]
  -> handleError  [GRAPH_BUSY / GRAPH_PROVIDER_STALE / open failure -> exit 3]
cli index.ts catch
  -> formatFromArgv
  -> handleError(err, format)
```

## Migration / Rollback

No schema migration, persisted-state rewrite, or reindex is required. Indexed content stays as stored. The graph database stays at `{configPath}/graph`.

Deploy: ship remaining `--file` matching against canonical path or `projectRelativePath` for symbols, source files, and documents, plus the spec wording already written in this change. Earlier document filtering, exact document selector rewrite, global CLI structured-error handling, and docs updates stay in place.

Rollback of the remaining work: revert the dual-path matchers in `sqlite-graph-database.ts`, in-memory `searchSymbols` / `searchSourceContentCandidates`, and `search-code-graph.ts` keep checks, plus the new tests and any `--file` docs sentence added for `projectRelativePath`. Wildcard `--file` then matches only canonical paths again. No data repair.

## Testing

Automated tests use Vitest Given/When/Then. No snapshots. Follow `default:_global/testing`: typed port mocks, no `any`.

### Code Graph file search

File: `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`, using the existing `InMemoryGraphStore` helper.

Map to verification scenarios:

1. **LF and CRLF copies produce identical match ranges**
   - Fixture includes matches at file start, first/last character of a line, immediately after CRLF, EOF with and without trailing newline, a multi-line token, and a non-BMP character such as `'😀'`.
   - Assert identical `startLine`/`endLine`/`startColumn`/`endColumn`, identical ranking/suppression/`totalMatches`/`omittedMatches`.
   - Assert a CRLF `\r` does not increment column: for content `ab\r\nX`, match `X` is line 2 column 0.

2. **Lone CR stays inside the line**
   - Content `ab\rneedle`.
   - Assert `needle` is line 1 and `startColumn` 2.

3. **Snippets use the same line-break rule and join with LF**
   - Run with `includeSnippet: true` on LF and CRLF copies.
   - Assert identical snippet `content` and snippet range.
   - Assert LF/CRLF snippet `content` contains no `\r` from those line endings and uses `\n` joins.
   - Assert the ±2 line window still holds.
   - Assert content `ab\rneedle` yields one snippet line that still contains `\r`.

4. **Precise ranges remain without snippet**
   - `includeSnippet: false` on a CRLF fixture.
   - Assert `snippet` is absent and `range` is still populated.

5. **Candidate page size is independent of the caller category limit**
   - Existing case: `limit: 10` still records `searchSourceContentCandidates` with `limit: 512`.

6. **Candidate query does not carry snippet preference**
   - Spy `searchSourceContentCandidates`.
   - Execute with `includeSnippet: true`.
   - Assert the recorded query has `limit: 512` and has no `snippet` or `includeSnippet` property.
   - Assert returned matches still include snippets built from persisted content.

7. **Filter by file path wildcard**
   - Index two `create` symbols: one under a `composition` path and one under `plugin-agent-codex/src/index.ts`.
   - Search `create` with `filePattern: '*/composition/*'` and categories `['symbols']`.
   - Assert every returned group has a matching declaration, hit, or surface.
   - Assert the plugin-agent path is absent unless a matching surface remains.
   - Search the same fixture with `filePattern: 'packages/code-graph/src/composition/*'`.
   - Assert the composition symbol remains and the plugin-agent symbol is absent.

8. **Exact file selector constrains symbol results**
   - Search the composition symbol with `filePattern` equal to that file's canonical path.
   - Assert every returned group has a matching declaration, hit, or surface.
   - Repeat with the same file's `projectRelativePath` and assert the same keep rule.

9. **File filter keeps a matching public-binding surface**
   - Index a barrel export whose `surface` is in the selected file and whose declaration lives elsewhere.
   - Search with that `--file` selector.
   - Assert the grouped result remains.

10. **File filter constrains document results**
    - Index two documents with the same query token in different paths.
    - Search with `categories: ['documents']` and a `filePattern` matching only one path.
    - Assert only the matching document remains.

11. **File filter constrains otherMatches symbols and documents**
    - Covered at SDK/CLI by forwarding `filePattern` on the secondary search. Add a use-case assertion that document `otherMatches` honour `filePattern`.

12. **Project-relative wildcard constrains source files**
    - Index two source files: canonical `sdk:src/orchestration/build-implementation-review.ts` with `projectRelativePath` `packages/sdk/src/orchestration/build-implementation-review.ts`, and a CLI file outside `packages/sdk/`.
    - Search with `categories: ['files']` and `filePattern: 'packages/sdk/**'`.
    - Assert the SDK file remains and the CLI file is absent.

Additional implementation tests already present or required:

- Oracle: for mixed LF/CRLF/lone-CR strings, compare returned match ranges to a local helper that copies archived `offsetsToRange`: `content.slice(0, offset).split('\n')`, line = parts length, column = last part with trailing `\r` stripped.
- Snippet oracle: expected snippet lines are `content.split(/\r?\n/)`.
- Page exhaustion: keep the case where a later candidate page contains a stronger file match than an earlier page; the stronger file must still win after the 512 page size.
- Existing LF tests in this file must keep passing.

### SQLite and GraphStore document filter

Files:

- `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts`
- `packages/code-graph/test/domain/ports/graph-store.contract.ts`

- Upsert 513 files whose content contains the same unique token.
- Call `searchSourceContentCandidates` with `limit: 513`.
- Assert `candidates.length === 512`.
- Assert `nextCursor` is defined.
- Upsert two documents whose paths differ.
- Call `searchDocuments({ query, filePattern, limit: 20 })`.
- Assert only matching documents return.
- Assert a matching document beyond an unfiltered top-N still appears when the filter is applied before the limit.
- Upsert two source files whose `projectRelativePath` values are `packages/sdk/src/a.ts` and `packages/cli/src/b.ts`, with canonical paths `sdk:src/a.ts` and `cli:src/b.ts`.
- Call `searchSourceContentCandidates` with `filePattern: 'packages/sdk/**'`.
- Assert only the SDK file is returned.
- Call `searchSymbols` with the same pattern and assert only symbols whose `filePath` or `projectRelativePath` is under `packages/sdk/` are returned.

### Provider exact document selector

File: existing provider search tests, or add a case next to the current exact-file rewrite coverage.

- Resolve a unique document selector in canonical, project-relative, and absolute form.
- Assert unified search rewrites to the document canonical path.
- Assert `exactFile` is not set for a document-only selector.

### CLI search

File: `packages/cli/test/commands/graph-search.spec.ts`.

1. **Help schema header**
   - Run `graph search --help`.
   - Assert stdout contains the exact line `JSON/TOON output schema:`.
   - Assert stdout does not contain `JSON/TOON output schema (compact default`.
   - Assert `--file` help mentions symbols, source files, and documents.
   - Keep existing assertions for `declarationText`, `--detailed`, and `--docs`.

2. **Provider cannot be opened exits with code 3**
   - Make the mocked `withProvider` call `handleError` with a generic open failure, matching production `withProvider`.
   - Run `graph search "kernel"`.
   - Assert `process.exit` was called with `3`.

3. **Provider busy or stale exits with code 3**
   - Make mocked `withProvider` invoke the action, have `mockProvider.search` reject with `GraphBusyError` or an error whose `code` is `GRAPH_BUSY`, and route the rejection through `handleError`.
   - Repeat with `GRAPH_PROVIDER_STALE`.
   - Assert `process.exit` was called with `3`.
   - Assert the command did not query a host-managed pre-open lock state.

4. **Successful search returns after provider close**
   - Run a successful search with the existing mocks.
   - Assert `process.exit` was not called with `0`.

5. **Compact versus detailed omission fields**
   - Keep the existing compact `omitted` versus detailed `omittedCounts` assertions.
   - Compact text expects `Excluded:`.
   - Detailed text expects `Excluded from results:`.
   - Compact JSON MAY omit `omitted` when every count is zero.

6. **Unique no-results token**
   - Assert compact text includes `No results found for "qqqqzzzzxxxx9999uniquetoken".`

7. **Exact selector forms**
   - When the CLI harness can run against a real or richly mocked provider, assert project-relative, canonical, and absolute `--file` forms constrain results.

### CLI structured errors

Files: `packages/cli/test/handle-error.spec.ts` and a process-entry or command test.

- Keep the existing `InvalidFormatError` structured JSON assertion on `handleError`.
- Add a process-level case: invoke a command with `--format json` and an error that currently escapes to `index.ts`; assert stdout is structured JSON and the typed code is preserved.
- Add a `withProvider` case: host-context construction fails with `--format json`; assert structured stdout.

### SDK search

File: `packages/sdk/test/orchestration/run-graph-search.spec.ts`.

- Keep typed helpers and no `as any` / `as unknown as`.
- Assert `'configRelativePath' in result.files[0]` is `false` without casting through `any`.
- Keep the file-match forwarding case with `matchKind: 'full-query'`.
- When testing filtered `otherMatches`, assert the secondary `provider.search` call receives the same `filePattern`.

### Config path

No runtime move. After the spec change, any config test that asserts derived graph directories must expect `{configPath}/graph` and `{configPath}/tmp`. If no such assertion exists, add one next to the existing config-loader derived-directory coverage.

### Manual / E2E

```bash
pnpm --filter @specd/code-graph test -- test/application/use-cases/search-code-graph.spec.ts
pnpm --filter @specd/code-graph test -- test/infrastructure/sqlite/sqlite-graph-store.spec.ts
pnpm --filter @specd/cli test -- test/commands/graph-search.spec.ts
pnpm --filter @specd/cli test -- test/handle-error.spec.ts
pnpm --filter @specd/sdk test -- test/orchestration/run-graph-search.spec.ts
node packages/cli/dist/index.js graph search --help
node packages/cli/dist/index.js graph search "SearchCodeGraph" --files --format toon
node packages/cli/dist/index.js graph search "SearchCodeGraph" --files --snippet --format toon
node packages/cli/dist/index.js graph search "create" --file "*/composition/*" --symbols --format json
node packages/cli/dist/index.js graph search "code-graph" --documents --file "docs/cli/*" --format json
node packages/cli/dist/index.js graph search "qqqqzzzzxxxx9999uniquetoken" --format text
node packages/cli/dist/index.js graph search "kernel" --format json --format invalid
node packages/cli/dist/index.js graph search "implementation review" --files --file "packages/sdk/**" --limit 5 --format json
node packages/cli/dist/index.js graph search "create" --symbols --file "packages/code-graph/src/composition/*" --limit 5 --format json
```

Expect help to start the schema block with `JSON/TOON output schema:`. Expect file hits with `line`/`col` and, with `--snippet`, preview text. Expect the `--file` symbol search to return only groups whose declaration, hit, or surface matches composition paths. Expect document `--file` to return only matching document paths. Expect the unique token to print `No results found for "qqqqzzzzxxxx9999uniquetoken".`. Expect `--files --file "packages/sdk/**"` to return at least one file whose `projectRelativePath` is under `packages/sdk/`. Expect `--symbols --file "packages/code-graph/src/composition/*"` to return composition symbols. Failure indicators: missing ranges, LF/CRLF range mismatch, a later stronger file disappearing because paging stopped early, help still using the parenthetical header, CLI reference still describing nested `range`, plugin-agent `create` functions surviving the composition glob without a matching surface, documents outside `--file` remaining, `--format json` invalid-format errors omitting structured stdout, or the documented `packages/sdk/**` example returning no source files.

Docs check:

- `docs/cli/graph.md` lists `--file` for search and mentions equivalent LF/CRLF line breaks plus lone-CR non-break for file ranges. If `--file` prose does not already say a wildcard matches the canonical path or `projectRelativePath`, add that sentence.
- `docs/guide/code-graph.md` documents `--file`, compact file hits as `line`/`col`/`text`, compact `omitted` / `Excluded:`, and detailed `omittedCounts` / `Excluded from results:`. If `--file` prose does not already say a wildcard matches the canonical path or `projectRelativePath`, add that sentence. Keep the documented `packages/sdk/**` example.
- `docs/cli/cli-reference.md` documents the compact default schema, `otherMatches`, `--detailed`, `--docs`, universal selectors, compact file matches as `line`/`col`/`text`, `--file` for symbols/source files/documents, and the LF/CRLF plus lone-CR sentences. Keep `specd graph search "implementation review" --files --file "packages/sdk/**" --snippet`. Add that `--file` matches the canonical graph path or `projectRelativePath`.

## Open questions

None.

## Follow-up: verification findings (supersedes earlier sections where they differ)

Earlier statements that keep `GLOB`/JavaScript filtering for source candidates, leave `handle-error.ts` stack behaviour unchanged, or leave logging untouched are replaced by this section. Earlier sections are otherwise unchanged and already implemented.

### F-A. One path-matching rule

New file `packages/code-graph/src/domain/services/matches-file-pattern.ts` (pure, no I/O):

```ts
/** Compiles a `--file` selector: `*` is the only wildcard, all else literal, case-insensitive, anchored; `\` is normalised to `/`. */
export function compileFilePattern(filePattern: string): (filePath: string) => boolean
/** True when the selector matches the canonical path or, when given, the project-relative path. */
export function matchesFilePattern(
  filePattern: string,
  canonicalPath: string | undefined,
  projectRelativePath?: string,
): boolean
```

`compileFilePattern` normalises `\` to `/` in pattern and path, splits the pattern on `*`, escapes each part with `/[.*+?^${}()|[\]\\]/g`, joins with `.*`, and uses `new RegExp('^' + body + '$', 'i')`. Export both from `packages/code-graph/src/index.ts` (`./internal`). Export only `matchesFilePattern` from `packages/code-graph/src/public.ts`, because `@specd/sdk` imports from the public surface; add it to the exact export list in `test/barrel.spec.ts` (see `Requirement: Package exports`). `@specd/sdk` does not re-export it.

Replace every local copy:

- `application/use-cases/search-code-graph.ts`: remove `matchesSearchFilePattern` and `matchesOptionalSearchFilePattern`; call `matchesFilePattern`.
- `infrastructure/sqlite/sqlite-graph-database.ts`: remove `compileSearchFilePattern`/`matchesSearchFilePattern`; `searchSymbols` and `searchDocuments` use `matchesFilePattern`.
- `packages/sdk/src/orchestration/run-graph-search.ts`: remove its copies; import from `@specd/code-graph`.
- `packages/code-graph/test/helpers/in-memory-graph-store.ts`: remove `compileInMemorySearchFilePattern` and its two inline `new RegExp` path matchers that apply `filePattern`.

`code-graph-provider.ts` `hasWildcard` currently tests `*`, `?` and `[`, so an exact selector such as `app/[id]/page.ts` is never normalised; make it test `*` only.

### F-B. Source candidates filtered in SQL

In `searchSourceCandidates`, delete the `fetchRows` scan loop and add to `filters` (before `filterSql` is built):

```sql
(lower(f.path) LIKE lower(?) ESCAPE '\' OR lower(f.project_relative_path) LIKE lower(?) ESCAPE '\')
```

Parameter (bound twice):

```ts
const like = filePattern.replaceAll('\\', '/').replace(/[%_]/g, '\\$&').replaceAll('*', '%')
```

Both the FTS branch and the short-term `instr` branch then use plain `LIMIT ? OFFSET ?` with `fetchLimit`/`offset`; `nextCursor` logic is unchanged. SQLite `LIKE` folds ASCII case only, the same as the earlier `GLOB` over `lower()`; this is accepted. The use-case post-filter stays as a cheap guard and uses the shared rule.

Measured on a 1,357-file graph (all 512-row pages, median of 7): current JS scan 67–131 ms, `LIKE` 5–51 ms, previous `GLOB` 5–51 ms, identical result counts.

### F-C. Case folding that preserves offsets

In `search-code-graph.ts` add:

```ts
/** Lowercases without changing UTF-16 length: a code point whose lowercase form has a different length is kept. */
function foldCase(value: string): string {
  const lower = value.toLowerCase()
  if (lower.length === value.length) return lower
  let out = ''
  for (const ch of value) {
    const folded = ch.toLowerCase()
    out += folded.length === ch.length ? folded : ch
  }
  return out
}
```

`findSourceMatches` searches `foldCase(content)`. Query tokens arrive already lowercased from `expandSearchQuery`, where `İ` has become `i` plus U+0307, while folded content keeps a precomposed `İ`. So each token is searched in both spellings:

```ts
function foldedForms(token: string): string[] {
  const precomposed = token.replaceAll('i\u0307', 'İ')
  return precomposed === token ? [token] : [token, precomposed]
}
```

`matchedText` is `content.slice(index, index + needle.length)` for the spelling that matched; `sourceToken` stays the query token. Candidate retrieval in SQLite is unchanged: it does not fold `İ`, so a query containing `İ` can return no candidate files. That limit is outside this change.

### F-D. `otherMatches` location

`selectOtherMatchSymbolLocation` in `run-graph-search.ts` must return `path` and `line` from the same source:

1. Candidates in order: each declaration (`projectRelativePath` or projected canonical path, `location.line`), then each hit (`symbol.projectRelativePath`, `symbol.line`).
2. No `filePattern`: first candidate. With `filePattern`: first candidate whose path matches.
3. Otherwise, if a public-binding surface or the logical target surface matches (or there is no candidate at all), return that surface's projected path with the line of the first candidate in the **same** path, else `1`.
4. Otherwise `undefined` (entry dropped).

The `label` is built from the returned `path`, as today.

### F-E. Compact text snippet blocks

- Move `renderSnippetBlock` from `commands/graph/search.ts` to a new `commands/graph/render-snippet-block.ts`, signature `renderSnippetBlock(lines: string[], snippet: string, startLine: number, endLine: number): void`, unchanged output (`snippet @ L<a>-L<b>:`, `>>>`, `normalizeSnippet(..., { margin: 6 })`, `<<<`). `search.ts` imports it.
- `compact-views.ts`: `projectCompactSearch` gains option `includeSnippetRange?: boolean`. When true, every row that gets `snippet` also gets `snippetRange: { startLine: number; endLine: number }` (symbol hit `startLine`/`endLine`; file match `m.snippet.range`; spec and document hit `startLine`/`endLine`). `search.ts` passes `includeSnippetRange: fmt === 'text'`, so JSON/TOON are byte-identical to today.
- `formatCompactSearchText` calls `renderSnippetBlock` for symbol, file-match, spec, and document rows that carry `snippet` and `snippetRange`; remove the raw indented dump.

### F-F. Stack traces and structured errors

In `packages/cli/src/helpers/diagnostics.ts` define (together with the moved `resolveVerbosity`), and re-export from `helpers/cli-context.ts`. A separate module keeps suites that mock `cli-context` from having to provide it:

```ts
/** True when this invocation asked for diagnostics: -v/--verbose, or SPECD_LOG_LEVEL=debug|trace. */
export function isDiagnosticsRequested(argv: readonly string[] = process.argv): boolean
```

It returns `resolveVerbosity(argv) > 0` (existing function) or `process.env.SPECD_LOG_LEVEL` equal to `debug` or `trace`.

In `packages/cli/src/handle-error.ts`:

- `CliErrorOptions` gains `stack?: string | undefined`. `cliError` writes it to stderr after the error line (and hint) only when `isDiagnosticsRequested()`.
- Every `handleError` branch that calls `cliError` passes `stack: err instanceof Error ? err.stack : undefined`.
- Remove `Logger.isLevelEnabled('debug')`.
- Unexpected `Error` and non-`Error` throws: `Logger.debug('CLI command failed with unexpected error', { format, stack })` (never pass the error object at `error` level, which would print the stack to the console), then `cliError(message, format, 3, 'UNEXPECTED_ERROR', { stack })`, where `message` is `err.message` or `'unexpected error'`. `cliError` already writes `fatal: <message>` to stderr and `{ result: 'error', code, message, exitCode }` to stdout for `json`/`toon`.

The stack of an unexpected error reaches the log file when the file level is `debug` or lower.

### F-G. Console logs on stderr

`packages/core/src/infrastructure/logging/pino-logger.ts`, `createDestinationStream`: `pretty` returns `pretty({ colorize: true, destination: 2 })`; the default returns `pino.destination(2)`. `cli-context.ts` picks the format with `process.stderr.isTTY`. No signature changes. `createDefaultLogger` is used by the kernel for every host, so hosts that read logs from stdout stop receiving them; alpha project, no compatibility shim. Build core before CLI and SQLite tests (compiled `dist` is loaded).

### Testing for this section

| Test file                                                            | Cases                                                                                                                                                      |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph/test/domain/services/matches-file-pattern.spec.ts` (new) | literal `( ) [ ] + ? $ ^ { } \| . % _`; `*` wildcard; case; backslash; canonical or project-relative                                                       |
| `code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts`   | metacharacter `filePattern` for symbols, documents, candidates; more than one page with a filter: every match once, full pages, `%`/`_` literal            |
| `code-graph/test/domain/ports/graph-store.contract.ts`               | same literal rule for both stores                                                                                                                          |
| `code-graph/test/application/use-cases/search-code-graph.spec.ts`    | exact selector on `(auth)`, `[id]`, `a+b` for symbols and files; `İ` before `Needle`                                                                       |
| `code-graph/test/composition/code-graph-provider.spec.ts`            | exact metacharacter selector normalises                                                                                                                    |
| `sdk/test/orchestration/run-graph-search.spec.ts`                    | barrel surface: line from same file or `1`; declaration match; filter applied to `symbol`, `file` and `document` `otherMatches`; `spec` entries unfiltered |
| `cli/test/commands/graph-search.spec.ts`                             | compact text blocks for four categories; JSON/TOON unchanged (no `snippetRange`)                                                                           |
| `cli/test/handle-error.spec.ts`                                      | no stack by default with logger debug enabled; stack with `-v` and `SPECD_LOG_LEVEL`; `UNEXPECTED_ERROR` payload in json/toon                              |
| `core/test/infrastructure/logging/pino-logger.spec.ts`               | console `json` and `pretty` write to fd 2, never fd 1                                                                                                      |

Manual: in a temporary project with `app/(auth)/page.ts`, `--files --file 'app/(auth)/page.ts'` returns the file; `graph search x --format json 2>/dev/null` prints only JSON; `changes status does-not-exist` shows no stack, and shows one with `-v`.

Documentation: `docs/cli/cli-reference.md` and `docs/cli/graph.md` (`*` is the only wildcard; compact `--snippet` block), `docs/cli/cli-reference.md` error section (stack rule, `UNEXPECTED_ERROR`, logs on stderr), `docs/guide/configuration.md` (`logging.level` is the file level; console logs go to stderr).

## Follow-up: third verification

### F-G. `--file` and specs (CLI)

`--file` is a project file path filter. A spec result's `path` is its capability path (for example `graph-search`), so no store filters specs by it. That stays. The CLI says so.

`packages/cli/src/commands/graph/search.ts`, `registerGraphSearch` action, with `file = opts.file`:

| Selectors                                              | `--file` | Behaviour                                                                                                                                                          |
| ------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--specs` only                                         | set      | `cliError('--file does not apply to specs; add --symbols, --files or --documents, or remove --file', opts.format, 1)`; before context resolution and provider open |
| `--specs` plus `--symbols`, `--files` or `--documents` | set      | run normally; write `warning: --file does not apply to specs; spec results are not filtered\n` once to `process.stderr`, in every format                           |
| no selector, or selectors without `--specs`            | set      | no error, no warning; `spec` results and `otherMatches` entries stay unfiltered                                                                                    |

The error check goes next to the `--config` / `--path` exclusivity check. The warning is written after all argument validation has passed. Stdout is unchanged by the warning. The `--file` help text becomes `filter symbols, source files, and documents by file path (supports * wildcards); does not apply to specs`.

`runGraphSearch` in `@specd/sdk` and Code Graph do not change: they accept a file filter together with a spec search and return specs unfiltered. In `runGraphSearch`, `spec` entries of `otherMatches` are not filtered by `file`; `symbol`, `file` and `document` entries are. `path` and `line` coming from one file is a rule for `symbol`, `file` and `document` entries.

### F-H. Error paths that bypass `handleError`

Rule: a stack trace goes to stderr when `isDiagnosticsRequested()` (`-v` / `--verbose`, or `SPECD_LOG_LEVEL=debug|trace`), for every error. `cliError(message, format, exitCode, code, options)` prints `options.stack` only then. `handleError(err, format)` already passes the stack, keeps typed codes, and reports anything else as `UNEXPECTED_ERROR` with exit 3. Paths under `packages/cli/src/commands/`:

| Site                                                                                                                                            | Change                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `graph/search.ts`, `graph/hotspots.ts`, `graph/impact.ts`, `graph/index-graph.ts`, `graph/stats.ts`, `graph/why.ts`: context-resolution failure | replace the whole catch body with `handleError(err, opts.format)`; delete `isTypedCliError` from `search.ts`                                                         |
| `graph/search.ts`, `graph/hotspots.ts`, `graph/impact.ts`: `parseGraphKinds` catch                                                              | `handleError(err, format)`                                                                                                                                           |
| `graph/index-graph.ts`: indexing failure, not a `GraphIndexWorkerError`                                                                         | typed Specd error: `cliError(err.message, opts.format, 3, err.code, { stack: err.stack })`; anything else: `handleError(err, opts.format)`                           |
| `graph/index-graph.ts`: `GraphIndexWorkerError` without diagnostics                                                                             | `cliError(err.message, opts.format, 3, err.code, { stack: err.stack })`                                                                                              |
| `graph/index-graph.ts`: `GraphIndexWorkerError` with diagnostics                                                                                | keep the rendering and exit 3; use `err.code` instead of `CLI_ERROR`; add `stack: err.stack`                                                                         |
| `guide/index.ts` `handleGuideError`, `guide-sdk/index.ts` `handleGuideSdkError`                                                                 | compute `const stack = err instanceof Error ? err.stack : undefined`; add it to the options of every `cliError` call; messages, codes, detail and metadata unchanged |
| `change/transition.ts`: `InvalidStateTransitionError` branch (text and structured)                                                              | when `isDiagnosticsRequested()` and `err.stack` is set, write `${err.stack}\n` to stderr before exiting                                                              |
| `spec/optimizations.ts`: invalid JSON catch                                                                                                     | pass `{ stack }`; message, code and exit code unchanged                                                                                                              |

Not error paths, unchanged: `graph/warn-graph-staleness.ts` and the warning in `plugins/install.ts`. `cliError` calls with a literal message have no error object and no stack.

Behaviour changes: context-resolution failures report the typed code (for example `CONFIG_VALIDATION_ERROR` instead of `CLI_ERROR`); an untyped one now reports `UNEXPECTED_ERROR` with exit 3. Indexing failures keep exit 3 and report their own code. Update existing tests that assert the old values.

Blast radius: `specd graph impact` over the ten command files, direction dependents: MEDIUM, 14 affected files, all registration or command modules inside `packages/cli`.

### Testing for this follow-up

| Test file (`packages/cli/test/`)                                                                                                                            | Cases                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `commands/graph-search.spec.ts`                                                                                                                             | `--specs --file` exits 1 without opening the provider, structured error in json; `--specs --symbols --file` warns once and stdout parses; no selector and `--symbols --file` write no warning; `--help` mentions specs |
| `commands/graph-search.spec.ts`, `graph-hotspots.spec.ts`, `graph-impact.spec.ts`, `graph-index.spec.ts`, `graph-stats.spec.ts`, `graph-why-errors.spec.ts` | context failure keeps the typed code; stack with `-v`, none without                                                                                                                                                    |
| `commands/graph-search.spec.ts`, `graph-hotspots.spec.ts`, `graph-impact.spec.ts`                                                                           | invalid `--kind`: stack with `-v`, none without                                                                                                                                                                        |
| `commands/graph-index.spec.ts`                                                                                                                              | indexing failure, with and without worker diagnostics: exit 3, own code, stack only with `-v`                                                                                                                          |
| `commands/guide/`, `commands/guide-sdk/`, `commands/change-transition.spec.ts`, `commands/spec-optimizations.spec.ts`                                       | stack with `-v`, none without                                                                                                                                                                                          |
| `packages/sdk/test/orchestration/run-graph-search.spec.ts`                                                                                                  | `spec` entries of `otherMatches` survive a `file` filter                                                                                                                                                               |

Manual: `graph search x --specs --file 'a/*'` fails; adding `--symbols` warns; `-v guide nope` prints a stack; `graph hotspots --config /nonexistent.yaml --format json` reports `CONFIG_VALIDATION_ERROR`.

Documentation: `docs/cli/cli-reference.md` and `docs/cli/graph.md` state that `--file` does not apply to specs, the error and the warning. Run `pnpm build` so the generated guides follow.
