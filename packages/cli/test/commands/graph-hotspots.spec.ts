import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  captureStderr,
  captureStdout,
  makeMockConfig,
  makeMockKernel,
  makeProgram,
  mockProcessExit,
} from './helpers.js'

vi.mock('../../src/commands/graph/resolve-graph-cli-context.js', () => ({
  resolveGraphCliContext: vi.fn(),
}))

vi.mock('../../src/commands/graph/with-provider.js', () => ({
  withProvider: vi.fn(),
}))

vi.mock('@specd/sdk', async () => {
  const actual = await vi.importActual<typeof import('@specd/sdk')>('@specd/sdk')
  return {
    ...actual,
  }
})

import { resolveGraphCliContext } from '../../src/commands/graph/resolve-graph-cli-context.js'
import { withProvider } from '../../src/commands/graph/with-provider.js'
import { registerGraphHotspots } from '../../src/commands/graph/hotspots.js'

function setup() {
  const config = makeMockConfig()
  const kernel = makeMockKernel()
  kernel.project.getConfig.execute.mockReturnValue(config)
  vi.mocked(resolveGraphCliContext).mockResolvedValue({
    mode: 'configured',
    config,
    configFilePath: '/project/specd.yaml',
    kernel,
    projectRoot: '/project',
    vcsRoot: '/project',
  })

  const mockProvider = {
    getHotspots: vi.fn().mockResolvedValue({
      totalSymbols: 0,
      entries: [],
    }),
  }
  vi.mocked(withProvider).mockImplementation(async (_config, _format, fn) => {
    await fn(mockProvider as never)
  })

  const getStdout = captureStdout()
  const getStderr = captureStderr()
  mockProcessExit()
  return { mockProvider, getStdout, getStderr }
}

function makeHotspotsProgram() {
  const program = makeProgram()
  const graph = program.command('graph')
  registerGraphHotspots(graph)
  return program
}

afterEach(() => vi.restoreAllMocks())

describe('graph hotspots', () => {
  it('passes explicit config path to graph context resolution', async () => {
    setup()

    const program = makeHotspotsProgram()
    await program.parseAsync([
      'node',
      'specd',
      'graph',
      'hotspots',
      '--config',
      '/tmp/other/specd.yaml',
    ])

    expect(resolveGraphCliContext).toHaveBeenCalledWith({
      configPath: '/tmp/other/specd.yaml',
      repoPath: undefined,
    })
  })

  it('passes explicit bootstrap path to graph context resolution', async () => {
    setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--path', '/tmp/repo'])

    expect(resolveGraphCliContext).toHaveBeenCalledWith({
      configPath: undefined,
      repoPath: '/tmp/repo',
    })
  })

  it('keeps implicit defaults when no explicit filter is provided', async () => {
    const { mockProvider } = setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots'])

    expect(mockProvider.getHotspots).toHaveBeenCalledWith({
      kinds: ['class', 'method', 'function'],
    })
  })

  it('lets an explicit limit override only the limit', async () => {
    const { mockProvider } = setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--limit', '50'])

    expect(mockProvider.getHotspots).toHaveBeenCalledWith({
      limit: 50,
      kinds: ['class', 'method', 'function'],
    })
  })

  it('passes all parsed kinds to hotspot retrieval', async () => {
    const { mockProvider } = setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--kind', 'class,method'])

    expect(mockProvider.getHotspots).toHaveBeenCalledWith(
      expect.objectContaining({
        kinds: ['class', 'method'],
      }),
    )
  })

  it('lets an explicit --kind replace the default kind set', async () => {
    const { mockProvider } = setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--kind', 'interface'])

    expect(mockProvider.getHotspots).toHaveBeenCalledWith(
      expect.objectContaining({
        kinds: ['interface'],
      }),
    )
  })

  it('lets an explicit min-risk override only the risk threshold', async () => {
    const { mockProvider } = setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--min-risk', 'HIGH'])

    expect(mockProvider.getHotspots).toHaveBeenCalledWith({
      minRisk: 'HIGH',
      kinds: ['class', 'method', 'function'],
    })
  })

  it('lets min-score override only the score threshold', async () => {
    const { mockProvider } = setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--min-score', '0'])

    expect(mockProvider.getHotspots).toHaveBeenCalledWith({
      minScore: 0,
      kinds: ['class', 'method', 'function'],
    })
  })

  it('widens the query only when include-importer-only is explicit', async () => {
    const { mockProvider } = setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--include-importer-only'])

    expect(mockProvider.getHotspots).toHaveBeenCalledWith({
      includeImporterOnly: true,
      kinds: ['class', 'method', 'function'],
    })
  })

  it('rejects invalid kind values before querying', async () => {
    const { getStderr, mockProvider } = setup()

    const program = makeHotspotsProgram()
    try {
      await program.parseAsync([
        'node',
        'specd',
        'graph',
        'hotspots',
        '--kind',
        'class,unknownKind',
      ])
    } catch {
      /* ExitSentinel */
    }

    expect(getStderr()).toContain("invalid --kind value 'unknownkind'")
    expect(mockProvider.getHotspots).not.toHaveBeenCalled()
  })

  it('rejects --config and --path together', async () => {
    const { getStderr } = setup()

    const program = makeHotspotsProgram()
    try {
      await program.parseAsync([
        'node',
        'specd',
        'graph',
        'hotspots',
        '--config',
        './specd.yaml',
        '--path',
        '.',
      ])
    } catch {
      /* ExitSentinel */
    }

    expect(getStderr()).toContain('--config and --path are mutually exclusive')
  })

  it('documents default kind and importer-only behavior in help output', async () => {
    const { getStdout } = setup()

    const program = makeHotspotsProgram()
    try {
      await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--help'])
    } catch {
      /* Commander exit override */
    }

    const help = getStdout()
    expect(help).toContain('Defaults (no flags): kinds class,method,function')
    expect(help).toContain('Default view excludes importer-only symbols unless widened with')
    expect(help).toContain('--include-importer-only')
    expect(help).toContain('Passing --kind replaces the default kind set')
    expect(help).toContain('Each option overrides only its own default')
  })

  it('keeps the CLI reference aligned with hotspot default kind semantics', async () => {
    const docs = await readFile('../../docs/cli/cli-reference.md', 'utf8')

    expect(docs).toContain(
      'By default, `graph hotspots` shows only `class`, `method`, and `function` symbols',
    )
    expect(docs).toContain('When you pass `--kind`, that list fully replaces the default kind set')
    expect(docs).toContain(
      'Use `--include-importer-only` when you explicitly want importer-only symbols to appear',
    )
    expect(docs).toContain(
      'Overriding `--min-risk`, `--limit`, or `--min-score` does not disable the other defaults',
    )
  })

  it('rejects invalid --category before computing hotspots', async () => {
    const { getStderr } = setup()

    const program = makeHotspotsProgram()
    try {
      await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--category', 'unknown'])
    } catch {
      /* ExitSentinel */
    }

    expect(getStderr()).toContain(
      'invalid category "unknown". Expected one of: source, test, ignored',
    )
    expect(process.exit).toHaveBeenCalledWith(1)
  })

  it('rejects invalid category within comma-separated list', async () => {
    const { getStderr } = setup()

    const program = makeHotspotsProgram()
    try {
      await program.parseAsync([
        'node',
        'specd',
        'graph',
        'hotspots',
        '--category',
        'source,invalid',
      ])
    } catch {
      /* ExitSentinel */
    }

    expect(getStderr()).toContain(
      'invalid category "invalid". Expected one of: source, test, ignored',
    )
    expect(process.exit).toHaveBeenCalledWith(1)
  })

  it('passes comma-separated categories to getHotspots', async () => {
    const { mockProvider } = setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--category', 'source,test'])

    expect(mockProvider.getHotspots).toHaveBeenCalledWith(
      expect.objectContaining({ categories: ['source', 'test'] }),
    )
  })

  it('passes category flags (--include-tests, --include-ignored, --all, --category) to getHotspots', async () => {
    const { mockProvider } = setup()

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--include-tests'])

    expect(mockProvider.getHotspots).toHaveBeenCalledWith(
      expect.objectContaining({ includeTests: true }),
    )
  })

  it('displays omission notice in text mode when tests or ignored are omitted', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.getHotspots.mockResolvedValue({
      totalSymbols: 0,
      entries: [],
      omittedCounts: { tests: 5, ignored: 2 },
    })

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--format', 'text'])

    const stdout = getStdout()
    expect(stdout).toContain('5 test files, 2 ignored files')
  })

  it('includes omitted in compact JSON mode and omittedCounts in --detailed JSON mode', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.getHotspots.mockResolvedValue({
      totalSymbols: 0,
      entries: [],
      omittedCounts: { tests: 5, ignored: 0 },
    })

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--format', 'json'])
    const compact = JSON.parse(getStdout())
    expect(compact.omitted).toEqual({ tests: 5 })

    const programDetailed = makeHotspotsProgram()
    await programDetailed.parseAsync([
      'node',
      'specd',
      'graph',
      'hotspots',
      '--detailed',
      '--format',
      'json',
    ])
    const detailed = JSON.parse(getStdout().trim().split('\n').at(-1)!)
    expect(detailed.omittedCounts).toEqual({ tests: 5, ignored: 0 })
  })

  it('projects compact selector without JSDoc in default JSON and preserves projectRelativePath in --detailed JSON', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.getHotspots.mockResolvedValue({
      totalSymbols: 100,
      entries: [
        {
          symbol: {
            id: 'default:src/service.ts:class:AuthService:10:0',
            name: 'AuthService',
            kind: 'class',
            filePath: 'default:src/service.ts',
            projectRelativePath: 'src/service.ts',
            line: 10,
            column: 0,
            selectionRange: { startLine: 10, startColumn: 0, endLine: 10, endColumn: 11 },
            comment: 'Long multiline\nJSDoc comment',
          },
          score: 80,
          directCallers: 5,
          crossWorkspaceCallers: 2,
          fileImporters: 3,
          riskLevel: 'HIGH',
        },
      ],
    })

    const program = makeHotspotsProgram()
    await program.parseAsync([
      'node',
      'specd',
      'graph',
      'hotspots',
      '--limit',
      '1',
      '--format',
      'json',
    ])

    const compact = JSON.parse(getStdout()) as {
      readonly totalSymbols: number
      readonly entries: ReadonlyArray<Record<string, unknown>>
      readonly meta: { readonly limit: number; readonly hasMore: boolean }
      readonly omitted: { readonly entries: number; readonly expandCommand: string }
    }
    expect(compact.entries).toHaveLength(1)
    expect(compact.entries[0]).toEqual({
      score: 80,
      risk: 'HIGH',
      selector: 'src/service.ts:class:AuthService',
      line: 10,
      directCallers: 5,
      fileImporters: 3,
    })
    expect(compact.entries[0]).not.toHaveProperty('selectionRange')
    expect(compact.meta).toEqual({ limit: 1, hasMore: true })
    expect(compact.omitted.entries).toBe(99)
    expect(compact.omitted.expandCommand).toContain('--limit 2')

    const programDocs = makeHotspotsProgram()
    await programDocs.parseAsync([
      'node',
      'specd',
      'graph',
      'hotspots',
      '--docs',
      '--format',
      'toon',
    ])
    const withDocsToon = getStdout().split('\n').slice(1).join('\n')
    expect(withDocsToon).toContain('Long multiline')

    const programDetailed = makeHotspotsProgram()
    await programDetailed.parseAsync([
      'node',
      'specd',
      'graph',
      'hotspots',
      '--detailed',
      '--format',
      'json',
    ])
    const parsed = JSON.parse(getStdout().trim().split('\n').at(-1)!) as {
      readonly totalSymbols: number
      readonly entries: ReadonlyArray<Record<string, unknown>>
    }
    const entry = parsed.entries[0]!
    expect(entry).toHaveProperty('projectRelativePath', 'src/service.ts')
    expect(entry).toHaveProperty('workspace', 'default')
    expect(entry).not.toHaveProperty('displayPath')
    expect(entry.symbol as Record<string, unknown>).toHaveProperty('selectionRange')
    expect(entry.symbol as Record<string, unknown>).not.toHaveProperty('displayPath')
  })

  it('renders universal selector and avoids displayPath in TOON and text modes', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.getHotspots.mockResolvedValue({
      totalSymbols: 1,
      entries: [
        {
          symbol: {
            id: 'default:src/service.ts:class:AuthService:10:0',
            name: 'AuthService',
            kind: 'class',
            filePath: 'default:src/service.ts',
            projectRelativePath: 'src/service.ts',
            line: 10,
            column: 0,
          },
          score: 80,
          directCallers: 5,
          crossWorkspaceCallers: 2,
          fileImporters: 3,
          riskLevel: 'HIGH',
        },
      ],
    })

    const programText = makeHotspotsProgram()
    await programText.parseAsync(['node', 'specd', 'graph', 'hotspots', '--format', 'text'])
    const textOutput = getStdout()
    expect(textOutput).toContain('src/service.ts:class:AuthService')
    expect(textOutput).not.toContain('displayPath')

    const programToon = makeHotspotsProgram()
    await programToon.parseAsync(['node', 'specd', 'graph', 'hotspots', '--format', 'toon'])
    const toonOutput = getStdout()
    expect(toonOutput).toContain('src/service.ts:class:AuthService')
    expect(toonOutput).not.toContain('displayPath')
  })

  it('renders "No hotspots found." in text mode when entries are empty', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.getHotspots.mockResolvedValue({
      totalSymbols: 0,
      entries: [],
      omittedCounts: { tests: 0, ignored: 0 },
    })

    const program = makeHotspotsProgram()
    await program.parseAsync(['node', 'specd', 'graph', 'hotspots', '--format', 'text'])
    expect(getStdout()).toContain('No hotspots found.')
  })
})
