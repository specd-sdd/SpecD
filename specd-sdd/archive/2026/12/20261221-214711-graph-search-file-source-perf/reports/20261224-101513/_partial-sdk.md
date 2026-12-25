# Partial audit: SDK specs (change `graph-search-file-source-perf`)

- Mode: change
- Auditor scope: `sdk:run-graph-search` (change spec-preview), depth-1 `sdk:host-context`, `sdk:with-open-graph-provider`, `sdk:composition`
- Dependency context: `core:config`, `code-graph:composition`, `code-graph:document-model`
- Globals: architecture, conventions, cross-platform, testing, docs, error-handling-conventions
- Graph: treated as current; no reindex
- CLI: `node packages/cli/dist/index.js`
- Change spec fetch: `changes spec-preview graph-search-file-source-perf sdk:run-graph-search --format text` → **no-op delta** on both `spec.md` and `verify.md` (originals shown)
- Neither spec nor code is treated as automatically correct. Each discrepancy lists both interpretations.
- Independent re-verify targets: `--file` / `filePattern` `otherMatches` path filtering; barrel-surface `projectRelativePath`; `normalizeFileSelectorPath` SDK barrel export; `storageRoot` docs.

---

# Spec: sdk:run-graph-search

## Requirements Summary

1. **runGraphSearch orchestration** — `runGraphSearch(ctx, input)` accepts the full Code Graph search option set (`query`, `categories`, `kinds`, `file`/`filePattern`, `exactFile`, `workspace`, `excludePaths`, `excludeWorkspaces`, `fileCategories`, `includeTests`, `includeIgnored`, `limit` default 20, `snippet`/`includeSnippet`, `specContent`, optional caller-owned `provider`). Opens a transient provider via `withOpenGraphProvider` when `provider` is omitted; otherwise searches the supplied open provider. Forwards options to `provider.search(...)`. Projects canonical locations to `projectRelativePath` using `ctx.kernel.project.getConfig.execute()`. Returns category-grouped `symbols`, `files`, `specs`, `documents`, and `omittedCounts`.
2. **Elimination of legacy path properties** — result must not expose `configRelativePath` or `displayPath`; repository-relative filesystem paths go through `projectRelativePath`.
3. **Pure path projection** — projection uses project/workspace configuration only; no graph store reads or availability validation.
4. **No presenter formatting** — structured data only; no ANSI, tables, or CLI omission notices.
5. **Explicit symbol summary with declarationText** — flat TOON-friendly hit summary including `declarationText?` and cleaned `comment`; must not leak `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`.
6. **Universal selector projection** — deterministic `selector` in `<projectRelativePath>:<kind>:<qualifiedIdentifier>` on every symbol group and hit; pure, no extra store queries.
7. **Cross-category secondary matches** — when `categories` is a strict subset of the four categories, query the others with cap 5 and return non-empty `otherMatches`. Each entry has `type`, `projectRelativePath` (or `path`), primary `line`, and `label`. Deduplicate file matches that fall on an already-returned primary symbol’s exact `projectRelativePath` and declaration line. Omit empty categories. Do not populate `otherMatches` when all four categories are requested or `categories` is omitted.
8. **Limit and truncation metadata** — `meta.limit` is the effective per-category limit; `meta.hasMore` is true when at least one requested category hit that limit.

Verify scenarios cover transient vs caller-owned provider, path projection, option forwarding, alias mapping, legacy-path absence, pure projection, structured data, declarationText, selectors, filtered `otherMatches` (including declaration-line dedup), unfiltered `otherMatches` omission, and `meta`.

## Implementation Status

**partial** — core orchestration, projection, selectors, secondary search, and metadata are implemented in `packages/sdk/src/orchestration/run-graph-search.ts`. Several spec clauses are only partly matched, and SDK docs/tests lag the `--file` / barrel-surface behaviour.

Evidence:

- Entry: `runGraphSearch` at `packages/sdk/src/orchestration/run-graph-search.ts:335`. Graph search locates it as `packages/sdk/src/orchestration/run-graph-search.ts:function:runGraphSearch`. Direct caller: `packages/cli/src/commands/graph/search.ts`.
- Config: `const config = ctx.kernel.project.getConfig.execute()` (line 339), matching `sdk:host-context`.
- Categories: omitted or empty array → all four (`lines 344–347`). Spec says “defaulting to all when omitted”; empty-array handling is extra.
- Aliases: `filePattern ?? file`, `includeSnippet ?? snippet ?? false` (lines 349–350).
- Forwarding: `provider.search(searchInput)` includes query, categories, limit, includeSnippet, and optional kinds/filePattern/exactFile/workspace/excludePaths/excludeWorkspaces/fileCategories/includeTests/includeIgnored (lines 353–371). `specContent` is **not** forwarded; `SearchCodeGraphInput` has no `specContent` field (`packages/code-graph/src/application/use-cases/search-code-graph.ts:65–80`). SDK gates `content` after the fact (lines 521–523).
- Transient provider: omitted `input.provider` → `withOpenGraphProvider(ctx, executeWithProvider)` (lines 728–732). Caller-owned provider is searched directly and not closed by this function (lines 728–729). Tests assert open/close counts.
- Symbol projection: hits get `projectRelativePath` from stored value or `toProjectRelativePath`; declarations likewise; logical-target and public-binding surfaces are projected with `toProjectRelativePath(config, surface)` (lines 434–485). Types `ProjectedLogicalTarget` and `ProjectedPublicBinding` both declare `projectRelativePath` (lines 78–98) and are exported from `packages/sdk/src/index.ts`.
- File/document projection: copies canonical `path` and stored `projectRelativePath`; does not copy `configRelativePath` (lines 496–535). `ProjectedSourceFileResult` / `ProjectedDocumentResult` have no `configRelativePath` or `displayPath`.
- Spec entries retain `specId`, `path`, `title`, `description` plus score/range/snippet and optional `content`.
- Legacy names: no `configRelativePath` or `displayPath` assigned on search results. `toGraphDisplayPath` remains a barrel alias of `toProjectRelativePath` (`project-relative-path.ts:81`) but is not placed on search result objects.
- Pure projection: `runGraphSearch` calls `provider.search` only (primary + optional secondary). Path helpers are `toProjectRelativePath` / stored `projectRelativePath`. No `getFile` / `getDocument` during projection.
- No presenter formatting: returns arrays, `omittedCounts`, `meta`, optional `otherMatches`.
- Symbol hit summary is an explicit object (lines 386–404), not a spread of `SymbolNode`. Contract fields listed in the spec are omitted. `declarationText` and `comment` are copied when present. Comment is not additionally cleaned in SDK (`normalizeDeclarationText` exists on the barrel but is unused here).
- Selectors: `formatUniversalSelector` on group and hit (lines 377–430, `graph-selector.ts`). Group selector uses first declaration / logical-target / first hit path, **not** a matching public-binding barrel surface.
- `otherMatches`: remaining categories searched with `limit: 5`, `includeSnippet: false`, and the same `searchInput` including `filePattern` (lines 548–554). Cap 5. File matches on shown symbol `projectRelativePath:line` are skipped (lines 556–623). Empty collected list leaves `otherMatches` undefined (lines 712–714). All-four / omitted categories skip secondary search (`remainingCategories.length > 0`).
- **Independent re-verify: `--file` otherMatches path filtering**
  - Secondary request keeps `filePattern` (spread of `searchInput`). Test: `keeps filePattern on the secondary otherMatches search request`.
  - SDK **re-filters** file rows against canonical `path` or `projectRelativePath` (lines 610–617, 648–655).
  - SDK **re-filters** document rows the same way (lines 693–700). Test: barrel `--file` omits non-matching documents.
  - SDK **re-selects** symbol `otherMatches` location so a barrel `--file` keep can surface the matching public-binding path (lines 259–326, 576). Test: barrel `--file` symbol path is `packages/core/src/index.ts`.
  - Spec `otherMatches` rows are **not** re-filtered by `filePattern` (lines 675–686). Code Graph composition applies `filePattern` to symbols, source files, and documents, not specs.
  - There is **no** SDK test that a non-matching **file** row returned by a stubbed secondary search is dropped.
- **Independent re-verify: barrel surface `projectRelativePath`**
  - Primary results: `logicalTarget.projectRelativePath` and `publicBindings[].projectRelativePath` are projected from canonical `surface`. Test `projects canonical paths to projectRelativePath...` expects `publicBindings[0].projectRelativePath === 'packages/core/src/index.ts'` while the declaration path is `packages/core/src/auth.ts`.
  - `otherMatches` symbol entries use `path` (not a field named `projectRelativePath`). For a barrel `--file` keep, that `path` is the matching barrel surface.
  - Primary **group/hit selectors** still use declaration/hit `projectRelativePath`, so a barrel-only keep can return selector `packages/core/src/change.ts:class:Change` while `publicBindings[0].projectRelativePath` is the barrel. Spec requires `projectRelativePath` on the logical-target / public-binding surface; it does not require the selector path to switch to the barrel.
- `meta`: `limit` is `input.limit ?? 20`. `hasMore` is true if any **returned** category array length `>= effectiveLimit` **or** any file has `omittedMatches > 0` (lines 537–542). Spec text: “at least one **requested** category hit the configured limit”.

## Discrepancies

### D1. `specContent` is applied in the SDK, not forwarded to `provider.search`

- **Spec interpretation:** requirement 1 lists `specContent` among search parameters covering 100% of code-graph search options, and requirement 3 says forward **all** search options to `provider.search(...)`.
- **Code interpretation:** `SearchCodeGraphInput` has no `specContent`. Unified search always calls `store.searchSpecs`. SQLite `searchSpecs` selects ranking/snippet columns and hydrates `SpecNode` (including stored content as part of the node). SDK then includes `content` only when `input.specContent` is true.
- **Possible spec drift:** `specContent` is an SDK presentation/lazy-load flag, not a Code Graph search option. Global conventions also say collection/search returns metadata and content is fetched on demand — SDK gating matches that better than always emitting content.
- **Possible implementation bug:** if “forward all search options” is read literally, `specContent` is dropped at the provider boundary. Hosts that expected Code Graph to omit spec bodies unless requested would still pay for content load inside the store.

### D2. `otherMatches` entries expose `path`, not `projectRelativePath`

- **Spec interpretation (cross-category):** each entry SHALL carry `projectRelativePath` **(or `path`)**. Implementation `SearchOtherMatch.path` satisfies the parenthetical.
- **Spec interpretation (legacy-path elimination):** “All filesystem paths relative to the repository root SHALL be exposed strictly through `projectRelativePath`.” File/document `otherMatches.path` values are repository-relative (`item.file.projectRelativePath` / `item.document.projectRelativePath`). Spec matches use `item.spec.path`, which is typically specs-root relative (`specs/core/auth/spec.md` in fixtures), not a `projectRelativePath` field.
- **Code interpretation:** one `path` field is reused for all four secondary types; CLI compact views consume `path`.
- **Possible spec drift:** the otherMatches clause explicitly allows `path`.
- **Possible implementation bug:** elimination clause is stricter than the otherMatches clause; hosts cannot read `otherMatches[].projectRelativePath`.

### D3. `hasMore` uses returned array lengths and file `omittedMatches`, not “requested category hit the limit”

- **Spec interpretation:** `hasMore` means at least one **requested** category hit the configured limit and may have more matches.
- **Code interpretation:** lengths are of the **projected returned** arrays (unrequested categories are empty). Extra true when `files.some(f => f.omittedMatches > 0)` even if fewer than `limit` files were returned. Secondary `otherMatches` truncation does not set `hasMore`.
- **Possible spec drift:** omitted in-file matches are a real truncation signal the spec did not name.
- **Possible implementation bug:** a requested files category that returned 3 files with `limit: 20` but `omittedMatches > 0` reports `hasMore: true`, which the verify scenario (`limit: 3` and more than 3 entries) does not describe. Conversely, Code Graph may cap internally while returning exactly `limit` rows — length check still works.

### D4. Empty `categories: []` is treated as “all categories”

- **Spec interpretation:** categories default to all **when omitted**.
- **Code interpretation:** `input.categories !== undefined && input.categories.length > 0` else all four.
- **Possible spec drift:** empty list is a reasonable “no filter” alias.
- **Possible implementation bug:** an explicit empty list should search nothing / error, and must not populate primary results for all categories.

### D5. Primary selectors stay on the declaration path when the match is a barrel surface

- **Spec interpretation:** every logical-target / public-binding surface includes `projectRelativePath`; selectors are `<projectRelativePath>:<kind>:<qualifiedIdentifier>` derived from projected symbol metadata.
- **Code interpretation:** surfaces get barrel `projectRelativePath`; group/hit selectors use first declaration or hit path. `otherMatches` barrel `--file` handling **does** switch the secondary symbol `path` to the matching binding surface.
- **Possible spec drift:** selector identity follows the declaration file, which is stable for edit/navigation; barrel path is an export surface, not the declaration.
- **Possible implementation bug:** a host filtering `--file packages/core/src/index.ts` can receive a primary selector pointing at `change.ts`, which does not match the selector the user used to keep the hit.

### D6. SDK `otherMatches` filePattern filter is a second pass; spec-category secondary rows skip it

- **Spec interpretation (`sdk:run-graph-search`):** secondary matches come from non-requested categories; the spec does not restate `filePattern` filtering, but input includes `file`/`filePattern`, and options are forwarded.
- **Spec interpretation (`code-graph:composition` / `document-model`):** `filePattern` applies to symbols, source files, and documents (canonical path or `projectRelativePath`).
- **Code interpretation:** SDK re-filters files, documents, and symbol locations if the provider returns extras. Specs are appended without a path check. Tests stub the provider, so they prove SDK filtering for symbols/documents, not that a misbehaving provider’s file rows are dropped.
- **Possible spec drift:** relying on Code Graph is enough if the provider honours `filePattern`; SDK re-filter is defence in depth.
- **Possible implementation bug:** without the SDK file-row test, a regression that removes the file re-filter would only show up if Code Graph also leaked paths.

### D7. File/document projection trusts stored `projectRelativePath` with no config fallback

- **Spec interpretation:** project **all** canonical graph locations to `projectRelativePath` using project configuration.
- **Code interpretation:** files/documents copy `item.file.projectRelativePath` / `item.document.projectRelativePath`. Symbols fall back to `toProjectRelativePath` when the stored value is missing/empty. `FileNode` / `DocumentNode` require `projectRelativePath`; `createFileNode` defaults it to `path` if omitted.
- **Possible spec drift:** denormalized store field is the intended source (ADR-0028/0031); configuration projection is the fallback for canonical identities.
- **Possible implementation bug:** a stale/empty stored file path would be returned as-is, unlike symbol hits.

### D8. Comment cleaning is specified but SDK copies `comment` through

- **Spec interpretation:** hit summary includes “cleaned `comment`”.
- **Code interpretation:** `...(h.symbol.comment !== undefined ? { comment: h.symbol.comment } : {})`. Cleaning, if any, is assumed to have happened in Code Graph / indexing.
- **Possible spec drift:** “cleaned” describes the stored comment contract.
- **Possible implementation bug:** SDK should run the same cleaner used elsewhere (`normalizeDeclarationText` is a different field).

### D9. `docs/sdk/index.md` search example does not match `RunGraphSearchResult`

- **Spec interpretation (`_global/docs`):** SDK docs must document orchestration helpers; listing/summary shape changes must update in-repo docs in the same change.
- **Docs:** `searchResult.hits[0].projectRelativePath === 'packages/core/src/bootstrap.ts'` (`docs/sdk/index.md:248`). Actual shape is `searchResult.symbols[n].hits[n].symbol.projectRelativePath`. Docs mention `runGraphSearch` and `projectRelativePath` but not `otherMatches`, `meta`, selectors, or `--file` secondary filtering.
- **Possible spec drift:** the table row is a short pointer; CLI docs own `--file`.
- **Possible docs bug:** the example would mislead an SDK host.

### D10. Change deltas declare SDK spec/verify no-ops while CLI owns line-ending/snippet contract

- **Delta:** `spec.md.delta.yaml` / `verify.md.delta.yaml` are `op: no-op`; source line-ending ranges and snippets are specified on `cli:graph-search`. SDK test `forwards file match range, text, kind, token, and snippet unchanged` still asserts SDK pass-through of `range`/`snippet`.
- **Possible spec drift:** SDK remains a transparent projector; CLI owns observable range arithmetic.
- **Possible gap:** if Code Graph range semantics changed in this performance change, SDK verify scenarios were not updated even though SDK tests now lock pass-through.

## Test Coverage

File: `packages/sdk/test/orchestration/run-graph-search.spec.ts`. Mocks implement the full `CodeGraphProvider` via `satisfies` (testing: typed port mocks). Config fixture is a complete `SpecdConfig`.

| Requirement / scenario                                                                         | Coverage                                                                                    |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Transient provider open/close                                                                  | `opens and closes transient provider when provider is not passed`                           |
| Caller-owned provider not closed                                                               | `does not close caller-owned open provider`                                                 |
| `projectRelativePath` on declarations, hits, logical target, public bindings, files, documents | `projects canonical paths to projectRelativePath across symbols, files, and documents`      |
| Option forwarding including `exactFile`                                                        | `forwards all search options and aliases to provider.search`                                |
| `file`/`snippet` aliases                                                                       | `maps aliases file/filePattern and snippet/includeSnippet identically`                      |
| Snippet retention                                                                              | `retains snippet in results when includeSnippet: true`                                      |
| File match pass-through                                                                        | `forwards file match range, text, kind, token, and snippet unchanged`                       |
| `configRelativePath` absent on files/documents                                                 | asserted in projection and match pass-through tests                                         |
| declarationText without leaked contract fields                                                 | `exposes flat declarationText without leaking other contract fields`                        |
| Selectors + meta.hasMore                                                                       | `projects universal selectors and meta on search results`; member `qualifiedName` selectors |
| otherMatches cap, declaration-line dedup, empty documents omitted                              | `populates deduplicated cross-category otherMatches...`                                     |
| otherMatches omitted when all four categories requested                                        | `projects member symbol qualifiedName selectors and omits otherMatches...`                  |
| filePattern kept on secondary search                                                           | `keeps filePattern on the secondary otherMatches search request`                            |
| Barrel `--file` symbol otherMatches path                                                       | `given a barrel --file keep, when otherMatches symbols are projected...`                    |
| Barrel `--file` document otherMatches path                                                     | `given a barrel --file keep, when otherMatches documents are projected...`                  |
| Barrel surface `projectRelativePath` on primary public binding                                 | projection test expects `packages/core/src/index.ts`                                        |

Related unit tests: `packages/sdk/test/orchestration/graph-selector.spec.ts` (selector format, Windows separators); `packages/sdk/test/orchestration/project-relative-path.spec.ts` (canonical → project-relative, `root:`, backslash normalize). Barrel runtime export of `runGraphSearch`: `packages/sdk/test/barrel.spec.ts`.

## Missing Tests

- `displayPath` absence on search results (hotspots/impact tests assert this; search tests do not).
- Pure projection does not call store/provider reads beyond `search` (could spy that `getFile` is unused).
- No ANSI / presenter strings in the result (implicit if tests only inspect data).
- Default `limit` 20 when omitted.
- `specContent: true` includes `content`; omitted/false leaves `content` absent.
- `otherMatches` **file** rows dropped when stubbed secondary files fall outside `filePattern`.
- Primary selector path when the only `--file` match is a barrel surface.
- Empty `categories: []` behaviour.
- `hasMore` true solely because `omittedMatches > 0`.
- `hasMore` false when every requested category is under the limit.
- Categories omitted vs explicit all-four both skip `otherMatches` (only explicit all-four is tested).
- Fallback `toProjectRelativePath` when a symbol/declaration lacks stored `projectRelativePath`.
- Spec `otherMatches` `path` vs repository-relative identity.
- Most test titles do not follow `_global/testing` `given/when/then` (exceptions: the two barrel `--file` tests).

## Spec Dependency Chain / global consistency

- **sdk:host-context:** search reads config via kernel; provider factory unused when caller supplies `provider`. Consistent.
- **sdk:with-open-graph-provider:** transient path uses the helper; caller-owned path skips it. Consistent with “caller-owned open provider”.
- **sdk:composition:** `runGraphSearch` and projected result types are on the root barrel. Composition spec’s orchestration export list still names only `buildProjectStatusSnapshot` and `runIndexProjectGraph` (see composition discrepancies).
- **core:config:** projection uses `projectRoot` and workspace `codeRoot`. Fixture `configPath: '/repo/.specd/config'` matches merged configPath = config directory. Search itself does not open storage.
- **code-graph:composition:** SDK forwards unified `search` options and does not merge lower-level searches. `filePattern` barrel matching for symbols is implemented in Code Graph (`search-code-graph.ts` binding/surface checks); SDK `otherMatches` repeats path matching for secondary rows.
- **code-graph:document-model:** documents expose `path` + `projectRelativePath`; SDK preserves both and omits `configRelativePath`. Document `filePattern` is honoured in Code Graph and again in SDK `otherMatches`.
- **architecture:** SDK orchestration imports composition helpers and `@specd/code-graph` types; no infrastructure adapters. Delivery host CLI calls SDK.
- **conventions:** named exports, explicit return type on `runGraphSearch`. Layer `index.ts` barrels exist under the >50-module exception question (SDK has fewer modules; pre-existing).
- **cross-platform:** selector and filePattern matching normalize `\` to `/` (logical identifiers). `toProjectRelativePath` uses `node:path`. `matchesSearchFilePattern` builds a regex from the pattern; `*` → `.*` is intentional globbing, not filesystem `join`.
- **testing:** search tests use a full provider mock. Fixture absolute paths are POSIX-like (`/repo`) but are config strings, not `os.tmpdir()` filesystem asserts.
- **docs:** SDK guide example shape is stale (D9). Isolated-worker `storageRoot` is a docs issue under composition, not this orchestration function.
- **error-handling:** `runGraphSearch` does not define SDK error types; provider/search errors propagate. No `process.exit`.

## Summary counts

- Requirements: 8
- Implemented (full or substantial): 6
- Partial: 2 (`runGraphSearch orchestration` — specContent forwarding / file-document projection source; `Cross-category secondary matches` — path field name, spec-category filePattern, selector vs barrel)
- Discrepancies: 10
- Missing-test themes: 13
- Verify scenarios fully evidenced by SDK tests: 10 / 16 (gaps: displayPath, pure projection, presenter strings, specContent, default limit, omitted-categories otherMatches)

---

# Spec: sdk:host-context

## Requirements Summary

1. **SdkHostContext shape** — readonly `{ kernel, createGraphProvider }`. No duplicate `SpecdConfig`. Config reads via `kernel.project.getConfig.execute()`. Factory is synchronous and returns a fresh provider each call.
2. **createSdkContext** — await `createKernel(config, options?.kernel)`; `createGraphProvider` closes over the same `config` and optional `options?.graph`. `SdkContextOptions` is SDK-owned.
3. **openSpecdHost** — reject mixed `configPath`+`startDir`; load via `createDefaultConfigLoader` (forced / discovery `startDir` / `process.cwd()`); await `createSdkContext`; return `{ config, configFilePath, ...ctx }`; warnings stay on `config.warnings`. Optional `allowBootstrapFallback` (default false) may synthesize graph config from VCS root; must not fall back for explicit `configPath`; must keep the normal error when no VCS root exists.
4. **Config mutation boundary** — bootstrap does not write config; writers stay on `createConfigWriter()`.

## Implementation Status

**implemented** for the SDK host-context module, with one error-contract caveat.

Evidence (`packages/sdk/src/composition/host-context.ts`):

- `SdkHostContext` is `{ kernel, createGraphProvider }` (lines 20–25). No `config` field.
- `createSdkContext` awaits `createKernel` and closes `createGraphProvider` over the same `config` and `options?.graph` (lines 76–85).
- `openSpecdHost` rejects mixed inputs before loader creation (lines 101–103), maps forced/discovery modes (106–112), loads config + `resolvePath` (115–116), returns warnings on `config` (131–135).
- Fallback only when `configPath` is absent, `allowBootstrapFallback === true`, and error is `ConfigNotFoundError`; then `createVcsAdapter(startDir)` + `createBootstrapGraphConfig` (117–128). Explicit `configPath` rethrows.
- No write APIs on the context.
- `runGraphSearch` uses `ctx.kernel.project.getConfig.execute()` as required.
- Provider storage for a host created this way: `createCodeGraphProvider(config)` uses `config.configPath` (`create-code-graph-provider.ts:49`), matching merged `core:config` `{configPath}/graph` after SQLite joins `graph/`.

## Discrepancies

### D1. Mixed bootstrap inputs throw generic `Error`

- **Spec interpretation:** `openSpecdHost` SHALL reject mixed `configPath` and `startDir`. Spec does not require `SpecdError`.
- **Code interpretation:** `throw new Error('openSpecdHost accepts either configPath or startDir, but never both')`.
- **Global interpretation (`error-handling-conventions` / conventions):** expected validation failures in packages that depend on core SHOULD extend `SpecdError`; generic `Error` is reserved for system errors / unexpected bugs.
- **Possible spec drift:** programmer-facing bootstrap misuse stays untyped.
- **Possible implementation bug:** CLI `handleError` treats non-`SpecdError` as a system error if a host forwards mixed inputs.

### D2. `createSdkContext` return / `openSpecdHost` discovery test uses POSIX `/tmp/...` strings

- **Testing/cross-platform interpretation:** tests that touch filesystem paths must not hardcode `/tmp`. These tests mock the loader and never touch disk; the strings are stand-in config paths.
- **Possible spec drift:** mocked path strings are not filesystem fixtures.
- **Possible test bug:** `/tmp/project` still encodes a POSIX layout if a future change starts resolving those paths with host `path` APIs.

## Test Coverage

`packages/sdk/test/composition/host-context.spec.ts`:

- Same config to kernel and provider factory; graph options forwarded; new provider each call.
- Discovery from cwd; warnings preserved; no top-level warnings; options forwarded through `openSpecdHost`.
- Forced `configPath`; explicit `startDir`; mixed inputs rejected before loader.
- Fallback enabled synthesizes config and still forwards graph options.

Not explicitly asserted: context has no top-level `config`; `createSdkContext` must be awaited (tests do await); no write methods on the type; explicit `configPath` + `allowBootstrapFallback: true` never falls back; missing VCS root preserves the normal error.

## Missing Tests

- Scenario: context exposes kernel and provider factory only / no top-level `config`.
- Scenario: explicit configuration never falls back.
- Scenario: fallback with no VCS root preserves the discovery error.
- Host context has no `initProject` / `addPlugin` / `removePlugin`.
- Test names are not `given/when/then`.

## Spec Dependency Chain / global consistency

- Depends on `sdk:composition`, `core:kernel`, `core:composition`, `code-graph:composition`. Factory uses `createCodeGraphProvider(config, options?.graph)` as composition requires.
- Merged `core:config` `configPath` is the config directory; host-created providers store the graph under that root. Consistent with this change’s storage-path correction.
- `runGraphSearch` dependency on kernel config is satisfied.
- Architecture: composition layer wiring, manual DI, no IoC.
- Docs: `docs/sdk/index.md` documents `openSpecdHost` / `createSdkContext`, mixed-input rule, and warnings-on-config.

## Summary counts

- Requirements: 4
- Implemented: 4 (D1 is contract strictness, not missing behaviour)
- Discrepancies: 2
- Missing-test themes: 5
- Verify scenarios with a direct test: 10 / 13

---

# Spec: sdk:with-open-graph-provider

## Requirements Summary

1. **Signature** — create provider, optional `beforeOpen`, parameterless `open()`, run `fn`, close, `afterClose`. Optional `recoverOpenFailure(error, provider)`: after initial open failure, close first, then callback; `true` retries `open()` exactly once; `false` preserves the original error.
2. **Error propagation** — `fn` throw still closes without masking; initial open failure closes before recovery; recovery/retry failure is terminal; `afterClose` still runs; never implicit retry, never swallow, never `process.exit()`.
3. **No process exit**.
4. **Optional hooks** — `beforeOpen` after create / before open; `afterClose` after close attempt on success, `fn` throw, or open failure after `beforeOpen`.

## Implementation Status

**implemented**.

Evidence (`packages/sdk/src/composition/with-open-graph-provider.ts`):

- Creates provider via `ctx.createGraphProvider()`, `beforeOpen`, `open()`, `fn`, close, `afterClose`.
- Recovery path closes before callback, retries open once, does not re-enter recovery.
- `fn` errors call `close(true)` so close failures do not mask the callback error.
- No `process.exit`.
- `runGraphSearch` uses the helper with no recovery callback (normal read path). Indexing recovery lives in `runIndexProjectGraph`, outside this spec’s search orchestration.

## Discrepancies

None material for this change. Search does not pass `recoverOpenFailure`; that is allowed (optional). Spec does not require search to repair stores.

## Test Coverage

`packages/sdk/test/composition/with-open-graph-provider.spec.ts` covers open/close ordering, afterClose success/failure, close-fail masking, beforeOpen, open-fail cleanup with/without beforeOpen, recover+retry once, declined recovery, recovery throw, retry-open fail, and no `process.exit`.

`runGraphSearch` tests cover the helper indirectly: transient search opens and closes once.

## Missing Tests

- Spec scenario titles vs `given/when/then` naming.
- No dedicated test that `runGraphSearch` without `provider` goes through this helper rather than calling `createGraphProvider` itself (open/close counts are the proxy).

## Spec Dependency Chain / global consistency

- Depends on `sdk:host-context` and `code-graph:composition` (`open()` parameterless). Implementation matches.
- Search change did not alter helper lifecycle.
- Architecture: SDK helper, no CLI `process.exit`.
- Error handling: helper rethrows original errors; close failures wrapped only when not suppressing.

## Summary counts

- Requirements: 4
- Implemented: 4
- Discrepancies: 0
- Missing-test themes: 2
- Verify scenarios covered: 9 / 9 (behaviourally)

---

# Spec: sdk:composition

## Requirements Summary

1. **Package identity** — `packages/sdk`, runtime deps only `@specd/core` and `@specd/code-graph`.
2. **Layer structure** — `composition/`, `orchestration/`, `presentation/`, `shared/`, narrow `domain/`; no infrastructure; `shared/` has no public subpath; `exports["."]` publishes dist from `src/index.ts`.
3. **Public barrel** — explicit exports; no `export * from '@specd/core'`; composition, selected orchestration, presentation, curated core/code-graph re-exports, version constants. Must not restore removed metadata mutation APIs.
4. **Host-adapter re-exports** — isolated worker contracts, health/index/hotspot/impact types, `normalizeFileSelectorPath` and `createBootstrapGraphConfig`, fingerprint helpers. No raw lock/IPC. Hosts import from `@specd/sdk`.
5. **Import policy** — CLI/MCP depend on SDK only.
6. **SDK_VERSION** matches package.json.
7. **Implementation review orchestration** exported.

## Implementation Status

**partial** relative to the written export list vs the actual barrel; **implemented** for the change-critical `normalizeFileSelectorPath` re-export and search orchestration export.

Evidence:

- `packages/sdk/package.json`: deps `@specd/code-graph`, `@specd/core`; exports `.`, `./ports`, `./extensions` → dist.
- Source tree matches allowed layers; `domain/` only has `InvalidProviderLifecycleError`.
- `src/index.ts` exports `runGraphSearch` and projected search types including `ProjectedLogicalTarget` / `ProjectedPublicBinding` (with `projectRelativePath`).
- **Independent re-verify: `normalizeFileSelectorPath` barrel export**
  - Required by `sdk:composition` host-adapter list.
  - Present in `packages/sdk/src/index.ts:91`.
  - Present in built `packages/sdk/dist/index.d.ts` (export list includes `normalizeFileSelectorPath`).
  - Defined in code-graph `resolve-graph-selector.ts:457`.
  - **Not** asserted in `packages/sdk/test/barrel.spec.ts` (no `normalizeFileSelectorPath` in SDK tests at all).
  - CLI does not import the symbol (grep found no CLI usage); composition still requires the re-export for hosts.
- `src/index.ts` uses `export * from './core-reexports.js'` (curated list), not `export * from '@specd/core'`.
- CLI `packages/cli/package.json` runtime platform dep is `@specd/sdk` (plus guide/plugins). MCP depends on `@specd/sdk`. Plugin-manager depends on `@specd/core` only.

## Discrepancies

### D1. Composition spec orchestration export list omits `runGraphSearch` (and other graph orchestrations)

- **Spec interpretation:** public barrel SHALL export SDK orchestration `buildProjectStatusSnapshot`, `runIndexProjectGraph`, and their types. Later host-adapter list does not name `runGraphSearch`.
- **Code interpretation:** barrel exports `runGraphSearch`, `runGraphHotspots`, `runGraphWhy`, `runGraphImpact`, path helpers, and result types. `barrel.spec.ts` asserts `runGraphSearch`.
- **Possible spec drift:** composition spec was not updated as graph orchestrations were added; sibling specs (`sdk:run-graph-search`) own those APIs.
- **Possible implementation bug:** none for availability; the written composition contract is incomplete, so a future barrel trim could drop search while still matching the composition spec text.

### D2. `normalizeFileSelectorPath` is exported but untested at the SDK barrel

- **Spec interpretation:** `src/index.ts` SHALL re-export `normalizeFileSelectorPath`. Verify scenarios for host adapters check worker/health symbols, not this helper by name.
- **Code interpretation:** source and dist export it.
- **Possible spec drift:** verify.md lags the requirement sentence.
- **Possible implementation bug:** a silent barrel regression would not fail current SDK tests.

### D3. Barrel surface types with `projectRelativePath` are exported; barrel tests do not type-check them

- **Spec interpretation (`sdk:run-graph-search` + composition):** hosts consume projected search types from `@specd/sdk`.
- **Code interpretation:** `ProjectedLogicalTarget` / `ProjectedPublicBinding` with `projectRelativePath` are in `src/index.ts` and `dist/index.d.ts`.
- **Possible spec drift:** composition verify does not require a publish-shaped import of search projection types (unlike worker contracts).
- **Possible gap:** host TypeScript consumers are covered by dist presence, not by an SDK compile fixture.

### D4. Docs re-export list omits `normalizeFileSelectorPath`

- **Docs interpretation (`_global/docs`):** SDK docs are the host entry; public surface should stay aligned.
- **Docs:** `docs/sdk/index.md` re-export paragraph lists orchestration and worker symbols, not `normalizeFileSelectorPath`.
- **Possible spec drift:** docs summarize, they do not inventory every re-export.
- **Possible docs bug:** hosts following composition’s “import from SDK” rule cannot find the helper in the SDK guide.

### D5. `storageRoot` example in SDK docs is relative; worker requires an absolute path

- **Independent re-verify: storageRoot docs**
  - `docs/sdk/index.md:290`: `storageRoot: '.specd/config'`.
  - Isolated worker: `normalizeAbsolutePath(input.storageRoot, 'storageRoot')` (`supervisor.ts:115`) — relative values fail the contract.
  - Code Graph factory: storage root is `config.configPath` (`create-code-graph-provider.ts:49`).
  - Merged `core:config`: `configPath` is the config **directory** (e.g. `<specdPath>/config`); graph DB lives at `{configPath}/graph` (`sqlite-graph-database.ts:432`).
  - CLI index: `storageRoot: context.config.configPath` (`index-graph.ts:277`) — absolute resolved config directory.
  - `docs/code-graph/services.md:68` correctly shows `'/absolute/path/to/.specd/config'`.
- **Spec interpretation:** SDK docs must document host orchestration; isolated worker is listed as an SDK re-export. `core:config` says graph persistence is `{configPath}/graph`, while the worker input named `storageRoot` is the store’s storage path, which the factory sets to `configPath` (directory), not `{configPath}/graph`.
- **Possible spec drift:** `storageRoot` means the config/storage directory; SQLite appends `graph/`. Docs shorthand `.specd/config` names the right directory but not an absolute path.
- **Possible docs bug:** copying the SDK example into a host call fails absolute-path validation. Naming `storageRoot: '.specd/config'` can also be misread as the sqlite directory `{configPath}/graph`.

## Test Coverage

- `package-boundary.spec.ts`: SDK depends only on core and code-graph.
- `barrel.spec.ts`: version, bootstrap/orchestration including `runGraphSearch`, core re-exports, host-adapter subset, isolated worker, no lock internals, dist compile of worker consumer, no `export * from '@specd/core'`, ports/extensions, no infrastructure class.
- Gaps: `normalizeFileSelectorPath`, `createBootstrapGraphConfig`, fingerprint helpers, search projection types, CLI/MCP import-policy scenarios live partly in other packages.

## Missing Tests

- `typeof sdk.normalizeFileSelectorPath === 'function'` (and preferably dist declaration).
- Publish-shaped import of `ProjectedLogicalTarget.projectRelativePath` / `RunGraphSearchResult`.
- Composition verify scenarios for CLI/plugin dependency policy are specified on composition but implemented as package.json inspection outside this SDK test file (CLI package.json was inspected in this audit).

## Spec Dependency Chain / global consistency

- Depends on architecture, core/code-graph composition, CLI host-context, SDK presentation/review, isolated worker.
- Change spec `sdk:run-graph-search` assumes hosts call SDK search; composition barrel does export it even though composition’s own list is stale (D1).
- `code-graph:composition` exports `normalizeFileSelectorPath`; SDK re-export matches host-adapter requirement.
- Architecture: curated SDK barrel, hosts must not dual-depend. CLI/MCP comply.
- Docs: SDK is the integrator entry; storageRoot example disagrees with worker absolute-path rule and with code-graph package docs (D5).

## Summary counts

- Requirements: 7
- Implemented: 6
- Partial: 1 (public barrel / host-adapter documentation and tests vs actual surface)
- Discrepancies: 5
- Missing-test themes: 3
- Independent re-verify: barrel **does** export `normalizeFileSelectorPath`; tests/docs do not lock it. `storageRoot` docs example is relative `.specd/config`.

---

# Spec: core:config (dependency context)

## Requirements Summary (change-relevant)

Merged preview (`changes spec-preview ... core:config`) includes **Requirement: Config path and derived directories**: optional `specdPath` (default `.specd`); resolved `specdPath` and `configPath` (config directory, e.g. `<specdPath>/config`); derived `{configPath}/graph`, `{configPath}/tmp`, `{configPath}/tmp/change-locks`. Loader verifies those directories exist.

Workspaces expose `codeRoot`, used by SDK path projection. `root` is reserved and cannot be declared as a workspace name.

## Implementation Status

**consistent with SDK search/host usage** for this batch’s questions.

- SDK projection uses `config.projectRoot` and `workspace.codeRoot` (`project-relative-path.ts`).
- Graph provider storage path is `config.configPath`; SQLite uses `join(storagePath, 'graph')`.
- Bootstrap graph config sets `configPath` to `<projectRoot>/.specd/config`.
- Search fixture config uses `configPath: '/repo/.specd/config'`.

## Discrepancies

### D1. Isolated-worker `storageRoot` vs `{configPath}/graph`

- **Config spec:** graph persistence root is `{configPath}/graph`.
- **Composition/code:** `createCodeGraphProvider(SpecdConfig)` passes `config.configPath` as `storagePath`; SQLite then creates `graph/` under it. CLI passes `config.configPath` as worker `storageRoot`.
- **Possible spec drift:** “storage root” in worker APIs means the config directory that owns graph persistence, not the sqlite folder.
- **Possible docs/implementation confusion:** SDK docs `storageRoot: '.specd/config'` matches the factory storage path, not `{configPath}/graph`.

No SDK search bug found that writes or reads `{specdPath}/graph`.

## Test Coverage

SDK search tests do not load real config. Host-context tests mock config. Config-path behaviour is owned by core tests (out of this batch’s implementation scope).

## Missing Tests

- SDK-level test that `toProjectRelativePath` / search projection uses workspace `codeRoot` from a `GetConfig` result shaped like resolved `core:config` (search tests do this with a fixture).

## Spec Dependency Chain / global consistency

- `sdk:run-graph-search` lists `core:config` as a dependency for workspace code roots. Implementation matches.
- Change delta moved graph persistence from `{specdPath}/graph` to `{configPath}/graph`. SDK host + provider factory follow `configPath`.

## Summary counts

- Context requirements examined: 2 (configPath/derived dirs; workspace codeRoot)
- SDK consistency: yes, with storageRoot naming caveat
- Discrepancies: 1 (naming/docs, not search projection)

---

# Spec: code-graph:composition (dependency context)

## Requirements Summary (change-relevant)

- `createCodeGraphProvider(SpecdConfig)` derives storage from `config.configPath`.
- Unified `provider.search` accepts categories and shared filters including `filePattern` for symbols, source files, and documents; wildcard matches canonical path or `projectRelativePath`.
- Curated barrel exports `normalizeFileSelectorPath` and unified search types.
- Hosts must not merge lower-level searches.

## Implementation Status

**SDK consumes this surface as specified** for search orchestration.

- `runGraphSearch` calls only `provider.search`.
- `filePattern` is forwarded on primary and secondary searches.
- Code Graph symbol filtering considers declaration/hit paths **and** public-binding surfaces, including surface `projectRelativePath` loaded from the store (`search-code-graph.ts:370–415`, `560–584`). That store read is inside Code Graph search, not SDK projection.
- File search re-checks candidate `path` and `projectRelativePath` against `filePattern` (lines 484–488).
- Document search filters the same way (lines 227–233).
- SDK barrel re-exports `normalizeFileSelectorPath` from `@specd/code-graph`.

## Discrepancies

### D1. SDK secondary `otherMatches` re-applies `filePattern` after provider.search

- **Composition interpretation:** unified search owns filePattern filtering; adapters must not reimplement search merging.
- **SDK interpretation:** re-filtering secondary rows is a projection guard, not a second search merge.
- **Possible spec drift:** defence in depth is allowed.
- **Possible composition bug:** if Code Graph leaked non-matching files, SDK currently hides that for files/documents/symbols.

### D2. SDK path projection must stay store-free while Code Graph filePattern matching may read surfaces

- **sdk:run-graph-search:** projection SHALL NOT perform graph store reads.
- **code-graph:composition:** wildcard filePattern may need `projectRelativePath` for surfaces; implementation loads files by path during search.
- These are compatible if store reads stay inside `provider.search` and SDK projection uses returned fields + config. Current `runGraphSearch` does that.

## Test Coverage

SDK tests stub `provider.search`, so they do not prove Code Graph filePattern behaviour. That belongs to code-graph tests (other batch). SDK tests prove forwarding and some post-filters.

## Missing Tests

- Integration-style SDK test with a real provider is out of unit-test scope; a contract test that secondary search receives `filePattern` exists.

## Spec Dependency Chain / global consistency

- Search change performance work is largely in Code Graph; SDK spec delta is no-op because SDK forwards results.
- Document-model filePattern rules align with composition’s unified search clause.

## Summary counts

- Context requirements examined: 4
- SDK consistency: yes
- Discrepancies: 2 (boundary notes, not SDK orchestration failure)

---

# Spec: code-graph:document-model (dependency context)

## Requirements Summary (change-relevant)

`DocumentNode` includes `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`. Documents are a search category. Unified search with `filePattern` returns only documents whose canonical `path` or `projectRelativePath` matches; wildcards are case-insensitive.

## Implementation Status

**SDK projection matches the document identity fields.**

- `ProjectedDocumentResult`: `workspace`, canonical `path`, `projectRelativePath`, score, range, optional snippet. No `configRelativePath`.
- `otherMatches` documents use `projectRelativePath` as `path` and as `label`.
- SDK re-filters secondary documents by `filePattern` against canonical and project-relative paths.

## Discrepancies

### D1. Document `otherMatches.label` is the path, not matched text

- **run-graph-search spec:** label is “such as symbol selector/name, matched text, or specId”.
- **Code:** document secondary label is `item.document.projectRelativePath`.
- **Possible spec drift:** path is a concise label.
- **Possible implementation bug:** hosts cannot show the document match snippet/text in `otherMatches`.

No contradiction with DocumentNode required properties.

## Test Coverage

SDK projection test checks document `projectRelativePath`. Barrel `--file` otherMatches test checks document path filtering.

## Missing Tests

- Document `otherMatches` label/content.
- `root:` document projection through `runGraphSearch` (path helper tests cover `root:` separately).

## Spec Dependency Chain / global consistency

- Document-model depends on `core:config` for graph path configuration; SDK uses stored `projectRelativePath` produced under that configuration.
- Search category + filePattern align with composition.

## Summary counts

- Context requirements examined: 2
- SDK consistency: yes
- Discrepancies: 1 (otherMatches label)
- Missing-test themes: 2

---

# Spec: default:\_global/architecture

## Requirements Summary

Hexagonal layers for business-logic packages; SDK is the host facade; curated public barrels; CLI/MCP depend on SDK; no circular workspace deps; delivery adapters contain no business logic.

## Implementation Status

SDK search orchestration sits in `packages/sdk/src/orchestration/`, imports composition helpers and public code-graph/core types, and is invoked by CLI. SDK package deps are core + code-graph. No infrastructure directory.

## Discrepancies

None introduced by this change’s SDK search path. Pre-existing: SDK is not a domain/application/infrastructure package; architecture currently names core as the business-logic package and SDK as host facade — consistent.

## Test Coverage

Package-boundary and barrel tests.

## Missing Tests

None specific to architecture beyond composition barrel gaps already listed.

## Spec Dependency Chain / global consistency

Change spec keeps presenter formatting out of SDK — matches adapter-vs-orchestration split.

## Summary counts

- Consistency: yes
- Discrepancies: 0

---

# Spec: default:\_global/conventions

## Requirements Summary

Strict TS, ESM, named exports, kebab-case files, no `any`, explicit return types on public functions, SpecdError for user-facing errors, immutability, lazy content loading.

## Implementation Status

- `runGraphSearch` is a named export with explicit `Promise<RunGraphSearchResult>`.
- Search input/result types use `readonly`.
- `specContent` gating matches lazy content loading.
- Files are kebab-case; tests live under `test/`.

## Discrepancies

### D1. Layer-level `index.ts` barrels

- **Conventions:** no `index.ts` except package root, except layer barrels in packages with more than 50 internal modules.
- **Code:** `packages/sdk/src` has ~25 files and layer barrels (`composition/index.ts`, `orchestration/index.ts`, `presentation/index.ts`, `domain/errors/index.ts`).
- Pre-existing; not introduced by this search change.

### D2. `openSpecdHost` generic `Error` — see host-context D1 and error-handling.

## Test Coverage

Not applicable beyond lint/typecheck (not re-run in this read-only audit).

## Missing Tests

None beyond convention enforcement in CI.

## Spec Dependency Chain / global consistency

Search result types are interfaces with readonly fields. Comment/content handling: content is opt-in.

## Summary counts

- Discrepancies: 2 (1 pre-existing barrel rule, 1 error type)

---

# Spec: default:\_global/cross-platform

## Requirements Summary

Portable paths via `node:path`; logical identifiers stored/compared with forward slashes; no hardcoded separators when building filesystem paths; Windows-valid behaviour.

## Implementation Status

- `toProjectRelativePath` uses `join` / `relative` and normalizes to `/`.
- `splitWorkspaceIdentity` ignores Windows drive letters.
- Selectors and SDK `filePattern` matching replace `\` with `/` before compare (logical identifiers).
- Isolated worker normalizes `storageRoot` with an absolute-path helper.

## Discrepancies

### D1. SDK docs `storageRoot: '.specd/config'` is a relative logical path

- Worker requires absolute `storageRoot`. Relative example is not portable as a copy-paste host snippet (cwd-dependent). See composition D5.

### D2. `matchesSearchFilePattern` uses `replaceAll('\\', '/')` rather than `node:path`

- **Cross-platform interpretation:** filesystem path building must use `node:path`; logical identifiers must be `/`-normalized.
- **Code interpretation:** these strings are graph/search identifiers, not OS paths being opened.
- **Possible spec drift:** identifier normalization is the right rule.
- **Possible bug:** unusual UNC/drive patterns may not match host `path` semantics; `splitWorkspaceIdentity` already special-cases drive letters for canonical identities.

## Test Coverage

`graph-selector.spec.ts` normalizes backslashes. `project-relative-path.spec.ts` has a backslash case using `C:/repo` host-style strings, not `path.win32`.

## Missing Tests

- Search `filePattern` matching with Windows separators on `otherMatches` paths.
- `path.win32` exercise for projection while on POSIX (testing spec).

## Spec Dependency Chain / global consistency

Change verify no-op says line-ending ranges are CLI-owned; SDK still forwards `range` objects unchanged.

## Summary counts

- Discrepancies: 2
- Missing-test themes: 2

---

# Spec: default:\_global/testing

## Requirements Summary

Vitest; tests under `test/` mirroring `src/`; typed full port mocks; POSIX+Windows; `given/when/then` names; no snapshots.

## Implementation Status

- `run-graph-search.spec.ts` mirrors `src/orchestration/run-graph-search.ts`.
- Provider mock implements every `CodeGraphProvider` method (`satisfies`).
- Kernel mock throws on unused members; `getConfig` is real `GetConfig`.
- No snapshots.

## Discrepancies

### D1. Test naming

Most search/host tests use prose titles, not `given/when/then`. Two newer barrel `--file` tests follow the pattern.

### D2. Other SDK orchestration tests still use `as unknown as CodeGraphProvider`

Search tests comply; impact/hotspots/why/index tests in the same package do not. Out of the change spec’s direct file, but same package testing rule.

### D3. Hardcoded POSIX fixture roots

`/repo`, `/tmp/project` appear as config strings in mocked tests.

## Test Coverage

See per-spec sections. Search suite is the strongest in this batch.

## Missing Tests

See `sdk:run-graph-search` missing tests; barrel `normalizeFileSelectorPath`; host-context fallback-never-on-configPath.

## Spec Dependency Chain / global consistency

Cross-platform testing rules apply to selector/path tests; Windows separator coverage exists for selectors, not for search `otherMatches`.

## Summary counts

- Discrepancies: 3
- Search mock quality: compliant

---

# Spec: default:\_global/docs

## Requirements Summary

`docs/sdk/` is the host integrator entry; document bootstrap and orchestration; examples import `@specd/sdk`; JSDoc on symbols; docs stay aligned when public listing/summary shapes change.

## Implementation Status

- `docs/sdk/index.md` documents SDK-only host imports, bootstrap, `withOpenGraphProvider`, orchestration table including `runGraphSearch`, CLI mapping `graph search` → `runGraphSearch`.
- `runGraphSearch` and projected types have JSDoc; some interface fields have one-liners; `runGraphSearch` JSDoc has `@param`/`@returns` and no `@throws`.
- Frontmatter present on `docs/sdk/index.md`.

## Discrepancies

### D1. Search example uses non-existent `searchResult.hits`

See run-graph-search D9.

### D2. `storageRoot` example is relative and disagrees with code-graph docs

See composition D5. `_global/docs` requires SDK docs to stay aligned with the public surface; isolated worker is documented on the SDK page.

### D3. Re-export inventory omits `normalizeFileSelectorPath`

See composition D4.

### D4. JSDoc `@throws` missing on `runGraphSearch`

Conventions/docs ask for `@throws` per error type. Search mostly propagates provider errors; none are declared.

## Test Coverage

No docs tests in SDK package.

## Missing Tests

Docs alignment is review-only.

## Spec Dependency Chain / global consistency

Change improved search path identity; SDK guide still shows the old mental model (`hits[0].projectRelativePath`) and does not describe `otherMatches` / `--file` secondary filtering that the implementation now performs.

## Summary counts

- Discrepancies: 4

---

# Spec: default:\_global/error-handling-conventions

## Requirements Summary

User-facing errors extend Error, carry `specd: true` and `code`, actionable messages. Packages depending on core extend `SpecdError`. Generic Error allowed for system/unexpected failures. Domain logic must not use generic Error for expected validation failures.

## Implementation Status

- SDK domain error `InvalidProviderLifecycleError` extends `SpecdError` with code `INVALID_PROVIDER_LIFECYCLE` (indexing, not search).
- `withOpenGraphProvider` propagates provider errors; no `process.exit`.
- `runGraphSearch` does not wrap search failures.
- `openSpecdHost` mixed-input rejection is generic `Error`.

## Discrepancies

### D1. Mixed bootstrap validation uses generic `Error`

See host-context D1.

Search path itself does not add new error types.

## Test Coverage

Host-context test expects the generic message. withOpenGraphProvider tests preserve callback errors.

## Missing Tests

None for search-specific errors.

## Spec Dependency Chain / global consistency

CLI graph search maps failures through CLI handlers; SDK search returning structured results avoids presenter errors.

## Summary counts

- Discrepancies: 1

---

# Independent re-verify (requested)

## `--file` otherMatches path filtering

| Check                                                                                     | Result                                            |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Secondary `provider.search` receives `filePattern`                                        | Yes (`run-graph-search.ts:549–554`; test present) |
| File secondary rows re-checked against canonical + `projectRelativePath`                  | Yes (lines 610–617, 648–655)                      |
| Document secondary rows re-checked                                                        | Yes (lines 693–700; test present)                 |
| Symbol secondary location prefers a path matching the selector, including barrel surfaces | Yes (lines 259–326; test present)                 |
| Spec secondary rows re-checked                                                            | No                                                |
| Test that non-matching **file** otherMatches are dropped                                  | **Missing**                                       |

Interpretation: implementation currently filters files/documents/symbols in `otherMatches` when `file`/`filePattern` is set. Spec text for otherMatches does not spell out this filter; composition/document-model do require `filePattern` on those categories at the provider. Both “SDK extra filter” and “provider already filtered” can be true; the missing file-row test is the residual risk.

## Barrel surface `projectRelativePath`

| Check                                           | Result                                          |
| ----------------------------------------------- | ----------------------------------------------- |
| `ProjectedLogicalTarget.projectRelativePath`    | Present; projected from `logicalTarget.surface` |
| `ProjectedPublicBinding.projectRelativePath`    | Present; projected from `binding.surface`       |
| Exported on SDK barrel / dist d.ts              | Yes                                             |
| Unit test primary public binding barrel path    | Yes (`packages/core/src/index.ts`)              |
| `otherMatches` barrel `--file` uses barrel path | Yes                                             |
| Primary selector uses barrel path               | **No** — declaration/hit path                   |

## `normalizeFileSelectorPath` SDK barrel export (`sdk:composition`)

| Check                          | Result        |
| ------------------------------ | ------------- |
| Spec requires re-export        | Yes           |
| `packages/sdk/src/index.ts`    | Yes (line 91) |
| `packages/sdk/dist/index.d.ts` | Yes           |
| `barrel.spec.ts` assertion     | **No**        |
| `docs/sdk/index.md` mention    | **No**        |

## `storageRoot` docs

| Source                        | Value                                           |
| ----------------------------- | ----------------------------------------------- |
| `docs/sdk/index.md`           | `storageRoot: '.specd/config'` (relative)       |
| `docs/code-graph/services.md` | `'/absolute/path/to/.specd/config'`             |
| Worker                        | absolute path required                          |
| Factory / CLI                 | `config.configPath` (absolute config directory) |
| `core:config`                 | graph files at `{configPath}/graph`             |

Interpretation: SDK docs name the same directory the factory uses (`configPath` ≈ `.specd/config`) but omit the absolute-path requirement and can be confused with `{configPath}/graph`.

---

# Batch summary

| Spec                                  | Status      | Discrepancies | Notes                                                                                                             |
| ------------------------------------- | ----------- | ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `sdk:run-graph-search`                | partial     | 10            | Orchestration works; specContent forwarding, otherMatches `path`, hasMore, barrel selectors, docs example         |
| `sdk:host-context`                    | implemented | 2             | Generic Error on mixed bootstrap; some verify scenarios untested                                                  |
| `sdk:with-open-graph-provider`        | implemented | 0             | Search uses helper correctly                                                                                      |
| `sdk:composition`                     | partial     | 5             | `normalizeFileSelectorPath` exported but untested/undocumented; orchestration export list stale; storageRoot docs |
| `core:config` (context)               | consistent  | 1             | storageRoot vs `{configPath}/graph` naming                                                                        |
| `code-graph:composition` (context)    | consistent  | 2             | SDK re-filter vs provider-owned filePattern                                                                       |
| `code-graph:document-model` (context) | consistent  | 1             | otherMatches document label                                                                                       |
| `_global/architecture`                | consistent  | 0             |                                                                                                                   |
| `_global/conventions`                 | mostly      | 2             | pre-existing layer barrels; generic Error                                                                         |
| `_global/cross-platform`              | mostly      | 2             | storageRoot docs; identifier slash normalize                                                                      |
| `_global/testing`                     | mostly      | 3             | naming; other SDK mocks; POSIX fixture strings                                                                    |
| `_global/docs`                        | partial     | 4             | search example, storageRoot, missing re-export, JSDoc throws                                                      |
| `_global/error-handling-conventions`  | mostly      | 1             | openSpecdHost generic Error                                                                                       |

**Change-spec delta:** SDK `spec.md` / `verify.md` are no-ops. Implementation still carries `--file` otherMatches filtering and barrel `projectRelativePath` behaviour that the unchanged SDK spec only partly describes.

**Highest-signal follow-ups for the parent report:**

1. Add SDK test that secondary **file** otherMatches outside `filePattern` are dropped.
2. Assert `normalizeFileSelectorPath` on the SDK barrel.
3. Fix `docs/sdk/index.md` search result shape and `storageRoot` absolute-path example.
4. Decide spec vs code on `otherMatches.path` vs `projectRelativePath`, `specContent` forwarding, and whether primary selectors should use barrel surfaces.
5. Align `sdk:composition` export list with the actual graph orchestration barrel.

**Counts (assigned SDK specs only: run-graph-search, host-context, with-open-graph-provider, composition):**

- Specs: 4
- Requirements: 23
- Discrepancies: 19
- Implemented specs: 2
- Partial specs: 2

**Counts (including dependency context + globals in this file):**

- Specs/sections: 13
- Discrepancies: 33
