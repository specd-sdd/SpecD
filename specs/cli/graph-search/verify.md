# Verification: Graph Search

## Requirements

### Requirement: Command signature

#### Scenario: Search both categories by default

- **WHEN** `specd graph search "hook execution"` is run
- **THEN** both symbol and spec results are returned

#### Scenario: Search symbols only

- **WHEN** `specd graph search "transition" --symbols` is run
- **THEN** only symbol results are returned
- **AND** no spec results are shown

#### Scenario: Search specs only

- **WHEN** `specd graph search "workspace" --specs` is run
- **THEN** only spec results are returned
- **AND** no symbol results are shown

#### Scenario: Custom limit

- **WHEN** `specd graph search "hook" --limit 3` is run
- **THEN** at most 3 symbols and 3 specs are returned

#### Scenario: Explicit config path bypasses discovery

- **GIVEN** the current directory would autodiscover a different `specd.yaml`
- **WHEN** `specd graph search "kernel" --config /tmp/other/specd.yaml` is run
- **THEN** the command uses `/tmp/other/specd.yaml` directly

#### Scenario: Explicit path enters bootstrap mode

- **GIVEN** a `specd.yaml` exists under the current repository
- **WHEN** `specd graph search "kernel" --path /tmp/repo` is run
- **THEN** config discovery is ignored
- **AND** the command searches a synthetic single workspace `default` rooted at `/tmp/repo`

#### Scenario: Search supports document filter

- **WHEN** `specd graph search "ADR" --documents` is run
- **THEN** the command successfully executes
- **AND** it passes the document category filter to the graph provider

#### Scenario: Snippet flag enables preview emission

- **WHEN** `specd graph search "hook" --snippet` is run
- **THEN** the command includes snippet previews in its output
- **AND** omitting `--snippet` keeps previews out of the rendered payload by default

#### Scenario: Identity-oriented partial query still prefers the intended result

- **GIVEN** a spec with canonical identity `default:_global/architecture`
- **AND** other specs contain the word `architecture` more times in their body content
- **WHEN** `specd graph search "architecture" --specs` is run
- **THEN** the identity-oriented target ranks ahead of results whose match is body-content frequency only

#### Scenario: Files category is distinct from file-path filter

- **WHEN** `graph search "needle" --files --file "src/*.ts"` is run
- **THEN** only indexed source-content results matching the path filter are requested
- **AND** `--files` is not interpreted as a path filter

#### Scenario: Default request includes four categories

- **WHEN** no category flag is supplied
- **THEN** symbols, files, specs, and documents are selected in one request

#### Scenario: CLI delegates one unified request

- **GIVEN** several category flags, filters, a limit, and snippet preference
- **WHEN** the command executes
- **THEN** the CLI sends all inputs in exactly one Code Graph search call
- **AND** it does not pre-limit or combine category responses

#### Scenario: Exact file selector accepts every supported path form

- **GIVEN** one indexed source file that declares a searchable symbol
- **WHEN** `--file` receives its canonical workspace path, config-relative path, or absolute path
- **THEN** each form selects the same one file for source-content results
- **AND** each form keeps a symbol group only when a declaration path, hit path, or public-binding surface matches that file
- **AND** a wildcard selector retains pattern semantics

### Requirement: Search behaviour

#### Scenario: Results ranked by relevance

- **GIVEN** specs `hook-execution-model` (contains `hook execution` many times) and `architecture` (contains `hook` once)
- **WHEN** `specd graph search "hook execution"` is run
- **THEN** `hook-execution-model` appears before `architecture`
- **AND** the higher-ranked result has the stronger relevance score

#### Scenario: Search matches symbol comments

- **GIVEN** a symbol with comment containing `executing the workflow hook`
- **WHEN** `specd graph search "execution"` is run
- **THEN** the symbol may be returned by the active backend's search implementation

#### Scenario: Multi-word query matches across fields

- **GIVEN** a spec with title `Workspace Integration` and content containing `import resolution`
- **WHEN** `specd graph search "workspace import"` is run
- **THEN** the spec is returned

#### Scenario: No results

- **WHEN** `specd graph search "qqqqzzzzxxxx9999uniquetoken"` is run
- **THEN** compact text output includes `No results found for "qqqqzzzzxxxx9999uniquetoken".`
- **AND** compact text MAY also include the compact exclusion notice when files were omitted

#### Scenario: Missing config falls back to bootstrap mode

- **GIVEN** no `specd.yaml` is found by autodiscovery
- **WHEN** `specd graph search "kernel"` is run inside a repository
- **THEN** the command searches in bootstrap mode against the resolved VCS root as workspace `default`

#### Scenario: Multiple kinds are passed through to the query layer

- **WHEN** `specd graph search "transition" --kind class,method,function` is run
- **THEN** the command trims and validates all three kind tokens
- **AND** the provider receives the full kind list rather than only the last token

#### Scenario: Invalid kind token fails before query execution

- **WHEN** `specd graph search "transition" --kind method,unknownKind"` is run
- **THEN** the command exits with code 1
- **AND** the search query is not executed

#### Scenario: Search surfaces provider busy after open

- **GIVEN** the provider reports `GRAPH_BUSY` while serving the search request
- **WHEN** `specd graph search "kernel"` is run
- **THEN** the command exits with code 3 through the standard infrastructure error path
- **AND** it does not query a host-managed pre-open lock state

#### Scenario: Search delegates document queries to the provider

- **WHEN** `specd graph search "Change" --documents` is run
- **THEN** the command delegates to unified `CodeGraphProvider.search`
- **AND** it does not implement document ranking or matching logic in the CLI

#### Scenario: Symbol hit from comment still uses code snippet preview

- **GIVEN** a symbol is returned because its attached comment matches the query
- **WHEN** `specd graph search` renders the symbol result
- **THEN** the preview is derived from source-file content around the symbol location
- **AND** the preview is not limited to a truncated comment excerpt

#### Scenario: Spec preview comes from body content when body content drives the hit

- **GIVEN** a spec result matches because of text in spec body content rather than only in the description
- **WHEN** `specd graph search` renders the spec result
- **THEN** the preview is derived from matched spec body content
- **AND** the preview is not forced to the description field

#### Scenario: Document preview is centered on the best textual match

- **GIVEN** a document contains the best match far from the start of the file
- **WHEN** `specd graph search` renders the document result
- **THEN** the preview is centered around the matched text
- **AND** it is not rendered from the beginning of the file unless the beginning contains the best match

#### Scenario: Search results include 1-based line range metadata

- **WHEN** a compact search result is returned in `json` or `toon` mode without `--detailed`
- **THEN** the entry includes a 1-based `line` field
- **AND** compact file matches also include a 0-based `col` field

#### Scenario: Spec-id segment outranks body-only hits

- **GIVEN** a spec with identity `default:_global/architecture`
- **AND** another spec contains the word `architecture` more times in its body content
- **WHEN** `specd graph search "architecture" --specs` is run
- **THEN** `default:_global/architecture` ranks ahead of the body-only hit

#### Scenario: Symbol declared name outranks comment-only hit

- **GIVEN** one symbol is named `SearchSpecs`
- **AND** another symbol mentions `search specs` only in its comment text
- **WHEN** `specd graph search "SearchSpecs" --symbols` is run
- **THEN** the declared-name hit ranks ahead of the comment-only hit

#### Scenario: Document path component outranks body-only hit

- **GIVEN** one document path contains `graph-search`
- **AND** another document mentions `graph search` only in its body text
- **WHEN** `specd graph search "graph-search" --documents` is run
- **THEN** the path-identity hit ranks ahead of the body-only hit

#### Scenario: Search expands specd-shaped query tokens before identity-aware ranking

- **GIVEN** a spec with identity `core:change`
- **AND** another spec mentions `core change` only in body content
- **WHEN** `specd graph search "core:change" --specs` is run
- **THEN** the backend may use tokens including `core:change`, `core`, and `change`
- **AND** the spec-id hit ranks ahead of the body-only hit

#### Scenario: Search expands CamelCase query tokens before identity-aware ranking

- **GIVEN** a symbol named `ArchiveChange`
- **AND** another symbol mentions `archive change` only in comment text
- **WHEN** `specd graph search "ArchiveChange" --symbols` is run
- **THEN** the declared-name hit ranks ahead of the comment-only hit

#### Scenario: Exact token identity match outranks prefix token match in rendered results

- **GIVEN** one visible result matches token `change` exactly in identity
- **AND** another visible result matches `change` only by prefix in identity
- **WHEN** `specd graph search "change"` is run
- **THEN** the exact-token hit is shown before the prefix-only hit

#### Scenario: Prefix token identity match outranks suffix token match in rendered results

- **GIVEN** one visible result matches token `repo` by prefix in identity
- **AND** another visible result matches `repo` only by suffix in identity
- **WHEN** `specd graph search "repo"` is run
- **THEN** the prefix-token hit is shown before the suffix-only hit

#### Scenario: Suffix token identity match outranks arbitrary substring token match in rendered results

- **GIVEN** one visible result matches token `repository` by suffix in identity
- **AND** another visible result matches `repository` only as an arbitrary identity substring
- **WHEN** `specd graph search "repository"` is run
- **THEN** the suffix-token hit is shown before the arbitrary-substring hit

#### Scenario: Real identity component outranks arbitrary substring in rendered results

- **GIVEN** one visible result has identity component `core`
- **AND** another visible result contains substring `core` only inside a larger token such as `score`
- **WHEN** `specd graph search "core"` is run
- **THEN** the real identity-component hit is shown before the arbitrary-substring hit

#### Scenario: Search uses SDK graph context

- **WHEN** `specd graph search` is executed
- **THEN** it resolves context via `resolveGraphCliContext` and opens via `withProvider`
- **AND** platform symbols are sourced from `@specd/sdk`

#### Scenario: Successful search returns after provider close

- **WHEN** `specd graph search "kernel"` completes successfully
- **THEN** the provider is closed through the shared graph CLI lifecycle
- **AND** the command does not call `process.exit(0)`

#### Scenario: Shared query plan preserves multi-word intent

- **GIVEN** a query containing several whitespace terms and a CamelCase or separator-shaped token
- **WHEN** unified search builds its plan
- **THEN** it preserves the normalized complete query, raw terms, and expanded components
- **AND** contiguous full-query matches outrank all-raw-term, individual-raw-term, and expanded-only matches

#### Scenario: Declaration occurrence is suppressed but body matches remain

- **GIVEN** a returned symbol whose declared name matches the query
- **AND** the same file also contains the query in a call, string, comment, or function body
- **WHEN** file occurrences are grouped
- **THEN** only the occurrence overlapping that symbol's declared-name `selectionRange` is suppressed
- **AND** occurrences elsewhere in the complete construct range remain in the file result

#### Scenario: A fully represented file result disappears

- **GIVEN** every matching occurrence in a file is a returned symbol declaration for the same query
- **WHEN** cross-category suppression runs
- **THEN** the file is omitted
- **AND** its suppressed hits do not consume the file-category limit

#### Scenario: Symbol omitted by the limit does not suppress its file occurrence

- **GIVEN** more symbol groups match than the requested symbol-category limit
- **AND** a declaration occurrence belongs only to a symbol group omitted by that limit
- **WHEN** cross-category suppression runs
- **THEN** the omitted symbol group does not suppress the occurrence
- **AND** the matching source file remains eligible for the file-category result

#### Scenario: Source matching uses indexed content only

- **WHEN** unified source search verifies and groups exact occurrences
- **THEN** it uses persisted FileNode content and Store candidates
- **AND** it does not read live files or scan the repository with a delivery-layer tool

#### Scenario: Code Graph owns all cross-category semantics

- **WHEN** unified search executes through the provider
- **THEN** Code Graph expands, merges, suppresses, ranks, groups, and applies final limits
- **AND** the CLI performs none of those operations

#### Scenario: General matches are ranked before the per-file cap

- **GIVEN** one file has more than ten early expanded-token occurrences and a later full-query occurrence after symbol suppression
- **WHEN** a general or wildcard-path search runs
- **THEN** the retained matches place the full-query occurrence before raw-token and expanded-token occurrences
- **AND** source range orders matches within each relevance tier
- **AND** `totalMatches` and `omittedMatches` describe the complete visible set before capping

#### Scenario: Later candidate page can win the final file limit

- **GIVEN** an early backend page fills the requested file limit with expanded-token-only matches
- **AND** a later page contains a full-query or all-raw-terms file match
- **WHEN** Code Graph produces final file results
- **THEN** it evaluates all required candidate pages before limiting
- **AND** the later stronger match displaces a weaker early candidate

#### Scenario: Exact single-file matches remain exhaustive source inspection

- **GIVEN** one exact file selector resolves to a file with more than ten visible occurrences across several match kinds
- **WHEN** source-content search runs
- **THEN** every visible occurrence is returned
- **AND** the matches are ordered by source range rather than relevance tier

### Requirement: Source line endings

#### Scenario: LF and CRLF copies produce identical match ranges

- **GIVEN** two indexed copies of the same source text, one stored with LF line endings and one stored with CRLF line endings
- **AND** the text contains matches at the first character of the file, the first and last character of a line, the character immediately after a CRLF pair, the end of the file with and without a trailing newline, a multi-line token, and a non-BMP Unicode character
- **WHEN** source-content search runs against each copy
- **THEN** corresponding occurrences expose identical `startLine`, `endLine`, `startColumn`, and `endColumn`
- **AND** the `\r` that belongs to a CRLF pair does not increment the column
- **AND** file ranking, occurrence suppression, `totalMatches`, retained matches, and `omittedMatches` are identical

#### Scenario: Lone CR stays inside the line

- **GIVEN** indexed source content `ab\rneedle` whose only `\r` is a lone CR
- **WHEN** source-content search runs for `needle`
- **THEN** the match range stays on line 1
- **AND** the `\r` immediately before `needle` does not increment the start column
- **AND** `startColumn` is `2`

#### Scenario: Snippets use the same line-break rule and join with LF

- **GIVEN** LF and CRLF copies of the same source text
- **WHEN** source-content search runs with `--snippet`
- **THEN** each copy produces the same snippet `content` and snippet range for corresponding matches
- **AND** snippet lines are split with the same LF and CRLF line-break rule used for match ranges
- **AND** snippet `content` joins those lines with `\n`

#### Scenario: Precise ranges remain without snippet

- **GIVEN** indexed CRLF source content with a visible file occurrence
- **WHEN** source-content search runs without `--snippet`
- **THEN** structured output omits snippet content
- **AND** the occurrence still exposes the precise match range computed with the LF and CRLF line-break rule

#### Scenario: Symbol previews are identical for LF and CRLF

- **GIVEN** indexed copies of one source file that differ only in LF and CRLF line endings
- **WHEN** symbol search runs with `--snippet --detailed`
- **THEN** corresponding hits expose identical `startLine`, `endLine`, and snippet text

### Requirement: Error cases

#### Scenario: Provider cannot be opened exits with code 3

- **WHEN** the provider fails to open
- **THEN** the command exits with code 3

#### Scenario: Provider busy or stale exits with code 3

- **WHEN** the provider reports `GRAPH_BUSY` or `GRAPH_PROVIDER_STALE` while serving the search request
- **THEN** the command exits with code 3 through the standard infrastructure error path

#### Scenario: File filter with only specs selected fails

- **WHEN** `specd graph search "hook" --specs --file "packages/core/*"` is run
- **THEN** the command exits with code 1 without opening the provider
- **AND** stderr says that `--file` does not apply to specs
- **AND** with `--format json` or `--format toon`, stdout carries the structured error

### Requirement: Output format

#### Scenario: Text output groups by category

- **WHEN** results include both symbols and specs in text mode
- **THEN** symbols are listed under a category header
- **AND** specs are listed under a category header
- **AND** each result renders identity separately from snippet content

#### Scenario: Text output omits snippet blocks by default

- **WHEN** `specd graph search "hook"` is run in text mode without `--snippet`
- **THEN** each visible result remains a compact identity block
- **AND** no snippet block is rendered
- **AND** location metadata remains visible for each result

#### Scenario: Text output renders snippets when requested

- **WHEN** `specd graph search "hook" --snippet` is run in text mode
- **THEN** visible results may include snippet blocks
- **AND** the location metadata still appears alongside the result identity

#### Scenario: Category headers show explicit limits in text mode

- **WHEN** `specd graph search "hook" --limit 5 --detailed` is run in text mode
- **THEN** the `Symbols` header matches `Symbols (N shown, limit 5):`
- **AND** the `Specs` header matches `Specs (M shown, limit 5):`

#### Scenario: JSON output includes workspace and scores but excludes full content

- **WHEN** `specd graph search "hook" --detailed --format json` is run
- **THEN** output is `{"symbols":[...],"files":[...],"specs":[...],"documents":[...]}`
- **AND** each entry includes a `workspace` field and a `score` field
- **AND** spec and document entries include `startLine` and `endLine` fields
- **AND** symbol hits include no `startLine` or `endLine` fields unless `--snippet` was passed
- **AND** no entry includes a `snippet` field unless `--snippet` was passed
- **AND** spec entries include `specId`, `path`, `title`, `description` but NOT `content`
- **AND** document entries include `path`, `projectRelativePath` but NOT `content`
- **AND** document entries do NOT include `configRelativePath`
- **AND** file entries include `path`, `projectRelativePath` but NOT `configRelativePath`
- **AND** symbol entries include `projectRelativePath` on declarations, hits, and logical targets

#### Scenario: JSON output includes snippet only when requested

- **WHEN** `specd graph search "hook" --detailed --format json --snippet` is run
- **THEN** visible result entries include a `snippet` field
- **AND** symbol hits include `startLine` and `endLine`

#### Scenario: Toon output omits snippet unless requested

- **WHEN** `specd graph search "hook" --detailed --format toon` is run without `--snippet`
- **THEN** visible result entries omit the `snippet` field
- **AND** symbol hits omit `startLine` and `endLine`
- **AND** spec and document entries still include `startLine` and `endLine`

#### Scenario: Toon output includes snippet when requested

- **WHEN** `specd graph search "hook" --detailed --format toon --snippet` is run
- **THEN** visible result entries include a `snippet` field
- **AND** symbol hits include `startLine` and `endLine`

#### Scenario: JSON with --spec-content includes full spec content

- **WHEN** `specd graph search "hook" --format json --spec-content` is run
- **THEN** spec entries include a `content` field with the full spec text
- **AND** spec entries omit the `snippet` field unless `--snippet` is also passed

#### Scenario: --spec-content with text format fails

- **WHEN** `specd graph search "hook" --spec-content` is run (text format)
- **THEN** the command exits with code 1
- **AND** an error message explains that `--spec-content` requires `--format json` or `--format toon`

#### Scenario: Text output shows workspace in brackets

- **WHEN** results are displayed in text mode
- **THEN** each result shows `[workspace]` before the identity

#### Scenario: Text output groups document results separately

- **GIVEN** document search returns one or more matching documents
- **WHEN** `specd graph search "Change"` is run in text mode
- **THEN** stdout contains a `Documents (` section
- **AND** each document result shows the owning workspace and match location metadata without requiring a snippet block

#### Scenario: Structured output includes documents array

- **GIVEN** document search returns one or more matching documents
- **WHEN** `specd graph search "Change" --detailed --format json` is run
- **THEN** stdout is valid JSON containing `symbols`, `specs`, and `documents`

#### Scenario: Text-mode symbol snippet uses normalized indentation

- **GIVEN** a symbol preview is cut from indented source code
- **WHEN** the result is rendered in text mode with `--snippet`
- **THEN** tabs in the snippet are expanded to spaces using tab width 2 before indentation normalization
- **AND** the smallest common leading indentation across non-blank lines is removed
- **AND** the rendered snippet preserves the relative indentation of the code

#### Scenario: Text-mode snippet block uses line range header and custom markers

- **WHEN** any symbol, spec, or document preview is rendered in text mode with `--snippet`
- **THEN** the snippet is preceded by a header matching `snippet @ L<start>-L<end>:`
- **AND** the snippet is wrapped in `>>>` and `<<<` markers
- **AND** no triple-backtick fences are used for the block

#### Scenario: Text-mode snippet sanitizes terminal control sequences

- **GIVEN** a matched snippet source contains ANSI escape sequences or other non-printable terminal control characters
- **WHEN** `specd graph search` renders that preview in text mode with `--snippet`
- **THEN** the rendered snippet does not emit those control sequences literally
- **AND** the remaining visible text stays readable

#### Scenario: Exact identity hit does not require raw boosted score as primary cue

- **GIVEN** a result is ranked first because of an exact identity boost
- **WHEN** the result is rendered in text mode
- **THEN** text rendering does not rely on the raw boosted score magnitude as the primary readability cue for that result

#### Scenario: File result groups precise occurrences

- **GIVEN** one indexed file has complete-query, raw-token, and expanded-token matches
- **WHEN** it is emitted with `--detailed` in text, JSON, or TOON
- **THEN** the file appears once with ordered exact match ranges
- **AND** every match exposes `matchKind`, matched text, and `sourceToken`

#### Scenario: Match and snippet ranges remain distinct

- **WHEN** `--snippet` is enabled for a file or symbol result with `--detailed`
- **THEN** exact match, symbol construct, symbol selection, and preview ranges retain their separate meanings
- **AND** omitting `--snippet` removes preview content without removing exact ranges

#### Scenario: Structured category order includes files

- **WHEN** detailed JSON or TOON output contains all categories
- **THEN** it is grouped deterministically as `symbols`, `files`, `specs`, and `documents`

#### Scenario: Structured symbol output retains matched bindings

- **GIVEN** a public alias directly causes one logical-symbol match
- **WHEN** detailed JSON or TOON output is rendered
- **THEN** the symbol group includes both `publicBindings` and `matchedPublicBindings`
- **AND** a machine consumer can identify the exact public route that caused the match

#### Scenario: Text favors declaration and matched export

- **GIVEN** a query matches a barrel export whose target is declared in another file
- **WHEN** detailed text output is rendered
- **THEN** it prints the project-relative matched-export path and exported name followed by the declaration location
- **AND** it does not print the serialized canonical id or enumerate unrelated bindings by default

#### Scenario: Omitted file matches are summarized

- **GIVEN** a general file result has more visible occurrences than its per-file cap
- **WHEN** detailed text, JSON, and TOON are rendered
- **THEN** text reports `N more matches in this file`
- **AND** structured output preserves retained, total, and omitted counts

#### Scenario: Structured file output retains truncation counts

- **GIVEN** one source file has more than ten visible matches
- **WHEN** detailed JSON or TOON output is rendered
- **THEN** its file result includes `totalMatches` and `omittedMatches` alongside retained `matches`

#### Scenario: Omission notice displayed in text mode when search prunes non-admitted files

- **GIVEN** a search query where 8 test files matched but were omitted by default
- **WHEN** `specd graph search "helper"` is run in text mode without `--detailed`
- **THEN** stdout includes `Excluded: 8 test files`

#### Scenario: Search JSON output includes omittedCounts

- **WHEN** `specd graph search "helper" --format json` is run without `--detailed`
- **AND** at least one omitted count is greater than zero
- **THEN** stdout JSON includes `omitted` and does not include `omittedCounts`
- **WHEN** the same query is run with `--detailed --format json`
- **THEN** stdout JSON includes `omittedCounts: { tests: number, ignored: number }`

### Requirement: Command signature (filters)

#### Scenario: Filter by multiple symbol kinds

- **WHEN** `specd graph search "transition" --kind class,method` is run
- **THEN** only symbols with kind `class` or `method` are returned
- **AND** symbols of other kinds are excluded

#### Scenario: Filter by file path wildcard

- **WHEN** `specd graph search "create" --file "*/composition/*"` is run
- **THEN** every returned symbol group has a declaration path, hit path, or public-binding surface matching the pattern on the canonical graph path or `projectRelativePath`
- **AND** a group whose declaration, hit, and public-binding surface all fall outside the pattern is omitted
- **WHEN** `specd graph search "create" --symbols --file "packages/code-graph/src/composition/*"` is run
- **THEN** every returned symbol group matches that project-relative wildcard on the canonical graph path or `projectRelativePath`

#### Scenario: Exact file selector constrains symbol results

- **GIVEN** one indexed source file that declares a searchable symbol
- **WHEN** `specd graph search` runs with `--symbols` and `--file` set to that file's project-relative, canonical, or absolute path
- **THEN** every returned symbol group has a declaration path, hit path, or public-binding surface matching that file

#### Scenario: File filter constrains otherMatches symbols

- **GIVEN** a filtered search that returns `otherMatches` symbol entries
- **WHEN** `--file` is set
- **THEN** every `otherMatches` symbol path matches the file selector

#### Scenario: File filter keeps a matching public-binding surface

- **GIVEN** a public export whose `surface` matches `--file` and whose target declaration lives in another file
- **WHEN** symbol search runs with that `--file` selector
- **THEN** the grouped symbol result remains
- **AND** the matched public binding is the surface that satisfied the selector

#### Scenario: File filter constrains document results

- **GIVEN** matching documents in more than one path
- **WHEN** `specd graph search` runs with `--documents` and `--file`
- **THEN** every returned document path matches the selector

#### Scenario: File filter constrains otherMatches documents

- **GIVEN** a filtered search that returns `otherMatches` document entries
- **WHEN** `--file` is set
- **THEN** every `otherMatches` document path matches the file selector

#### Scenario: Project-relative wildcard file filter constrains source files

- **GIVEN** indexed source files under `packages/sdk/` whose canonical paths use the `sdk:` prefix
- **WHEN** `specd graph search "implementation review" --files --file "packages/sdk/**"` is run
- **THEN** every returned source-file result has a canonical path or `projectRelativePath` matching `packages/sdk/**`
- **AND** at least one returned file is under `packages/sdk/`

#### Scenario: Filter by workspace

- **WHEN** `specd graph search "kernel" --workspace core` is run
- **THEN** only symbols from workspace `core` are returned
- **AND** only specs from workspace `core` are returned

#### Scenario: Filter by category

- **GIVEN** symbols in source, test, and ignored files
- **WHEN** `specd graph search "helper" --category test` is run
- **THEN** only results from `test` category files are returned

#### Scenario: Filter by comma-separated categories

- **GIVEN** symbols in source, test, and ignored files
- **WHEN** `specd graph search "helper" --category "source,test"` is run
- **THEN** results from both `source` and `test` category files are returned
- **AND** results from `ignored` category files are excluded

#### Scenario: Include tests alongside source

- **GIVEN** symbols in source and test files
- **WHEN** `specd graph search "helper" --include-tests` is run
- **THEN** results from both `source` and `test` categories are returned

#### Scenario: File selector treats path characters literally

- **GIVEN** indexed files whose paths contain `(auth)`, `[id]`, and `a+b`
- **WHEN** `--file` receives the exact path of each, or a wildcard containing those characters
- **THEN** the matching file, symbol, and document results are returned
- **AND** `--file "*(*"` and `--file "*[*"` do not fail

#### Scenario: File filter with specs and another selector warns

- **WHEN** `specd graph search "hook" --specs --symbols --file "packages/core/*" --format json` is run
- **THEN** every symbol result matches the selector
- **AND** spec results are the same as without `--file`
- **AND** stderr carries one warning that `--file` does not apply to specs
- **AND** stdout is valid JSON

#### Scenario: File filter without category selectors does not warn

- **WHEN** `specd graph search "hook" --file "packages/core/*"` is run
- **THEN** the command succeeds with spec results unfiltered
- **AND** no warning about specs is written to stderr

#### Scenario: File filter with other selectors does not warn about specs

- **WHEN** `specd graph search "hook" --symbols --file "packages/core/*"` is run
- **THEN** no warning about specs is written to stderr
- **AND** `spec` entries in `otherMatches` are unfiltered

### Requirement: Reference-aware symbol results

#### Scenario: Search groups target without losing aliases

- **GIVEN** one logical symbol has multiple declarations and public bindings
- **WHEN** searched by owner-qualified reference or alias
- **THEN** one target group exposes every declaration, binding, directly matched binding, space, and form in deterministic order
- **AND** existing `--kind` semantics remain unchanged

### Requirement: Semantic-first candidate lanes

#### Scenario: Exact logical identity outranks local textual names

- **GIVEN** a logical class `Change` and CLI/test variables or helper functions named `change`
- **WHEN** an unfiltered search for `Change` runs
- **THEN** the exact logical declaration ranks first
- **AND** `--kind variable` still exposes the local values

#### Scenario: Logical-name equality is not canonical-identity equality

- **GIVEN** a logical target is named `run` and an exact public binding also exports `run`
- **WHEN** symbol search receives the ordinary text `run` rather than the target's canonical id
- **THEN** the public binding receives the exact-public-binding tier
- **AND** the logical target is not labeled exact-logical-identity solely because its name equals the query

#### Scenario: Canonical identity returns a non-exported target without text hits

- **GIVEN** a non-exported logical target has declarations but no public binding or backend text hit for its rendered canonical ID
- **WHEN** symbol search receives that exact canonical ID
- **THEN** the target is included directly with its declarations
- **AND** it receives the exact-logical-identity tier

#### Scenario: Prefix discovery remains visibly partial

- **GIVEN** `ValidateArtifacts` exists and `ValidateArtifact` does not
- **WHEN** symbol search receives `ValidateArtifact`
- **THEN** `ValidateArtifacts` MAY be returned after exact candidates as a prefix match
- **AND** its structured tier does not claim an exact match

#### Scenario: Semantic and textual lanes are limited after merge

- **GIVEN** semantic and backend text lanes return overlapping logical symbols
- **WHEN** the requested category limit is applied
- **THEN** duplicates are grouped before limiting
- **AND** stable `matchTier` and `matchReasons` explain the deterministic order

#### Scenario: Exact local tier remains reachable after logical components

- **GIVEN** one case-exact local symbol has no logical target
- **AND** another logical target matches only through a structural identity component
- **WHEN** both semantic lanes are classified and ordered
- **THEN** the logical component uses `logical-component`
- **AND** the local symbol uses `exact-local-symbol` rather than a declaration tier

#### Scenario: Ordinary text does not extract a qualified token

- **WHEN** symbol search receives `execute`
- **THEN** no qualified-name lookup runs
- **AND** the full query still uses the existing declaration, public-binding, and lexical tiers
- **AND** full-text rank is not treated as proof of an owner-qualified member

#### Scenario: Qualified text is an exact hit and the full query is still searched

- **GIVEN** `qualified_name` `EditChange.execute` exists and no file is supplied
- **WHEN** symbol search receives `EditChange.execute`
- **THEN** that member is an exact hit ahead of lexical relatives
- **AND** the original query is still searched, including full-text search
- **AND** the CLI did not parse the delimiter itself

#### Scenario: Extra words do not drop the qualified token or the rest of the query

- **GIVEN** `qualified_name` `GetStatus.execute` exists
- **WHEN** symbol search receives `GetStatus.execute otra cosa`
- **THEN** that member is an exact hit
- **AND** the full original query is still searched
- **AND** no token is removed from that search

#### Scenario: Several equal qualified names are all exact hits

- **GIVEN** two logical symbols store `Owner.execute`
- **WHEN** symbol search receives `Owner.execute`
- **THEN** both are exact hits
- **AND** the full-query results are still present

#### Scenario: A missing qualified token leaves the normal search

- **GIVEN** no logical symbol stores `EditChange.missing`
- **WHEN** symbol search receives `EditChange.missing`
- **THEN** there is no exact qualified hit
- **AND** the normal full-query search result remains

#### Scenario: Filters still apply after the exact lookup

- **GIVEN** `EditChange.execute` resolves to a method
- **WHEN** symbol search receives that text with `--kind variable`
- **THEN** the method is excluded by the kind filter

#### Scenario: PHP spelling is the same exact lookup

- **GIVEN** `qualified_name` is `ArchiveChange.execute` and no language or file is supplied
- **WHEN** symbol search receives `ArchiveChange::execute`
- **THEN** that member is an exact hit
- **AND** the full query is still searched
- **AND** the CLI does not treat `::` as its own syntax

### Requirement: Declaration text in search output

#### Scenario: Compact default includes single-line truncated declarationText only on exactSymbols

- **GIVEN** a search returning an exact symbol with a 180-character multiline `declarationText` and a related symbol with `declarationText`
- **WHEN** `specd graph search "<query>" --symbols --format toon` is run without `--detailed`
- **THEN** the `exactSymbols` row includes `declarationText` normalized to one line and truncated to at most 120 characters
- **AND** the `relatedSymbols` row omits `declarationText`

#### Scenario: Detailed mode surfaces full declarationText on all symbol summaries

- **WHEN** `specd graph search "<query>" --symbols --detailed --format json` is run
- **THEN** full `declarationText` is exposed on symbol summaries in both exact and related results

#### Scenario: CLI reference documents the compact search schema

- **WHEN** `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` are read for `graph search`
- **THEN** they document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors
- **AND** compact file matches are described as `line`, `col`, and `text`
- **AND** `docs/cli/graph.md` and `docs/cli/cli-reference.md` list `--file` as a search path filter for symbols, source files, and documents
- **AND** those documents describe compact JSON/TOON omission as `omitted` and detailed JSON/TOON omission as `omittedCounts`
- **AND** `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and the `--file` help text state that `--file` does not apply to specs

### Requirement: Compact default output and --detailed flag

#### Scenario: JSON and TOON serialize identical compact default payloads

- **WHEN** `specd graph search "<query>" --symbols --limit 3 --format json` and `--format toon` are run without `--detailed`
- **THEN** both outputs represent the exact same flat object with `exactSymbols`/`relatedSymbols` rows containing `workspace`, `selector`, and `line`
- **AND** opaque `logical|2|...` IDs, `selectionRange`, `publicBindings`, `matchedPublicBindings`, raw BM25 `score`, and empty category arrays are omitted
- **AND** `meta` includes `limit` and `hasMore`
- **AND** compact JSON and TOON MAY omit the `omitted` key when every omitted count is zero and there is no `expandCommand`

#### Scenario: Compact omitted key may be absent when empty

- **GIVEN** a compact search whose omitted counts are all zero and which has no `expandCommand`
- **WHEN** JSON or TOON output is rendered without `--detailed`
- **THEN** the payload MAY omit the `omitted` key
- **AND** the payload does not include `omittedCounts`

#### Scenario: Detailed flag restores full extended SDK payload across formats

- **WHEN** `specd graph search "<query>" --symbols --detailed --format json` is run
- **THEN** the output includes `logicalTarget`, `declarations`, `publicBindings`, `matchedPublicBindings`, `matchTier`, `matchReasons`, and `score`

#### Scenario: Docs flag adds cleaned comments to compact output

- **WHEN** `specd graph search "<query>" --symbols --docs --format toon` is run without `--detailed`
- **THEN** cleaned symbol comments are included while internal logical IDs and `publicBindings` remain omitted

#### Scenario: Compact text renders labeled snippet blocks

- **WHEN** a search with `--snippet` returns symbol, file, spec, and document results in compact text
- **THEN** each available preview has a `snippet @ L<start>-L<end>:` header and `>>>` / `<<<` markers
- **AND** compact JSON and TOON rows keep `snippet` as a string

### Requirement: Cross-category otherMatches in filtered search

#### Scenario: Filtered search renders balanced otherMatches across non-requested categories

- **GIVEN** a query with 0 symbol hits, 20 file hits, 2 spec hits, and 1 document hit
- **WHEN** `specd graph search "<query>" --symbols --format toon` is run
- **THEN** `otherMatches` contains up to 5 `file` entries, 2 `spec` entries, and 1 `document` entry
- **AND** `text` mode renders the same `otherMatches` summary so the agent sees non-symbol hits without a second command
