# Workspace Integration

## Purpose

`@specd/code-graph` must integrate with specd's multi-workspace system to index code and specs from each workspace individually, while storing everything in a single graph database. This enables cross-workspace impact analysis and ensures file paths are globally unique across workspaces.

## Requirements

### Requirement: FileNode path and workspace semantics

All node identities (Files and Documents) SHALL be globally unique by prefixing the owning workspace name to the relative path:

- **Workspace Identity**: `{workspaceName}:{relativeToCodeRoot}` (e.g. `core:src/index.ts`).
- **Root Identity**: `root:{projectRelativePath}` (e.g. `root:docs/adr/0001.md`).

`root` is a reserved namespace for files discovered via project-global `graph.includePaths` that are not owned by any specific workspace.

If a physical file falls under a configured workspace `codeRoot`, the workspace identity wins. The same file MUST NOT also be persisted under a `root:` identity.

`path` remains the canonical graph identity used by `SymbolNode.filePath`, symbol ids, and persisted relations.

Each node MUST also store its `projectRelativePath` (relative to the project root containing the active `specd.yaml`) to enable user-facing lookups and direct filesystem navigation.

This ensures that two workspaces with identical relative paths produce distinct `FileNode.path` values while still allowing CLI users to resolve file arguments using repository-style paths relative to the active config. The workspace name is the `SpecdWorkspaceConfig.name` from the specd configuration.

### Requirement: Drive letters are not workspace names

Parsing a graph identity MUST NOT treat a Windows drive letter as a workspace name. A string that matches `^[A-Za-z]:[/\\]` or `^[A-Za-z]:$` is a drive-letter path. The character before the first `:` in that string MUST NOT become `{workspaceName}`. This applies to exclusion, hotspot classification, SQLite workspace inclusion, package surfaces, and CLI graph display. A workspace filter of `C` MUST NOT match a drive-letter path or the bare drive letter `C:`.

### Requirement: SymbolNode ID includes workspace

`SymbolNode.id` SHALL include the workspace-prefixed path:

- **`id`** = `{filePath}:{kind}:{name}:{line}:{column}` (e.g. `core:src/index.ts:function:main:1:0`)

This follows naturally from `SymbolNode.filePath` being the `FileNode.path`. The `column` component provides additional disambiguation for overloaded declarations on the same line.

### Requirement: SpecNode workspace field

`SpecNode` SHALL include a `workspace` field:

- **`workspace`** (`string`) — the workspace name this spec belongs to (e.g. `core`, `_global`)

Spec IDs use the format `{workspace}:{specPath}` (e.g. `core:change`, `default:_global/architecture`), matching the format produced by `SpecRepository`. The workspace name prefix in the specPath comes from the workspace's configured `prefix` in `specd.yaml`.

### Requirement: File discovery from codeRoot

For each workspace with a `codeRoot`, the indexer SHALL discover files starting from the workspace's `codeRoot` (an absolute path). The `codeRoot` is provided by `SpecdWorkspaceConfig.codeRoot` from the specd configuration.

Files are discovered per workspace and their paths are prefixed with the workspace name before being stored in the graph. The `discoverFiles` function itself has no workspace knowledge — it accepts a root directory, returns paths relative to that root, and receives the project-relative directory of that root (`pathBase`) so that configured patterns, which are project-relative, are matched against `pathBase` joined with the path below the root. The indexer derives `pathBase` as the path from the project root to the workspace `codeRoot`.

### Requirement: Project-relative file lookup

The graph SHALL support resolving file selectors by a path relative to the project root containing the active `specd.yaml`.

For a configured project:

1. The indexer computes `projectRelativePath` for every indexed file and document from the project root to the file on disk, and denormalizes it onto every extracted symbol.
2. The value is normalized to forward slashes and MUST NOT include a leading `./`.
3. Files outside the project root remain representable by a relative path containing `..` segments.
4. CLI commands and tool hosts that accept file selectors MAY use this field to resolve inputs that do not include a `{workspace}:` prefix.

This lookup is in addition to canonical workspace-prefixed graph identity; it does not replace it.

### Requirement: Workspace ownership is decided by discovery rules

Workspace-level `graph` filters (`allowedPaths`, `excludePaths`, `testPaths`, `ignorePaths`, `largeFilePaths`, `maxFileBytes`) apply to the files a workspace owns. They are matched against the file's `projectRelativePath` (see `core:config` Requirement: Project-relative graph path semantics), not against the path below `codeRoot`.

A workspace is a **candidate** for a physical path when its `codeRoot` contains the path. A candidate is an **owner** of the path when the path passes that workspace's discovery (`.gitignore`, global and workspace exclusions, `allowedPaths`). Candidates are not ranked by `codeRoot` depth or by configuration order: workspaces may legitimately share or nest `codeRoot` values when their `excludePaths` and `allowedPaths` partition the files between them.

A physical path with more than one owner is persisted under one identity per owner and is a probable misconfiguration of `specd.yaml`. It SHALL be reported as a workspace-overlap warning by the indexer (Requirement: Workspace overlap diagnostic in `code-graph:indexer`) and SHALL NOT make indexing fail.

### Requirement: Spec resolution via SpecRepository

The indexer SHALL resolve specs by directly consuming the `SpecRepository` instance from
each orchestrated workspace. For each spec:

1. Enumerate identities via `repo.list()`.
2. Check freshness via `repo.persistedStateHash()` (formerly `specHash`).
3. Load content by concatenating artifacts from `repo.artifact()`. Artifact filenames
   come from `spec.artifacts[].filename` and MUST NOT include metadata or lock
   sidecars. Concatenate artifact contents for hashing: `spec.md` first (if present
   in `artifacts`), then the remaining artifacts in alphabetical order by filename.
4. Load metadata via `repo.metadata()` to extract `title` and `description`. If
   metadata is absent (`null`), `title` defaults to the `specId`, `description` to
   `''`, and `dependsOn` to `[]`. There is no fallback to parsing headings or sections
   from `spec.md`.
5. Load `dependsOn` via `repo.readPersistedDependsOn()`.
6. Load coverage links via `repo.readPersistedImplementation()`.

The indexer SHALL NOT rely on the CLI to precompute these semantics or provide
callbacks. This decouples the indexer from spec storage and respects workspace
prefixes, ownership, and locality as configured in `specd.yaml`.

### Requirement: Cross-workspace import resolution

During Pass 2 (import resolution), the indexer SHALL resolve imports across workspaces:

- **Relative imports** — resolved within the same workspace (same path prefix)
- **Package imports** — the ecosystem-namespaced, manifest-backed package registry (built from each `LanguageAdapter`'s `packageResolution` facet and any `workspaces.<name>.graph.package` overrides) correlates `(ecosystem, normalizedPackageName)` with one or more canonical manifests and their claiming workspaces, allowing resolution across workspace boundaries and across nested workspaces sharing a root manifest. This works for both monorepo and multirepo setups. A package-specifier import resolves its exported name only through the target package's published entry surface and the public bindings of those entry files. The imported name is never searched among the target workspace's symbols.
- **Qualified names** — a fully qualified name that a language declares as a symbol identity (for example a PHP class) resolves to that symbol in any workspace through the exact qualified-name map; a qualified name that only maps to a file resolves through the `qualifiedNameResolution` and `packageResolution` facets of the importing language's adapter using prepared metadata

The in-memory `SymbolIndex` holds symbols from ALL workspaces before Pass 2 begins, enabling cross-workspace resolution. Public bindings of every entry surface, including those reached through barrel chains and other workspaces, are final before the first import is resolved.

A package-specifier import that names a symbol and resolves SHALL produce a cross-workspace binding target, a resolution step, and a file-level `IMPORTS` relation to the entry file that published the name. A package import that names no symbol (for example a Go package import) and resolves SHALL produce the file-level `IMPORTS` relations to the entry files only. Downstream `USES_TYPE`, `CALLS`, and `CONSTRUCTS` relations resolve through that binding exactly as they do for a relative import.

A package-specifier import that does not resolve SHALL produce no relation, binding target, or step. The reason (adapter without the facet, ambiguous package collision, no entry surface, name not exported, or ambiguous export) is a non-persisted diagnostic. An import of a package that no workspace declares in the importing adapter's ecosystem is an external dependency; it produces no relation and is only counted.

A package-specifier import never resolves through a file classified as a test: test files are never package entries, and an exact qualified-name lookup used by an import MUST NOT resolve to a symbol declared in a test file either.

### Requirement: WorkspaceIndexTarget

`IndexOptions` SHALL accept the orchestrated project structure and graph-specific configuration. Every path and pattern in `ProjectGraphConfig` is relative to the project root:

```ts
type WorkspacePackageConfig =
  | false
  | {
      readonly ecosystem: string
      readonly name: string
    }

interface ProjectGraphConfig {
  readonly includePaths?: readonly string[]
  readonly excludePaths?: readonly string[]
  readonly testPaths?: readonly string[]
  readonly ignorePaths?: readonly string[]
  readonly maxFileBytes?: number
  readonly largeFilePaths?: readonly string[]
  readonly workspaces?: ReadonlyMap<
    string,
    {
      readonly allowedPaths?: readonly string[]
      readonly excludePaths?: readonly string[]
      readonly testPaths?: readonly string[]
      readonly ignorePaths?: readonly string[]
      readonly maxFileBytes?: number
      readonly largeFilePaths?: readonly string[]
      readonly respectGitignore?: boolean
      readonly package?: WorkspacePackageConfig
    }
  >
}

interface IndexOptions {
  readonly projectRoot: string
  readonly workspaces: readonly ProjectWorkspace[]
  readonly graphConfig: ProjectGraphConfig
  readonly onProgress?: IndexProgressCallback
  readonly chunkBytes?: number
  readonly vcsRef?: string
  readonly vcsRoot: string | null
}
```

The `specs` callback on `WorkspaceIndexTarget` is REMOVED. The indexer now pulls data from the `SpecRepository` carried by each `ProjectWorkspace`.

`ProjectGraphConfig` fields are populated by the CLI/MCP integration layer from `SpecdConfig.graph` and each workspace's `graph` block (including `package`).

### Requirement: Per-workspace IndexResult breakdown

`IndexResult` SHALL include a per-workspace breakdown:

```typescript
interface WorkspaceIndexBreakdown {
  readonly name: string
  readonly filesDiscovered: number
  readonly filesIndexed: number
  readonly filesSkipped: number
  readonly filesRemoved: number
  readonly specsDiscovered: number
  readonly specsIndexed: number
}

interface IndexResult {
  // ... existing aggregate fields ...
  readonly workspaces: readonly WorkspaceIndexBreakdown[]
}
```

### Requirement: .gitignore handling for codeRoot

When discovering files from a `codeRoot`, `.gitignore` handling is controlled by `WorkspaceIndexTarget.respectGitignore` (default `true`):

When `respectGitignore` is `true`:

1. Use the provided `vcsRoot` in options, which is resolved upstream from `VcsAdapter.rootDir()`.
2. When `vcsRoot` is non-null, load `.gitignore` from that VCS root and from every directory between the VCS root and the `codeRoot`, then from the `codeRoot` itself.
3. Load any `.gitignore` files found in subdirectories during the walk.
4. Apply rules relative to the directory containing each `.gitignore`, including the files above the `codeRoot`, whose rules are matched against the path below their own directory.
5. `.gitignore` exclusions have absolute priority — `excludePaths` cannot re-include gitignored files.
6. As in git, a path cannot be re-included by a negation when one of its parent directories is excluded, whichever `.gitignore` excluded it.

When `vcsRoot` is `null`:

- repository-root `.gitignore` is not loaded
- file discovery MUST NOT probe for `.git/`, `.hg/`, or `.svn/` markers

When `respectGitignore` is `false`:

- `.gitignore` files are not loaded or applied
- Only `excludePaths` patterns govern file exclusion

### Requirement: Canonical module and package resolution identity

Cross-workspace resolution SHALL produce structured workspace, module/package, public-surface, and symbol-space identity from configured code roots, workspace `graph.package` overrides, and the ecosystem-namespaced package facts that language adapters provide through their `packageResolution` facet.

Resolution SHALL apply language-specific case and visibility rules and supported package/project configuration. It MUST NOT infer cross-workspace targets from a global same-name match, from a same-name match within the target workspace, or from the uniqueness of a name.

Changes to workspace roots, workspace `graph.package` overrides/opt-outs, package identities, `exports` or `main` of a package manifest, module paths, project references, autoload mappings, or other deterministic resolution inputs SHALL change the derivation fingerprint and require reindexing. Those manifest inputs are the manifests that adapters declare through `resolutionManifests()`.

Exact graph file selectors SHALL normalize canonical workspace-relative paths, config/project-relative paths, and absolute paths to the same file identity. Wildcard selectors SHALL preserve pattern semantics and MUST NOT be coerced to one file.

## Constraints

- `@specd/code-graph` depends on `@specd/core` as a runtime dependency (types, domain services)
- Single `.specd/code-graph.lbug` file for the whole project
- The `discoverFiles` function remains workspace-agnostic — workspace prefixing, `pathBase` and project-relative path derivation happen in the indexer
- Spec resolution uses `SpecRepository` exclusively — no filesystem fallback
- Existing graph stores are incompatible when file identity metadata changes (for example replacing `configRelativePath` with `projectRelativePath`) — a full rebuild is required after upgrading
- Existing graph stores built under `codeRoot`-relative path-pattern semantics are rebuilt when the path-semantics marker of the discovery fingerprint differs

## Examples

```typescript
// WorkspaceIndexTarget for the 'core' workspace
const coreTarget: WorkspaceIndexTarget = {
  name: 'core',
  codeRoot: '/project/packages/core',
  specs: async () => {
    const specs = await kernel.specs.repos.get('core')!.list()
    return specs.map(specToDiscoveredSpec)
  },
}

// FileNode with workspace-qualified path
const file: FileNode = {
  path: 'core:src/domain/entities/change.ts',
  language: 'typescript',
  contentHash: 'sha256:abc123...',
  workspace: 'core',
  embedding: undefined,
}

// SymbolNode with workspace in ID
const symbol: SymbolNode = {
  id: 'core:src/domain/entities/change.ts:function:createChange:42',
  name: 'createChange',
  kind: 'function',
  filePath: 'core:src/domain/entities/change.ts',
  line: 42,
  column: 0,
  comment: undefined,
}

// SpecNode with workspace
const spec: SpecNode = {
  specId: 'core:change',
  path: 'specs/core/change',
  title: 'Change',
  description: 'Defines the Change entity and its lifecycle transitions',
  contentHash: 'sha256:def456...',
  content: '# Change\n\n## Purpose\n...',
  dependsOn: [],
  workspace: 'core',
}
```

## Spec Dependencies

- `core:config` — `SpecdWorkspaceConfig.graph` fields (`excludePaths`, `respectGitignore`) are the source for `WorkspaceIndexTarget` exclusion options
