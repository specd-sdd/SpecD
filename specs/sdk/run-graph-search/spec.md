# SDK Run Graph Search

## Purpose

Provides a host-agnostic SDK orchestration function `runGraphSearch` that combines `SdkHostContext` with code-graph search capabilities, returning structured search results with canonical paths projected onto `projectRelativePath` (relative to `projectRoot`). This allows CLI, MCP, and other tool hosts to query code graph symbols, files, specs, and documents without duplicating path projection and mapping logic.

## Requirements

### Requirement: runGraphSearch orchestration

`runGraphSearch(ctx: SdkHostContext, input: RunGraphSearchInput): Promise<RunGraphSearchResult>` SHALL:

1. Accept search parameters covering 100% of code-graph search options:
   - `query`: text or symbol search string.
   - `categories`: optional array of categories (`symbols`, `files`, `specs`, `documents`), defaulting to all when omitted.
   - `kinds`: optional array of symbol kinds.
   - `file` or `filePattern`: optional file path or pattern filter.
   - `exactFile`: optional boolean flag indicating if `filePattern` was pre-resolved to an exact file.
   - `workspace`: optional workspace filter.
   - `excludePaths`: optional array of path glob exclusions.
   - `excludeWorkspaces`: optional array of workspace exclusions.
   - `fileCategories`: optional array of file categories (`source`, `test`, `ignored`).
   - `includeTests`: optional boolean to include test category files.
   - `includeIgnored`: optional boolean to include ignored category files.
   - `limit`: optional maximum results per category (defaulting to 20).
   - `snippet` or `includeSnippet`: optional boolean requesting code snippet previews.
   - `includePreviewRange`: optional boolean requesting the preview line range on symbol hits (default `false`, independent of the snippet option).
   - `specContent`: optional boolean requesting full specification requirement markdown.
   - `provider`: optional pre-opened caller-owned `CodeGraphProvider`.
2. When `input.provider` is omitted, open a transient provider using `withOpenGraphProvider(ctx, ...)`. When provided, execute queries on the supplied open provider directly.
3. Forward all search options to `provider.search(...)`.
4. Project all canonical graph locations to `projectRelativePath` using the project's configuration (`ctx.kernel.project.getConfig.execute()`):
   - On symbol entries: include `projectRelativePath` on every declaration (`declaration.location.projectRelativePath`), symbol hit (`symbol.projectRelativePath`), and logical target / public binding surface (`projectRelativePath`).
   - On file entries: include `projectRelativePath` alongside canonical `path`, and omit `configRelativePath`.
   - On document entries: include `projectRelativePath` alongside canonical `path`, and omit `configRelativePath`.
   - On spec entries: retain `specId`, `path`, `title`, and `description`.
5. On symbol hits, include `snippet` only when a snippet was requested, and `startLine`/`endLine` only when a preview range was requested. Omitted fields MUST NOT be replaced by placeholders. Declaration locations, selection ranges, and the match ranges of file, spec, and document entries SHALL be returned regardless of these options.
6. Return a category-grouped `RunGraphSearchResult` containing `symbols`, `files`, `specs`, `documents`, and `omittedCounts`.

### Requirement: Elimination of legacy path properties

`RunGraphSearchResult` SHALL NOT expose `configRelativePath` or `displayPath`. All filesystem paths relative to the repository root SHALL be exposed strictly through `projectRelativePath`.

### Requirement: Pure path projection

The orchestration SHALL project canonical graph paths (`<workspace>:<relPath>`) to `projectRelativePath` using project and workspace configuration alone. Path projection SHALL NOT perform graph store reads or availability validation.

### Requirement: No presenter formatting

`runGraphSearch` SHALL return pure structured data. Terminal layout, ANSI styling, text table formatting, and CLI omission notices remain in host presenters.

### Requirement: Explicit symbol summary with declarationText

`runGraphSearch` SHALL project each symbol search hit through an explicit, flat, TOON-friendly symbol summary that adds `declarationText?: string` alongside the existing summary fields (`id`, `name`, `kind`, `filePath`, `projectRelativePath`, `line`, `column`, `endLine`, `endColumn`, `selectionRange`, `parentId`, and cleaned `comment`).

Other internal `SymbolNode` contract fields (`returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`) SHALL NOT be exposed on search hit summaries.

### Requirement: Universal selector projection

`runGraphSearch` SHALL project a deterministic, reusable `selector` string in `<projectRelativePath>:<kind>:<qualifiedIdentifier>` format onto every returned symbol group and symbol hit, where `<qualifiedIdentifier>` is `<Owner>.<member>` for member symbols and `<name>` for root symbols.

Selector projection SHALL be pure and derived from projected symbol metadata and configuration without extra graph store queries.

### Requirement: Cross-category secondary matches

When `input.categories` restricts search to a strict subset of the four categories (`symbols`, `files`, `specs`, `documents`), `runGraphSearch` SHALL also query the non-requested categories with a per-category cap of 5 and return non-empty secondary results under `otherMatches`.

Each `otherMatches` entry SHALL carry its category (`type`: `symbol` | `file` | `spec` | `document`), `projectRelativePath` (or `path`), primary `line`, and a concise `label` (such as symbol selector/name, matched text, or `specId`).

The `line` of a `symbol`, `file`, or `document` entry MUST be a line of the file named by its `path`. For a symbol entry, `path` and `line` SHALL come from the same declaration or hit. When a symbol is selected only through a public-binding surface that has no declaration or hit in that file, `path` SHALL be the surface path and `line` SHALL be `1`.

When `file` / `filePattern` is set, every `symbol`, `file`, and `document` entry of `otherMatches` SHALL satisfy it, using the Code Graph path-matching rule. The file filter does not apply to specs: `spec` entries SHALL be returned unfiltered, and `runGraphSearch` SHALL NOT reject a search of specs that carries a file filter.

`runGraphSearch` SHALL deduplicate `otherMatches` against primary results so that file matches falling on the exact `projectRelativePath` and declaration line of an already-returned primary symbol are omitted. Categories with zero remaining secondary matches SHALL be omitted.

When all four categories are requested (or `input.categories` is omitted), `otherMatches` SHALL NOT be populated.

### Requirement: Limit and truncation metadata

`RunGraphSearchResult` SHALL expose `meta` containing the effective `limit` applied per category and a `hasMore` boolean indicating whether at least one requested category hit the configured limit and may have additional matching results.

## Spec Dependencies

- [`sdk:host-context`](../host-context/spec.md) — host context for kernel and provider access
- [`sdk:with-open-graph-provider`](../with-open-graph-provider/spec.md) — provider lifecycle helper
- [`core:config`](../../../../specs/core/config/spec.md) — project configuration and workspace code roots
- [`code-graph:composition`](../../../../specs/code-graph/composition/spec.md) — code graph provider search capabilities
- [`code-graph:document-model`](../../../../specs/code-graph/document-model/spec.md) — document model representation
