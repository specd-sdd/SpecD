# Verification: SDK Run Graph Search

## Requirements

### Requirement: runGraphSearch orchestration

#### Scenario: Full graph search with transient provider

- **GIVEN** a query matching symbols and documents
- **WHEN** `runGraphSearch(ctx, { query: "kernel" })` is executed without a caller-provided provider
- **THEN** a transient provider is opened via `withOpenGraphProvider`
- **AND** `symbols`, `files`, `specs`, and `documents` results are returned
- **AND** the provider is cleanly closed after execution

#### Scenario: Graph search with caller-owned open provider

- **GIVEN** an open caller-provided `CodeGraphProvider`
- **WHEN** `runGraphSearch(ctx, { query: "kernel", provider })` is executed
- **THEN** search executes directly on the open provider
- **AND** the provider is not closed by the SDK

#### Scenario: Symbols expose projectRelativePath on declarations, hits, and logical targets

- **GIVEN** indexed symbols in a multi-workspace repository
- **WHEN** `runGraphSearch` returns matching symbols
- **THEN** every declaration location includes `projectRelativePath`
- **AND** every symbol hit includes `projectRelativePath`
- **AND** every logical target surface includes `projectRelativePath`

#### Scenario: Files and documents expose projectRelativePath

- **GIVEN** indexed source files and markdown documents
- **WHEN** `runGraphSearch` returns file and document matches
- **THEN** each entry exposes canonical `path` and `projectRelativePath`

#### Scenario: All search options forwarded to provider

- **GIVEN** a search request with `kinds`, `workspace`, `excludePaths`, `excludeWorkspaces`, `fileCategories`, `includeTests`, `includeIgnored`, `limit`, and `exactFile`
- **WHEN** `runGraphSearch(ctx, input)` is executed
- **THEN** all options are forwarded to `provider.search(...)` without loss or alteration

#### Scenario: Aliases file/filePattern and snippet/includeSnippet behave identically

- **GIVEN** requests using either `file` or `filePattern`, and `snippet` or `includeSnippet`
- **WHEN** `runGraphSearch` is invoked with either spelling
- **THEN** both spellings map to the same `filePattern` and `includeSnippet` values on the underlying search request

#### Scenario: Preview range is independent from snippet

- **WHEN** `runGraphSearch` runs with `includePreviewRange: true` and no snippet option
- **THEN** symbol hits carry `startLine` and `endLine` but no `snippet`

#### Scenario: Unrequested preview fields are absent

- **WHEN** `runGraphSearch` runs without snippet or preview range options
- **THEN** symbol hits have no `snippet`, `startLine`, or `endLine` keys
- **AND** declaration locations and selection ranges are present
- **AND** spec and document entries keep `startLine` and `endLine`

### Requirement: Elimination of legacy path properties

#### Scenario: configRelativePath is not present

- **WHEN** `runGraphSearch` returns results for files or documents
- **THEN** neither file nor document results contain `configRelativePath`

#### Scenario: displayPath is not present

- **WHEN** `runGraphSearch` returns results
- **THEN** result objects do not contain `displayPath`

### Requirement: Pure path projection

#### Scenario: Path projection does not invoke provider or store reads

- **WHEN** canonical paths are projected to `projectRelativePath`
- **THEN** projection uses project and workspace configuration without graph store reads

### Requirement: No presenter formatting

#### Scenario: Pure structured data returned

- **WHEN** `runGraphSearch` completes
- **THEN** the returned object contains structured data arrays and counts
- **AND** contains no ANSI escape codes, terminal formatting, or CLI presentation strings

### Requirement: Explicit symbol summary with declarationText

#### Scenario: Search hit exposes flat declarationText without leaking other contract fields

- **GIVEN** a stored symbol with `declarationText`, `returnTypeText`, `throwsText`, and `returnPrincipalLogicalId`
- **WHEN** `runGraphSearch` returns a hit for that symbol
- **THEN** the projected hit includes `declarationText` and cleaned `comment`
- **AND** `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, and `returnPrincipalRequiresUnwrap` are absent from the projected hit

### Requirement: Universal selector projection

#### Scenario: Root and member symbols receive deterministic universal selectors

- **GIVEN** a search result containing a root function `runGraphImpact` in `packages/sdk/src/orchestration/run-graph-impact.ts` and a method `read` owned by class `Reader` in `packages/core/src/service.ts`
- **WHEN** `runGraphSearch` projects the results
- **THEN** the root symbol exposes selector `packages/sdk/src/orchestration/run-graph-impact.ts:function:runGraphImpact`
- **AND** the member symbol exposes selector `packages/core/src/service.ts:method:Reader.read`
- **AND** no additional graph store queries are issued during selector projection

### Requirement: Cross-category secondary matches

#### Scenario: Filtered --symbols search returns up to 5 deduplicated matches per non-requested category

- **GIVEN** a search with `categories: ['symbols']` where `files` has 12 matches (including 1 on the exact declaration line of a returned symbol), `specs` has 3 matches, and `documents` has 0 matches
- **WHEN** `runGraphSearch` executes
- **THEN** `otherMatches` includes at most 5 `file` entries and 3 `spec` entries
- **AND** the file match on the already-returned symbol declaration line is excluded
- **AND** no `document` entries are emitted

#### Scenario: Unfiltered search does not populate otherMatches

- **WHEN** `runGraphSearch` executes with `categories` omitted or containing all four categories
- **THEN** `otherMatches` is omitted or undefined

#### Scenario: otherMatches path and line describe one file

- **GIVEN** a symbol selected through a barrel surface and declared in another file
- **WHEN** it appears in `otherMatches`
- **THEN** `line` is a line of the file named by `path`
- **AND** it is `1` when that file holds no declaration or hit

#### Scenario: otherMatches honour the file filter

- **WHEN** `file` is set and secondary matches exist inside and outside it
- **THEN** every `symbol`, `file`, and `document` entry path satisfies the selector
- **AND** `spec` entries are returned unfiltered

### Requirement: Limit and truncation metadata

#### Scenario: Result exposes effective limit and hasMore flag

- **GIVEN** a search executed with `limit: 3` where a requested category has more than 3 matching entries
- **WHEN** `runGraphSearch` returns
- **THEN** `meta.limit` equals `3` and `meta.hasMore` is `true`
