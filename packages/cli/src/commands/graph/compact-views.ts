import {
  normalizeDeclarationText,
  type ProjectedSymbolGroup,
  type ResolvedSymbolImpactResult,
  type RunGraphHotspotsResult,
  type RunGraphSearchResult,
  type SearchOtherMatch,
  type SymbolAmbiguousImpactResult,
} from '@specd/sdk'
import { renderSnippetBlock } from './render-snippet-block.js'
import { splitWorkspaceIdentity } from './resolve-impact-file-selectors.js'

const EXACT_MATCH_TIERS = new Set([
  'exact-logical-identity',
  'exact-public-binding',
  'exact-declaration',
  'exact-declaration-case',
  'exact-declaration-ci',
  'normalized-declaration',
])

const DEFAULT_TRANSITIVE_CAP = 5

/** Line range covered by a compact preview, carried for text rendering only. */
export interface CompactSnippetRange {
  readonly startLine: number
  readonly endLine: number
}

/** Limit and truncation metadata emitted on compact views. */
export interface CompactMeta {
  readonly limit: number
  readonly hasMore: boolean
}

/** Omission and expansion metadata emitted on compact views. */
export interface CompactOmitted {
  readonly tests?: number
  readonly ignored?: number
  readonly entries?: number
  readonly transitiveFiles?: number
  readonly expandCommand?: string
}

/** Compact exact symbol match row. */
export interface CompactExactSymbolRow {
  readonly workspace: string
  readonly selector: string
  readonly line: number
  readonly declarationText?: string
  readonly comment?: string
  readonly snippet?: string
  readonly snippetRange?: CompactSnippetRange
}

/** Compact related/discovery symbol match row. */
export interface CompactRelatedSymbolRow {
  readonly workspace: string
  readonly selector: string
  readonly line: number
  readonly comment?: string
  readonly snippet?: string
  readonly snippetRange?: CompactSnippetRange
}

/** Compact flat source-file match row. */
export interface CompactFileMatchRow {
  readonly line: number
  readonly col: number
  readonly text: string
  readonly snippet?: string
  readonly snippetRange?: CompactSnippetRange
}

/** Compact source-file search entry. */
export interface CompactFileEntry {
  readonly workspace: string
  readonly path: string
  readonly totalMatches: number
  readonly matches: readonly CompactFileMatchRow[]
}

/** Compact spec search row. */
export interface CompactSpecRow {
  readonly workspace: string
  readonly specId: string
  readonly path: string
  readonly line: number
  readonly snippet?: string
  readonly snippetRange?: CompactSnippetRange
  readonly content?: string
}

/** Compact document search row. */
export interface CompactDocumentRow {
  readonly workspace: string
  readonly path: string
  readonly line: number
  readonly snippet?: string
  readonly snippetRange?: CompactSnippetRange
}

/** Unified compact `graph search` view shared by `text`, `json`, and `toon`. */
export interface CompactGraphSearchView {
  readonly query: string
  readonly exactSymbols?: readonly CompactExactSymbolRow[]
  readonly relatedSymbols?: readonly CompactRelatedSymbolRow[]
  readonly files?: readonly CompactFileEntry[]
  readonly specs?: readonly CompactSpecRow[]
  readonly documents?: readonly CompactDocumentRow[]
  readonly otherMatches?: readonly SearchOtherMatch[]
  readonly meta: CompactMeta
  readonly omitted?: CompactOmitted
}

/** Compact direct caller row for resolved symbol impact. */
export interface CompactImpactCallerRow {
  readonly path: string
  readonly line?: number
  readonly caller: string
}

/** Compact transitive blast-radius row for resolved symbol impact. */
export interface CompactTransitiveRow {
  readonly depth: number
  readonly path: string
  readonly line?: number
  readonly caller: string
}

/** Compact affected spec row for impact. */
export interface CompactImpactSpecRow {
  readonly specId: string
  readonly relation: 'direct' | 'blast-radius'
}

/** Unified compact resolved `graph impact --symbol` view. */
export interface CompactResolvedImpactView {
  readonly status: 'resolved'
  readonly target: {
    readonly selector: string
    readonly line: number
  }
  readonly metrics: {
    readonly risk: string
    readonly direction: string
    readonly depth: number
    readonly directDeps: number
    readonly transitiveDeps: number
    readonly affectedFiles: number
  }
  readonly directCallers: readonly CompactImpactCallerRow[]
  readonly transitiveFiles?: readonly CompactTransitiveRow[]
  readonly transitiveByWorkspace?: Readonly<Record<string, number>>
  readonly specs?: readonly CompactImpactSpecRow[]
  readonly omitted?: CompactOmitted
}

/** Actionable candidate row for ambiguous `graph impact --symbol`. */
export interface CompactAmbiguousCandidateRow {
  readonly selector: string
  readonly line: number
  readonly command: string
}

/** Unified compact ambiguous `graph impact --symbol` view. */
export interface CompactAmbiguousImpactView {
  readonly status: 'ambiguous'
  readonly symbol: string
  readonly directionApplied: false
  readonly totalCandidates: number
  readonly omittedCandidates?: number
  readonly hint?: string
  readonly candidates: readonly CompactAmbiguousCandidateRow[]
}

/** Compact hotspot row shared by `text`, `json`, and `toon`. */
export interface CompactHotspotRow {
  readonly score: number
  readonly risk: string
  readonly selector: string
  readonly line: number
  readonly directCallers: number
  readonly fileImporters: number
  readonly comment?: string
}

/** Unified compact `graph hotspots` view. */
export interface CompactGraphHotspotsView {
  readonly totalSymbols: number
  readonly entries: readonly CompactHotspotRow[]
  readonly meta: CompactMeta
  readonly omitted?: CompactOmitted
}

/**
 * Resolves the workspace name for a projected symbol group.
 * @param group - Projected symbol group.
 * @returns Workspace name or empty string.
 */
function resolveGroupWorkspace(group: ProjectedSymbolGroup): string {
  if (group.logicalTarget !== null) {
    return group.logicalTarget.workspace
  }
  const firstHit = group.hits[0]
  if (firstHit !== undefined) {
    return splitWorkspaceIdentity(firstHit.symbol.filePath)?.workspace ?? ''
  }
  return ''
}

/**
 * Resolves the primary 1-based declaration line for a symbol group.
 * @param group - Projected symbol group.
 * @returns Primary line number.
 */
function resolveGroupLine(group: ProjectedSymbolGroup): number {
  return group.declarations[0]?.declaration.location.line ?? group.hits[0]?.symbol.line ?? 1
}

/**
 * Extracts a short workspace/package bucket label from a project-relative path.
 * @param projectRelativePath - Repository-relative file path.
 * @returns Workspace or top-level directory bucket name.
 */
function extractWorkspaceBucket(projectRelativePath: string): string {
  const normalized = projectRelativePath.replace(/\\/g, '/')
  const wsPrefix = splitWorkspaceIdentity(normalized)?.workspace
  if (wsPrefix !== undefined && wsPrefix.length > 0) {
    return wsPrefix
  }
  const parts = normalized.split('/')
  if ((parts[0] === 'packages' || parts[0] === 'apps') && parts[1] !== undefined) {
    return parts[1]
  }
  return parts[0] ?? 'root'
}

/**
 * Projects a `RunGraphSearchResult` into the compact default view shared by
 * `text`, `json`, and `toon`.
 * @param query - Original search query string.
 * @param result - SDK search result.
 * @param options - Compact projection flags.
 * @param options.includeDocs - Include cleaned symbol comments.
 * @param options.includeSnippet - Include code/text snippets.
 * @param options.includeSnippetRange - Carry each preview's line range (text output).
 * @param options.expandFlags - Active CLI flags to preserve in `expandCommand`.
 * @returns Compact graph search view.
 */
export function projectCompactSearch(
  query: string,
  result: RunGraphSearchResult,
  options: {
    readonly includeDocs: boolean
    readonly includeSnippet: boolean
    readonly includeSnippetRange?: boolean
    readonly expandFlags?: readonly string[]
  },
): CompactGraphSearchView {
  const exactSymbols: CompactExactSymbolRow[] = []
  const relatedSymbols: CompactRelatedSymbolRow[] = []
  const preview = (
    snippet: string | undefined,
    startLine: number | undefined,
    endLine: number | undefined,
  ): { snippet?: string; snippetRange?: CompactSnippetRange } => {
    if (!options.includeSnippet || snippet === undefined) return {}
    return {
      snippet,
      ...(options.includeSnippetRange === true && startLine !== undefined && endLine !== undefined
        ? { snippetRange: { startLine, endLine } }
        : {}),
    }
  }

  for (const group of result.symbols) {
    const workspace = resolveGroupWorkspace(group)
    const line = resolveGroupLine(group)
    const firstHit = group.hits[0]
    const comment =
      options.includeDocs &&
      typeof firstHit?.symbol.comment === 'string' &&
      firstHit.symbol.comment.length > 0
        ? firstHit.symbol.comment
        : undefined
    const snippetFields =
      firstHit === undefined ? {} : preview(firstHit.snippet, firstHit.startLine, firstHit.endLine)

    if (EXACT_MATCH_TIERS.has(group.matchTier)) {
      const declText =
        firstHit?.symbol.declarationText !== undefined
          ? normalizeDeclarationText(firstHit.symbol.declarationText, 120)
          : undefined
      exactSymbols.push({
        workspace,
        selector: group.selector,
        line,
        ...(declText !== undefined ? { declarationText: declText } : {}),
        ...(comment !== undefined ? { comment } : {}),
        ...snippetFields,
      })
    } else {
      relatedSymbols.push({
        workspace,
        selector: group.selector,
        line,
        ...(comment !== undefined ? { comment } : {}),
        ...snippetFields,
      })
    }
  }

  const files: CompactFileEntry[] = result.files.map((item) => ({
    workspace: item.workspace,
    path: item.projectRelativePath,
    totalMatches: item.totalMatches,
    matches: item.matches.map((m) => ({
      line: m.range.startLine,
      col: m.range.startColumn,
      text: m.matchedText,
      ...(m.snippet === undefined
        ? {}
        : preview(m.snippet.content, m.snippet.range.startLine, m.snippet.range.endLine)),
    })),
  }))

  const specs: CompactSpecRow[] = result.specs.map((item) => ({
    workspace: item.workspace,
    specId: item.specId,
    path: item.path,
    line: item.startLine,
    ...preview(item.snippet, item.startLine, item.endLine),
    ...(item.content !== undefined ? { content: item.content } : {}),
  }))

  const documents: CompactDocumentRow[] = result.documents.map((item) => ({
    workspace: item.workspace,
    path: item.projectRelativePath,
    line: item.startLine,
    ...preview(item.snippet, item.startLine, item.endLine),
  }))

  const omittedEntries: {
    tests?: number
    ignored?: number
    expandCommand?: string
  } = {}
  if (result.omittedCounts.tests > 0) omittedEntries.tests = result.omittedCounts.tests
  if (result.omittedCounts.ignored > 0) omittedEntries.ignored = result.omittedCounts.ignored
  if (result.meta.hasMore) {
    const flagPart =
      options.expandFlags !== undefined && options.expandFlags.length > 0
        ? ` ${options.expandFlags.join(' ')}`
        : ''
    omittedEntries.expandCommand = `specd graph search "${query}"${flagPart} --limit ${String(result.meta.limit * 2)}`
  }
  const hasOmitted = Object.keys(omittedEntries).length > 0

  return {
    query,
    ...(exactSymbols.length > 0 ? { exactSymbols } : {}),
    ...(relatedSymbols.length > 0 ? { relatedSymbols } : {}),
    ...(files.length > 0 ? { files } : {}),
    ...(specs.length > 0 ? { specs } : {}),
    ...(documents.length > 0 ? { documents } : {}),
    ...(result.otherMatches !== undefined && result.otherMatches.length > 0
      ? { otherMatches: result.otherMatches }
      : {}),
    meta: result.meta,
    ...(hasOmitted ? { omitted: omittedEntries } : {}),
  }
}

/**
 * Appends the labeled preview block of a compact row, when it carries one.
 * @param lines - Mutable output line buffer.
 * @param row - Compact row with an optional preview and its line range.
 * @param row.snippet - Preview text.
 * @param row.snippetRange - Lines covered by the preview.
 */
function renderCompactPreview(
  lines: string[],
  row: { readonly snippet?: string; readonly snippetRange?: CompactSnippetRange },
): void {
  if (row.snippet === undefined || row.snippetRange === undefined) return
  renderSnippetBlock(lines, row.snippet, row.snippetRange.startLine, row.snippetRange.endLine)
}

/**
 * Formats a `CompactGraphSearchView` as concise `rg`-style text.
 * @param view - Compact graph search view.
 * @returns Rendered text output.
 */
export function formatCompactSearchText(view: CompactGraphSearchView): string {
  const lines: string[] = []
  const moreTag = view.meta.hasMore ? ' — more available' : ''
  const exactCount = view.exactSymbols?.length ?? 0
  const relatedCount = view.relatedSymbols?.length ?? 0
  const totalSymbols = exactCount + relatedCount

  if (totalSymbols > 0) {
    lines.push(
      `Symbols (${String(totalSymbols)} shown, limit ${String(view.meta.limit)}${moreTag}):`,
    )
    if (view.exactSymbols !== undefined && view.exactSymbols.length > 0) {
      lines.push(`  Exact (${String(view.exactSymbols.length)}):`)
      for (const row of view.exactSymbols) {
        lines.push(`    [${row.workspace}] ${row.selector} (L${String(row.line)})`)
        if (row.declarationText !== undefined) {
          lines.push(`      ${row.declarationText}`)
        }
        if (row.comment !== undefined) {
          lines.push(`      // ${row.comment.replace(/\r?\n/g, ' ').trim()}`)
        }
        renderCompactPreview(lines, row)
      }
    }
    if (view.relatedSymbols !== undefined && view.relatedSymbols.length > 0) {
      lines.push(`  Related (${String(view.relatedSymbols.length)}):`)
      for (const row of view.relatedSymbols) {
        lines.push(`    [${row.workspace}] ${row.selector} (L${String(row.line)})`)
        if (row.comment !== undefined) {
          lines.push(`      // ${row.comment.replace(/\r?\n/g, ' ').trim()}`)
        }
        renderCompactPreview(lines, row)
      }
    }
  }

  if (view.files !== undefined && view.files.length > 0) {
    if (lines.length > 0) lines.push('')
    lines.push(`Files (${String(view.files.length)}, limit ${String(view.meta.limit)}${moreTag}):`)
    for (const file of view.files) {
      const remaining = Math.max(0, file.totalMatches - file.matches.length)
      lines.push(`  ${file.path} [${file.workspace}] (${String(file.totalMatches)} matches)`)
      for (const m of file.matches) {
        lines.push(`    ${String(m.line)}:${String(m.col)}  ${m.text}`)
        renderCompactPreview(lines, m)
      }
      if (remaining > 0) {
        lines.push(`    ... (+${String(remaining)} more)`)
      }
    }
  }

  if (view.specs !== undefined && view.specs.length > 0) {
    if (lines.length > 0) lines.push('')
    lines.push(`Specs (${String(view.specs.length)}, limit ${String(view.meta.limit)}${moreTag}):`)
    for (const spec of view.specs) {
      lines.push(`  [${spec.workspace}] ${spec.specId} (${spec.path}:${String(spec.line)})`)
      renderCompactPreview(lines, spec)
    }
  }

  if (view.documents !== undefined && view.documents.length > 0) {
    if (lines.length > 0) lines.push('')
    lines.push(
      `Documents (${String(view.documents.length)}, limit ${String(view.meta.limit)}${moreTag}):`,
    )
    for (const doc of view.documents) {
      lines.push(`  [${doc.workspace}] ${doc.path}:${String(doc.line)}`)
      renderCompactPreview(lines, doc)
    }
  }

  if (view.otherMatches !== undefined && view.otherMatches.length > 0) {
    if (lines.length > 0) lines.push('')
    lines.push('Other matches (up to 5 per other category):')
    for (const item of view.otherMatches) {
      if (item.type === 'spec') {
        lines.push(`  [spec] ${item.label} (L${String(item.line)})`)
      } else if (item.type === 'document' && item.label === item.path) {
        lines.push(`  [document] ${item.path}:${String(item.line)}`)
      } else {
        lines.push(`  [${item.type}] ${item.path}:${String(item.line)}  ${item.label}`)
      }
    }
  }

  if (lines.length === 0) {
    lines.push(`No results found for "${view.query}".`)
  }

  if (view.omitted !== undefined) {
    const parts: string[] = []
    if (view.omitted.tests !== undefined && view.omitted.tests > 0) {
      parts.push(`${String(view.omitted.tests)} test files`)
    }
    if (view.omitted.ignored !== undefined && view.omitted.ignored > 0) {
      parts.push(`${String(view.omitted.ignored)} ignored files`)
    }
    if (parts.length > 0) {
      lines.push('')
      lines.push(`ℹ Excluded: ${parts.join(', ')} (--include-tests / --include-ignored / --all)`)
    }
    if (view.omitted.expandCommand !== undefined) {
      lines.push(
        `ℹ More results available (limit ${String(view.meta.limit)}). Run: ${view.omitted.expandCommand}`,
      )
    }
  }

  return lines.join('\n')
}

/**
 * Projects an ambiguous symbol impact result into the unified actionable compact view.
 * @param result - SDK ambiguous symbol impact result.
 * @param directionFlag - Raw CLI `--direction` flag value to preserve in retry commands.
 * @param format - Active CLI output format to preserve in retry commands when non-text.
 * @returns Compact ambiguous impact view.
 */
export function projectCompactAmbiguousImpact(
  result: SymbolAmbiguousImpactResult,
  directionFlag: string,
  format?: string,
): CompactAmbiguousImpactView {
  const omittedCandidates = Math.max(0, result.totalCandidates - result.candidates.length)
  const formatFlag = format !== undefined && format !== 'text' ? ` --format ${format}` : ''
  return {
    status: 'ambiguous',
    symbol: result.symbol,
    directionApplied: false,
    totalCandidates: result.totalCandidates,
    ...(omittedCandidates > 0
      ? {
          omittedCandidates,
          hint: 'Narrow with a file-qualified selector (<path>:<kind>:<name>) or Owner.member.',
        }
      : {}),
    candidates: result.candidates.map((c) => ({
      selector: c.selector,
      line: c.symbol.line,
      command: `specd graph impact --symbol "${c.selector}" --direction ${directionFlag}${formatFlag}`,
    })),
  }
}

/**
 * Formats an ambiguous symbol impact view as actionable text.
 * @param view - Compact ambiguous impact view.
 * @param totalCandidates - Total number of matching symbol candidates.
 * @returns Rendered text output.
 */
export function formatCompactAmbiguousImpactText(
  view: CompactAmbiguousImpactView,
  totalCandidates: number,
): string {
  const lines = [
    `⚠ Ambiguous symbol "${view.symbol}": ${String(totalCandidates)} candidates match. Traversal NOT performed (--direction was not applied).`,
    '',
    'Run again with one exact selector:',
  ]
  view.candidates.forEach((c, idx) => {
    lines.push(`  ${String(idx + 1)}. ${c.command}`)
  })
  if (totalCandidates > view.candidates.length) {
    lines.push(`  ... and ${String(totalCandidates - view.candidates.length)} more candidates`)
  }
  return lines.join('\n')
}

/**
 * Projects a resolved symbol impact result into the compact default view.
 * @param result - SDK resolved symbol impact result.
 * @param options - Compact projection options.
 * @param options.direction - Raw CLI direction label.
 * @param options.depth - Maximum traversal depth.
 * @param options.allFiles - Whether to uncollapse all `depth >= 2` entries.
 * @param options.format - Active CLI output format for `expandCommand`.
 * @returns Compact resolved impact view.
 */
export function projectCompactResolvedImpact(
  result: ResolvedSymbolImpactResult,
  options: {
    readonly direction: string
    readonly depth: number
    readonly allFiles: boolean
    readonly format?: string
  },
): CompactResolvedImpactView {
  const directCallers: CompactImpactCallerRow[] = []
  const allTransitive: CompactTransitiveRow[] = []
  const filesWithSymbols = new Set<string>()
  const fileMinDepth = new Map<string, number>()

  const recordFileDepth = (filePath: string | undefined, depth: number): void => {
    if (filePath === undefined || filePath.length === 0) return
    const prev = fileMinDepth.get(filePath)
    if (prev === undefined || depth < prev) {
      fileMinDepth.set(filePath, depth)
    }
  }

  for (const ev of result.physicalEvidence) {
    recordFileDepth(ev.sourceProjectRelativePath, ev.depth)
  }
  for (const target of result.semanticAffectedTargets) {
    if (target.kind === 'logical-target') {
      for (const decl of target.declarations) {
        recordFileDepth(decl.projectRelativePath, target.depth)
      }
    } else {
      recordFileDepth(target.projectRelativePath, target.depth)
    }
  }

  for (const sym of result.impact.affectedSymbols) {
    const path = sym.projectRelativePath || sym.filePath
    filesWithSymbols.add(path)
    recordFileDepth(path, sym.depth)
    if (sym.depth <= 1) {
      directCallers.push({ path, line: sym.line, caller: sym.name })
    } else {
      allTransitive.push({ depth: sym.depth, path, line: sym.line, caller: sym.name })
    }
  }

  for (const file of result.impact.affectedFiles) {
    if (!filesWithSymbols.has(file)) {
      const knownDepth = fileMinDepth.get(file)
      const isBarrel = /(?:^|\/)index\.[cm]?[jt]sx?$/.test(file.replace(/\\/g, '/'))
      const callerLabel = isBarrel ? 're-export' : 'file-dep'
      if (knownDepth === 1 || (knownDepth === undefined && options.depth === 1)) {
        directCallers.push({ path: file, caller: callerLabel })
      } else {
        allTransitive.push({
          depth: knownDepth ?? 2,
          path: file,
          caller: callerLabel,
        })
      }
    }
  }

  allTransitive.sort(
    (a, b) => a.depth - b.depth || a.path.localeCompare(b.path) || (a.line ?? 0) - (b.line ?? 0),
  )

  let transitiveFiles: CompactTransitiveRow[] | undefined
  let transitiveByWorkspace: Record<string, number> | undefined
  let omittedTransitiveCount = 0

  if (allTransitive.length > 0) {
    if (options.allFiles || allTransitive.length <= DEFAULT_TRANSITIVE_CAP) {
      transitiveFiles = allTransitive
    } else {
      transitiveFiles = allTransitive.slice(0, DEFAULT_TRANSITIVE_CAP)
      const rest = allTransitive.slice(DEFAULT_TRANSITIVE_CAP)
      omittedTransitiveCount = rest.length
      transitiveByWorkspace = {}
      for (const item of rest) {
        const ws = extractWorkspaceBucket(item.path)
        transitiveByWorkspace[ws] = (transitiveByWorkspace[ws] ?? 0) + 1
      }
    }
  }

  const specs: CompactImpactSpecRow[] = []
  if (result.coveringSpecs !== undefined && result.coveringSpecs.length > 0) {
    for (const cs of result.coveringSpecs) {
      specs.push({
        specId: cs.specId,
        relation: cs.minDepth === 0 ? 'direct' : 'blast-radius',
      })
    }
  } else if (result.impact.affectedSpecs !== undefined) {
    for (const specId of result.impact.affectedSpecs) {
      specs.push({ specId, relation: 'blast-radius' })
    }
  }

  const omittedEntries: {
    tests?: number
    ignored?: number
    transitiveFiles?: number
    expandCommand?: string
  } = {}
  if (result.omittedCounts.tests > 0) omittedEntries.tests = result.omittedCounts.tests
  if (result.omittedCounts.ignored > 0) omittedEntries.ignored = result.omittedCounts.ignored
  if (omittedTransitiveCount > 0) {
    const formatFlag =
      options.format !== undefined && options.format !== 'text' ? ` --format ${options.format}` : ''
    omittedEntries.transitiveFiles = omittedTransitiveCount
    omittedEntries.expandCommand = `specd graph impact --symbol "${result.selector}" --direction ${options.direction} --depth ${String(options.depth)} --all-files${formatFlag}`
  }

  const transitiveDeps = result.indirectDepsCount + result.transitiveDepsCount

  return {
    status: 'resolved',
    target: {
      selector: result.selector,
      line: result.symbol.line,
    },
    metrics: {
      risk: result.riskLevel,
      direction: options.direction,
      depth: options.depth,
      directDeps: result.directDepsCount,
      transitiveDeps,
      affectedFiles: result.affectedFilesCount,
    },
    directCallers,
    ...(transitiveFiles !== undefined ? { transitiveFiles } : {}),
    ...(transitiveByWorkspace !== undefined ? { transitiveByWorkspace } : {}),
    ...(specs.length > 0 ? { specs } : {}),
    ...(Object.keys(omittedEntries).length > 0 ? { omitted: omittedEntries } : {}),
  }
}

/**
 * Formats a compact resolved impact view as concise text.
 * @param view - Compact resolved impact view.
 * @returns Rendered text output.
 */
export function formatCompactResolvedImpactText(view: CompactResolvedImpactView): string {
  const lines: string[] = [
    `Impact: ${view.target.selector} (L${String(view.target.line)})  direction=${view.metrics.direction}  depth=${String(view.metrics.depth)}  risk=${view.metrics.risk}`,
    `Summary: ${String(view.metrics.directDeps)} direct · ${String(view.metrics.transitiveDeps)} transitive · ${String(view.metrics.affectedFiles)} files${view.specs !== undefined ? ` · ${String(view.specs.length)} specs` : ''}`,
  ]

  if (view.directCallers.length > 0) {
    lines.push('')
    lines.push(`Direct callers (depth=1, all ${String(view.directCallers.length)} shown):`)
    for (const item of view.directCallers) {
      const loc =
        item.line !== undefined && item.line > 0 ? `${item.path}:${String(item.line)}` : item.path
      lines.push(`  ${loc}  ${item.caller}`)
    }
  }

  if (view.transitiveFiles !== undefined && view.transitiveFiles.length > 0) {
    lines.push('')
    const totalTransitive = view.transitiveFiles.length + (view.omitted?.transitiveFiles ?? 0)
    lines.push(
      `Transitive blast radius (depth>=2, ${String(view.transitiveFiles.length)} of ${String(totalTransitive)} shown):`,
    )
    for (const item of view.transitiveFiles) {
      const loc =
        item.line !== undefined && item.line > 0 ? `${item.path}:${String(item.line)}` : item.path
      lines.push(`  [d=${String(item.depth)}] ${loc}  ${item.caller}`)
    }
    if (view.omitted?.transitiveFiles !== undefined && view.omitted.transitiveFiles > 0) {
      const wsSummary =
        view.transitiveByWorkspace !== undefined
          ? Object.entries(view.transitiveByWorkspace)
              .map(([ws, n]) => `${ws} (${String(n)})`)
              .join(', ')
          : ''
      lines.push(
        `  ... and ${String(view.omitted.transitiveFiles)} more transitive entries${wsSummary ? ` across ${wsSummary}` : ''}`,
      )
    }
  }

  if (view.specs !== undefined && view.specs.length > 0) {
    lines.push('')
    const directSpecs = view.specs.filter((s) => s.relation === 'direct').map((s) => s.specId)
    const blastSpecs = view.specs.filter((s) => s.relation === 'blast-radius').map((s) => s.specId)
    lines.push('Affected specs:')
    if (directSpecs.length > 0) lines.push(`  Direct: ${directSpecs.join(', ')}`)
    if (blastSpecs.length > 0) lines.push(`  Blast radius: ${blastSpecs.join(', ')}`)
  }

  if (view.omitted !== undefined) {
    const notes: string[] = []
    if (view.omitted.tests !== undefined && view.omitted.tests > 0) {
      notes.push(`${String(view.omitted.tests)} test files`)
    }
    if (view.omitted.ignored !== undefined && view.omitted.ignored > 0) {
      notes.push(`${String(view.omitted.ignored)} ignored files`)
    }
    if (notes.length > 0) {
      lines.push('')
      lines.push(`ℹ Excluded: ${notes.join(', ')} (--include-tests / --include-ignored / --all)`)
    }
    if (view.omitted.expandCommand !== undefined) {
      lines.push(`ℹ Expand all transitives: ${view.omitted.expandCommand}`)
    }
  }

  return lines.join('\n')
}

/**
 * Projects a `RunGraphHotspotsResult` into the compact default view.
 * @param result - SDK hotspots result.
 * @param options - Compact projection options.
 * @param options.includeDocs - Include cleaned symbol comments.
 * @param options.expandFlags - Active CLI flags to preserve in `expandCommand`.
 * @returns Compact hotspots view.
 */
export function projectCompactHotspots(
  result: RunGraphHotspotsResult,
  options: { readonly includeDocs: boolean; readonly expandFlags?: readonly string[] },
): CompactGraphHotspotsView {
  const entries: CompactHotspotRow[] = result.entries.map((entry) => {
    const comment =
      options.includeDocs &&
      typeof entry.symbol.comment === 'string' &&
      entry.symbol.comment.length > 0
        ? entry.symbol.comment
        : undefined
    return {
      score: entry.score,
      risk: entry.riskLevel,
      selector: entry.selector,
      line: entry.symbol.line,
      directCallers: entry.directCallers,
      fileImporters: entry.fileImporters,
      ...(comment !== undefined ? { comment } : {}),
    }
  })

  const omittedEntries: {
    entries?: number
    tests?: number
    ignored?: number
    expandCommand?: string
  } = {}
  const omittedCount = Math.max(0, result.totalSymbols - entries.length)
  if (result.meta.hasMore && omittedCount > 0) {
    const flagPart =
      options.expandFlags !== undefined && options.expandFlags.length > 0
        ? ` ${options.expandFlags.join(' ')}`
        : ''
    omittedEntries.entries = omittedCount
    omittedEntries.expandCommand = `specd graph hotspots${flagPart} --limit ${String(result.meta.limit * 2)}`
  }
  if (result.omittedCounts.tests > 0) omittedEntries.tests = result.omittedCounts.tests
  if (result.omittedCounts.ignored > 0) omittedEntries.ignored = result.omittedCounts.ignored

  return {
    totalSymbols: result.totalSymbols,
    entries,
    meta: result.meta,
    ...(Object.keys(omittedEntries).length > 0 ? { omitted: omittedEntries } : {}),
  }
}

/**
 * Formats a `CompactGraphHotspotsView` as a concise ranked table.
 * @param view - Compact hotspots view.
 * @returns Rendered text output.
 */
export function formatCompactHotspotsText(view: CompactGraphHotspotsView): string {
  if (view.entries.length === 0) {
    const lines = ['No hotspots found.']
    if (view.omitted !== undefined) {
      const parts: string[] = []
      if (view.omitted.tests !== undefined) parts.push(`${String(view.omitted.tests)} test files`)
      if (view.omitted.ignored !== undefined)
        parts.push(`${String(view.omitted.ignored)} ignored files`)
      if (parts.length > 0) {
        lines.push('')
        lines.push(`ℹ Excluded: ${parts.join(', ')} (--include-tests / --include-ignored / --all)`)
      }
    }
    return lines.join('\n')
  }

  const lines: string[] = [
    `Hotspots (${String(view.entries.length)} of ${String(view.totalSymbols)} symbols, limit ${String(view.meta.limit)}):`,
    '',
    `${'Score'.padStart(6)}  ${'Risk'.padEnd(8)}  ${'Callers'.padStart(7)}  ${'Importers'.padStart(9)}  ${'Line'.padStart(5)}  Selector`,
    '─'.repeat(100),
  ]

  for (const entry of view.entries) {
    lines.push(
      `${String(entry.score).padStart(6)}  ${entry.risk.padEnd(8)}  ${String(entry.directCallers).padStart(7)}  ${String(entry.fileImporters).padStart(9)}  ${String(entry.line).padStart(5)}  ${entry.selector}`,
    )
    if (entry.comment !== undefined) {
      lines.push(`        // ${entry.comment.replace(/\r?\n/g, ' ').trim()}`)
    }
  }

  if (view.omitted !== undefined) {
    const parts: string[] = []
    if (view.omitted.tests !== undefined) parts.push(`${String(view.omitted.tests)} test files`)
    if (view.omitted.ignored !== undefined)
      parts.push(`${String(view.omitted.ignored)} ignored files`)
    if (parts.length > 0) {
      lines.push('')
      lines.push(`ℹ Excluded: ${parts.join(', ')} (--include-tests / --include-ignored / --all)`)
    }
    if (view.omitted.expandCommand !== undefined) {
      lines.push(
        `ℹ Showing top ${String(view.entries.length)} of ${String(view.totalSymbols)}. Run: ${view.omitted.expandCommand}`,
      )
    }
  }

  return lines.join('\n')
}
