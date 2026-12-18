import { type Command } from 'commander'
import { type UpdateImplementationTrackingResult } from '@specd/sdk'
import { resolveCliContext } from '../../helpers/cli-context.js'
import { output, parseFormat } from '../../formatter.js'
import { handleError } from '../../handle-error.js'
import { collect } from '../../helpers/collect.js'
import { enrichImplementationTracking } from './_implementation-tracking.js'
import { resolveSdkHostContext } from '../../helpers/sdk-host.js'

const reviewOutputSchema = `\nJSON/TOON output schema:
  {
    name: string
    trackedFiles: TrackedFile[]
    links: ImplementationLink[]
    removedLinks: RemovedImplementationLink[]
    graphHealth: GraphHealth
    graphHint: GraphHint
    outOfScopeSpecIds: string[]
  }\n`

const mutationOutputSchema = `\nJSON/TOON output schema:
  {
    result: "ok"
    name: string
    action: "add" | "remove" | "ignore" | "resolve" | "unresolve" | "start"
    trackingActive?: true
    startedAt?: string | null
    implementationTracking: ImplementationTracking
  }\n`

/**
 * Registers the `change implementation` command group.
 *
 * @param parent - Parent commander command
 */
export function registerChangeImplementation(parent: Command): void {
  const command = parent
    .command('implementation')
    .description(
      'Review and mutate tracked implementation files and confirmed implementation links.',
    )

  command
    .command('list <name>')
    .description('List tracked implementation files and confirmed links for a change.')
    .option('--format <fmt>', 'output format: text|json|toon', 'text')
    .option('--config <path>', 'path to specd.yaml')
    .addHelpText('after', reviewOutputSchema)
    .action(async (name: string, opts: { format: string; config?: string }) => {
      await renderImplementationState(name, opts)
    })

  command
    .command('review <name>')
    .description(
      'Review implementation tracking, including stale symbol diagnostics when graph data is available.',
    )
    .option('--format <fmt>', 'output format: text|json|toon', 'text')
    .option('--config <path>', 'path to specd.yaml')
    .addHelpText('after', reviewOutputSchema)
    .action(async (name: string, opts: { format: string; config?: string }) => {
      await renderImplementationState(name, opts)
    })

  command
    .command('start <name>')
    .description('Explicitly activate implementation tracking for a change.')
    .option('--format <fmt>', 'output format: text|json|toon', 'text')
    .option('--config <path>', 'path to specd.yaml')
    .addHelpText('after', mutationOutputSchema)
    .action(async (name: string, opts: { format: string; config?: string }) => {
      await mutateImplementationTracking(name, {
        action: 'start',
        format: opts.format,
        ...(opts.config !== undefined ? { config: opts.config } : {}),
      })
    })

  command
    .command('add <name>')
    .description('Add or enrich a confirmed implementation link. Validates file existence on disk.')
    .requiredOption('--spec <id>', 'target spec id')
    .requiredOption('--file <path>', 'raw project-relative file path')
    .option('--symbol <name>', 'implementation symbol name (repeatable)', collect, [])
    .option('--format <fmt>', 'output format: text|json|toon', 'text')
    .option('--config <path>', 'path to specd.yaml')
    .addHelpText('after', mutationOutputSchema)
    .action(
      async (
        name: string,
        opts: { spec: string; file: string; symbol: string[]; format: string; config?: string },
      ) => {
        await mutateImplementationTracking(name, {
          action: 'add',
          specId: opts.spec,
          files: [opts.file],
          symbols: opts.symbol,
          format: opts.format,
          ...(opts.config !== undefined ? { config: opts.config } : {}),
        })
      },
    )

  command
    .command('remove <name>')
    .description(
      'Remove a confirmed implementation link (or specific symbols) and schedule a deferred removal when persisted.',
    )
    .requiredOption('--spec <id>', 'target spec id')
    .requiredOption('--file <path>', 'raw project-relative file path')
    .option('--symbol <name>', 'symbol name to remove (repeatable)', collect, [])
    .option('--format <fmt>', 'output format: text|json|toon', 'text')
    .option('--config <path>', 'path to specd.yaml')
    .addHelpText('after', mutationOutputSchema)
    .action(
      async (
        name: string,
        opts: { spec: string; file: string; symbol: string[]; format: string; config?: string },
      ) => {
        await mutateImplementationTracking(name, {
          action: 'remove',
          specId: opts.spec,
          files: [opts.file],
          symbols: opts.symbol,
          format: opts.format,
          ...(opts.config !== undefined ? { config: opts.config } : {}),
        })
      },
    )

  command
    .command('ignore <name>')
    .description(
      'Mark one or more tracked implementation files as ignored. Allows already-tracked missing files.',
    )
    .requiredOption(
      '--file <paths...>',
      'raw project-relative file path(s); list or repeat --file (commas are not separators)',
    )
    .option('--format <fmt>', 'output format: text|json|toon', 'text')
    .option('--config <path>', 'path to specd.yaml')
    .addHelpText('after', mutationOutputSchema)
    .action(async (name: string, opts: { file: string[]; format: string; config?: string }) => {
      await mutateImplementationTracking(name, {
        action: 'ignore',
        files: opts.file,
        format: opts.format,
        ...(opts.config !== undefined ? { config: opts.config } : {}),
      })
    })

  command
    .command('resolve <name>')
    .description(
      'Mark one or more tracked implementation files as resolved. Validates file existence on disk.',
    )
    .requiredOption(
      '--file <paths...>',
      'raw project-relative file path(s); list or repeat --file (commas are not separators)',
    )
    .option('--format <fmt>', 'output format: text|json|toon', 'text')
    .option('--config <path>', 'path to specd.yaml')
    .addHelpText('after', mutationOutputSchema)
    .action(async (name: string, opts: { file: string[]; format: string; config?: string }) => {
      await mutateImplementationTracking(name, {
        action: 'resolve',
        files: opts.file,
        format: opts.format,
        ...(opts.config !== undefined ? { config: opts.config } : {}),
      })
    })

  command
    .command('unresolve <name>')
    .description(
      'Reopen one or more tracked implementation files. Validates file existence on disk. Cannot reopen removed files.',
    )
    .requiredOption(
      '--file <paths...>',
      'raw project-relative file path(s); list or repeat --file (commas are not separators)',
    )
    .option('--format <fmt>', 'output format: text|json|toon', 'text')
    .option('--config <path>', 'path to specd.yaml')
    .addHelpText('after', mutationOutputSchema)
    .action(async (name: string, opts: { file: string[]; format: string; config?: string }) => {
      await mutateImplementationTracking(name, {
        action: 'unresolve',
        files: opts.file,
        format: opts.format,
        ...(opts.config !== undefined ? { config: opts.config } : {}),
      })
    })
}

/**
 * Renders implementation review/list output for one change.
 *
 * @param name - Change name
 * @param opts - CLI options
 * @param opts.format - Output format
 * @param opts.config - Optional config path override
 * @returns When rendering completes
 */
async function renderImplementationState(
  name: string,
  opts: { format: string; config?: string },
): Promise<void> {
  try {
    const { config, kernel } = await resolveCliContext({ configPath: opts.config })
    const host = await resolveSdkHostContext(config, kernel)
    const enriched = await enrichImplementationTracking(host, name)
    const removedLinks = enriched.removedLinks ?? []
    const outOfScopeSpecIds = [
      ...new Set([
        ...enriched.links.map((link) => link.specId),
        ...removedLinks.map((link) => link.specId),
      ]),
    ].filter((specId) => !(enriched.specIds ?? []).includes(specId))
    const fmt = parseFormat(opts.format)

    if (fmt === 'text') {
      const lines = [
        `change: ${name}`,
        `graph:  ${enriched.graphHint.message}`,
        '',
        'tracked files:',
      ]
      for (const state of ['open', 'resolved', 'ignored', 'removed'] as const) {
        const files = enriched.trackedFiles.filter((entry) => entry.state === state)
        lines.push(`  ${state}:`)
        if (files.length === 0) {
          lines.push('    (none)')
        } else {
          for (const entry of files) {
            lines.push(`    ${entry.file}`)
          }
        }
      }
      lines.push('')
      lines.push('out-of-scope sidecars:')
      if (outOfScopeSpecIds.length === 0) {
        lines.push('  (none)')
      } else {
        for (const id of outOfScopeSpecIds) {
          lines.push(`  ${id}`)
        }
      }
      lines.push('')
      lines.push('links:')
      if (enriched.links.length === 0) {
        lines.push('  (none)')
      } else {
        for (const link of enriched.links) {
          lines.push(`  - ${link.specId} -> ${link.file}`)
          if (link.symbols !== undefined && link.symbols.length > 0) {
            lines.push('    symbols:')
            for (const symbol of link.symbols) {
              lines.push(`      ${symbol}`)
            }
          } else {
            lines.push('    symbols: (file-level)')
          }
          for (const reviewed of link.symbolResolutions ?? []) {
            const { resolution } = reviewed
            lines.push(
              `      ${reviewed.symbol}: ${resolution.status}${resolution.reasonCode === null ? '' : ` (${resolution.reasonCode})`}`,
            )
            if (resolution.target !== null) {
              lines.push(`        target: ${resolution.target.id}`)
            }
            if (resolution.candidates.length > 0) {
              lines.push('        candidates:')
              for (const candidate of resolution.candidates) {
                lines.push(`          ${candidate.target.id}`)
              }
            }
            if (resolution.path.length > 0) {
              lines.push(
                `        provenance: ${resolution.path.map((step) => `${step.kind}:${step.fromId}->${step.toId}`).join(' | ')}`,
              )
            }
          }
        }
      }
      lines.push('')
      lines.push('removed links:')
      if (removedLinks.length === 0) {
        lines.push('  (none)')
      } else {
        for (const removed of removedLinks) {
          lines.push(`  - ${removed.specId} -> ${removed.file}`)
          if (removed.symbols !== undefined && removed.symbols.length > 0) {
            lines.push('    symbols:')
            for (const symbol of removed.symbols) {
              lines.push(`      ${symbol}`)
            }
          } else {
            lines.push('    symbols: (file-level)')
          }
        }
      }
      output(lines.join('\n'), 'text')
      return
    }

    output(
      {
        name,
        trackedFiles: enriched.trackedFiles,
        links: enriched.links,
        removedLinks,
        graphHealth: enriched.graphHealth,
        graphHint: enriched.graphHint,
        outOfScopeSpecIds,
      },
      fmt,
    )
  } catch (error) {
    handleError(error, opts.format)
  }
}

/**
 * Applies one or more implementation-tracking mutations and renders the result.
 *
 * Batch validation and mutation are delegated together to the Core use case so
 * every file is validated before the first entity mutation.
 *
 * @param name - Change name
 * @param input - Mutation input and CLI options
 * @param input.action - Mutation kind
 * @param input.files - Raw project-relative file paths
 * @param input.specId - Optional target spec identifier
 * @param input.symbols - Optional symbol refinements
 * @param input.format - Output format
 * @param input.config - Optional config path override
 * @returns When the mutation command completes
 */
async function mutateImplementationTracking(
  name: string,
  input: {
    action: 'add' | 'remove' | 'ignore' | 'resolve' | 'unresolve' | 'start'
    files?: string[]
    specId?: string
    symbols?: readonly string[]
    format: string
    config?: string
  },
): Promise<void> {
  try {
    const { kernel } = await resolveCliContext({ configPath: input.config })

    let lastResult: UpdateImplementationTrackingResult
    if (input.action === 'start') {
      lastResult = await kernel.changes.updateImplementationTracking.execute({
        name,
        action: 'start',
      })
    } else {
      const files = input.files ?? []
      const primaryFile = files[0]
      if (primaryFile === undefined) return
      lastResult = await kernel.changes.updateImplementationTracking.execute({
        name,
        action: input.action,
        file: primaryFile,
        files,
        ...(input.specId !== undefined ? { specId: input.specId } : {}),
        ...(input.symbols !== undefined && input.symbols.length > 0
          ? { symbols: input.symbols }
          : {}),
      })
    }

    const fmt = parseFormat(input.format)
    if (fmt === 'text') {
      if (input.action === 'start') {
        const startedAt = lastResult?.trackingStartedAt?.toISOString()
        output(
          `✓ Implementation tracking is active for '${name}'${
            startedAt !== undefined ? ` (started ${startedAt})` : ''
          }.`,
          'text',
        )
      } else {
        output(`updated implementation tracking for ${name} (${input.action})`, 'text')
      }
      return
    }
    output(
      {
        result: 'ok',
        name,
        action: input.action,
        ...(input.action === 'start'
          ? {
              trackingActive: true,
              startedAt: lastResult?.trackingStartedAt?.toISOString() ?? null,
            }
          : {}),
        implementationTracking: lastResult?.implementationTracking,
      },
      fmt,
    )
  } catch (error) {
    handleError(error, input.format)
  }
}
