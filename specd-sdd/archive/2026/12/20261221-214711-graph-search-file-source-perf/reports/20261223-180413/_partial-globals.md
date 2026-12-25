# Partial compliance audit: project-wide globals and remaining depth-1 core deps

- **Change:** `graph-search-file-source-perf`
- **Change path:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **Report dir:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf/reports/20261223-180413`
- **Batch:** `_partial-globals`
- **Mode:** change audit of assigned globals/deps against the change implementation and merged change specs
- **CLI:** `node packages/cli/dist/index.js ...`
- **Graph:** `state: current`, `stale: false`, `lastIndexedRef: f0a04e4ad`, `contentFresh: true`
- **Working tree:** implementation, tests, and docs for this change are uncommitted. Graph queries were used for discovery; source, tests, and docs were then read from the working tree.
- **Audit rule:** neither spec nor code is treated as automatically correct. Discrepancies list both interpretations.
- **User decision already recorded:** file-search line endings are a scoped `cli:graph-search` rule. Lone CR is **not** a line break because Tree-sitter does not treat CR as a line break. `default:_global/cross-platform` still says text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. This tension is reported below with both sides. The recorded user decision does **not** make the global spec disappear.
- **DB location:** derived directories are `{configPath}/graph` and `{configPath}/tmp`. Live SQLite DB is `{configPath}/graph/code-graph.sqlite`. This change aligns `core:config` to that location and does not move the DB.

Assigned specs:

1. `default:_global/architecture`
2. `default:_global/conventions`
3. `default:_global/cross-platform`
4. `default:_global/testing`
5. `default:_global/docs`
6. `default:_global/error-handling-conventions`
7. `default:_global/eslint`
8. `default:_global/logging`
9. `default:_global/continuous-integration`
10. `core:vcs-adapter-port`
11. `core:spec-id-format`

Merged change specs consulted via `changes spec-preview`: `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `cli:graph-cli-context`, `cli:entrypoint`.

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

Merged verify scenario **Lone CR stays inside the line**:

> GIVEN indexed source content `ab\rneedle` whose only `\r` is a lone CR  
> WHEN source-content search runs for `needle`  
> THEN the match range stays on line 1  
> AND the `\r` immediately before `needle` does not increment the start column  
> AND `startColumn` is `2`

Change design (`design.md` non-goals):

> No graph-wide lone-CR line breaks. Symbol lines, parser locations, symbol snippets, spec/document snippet ranges, `.gitignore` parsing, and `pyproject.toml` scanning stay as they are.
>
> Do not amend `default:_global/cross-platform`. File-search line endings are a scoped rule on `cli:graph-search`.

### Evidence from implementation

Working-tree `createLineIndex` is at `packages/code-graph/src/application/use-cases/search-code-graph.ts:621`. Graph search resolved the same helper (HEAD line 621).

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
- `_global/cross-platform` verify scenario “CRLF checkout does not change identity” is about hashes, but the requirement sentence is broader than hashes.

### Interpretation B — change spec and implementation are a scoped line-model (spec-wrong vs code-wrong: **global spec may be over-broad**)

If the global sentence is read as a portability rule for identity/hashes plus “do not treat CRLF and LF as different text”, while source-location numbering may follow the parser’s line model, then:

- Hash/marker normalization already treats lone CR as LF (`normalizeNewlines`).
- File-search locations follow Tree-sitter / archived file search: only LF and CRLF start a new line.
- Merged `cli:graph-search` records that scoped rule and explicitly leaves hash/marker normalization to `_global/cross-platform`.
- The user decision to keep current lone-CR behaviour matches this reading, Tree-sitter, and archived file search.

Supporting evidence for B:

- `_global/cross-platform` verify scenarios for line endings are hash identity, BOM, and UTF-8 writes — none require lone-CR source line numbers.
- `_global/testing` lone-CR sentence is scoped to “logical text identity” (hashes and marker files).
- Symbol/parser locations already do not treat CR as a line break; making only file search do so would split graph location models.
- Design explicitly refuses a graph-wide lone-CR line-break change and refuses to amend the global spec.

### Finding

This is a **cross-spec consistency finding**, not a silent implementation drift from the merged change spec. Implementation, tests, and docs match merged `cli:graph-search`. They do **not** match a literal reading of `_global/cross-platform` “CRLF, lone CR, and LF are equivalent” if that sentence governs source line numbering. Reviewers must choose whether to:

1. amend `_global/cross-platform` (and possibly `_global/testing`) to scope lone-CR equivalence to identity/hashes, or
2. change file-search locations so lone CR starts a new line, which would also require parser/symbol location work the design currently excludes.

The recorded user decision explains current behaviour. It does not retire the global requirement.

---

## 1. `default:_global/architecture`

### Requirements Summary

Hexagonal layers (`domain` / `application` / `infrastructure`, optional `composition`); domain purity; application uses ports only; rich entities; value objects hide structure; ports with shared construction are abstract classes; stateless domain services are functions; manual DI; composition is the only layer that imports infrastructure; YAML validated at the infrastructure boundary; adapter packages contain no business logic; no circular package deps; CLI may depend on `@specd/guide` only as a delivery adapter; curated public barrels; hosts import `@specd/sdk`.

### Implementation Status with evidence

Change-touched production files stay inside existing layers:

- `SearchCodeGraph` lives in `packages/code-graph/src/application/use-cases/search-code-graph.ts`. It imports `GraphStore` and domain value objects/services. It does not import infrastructure or composition.
- SQLite `filePattern` filtering lives in `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`.
- `createCodeGraphProvider` lives in composition, derives storage from `config.configPath`, and is the construction path required by `code-graph:composition`.
- CLI `search.ts`, `with-provider.ts`, and `index.ts` import `@specd/sdk`. `packages/cli/package.json` declares `@specd/sdk` and does not declare `@specd/core` or `@specd/code-graph`.
- `withProvider` delegates lifecycle to `withOpenGraphProvider` from the SDK.
- `SearchCodeGraph` receives `GraphStore` through its constructor (manual DI).
- No new package dependency or cycle was introduced by this change.

No change-touched domain entity or value-object rewrite was required. `LineIndex` is a private application helper, not a domain value object.

### Discrepancies

None found in change-touched code against this global spec.

Observation (not a change-introduced violation): `createCodeGraphProvider` still imports `createVcsAdapter` from `@specd/core`. That is allowed for `@specd/code-graph`; the host-import rule applies to CLI/MCP.

### Test Coverage

Architecture scenarios are compiler/lint/package-manifest checks rather than change-specific unit tests. CLI package manifest still matches “CLI depends on SDK not core”.

### Missing Tests

No change-specific architecture test is missing for this batch. Layer-boundary enforcement is owned by ESLint (`default:_global/eslint`).

### Spec Dependency Chain / change-spec consistency

- `code-graph:graph-store` and `code-graph:composition` depend on `default:_global/architecture`. Merged composition still requires `createCodeGraphProvider(config)` to derive the storage root from `config.configPath`. Implementation matches.
- `core:config` depends on architecture. Derived `{configPath}/graph` is a config/composition concern, not a layering change.
- Merged change specs do not contradict architecture.

### Per-spec counts

- Requirements audited: 16
- Conformant / N/A to this change: 16
- Discrepancies: 0
- Missing tests: 0

---

## 2. `default:_global/conventions`

### Requirements Summary

Strict TypeScript; ESM only; named exports; kebab-case files; tests in mirrored `test/` with `.spec.ts`; no `any`; explicit public return types; errors extend `SpecdError`; underscore backing fields; lazy collection loading (metadata before content); immutability preference.

### Implementation Status with evidence

- `tsconfig.base.json` has `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module: NodeNext`.
- Change-touched sources use kebab-case names (`search-code-graph.ts`, `with-provider.ts`, `handle-error.ts`).
- No `export default`, `: any`, or `as any` in change-touched production files (`search-code-graph.ts`, `search.ts`, `index.ts`, `with-provider.ts`).
- Public helpers added or kept in this change have explicit return types (`createLineIndex`, `matchesSearchFilePattern`, `formatFromArgv`, `withProvider`, `handleError`).
- Tests remain under `packages/*/test/**/*.spec.ts`.
- Graph search still returns snippets derived from persisted `FileNode.content`. Merged `code-graph:graph-store` requires persisted content so snippets can be built without re-reading disk. The conventions lazy-loading rule is aimed at collection `list()`/`search()` returning metadata; graph search is a content-search API whose owning specs require snippets and match text.

### Discrepancies

**D-CONV-1 — `any` in a change-touched CLI test**

- Evidence: `packages/cli/test/handle-error.spec.ts` lines 300–301 use `(customError as any).specd` and `(customError as any).code`.
- Interpretation A (code wrong): conventions forbid `any` in all packages unless a package spec overrides; the test should use a typed Specd-like object.
- Interpretation B (spec/test practice): the conventions verify scenarios talk about function signatures and production `any`; tests are often treated as exempt in practice, and this cast existed to exercise the `specd: true` discriminator. The file was modified by this change (`handle-error.spec.ts` is in the working-tree diff).

**D-CONV-2 — lazy loading vs graph search payloads (pre-existing, still in scope)**

- Interpretation A (code/change specs wrong): conventions say `search()` returns metadata/reference types only, with content fetched explicitly.
- Interpretation B (owning specs govern): `code-graph:graph-store` and `cli:graph-search` require snippets, match text, and optional `--spec-content`. Those package specs override the generic collection pattern for this API.

### Test Coverage

Convention rules are mainly compiler/lint. Change tests live in the required `test/` layout.

### Missing Tests

No dedicated conventions test is required for this change. D-CONV-1 is a test-code issue, not a missing test.

### Spec Dependency Chain / change-spec consistency

Change specs do not override conventions except insofar as graph-search owning specs require content-bearing search results. No merged change spec authorizes `any`.

### Per-spec counts

- Requirements audited: 10
- Conformant: 8
- Discrepancies: 2 (one test `any`; one lazy-loading tension)
- Missing tests: 0

---

## 3. `default:_global/cross-platform`

### Requirements Summary

Equivalent behaviour on macOS/Linux/Windows; host paths via `node:path`; logical identifiers stored with `/`; no case-sensitive filesystem assumptions; disk names Windows-valid; **text read from disk parsed so CRLF, lone CR, and LF are equivalent**; hashes/markers LF-normalized; UTF-8 without BOM; no `os.EOL` for persisted files; portable process spawning; no POSIX-only permission/symlink enforcement; atomic replace and retry; home/temp from OS APIs; env names case-insensitive; platform checks isolated.

### Implementation Status with evidence

**Paths**

- SQLite store opens `{storagePath}/graph/code-graph.sqlite` with `path.join`.
- Config tests build expected graph/tmp paths with `path.join`.
- Exact `--file` selectors go through `normalizeFileSelectorPath` / `normalizeRelativePath`, which rewrite `\` to `/`.
- Wildcard `--file` selectors skip exact resolution (`CodeGraphProviderImpl.search` returns early when `hasWildcard(input.filePattern)`). Wildcard matching then uses `matchesSearchFilePattern`, which builds an anchored case-insensitive regex from the raw pattern and tests it against stored `/`-normalized paths. It does not rewrite `\` to `/`.

**Line endings**

- LF/CRLF file-search ranges and snippets are implemented as equivalent.
- Lone CR is not a line break. See the consistency section above.
- Hash helpers still LF-normalize CRLF and lone CR.

**Other rules**

- Change-touched code does not spawn shells, use `os.EOL` for persisted files, hardcode `/tmp` in production, or introduce platform-specific branches.

### Discrepancies

**D-XP-1 — lone CR vs “CRLF, lone CR, and LF are equivalent”** (primary)

See the consistency section. Both interpretations remain open. User decision does not remove the global requirement.

**D-XP-2 — wildcard `--file` does not normalize Windows separators**

- Evidence: exact selectors normalize backslashes (`resolve-graph-selector.ts` `normalizeRelativePath`). Wildcard selectors bypass that path. `matchesSearchFilePattern` and the SQLite copies of the same regex test the raw pattern against `path` / `projectRelativePath`.
- Interpretation A (code wrong): `_global/cross-platform` requires path comparison of logical identifiers to use forward slashes. A Windows user passing `--file packages\sdk\**` would not match stored `packages/sdk/...`. This change expanded wildcard `--file` to symbols, files, and documents, so the gap is in the changed surface.
- Interpretation B (spec/docs incomplete): merged `cli:graph-search` says exact selectors accept canonical, project-relative, and absolute forms, and wildcards keep case-insensitive pattern semantics. It does not explicitly require backslash wildcards. Docs examples use `/`. If wildcard selectors are treated as glob text rather than filesystem paths, the implementation matches the change spec and the global path rule may be aimed at host filesystem APIs.

**D-XP-3 — `_global/testing` requires tests for line-ending production rules**

Covered under testing. LF/CRLF and lone-CR file-search tests exist; they lock Interpretation B, not Interpretation A.

### Test Coverage

- LF vs CRLF identical ranges/snippets: `search-code-graph.spec.ts` 968–1176, 1211+.
- Lone CR stays on line 1 / column 2: 1103–1130 and snippet 1178–1208.
- Hash CRLF identity: existing fingerprint/staleness tests.
- Config path derivation uses `path.join` and `os.tmpdir()`.
- No test feeds a backslash wildcard `--file` through search.

### Missing Tests

- Wildcard `--file` with `\` separators (Windows path form).
- If Interpretation A of D-XP-1 is chosen: tests that lone-CR copies produce the same line numbers as LF copies.

### Spec Dependency Chain / change-spec consistency

- Merged `cli:graph-search` is consistent with implementation and inconsistent with a literal global line-ending sentence.
- Merged `core:config` `{configPath}/graph` is path-portable; docs now show `.specd/config/graph`.
- `code-graph:composition` storage-root derivation uses `config.configPath`; SQLite joins `graph` with `path.join`.

### Per-spec counts

- Requirements audited: 11
- Conformant: 8
- Discrepancies: 2 (lone CR consistency; wildcard backslash matching) plus testing follow-through
- Missing tests: 1–2 depending on lone-CR decision

---

## 4. `default:_global/testing`

### Requirements Summary

Vitest; mirrored `test/` `.spec.ts`; unit tests mock ports; full port mocks; infrastructure tests use unique `os.tmpdir()` dirs and cleanup; POSIX and Windows compatible tests; `node:path` for filesystem paths; remap POSIX fixture keys; Windows branches via `path.win32` or stubbed platform; portable spawn commands; logical text identity treats CRLF and lone CR as LF; Windows-safe unreadable-file fixtures; tests verify `_global/cross-platform`; given/when/then naming; no snapshots.

### Implementation Status with evidence

- New/updated tests are Vitest `.spec.ts` files under package `test/` trees.
- Config-loader tests use `os.tmpdir()`, `path.join`, and `afterEach` cleanup.
- SQLite tests use `mkdtempSync(join(tmpdir(), ...))`.
- Process-level CLI test uses `fileURLToPath`, `join`, and `execFile` of `process.execPath` — portable.
- LF/CRLF identity tests exist for file search.
- Lone-CR tests exist and lock the change spec, not global lone-CR line breaks.

### Discrepancies

**D-TEST-1 — lone CR identity vs file-search tests**

- Interpretation A: `_global/testing` requires CRLF **and lone CR** equivalent to LF when logical text identity matters, and requires tests of `_global/cross-platform` line-ending rules. File-search tests currently assert lone CR is **not** equivalent to a line break.
- Interpretation B: the testing sentence is scoped to hashes and marker files. File-search tests correctly lock the scoped `cli:graph-search` line model. Hash tests already treat lone CR as LF.

**D-TEST-2 — hardcoded POSIX paths in a change-adjacent CLI test**

- Evidence: `packages/cli/test/commands/graph-cli-context.spec.ts` lines 76–86 mock `rootDir` as `'/repository'` and call `resolveGraphCliContext({ repoPath: '/repository/packages/cli' })`.
- Interpretation A (test wrong): testing spec forbids hardcoded POSIX absolute paths when the host may use another layout.
- Interpretation B (acceptable mock): these strings are in-memory VCS mock values, not real temp directories. The same file’s new host-context test does not use those paths. The bootstrap test itself was not the main change, but the file is in the working-tree diff.

**D-TEST-3 — given/when/then naming is incomplete**

- Many existing tests still use unstructured `it('...')` titles. New tests added by this change mix styles: some use `given ... when ... then ...` (`graph-search.spec.ts` 1145; several `search-code-graph.spec.ts` cases), others do not (`handle-error.spec.ts` “emits structured JSON when `--format json` is present with an invalid format”).
- Interpretation A: naming requirement applies to behaviour tests in this change.
- Interpretation B: the project historically uses mixed titles; only new tests should be held to the pattern, and several new tests already follow it.

**D-TEST-4 — no Windows-separator `--file` test**

See D-XP-2. `_global/testing` requires tests that exercise platform-specific path branches.

### Test Coverage

Strong coverage for the change’s LF/CRLF contract, lone-CR scoped rule, document/symbol/file `filePattern` on `projectRelativePath`, CLI structured format errors, and host-context format-aware errors.

### Missing Tests

- Backslash wildcard `--file` matching.
- If Interpretation A of the line-ending rule is chosen: lone-CR vs LF location identity.
- Optional: rewrite POSIX mock paths in `graph-cli-context.spec.ts` through `path.resolve` if those strings are considered host paths.

### Spec Dependency Chain / change-spec consistency

Testing depends on architecture, conventions, and cross-platform. The change specs add LF/CRLF and lone-CR file-search scenarios. Those scenarios are implemented and tested. They conflict with a broad reading of testing’s lone-CR identity sentence.

### Per-spec counts

- Requirements audited: 9
- Conformant: 5
- Discrepancies: 4
- Missing tests: 2

---

## 5. `default:_global/docs`

### Requirements Summary

Docs live under `docs/` with the prescribed tree; guide frontmatter; Code Graph prominently documented, including `--documents`, `--files`, `--specs`; CLI command docs; **output contract changes MUST update corresponding documentation in the same change**; `docs/cli/cli-reference.md` updated when flags/JSON/TOON shape change; SDK collection frontmatter; JSDoc on symbols; no stale public-contract docs left behind.

### Implementation Status with evidence

Working-tree docs updated by this change:

- `docs/cli/graph.md`
- `docs/cli/cli-reference.md`
- `docs/guide/code-graph.md`
- `docs/code-graph/services.md` (`storageRoot` example now `.specd/config/graph`)

`docs/cli/graph.md` search options now list `--file` and `--snippet`. Compact file matches are documented as `line`, `col`, `text`. LF/CRLF equivalence and lone-CR non-break are documented. `--file` is documented as a path filter for symbols, source files, and documents, matching canonical path or `projectRelativePath`.

`docs/cli/cli-reference.md` has the full search option table, including `--file`, `--snippet`, `--docs`, `--detailed`, compact `omitted`, and detailed `omittedCounts`.

`docs/guide/code-graph.md` documents `--file`, `--snippet`, source-file `line`/`col`/`text`, and the lone-CR rule. Frontmatter is present (`title`, `description`, `sidebar_position`).

`docs/guide/configuration.md` already documents `{configPath}/graph` and `{configPath}/tmp`. `docs/guide/code-graph.md` stores the graph in `.specd/config/graph/`.

Guide Code Graph page still covers document search, source file search, spec search, impact, and related workflows.

### Discrepancies

**D-DOCS-1 — `docs/cli/graph.md` search section is thinner than `cli-reference.md` and the change spec’s documentation requirement**

Merged `cli:graph-search` declaration-text requirement:

> The CLI `--help` schema, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` SHALL document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors. Those documents SHALL describe compact JSON/TOON omission as `omitted` and detailed JSON/TOON omission as `omittedCounts`. `docs/cli/graph.md` and `docs/cli/cli-reference.md` SHALL list `--file` as a search path filter for symbols, source files, and documents.

Current `docs/cli/graph.md` search options omit `--exclude-path`, `--exclude-workspace`, and `--spec-content`. The search intro still says “symbols, files, and specifications” and does not mention documents, while the options table does list `--documents`. The phrase “universal selectors” does not appear.

- Interpretation A (docs incomplete): `_global/docs` requires command docs and same-change output-contract updates. The dedicated command page should list the search flags the command accepts, including documents in the purpose sentence.
- Interpretation B (cli-reference is the exhaustive table): `_global/docs` requires a corresponding doc file, not that every flag appear on both `graph.md` and `cli-reference.md`. `graph.md` now covers the flags this change emphasized (`--file`, `--snippet`) and the compact schema. `cli-reference.md` remains the exhaustive flag table.

**D-DOCS-2 — compact `omitted` MAY-omit wording is uneven**

- `docs/cli/graph.md` states compact JSON/TOON MAY omit `omitted` when every count is zero and there is no `expandCommand`.
- `docs/cli/cli-reference.md` states that MAY-omit rule in the prose at line 1433, but the later schema bullet at 1454 says compact output “always includes `meta` … plus `omitted`”.
- `docs/guide/code-graph.md` compact JSON example shows `omitted` with a non-zero count and does not mention the empty-omit case.

- Interpretation A (docs wrong): `_global/docs` requires output-contract docs to match the command. The MAY-omit rule is part of merged `cli:graph-search`.
- Interpretation B (acceptable summary): the MAY-omit case is an optional empty object; examples show the non-empty case. `cli-reference.md` already states the MAY rule once.

**D-DOCS-3 — docs repeat the lone-CR scoped rule**

Docs match merged `cli:graph-search`. They inherit D-XP-1 if the global line-ending sentence governs source locations.

### Test Coverage

No automated docs test was inspected as part of this batch. CLI help schema in `search.ts` documents compact JSON/TOON including `omitted?`.

### Missing Tests

None required by `_global/docs` itself. Documentation gaps above are review findings.

### Spec Dependency Chain / change-spec consistency

`cli:graph-search` documentation requirements are largely met on `cli-reference.md` and `guide/code-graph.md`. `graph.md` meets the `--file` listing requirement and the compact schema / lone-CR notes, with the thinner option table noted above. `core:config` path change is reflected in `docs/code-graph/services.md` and existing configuration docs.

### Per-spec counts

- Requirements audited: 12 (docs tree, guide, CLI docs, Code Graph prominence, output-contract updates, cli-reference, SDK collection frontmatter on touched package docs, JSDoc cross-ref)
- Conformant: 9
- Discrepancies: 3
- Missing tests: 0

---

## 6. `default:_global/error-handling-conventions`

### Requirements Summary

User-facing errors follow the Specd Error Contract (`Error`, `specd: true`, `code`, message); core errors extend `SpecdError`; dependent packages extend `SpecdError` and SHOULD have a package base class; `UPPER_SNAKE_CASE` codes; actionable messages; optional metadata; JSDoc on error classes; use cases document `@throws`. Generic `Error` is allowed only for system/unexpected failures. Domain logic MUST NOT use generic `Error` for expected validation.

### Implementation Status with evidence

- `InvalidFormatError` extends `SpecdCliError` extends `SpecdError`, code `INVALID_FORMAT`.
- `parseFormat` throws `InvalidFormatError`.
- `parseGraphKinds` throws `CliValidationError` for invalid kinds.
- `handleError` emits structured JSON/TOON for Specd-like errors and preserves `code`.
- `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` map to exit 3.
- Process-level `index.ts` now passes argv-derived format into `handleError`, so `--format json --format invalid` can still emit structured stdout.
- `withProvider` now constructs host context inside `try` and reports failures through `handleError(err, format)`.

Remaining CLI rewraps in `search.ts`:

```ts
if (isTypedCliError(err)) handleError(err, opts.format)
cliError(err instanceof Error ? err.message : 'invalid --kind value', opts.format, 1)
```

Untyped failures become `CLI_ERROR`. Typed failures keep their code.

### Discrepancies

**D-ERR-1 — residual generic rewrap path in `graph search`**

- Interpretation A (code wrong): `_global/error-handling-conventions` and merged `cli:entrypoint` require typed validation errors. A fallback `cliError(..., 'CLI_ERROR')` hides a more specific code if a helper throws a generic `Error`.
- Interpretation B (acceptable boundary): current `--kind` and context helpers throw typed errors, so the fallback is only for unexpected failures. `cliError` still emits structured stdout for json/toon. The change’s stated goal was to stop rewrapping typed errors; that path now preserves typed errors.

**D-ERR-2 — `CliErrorOptions` JSDoc is empty**

This is primarily an ESLint/JSDoc issue; error-handling JSDoc requirement applies to error **classes**, which `InvalidFormatError` and `SpecdCliError` satisfy.

### Test Coverage

- `handle-error.spec.ts`: `InvalidFormatError` structured JSON; process-level `--format json --format invalid` expects `INVALID_FORMAT` and exit 1.
- `graph-cli-context.spec.ts`: host-context construction failure with `--format json` emits structured stdout and does not open the provider.
- Formatter unit test still asserts `INVALID_FORMAT`.

### Missing Tests

- `--format toon` process-level invalid-format structured output (json path is covered).
- Assertion that `graph search --kind` invalid values keep `CLI_VALIDATION_ERROR` rather than `CLI_ERROR`.

### Spec Dependency Chain / change-spec consistency

- `cli:entrypoint` depends on this global spec. Merged entrypoint requires typed CLI errors and structured json/toon stdout. Implementation moved toward that contract.
- `cli:graph-cli-context` requires format-aware host-context failure reporting. Implementation matches.
- Change specs do not contradict the Specd Error Contract.

### Per-spec counts

- Requirements audited: 7
- Conformant: 6
- Discrepancies: 1 residual rewrap (plus JSDoc counted under eslint)
- Missing tests: 2

---

## 7. `default:_global/eslint`

### Requirements Summary

No `any`; named exports; explicit public return types; kebab-case filenames; JSDoc on all functions/classes/types/interfaces including internals, with `@param`, `@returns`, `@throws`; layer-boundary `no-restricted-imports`; tests exempt from JSDoc; lint before commit.

### Implementation Status with evidence

Change-touched production files use kebab-case, named exports, and explicit public return types. `formatFromArgv` has JSDoc with `@param` and `@returns`. `createLineIndex` / `LineIndex` methods have JSDoc. Application search code does not import infrastructure.

This audit did not run `pnpm lint`. Findings below are from source inspection.

### Discrepancies

**D-LINT-1 — empty JSDoc on `CliErrorOptions`**

- Evidence: `packages/cli/src/handle-error.ts` lines 12–15:

```ts
/**
 *
 */
interface CliErrorOptions {
```

- Interpretation A (code wrong): ESLint JSDoc rule requires a description on interfaces in source files.
- Interpretation B (pre-existing / not introduced): the empty block may predate this change; `handle-error.ts` itself is not in the working-tree production diff, while `index.ts` / tests around it are. If lint currently passes, the rule may not be enforced on this interface.

**D-LINT-2 — `as any` in `handle-error.spec.ts`**

Tests are exempt from JSDoc, not from `any`. See D-CONV-1.

### Test Coverage

ESLint is the enforcement mechanism. No change-specific lint test.

### Missing Tests

None beyond running lint in CI (`pnpm typecheck` / test do not replace lint; CI spec currently lists build, typecheck, test — lint is a pre-commit concern).

### Spec Dependency Chain / change-spec consistency

ESLint depends on conventions. Change specs do not relax JSDoc or `any`.

### Per-spec counts

- Requirements audited: 6
- Conformant: 4
- Discrepancies: 2
- Missing tests: 0

---

## 8. `default:_global/logging`

### Requirements Summary

Console-compatible logger (`log`/`info`/`debug`/`warn`/`error`); `log` aliases `info`; fatal/trace mapping; level semantics; production code SHOULD avoid direct `console` logging in favour of the logging abstraction.

### Implementation Status with evidence

- `handleError` uses `Logger.error` and `Logger.isLevelEnabled('debug')` for unexpected failures.
- Change-touched search/use-case/CLI files do not call `console.log/warn/error`.
- Pre-existing CLI `console.warn` remains in `cli-context.ts` / `load-config.ts`; those files are outside this change’s production diff.

### Discrepancies

None introduced by this change.

### Test Coverage

Handle-error tests cover debug-gated stack traces. No new logging API.

### Missing Tests

None for this change.

### Spec Dependency Chain / change-spec consistency

Change specs do not add logging requirements. No contradiction.

### Per-spec counts

- Requirements audited: 5
- Conformant: 5
- Discrepancies: 0
- Missing tests: 0

---

## 9. `default:_global/continuous-integration`

### Requirements Summary

Tracked `.github/workflows/ci.yml`; same job on macOS, Ubuntu, and Windows; matrix enforces cross-platform contract; runs on PRs and `main`; pnpm 10.6.5, Node 22, frozen lockfile; `pnpm build`, `typecheck`, `test` in that order; listed Vitest packages; no mcp/public-web tests; no changeset publish.

### Implementation Status with evidence

`.github/workflows/ci.yml` still matches the spec: three OS matrix, frozen install, build → typecheck → test. This change does not modify the workflow.

New tests are ordinary Vitest tests in `@specd/cli`, `@specd/code-graph`, `@specd/core`, and `@specd/sdk`, so they are inside the CI test set. Windows CI is the gate for D-XP-2 if a backslash `--file` path is used on Windows; current tests do not exercise that input.

This audit did not execute CI.

### Discrepancies

None in the workflow file. Cross-platform test gaps are reported under testing/cross-platform, not as a CI-spec violation.

### Test Coverage

CI spec is satisfied by the tracked workflow. Change tests will run when CI runs.

### Missing Tests

None required by the CI spec itself.

### Spec Dependency Chain / change-spec consistency

CI depends on testing and cross-platform. No change spec alters CI. If D-XP-1 or D-XP-2 is a real Windows failure, CI is the required gate and the runner must not be excluded.

### Per-spec counts

- Requirements audited: 6
- Conformant: 6
- Discrepancies: 0
- Missing tests: 0

---

## 10. `core:vcs-adapter-port`

### Requirements Summary

`VcsAdapter` abstract class with `cwd`; `rootDir`, `branch`, `isClean`, `ref`, `refAt`, `show`, `modifiedFiles`, `identity`, static `detect`; null fallback; public export; backend-neutral modified-file semantics.

### Implementation Status with evidence

This change does not modify the VCS port or adapters.

Graph bootstrap still uses the port through the SDK:

- `resolveGraphCliContext` imports `createVcsAdapter` from `@specd/sdk` and calls `rootDir()`.
- `createCodeGraphProvider` still wires `createVcsAdapter` into indexing composition.

Search itself does not call VCS. `cli:graph-cli-context` bootstrap still depends on a resolved VCS root.

### Discrepancies

None. The change neither weakens nor reimplements the port.

Observation: `graph-cli-context.spec.ts` mocks `createVcsAdapter` / `rootDir`. That is a consumer test, not a port-contract change.

### Test Coverage

Port contract tests are outside this change. Consumer bootstrap test exists.

### Missing Tests

None required by this change against the VCS port.

### Spec Dependency Chain / change-spec consistency

`core:config` depends on `core:vcs-adapter-port` because configuration bounding uses VCS. Merged `core:config` still uses VCS-root metadataPath derivation as a kernel responsibility. No change-spec contradiction.

CLI graph context imports the adapter factory from `@specd/sdk`, which matches architecture’s host import rule. The port spec’s “import from `@specd/core`” sentence is the core public API rule; hosts are separately required to use the SDK.

### Per-spec counts

- Requirements audited: 12
- Conformant / untouched: 12
- Discrepancies: 0
- Missing tests: 0

---

## 11. `core:spec-id-format`

### Requirements Summary

Canonical `workspace:capabilityPath`; bare-path shorthand normalized by core; unknown workspace rejection; parse rules; Windows device-name rejection; shared workspace/segment validators; syntax errors; single `parseSpecId`; use cases validate; adapters must not normalize spec IDs; patterns/schema references use dedicated parsers; persisted IDs fully qualified.

### Implementation Status with evidence

This change does not modify spec-ID parsing.

- CLI `graph search` does not call `parseSpecId`.
- Search results may include spec IDs as opaque strings from the graph (`specId` on spec hits). Display uses those values.
- `--file` / `filePattern` is a path glob, not a spec ID. Canonical graph paths such as `core:src/foo.ts` are workspace-prefixed file identities, not spec IDs.
- `core:config` still depends on this spec for workspace names and `parseSpecPattern`. Merged config keeps that dependency. This change’s config delta is the derived graph directory wording, not workspace-name rules.

### Discrepancies

None found. Path selectors containing `:` are graph identities; spec-id-format’s “colon separates workspace and capability path” rule is not applied to file selectors by this change, which matches existing graph path identity rather than spec IDs.

### Test Coverage

No new spec-ID tests. Existing search tests use graph file identities and spec IDs as fixtures.

### Missing Tests

None required by this change against spec-id-format.

### Spec Dependency Chain / change-spec consistency

`core:config` depends on `core:spec-id-format`. Merged config still requires workspace names and prefixes to follow that spec. `cli:graph-search` does not depend on spec-id-format. No contradiction.

### Per-spec counts

- Requirements audited: 14
- Conformant / untouched: 14
- Discrepancies: 0
- Missing tests: 0

---

## Batch summary

### Totals

| Spec                                         | Requirements audited | Conformant | Discrepancies | Missing tests |
| -------------------------------------------- | -------------------: | ---------: | ------------: | ------------: |
| `default:_global/architecture`               |                   16 |         16 |             0 |             0 |
| `default:_global/conventions`                |                   10 |          8 |             2 |             0 |
| `default:_global/cross-platform`             |                   11 |          8 |             2 |           1–2 |
| `default:_global/testing`                    |                    9 |          5 |             4 |             2 |
| `default:_global/docs`                       |                   12 |          9 |             3 |             0 |
| `default:_global/error-handling-conventions` |                    7 |          6 |             1 |             2 |
| `default:_global/eslint`                     |                    6 |          4 |             2 |             0 |
| `default:_global/logging`                    |                    5 |          5 |             0 |             0 |
| `default:_global/continuous-integration`     |                    6 |          6 |             0 |             0 |
| `core:vcs-adapter-port`                      |                   12 |         12 |             0 |             0 |
| `core:spec-id-format`                        |                   14 |         14 |             0 |             0 |
| **Batch**                                    |              **108** |     **93** |        **14** |       **5–6** |

Discrepancy count treats the lone-CR issue once per spec that states the rule (`cross-platform`, `testing`, and docs that restate the scoped exception).

### Highest-priority findings

1. **Lone CR vs `_global/cross-platform` (and `_global/testing`)** — Highest priority. Merged `cli:graph-search`, implementation, tests, and docs keep a lone CR inside the line and even suppress its column (`ab\rneedle` → line 1, column 2). The global spec still says disk text MUST be parsed so CRLF, lone CR, and LF are equivalent. Both interpretations are recorded above. The user decision explains current behaviour and does not retire the global requirement. Reviewers must either scope the global sentence or change the line model.

2. **Wildcard `--file` does not normalize `\` to `/`** — Cross-platform path comparison risk on the surface this change expanded. Exact selectors normalize; wildcards skip resolution and match the raw pattern. No test covers a backslash wildcard.

3. **Docs completeness on `docs/cli/graph.md`** — `--file` / `--snippet` / compact schema / lone CR are present. Search options still omit some flags that `cli-reference.md` lists, and the search intro omits documents. Compact `omitted` MAY-omit wording is uneven across the three docs.

4. **CLI error-path residuals** — Structured format errors and host-context failures are improved and tested. `graph search` still has a generic `cliError` fallback that would emit `CLI_ERROR` if a helper threw an untyped error.

5. **Lower-priority hygiene** — `as any` in `handle-error.spec.ts`; empty JSDoc on `CliErrorOptions`; POSIX mock paths in `graph-cli-context.spec.ts`; mixed test titles.

### Change-spec consistency snapshot

| Change spec                 | Global/dep consistency                                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli:graph-search`          | Matches implementation/docs for LF/CRLF and scoped lone CR. Conflicts with a literal `_global/cross-platform` lone-CR reading. Docs requirement largely met, with `graph.md` thinner than `cli-reference.md`. |
| `sdk:run-graph-search`      | Forwards `file`/`filePattern`. No global contradiction.                                                                                                                                                       |
| `code-graph:graph-store`    | `filePattern` on canonical path and `projectRelativePath` implemented and tested. Architecture layering preserved.                                                                                            |
| `core:config`               | `{configPath}/graph` and `{configPath}/tmp` match implementation, config tests, and docs. Still depends on VCS port and spec-id-format without contradiction.                                                 |
| `code-graph:composition`    | Storage root from `config.configPath`; wildcard `filePattern` matching implemented.                                                                                                                           |
| `code-graph:document-model` | Document `filePattern` implemented and tested.                                                                                                                                                                |
| `cli:graph-cli-context`     | `withProvider` now reports host-context failures through format-aware `handleError`.                                                                                                                          |
| `cli:entrypoint`            | Process-level format recovery and typed `INVALID_FORMAT` structured output implemented and tested.                                                                                                            |

This audit did not modify code or specs. It did not run the test suite or CI.
