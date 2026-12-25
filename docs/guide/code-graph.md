---
title: Code Graph & Codebase Intelligence
description: AST-based symbol indexing, multi-modal search, blast radius impact analysis, and hotspot detection.
sidebar_position: 10
---

# Code Graph & Codebase Intelligence

The **SpecD Code Graph** is a high-performance codebase intelligence engine powered by abstract syntax tree (AST) parsing and graph relational modeling. It indexes symbols, imports, call graphs, exports, specifications, and markdown documentation across every workspace in your repository.

Unlike generic lexical search tools (`grep`, `ripgrep`, or naive text matching), the Code Graph understands language semantics, module boundaries, re-exports, and spec traceability. It forms the foundational intelligence layer of SpecD, giving human developers and AI coding agents deterministic knowledge of the codebase without context-wasting trial-and-error.

---

## 1. Why Codebase Intelligence Matters

In modern monorepos and growing codebases, code modifications frequently introduce unintended side effects in distant, seemingly unrelated modules. Traditional development approaches suffer from three critical failure modes:

1. **The Grep Trap:** Lexical text search matches comments, variable names, substrings, and dead code indiscriminately, forcing developers and AI agents to waste thousands of context tokens parsing irrelevant files.
2. **Hidden Downstream Blast Radius:** Changing an exported function signature or interface type can silently break downstream callers across package boundaries, resulting in runtime errors or broken builds that are discovered late in CI.
3. **Spec-to-Code Disconnect:** In conventional projects, requirements live in Jira, Notion, or obsolete wikis, entirely disconnected from the source code that implements them.

The SpecD Code Graph eliminates these issues by maintaining a live relational graph connecting:

- **Symbols:** Classes, functions, methods, interfaces, types, variables, properties, and their public export routes.
- **Dependencies:** Bi-directional import and call relations across files and workspaces.
- **Specifications:** Canonical requirements linked directly to the code symbols and files that realize them.
- **Documentation:** Markdown guides, architectural decision records (ADRs), and package references indexed for instant discovery.

```text
┌─────────────────────────────────────────────────────────────┐
│                     SpecD Code Graph                        │
├─────────────────┬───────────────────┬───────────────────────┤
│  Specifications │  Source Symbols   │  Project Documents    │
│  (specs, deltas)│  (AST, bindings)  │  (guides, ADRs, docs) │
└────────┬────────┴─────────┬─────────┴───────────┬───────────┘
         │                  │                     │
         ▼                  ▼                     ▼
┌─────────────────────────────────────────────────────────────┐
│ Relational Graph: calls, imports, links, dependencies       │
├─────────────────────────────────────────────────────────────┤
│ • Bi-directional Impact Analysis (Blast Radius & Risk)      │
│ • Architectural Hotspots (Coupling & Refactoring Priority)  │
│ • Multi-Modal Search (Symbols, Files, Specs, Documents)     │
│ • Implementation Coverage Diagnostics (Broken link audit)   │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. Indexing and Graph Health

### Building the Graph Index (`specd graph index`)

Indexing runs in an isolated worker so the CLI stays responsive while it parses source and markdown:

```bash
specd graph index --format toon
```

The indexer walks every workspace declared in `specd.yaml`, extracts AST symbols and call sites, indexes markdown documents, and stores the graph in `.specd/config/graph/`.

#### Incremental vs. Full Rebuilds

- **Incremental Indexing (Default):** Compares file content hashes and git commit fingerprints to re-index only files that have changed since the last indexing session.
- **Forced Rebuild (`--force`):** Purges the existing graph database and rebuilds the entire graph from scratch:
  ```bash
  specd graph index --force --format toon
  ```
- **Excluding Paths (`--exclude-path <glob>`):** Omits specific global directories or generated code from the index:
  ```bash
  specd graph index --exclude-path "**/dist/**" --exclude-path "**/fixtures/**"
  ```

#### File Size Limits and Memory Safety

AST parsing with native tree-sitter bindings incurs significant memory overhead — typically ~3 KB of memory per source byte. A single 10 MB generated file or minified asset can easily consume tens of megabytes of native memory during AST construction, risking process out-of-memory crashes.

To keep worker indexing memory bounded and predictable:

- **Default Limit:** SpecD enforces a default per-file size limit of **256 KiB** (`262,144` bytes). Files strictly larger than this limit are skipped during graph indexing and recorded with coverage status `unsupported` and reason `file-too-large`.
- **Reporting Skipped Files:** In CLI text output, any size-skipped files are reported in a summary section with their workspace-relative paths and sizes, along with an actionable configuration hint:

  ```text
  Size-skipped files (limit 256.0 KiB):
    - packages/core/src/generated/schema.ts (412.5 KiB)
    - 2 file(s) skipped; largest: 412.5 KiB

  Hint: To index a file anyway, add its pattern to graph.largeFilePaths in specd.yaml:
    graph:
      largeFilePaths:
        - "packages/core/src/generated/schema.ts"
  Or raise maxFileBytes (e.g. maxFileBytes: 524288 for 512 KiB; 0 disables the limit).
  ```

  Structured formats (`--format json` and `--format toon`) report `filesSkippedForSize`, `largestSkippedForSize`, and `sizeExemptAnalysed`.

- **Indexing a Large File Anyway:** To exempt a specific oversized file from the size gate without disabling limits globally, add its path to `graph.largeFilePaths` in `specd.yaml` (always relative to the project root, at project level and inside a workspace block). An exemption only bypasses the file size threshold; the file must still satisfy gitignore, `excludePaths`, `allowedPaths`, and binary file checks. To disable file size gating entirely, set `maxFileBytes: 0`.

### Understanding Why a File Is (Not) Indexed (`specd graph why`)

Every path and pattern in the `graph` section of `specd.yaml` is interpreted relative to the project root, never to a workspace `codeRoot`. When a file is missing from the graph, or shows an unexpected category, run:

```bash
specd graph why app/vendors/other/x.php
```

The command prints the verdict, the workspaces that own the path, and for each one the rule that decided every step (gitignore, global exclusions, workspace exclusions, `allowedPaths`, size limit, category, language adapter), including where the rule was declared. If a file is kept by more than one workspace (for example nested workspaces without partitioning excludes), `specd graph index` prints a workspace overlap warning and `graph why` reports `MULTIPLE_OWNERS`; the file is still indexed once per owning workspace.

### Inspecting Graph Statistics & Freshness (`specd graph stats`)

To inspect graph health, node counts, supported languages, and staleness:

```bash
specd graph stats --format text
```

Text output reports counts, relation totals, and health in this shape:

```text
Files:     <fileCount>
Documents: <documentCount>
Symbols:   <symbolCount>
Specs:     <specCount>
Languages: typescript, javascript
Relations:
  IMPORTS: <n>
  DEFINES: <n>
  CALLS: <n>
Last indexed: <ISO timestamp>
Content fresh:    true|false
Graph state:      current|...
Known stale:      true|false
Coverage complete: true|false
Coverage: indexed=<n>, excluded=<n>, unsupported=<n>, parse-failed=<n>, partial=<n>
Schema compatible: true|false
Generation current: true|false
Health reasons:
  CONTENT_KNOWN_STALE
```

`specd project status --graph` surfaces the same freshness signal. When `stale` is true, or health reasons include `CONTENT_KNOWN_STALE`, run `specd graph index` before trusting search or impact results. Symbol absence is not proof that a symbol does not exist while coverage or freshness is incomplete.

### Compact Default Output (`text`, `json`, `toon`) & Progressive Disclosure

`specd graph search`, `specd graph impact`, and `specd graph hotspots` emit a unified compact view by default where `json` and `toon` serialize the exact same flat, tabular-friendly object:

- **Universal reusable selectors:** symbols are identified by `<projectRelativePath>:<kind>:<qualifiedIdentifier>` (e.g. `packages/sdk/src/orchestration/run-graph-impact.ts:function:runGraphImpact`) alongside `line`, ready to pass directly into `specd graph impact --symbol`.
- **Cross-category `otherMatches`:** when `graph search` filters to a subset of categories (`--symbols`, `--files`, `--specs`, `--documents`), up to 5 deduplicated matches per non-requested category are surfaced under `otherMatches` so parser/indexing gaps never hide relevant hits.
- **Orthogonal `--depth` and `--all-files` in `graph impact`:** `--depth <n>` (default `3`) controls traversal depth for risk, counts, workspace breakdown, and specs, while `depth = 1` callers are always shown in full and `depth >= 2` transitives default to top 5 + workspace summary unless `--all-files` is passed.
- **Actionable ambiguity:** ambiguous `graph impact --symbol` queries emit `status: "ambiguous"`, `directionApplied: false`, and exact retry commands for each candidate selector.
- **Opt-in metadata:** pass `--docs` for cleaned symbol comments or `--detailed` for the full extended SDK payload (`logicalTarget`, `declarations`, `publicBindings`, `semanticCounts`, `physicalEvidence`, `coveringSpecs` evidence trees).

---

## 3. Semantic File Categories & Boundary Pruning

Codebases contain diverse types of files: production source code, unit and integration tests, fixtures, mocks, and third-party vendor code. Treating test files and fixtures identically to production source creates significant noise:

- Blast-radius impact analysis traverses through test assertions, treating test suites as downstream callers or intermediate bridges connecting unrelated modules.
- Architectural hotspot ranking inflates coupling scores with test helpers and fixtures.
- Symbol search buries production implementations under mock classes and test utilities.

To solve this, SpecD provides a **three-tier semantic category model**:

| Category      | Description                                                          | Default Behavior                                                                             |
| :------------ | :------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| **`source`**  | Core production source code.                                         | Admitted by default in all queries, impact traversals, and hotspot rankings.                 |
| **`test`**    | Test suites, specs, fixtures, integration tests, and test utilities. | Excluded by default from blast-radius impact analysis, hotspot rankings, and search results. |
| **`ignored`** | Vendored dependencies, generated mock data, and test fixtures.       | Excluded by default from blast-radius impact analysis, hotspot rankings, and search results. |

### Configuration & Glob Patterns

File categorization is configured via `specd.yaml` at both the project root level and per-workspace level:

```yaml
graph:
  testPaths:
    - '**/*.test.*'
    - '**/*.spec.*'
    - '**/tests/**'
    - '**/__tests__/**'
  ignorePaths:
    - '**/vendor/**'
    - '**/fixtures/**'
    - '**/mocks/**'
```

Per-workspace overrides take precedence when defined:

```yaml
workspaces:
  core:
    path: packages/core
    graph:
      testPaths:
        - 'test/**'
      ignorePaths:
        - 'fixtures/**'
```

#### Built-in Default Patterns

When `testPaths` or `ignorePaths` are omitted from configuration, SpecD applies the following built-in glob pattern defaults:

- **Default Test Patterns:** `**/*.test.*`, `**/*.spec.*`, `**/tests/**`, `**/__tests__/**`
- **Default Ignore Patterns:** `**/vendor/**`, `**/fixtures/**`, `**/mocks/**`

#### Classification Precedence

During graph indexing, file paths are matched relative to the workspace root using fast glob matching:

1. If the path matches `ignorePaths` (or default ignore patterns), the file is categorized as **`ignored`**.
2. If the path matches `testPaths` (or default test patterns), the file is categorized as **`test`**.
3. Otherwise, the file is categorized as **`source`**.

### Traversal Boundary Pruning in Impact Analysis

When executing `specd graph impact`, BFS traversal enforces strict semantic isolation:

- By default, traversal admits only files and symbols in the `source` category.
- When an edge would traverse into a `test` or `ignored` file, BFS traversal **prunes the path before crossing the boundary**.
- Pruning at the boundary prevents test files from acting as "bridges" that connect unrelated production components, ensuring blast radius reflects actual runtime dependencies.

### Command Flags & Omission Notices

All graph query commands support flags to include non-source categories when needed:

- **`--include-tests`**: Includes `test` category files alongside `source`.
- **`--include-ignored`**: Includes `ignored` category files alongside `source`.
- **`--all`**: Admits all categories (`source`, `test`, and `ignored`).
- **`--category <categories>`**: Restricts results strictly to the designated category or comma-separated list (e.g. `source,test`).

#### Omission Notices in Human & Structured Output

When test or ignored files are omitted by default filters:

- **Compact text output (default):** Prints an omission notice at the bottom:
  ```text
  ℹ Excluded: 12 test files (--include-tests / --include-ignored / --all)
  ```
- **Compact JSON / TOON output (default):** Includes an `omitted` object reporting non-zero omitted counts:
  ```json
  "omitted": {
    "tests": 12
  }
  ```
- **Detailed text output (`--detailed`):** Prints:
  ```text
  ℹ Excluded from results: 12 test files. Use --include-tests, --include-ignored, or --all to view them.
  ```
- **Detailed JSON / TOON output (`--detailed`):** Includes an `omittedCounts` object:
  ```json
  "omittedCounts": {
    "tests": 12,
    "ignored": 0
  }
  ```

---

## 4. Multi-Modal Codebase Search (`specd graph search`)

`specd graph search "<query>"` searches four categories. With no category flag it searches all of them. Pass one or more of `--symbols`, `--files`, `--specs`, and `--documents` to narrow the search. `--file` filters symbols, source files, and documents by path and supports `*` wildcards. A wildcard matches the canonical graph path or `projectRelativePath`. `--limit` defaults to `10` results per category. `--snippet` adds preview text in `text`, `json`, and `toon`. `--spec-content` includes full spec bodies and requires `--format json` or `--format toon`.

### 1. Symbol Search (`--symbols`)

Searches for definitions of classes, functions, methods, interfaces, types, variables, and properties:

```bash
# Search for symbol by name
specd graph search "ArchiveRepository" --symbols --format toon

# Filter by symbol kind (function, class, method, variable, type, interface, enum, property)
specd graph search "validate" --symbols --kind function,method --format text

# Filter by workspace
specd graph search "ConfigLoader" --symbols --workspace core --format toon
```

Symbol search follows **public bindings and re-exports**. A declaration in an internal module that is re-exported from a barrel (for example `packages/core/src/public.ts`) is one logical symbol. Text output lists the declaration and any matched public export as `matched export: <surface>::<exportedName>`.

#### Cross-Language Property Normalization

Container properties and state members are normalized to `SymbolKind.Property` across all supported languages:

- **TypeScript**: Interface property signatures, class property definitions/field declarations, and enum members.
- **Go**: Struct field declarations in `struct_type`.
- **Python**: Class-level attribute assignments, dataclass fields, and Protocol annotations.
- **PHP**: Class/trait property declarations, class constants (`const`), and enum cases (`enum_case`).

#### Kind-Tiered Ranking Tie-Breaker

When multiple symbol candidates share identical textual relevance and identity match strength, SQLite search applies a deterministic kind-prominence tie-breaker:

- **Tier 4**: `class`, `interface`
- **Tier 3**: `function`, `method`
- **Tier 2**: `type`, `enum`
- **Tier 1**: `variable`, `property`

This ensures that foundational types and callable routines are not displaced by high-volume fine-grained fields and properties during broad keyword queries.

### 2. Source File Content Search (`--files`)

Tokenized full-text search over indexed source files. Each compact hit reports the file plus `line`, `col`, and `text`. Source ranges and snippets treat LF and CRLF as equivalent line breaks. A lone CR stays inside the line and is not a line break. `--snippet` adds a preview block labeled `snippet @ L<start>-L<end>`:

```bash
specd graph search "expandForShell" --files --snippet --format text
```

### 3. Specification Search (`--specs`)

Discovers normative requirements and capabilities defined across your workspace specs:

```bash
# Find specs covering a concept
specd graph search "lifecycle hooks" --specs --format text

# Include full specification requirement markdown
specd graph search "archive pattern" --specs --spec-content --format toon
```

### 4. Document Search (`--documents`)

Searches markdown documentation, guides, architecture notes, and ADRs across workspaces:

```bash
# Search repository documentation
specd graph search "cascade resolution" --documents --snippet --format text

# Scope document search to a specific workspace
specd graph search "plugins" --documents --workspace cli --format text
```

### Advanced Scoping and Exclusion Filters

Refine search results in large monorepos with path and workspace exclusions:

```bash
# Exclude test files
specd graph search "createChange" --symbols --exclude-path "*:test/*" --exclude-path "*.spec.ts"

# Exclude specific workspaces
specd graph search "storage" --symbols --exclude-workspace public-web --exclude-workspace mcp
```

---

## 5. Blast Radius & Impact Analysis (`specd graph impact`)

Before modifying a file or refactoring a symbol, developers and AI agents must assess the **blast radius**—the transitive set of files, symbols, specifications, and processes that could break as a result of the change.

```bash
specd graph impact [options]
```

### Target Types

`specd graph impact` supports four types of targets:

#### 1. Symbol Impact (`--symbol <name>`)

Traces all callers, importers, and consumers of a specific symbol:

```bash
specd graph impact --symbol "resolveCliContext" --direction dependents --format toon
```

#### 2. File Impact (`--file <path>`)

Analyzes the impact of changes to a file. Supports workspace-canonical paths (`core:src/model.ts`), config-relative paths (`packages/core/src/model.ts`), and absolute paths:

```bash
specd graph impact --file "packages/core/src/application/specd-config.ts" --direction dependents --format toon
```

#### 3. Aggregated Multi-File Impact

Pass multiple `--file` arguments to analyze the cumulative blast radius of an entire multi-file changeset:

```bash
specd graph impact \
  --file "packages/core/src/domain/entities/change.ts" \
  --file "packages/core/src/application/use-cases/edit-change.ts" \
  --direction dependents --format toon
```

#### 4. Specification Impact (`--spec <id>`)

Determines what implementation code realizes a spec, what other specs depend on it, and what processes are affected:

```bash
specd graph impact --spec "core:core/transition-change" --direction dependents --format toon
```

The spec id is `workspace:capability-path` (the same id used by `specd specs show`).

#### 5. Public Export Route Impact (`--export <name> --from <surface>`)

Analyzes one exported name on a public file surface. `--export` and `--from` are required together, and they cannot be combined with `--file`, `--symbol`, or `--spec`.

`<surface>` is a file, not a package name. Use a workspace-canonical path (`core:src/public.ts`) or a config-relative path (`packages/core/src/public.ts`):

```bash
specd graph impact --export "SpecdConfig" --from "core:src/public.ts" --direction dependents --format toon
```

---

Pass exactly one selector: `--file` (repeatable), `--symbol`, `--spec`, or `--export` with `--from`.

### Traversal Directions

- **`dependents` (default, alias `upstream`):** Who depends on the target — callers and other consumers. This is the blast radius ("who breaks if I change this?").
- **`dependencies` (alias `downstream`):** What the target depends on — callees and used types ("what does this code need?").
- **`both`:** Both directions.

```bash
# Check upstream dependencies of a command
specd graph impact --file "packages/cli/src/commands/project/update.ts" --direction dependencies --format text
```

### Traversal Depth & Filtering

- **Depth (`--depth <n>`):** Controls how many levels of transitive dependencies to traverse (default: `3`).
- **Result Type Filter (`--type files,symbols,specs`):** Restricts impact results to specific entity types.
- **Kind Filter (`--kind <kinds>`):** Restricts impacted symbols to specific kinds (e.g. `--kind function,method`).
- **File Category Filter (`--category <categories>`, `--include-tests`, `--include-ignored`, `--all`):** Restricts or widens traversal admission across file categories. Default admits only `source` files and prunes traversal before crossing into test or ignored files.

---

### Risk Classification Model

`riskLevel` is computed from dependent counts, not from package names:

| Risk           | Condition                                                     |
| :------------- | :------------------------------------------------------------ |
| **`CRITICAL`** | 20 or more total dependents, or 3 or more execution processes |
| **`HIGH`**     | 6 or more direct dependents, or 10 or more total dependents   |
| **`MEDIUM`**   | 3 or more direct dependents, or any indirect dependents       |
| **`LOW`**      | Anything smaller                                              |

Direct dependents are depth 1. Total dependents include later depths. Record `HIGH` and `CRITICAL` findings in `design.md` before changing the target. Hotspot ranking uses the same levels with a separate score (see below).

---

## 6. Architectural Hotspots (`specd graph hotspots`)

Hotspot analysis ranks symbols by structural coupling. The default view keeps kinds `class`, `method`, and `function`, score of at least 1, risk of at least `MEDIUM`, and the top 20 results. Symbols with no direct callers are omitted unless you pass `--include-importer-only`.

```bash
specd graph hotspots --min-risk HIGH --exclude-path "*:test/*" --format text
```

Each entry reports `score`, `directCallers` (same workspace), `crossWorkspaceCallers`, `fileImporters`, and `riskLevel`.

The score is:

```text
(same-workspace callers × 2)
+ (cross-workspace callers × 4)
+ importer contribution
+ hierarchy weight
```

Hierarchy weight is `(extenders × 3) + (implementors × 4) + (overriders × 2)`. Importer contribution is the file's importer count only for importer-only symbols; otherwise it is capped by the caller count.

### Hotspot Options

- `--min-risk <level>`: `LOW`, `MEDIUM`, `HIGH`, or `CRITICAL`. Default: `MEDIUM`.
- `--min-score <n>`: Minimum score. Default: `1`.
- `--limit <n>`: Maximum results. Default: `20`.
- `--kind <kinds>`: Replaces the default kind set (`class,method,function`). It does not merge with it. Example: `--kind interface,type`.
- `--include-importer-only`: Include symbols whose score comes only from file importers.
- `--docs`: Include cleaned symbol comments in compact output.
- `--detailed`: Return full extended SDK hotspot entries across `text`, `json`, and `toon`.
- `--config <path>` / `--path <path>`: Mutually exclusive; `--path` and no-config fallback are bootstrap-only modes rather than normal configured mode.
- `--include-tests`: Include test category files in caller metrics and candidate rankings.
- `--include-ignored`: Include ignored category files in caller metrics and candidate rankings.
- `--all`: Include all categories (`source`, `test`, `ignored`).
- `--category <categories>`: Restrict candidates and caller metrics strictly to designated category or comma-separated list (e.g. `source,test`).
- `--workspace <name>`, `--exclude-workspace <name>`, `--file <path>`, `--exclude-path <pattern>`: Scope the ranking. Repeat `--exclude-path` and `--exclude-workspace`.

---

## 7. Implementation Coverage & Diagnostics

Indexing checks persisted spec-to-code links (`COVERS_FILE`, `COVERS_SYMBOL`) and prints `coverage diagnostics` on `specd graph index` when a link cannot be resolved:

```text
coverage diagnostics:
  core:core/storage: packages/core/src/domain/entities/change.ts#Change (SYMBOL_NOT_FOUND)
```

Reasons:

- **`FILE_NOT_INDEXED`:** The linked file is missing from the index (excluded, ignored, or not parsed).
- **`SYMBOL_NOT_FOUND`:** The file is indexed, but no symbol has that name.
- **`SYMBOL_AMBIGUOUS`:** More than one logical symbol in the file has that name.

`specd graph stats` reports whether coverage is complete and how many inputs are `indexed`, `excluded`, `unsupported`, `parse-failed`, or `partial`. It does not list per-link diagnostic reasons. Re-run `specd graph index` to see those.

---

## 8. The Graph-First Protocol for Agents & Developers

All AI coding assistants and developers in a SpecD repository follow the **Graph-First Protocol**:

```text
                  ┌───────────────────────────────┐
                  │ 1. Check Freshness            │
                  │    specd project status       │
                  └───────────────┬───────────────┘
                                  │
                                  ▼
                  ┌───────────────────────────────┐
                  │ 2. Re-index if stale          │
                  │    specd graph index          │
                  └───────────────┬───────────────┘
                                  │
                                  ▼
                  ┌───────────────────────────────┐
                  │ 3. Discover Symbols & Docs    │
                  │    specd graph search         │
                  └───────────────┬───────────────┘
                                  │
                                  ▼
                  ┌───────────────────────────────┐
                  │ 4. Pre-calculate Blast Radius │
                  │    specd graph impact         │
                  └───────────────┬───────────────┘
                                  │
                                  ▼
                  ┌───────────────────────────────┐
                  │ 5. Document in design.md      │
                  │    Record affected areas      │
                  └───────────────────────────────┘
```

1. **Never use blind lexical grep as a first resort.** Text searching across thousands of files pollutes LLM context and misses semantic dependencies.
2. **Check Index Freshness:** Ensure the graph is fresh with `specd project status --graph`. If stale, run `specd graph index`.
3. **Discover Exact Definitions:** Use `specd graph search "<symbol>" --symbols` to locate files and declaration signatures. Use `--documents` to locate relevant design guidelines.
4. **Calculate Blast Radius:** Before proposing changes in `/specd-design`, run `specd graph impact` on the target symbols and files.
5. **Attach Evidence to Design:** Record affected callers, risk levels, and affected workspaces directly into `design.md` under `## Affected areas`.

---

## 9. Practical Playbooks

### Playbook 1: Safe Refactoring of a Shared Function

1. Search for the function definition:
   ```bash
   specd graph search "expandPattern" --symbols --format toon
   ```
2. Determine who calls it across workspaces:
   ```bash
   specd graph impact --symbol "expandPattern" --direction dependents --format toon
   ```
3. If risk is `HIGH` or `CRITICAL`, inspect the callers before changing the parameter types or return value.

### Playbook 2: Spec-Driven Impact Analysis

1. Before modifying an existing capability spec, discover all implementation files linked to it:
   ```bash
   specd graph impact --spec "core:core/change-manifest" --direction dependents --format toon
   ```
2. Review the affected source files and dependent specs to ensure proposed changes do not violate upstream contracts.

### Playbook 3: Discovering Architecture & Design Guidelines

1. Search across all workspace markdown documentation without opening individual folders:
   ```bash
   specd graph search "token budget" --documents --snippet --format text
   ```
2. Read the matching guide section instead of scanning the repository by hand.

### Playbook 4: Cross-workspace dependency audit

1. See what a package consumes outside its own files:
   ```bash
   specd graph impact --file "packages/cli/src/commands/graph/impact.ts" --direction dependencies --format toon
   ```
2. Drop test files when ranking where to add tests or split a module:
   ```bash
   specd graph hotspots --workspace core --min-risk HIGH --exclude-path "*:test/*" --exclude-path "*.spec.ts" --format toon
   ```

---

## 10. Output Paths & Selectors: Canonical Identities vs. Project-Relative Paths

When interacting with the SpecD Code Graph via the CLI or AI agent tools, file locations appear in two distinct forms:

- **Canonical selectors (`<workspace>:<relPath>`):** Stable, language-agnostic identifiers used for precise graph queries (e.g. `--file core:src/kernel.ts`).
- **Project-relative paths (`projectRelativePath`):** Standard filesystem paths relative to the repository root containing `specd.yaml` (e.g. `packages/core/src/kernel.ts`). Consistently emitted across all CLI outputs (`text`, `json`, `toon`) for direct consumption by developers and AI agents.

### Path Representations in Query Results

In structured outputs (`--format json` or `--format toon`), file locations are reported via `projectRelativePath`:

- **`graph search`:** Every matching symbol, source file, spec, and document entry reports `projectRelativePath`.
- **`graph hotspots`:** Ranked hotspots report `projectRelativePath` identifying the exact file containing the hotspot symbol.
- **`graph impact`:** The analysis root reports `projectRelativePath` (or `projectRelativeTargets` for multi-file impact), and all impacted files and symbols provide `projectRelativePath`.
