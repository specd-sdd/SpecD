---
title: Code graph
description: Package reference for `@specd/code-graph` — indexing, search, impact analysis, and graph health.
sidebar_position: 1
---

# Code graph

Package reference for `@specd/code-graph` — indexing, search, impact analysis, and graph health.

> **Hosts:** start at [SDK](../sdk/index.md) and import `@specd/sdk` only. Use this section when you need graph package semantics or are extending graph behaviour inside the monorepo.

## Logical references

### Identity and adapter contract

Code Graph deliberately separates physical declaration evidence, lexical bindings,
and stable logical targets. The mapping is partial: a physical declaration may have no
logical target, and one logical target may have several declaration occurrences.
Declaration form (`signature`, `definition`, `implementation`, or `synthetic`) is
evidence and never changes the logical ID.

Every language adapter classifies parser syntax before graph emission:

| Role              | Graph representation                               |
| ----------------- | -------------------------------------------------- |
| `logical`         | Physical declaration plus stable logical target    |
| `lexical-binding` | Scope-bound binding and optional physical evidence |
| `physical-only`   | Navigable range evidence with no logical target    |
| `unsupported`     | No declaration or binding emitted                  |

Calls use the innermost eligible callable whose complete half-open parser range
contains the call. A local binding or merely preceding symbol can never become a
caller. If containment cannot be proved, the caller remains unresolved.

Tree-sitter nodes, fields, ranges, and ancestry are authoritative for source
structure. Whole-file regex must not decide declarations, imports, bindings, calls,
construction, types, hierarchy, owners, scopes, callers, or arguments. Regex is
permitted only for auxiliary manifests, bounded tokenization inside a parser-proven
node, or a documented grammar compatibility branch anchored to such a node.
Framework rules inspect proven call nodes and literal arguments.

When adding an adapter, maintainers must:

1. Declare its callable kinds and parser-authoritative policy.
2. Implement all four classification outcomes before symbol creation.
3. Use exact half-open ranges and canonical logical owners.
4. Define language-proven declaration grouping; only the same non-empty proven group
   key may merge declarations. Missing, empty, or conflicting evidence stays ungrouped.
5. Emit import relations only after one indexed target is proven; retain unresolved
   syntax as evidence without choosing a first candidate or raw specifier.
6. Pair every imported hierarchy relation with exactly one shared fact carrying the
   same target, parser range, and import-resolution provenance.
7. Prepare manifest and build metadata once in immutable session state. Pass 2 must
   perform no filesystem reads or adapter-instance cache lookup.
8. Keep unsupported dynamic behavior unresolved.
9. Add registry conformance fixtures for optional/chained/computed/generic syntax,
   nesting, multiline and same-line ranges, comments/strings, unresolved imports,
   imported hierarchy, and Pass 2 I/O isolation, declaring unsupported cases explicitly.

An adapter is a required core plus optional **facets**: groups of resolution services
(package resolution, relative imports, qualified names, symbol-reference syntax, and
re-export linking) that an adapter exposes only when it supports them. The indexer reads
every language-specific resolution fact from those facets, so a new language needs only a
new adapter. The facet members, their I/O rules, how a package import resolves across
workspaces, registration validation, and a step-by-step checklist are in
[Language adapters](./language-adapters.md).

Code Graph owns semantic symbol identity and resolution. A `LogicalSymbol` groups the
declaration occurrences that the source language defines as one target while retaining
their existing location-backed `SymbolNode` identities. Its canonical identity uses
structured workspace, surface, owner, name, symbol-space, and member-form fields; it
is delimiter-safe, case-preserving, round-trippable, and independent of source ranges.

`PublicBinding` and `LocalBinding` are first-class routes to logical targets. They keep
public aliases, re-export chains, lexical scope, shadowing, and ordered
`ResolutionStep` provenance instead of collapsing routes into relation metadata.

The provider exposes single and batch logical-reference operations:

```typescript
const result = await provider.resolveSymbolReference({
  workspace: 'core',
  requested: 'createKernel',
  publicSurface: 'core:src/public.ts',
})

const results = await provider.resolveSymbolReferences(requests)
```

A result preserves the request and reports graph health, relevant index coverage, a
stable reason code, zero or one canonical target, deterministic candidates, and the
proven path. Status has conservative semantics:

| Status       | Meaning                                                                        |
| ------------ | ------------------------------------------------------------------------------ |
| `resolved`   | Exactly one target is proven by declaration, binding, or hierarchy evidence.   |
| `ambiguous`  | Multiple valid targets remain; none is selected.                               |
| `unresolved` | Evidence is stale, incomplete, unsupported, runtime-only, or otherwise unsafe. |
| `missing`    | Current targeted input and complete coverage prove the reference is absent.    |

Resolution never promotes a same-name search hit, fuzzy match, or delimiter-split
suffix into a target. Stable reason families include `GRAPH_*`, `COVERAGE_*`,
`REFERENCE_*`, `AMBIGUOUS_*`, and `RUNTIME_UNSUPPORTED`. Infrastructure and storage
generation failures throw instead of masquerading as link outcomes.

For inherited members, hierarchy edges lead from the addressed owner to ancestor
owners. The resolver looks up the requested member beneath each reached owner and
uses the nearest depth that provides evidence; reaching an owner is not itself member
evidence. Equal-precedence inherited members remain ambiguous, and cycles are bounded.

The built-in TypeScript, Python, Go, and PHP adapters derive declaring owners from
language syntax before constructing member identities; parser-local IDs and optional
`SymbolNode.parentId` values are never canonical owners. Each adapter owns its language
rules for base clauses, receiver types, interface satisfaction, namespaces, and
unsupported build-dependent choices. An adapter advertises hierarchy support only for
syntax for which it emits matching hierarchy facts and ordered resolution steps.
Imported hierarchy relations are translated to the same logical-owner model during the
indexing session. Each imported edge and shared fact retain an identical resolved target,
parser-derived source range, and import-resolution provenance. Uncertain MRO, method-set,
trait-conflict, or build-context choices remain unresolved.

## Public and canonical impact

After conservative reference resolution selects a canonical target,
`getExactPublicBinding` retrieves its public route by the complete surface, exported
name, symbol space, and target identity. This lookup uses structured binding indexes;
it is not ranked, paginated discovery search, so a common export name cannot hide the
selected route behind a result limit. `analyzePublicBindingImpact` then returns both
`bindingImpact` (consumers of that route) and `canonicalImpact` (all consumers of the
logical implementation), plus the binding, target, and path. Ordinary symbol impact
resolves the canonical target first and deduplicates traversal by logical identity.
Ambiguous targets are surfaced rather than merged. `canonicalImpact` aggregates consumers
by logical target with `semanticCounts`, so one caller of several overload declarations is
counted once, while `bindingImpact` stays an exact physical view of the route.

Covering specs for symbol impact are looked up through logical targets: the target's own
declarations are part of the coverage frontier at depth 0, and reached declarations are
mapped to their logical targets in one bounded batch. The reverse coverage lookup is
skipped only when no declaration in that frontier has a logical target. Spec impact reads
`COVERS_SYMBOL` the same way, expanding each logical target to its declarations.

Surface, exported name, and symbol space identify a public export slot. Individual
route IDs additionally include the proven canonical target, so two modules exposing
the same slot remain separate bindings and resolution reports both instead of keeping
the last indexed route.

## Unified search

`CodeGraphProvider.search(input)` is the authoritative host-facing operation for
symbols, indexed source files, specs, and documents. Code Graph expands the query,
fetches bounded backend candidates, applies workspace/path/kind filters, ranks
case-exact structured identities and bindings before normalized, prefix, component,
or generic content matches, groups declarations by
logical target, suppresses duplicate declaration-name occurrences, refills file
limits, and returns deterministic category order. Hosts do not combine the
compatibility-level category methods themselves.

Source matches are located from persisted content and preserve the original text plus
a zero-based, half-open occurrence range. An optional snippet and its range are
separate. Same-range provenance collapses in the order `full-query`, `raw-token`,
`expanded-token`. Code Graph applies the symbol-category limit before suppression.
Suppression compares only the `selectionRange` of symbol groups that remain visible;
a symbol omitted by the limit does not hide its source occurrence. Calls, comments,
strings, and other matches inside a visible symbol's complete construct range remain.

`SourceFileSearchResult` groups ordered `SourceContentMatch` values under one canonical
file and reports `totalMatches` plus `omittedMatches` from the complete visible match
set. After suppression, general and wildcard searches order occurrences by
`full-query`, `raw-token`, and `expanded-token`, then by source range inside each tier;
only then do they retain ten occurrences per file. An exact canonical,
config-relative, or absolute file selector is normalized by Code Graph, retains every
occurrence, and orders the exhaustive result by source range for file inspection.
Symbol groups keep every public binding for structured discovery
and separately identify only the bindings directly matched by the query. The public
semantic tiers reserve declaration matches for proven logical targets; a case-exact
targetless hit is reported as `exact-local-symbol` after logical-component matches.
The result exposes curated semantic/search contracts; backend candidate
pages, cursors, and trigram details remain internal Store concerns. Search remains a
discovery API and does not itself prove resolution.

An exact canonical logical ID is also a direct semantic candidate, including for a
non-exported target with no text hit. For source files, Code Graph consumes the complete
stable candidate cursor, applies suppression and final semantic scoring to every visible
file, and only then applies the requested file limit; an earlier weak page therefore
cannot hide a later full-query match.

Impact selector resolution is a separate exact operation. It returns `resolved`,
`ambiguous`, or `missing`; bare names try case-sensitive exact lookup and then
case-insensitive exact lookup only when necessary. Ambiguity is sorted, capped at ten
displayed candidates with a total count, and never initiates traversal. Prefix and
substring discovery results cannot become impact targets.

## File-impact coverage

Logical symbol impact begins from every declaration of the resolved logical target.
Traversal remains physical over `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `EXTENDS`,
`IMPLEMENTS`, and `OVERRIDES`, then projects reached declarations back to logical
targets. Results report semantic counts separately from physical occurrence and edge
evidence. Exact declaration impact does not widen to sibling declarations.

File and multi-file impact include ordered `coveringSpecs`. Code Graph batches reverse
file and symbol coverage, assigns each affected resource its shallowest traversal
depth, and folds one spec with its minimum depth and distinct evidence. Depth zero is
direct coverage; larger depths are blast-radius coverage. File-only evidence remains
valid when no `COVERS_SYMBOL` relation exists.

## Coverage, health, and repair

Implementation coverage is rebuilt from canonical persisted spec links whenever code,
persisted implementation state, or a forced generation changes. `COVERS_SYMBOL` always
targets a logical symbol ID; it never targets a declaration-occurrence ID. A link with a
missing file, missing symbol, or ambiguous symbol is reported as diagnostic evidence and
does not fall back to file coverage.

The same rule applies after physical impact traversal: coverage projection contains only
mapped logical IDs. An all-physical-only result produces an empty logical frontier, skips
the symbol-coverage query, and never substitutes a physical ID.

`graph index --force` clears every logical-generation input, including coverage hashes,
semantic facts, observations, and freshness metadata, then reconsiders every selected
input. If indexed coverage names a missing persisted file or document, graph health is
non-current and reports `GRAPH_CONTENT_INCONSISTENT`; run a forced reindex to recover.

Indexing persists an `IndexCoverage` outcome for every considered source target:
`indexed`, `excluded`, `unsupported`, `parse-failed`, or `partial`, with content hash,
reason, and adapter capabilities. It also persists generation-tagged observations for
files, documents, aggregate specs, and repository inputs.

Health assesses graph-visible inputs by workspace and reports mode, state, latch, and
stable reasons:

- `vcs` groups workspaces by repository and evaluates normalized visible staged,
  unstaged, untracked, deleted, and rename-side changes once
- `filesystem` uses persisted membership and mtime/size stamps, hashing only changed
  stamps and refreshing equal-content metadata
- `hybrid` adds filesystem observation for configured inputs outside VCS-ignore
  visibility

Graph exclusions, workspace allowed paths, gitignore policy, and explicit input
channels share one visibility service. Excluded-only changes do not stale a workspace.
States use stale-over-unknown-over-current precedence. Stale workspace and aggregate
latches are monotonic within a generation and clear only after successful indexing;
unknown transient failures remain retryable. Targeted reference assessment reads only
the addressed file or public surface plus every declaration file contributing to a candidate,
in one deduplicated batch. Absence becomes `missing` only with current complete
evidence and otherwise remains `unresolved`. Aggregate health reads persisted coverage
counts by status. Indexed, excluded, and explicitly unsupported targets are terminal
aggregate outcomes; parse-failed or partial evidence makes the aggregate proof boundary
non-current instead of inferring completeness from an index timestamp. Targeted
resolution still retains the exact excluded or unsupported outcome for its addressed file.
Discovery, metadata, read, or hashing failures are unknown evidence, not content
differences: health reports `CONTENT_UNKNOWN` and does not set stale latches unless an
independent proven mismatch exists.

Derivation fingerprints include normalized content hashes for package/build inputs
such as package/tsconfig, Python project, Go module/workspace, and Composer manifests.
Changing one therefore invalidates resolution evidence even when source files do not.

### File size gate and memory bounds

Before reading candidate file contents into memory, the indexing engine probes each file's size with filesystem stat calls:

1. **Size evaluation:** If a file's byte size strictly exceeds the effective `maxFileBytes` (default: 256 KiB) and the path is not exempt by `largeFilePaths`, the file is skipped with coverage status `unsupported` and reason `file-too-large`.
2. **I/O avoidance:** Skipped files are never read into memory, never hashed, and never passed to language adapters. No `File` or `Symbol` graph nodes are created for them.
3. **Failures and diagnostics:** A file that fails to be analysed is reported in `errors` and as `parse-failed` coverage, and every normal incremental run retries it. Package-resolution and re-export-linking problems are reported in `diagnostics`, apart from `errors`. Neither keeps the stale latches set once the run commits.
4. **Tracking & Metrics:** Results report `filesSkippedForSize`, `largestSkippedForSize`, and `sizeExemptAnalysed`. In incremental runs, shrinking a previously skipped file automatically indexes it, while growing past the limit removes prior nodes and counts the file in `filesRemoved`.

### Per-file parser-resource epoch & yield-after-close

Tree-sitter parser allocations and AST trees allocate native memory outside the V8 heap (~3 KB per source byte). To prevent memory exhaustion during long indexing runs:

1. **Bounded Resource Scope:** Each file's analysis occurs within a strictly scoped `ParserResourceScope`. Language adapters register their native AST tree instances via `session.parserResources.register(tree, () => tree.delete())`.
2. **Deterministic Epoch Closure:** When parsing and symbol extraction for a file finishes — or fails with an error — `closeParserResourceEpoch` runs immediately:
   - All registered resources in the scope are disposed in reverse (LIFO) registration order.
   - If `globalThis.gc` is available (e.g. via `--expose-gc` in the isolated worker), garbage collection is triggered to reclaim native binding wrappers.
   - Any disposal failures emit a `ResourceDisposalFailedEvent` and do not abort the indexing run.
3. **Yield-After-Close Rule:** The indexer yields execution to the Node.js event loop (`await setImmediate()`) after closing each file's epoch. This yield allows the V8 runtime and libuv threadpool to run asynchronous finalizers and reclaim external native memory before the next file begins parsing. Max parser scope size remains 1 across all file transitions.

## Bulk indexing

One `IndexWriteSession` owns each index generation. Indexing prebuilds lookup maps,
writes bounded chunks of nodes, facts, observations, and deduplicated relations,
validates endpoints in batches, rebuilds semantic and source-content indexes once,
then atomically commits. Failure rolls back the session and leaves the prior
generation readable; no partially indexed state or prematurely cleared freshness
latch is exposed.

`IndexResult.phaseMetrics` reports counts and elapsed milliseconds for import
resolution, dependency facts, adapter relations, re-exports, hierarchy/overrides,
persistence, and the final search-index rebuild. Coverage hashes participate in the
incremental diff even for non-text targets without File/Document nodes. A fully
unchanged run processes no files, constructs no relations, and skips the FTS rebuild.
Matching persisted mtime/size observations reuse the indexed content hash; a stamp
change triggers hashing, and equal content remains skipped after the observation refresh.
When content changes, the indexer hydrates unchanged persisted symbols and reference
facts, then re-extracts only the changed target and its transitive importer, dependency,
hierarchy, and public-route closure. Unrelated files are not parsed. Persistence timing
includes only non-search transactional work; search-index timing is zero when no rebuild
is requested.

New files also invalidate existing importers whose previously unresolved syntax can now
resolve. Incremental equivalence is checked across body, move, signature, declaration
group, owner, rename, delete, add, and newly-resolvable mutations using normalized
symbols, mappings, bindings, relations, provenance, and coverage.

Normal provider `open()` is read-only with respect to incompatible storage. The
indexing-specific lifecycle may recreate derived storage, rotate its generation,
re-extract sources, and rebuild search indexes. `IndexResult.fullRebuild` and
`IndexResult.fullRebuildReason` explain that recovery directly. Long-lived providers opened against the old generation must
close and reopen.

### Index lock recovery

Indexing holds an exclusive lock file (`graph/index.lock`). The record is
`{ version: 2, pid, startedAt, token }`, where `startedAt` is the owner's process start
time (omitted where the platform cannot report it); version 1 records are still read.
A process killed by `SIGKILL`, an out-of-memory kill, or a power loss therefore no longer
blocks the graph forever:

- A lock is **live** when its pid answers a signal-0 probe (`EPERM` still counts as alive)
  and the recorded start time, when both exist, matches the running process. It is
  **stale** when the pid is gone (`ESRCH`), the start time differs (pid reuse), or the
  file is unreadable and older than 10 seconds.
- Acquiring over a stale lock renames it to a unique sibling file, deletes that sibling
  and retries the exclusive create once. The rename elects exactly one winner; a loser
  reports `GraphBusyError`.
- `assertGraphIndexUnlocked` only throws for a live lock and never removes anything.
- Recovery is reported through the optional `onWarning` callback of the provider
  (`createCodeGraphProvider(config, { onWarning })`, or `openSpecdHost({ options: { graph: { onWarning } } })`)
  and of `runIsolatedGraphIndex`. It never changes results or exit codes.

### Schema shape and recreation

Opening storage checks the schema version before any DDL runs and the column shape of
every ordinary table after it. Storage uses schema version 16, which persists nullable
`files.namespace` and `files.namespace_separator` columns so that files hydrated from the
store contribute their qualified names during incremental indexing without needing
re-analysis. Hydration also stores compact analysis even when the persisted file has no
namespace, so language and symbols remain available for Pass 2. An existing database at schema version 15 or earlier lacks these columns and
opening it raises a `GraphStorageRecoveryRequiredError` with reason `'SCHEMA_INCOMPATIBLE'`,
exactly like an older version. It is recovered by `graph index` (or `graph index --force`),
which recreates storage and rebuilds the graph. `recreate()` removes only the database
files (`code-graph.sqlite`, `-wal`, `-shm`), leaves `index.lock` alone, and rotates
`storage.epoch`.

### Logical collisions and diagnostics

When two declarations would share one canonical logical id without language-proven
grouping (for example a TypeScript interface merge or same-name classes in different
namespaces), only those declarations stay physical-only. Their owner identity is
retained without declarations, so members keep a resolvable `ownerId` and a computed
`qualifiedName`. `IndexResult.logicalDiagnostics` lists every
`UNGROUPED_LOGICAL_COLLISION` and `CONFLICTING_DECLARATION_GROUP`.

### Package imports across workspaces

An import written as a package specifier resolves only through what the target package
publishes. The adapter's `packageResolution` facet names the package and lists its entry
files (for TypeScript, `package.json` `exports` or `main`, with `dist` mapped to the
indexed `src`; for Python, the module or `__init__` under the project name; for Go, the
package directory of the module path; for PHP, the PSR-4 class file). The indexer then
reads the public bindings of those entries and resolves the imported name. A name no
entry publishes stays unresolved even when a unique symbol with that name exists in the
target workspace, and test files are never entries.

A resolved import persists the binding target, an `import:package` resolution step, and a
file-level `IMPORTS` relation to the entry file. Downstream `USES_TYPE`, `CALLS`, and
`CONSTRUCTS` relations then resolve through the binding exactly as they do for a relative
import, so `graph impact` and hotspots see dependents in other workspaces. Changing a
target workspace re-resolves the files that import from it in the next incremental run.

An unresolved package import creates no relation, binding target, or step.
`IndexResult.importDiagnostics` reports why, with the number of failures (`total`), an exact
count per reason (`no-entry-surface`, `not-exported`, `ambiguous`), and a
bounded sample per reason. An import of a package that no workspace declares (an npm
dependency, for example) is not a failure: it is counted only in `externalPackageImports`. An adapter without the package resolution
facet is listed once in `adaptersWithoutPackageResolution` and is never counted as a failure.
Diagnostics are never persisted and never affect the graph fingerprint.

On partial runs (`graph index --workspace <name>`), the indexer indexes only the requested
workspace subset, but maps package identities and prepares manifests for all configured
workspaces. This ensures that cross-workspace imports from the indexed workspace resolve
identically to a full indexing run. Workspace accessibility is port-driven through
`WorkspaceAccessibilitySource`. If any configured workspace is inaccessible (for example
an external workspace whose repository has not been cloned locally, or when the accessibility probe fails),
the probe failure is non-fatal: the workspace is skipped with a diagnostic in `IndexResult.errors`,
its declared packages remain external (`package-unknown`), and the indexing run continues successfully without failing.

### Imported hierarchy evidence

An imported base, interface or trait produces its physical hierarchy relation together with
one shared hierarchy fact. Both carry the parser range of the written clause expression
(`Base` in `class C(Base)`, the heritage type in `extends ns.Base`, the name in PHP
`extends`/`implements`/`use`), not the range of the whole child declaration, so two bases of
one class never share a range.

PHP also resolves an unqualified hierarchy name to exactly one class-like declaration on the
applicable namespace surface of the same workspace. That fallback runs only when there is no
matching class-like `use` import, including simple, qualified, aliased, and grouped class-like
`use` forms, and after a same-file declaration miss. An unresolved matching class-like `use`
emits no fallback. `use function` and `use const` do not occupy that class-hierarchy step.
A leading-backslash global name such as `\Parent` uses the global-namespace surface and does
not consult a `use` alias of the short name. A relative qualified name such as `Other\Base`,
and a nested leading-backslash name such as `\A\Base`, stay on the qualified-name path.
When the calling file declares a namespace, a relative name such as `Other\Base` is looked
up with the current-namespace prefix. A namespaced caller does not treat `Other\Base` as an
unqualified `Base`.
A qualified-name hierarchy hit with no matching class-like `use` is unique identity resolution
through the exact qualified-name map, including a match in another workspace. Import
provenance kind `import` is written only when a matching class-like `use` resolved to that
hierarchy target. Fallback edges are unique same-workspace resolution and carry no import
provenance. A no-`use` qualified-name edge carries no import provenance. A resolved matching
class-like `use` still writes import provenance.

### Public and local bindings

TypeScript `export { local as alias }`, `export { priv as pub }` and `export default`
bind the exported name to the declaration of the local name (`default` for default
exports). Python publishes module-level names without a leading underscore. Import local
bindings receive their target from the imports resolved in pass 2. Calls resolve only
through import-proven bindings or top-level declarations of the same file, and a
parameter or local declaration that rebinds a called name suppresses the call fact.

### Subset runs

A run that indexes only some workspaces keeps the stored project-global (`root`)
fingerprint and does not compare it, so a later whole-graph run without `--force` is not
mistaken for a derivation mismatch.

SQLite persists and queries semantic identity through structured workspace,
surface, name, space, owner, member-form, and exported-name fields rather than parsing
serialized canonical ids. Both backends version these physical/index contracts;
opening a previous version for normal reads is incompatible, while `graph index`
owns generation rotation and a full rebuild.

Code Graph does not read or mutate change implementation tracking. The
[SDK](../sdk/index.md) combines raw Core tracking with these APIs; delivery hosts only
render that projection.

## Non-blocking SQLite storage architecture

The SQLite backend executes on a dedicated worker thread via Node.js `node:worker_threads`.
Synchronous SQLite transactions, DDL statements, and FTS5 ranking operations run completely
off the host event loop, preventing UI or server freezes during heavy read/write operations.

```text
┌──────────────────────────────────────────────────────────────┐
│ Host Thread (CLI / SDK / Public API)                         │
│   SQLiteGraphStore ──> SQLiteWorkerClient                    │
│                          ├── Request correlation ID map      │
│                          └── Bounded FIFO backpressure queue │
└──────────────────────────────┬───────────────────────────────┘
                               │ Worker MessagePort IPC
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ Dedicated Worker Thread                                     │
│   sqlite-worker.js ──> SQLiteGraphDatabase                  │
│                          ├── better-sqlite3 (synchronous)   │
│                          ├── Prepared statement cache       │
│                          └── Atomic bulk transaction & FTS5 │
└─────────────────────────────────────────────────────────────┘
```

- **Host-side Queue & Backpressure**: Requests are tracked with monotonic IDs in `SQLiteWorkerClient`. When pending requests exceed `maxPendingOperations` (default 256), requests immediately reject with `StoreOverloadError`.
- **Fault & Crash Isolation**: If the worker thread crashes or exits unexpectedly, all in-flight pending operations are immediately rejected with `StoreWorkerError` and the store transitions to a faulted state.
- **Serializable Runtime Descriptors**: Rather than passing un-cloneable loader closures across worker thread boundaries, `SqliteRuntimeDescriptor` provides structured configuration (`modulePath`, etc.).

- [Use cases](./use-cases.md)
- [Services](./services.md)
