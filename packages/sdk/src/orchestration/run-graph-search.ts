import {
  type CodeGraphProvider,
  type FileCategory,
  type ReferenceAwareSymbolResult,
  type SearchCategory,
  type SearchCodeGraphInput,
  type SourceContentMatch,
  type SymbolKind,
  matchesFilePattern,
} from '@specd/code-graph'
import { type SpecdConfig } from '@specd/core'
import { type SdkHostContext } from '../composition/host-context.js'
import { withOpenGraphProvider } from '../composition/with-open-graph-provider.js'
import { toProjectRelativePath } from './project-relative-path.js'
import { formatUniversalSelector } from './graph-selector.js'

/**
 * Input options for {@link runGraphSearch}.
 */
export interface RunGraphSearchInput {
  /** Text or symbol query. */
  readonly query: string
  /** Categories to search (defaults to all if omitted). */
  readonly categories?: readonly SearchCategory[]
  /** Filter symbols by kind. */
  readonly kinds?: readonly SymbolKind[]
  /** Filter by canonical or pattern file path. */
  readonly file?: string
  /** Alias for `file`. */
  readonly filePattern?: string
  /** Exact file match required (bypasses fuzzy path scoring). */
  readonly exactFile?: boolean
  /** Filter by workspace name. */
  readonly workspace?: string
  /** Path glob exclusion patterns. */
  readonly excludePaths?: readonly string[]
  /** Workspace name exclusions. */
  readonly excludeWorkspaces?: readonly string[]
  /** Filter by file category. */
  readonly fileCategories?: readonly FileCategory[]
  /** Include test files. */
  readonly includeTests?: boolean
  /** Include ignored files. */
  readonly includeIgnored?: boolean
  /** Maximum results per category. */
  readonly limit?: number
  /** Include code/text snippet previews. */
  readonly snippet?: boolean
  /** Alias for `snippet`. */
  readonly includeSnippet?: boolean
  /** Include the preview line range on symbol hits. Independent of `snippet`. */
  readonly includePreviewRange?: boolean
  /** Include full spec content (for specs category). */
  readonly specContent?: boolean
  /** Optional pre-opened graph provider. When provided, lifecycle is caller-owned. */
  readonly provider?: CodeGraphProvider
}

/** Projected symbol location with repository-relative path. */
export interface ProjectedSymbolLocation {
  readonly filePath: string
  readonly projectRelativePath: string
  readonly line: number
  readonly column: number
  readonly endLine?: number | undefined
  readonly endColumn?: number | undefined
}

/** Projected declaration with repository-relative location. */
export interface ProjectedDeclarationOccurrence {
  readonly logicalSymbolId: string
  readonly declaration: {
    readonly logicalId?: string | undefined
    readonly symbolId: string
    readonly location: ProjectedSymbolLocation
    readonly kind: string
  }
}

/** Projected logical target with repository-relative surface. */
export interface ProjectedLogicalTarget {
  readonly id: string
  readonly workspace: string
  readonly surface: string
  readonly projectRelativePath: string
  readonly name: string
  readonly space: string
  readonly ownerId?: string | null | undefined
  readonly memberSemantics?: unknown
  readonly qualifiedName?: string | undefined
}

/** Projected public binding with repository-relative surface. */
export interface ProjectedPublicBinding {
  readonly id: string
  readonly surface: string
  readonly projectRelativePath: string
  readonly exportedName: string
  readonly space: string
  readonly targetId?: string | undefined
}

/** Projected symbol hit with repository-relative path. */
export interface ProjectedSymbolHit {
  readonly symbol: {
    readonly id: string
    readonly name: string
    readonly kind: string
    readonly filePath: string
    readonly projectRelativePath: string
    readonly selector: string
    readonly line: number
    readonly column: number
    readonly endLine?: number | undefined
    readonly endColumn?: number | undefined
    readonly selectionRange?:
      | {
          readonly startLine: number
          readonly startColumn: number
          readonly endLine: number
          readonly endColumn: number
        }
      | undefined
    readonly parentId?: string | null | undefined
    readonly comment?: string | null | undefined
    readonly declarationText?: string | undefined
  }
  readonly score: number
  readonly startLine?: number | undefined
  readonly endLine?: number | undefined
  readonly snippet?: string | undefined
}

/** Projected symbol group in search results. */
export interface ProjectedSymbolGroup {
  readonly selector: string
  readonly logicalTarget: ProjectedLogicalTarget | null
  readonly declarations: readonly ProjectedDeclarationOccurrence[]
  readonly publicBindings: readonly ProjectedPublicBinding[]
  readonly matchedPublicBindings: readonly ProjectedPublicBinding[]
  readonly score: number
  readonly matchTier: string
  readonly matchReasons: readonly string[]
  readonly hits: readonly ProjectedSymbolHit[]
}

/** Projected source file result with projectRelativePath and without configRelativePath. */
export interface ProjectedSourceFileResult {
  readonly workspace: string
  readonly path: string
  readonly projectRelativePath: string
  readonly score: number
  readonly totalMatches: number
  readonly omittedMatches: number
  readonly matches: readonly SourceContentMatch[]
}

/** Spec search result. */
export interface SpecSearchResultItem {
  readonly workspace: string
  readonly specId: string
  readonly path: string
  readonly title: string
  readonly description: string
  readonly score: number
  readonly startLine: number
  readonly endLine: number
  readonly content?: string | undefined
  readonly snippet?: string | undefined
}

/** Projected document result with projectRelativePath and without configRelativePath. */
export interface ProjectedDocumentResult {
  readonly workspace: string
  readonly path: string
  readonly projectRelativePath: string
  readonly score: number
  readonly startLine: number
  readonly endLine: number
  readonly snippet?: string | undefined
}

/** Secondary match surfaced from a non-requested category during filtered search. */
export interface SearchOtherMatch {
  readonly type: 'symbol' | 'file' | 'spec' | 'document'
  readonly path: string
  readonly line: number
  readonly label: string
}

/** Limit and truncation metadata for {@link RunGraphSearchResult}. */
export interface SearchResultMeta {
  readonly limit: number
  readonly hasMore: boolean
}

/** Structured result returned by {@link runGraphSearch}. */
export interface RunGraphSearchResult {
  readonly symbols: readonly ProjectedSymbolGroup[]
  readonly files: readonly ProjectedSourceFileResult[]
  readonly specs: readonly SpecSearchResultItem[]
  readonly documents: readonly ProjectedDocumentResult[]
  readonly otherMatches?: readonly SearchOtherMatch[] | undefined
  readonly meta: SearchResultMeta
  readonly omittedCounts: { readonly tests: number; readonly ignored: number }
}

const DEFAULT_CATEGORIES: readonly SearchCategory[] = ['symbols', 'files', 'specs', 'documents']
const OTHER_MATCHES_PER_CATEGORY_CAP = 5

/** Location chosen for one `otherMatches` symbol entry. */
interface OtherMatchSymbolLocation {
  readonly path: string
  readonly line: number
}

/**
 * Chooses the `otherMatches` symbol path and line for a grouped search hit.
 * Path and line always come from the same source: a declaration, a hit, or else a
 * public-binding or logical-target surface, whose line is taken from that same file
 * and falls back to 1.
 * @param group - Raw Code Graph symbol group from the secondary search.
 * @param config - Project config used to project canonical surfaces.
 * @param filePattern - Optional `--file` / `filePattern` selector.
 * @returns Matching location, or `undefined` when a selector is set and no path matches.
 */
function selectOtherMatchSymbolLocation(
  group: ReferenceAwareSymbolResult,
  config: SpecdConfig,
  filePattern: string | undefined,
): OtherMatchSymbolLocation | undefined {
  const candidates = [
    ...group.declarations.map(({ declaration }) => ({
      canonicalPath: declaration.location.filePath,
      path:
        declaration.location.projectRelativePath ??
        toProjectRelativePath(config, declaration.location.filePath),
      line: declaration.location.line,
    })),
    ...group.hits.map(({ symbol }) => ({
      canonicalPath: symbol.filePath,
      path: symbol.projectRelativePath || toProjectRelativePath(config, symbol.filePath),
      line: symbol.line,
    })),
  ]
  const candidate = candidates.find(
    ({ canonicalPath, path }) =>
      filePattern === undefined || matchesFilePattern(filePattern, canonicalPath, path),
  )
  if (candidate !== undefined) return { path: candidate.path, line: candidate.line }

  // Without a selector any candidate would have matched, so only surfaces remain.
  const surfaces = [
    ...group.matchedPublicBindings.map((binding) => binding.surface),
    ...group.publicBindings.map((binding) => binding.surface),
    ...(group.logicalTarget !== null ? [group.logicalTarget.surface] : []),
  ]
  const surface = surfaces.find(
    (value) =>
      filePattern === undefined ||
      matchesFilePattern(filePattern, value, toProjectRelativePath(config, value)),
  )
  if (surface === undefined) return undefined
  const path = toProjectRelativePath(config, surface)
  return { path, line: candidates.find((item) => item.path === path)?.line ?? 1 }
}

/**
 * Executes a code graph search and projects all paths to repository-relative `projectRelativePath`.
 *
 * @param ctx - SDK host context
 * @param input - Search query options
 * @returns Projected search result
 */
export async function runGraphSearch(
  ctx: SdkHostContext,
  input: RunGraphSearchInput,
): Promise<RunGraphSearchResult> {
  const config = ctx.kernel.project.getConfig.execute()

  const executeWithProvider = async (
    provider: CodeGraphProvider,
  ): Promise<RunGraphSearchResult> => {
    const categories: readonly SearchCategory[] =
      input.categories !== undefined && input.categories.length > 0
        ? input.categories
        : DEFAULT_CATEGORIES

    const filePattern = input.filePattern ?? input.file
    const includeSnippet = input.includeSnippet ?? input.snippet ?? false

    const includePreviewRange = input.includePreviewRange ?? false

    const effectiveLimit = input.limit ?? 20
    const searchInput: SearchCodeGraphInput = {
      query: input.query,
      categories,
      limit: effectiveLimit,
      includeSnippet,
      includePreviewRange,
      ...(input.kinds !== undefined ? { kinds: input.kinds } : {}),
      ...(filePattern !== undefined ? { filePattern } : {}),
      ...(input.exactFile !== undefined ? { exactFile: input.exactFile } : {}),
      ...(input.workspace !== undefined ? { workspace: input.workspace } : {}),
      ...(input.excludePaths !== undefined ? { excludePaths: input.excludePaths } : {}),
      ...(input.excludeWorkspaces !== undefined
        ? { excludeWorkspaces: input.excludeWorkspaces }
        : {}),
      ...(input.fileCategories !== undefined ? { fileCategories: input.fileCategories } : {}),
      ...(input.includeTests !== undefined ? { includeTests: input.includeTests } : {}),
      ...(input.includeIgnored !== undefined ? { includeIgnored: input.includeIgnored } : {}),
    }

    const raw = await provider.search(searchInput)

    const symbols: ProjectedSymbolGroup[] = raw.symbols.map((group) => {
      const projectedHits: ProjectedSymbolHit[] = group.hits.map((h) => {
        const hitProjectRelativePath =
          h.symbol.projectRelativePath || toProjectRelativePath(config, h.symbol.filePath)
        const hitSelector = formatUniversalSelector({
          projectRelativePath: hitProjectRelativePath,
          kind: h.symbol.kind,
          name: h.symbol.name,
          ...(group.logicalTarget?.qualifiedName !== undefined
            ? { qualifiedName: group.logicalTarget.qualifiedName }
            : {}),
        })
        return {
          symbol: {
            id: h.symbol.id,
            name: h.symbol.name,
            kind: h.symbol.kind,
            filePath: h.symbol.filePath,
            projectRelativePath: hitProjectRelativePath,
            selector: hitSelector,
            line: h.symbol.line,
            column: h.symbol.column,
            ...(h.symbol.endLine !== undefined ? { endLine: h.symbol.endLine } : {}),
            ...(h.symbol.endColumn !== undefined ? { endColumn: h.symbol.endColumn } : {}),
            ...(h.symbol.selectionRange !== undefined
              ? { selectionRange: h.symbol.selectionRange }
              : {}),
            ...(h.symbol.parentId !== undefined ? { parentId: h.symbol.parentId } : {}),
            ...(h.symbol.comment !== undefined ? { comment: h.symbol.comment } : {}),
            ...(h.symbol.declarationText !== undefined
              ? { declarationText: h.symbol.declarationText }
              : {}),
          },
          score: h.score,
          ...(includePreviewRange && h.startLine !== undefined && h.endLine !== undefined
            ? { startLine: h.startLine, endLine: h.endLine }
            : {}),
          ...(includeSnippet && h.snippet !== undefined ? { snippet: h.snippet } : {}),
        }
      })

      const firstDecl = group.declarations?.[0]?.declaration
      const firstHit = projectedHits[0]?.symbol
      const groupPath =
        firstDecl !== undefined
          ? (firstDecl.location.projectRelativePath ??
            toProjectRelativePath(config, firstDecl.location.filePath))
          : group.logicalTarget !== null
            ? toProjectRelativePath(config, group.logicalTarget.surface)
            : (firstHit?.projectRelativePath ?? '')
      const groupKind = firstDecl?.kind ?? firstHit?.kind ?? group.logicalTarget?.space ?? 'symbol'
      const groupName = group.logicalTarget?.name ?? firstHit?.name ?? ''
      const groupSelector = formatUniversalSelector({
        projectRelativePath: groupPath,
        kind: groupKind,
        name: groupName,
        ...(group.logicalTarget?.qualifiedName !== undefined
          ? { qualifiedName: group.logicalTarget.qualifiedName }
          : {}),
      })

      return {
        selector: groupSelector,
        logicalTarget:
          group.logicalTarget === null
            ? null
            : {
                id: group.logicalTarget.id,
                workspace: group.logicalTarget.workspace,
                surface: group.logicalTarget.surface,
                projectRelativePath: toProjectRelativePath(config, group.logicalTarget.surface),
                name: group.logicalTarget.name,
                space: group.logicalTarget.space,
                ownerId: group.logicalTarget.ownerId ?? null,
                memberSemantics: group.logicalTarget.memberSemantics,
                ...(group.logicalTarget.qualifiedName !== undefined
                  ? { qualifiedName: group.logicalTarget.qualifiedName }
                  : {}),
              },
        declarations: (group.declarations ?? []).map((d) => ({
          logicalSymbolId: d.logicalSymbolId,
          declaration: {
            logicalId: d.declaration.logicalId,
            symbolId: d.declaration.symbolId,
            kind: d.declaration.kind,
            location: {
              filePath: d.declaration.location.filePath,
              projectRelativePath:
                d.declaration.location.projectRelativePath ??
                toProjectRelativePath(config, d.declaration.location.filePath),
              line: d.declaration.location.line,
              column: d.declaration.location.column,
              ...(d.declaration.location.endLine !== undefined
                ? { endLine: d.declaration.location.endLine }
                : {}),
              ...(d.declaration.location.endColumn !== undefined
                ? { endColumn: d.declaration.location.endColumn }
                : {}),
            },
          },
        })),
        publicBindings: (group.publicBindings ?? []).map((b) => ({
          id: b.id,
          surface: b.surface,
          projectRelativePath: toProjectRelativePath(config, b.surface),
          exportedName: b.exportedName,
          space: b.space,
          ...(b.targetId !== undefined ? { targetId: b.targetId } : {}),
        })),
        matchedPublicBindings: (group.matchedPublicBindings ?? []).map((b) => ({
          id: b.id,
          surface: b.surface,
          projectRelativePath: toProjectRelativePath(config, b.surface),
          exportedName: b.exportedName,
          space: b.space,
          ...(b.targetId !== undefined ? { targetId: b.targetId } : {}),
        })),
        score: group.score,
        matchTier: group.matchTier,
        matchReasons: group.matchReasons ?? [],
        hits: projectedHits,
      }
    })

    const files: ProjectedSourceFileResult[] = raw.files.map((item) => ({
      workspace: item.file.workspace,
      path: item.file.path,
      projectRelativePath: item.file.projectRelativePath,
      score: item.score,
      totalMatches: item.totalMatches,
      omittedMatches: item.omittedMatches,
      matches: item.matches.map((m) => ({
        range: m.range,
        matchedText: m.matchedText,
        matchKind: m.matchKind,
        sourceToken: m.sourceToken,
        ...(includeSnippet && m.snippet !== undefined ? { snippet: m.snippet } : {}),
      })),
    }))

    const specs: SpecSearchResultItem[] = raw.specs.map((item) => ({
      workspace: item.spec.workspace,
      specId: item.spec.specId,
      path: item.spec.path,
      title: item.spec.title,
      description: item.spec.description,
      score: item.score,
      startLine: item.startLine,
      endLine: item.endLine,
      ...(input.specContent && item.spec.content !== undefined
        ? { content: item.spec.content }
        : {}),
      ...(includeSnippet && item.snippet !== undefined ? { snippet: item.snippet } : {}),
    }))

    const documents: ProjectedDocumentResult[] = raw.documents.map((item) => ({
      workspace: item.document.workspace,
      path: item.document.path,
      projectRelativePath: item.document.projectRelativePath,
      score: item.score,
      startLine: item.startLine,
      endLine: item.endLine,
      ...(includeSnippet && item.snippet !== undefined ? { snippet: item.snippet } : {}),
    }))

    const hasMore =
      symbols.length >= effectiveLimit ||
      files.length >= effectiveLimit ||
      specs.length >= effectiveLimit ||
      documents.length >= effectiveLimit ||
      files.some((f) => f.omittedMatches > 0)

    const requestedSet = new Set(categories)
    const remainingCategories = DEFAULT_CATEGORIES.filter((c) => !requestedSet.has(c))
    let otherMatches: SearchOtherMatch[] | undefined

    if (remainingCategories.length > 0) {
      const secondaryRaw = await provider.search({
        ...searchInput,
        categories: remainingCategories,
        limit: OTHER_MATCHES_PER_CATEGORY_CAP,
        includeSnippet: false,
        includePreviewRange: false,
      })

      const shownSymbolLocations = new Set<string>()
      for (const group of symbols) {
        for (const decl of group.declarations) {
          shownSymbolLocations.add(
            `${decl.declaration.location.projectRelativePath.replace(/\\/g, '/')}:${decl.declaration.location.line}`,
          )
        }
        for (const hit of group.hits) {
          shownSymbolLocations.add(
            `${hit.symbol.projectRelativePath.replace(/\\/g, '/')}:${hit.symbol.line}`,
          )
        }
      }

      const collected: SearchOtherMatch[] = []

      if (remainingCategories.includes('symbols')) {
        let count = 0
        for (const group of secondaryRaw.symbols) {
          if (count >= OTHER_MATCHES_PER_CATEGORY_CAP) break
          const location = selectOtherMatchSymbolLocation(group, config, filePattern)
          if (location === undefined) continue
          const firstDecl = group.declarations[0]?.declaration
          const firstHit = group.hits[0]?.symbol
          const kind = firstDecl?.kind ?? firstHit?.kind ?? group.logicalTarget?.space ?? 'symbol'
          const name = group.logicalTarget?.name ?? firstHit?.name ?? ''
          const label = formatUniversalSelector({
            projectRelativePath: location.path,
            kind,
            name,
            ...(group.logicalTarget?.qualifiedName !== undefined
              ? { qualifiedName: group.logicalTarget.qualifiedName }
              : {}),
          })
          collected.push({ type: 'symbol', path: location.path, line: location.line, label })
          count++
        }
      }

      if (remainingCategories.includes('files')) {
        const shownSymbolFiles = new Set<string>()
        for (const group of symbols) {
          for (const decl of group.declarations) {
            shownSymbolFiles.add(decl.declaration.location.projectRelativePath.replace(/\\/g, '/'))
          }
          for (const hit of group.hits) {
            shownSymbolFiles.add(hit.symbol.projectRelativePath.replace(/\\/g, '/'))
          }
        }

        // Prefer 1 match per distinct file, prioritizing files not already shown in primary symbols.
        const externalFileHits: SearchOtherMatch[] = []
        const sameFileHits: SearchOtherMatch[] = []
        for (const item of secondaryRaw.files) {
          if (
            filePattern !== undefined &&
            !matchesFilePattern(filePattern, item.file.path, item.file.projectRelativePath)
          ) {
            continue
          }
          const normPath = item.file.projectRelativePath.replace(/\\/g, '/')
          const firstNonDup = item.matches.find(
            (m) => !shownSymbolLocations.has(`${normPath}:${m.range.startLine}`),
          )
          if (firstNonDup === undefined) continue
          const entry: SearchOtherMatch = {
            type: 'file',
            path: item.file.projectRelativePath,
            line: firstNonDup.range.startLine,
            label: firstNonDup.matchedText,
          }
          if (shownSymbolFiles.has(normPath)) {
            sameFileHits.push(entry)
          } else {
            externalFileHits.push(entry)
          }
        }

        const pickedFiles = [...externalFileHits, ...sameFileHits].slice(
          0,
          OTHER_MATCHES_PER_CATEGORY_CAP,
        )
        // If fewer than cap distinct files matched, fill remaining slots from extra non-dup matches.
        if (pickedFiles.length < OTHER_MATCHES_PER_CATEGORY_CAP) {
          const pickedKeys = new Set(
            pickedFiles.map((e) => `${e.path.replace(/\\/g, '/')}:${e.line}`),
          )
          for (const item of secondaryRaw.files) {
            if (pickedFiles.length >= OTHER_MATCHES_PER_CATEGORY_CAP) break
            if (
              filePattern !== undefined &&
              !matchesFilePattern(filePattern, item.file.path, item.file.projectRelativePath)
            ) {
              continue
            }
            const normPath = item.file.projectRelativePath.replace(/\\/g, '/')
            for (const match of item.matches) {
              if (pickedFiles.length >= OTHER_MATCHES_PER_CATEGORY_CAP) break
              const key = `${normPath}:${match.range.startLine}`
              if (shownSymbolLocations.has(key) || pickedKeys.has(key)) continue
              pickedKeys.add(key)
              pickedFiles.push({
                type: 'file',
                path: item.file.projectRelativePath,
                line: match.range.startLine,
                label: match.matchedText,
              })
            }
          }
        }
        collected.push(...pickedFiles)
      }

      if (remainingCategories.includes('specs')) {
        let count = 0
        for (const item of secondaryRaw.specs) {
          if (count >= OTHER_MATCHES_PER_CATEGORY_CAP) break
          collected.push({
            type: 'spec',
            path: item.spec.path,
            line: item.startLine,
            label: item.spec.specId,
          })
          count++
        }
      }

      if (remainingCategories.includes('documents')) {
        let count = 0
        for (const item of secondaryRaw.documents) {
          if (count >= OTHER_MATCHES_PER_CATEGORY_CAP) break
          if (
            filePattern !== undefined &&
            !matchesFilePattern(filePattern, item.document.path, item.document.projectRelativePath)
          ) {
            continue
          }
          collected.push({
            type: 'document',
            path: item.document.projectRelativePath,
            line: item.startLine,
            label: item.document.projectRelativePath,
          })
          count++
        }
      }

      if (collected.length > 0) {
        otherMatches = collected
      }
    }

    return {
      symbols,
      files,
      specs,
      documents,
      ...(otherMatches !== undefined ? { otherMatches } : {}),
      meta: { limit: effectiveLimit, hasMore },
      omittedCounts: raw.omittedCounts ?? { tests: 0, ignored: 0 },
    }
  }

  if (input.provider !== undefined) {
    return executeWithProvider(input.provider)
  }

  return withOpenGraphProvider(ctx, executeWithProvider)
}
