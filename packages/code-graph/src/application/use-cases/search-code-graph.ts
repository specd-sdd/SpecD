import {
  type FileSummary,
  type GraphStore,
  type LogicalDeclaration,
  type LogicalSymbolLookup,
} from '../../domain/ports/graph-store.js'
import { splitWorkspaceIdentity } from '../../domain/services/split-workspace-identity.js'
import { expandSearchQuery } from '../../domain/services/expand-search-query.js'
import { matchesFilePattern } from '../../domain/services/matches-file-pattern.js'
import { qualifiedLookupText } from '../../domain/services/exact-lane-query.js'
import { type DocumentNode } from '../../domain/value-objects/document-node.js'
import { type SearchOptions } from '../../domain/value-objects/search-options.js'
import {
  type SourceContentMatch,
  type SourceFileSearchResult,
  type SourceSearchMatchKind,
} from '../../domain/value-objects/source-search.js'
import { type SpecNode } from '../../domain/value-objects/spec-node.js'
import { type SymbolKind } from '../../domain/value-objects/symbol-kind.js'
import { type SourceRange, type SymbolNode } from '../../domain/value-objects/symbol-node.js'
import { type FileCategory } from '../../domain/value-objects/file-node.js'
import {
  type OmittedCounts,
  resolveAdmittedCategories,
} from '../../domain/value-objects/impact-result.js'
import {
  type LogicalSymbol,
  type PublicBinding,
} from '../../domain/value-objects/symbol-reference.js'

/** Search categories supported by the authoritative Code Graph search operation. */
export type SearchCategory = 'symbols' | 'files' | 'specs' | 'documents'

/** Stable semantic tier attached to reference-aware symbol groups. */
export type SymbolSearchMatchTier =
  | 'exact-logical-identity'
  | 'exact-public-binding'
  | 'exact-declaration'
  | 'normalized-declaration'
  | 'logical-component'
  | 'exact-local-symbol'
  | 'textual'

/** Original full-text hit retained within one reference-aware logical group. */
export interface ReferenceAwareSymbolHit {
  readonly symbol: SymbolNode
  readonly score: number
  readonly snippet?: string
  readonly startLine?: number
  readonly endLine?: number
}

/** Search projection grouped by logical identity while retaining every declaration and binding. */
export interface ReferenceAwareSymbolResult {
  readonly logicalTarget: LogicalSymbol | null
  readonly declarations: readonly LogicalDeclaration[]
  readonly publicBindings: readonly PublicBinding[]
  /** Public bindings whose identity directly matched the request. */
  readonly matchedPublicBindings: readonly PublicBinding[]
  readonly hits: readonly ReferenceAwareSymbolHit[]
  readonly score: number
  readonly matchTier: SymbolSearchMatchTier
  readonly matchReasons: readonly string[]
}

/** Unified request accepted by CodeGraphProvider.search. */
export interface SearchCodeGraphInput {
  readonly query: string
  readonly categories: readonly SearchCategory[]
  readonly limit: number
  readonly includeSnippet: boolean
  /** Attach the preview line range to symbol hits. Default false. */
  readonly includePreviewRange?: boolean | undefined
  readonly kinds?: readonly SymbolKind[] | undefined
  readonly filePattern?: string | undefined
  /** True only when Code Graph resolved filePattern to one exact graph file. */
  readonly exactFile?: boolean | undefined
  readonly workspace?: string | undefined
  readonly excludePaths?: readonly string[] | undefined
  readonly excludeWorkspaces?: readonly string[] | undefined
  readonly fileCategories?: readonly FileCategory[] | undefined
  readonly includeTests?: boolean | undefined
  readonly includeIgnored?: boolean | undefined
}

/** Spec search row retained in the unified projection. */
export interface UnifiedSpecSearchResult {
  readonly spec: SpecNode
  readonly score: number
  readonly snippet: string
  readonly startLine: number
  readonly endLine: number
}

/** Document search row retained in the unified projection. */
export interface UnifiedDocumentSearchResult {
  readonly document: DocumentNode
  readonly score: number
  readonly snippet: string
  readonly startLine: number
  readonly endLine: number
}

/** Deterministic category-grouped result returned by the Code Graph search use case. */
export interface SearchCodeGraphResult {
  readonly symbols: readonly ReferenceAwareSymbolResult[]
  readonly files: readonly SourceFileSearchResult[]
  readonly specs: readonly UnifiedSpecSearchResult[]
  readonly documents: readonly UnifiedDocumentSearchResult[]
  readonly omittedCounts: OmittedCounts
}

const SYMBOL_TIER_WEIGHT: Readonly<Record<SymbolSearchMatchTier, number>> = {
  'exact-logical-identity': 7,
  'exact-public-binding': 6,
  'exact-declaration': 5,
  'normalized-declaration': 4,
  'logical-component': 3,
  'exact-local-symbol': 2,
  textual: 1,
}

const MATCH_KIND_WEIGHT: Readonly<Record<SourceSearchMatchKind, number>> = {
  'full-query': 3,
  'raw-token': 2,
  'expanded-token': 1,
}

/** Store-maximum source-content candidate page size requested by file search. */
const SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512

/**
 * Loads content-free metadata for the given graph files.
 * @param store - Open graph store.
 * @param paths - Canonical file paths to resolve.
 * @returns Map from canonical path to file summary.
 */
async function loadFileSummaries(
  store: GraphStore,
  paths: readonly string[],
): Promise<ReadonlyMap<string, FileSummary>> {
  const wanted = [...new Set(paths.filter((path) => path.length > 0))]
  if (wanted.length === 0) return new Map()
  const summaries = await store.getFileSummariesByPaths(wanted)
  return new Map(summaries.map((file) => [file.path, file]))
}

/** Orchestrates semantic and content search lanes for every graph category. */
export class SearchCodeGraph {
  /**
   * Creates a unified graph-search use case.
   * @param store - Open graph store.
   */
  constructor(private readonly store: GraphStore) {}

  /**
   * Executes one multi-category search and applies all grouping, suppression, and
   * final limits inside Code Graph.
   * @param input - Query, selected categories, filters, limit, and preview preferences.
   * @returns Deterministic category-grouped search projection.
   */
  async execute(input: SearchCodeGraphInput): Promise<SearchCodeGraphResult> {
    const plan = expandSearchQuery(input.query)
    if (plan.normalizedQuery.length === 0) {
      return {
        symbols: [],
        files: [],
        specs: [],
        documents: [],
        omittedCounts: { tests: 0, ignored: 0 },
      }
    }
    const admittedFileCategories = new Set(
      resolveAdmittedCategories({
        categories: input.fileCategories,
        includeTests: input.includeTests,
        includeIgnored: input.includeIgnored,
      }),
    )
    const omittedTestFiles = new Set<string>()
    const omittedIgnoredFiles = new Set<string>()

    const selected = new Set(input.categories)
    const options: SearchOptions = {
      query: input.query,
      limit: Math.max(input.limit * 4, input.limit),
      includeSnippet: input.includeSnippet,
      includePreviewRange: input.includePreviewRange ?? false,
      ...(input.kinds !== undefined ? { kinds: input.kinds } : {}),
      ...(input.filePattern !== undefined ? { filePattern: input.filePattern } : {}),
      ...(input.workspace !== undefined ? { workspace: input.workspace } : {}),
      ...(input.excludePaths !== undefined ? { excludePaths: input.excludePaths } : {}),
      ...(input.excludeWorkspaces !== undefined
        ? { excludeWorkspaces: input.excludeWorkspaces }
        : {}),
    }

    const [symbolCandidates, specs, documentCandidates] = await Promise.all([
      selected.has('symbols') ? this.executeSymbols(options) : Promise.resolve([]),
      selected.has('specs') ? this.store.searchSpecs(options) : Promise.resolve([]),
      selected.has('documents') ? this.store.searchDocuments(options) : Promise.resolve([]),
    ])
    const documents =
      input.filePattern === undefined
        ? documentCandidates
        : documentCandidates.filter((hit) =>
            matchesFilePattern(
              input.filePattern!,
              hit.document.path,
              hit.document.projectRelativePath,
            ),
          )

    // Filter symbols by admitted categories and track omissions
    const admittedSymbols: ReferenceAwareSymbolResult[] = []
    if (symbolCandidates.length > 0) {
      const symbolFilePaths = new Set<string>()
      for (const cand of symbolCandidates) {
        for (const d of cand.declarations) {
          symbolFilePaths.add(d.declaration.location.filePath)
        }
        for (const h of cand.hits) {
          symbolFilePaths.add(h.symbol.filePath)
        }
      }
      const symbolFiles = await loadFileSummaries(this.store, [...symbolFilePaths])

      for (const cand of symbolCandidates) {
        const primaryPath =
          cand.declarations[0]?.declaration.location.filePath ?? cand.hits[0]?.symbol.filePath
        const cat = primaryPath ? (symbolFiles.get(primaryPath)?.category ?? 'source') : 'source'
        if (!admittedFileCategories.has(cat)) {
          if (primaryPath) {
            if (cat === 'test') omittedTestFiles.add(primaryPath)
            else if (cat === 'ignored') omittedIgnoredFiles.add(primaryPath)
          }
          continue
        }
        admittedSymbols.push(cand)
      }
    }

    const symbols = admittedSymbols.slice(0, input.limit)
    const files = selected.has('files')
      ? await this.searchFiles(
          input,
          plan,
          symbols,
          admittedFileCategories,
          omittedTestFiles,
          omittedIgnoredFiles,
        )
      : []

    return {
      symbols,
      files: files.slice(0, input.limit),
      specs: specs.slice(0, input.limit),
      documents: documents.slice(0, input.limit),
      omittedCounts: {
        tests: omittedTestFiles.size,
        ignored: omittedIgnoredFiles.size,
      },
    }
  }

  /**
   * Preserves the compatibility symbol-only operation while using semantic tiers.
   * @param options - Existing symbol-search query and filters.
   * @returns Logically grouped symbol results.
   */
  async executeSymbols(options: SearchOptions): Promise<readonly ReferenceAwareSymbolResult[]> {
    const [hits, queriedBindings, directLogicalTargets, proven] = await Promise.all([
      this.store.searchSymbols(options),
      this.store.findPublicBindingsByExportedNames([options.query.trim()]),
      this.store.findLogicalSymbolsByIds([options.query.trim()]),
      this.exactQualifiedTargets(options),
    ])
    if (
      proven.length === 0 &&
      hits.length === 0 &&
      queriedBindings.length === 0 &&
      directLogicalTargets.length === 0
    ) {
      return []
    }

    const lookups = deduplicateLogicalLookups(
      hits.map(({ symbol }) => ({
        workspace: workspaceFromPath(symbol.filePath, options.workspace),
        surface: undefined,
        name: symbol.name,
        space: undefined,
        ownerId: undefined,
        memberKind: undefined,
        memberDispatch: undefined,
        memberAccessor: undefined,
        nativeKind: undefined,
      })),
    )
    const [hitTargets, bindingTargets] = await Promise.all([
      this.store.findLogicalSymbols(lookups),
      this.store.findLogicalSymbolsByIds(
        queriedBindings.flatMap((binding) =>
          binding.targetId === undefined ? [] : [binding.targetId],
        ),
      ),
    ])
    const logicalTargets = deduplicateBy(
      [...proven, ...directLogicalTargets, ...hitTargets, ...bindingTargets],
      (target) => target.id,
    )
    const declarations =
      logicalTargets.length === 0
        ? []
        : await this.store.findDeclarations(logicalTargets.map((target) => target.id))
    const targetIdsBySymbolId = new Map(
      declarations.map((declaration) => [
        declaration.declaration.symbolId,
        declaration.logicalSymbolId,
      ]),
    )
    const targetById = new Map(logicalTargets.map((target) => [target.id, target]))
    const publicBindings = await this.store.findPublicBindingsByExportedNames(
      [
        ...new Set(logicalTargets.flatMap((target) => identityTerms(options.query, target.name))),
      ].sort(),
    )
    const declarationsByTarget = groupBy(declarations, (item) => item.logicalSymbolId)
    const bindingsByTarget = groupBy(
      publicBindings.filter((binding) => binding.targetId !== undefined),
      (binding) => binding.targetId!,
    )
    const hitsByTarget = groupBy(
      hits,
      ({ symbol }) => targetIdsBySymbolId.get(symbol.id) ?? symbol.id,
    )
    const provenIds = new Set(proven.map((target) => target.id))
    const resultIds = new Set([
      ...provenIds,
      ...directLogicalTargets.map((target) => target.id),
      ...hitsByTarget.keys(),
      ...publicBindings.flatMap((binding) =>
        binding.targetId === undefined ? [] : [binding.targetId],
      ),
    ])
    const surfaceFiles =
      options.filePattern === undefined
        ? new Map<string, FileSummary>()
        : await loadFileSummaries(
            this.store,
            publicBindings.map((binding) => binding.surface),
          )

    return [...resultIds]
      .map((targetId): ReferenceAwareSymbolResult | null => {
        const groupedHits = hitsByTarget.get(targetId) ?? []
        const targetDeclarations = declarationsByTarget.get(targetId) ?? []
        if (
          options.kinds !== undefined &&
          options.kinds.length > 0 &&
          !targetDeclarations.some((item) => options.kinds!.includes(item.declaration.kind)) &&
          !groupedHits.some((hit) => options.kinds!.includes(hit.symbol.kind))
        ) {
          return null
        }
        const logicalTarget = targetById.get(targetId) ?? null
        const bindings = sortBindings(bindingsByTarget.get(targetId) ?? [])
        if (
          options.filePattern !== undefined &&
          !targetDeclarations.some((item) =>
            matchesFilePattern(
              options.filePattern!,
              item.declaration.location.filePath,
              item.declaration.location.projectRelativePath,
            ),
          ) &&
          !groupedHits.some((hit) =>
            matchesFilePattern(
              options.filePattern!,
              hit.symbol.filePath,
              hit.symbol.projectRelativePath,
            ),
          ) &&
          !bindings.some((binding) =>
            matchesFilePattern(
              options.filePattern!,
              binding.surface,
              surfaceFiles.get(binding.surface)?.projectRelativePath,
            ),
          )
        ) {
          return null
        }
        const semantic = classifySymbolMatch(
          options.query,
          logicalTarget,
          bindings,
          groupedHits,
          provenIds,
        )
        return {
          logicalTarget,
          declarations: sortDeclarations(targetDeclarations),
          publicBindings: bindings,
          matchedPublicBindings: bindings.filter((binding) =>
            isExactBindingMatch(options.query, binding),
          ),
          hits: [...groupedHits].sort(compareHits),
          score: groupedHits.length === 0 ? 0 : Math.max(...groupedHits.map((hit) => hit.score)),
          ...semantic,
        }
      })
      .filter((item): item is ReferenceAwareSymbolResult => item !== null)
      .sort(compareResults)
      .slice(0, options.limit ?? 20)
  }

  /**
   * Resolves exact persisted source occurrences, refilling pages after suppression.
   * @param input - Unified request and active filters.
   * @param plan - Shared normalized and expanded query plan.
   * @param symbols - Semantic symbol groups eligible to suppress declaration duplicates.
   * @param admittedFileCategories - Optional set of admitted file categories.
   * @param omittedTestFiles - Optional set to collect omitted test file paths.
   * @param omittedIgnoredFiles - Optional set to collect omitted ignored file paths.
   * @returns Ordered file groups capped after suppression.
   */
  private async searchFiles(
    input: SearchCodeGraphInput,
    plan: ReturnType<typeof expandSearchQuery>,
    symbols: readonly ReferenceAwareSymbolResult[],
    admittedFileCategories?: Set<FileCategory>,
    omittedTestFiles?: Set<string>,
    omittedIgnoredFiles?: Set<string>,
  ): Promise<SourceFileSearchResult[]> {
    const result: SourceFileSearchResult[] = []
    const pageSize = SOURCE_CONTENT_CANDIDATE_PAGE_SIZE
    let cursor: string | undefined
    const consumedCursors = new Set<string>()
    const consumedFiles = new Set<string>()

    do {
      const page = await this.store.searchSourceContentCandidates({
        normalizedQuery: plan.normalizedQuery,
        rawTerms: plan.rawTokens,
        expandedTerms: plan.expandedTokens,
        limit: pageSize,
        ...(cursor !== undefined ? { cursor } : {}),
        ...(input.filePattern !== undefined ? { filePattern: input.filePattern } : {}),
        ...(input.workspace !== undefined ? { workspace: input.workspace } : {}),
        ...(input.excludePaths !== undefined ? { excludePaths: input.excludePaths } : {}),
        ...(input.excludeWorkspaces !== undefined
          ? { excludeWorkspaces: input.excludeWorkspaces }
          : {}),
      })
      for (const candidate of page.candidates) {
        if (consumedFiles.has(candidate.file.path)) continue
        consumedFiles.add(candidate.file.path)
        if (
          input.filePattern !== undefined &&
          !matchesFilePattern(
            input.filePattern,
            candidate.file.path,
            candidate.file.projectRelativePath,
          )
        ) {
          continue
        }
        const fileCategory = candidate.file.category ?? 'source'
        if (admittedFileCategories !== undefined && !admittedFileCategories.has(fileCategory)) {
          if (fileCategory === 'test') omittedTestFiles?.add(candidate.file.path)
          else if (fileCategory === 'ignored') omittedIgnoredFiles?.add(candidate.file.path)
          continue
        }
        const visibleMatches = findSourceMatches(
          candidate.file.content ?? '',
          plan,
          input.includeSnippet,
        ).filter((match) => !isRepresentedByReturnedSymbol(candidate.file.path, match, symbols))
        if (visibleMatches.length === 0) continue
        const orderedMatches = [...visibleMatches].sort(
          input.exactFile === true
            ? compareSourceMatchesByPosition
            : compareSourceMatchesByRelevance,
        )
        const matches = input.exactFile === true ? orderedMatches : orderedMatches.slice(0, 10)
        result.push({
          file: candidate.file,
          score: scoreFileMatches(visibleMatches, plan.rawTokens.length, candidate.backendScore),
          matches,
          totalMatches: visibleMatches.length,
          omittedMatches: visibleMatches.length - matches.length,
        })
      }
      const nextCursor = page.nextCursor
      if (nextCursor !== undefined && consumedCursors.has(nextCursor)) {
        cursor = undefined
      } else {
        if (nextCursor !== undefined) consumedCursors.add(nextCursor)
        cursor = nextCursor
      }
    } while (cursor !== undefined)

    return result
      .sort(
        (left, right) => right.score - left.score || left.file.path.localeCompare(right.file.path),
      )
      .slice(0, input.limit)
  }

  /**
   * Looks up every qualified token in addition to the full-query symbol search.
   * A missing qualified token leaves the normal search unchanged.
   * @param options - Symbol search options.
   * @returns Logical symbols whose stored spelling equals a query token.
   */
  private async exactQualifiedTargets(options: SearchOptions): Promise<LogicalSymbol[]> {
    const tokens = options.query.split(/\s+/).filter((token) => token.length > 0)
    const spellings = [
      ...new Set(
        tokens.flatMap((token) => {
          const spelling = qualifiedLookupText(token)
          return spelling === undefined ? [] : [spelling]
        }),
      ),
    ]
    const ids = tokens.filter((token) => token.startsWith('logical|2|'))
    const [byName, byId] = await Promise.all([
      spellings.length === 0 ? [] : this.store.findLogicalSymbolsByQualifiedNames(spellings),
      ids.length === 0 ? [] : this.store.findLogicalSymbolsByIds(ids),
    ])
    const seen = new Map<string, LogicalSymbol>()
    for (const target of [...byName, ...byId]) seen.set(target.id, target)
    let targets = [...seen.values()]
    if (options.workspace !== undefined && options.workspace.length > 0) {
      targets = targets.filter((target) => target.workspace === options.workspace)
    }
    if (options.filePattern !== undefined && targets.length > 0) {
      const filePattern = options.filePattern
      const declarations = await this.store.findDeclarations(targets.map((target) => target.id))
      const visible = new Set(
        declarations
          .filter((item) =>
            matchesFilePattern(
              filePattern,
              item.declaration.location.filePath,
              item.declaration.location.projectRelativePath,
            ),
          )
          .map((item) => item.logicalSymbolId),
      )
      const surfaceFiles = await loadFileSummaries(
        this.store,
        targets.map((target) => target.surface),
      )
      targets = targets.filter(
        (target) =>
          visible.has(target.id) ||
          matchesFilePattern(
            filePattern,
            target.surface,
            surfaceFiles.get(target.surface)?.projectRelativePath,
          ),
      )
    }
    return targets
  }
}

/**
 * Classifies one symbol group into the stable semantic precedence tiers.
 * @param query - Original user query.
 * @param target - Resolved logical target, when proven.
 * @param bindings - Public routes reaching the target.
 * @param hits - Backend declaration or textual hits.
 * @param provenIds - Logical ids proven by qualified-token equality.
 * @returns Stable semantic tier and evidence reasons.
 */
function classifySymbolMatch(
  query: string,
  target: LogicalSymbol | null,
  bindings: readonly PublicBinding[],
  hits: readonly ReferenceAwareSymbolHit[],
  provenIds: ReadonlySet<string>,
): Pick<ReferenceAwareSymbolResult, 'matchTier' | 'matchReasons'> {
  const raw = query.trim()
  const normalized = raw.toLowerCase()
  if (target !== null && (target.id === raw || provenIds.has(target.id))) {
    return { matchTier: 'exact-logical-identity', matchReasons: ['logical-identity-exact'] }
  }
  if (bindings.some((binding) => isExactBindingMatch(raw, binding))) {
    return { matchTier: 'exact-public-binding', matchReasons: ['public-binding-exact'] }
  }
  if (target !== null && hits.some(({ symbol }) => symbol.name === raw)) {
    return { matchTier: 'exact-declaration', matchReasons: ['declaration-case-exact'] }
  }
  if (target !== null && hits.some(({ symbol }) => symbol.name.toLowerCase() === normalized)) {
    return { matchTier: 'normalized-declaration', matchReasons: ['declaration-normalized-exact'] }
  }
  if (
    target !== null &&
    [target.surface, target.name, target.ownerId ?? ''].some((value) =>
      value.toLowerCase().includes(normalized),
    )
  ) {
    return { matchTier: 'logical-component', matchReasons: ['logical-component'] }
  }
  if (target === null && hits.some(({ symbol }) => symbol.name === raw)) {
    return { matchTier: 'exact-local-symbol', matchReasons: ['local-symbol-exact'] }
  }
  return { matchTier: 'textual', matchReasons: ['backend-text-relevance'] }
}

/**
 * Tests whether a public binding identity exactly matches a request.
 * @param query - Original user query.
 * @param binding - Public binding candidate.
 * @returns Whether the exported spelling or complete external id matches exactly.
 */
function isExactBindingMatch(query: string, binding: PublicBinding): boolean {
  const raw = query.trim()
  return binding.exportedName === raw || binding.id === raw
}

/**
 * Lowercases text without changing its UTF-16 length, so offsets found in the result
 * address the original string. A code point whose lowercase form has a different length
 * (for example `İ`) is kept as written.
 * @param value - Text to fold.
 * @returns Folded text with the same length as `value`.
 */
function foldCase(value: string): string {
  const lower = value.toLowerCase()
  if (lower.length === value.length) return lower
  let folded = ''
  for (const char of value) {
    const lowered = char.toLowerCase()
    folded += lowered.length === char.length ? lowered : char
  }
  return folded
}

/**
 * Returns the spellings of a lowercased query token to look for in folded content.
 * Lowercasing turns `İ` into `i` plus a combining dot, while folded content keeps a
 * precomposed `İ` as written, so both spellings are searched.
 * @param token - Lowercased query token.
 * @returns The token, plus its precomposed form when different.
 */
function foldedForms(token: string): string[] {
  const precomposed = token.replaceAll('i\u0307', 'İ')
  return precomposed === token ? [token] : [token, precomposed]
}

/**
 * Per-file line index over UTF-16 content offsets.
 * Line breaks are `\n` and `\r\n`. A lone `\r` is not a line break.
 */
interface LineIndex {
  /**
   * Converts a half-open UTF-16 offset pair into a public source range.
   * @param start - Inclusive UTF-16 start offset.
   * @param end - Exclusive UTF-16 end offset.
   * @returns 1-based lines and 0-based columns.
   */
  range(start: number, end: number): SourceRange

  /**
   * Returns snippet lines with terminators removed.
   * Splitting matches `content.split(/\r?\n/)`.
   * A trailing terminator yields a final empty line, matching `String.prototype.split`.
   * @returns Lines in document order.
   */
  lines(): readonly string[]
}

/**
 * Builds a line index for one persisted file.
 * @param content - Complete persisted file content.
 * @returns Index supporting range lookup and snippet line splitting.
 */
function createLineIndex(content: string): LineIndex {
  const lineStarts: number[] = [0]
  for (let i = 0; i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10) {
      lineStarts.push(i + 1)
    }
  }

  let cachedLines: readonly string[] | undefined

  /**
   * Resolves one UTF-16 offset to a 1-based line and 0-based column.
   * @param pos - UTF-16 content offset.
   * @returns Line and column for the offset.
   */
  function resolve(pos: number): { line: number; column: number } {
    let low = 0
    let high = lineStarts.length
    while (low < high) {
      const mid = (low + high) >>> 1
      const start = lineStarts[mid]
      if (start !== undefined && start <= pos) {
        low = mid + 1
      } else {
        high = mid
      }
    }
    const lineIndex = Math.max(0, low - 1)
    const lineStart = lineStarts[lineIndex] ?? 0
    let column = pos - lineStart
    if (pos > lineStart && content.charCodeAt(pos - 1) === 13) {
      column -= 1
    }
    return { line: lineIndex + 1, column }
  }

  return {
    /**
     * Converts a half-open UTF-16 offset pair into a public source range.
     * @param start - Inclusive UTF-16 start offset.
     * @param end - Exclusive UTF-16 end offset.
     * @returns 1-based lines and 0-based columns.
     */
    range(start: number, end: number): SourceRange {
      const startPos = resolve(start)
      const endPos = resolve(end)
      return {
        startLine: startPos.line,
        startColumn: startPos.column,
        endLine: endPos.line,
        endColumn: endPos.column,
      }
    },
    /**
     * Returns snippet lines with terminators removed.
     * Splitting matches `content.split(/\r?\n/)`.
     * A trailing terminator yields a final empty line, matching `String.prototype.split`.
     * @returns Lines in document order.
     */
    lines(): readonly string[] {
      if (cachedLines !== undefined) return cachedLines
      const result: string[] = []
      for (let k = 0; k < lineStarts.length; k += 1) {
        const lineStart = lineStarts[k]
        if (lineStart === undefined) continue
        const nextStart = lineStarts[k + 1]
        if (nextStart === undefined) {
          result.push(content.slice(lineStart))
          continue
        }
        const crlf =
          nextStart >= 2 &&
          content.charCodeAt(nextStart - 2) === 13 &&
          content.charCodeAt(nextStart - 1) === 10
        result.push(content.slice(lineStart, nextStart - (crlf ? 2 : 1)))
      }
      cachedLines = result
      return result
    },
  }
}

/**
 * Finds exact literal occurrences and retains the strongest provenance per range.
 * @param content - Persisted source content.
 * @param plan - Normalized and expanded query plan.
 * @param includeSnippet - Whether to attach bounded previews.
 * @returns Ordered exact source occurrences.
 */
function findSourceMatches(
  content: string,
  plan: ReturnType<typeof expandSearchQuery>,
  includeSnippet: boolean,
): SourceContentMatch[] {
  const candidates: Array<{ token: string; kind: SourceSearchMatchKind }> = [
    { token: plan.normalizedQuery, kind: 'full-query' },
    ...plan.rawTokens.map((token) => ({ token, kind: 'raw-token' as const })),
    ...plan.expandedTokens.map((token) => ({ token, kind: 'expanded-token' as const })),
  ]
  const lower = foldCase(content)
  const lineIndex = createLineIndex(content)
  const snippetLines = includeSnippet ? lineIndex.lines() : undefined
  const byRange = new Map<string, SourceContentMatch>()
  const searches = candidates.flatMap(({ token, kind }) =>
    foldedForms(token).map((needle) => ({ token, needle, kind })),
  )
  for (const { token, needle, kind } of searches) {
    if (needle.length === 0) continue
    let offset = 0
    while (offset <= lower.length - needle.length) {
      const index = lower.indexOf(needle, offset)
      if (index < 0) break
      const range = lineIndex.range(index, index + needle.length)
      const match: SourceContentMatch = {
        range,
        matchedText: content.slice(index, index + needle.length),
        matchKind: kind,
        sourceToken: token,
        ...(includeSnippet && snippetLines !== undefined
          ? { snippet: buildSnippet(snippetLines, range) }
          : {}),
      }
      const key = rangeKey(range)
      const existing = byRange.get(key)
      if (
        existing === undefined ||
        MATCH_KIND_WEIGHT[kind] > MATCH_KIND_WEIGHT[existing.matchKind]
      ) {
        byRange.set(key, match)
      }
      offset = index + needle.length
    }
  }
  return [...byRange.values()].sort(compareSourceMatchesByPosition)
}

/**
 * Returns whether an occurrence overlaps a returned declaration selection range.
 * @param filePath - Canonical candidate file path.
 * @param match - Exact source occurrence.
 * @param groups - Returned semantic symbol groups.
 * @returns Whether the occurrence is already represented by a symbol result.
 */
function isRepresentedByReturnedSymbol(
  filePath: string,
  match: SourceContentMatch,
  groups: readonly ReferenceAwareSymbolResult[],
): boolean {
  return groups.some((group) =>
    group.hits.some(
      ({ symbol }) =>
        symbol.filePath === filePath && rangesOverlap(match.range, symbol.selectionRange),
    ),
  )
}

/**
 * Scores verified file occurrences independently from backend discovery scores.
 * @param matches - Verified source occurrences.
 * @param rawTermCount - Number of original whitespace terms.
 * @param backendScore - Backend candidate-discovery score.
 * @returns Composite semantic and backend score.
 */
function scoreFileMatches(
  matches: readonly SourceContentMatch[],
  rawTermCount: number,
  backendScore: number,
): number {
  const kinds = new Set(matches.map((match) => match.matchKind))
  const rawTokens = new Set(
    matches.filter((match) => match.matchKind === 'raw-token').map((match) => match.sourceToken),
  )
  const tier = kinds.has('full-query')
    ? 4
    : rawTermCount > 0 && rawTokens.size >= rawTermCount
      ? 3
      : kinds.has('raw-token')
        ? 2
        : 1
  return tier * 1_000_000 + matches.length * 1_000 + backendScore
}

/**
 * Builds a bounded source preview around one exact occurrence.
 * @param lines - Pre-split snippet lines without terminators.
 * @param matchRange - Exact occurrence range.
 * @returns Preview content and its independent source range.
 */
function buildSnippet(
  lines: readonly string[],
  matchRange: SourceRange,
): { range: SourceRange; content: string } {
  const startLine = Math.max(1, matchRange.startLine - 2)
  const endLine = Math.min(lines.length, matchRange.endLine + 2)
  const snippetLines = lines.slice(startLine - 1, endLine)
  return {
    range: {
      startLine,
      startColumn: 0,
      endLine,
      endColumn: snippetLines.at(-1)?.length ?? 0,
    },
    content: snippetLines.join('\n'),
  }
}

/**
 * Tests overlap between two half-open source ranges.
 * @param left - First range.
 * @param right - Second range.
 * @returns Whether the ranges share at least one source position.
 */
function rangesOverlap(left: SourceRange, right: SourceRange): boolean {
  return (
    comparePosition(left.startLine, left.startColumn, right.endLine, right.endColumn) < 0 &&
    comparePosition(right.startLine, right.startColumn, left.endLine, left.endColumn) < 0
  )
}

/**
 * Compares two source positions in document order.
 * @param leftLine - First position line.
 * @param leftColumn - First position column.
 * @param rightLine - Second position line.
 * @param rightColumn - Second position column.
 * @returns Negative, zero, or positive ordering value.
 */
function comparePosition(
  leftLine: number,
  leftColumn: number,
  rightLine: number,
  rightColumn: number,
): number {
  return leftLine - rightLine || leftColumn - rightColumn
}

/**
 * Produces a stable key for exact-range provenance collapsing.
 * @param range - Exact half-open range.
 * @returns Stable coordinate key.
 */
function rangeKey(range: SourceRange): string {
  return `${range.startLine}:${range.startColumn}:${range.endLine}:${range.endColumn}`
}

/**
 * Orders exact source matches by their complete half-open range.
 * @param left - First source match.
 * @param right - Second source match.
 * @returns Comparator value.
 */
function compareSourceMatchesByPosition(
  left: SourceContentMatch,
  right: SourceContentMatch,
): number {
  return (
    comparePosition(
      left.range.startLine,
      left.range.startColumn,
      right.range.startLine,
      right.range.startColumn,
    ) ||
    comparePosition(
      left.range.endLine,
      left.range.endColumn,
      right.range.endLine,
      right.range.endColumn,
    ) ||
    MATCH_KIND_WEIGHT[right.matchKind] - MATCH_KIND_WEIGHT[left.matchKind] ||
    left.sourceToken.localeCompare(right.sourceToken)
  )
}

/**
 * Orders discovery matches by provenance strength before source position.
 * @param left - First source match.
 * @param right - Second source match.
 * @returns Comparator value.
 */
function compareSourceMatchesByRelevance(
  left: SourceContentMatch,
  right: SourceContentMatch,
): number {
  return (
    MATCH_KIND_WEIGHT[right.matchKind] - MATCH_KIND_WEIGHT[left.matchKind] ||
    compareSourceMatchesByPosition(left, right)
  )
}

/**
 * Resolves a canonical path's workspace with a compatibility fallback.
 * @param filePath - Canonical or legacy file path.
 * @param fallback - Explicit workspace filter, when present.
 * @returns Workspace name.
 */
function workspaceFromPath(filePath: string, fallback: string | undefined): string {
  return splitWorkspaceIdentity(filePath)?.workspace ?? fallback ?? 'default'
}

/**
 * Builds stable identity terms used to retrieve public routes.
 * @param query - Original query.
 * @param declaredName - Declaration spelling.
 * @returns Deduplicated ordered identity terms.
 */
function identityTerms(query: string, declaredName: string): string[] {
  return [...new Set([query.trim(), declaredName].filter((value) => value.length > 0))].sort()
}

/**
 * Deduplicates structured logical lookups without flattening their fields.
 * @param lookups - Structured lookup candidates.
 * @returns Stable distinct lookups.
 */
function deduplicateLogicalLookups(lookups: readonly LogicalSymbolLookup[]): LogicalSymbolLookup[] {
  return deduplicateBy(lookups, (lookup) =>
    JSON.stringify([
      lookup.workspace,
      lookup.surface,
      lookup.name,
      lookup.space,
      lookup.ownerId,
      lookup.memberKind,
      lookup.memberDispatch,
      lookup.memberAccessor,
      lookup.nativeKind,
    ]),
  )
}

/**
 * Deduplicates values by a caller-provided stable key.
 * @param values - Input values.
 * @param key - Stable key selector.
 * @returns Distinct values in last-value map order.
 */
function deduplicateBy<T>(values: readonly T[], key: (value: T) => string): T[] {
  return [...new Map(values.map((value) => [key(value), value])).values()]
}

/**
 * Groups values under caller-provided string keys while preserving input order.
 * @param values - Input values.
 * @param key - Group key selector.
 * @returns Mutable grouped value arrays.
 */
function groupBy<T>(values: readonly T[], key: (value: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const value of values) {
    const groupKey = key(value)
    const group = groups.get(groupKey) ?? []
    group.push(value)
    groups.set(groupKey, group)
  }
  return groups
}

/**
 * Sorts declarations by canonical source location.
 * @param values - Logical declarations.
 * @returns Deterministically ordered declarations.
 */
function sortDeclarations(values: readonly LogicalDeclaration[]): LogicalDeclaration[] {
  return [...values].sort(
    (left, right) =>
      left.declaration.location.filePath.localeCompare(right.declaration.location.filePath) ||
      left.declaration.location.line - right.declaration.location.line ||
      left.declaration.location.column - right.declaration.location.column ||
      left.declaration.symbolId.localeCompare(right.declaration.symbolId),
  )
}

/**
 * Sorts public bindings by surface, spelling, space, and identity.
 * @param values - Public binding values.
 * @returns Deterministically ordered bindings.
 */
function sortBindings(values: readonly PublicBinding[]): PublicBinding[] {
  return [...values].sort(
    (left, right) =>
      left.surface.localeCompare(right.surface) ||
      left.exportedName.localeCompare(right.exportedName) ||
      left.space.localeCompare(right.space) ||
      left.id.localeCompare(right.id),
  )
}

/**
 * Orders backend symbol hits deterministically within a semantic group.
 * @param left - First hit.
 * @param right - Second hit.
 * @returns Comparator value.
 */
function compareHits(left: ReferenceAwareSymbolHit, right: ReferenceAwareSymbolHit): number {
  return (
    right.score - left.score ||
    left.symbol.filePath.localeCompare(right.symbol.filePath) ||
    left.symbol.line - right.symbol.line ||
    left.symbol.id.localeCompare(right.symbol.id)
  )
}

/**
 * Orders logical symbol groups by semantic tier before backend score.
 * @param left - First result group.
 * @param right - Second result group.
 * @returns Comparator value.
 */
function compareResults(
  left: ReferenceAwareSymbolResult,
  right: ReferenceAwareSymbolResult,
): number {
  return (
    SYMBOL_TIER_WEIGHT[right.matchTier] - SYMBOL_TIER_WEIGHT[left.matchTier] ||
    right.score - left.score ||
    (left.logicalTarget?.id ?? left.hits[0]?.symbol.id ?? '').localeCompare(
      right.logicalTarget?.id ?? right.hits[0]?.symbol.id ?? '',
    )
  )
}
