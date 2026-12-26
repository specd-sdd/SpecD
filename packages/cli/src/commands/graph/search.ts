import { Command, Option } from 'commander'
import {
  type FileCategory,
  type SearchCategory,
  runGraphSearch,
  type SdkHostContext,
} from '@specd/sdk'
import { output, parseFormat } from '../../formatter.js'
import { cliError, handleError } from '../../handle-error.js'
import { parseGraphKinds } from './parse-graph-kinds.js'
import { parseFileCategories } from './parse-file-categories.js'
import { resolveGraphCliContext } from './resolve-graph-cli-context.js'
import { createGraphHostContext } from './host-context.js'
import { withProvider } from './with-provider.js'
import { splitWorkspaceIdentity } from './resolve-impact-file-selectors.js'
import { warnGraphStale } from './warn-graph-staleness.js'
import { formatOmissionNotice } from './format-omission-notice.js'
import { formatCompactSearchText, projectCompactSearch } from './compact-views.js'
import { renderSnippetBlock } from './render-snippet-block.js'

/**
 * Collects repeatable option values into an array.
 * @param value - The new value.
 * @param previous - The accumulated array.
 * @returns The updated array.
 */
function collect(value: string, previous: string[]): string[] {
  return [...previous, value]
}

/**
 * Formats the compact match location shown for spec and document results.
 *
 * @param startLine - First 1-based line included in the match range.
 * @param endLine - Last 1-based line included in the match range.
 * @returns Human-readable line-range metadata for text output.
 */
function renderMatchLocation(startLine: number, endLine: number): string {
  return `match @ L${String(startLine)}-L${String(endLine)}`
}

/**
 * Formats a half-open exact source range.
 * @param range - Exact 1-based-line/0-based-column range.
 * @param range.startLine - First 1-based line.
 * @param range.startColumn - First 0-based column.
 * @param range.endLine - Exclusive-end 1-based line.
 * @param range.endColumn - Exclusive-end 0-based column.
 * @returns Compact location text.
 */
function renderSourceRange(range: {
  readonly startLine: number
  readonly startColumn: number
  readonly endLine: number
  readonly endColumn: number
}): string {
  return `L${String(range.startLine)}:${String(range.startColumn)}-L${String(range.endLine)}:${String(range.endColumn)}`
}

/**
 * Registers the `graph search` command.
 * @param parent - The parent commander command.
 */
export function registerGraphSearch(parent: Command): void {
  parent
    .command('search <query>')
    .allowExcessArguments(false)
    .description('Search symbols, source files, specs, and documents')
    .option('--symbols', 'search only symbols')
    .option('--files', 'search only indexed source-file content')
    .option('--specs', 'search only specs')
    .option('--documents', 'search only documents')
    .option('--snippet', 'include snippet previews in text, json, and toon output')
    .addOption(new Option('--kind <kinds>', 'filter symbols by kind (comma-separated)'))
    .option('--config <path>', 'path to specd.yaml')
    .option('--path <path>', 'repository root for bootstrap mode')
    .option(
      '--file <path>',
      'filter symbols, source files, and documents by file path (supports * wildcards); does not apply to specs',
    )
    .option('--workspace <name>', 'filter results by workspace')
    .option(
      '--exclude-path <pattern>',
      'exclude symbols/specs whose file path matches glob pattern (supports * wildcards, case-insensitive, repeatable)',
      collect,
      [],
    )
    .option(
      '--exclude-workspace <name>',
      'exclude results from workspace (repeatable)',
      collect,
      [],
    )
    .option('--limit <n>', 'max results per category', '10')
    .option('--include-tests', 'include test category files and symbols alongside source')
    .option('--include-ignored', 'include ignored category files and symbols')
    .option('--all', 'include all categories (source, test, ignored)')
    .option(
      '--category <categories>',
      'restrict search results strictly to source|test|ignored (comma-separated)',
    )
    .option('--spec-content', 'include full spec content (only with --format json|toon)')
    .option('--docs', 'include cleaned symbol comments in compact output')
    .option('--detailed', 'return full extended SDK metadata across text, json, and toon')
    .option('--format <fmt>', 'output format: text|json|toon', 'text')
    .addHelpText(
      'after',
      `
JSON/TOON output schema:
  {
    query: string
    exactSymbols?: Array<{
      workspace: string
      selector: string
      line: number
      declarationText?: string
      comment?: string
      snippet?: string
    }>
    relatedSymbols?: Array<{
      workspace: string
      selector: string
      line: number
      comment?: string
      snippet?: string
    }>
    files?: Array<{
      workspace: string
      path: string
      totalMatches: number
      matches: Array<{
        line: number
        col: number
        text: string
        snippet?: string
      }>
    }>
    specs?: Array<{
      workspace: string
      specId: string
      path: string
      line: number
      snippet?: string
      content?: string
    }>
    documents?: Array<{
      workspace: string
      path: string
      line: number
      snippet?: string
    }>
    otherMatches?: Array<{
      type: "symbol" | "file" | "spec" | "document"
      path: string
      line: number
      label: string
    }>
    meta: {
      limit: number
      hasMore: boolean
    }
    omitted?: {
      tests?: number
      ignored?: number
      expandCommand?: string
    }
  }

  selector format: <projectRelativePath>:<kind>:<qualifiedIdentifier>
  Compact default omits empty categories. Pass --docs for cleaned comments. Pass --detailed for the full SDK payload.

Exclude examples:
  specd graph search "handle" --exclude-path "*:test/*"
  specd graph search "config" --exclude-workspace cli --exclude-workspace mcp
  specd graph search "create" --exclude-path "*.spec.ts" --exclude-path "*:test/*"
`,
    )
    .action(
      async (
        query: string,
        opts: {
          symbols?: boolean
          files?: boolean
          specs?: boolean
          documents?: boolean
          snippet?: boolean
          kind?: string
          config?: string
          path?: string
          file?: string
          workspace?: string
          excludePath: string[]
          excludeWorkspace: string[]
          specContent?: boolean
          docs?: boolean
          detailed?: boolean
          limit: string
          includeTests?: boolean
          includeIgnored?: boolean
          all?: boolean
          category?: string
          format: string
        },
      ) => {
        const fmt = parseFormat(opts.format)
        if (opts.specContent && fmt === 'text') {
          cliError('--spec-content requires --format json or --format toon', opts.format, 1)
        }
        const limit = parseInt(opts.limit, 10)
        if (Number.isNaN(limit) || limit <= 0) {
          cliError('--limit must be a positive integer', opts.format)
        }
        if (opts.config !== undefined && opts.path !== undefined) {
          cliError('--config and --path are mutually exclusive', opts.format, 1)
        }
        const specsWithFile = opts.specs === true && opts.file !== undefined
        const otherSelectors = opts.symbols || opts.files || opts.documents
        if (specsWithFile && !otherSelectors) {
          cliError(
            '--file does not apply to specs; add --symbols, --files or --documents, or remove --file',
            opts.format,
            1,
          )
        }
        const parsedCategories = parseFileCategories(opts.category, opts.format)
        let fileCategories: readonly FileCategory[] | undefined = undefined
        let includeTests: boolean | undefined = undefined
        let includeIgnored: boolean | undefined = undefined

        if (opts.all) {
          fileCategories = ['source', 'test', 'ignored']
          includeTests = true
          includeIgnored = true
        } else {
          if (parsedCategories !== undefined) {
            fileCategories = parsedCategories
          }
          if (opts.includeTests) {
            includeTests = true
          }
          if (opts.includeIgnored) {
            includeIgnored = true
          }
        }
        const searchAll = !opts.symbols && !opts.files && !opts.specs && !opts.documents
        const kinds = (() => {
          try {
            return parseGraphKinds(opts.kind)
          } catch (err) {
            handleError(err, opts.format)
          }
        })()
        if (specsWithFile) {
          process.stderr.write(
            'warning: --file does not apply to specs; spec results are not filtered\n',
          )
        }
        const { config, kernel } = await resolveGraphCliContext({
          configPath: opts.config,
          repoPath: opts.path,
        }).catch((err: unknown) => handleError(err, opts.format))
        await withProvider(
          config,
          opts.format,
          async (provider) => {
            await warnGraphStale(provider, config, kernel)
            const categories: SearchCategory[] = searchAll
              ? ['symbols', 'files', 'specs', 'documents']
              : [
                  ...(opts.symbols ? (['symbols'] as const) : []),
                  ...(opts.files ? (['files'] as const) : []),
                  ...(opts.specs ? (['specs'] as const) : []),
                  ...(opts.documents ? (['documents'] as const) : []),
                ]
            const hostContext: SdkHostContext = await createGraphHostContext(config, kernel)

            const result = await runGraphSearch(hostContext, {
              query,
              categories,
              limit,
              snippet: opts.snippet === true,
              includePreviewRange: opts.snippet === true,
              specContent: opts.specContent === true,
              ...(kinds !== undefined ? { kinds } : {}),
              ...(opts.file ? { file: opts.file } : {}),
              ...(opts.workspace ? { workspace: opts.workspace } : {}),
              ...(opts.excludePath.length > 0 ? { excludePaths: opts.excludePath } : {}),
              ...(opts.excludeWorkspace.length > 0
                ? { excludeWorkspaces: opts.excludeWorkspace }
                : {}),
              ...(fileCategories !== undefined ? { fileCategories } : {}),
              ...(includeTests !== undefined ? { includeTests } : {}),
              ...(includeIgnored !== undefined ? { includeIgnored } : {}),
              provider,
            })

            if (!opts.detailed) {
              const expandFlags: string[] = [
                ...(opts.symbols ? ['--symbols'] : []),
                ...(opts.files ? ['--files'] : []),
                ...(opts.specs ? ['--specs'] : []),
                ...(opts.documents ? ['--documents'] : []),
                ...(opts.workspace ? [`--workspace ${opts.workspace}`] : []),
                ...(opts.kind ? [`--kind ${opts.kind}`] : []),
                ...(fmt !== 'text' ? [`--format ${fmt}`] : []),
              ]
              const compactView = projectCompactSearch(query, result, {
                includeDocs: opts.docs === true,
                includeSnippet: opts.snippet === true,
                includeSnippetRange: fmt === 'text',
                expandFlags,
              })
              if (fmt === 'text') {
                output(formatCompactSearchText(compactView), 'text')
              } else {
                output(compactView, fmt)
              }
              return
            }

            if (fmt === 'text') {
              const lines: string[] = []

              if (result.symbols.length > 0) {
                lines.push(
                  `Symbols (${String(result.symbols.length)} shown, limit ${String(limit)}):`,
                )
                for (const group of result.symbols) {
                  const target = group.logicalTarget
                  const firstHit = group.hits[0]
                  if (target === null && firstHit !== undefined) {
                    const workspace =
                      splitWorkspaceIdentity(firstHit.symbol.filePath)?.workspace ?? ''
                    lines.push(`  [${workspace}] ${firstHit.symbol.kind} ${firstHit.symbol.name}`)
                    if (firstHit.symbol.declarationText !== undefined) {
                      lines.push(`    ${firstHit.symbol.declarationText}`)
                    }
                    lines.push(
                      `    ${firstHit.symbol.projectRelativePath}:${String(firstHit.symbol.line)}:${String(firstHit.symbol.column)}`,
                    )
                  } else {
                    lines.push(
                      target === null
                        ? '  [legacy] (unknown)'
                        : `  [${target.workspace}] ${target.space} ${target.name}`,
                    )
                    if (firstHit?.symbol.declarationText !== undefined) {
                      lines.push(`    ${firstHit.symbol.declarationText}`)
                    }
                  }
                  if (target !== null) {
                    for (const binding of group.matchedPublicBindings) {
                      lines.push(
                        `    matched export: ${binding.projectRelativePath}::${binding.exportedName}`,
                      )
                    }
                  }
                  lines.push(
                    `    match: ${group.matchTier} (${group.matchReasons.join(', ') || 'none'})`,
                  )
                  if (group.declarations.length > 0) {
                    for (const declaration of group.declarations) {
                      const location = declaration.declaration.location
                      lines.push(
                        `    declaration: ${location.projectRelativePath}:${String(location.line)}:${String(location.column)}`,
                      )
                    }
                  } else {
                    for (const hit of group.hits) {
                      lines.push(
                        `    declaration: ${hit.symbol.projectRelativePath}:${String(hit.symbol.line)}:${String(hit.symbol.column)}`,
                      )
                    }
                  }
                  if (opts.snippet) {
                    for (const { snippet, startLine, endLine } of group.hits) {
                      if (snippet && startLine !== undefined && endLine !== undefined) {
                        renderSnippetBlock(lines, snippet, startLine, endLine)
                      }
                    }
                  }
                }
              }

              if (result.files.length > 0) {
                if (lines.length > 0) lines.push('')
                lines.push(`Files (${String(result.files.length)} shown, limit ${String(limit)}):`)
                for (const file of result.files) {
                  lines.push(`  [${file.workspace}] ${file.projectRelativePath}`)
                  for (const match of file.matches) {
                    lines.push(
                      `    ${match.matchKind} ${renderSourceRange(match.range)} ${JSON.stringify(match.matchedText)} source=${match.sourceToken}`,
                    )
                    if (opts.snippet && match.snippet !== undefined) {
                      renderSnippetBlock(
                        lines,
                        match.snippet.content,
                        match.snippet.range.startLine,
                        match.snippet.range.endLine,
                      )
                    }
                  }
                  if (file.omittedMatches > 0) {
                    lines.push(`    ${String(file.omittedMatches)} more matches in this file`)
                  }
                }
              }

              if (result.specs.length > 0) {
                if (lines.length > 0) lines.push('')
                lines.push(`Specs (${String(result.specs.length)} shown, limit ${String(limit)}):`)
                for (const { specId, workspace, snippet, startLine, endLine } of result.specs) {
                  lines.push(`  [${workspace}] ${specId}`)
                  lines.push(`    ${renderMatchLocation(startLine, endLine)}`)
                  if (opts.snippet && snippet) {
                    renderSnippetBlock(lines, snippet, startLine, endLine)
                  }
                }
              }

              if (result.documents.length > 0) {
                if (lines.length > 0) lines.push('')
                lines.push(
                  `Documents (${String(result.documents.length)} shown, limit ${String(limit)}):`,
                )
                for (const doc of result.documents) {
                  lines.push(`  [${doc.workspace}] ${doc.projectRelativePath}`)
                  lines.push(`    ${renderMatchLocation(doc.startLine, doc.endLine)}`)
                  if (opts.snippet && doc.snippet) {
                    renderSnippetBlock(lines, doc.snippet, doc.startLine, doc.endLine)
                  }
                }
              }

              if (result.otherMatches !== undefined && result.otherMatches.length > 0) {
                if (lines.length > 0) lines.push('')
                lines.push('Other matches (up to 5 per other category):')
                for (const item of result.otherMatches) {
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
                lines.push('No results found.')
              }

              const omissionNotice = formatOmissionNotice(result.omittedCounts)
              if (omissionNotice !== undefined) {
                lines.push('')
                lines.push(omissionNotice)
              }

              output(lines.join('\n'), 'text')
            } else {
              output(result, fmt)
            }
          },
          { kernel },
        )
      },
    )
}
