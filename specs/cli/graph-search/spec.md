# Graph Search

## Purpose

The code graph contains symbols with names and comments, and specs with titles, descriptions, and full content. Users and agents need to find relevant symbols and specs by concept or keyword without knowing exact names. The `specd graph search` command provides relevance-ranked search across both through the abstract code-graph search capabilities.

## Requirements

### Requirement: Command signature

```text
specd graph search <query> [--symbols] [--files] [--specs] [--documents] [--snippet] [--kind <kinds>] [--file <path>] [--workspace <name>] [--exclude-path <pattern>] [--exclude-workspace <name>] [--limit <n>] [--include-tests] [--include-ignored] [--all] [--category <categories>] [--spec-content] [--config <path> | --path <path>] [--format text|json|toon]
```

`<query>` is required and supports multiple whitespace-delimited terms plus the shared separator/CamelCase expansion. `--symbols`, `--files`, `--specs`, and `--documents` select only those categories; when none is supplied, all four are searched.

`--files` selects arbitrary indexed source-content results. It is distinct from `--file <path>`, which remains a path filter and applies to symbol, source-file, and document categories. It does not apply to specs (see `Requirement: Command signature (filters)`). An exact file selector SHALL accept canonical workspace-relative, config/project-relative, and absolute path forms. A selector containing wildcards SHALL retain case-insensitive pattern semantics and SHALL match when the pattern matches the resource canonical graph path or its `projectRelativePath`. Existing workspace, exclusion, kind, limit, snippet, spec-content, context, and format options retain their meanings.

The command SHALL support category inclusion and restriction options:

- `--include-tests`: include `test` category files and symbols alongside `source`
- `--include-ignored`: include `ignored` category files and symbols
- `--all`: include all categories (`source`, `test`, `ignored`)
- `--category <categories>`: restrict admitted categories strictly to the specified category or comma-separated list of categories (e.g. `test`, `source,test`, `ignored`)

Category flags MAY be combined. The CLI SHALL send the query, selected categories, filters, per-category limit, and snippet preference in one unified Code Graph search request. `--config` and `--path` remain mutually exclusive.

The requested limit is per category and SHALL be applied by Code Graph after logical grouping and symbol/file occurrence suppression. The CLI MUST NOT pre-limit, merge, rerank, or deduplicate category results.

### Requirement: Search behaviour

The command uses the shared graph CLI context to resolve bootstrap and provider lifecycle, obtains platform types from `@specd/sdk`, and delegates exactly once to the unified Code Graph search operation.

Code Graph owns query expansion, semantic and content candidate lanes, cross-category symbol/file deduplication, deterministic ranking/grouping, and final limits. The CLI MUST NOT call lower-level symbol, source-file, spec, or document search methods independently to reconstruct the result.

The shared query plan preserves the normalized complete query, raw whitespace-delimited terms, and separator/CamelCase-expanded terms. Observable ranking SHALL prefer:

1. a contiguous complete-query match;
2. candidates containing all raw terms;
3. individual raw-term matches; and
4. expanded-component-only matches.

Source-file results SHALL contain precise occurrences verified against indexed content. An occurrence SHALL be suppressed only when it overlaps the declared-name `selectionRange` of a symbol group that survives the requested symbol-category limit and represents the same query match. Symbol candidates omitted by that limit MUST NOT suppress source occurrences. Other occurrences inside the symbol's complete construct range, including strings, comments, calls, and body text, SHALL remain.

Code Graph SHALL consume every backend candidate page needed to establish the complete visible file candidate set, or SHALL use a backend order proven equivalent to the final semantic file score, before applying the requested file-category limit. It MUST NOT stop after the first page containing `limit` visible files and then rerank only that prefix. A later complete-query or all-raw-terms match SHALL therefore outrank earlier expanded-token-only candidates.

A source file SHALL be omitted only when every occurrence was suppressed. For general and wildcard-path searches, Code Graph SHALL rank visible occurrences before retaining at most ten per file. Occurrence ordering SHALL prefer `full-query`, then `raw-token`, then `expanded-token`, with source range as the deterministic tie-breaker inside each tier. Consequently, a later complete-query occurrence MUST NOT be omitted merely because earlier expanded-token occurrences filled the cap.

Each file result SHALL expose `totalMatches`, the retained `matches`, and `omittedMatches`, with counts computed from the complete visible occurrence set before capping. An exact selector resolving to one source file SHALL retain every visible occurrence and SHALL order those exhaustive matches by source range for inspection rather than by relevance tier. Category limits SHALL be applied after suppression, so duplicate file hits do not consume result slots. Search MUST NOT read live source files or perform a repository-wide filesystem scan.

The command MUST NOT perform a host-managed pre-open lock probe. Busy and stale availability semantics remain provider-owned.

### Requirement: Source line endings

Source-file match ranges and snippet previews SHALL treat LF (`\n`) and CRLF (`\r\n`) as equivalent line breaks. Indexed source content that differs only in those line endings SHALL produce identical 1-based `startLine`/`endLine` and identical `startColumn`/`endColumn` for corresponding occurrences. A `\r` that belongs to a CRLF pair MUST NOT increment the column. Offsets and columns SHALL remain UTF-16 code units.

A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line. It SHALL remain inside the current line for both match ranges and snippet splitting. This file-search line model is the scoped rule for source-content locations in this command. Hash and marker normalization remain owned by `default:_global/cross-platform`.

Symbol preview ranges and snippets SHALL follow the same line-break rule.

Snippet previews SHALL split persisted source lines with the same line-break rule and SHALL join preview lines with `\n`. Without `--snippet`, structured output SHALL still expose precise match ranges computed with this line-ending rule.

LF and CRLF versions of the same source SHALL keep identical file ranking, occurrence suppression, `totalMatches`, retained matches, and `omittedMatches`. Search MUST continue to derive these locations from persisted indexed content and MUST NOT read live source files.

### Requirement: Output format

The command SHALL delegate graph querying and path projection to `sdk:run-graph-search`.

Default output, when `--detailed` is not passed, SHALL follow `Requirement: Compact default output and --detailed flag`. Compact JSON and TOON SHALL use `omitted` and SHALL omit zero-valued counts. When every omitted count is zero and there is no `expandCommand`, compact JSON and TOON MAY omit the `omitted` key. Compact text SHALL display `ℹ Excluded: <count> test files` and/or `<count> ignored files` with the `--include-tests / --include-ignored / --all` hint when those counts are greater than zero. Compact file matches SHALL expose `line`, `col`, and `text`, plus `snippet` only when `--snippet` is passed. Compact symbol rows SHALL expose `workspace`, `selector`, and `line`. When every selected category is empty, compact text output SHALL be `No results found for "<query>".`

When `--detailed` is passed, text, JSON, and TOON SHALL remain category-grouped in deterministic `symbols`, `files`, `specs`, and `documents` order. Detailed text category headers SHALL show the number returned and active per-category limit.

Detailed structured symbol entries SHALL expose logical identity, declarations, bindings, directly matched bindings, match tier/reasons, the symbol's complete construct plus declared-name selection ranges, and `projectRelativePath` on every declaration location (`location.projectRelativePath`), symbol hit (`symbol.projectRelativePath`), and logical target / public binding surface (`projectRelativePath`). Detailed text symbol entries SHALL show real declaration locations and SHALL NOT print serialized canonical identifiers by default. When a public export or barrel alias caused the match, detailed text SHALL show `matched export: <project-relative-path>::<exported-name>` followed by the underlying declaration location; other bindings MAY be summarized by count rather than enumerated.

Detailed source-file entries SHALL expose file identity (`workspace` and canonical `path`), `projectRelativePath`, retained precise matches, `totalMatches`, and `omittedMatches`; each match identifies whether it came from the complete query, a raw term, or an expanded term. Source-file entries in structured output SHALL NOT expose `configRelativePath`. General and wildcard-path output SHALL preserve the relevance-tier ordering of retained occurrences, while exact single-file output SHALL preserve source order. Detailed text SHALL render `N more matches in this file` when matches were omitted. Spec and document entries retain their existing identities and match locations; document entries in structured output SHALL expose `projectRelativePath` and SHALL NOT expose `configRelativePath`.

Without `--snippet`, structured output omits snippet content but retains precise match ranges, declaration locations, and selection ranges, and text renders compact locations. Detailed symbol hits SHALL NOT carry the preview range fields `startLine` and `endLine` without `--snippet`. With `--snippet`, every category MAY include sanitized match-centered preview blocks with a snippet range distinct from the underlying match or symbol range, and the command SHALL request both the snippet and the preview range for symbol hits. No separate flag controls the preview range.

A file containing several occurrences SHALL be rendered once with its ordered matches. A file whose declaration occurrence duplicates a symbol result but also contains a call, string, comment, or other non-symbol occurrence SHALL render only the remaining occurrences.

`--spec-content` continues to include full spec content only in JSON/TOON. When every selected category is empty, detailed text output SHALL be `No results found.`

When detailed `omittedCounts` indicates that results were filtered out (`tests > 0` or `ignored > 0`), detailed text mode output SHALL display an omission notice:
`ℹ Excluded from results: <count> test files, <count> ignored files. Use --include-tests, --include-ignored, or --all to view them.`

In detailed `json` or `toon` mode, the output object SHALL include `omittedCounts: { tests: number, ignored: number }`.

### Requirement: Error cases

If `--file` is given and `--specs` is the only category selector (`--symbols`, `--files`, and `--documents` are absent), the command SHALL fail before opening the provider and exit with code 1. The message SHALL say that `--file` does not apply to specs. With `--format json` or `--format toon`, stdout SHALL carry the structured error.

If the provider cannot be opened, the command exits with code 3 (same as other graph commands).

If the provider reports `GRAPH_BUSY` or `GRAPH_PROVIDER_STALE` while serving the search request, the command SHALL exit with code 3 through the standard infrastructure error path.

### Requirement: Command signature (filters)

The command accepts the following filter options applied at the store level:

- `--kind <kinds>` — filter symbols by kind (e.g., `class,method`)
- `--file <path>` — filter symbols, source files, and documents by file path pattern (supports `*` wildcards)
- `--workspace <name>` — filter to a single workspace
- `--exclude-path <pattern>` — exclude symbols/specs matching the glob pattern
- `--exclude-workspace <name>` — exclude results from the given workspace
- `--include-tests` — include `test` category files alongside `source`
- `--include-ignored` — include `ignored` category files alongside `source`
- `--all` — include all categories (`source`, `test`, `ignored`)
- `--category <categories>` — restrict search results to the given category or comma-separated categories (e.g. `test`, `source,test`)

`--file` SHALL constrain every symbol candidate lane, including full-text hits, public-binding lookups, logical-id lookups, and `otherMatches` symbol entries. It SHALL also constrain source-file results, document results, and `otherMatches` document entries. An exact file selector SHALL accept canonical workspace-relative, config/project-relative, and absolute path forms. A selector containing wildcards SHALL retain case-insensitive pattern semantics. `*` is the only wildcard: every other character, including `(`, `)`, `[`, `]`, `+`, `?`, `$`, `^`, `{`, `}`, `|`, `%` and `_`, SHALL match literally. A selector MUST NOT cause a pattern syntax error.

A path matches a `--file` selector when the selector matches the canonical graph path or the corresponding `projectRelativePath`. A grouped symbol result SHALL remain when at least one declaration path, hit path, or public-binding surface matches the selector on either of those path forms. A source-file or document result SHALL remain when its canonical path or `projectRelativePath` matches the selector. Returned source-file and document results MUST match the selector on at least one of those path forms.

`--file` does not apply to specs, whose paths are capability paths rather than project files:

- When `--specs` is given without `--symbols`, `--files`, or `--documents`, combining it with `--file` SHALL be rejected as defined in `Requirement: Error cases`.
- When `--specs` is given together with any of `--symbols`, `--files`, or `--documents`, the command SHALL run, apply `--file` to the other categories, return spec results unfiltered, and write one warning to stderr saying that `--file` does not apply to specs. Stdout content and format MUST NOT change because of the warning.
- When none of `--symbols`, `--files`, `--specs`, or `--documents` is given, or `--specs` is not among them, the command SHALL NOT emit that error or warning. Any `spec` results or `otherMatches` entries are unfiltered.

### Requirement: Reference-aware symbol results

Symbol search SHALL match simple names and rendered canonical owner-qualified references. Structured results SHALL expose the logical target, contributing declarations, symbol space, member form, all public-binding summaries, and the public binding or bindings that directly caused the match.

Bindings SHALL be grouped under their canonical logical target without losing independently addressable aliases or re-export routes. Ordering SHALL be deterministic and backend-independent.

Existing `--kind` behavior SHALL remain based on the closed broad `SymbolKind`; symbol space and member form are additive output/filter dimensions and MUST NOT redefine `--kind`.

### Requirement: Semantic-first candidate lanes

Symbol search SHALL obtain semantic-identity candidates independently from backend full-text and raw-symbol candidates. It SHALL merge and logically group both lanes before applying the requested limit.

Symbol search SHALL always run the existing full-query symbol search, including full-text search and bare-name identity, and MUST NOT remove any token from that query. It SHALL additionally extract every whitespace token that is wholly a canonical logical id or a `Tipo.miembro` / `Tipo::miembro` spelling and look each one up by exact identity. Every equal logical symbol SHALL be included and SHALL rank ahead of the normal full-query hits. If an extracted spelling matches nothing, the normal search result MUST remain unchanged. A bare name such as `execute` MUST NOT be treated as a qualified spelling. The CLI MUST NOT parse member syntax; the provider extracts and resolves those tokens.

An exact rendered canonical logical ID SHALL add its logical target directly to the result candidate set even when that target has no public binding and its rendered ID produces no backend text hit. Its declarations SHALL be loaded from logical identity and it SHALL receive the exact-logical-identity tier. Matching only a logical target's simple name MUST NOT be labeled exact logical identity.

When the exact lookup proves one or more targets, ordering SHALL place every exact target first, then the existing tiers: exact logical identity, exact public binding, exact declaration with matching case, exact declaration after language-appropriate case normalization, logical prefix or structural-component match, exact local symbol, then textual relevance. Declaration tiers SHALL apply only to hits proven to belong to a logical target; a case-exact hit without a logical target SHALL use the exact-local-symbol tier, which MUST remain reachable after logical-component candidates. Backend-native scores SHALL order candidates only within the same semantic tier. Full-text search MUST NOT be identity proof for the exact lane.

Structured output SHALL expose stable `matchTier` and `matchReasons`. Explicit kind, workspace, and path filters SHALL remain authoritative. An unfiltered search for `Change` MUST rank the exact `Change` logical declaration ahead of CLI or test variables or helper functions named `change`; `--kind variable` SHALL continue to expose those local values. Command signature, filters, snippets, and output formats MUST stay unchanged.

### Requirement: Declaration text in search output

In default compact output, `specd graph search` SHALL include `declarationText` (normalized and truncated to a single line, max 120 characters) on `exactSymbols` only (omitting it when `undefined`), and SHALL omit `declarationText` on `relatedSymbols`.

When `--detailed` is passed, `specd graph search` SHALL surface the full `declarationText` on all symbol summaries in `text`, `json`, and `toon` output.

The CLI `--help` schema, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` SHALL document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors. Those documents SHALL describe compact JSON/TOON omission as `omitted` and detailed JSON/TOON omission as `omittedCounts`. `docs/cli/graph.md` and `docs/cli/cli-reference.md` SHALL list `--file` as a search path filter for symbols, source files, and documents. Those two documents and the `--file` help text SHALL state that `--file` does not apply to specs.

### Requirement: Compact default output and --detailed flag

`specd graph search` SHALL support `--detailed` and `--docs` options alongside existing flags.

By default (when `--detailed` is not passed), `text`, `json`, and `toon` outputs SHALL render a unified compact view, where `json` and `toon` serialize the exact same flat, tabular-friendly object via `serializeOutput`:

- Symbol results SHALL group Tier 1 exact matches (`exactSymbols`) and Tier 2 related/discovery matches (`relatedSymbols`), representing each compact symbol row with `workspace`, deterministic reusable `selector` (`<projectRelativePath>:<kind>:<qualifiedIdentifier>`), and `line` — without duplicating separate `path`, `kind`, or `name` columns or emitting opaque `logical|2|...` IDs, `selectionRange`, `publicBindings`, `matchedPublicBindings`, `matchTier`, `matchReasons`, or raw BM25 `score` floats.
- File results SHALL emit flat match entries (`line`, `col`, `text`, plus `snippet` only when `--snippet` is passed) rather than verbose nested `range`/`matchKind`/`sourceToken` objects.
- Empty category arrays SHALL be omitted from compact output.
- Compact output SHALL always include `meta` with `limit` and `hasMore`. Compact JSON and TOON SHALL include `omitted` when any omitted count is greater than zero or when an `expandCommand` hint is present, omitting zero-valued counts. When every omitted count is zero and there is no `expandCommand`, compact JSON and TOON MAY omit the `omitted` key.
- Compact text with `--snippet` SHALL render every available symbol, file-match, spec, and document preview as a labeled block: a `snippet @ L<start>-L<end>:` header followed by the preview wrapped in `>>>` and `<<<` markers, using the same sanitization and indentation rules as detailed text. Compact JSON and TOON rows are unaffected.
- Passing `--docs` SHALL include cleaned symbol comments on compact output without enabling full `--detailed` internals.
- Passing `--detailed` SHALL return the full extended SDK search payload (including internal logical IDs, `declarations`, `publicBindings`, `matchedPublicBindings`, `selectionRange`, `matchTier`, `matchReasons`, raw `score`, and `comment`) consistently across `text`, `json`, and `toon`.

### Requirement: Cross-category otherMatches in filtered search

When category flags (`--symbols`, `--files`, `--specs`, `--documents`) restrict search to a strict subset of categories, `specd graph search` SHALL render the SDK-provided `otherMatches` section (up to 5 deduplicated matches per non-requested category, omitting empty categories) in `text`, `json`, and `toon` output.

Each `otherMatches` entry SHALL present its `type`, `path`, `line`, and concise `label` so agents immediately see matches missed by a single-category query without running a second command.

## Constraints

- The CLI contains no search-plan, candidate-merging, ranking, deduplication, or limit logic; it delegates one request to the Code Graph search use case.
- Search depends on active graph-store semantic and source-content indexes prepared during indexing or store maintenance.
- `--file` remains a Code Graph-normalized path filter; `--files` is the source-content category selector.
- Busy and stale availability semantics are enforced by the provider after open.
- Successful search completion SHALL return after provider close. The command MUST NOT force `process.exit(0)`.

## Examples

```
$ specd graph search "hook execution"
Symbols (10 shown, limit 10):
  [core] method execute
    src/use-cases/run-step-hooks.ts:108:7
  ...

Specs (10 shown, limit 10):
  [core] core:hook-execution-model
    match @ L42-L48
  [cli] cli:change-run-hooks
    match @ L12-L18
  ...

$ specd graph search "hook execution" --snippet
Symbols (10 shown, limit 10):
  [core] method execute
    src/use-cases/run-step-hooks.ts:108:7
    snippet @ L105-L112:
      >>>
      execute(...) {
        ...
      }
      <<<
  ...

$ specd graph search "Change" --documents
Documents (10 shown, limit 10):
  [default] docs/cli/cli-reference.md
    match @ L80-L88
  ...
```

## Spec Dependencies

- `cli:entrypoint` — CLI conventions
- `core:config` — graph configuration
- `code-graph:composition` — provider search surface
- `code-graph:document-model` — document results
- `code-graph:graph-store` — indexed reference fields
- `cli:graph-cli-context` — lifecycle and selectors
- `code-graph:resolve-symbol-reference` — canonical reference semantics
- `sdk:run-graph-search` — SDK graph search orchestration and path projection
