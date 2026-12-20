import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  makeMockConfig,
  makeMockKernel,
  makeProgram,
  mockProcessExit,
  captureStdout,
  captureStderr,
  ExitSentinel,
} from './helpers.js'

vi.mock('../../src/helpers/cli-context.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/helpers/cli-context.js')>()
  return {
    ...actual,
    resolveCliContext: vi.fn(),
  }
})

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
import { type ImpactResult } from '@specd/sdk'
import { registerGraphImpact } from '../../src/commands/graph/impact.js'

function setup() {
  const config = makeMockConfig({
    workspaces: [
      ...makeMockConfig().workspaces,
      {
        name: 'core',
        specsPath: '/project/core/specs',
        specsAdapter: { adapter: 'fs', config: { path: '/project/core/specs' } },
        schemasPath: null,
        schemasAdapter: null,
        codeRoot: '/project/packages/core',
        ownership: 'owned' as const,
        isExternal: false,
      },
    ],
  })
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
    analyzeImpact: vi.fn(),
    analyzeResolvedSymbolImpact: undefined as ReturnType<typeof vi.fn> | undefined,
    analyzePublicBindingImpact: vi.fn(),
    getExactPublicBinding: vi.fn().mockResolvedValue(null),
    resolveSymbolReference: vi.fn(),
    searchReferenceSymbols: vi.fn().mockResolvedValue([]),
    analyzeFileImpact: vi.fn(),
    analyzeFilesImpact: vi
      .fn()
      .mockImplementation(async (filePaths: string[], direction, maxDepth) => {
        const results = await Promise.all(
          filePaths.map(
            (fp) =>
              mockProvider.analyzeFileImpact(fp, direction, maxDepth) as Promise<ImpactResult>,
          ),
        )
        const affectedFileSet = new Set<string>()
        const rawAffectedSymbols = []
        let directDependents = 0
        let indirectDependents = 0
        let transitiveDependents = 0
        let overallRisk = 'LOW'
        const riskOrder = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']

        for (const r of results) {
          for (const f of r.affectedFiles) {
            affectedFileSet.add(f)
          }
          if (r.affectedSymbols) {
            rawAffectedSymbols.push(...r.affectedSymbols)
          }
          directDependents += r.directDependents
          indirectDependents += r.indirectDependents
          transitiveDependents += r.transitiveDependents
          const ri = riskOrder.indexOf(r.riskLevel)
          const oi = riskOrder.indexOf(overallRisk)
          if (ri > oi) overallRisk = r.riskLevel
        }

        return {
          target: filePaths.join(', '),
          directDependents,
          indirectDependents,
          transitiveDependents,
          riskLevel: overallRisk,
          affectedFiles: [...affectedFileSet],
          affectedSymbols: rawAffectedSymbols,
          affectedSpecs: [],

          affectedProcesses: [],
          symbols: results,
          coveringSpecs: [],
        }
      }),
    analyzeSpecImpact: vi.fn(),
    detectChanges: vi.fn(),
    findSymbols: vi.fn(),
    getSpec: vi.fn(),
    getSymbol: vi.fn().mockImplementation(async (id: string) => {
      const filePath = id.includes(':') ? id.split(':').slice(0, 2).join(':') : 'core:src/auth.ts'
      return {
        id,
        name: id.includes(':') ? (id.split(':').at(-3) ?? 'symbol') : 'symbol',
        kind: 'function',
        filePath,
        projectRelativePath: filePath.startsWith('core:')
          ? `packages/core/${filePath.slice('core:'.length)}`
          : filePath,
        line: 10,
        column: 0,
      }
    }),
    getSymbolsByIds: vi.fn().mockResolvedValue([]),
    getFile: vi.fn().mockImplementation(async (path: string) => ({
      path,
      projectRelativePath:
        path === 'core:src/model.ts' ? 'packages/core/src/model.ts' : 'packages/core/src/auth.ts',
      workspace: 'core',
    })),
    getDocument: vi.fn().mockResolvedValue(undefined),
    findFilesByProjectRelativePath: vi
      .fn()
      .mockResolvedValue([{ path: 'src/auth.ts', workspace: 'core' }]),
    resolveFileSelector: vi.fn().mockResolvedValue([
      {
        canonicalPath: 'core:src/auth.ts',
        projectRelativePath: 'packages/core/src/auth.ts',
        workspace: 'core',
        kind: 'file',
      },
    ]),
    resolveSymbolSelector: vi.fn().mockResolvedValue({ status: 'missing', candidates: [] }),
  }
  mockProvider.analyzeResolvedSymbolImpact = vi.fn(
    async (
      target: {
        kind: string
        declaration?: { symbolId: string }
        declarations?: Array<{ symbolId: string }>
      },
      direction,
      depth,
      filter,
    ) => {
      const seed =
        target.kind === 'declaration'
          ? target.declaration?.symbolId
          : target.declarations?.[0]?.symbolId
      const impact = (
        filter === undefined
          ? await mockProvider.analyzeImpact(seed, direction, depth)
          : await mockProvider.analyzeImpact(seed, direction, depth, filter)
      ) as Record<string, unknown> & {
        semanticAffectedTargets?: unknown[]
        physicalEvidence?: unknown[]
        semanticCounts?: Record<string, number>
        directDependents?: number
        indirectDependents?: number
        transitiveDependents?: number
        coveringSpecs?: unknown[]
      }
      return {
        ...impact,
        resolvedTarget: target,
        semanticAffectedTargets: impact.semanticAffectedTargets ?? [],
        physicalEvidence: impact.physicalEvidence ?? [],
        semanticCounts: impact.semanticCounts ?? {
          directLogicalTargets: impact.directDependents ?? 0,
          indirectLogicalTargets: impact.indirectDependents ?? 0,
          transitiveLogicalTargets: impact.transitiveDependents ?? 0,
          physicalOnlyTargets: 0,
          physicalDeclarationOccurrences: 0,
        },
        coveringSpecs: impact.coveringSpecs ?? [],
      }
    },
  )
  vi.mocked(withProvider).mockImplementation(async (_config, format, fn) => {
    try {
      await fn(mockProvider as never)
    } catch (err) {
      if (err instanceof ExitSentinel) {
        throw err
      }
      const { handleError } = await import('../../src/handle-error.js')
      const { SpecdError } = await import('@specd/sdk')
      if (err instanceof SpecdError) {
        handleError(err, format)
      }
      throw err
    }
  })

  const getStdout = captureStdout()
  const getStderr = captureStderr()
  mockProcessExit()
  return { config, mockProvider, getStdout, getStderr }
}

function makeImpactProgram() {
  const program = makeProgram()
  const graph = program.command('graph')
  registerGraphImpact(graph)
  return program
}

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('graph impact', () => {
  describe('--direction option', () => {
    it('maps dependents alias to upstream provider direction', async () => {
      const { mockProvider } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--direction',
        'dependents',
      ])

      expect(mockProvider.analyzeFileImpact).toHaveBeenCalledWith('core:src/auth.ts', 'upstream', 3)
    })

    it('maps dependencies alias to downstream provider direction', async () => {
      const { mockProvider } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--direction',
        'dependencies',
      ])

      expect(mockProvider.analyzeFileImpact).toHaveBeenCalledWith(
        'core:src/auth.ts',
        'downstream',
        3,
      )
    })

    it('keeps compatibility direction values accepted', async () => {
      const { mockProvider } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--direction',
        'downstream',
      ])
      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--direction',
        'both',
      ])

      expect(mockProvider.analyzeFileImpact).toHaveBeenNthCalledWith(
        1,
        'core:src/auth.ts',
        'downstream',
        3,
      )
      expect(mockProvider.analyzeFileImpact).toHaveBeenNthCalledWith(
        2,
        'core:src/auth.ts',
        'both',
        3,
      )
    })

    it('rejects invalid direction before resolving graph context', async () => {
      const { getStderr } = setup()

      const program = makeImpactProgram()
      try {
        await program.parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--file',
          'src/auth.ts',
          '--direction',
          'sideways',
        ])
      } catch {
        /* ExitSentinel from process.exit(1) */
      }

      expect(getStderr()).toContain('invalid direction "sideways"')
      expect(process.exit).toHaveBeenCalledWith(1)
      expect(resolveGraphCliContext).not.toHaveBeenCalled()
      expect(withProvider).not.toHaveBeenCalled()
    })
  })

  describe('--depth option', () => {
    it('passes default depth 3 to analyzeFileImpact', async () => {
      const { mockProvider } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      const program = makeImpactProgram()
      await program.parseAsync(['node', 'specd', 'graph', 'impact', '--file', 'src/auth.ts'])

      expect(mockProvider.analyzeFileImpact).toHaveBeenCalledWith('core:src/auth.ts', 'upstream', 3)
    })

    it('passes custom depth to analyzeFileImpact', async () => {
      const { mockProvider } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      const program = makeImpactProgram()
      await program.parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--depth',
        '5',
      ])

      expect(mockProvider.analyzeFileImpact).toHaveBeenCalledWith('core:src/auth.ts', 'upstream', 5)
    })

    it('passes depth to analyzeImpact for --symbol', async () => {
      const { mockProvider } = setup()
      const sym = {
        id: 'src/auth.ts:function:validate:10:0',
        name: 'validate',
        kind: 'function',
        filePath: 'src/auth.ts',
        line: 10,
        column: 0,
      }
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'resolved',
        kind: 'declaration',
        target: {
          kind: 'declaration',
          declaration: {
            symbolId: sym.id,
            location: { filePath: sym.filePath, line: 1, column: 0 },
            kind: 'function',
            form: 'definition',
          },
          logicalSymbol: undefined,
          path: [],
        },
        match: {
          symbolId: sym.id,
          filePath: sym.filePath,
          matchKind: 'full-id',
        },
      })
      mockProvider.analyzeImpact.mockResolvedValue({
        target: sym.id,
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
      })

      const program = makeImpactProgram()
      await program.parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'validate',
        '--depth',
        '7',
      ])

      expect(mockProvider.analyzeImpact).toHaveBeenCalledWith(sym.id, 'upstream', 7)
    })
  })

  describe('context resolution', () => {
    it('passes explicit config path to graph context resolution', async () => {
      const { mockProvider } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      const program = makeImpactProgram()
      await program.parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--config',
        '/tmp/other/specd.yaml',
      ])

      expect(resolveGraphCliContext).toHaveBeenCalledWith({
        configPath: '/tmp/other/specd.yaml',
        repoPath: undefined,
      })
    })

    it('passes explicit bootstrap path to graph context resolution', async () => {
      const { mockProvider } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      const program = makeImpactProgram()
      await program.parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--path',
        '/tmp/repo',
      ])

      expect(resolveGraphCliContext).toHaveBeenCalledWith({
        configPath: undefined,
        repoPath: '/tmp/repo',
      })
    })
  })

  describe('text output depth indicators', () => {
    it('shows (depth=N) in header when non-default', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'src/auth.ts',
        directDependents: 1,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: ['src/login.ts'],
        affectedSymbols: [
          { id: 'sym1', name: 'handleLogin', filePath: 'src/login.ts', line: 12, depth: 1 },
        ],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      const program = makeImpactProgram()
      await program.parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--depth',
        '5',
      ])

      const out = getStdout()
      expect(out).toContain('(depth=5)')
      expect(out).toContain('handleLogin:12 (d=1)')
    })

    it('does not show depth in header when default', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      const program = makeImpactProgram()
      await program.parseAsync(['node', 'specd', 'graph', 'impact', '--file', 'src/auth.ts'])
      const out = getStdout()
      expect(out).toContain('Impact analysis for packages/core/src/auth.ts')
      expect(out).not.toContain('depth=')
    })

    it('performs zero graph reads for display-path projection', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/auth.ts',
        directDependents: 1,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: ['core:src/login.ts'],
        affectedSymbols: [
          { id: 'sym1', name: 'handleLogin', filePath: 'core:src/login.ts', line: 12, depth: 1 },
        ],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      const program = makeImpactProgram()
      await program.parseAsync(['node', 'specd', 'graph', 'impact', '--file', 'src/auth.ts'])

      const out = getStdout()
      expect(out).toContain('Impact analysis for packages/core/src/auth.ts')
      expect(out).toContain('packages/core/src/login.ts')
      expect(mockProvider.getFile).not.toHaveBeenCalled()
      expect(mockProvider.getDocument).not.toHaveBeenCalled()
    })
  })

  describe('selector validation', () => {
    it('rejects when no selector is provided', async () => {
      const { getStderr } = setup()

      const program = makeImpactProgram()
      try {
        await program.parseAsync(['node', 'specd', 'graph', 'impact'])
      } catch {
        /* ExitSentinel from process.exit(1) */
      }

      expect(getStderr()).toContain(
        'provide exactly one of --file, --symbol, --spec, or --export with --from',
      )
    })

    it('rejects when multiple selectors are provided', async () => {
      const { getStderr } = setup()

      const program = makeImpactProgram()
      try {
        await program.parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--file',
          'src/auth.ts',
          '--symbol',
          'validate',
        ])
      } catch {
        /* ExitSentinel from process.exit(1) */
      }

      expect(getStderr()).toContain(
        'provide exactly one of --file, --symbol, --spec, or --export with --from',
      )
    })

    it('rejects --config and --path together', async () => {
      const { getStderr } = setup()

      const program = makeImpactProgram()
      try {
        await program.parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--file',
          'src/auth.ts',
          '--config',
          './specd.yaml',
          '--path',
          '.',
        ])
      } catch {
        /* ExitSentinel from process.exit(1) */
      }

      expect(getStderr()).toContain('--config and --path are mutually exclusive')
    })

    it('reports normalized config-relative path for missing file selectors', async () => {
      const { mockProvider, getStderr } = setup()
      mockProvider.resolveFileSelector.mockResolvedValue([])

      const program = makeImpactProgram()
      try {
        await program.parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--file',
          '/project/packages/core/src/missing.ts',
        ])
      } catch {
        /* ExitSentinel from process.exit(1) */
      }

      expect(process.exit).toHaveBeenCalledWith(1)
      expect(getStderr()).toContain(
        'no indexed file matches "/project/packages/core/src/missing.ts"',
      )
    })
  })

  describe('--spec output', () => {
    it('outputs impact for a spec selector', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.getSpec.mockResolvedValue({
        specId: 'core:change',
        workspace: 'core',
        path: 'change',
        title: 'Change',
        description: '',
        content: '',
      })
      mockProvider.analyzeSpecImpact.mockResolvedValue({
        target: 'core:change',
        directDependents: 1,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: ['core:src/change.ts'],
        affectedSymbols: [],
        affectedProcesses: [],
        affectedSpecs: ['core:get-status'],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--spec',
        'core:change',
      ])

      expect(mockProvider.analyzeSpecImpact).toHaveBeenCalledWith('core:change', 'upstream', 3)
      const out = getStdout()
      expect(out).toContain('Impact analysis for spec core:change')
      expect(out).toContain('Affected specs:')
      expect(out).toContain('core:get-status')
    })

    it('fails with SPEC_NOT_FOUND for unknown specs', async () => {
      const { mockProvider, getStderr } = setup()
      mockProvider.getSpec.mockResolvedValue(undefined)

      const program = makeImpactProgram()
      try {
        await program.parseAsync(['node', 'specd', 'graph', 'impact', '--spec', 'core:missing'])
      } catch {
        /* ExitSentinel from process.exit(1) */
      }

      expect(process.exit).toHaveBeenCalledWith(1)
      expect(getStderr()).toContain('No spec found matching "core:missing".')
      expect(getStderr()).toContain('error:')
    })

    it('returns structured SPEC_NOT_FOUND output for unknown specs in json mode', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.getSpec.mockResolvedValue(undefined)

      const program = makeImpactProgram()
      try {
        await program.parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--spec',
          'core:missing',
          '--format',
          'json',
        ])
      } catch {
        /* ExitSentinel from process.exit(1) */
      }

      expect(JSON.parse(getStdout())).toMatchObject({
        result: 'error',
        code: 'SPEC_NOT_FOUND',
        message: 'No spec found matching "core:missing".',
        exitCode: 1,
      })
    })

    it('JSON output includes aggregate impact fields', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.analyzeSpecImpact.mockResolvedValue({
        target: 'core:change',
        directDependents: 10,
        indirectDependents: 5,
        transitiveDependents: 15,
        riskLevel: 'MEDIUM',
        affectedFiles: ['f1.ts', 'f2.ts'],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })
      mockProvider.getSpec.mockResolvedValue({ specId: 'core:change' })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--spec',
        'core:change',
        '--format',
        'json',
      ])

      const result = JSON.parse(getStdout())
      expect(result.riskLevel).toBe('MEDIUM')
      expect(result.directDepsCount).toBe(10)
      expect(result.indirectDepsCount).toBe(5)
      expect(result.transitiveDepsCount).toBe(15)
      expect(result.affectedFilesCount).toBe(2)
    })
  })

  describe('--symbol output', () => {
    it('outputs impact for a single matching symbol', async () => {
      const { mockProvider, getStdout } = setup()
      const sym = {
        id: 'core:src/auth.ts:function:validate:10:0',
        name: 'validate',
        kind: 'function',
        filePath: 'core:src/auth.ts',
        line: 10,
        column: 0,
      }
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'resolved',
        kind: 'declaration',
        target: {
          kind: 'declaration',
          declaration: {
            symbolId: sym.id,
            location: { filePath: 'core:src/auth.ts', line: 10, column: 0 },
            kind: 'function',
            form: 'definition',
          },
          logicalSymbol: undefined,
          path: [],
        },
        match: {
          symbolId: sym.id,
          filePath: 'core:src/auth.ts',
          matchKind: 'qualified',
        },
      })
      mockProvider.analyzeImpact.mockResolvedValue({
        target: sym.id,
        directDependents: 2,
        indirectDependents: 1,
        transitiveDependents: 0,
        riskLevel: 'MEDIUM',
        affectedFiles: ['core:src/login.ts'],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'validate',
      ])

      const out = getStdout()
      expect(out).toContain('Impact: packages/core/src/auth.ts:function:validate (L10)')
      expect(out).toContain('risk=MEDIUM')
    })

    it('renders provider-derived specs for SpecRepository without CLI reconstruction', async () => {
      const { mockProvider, getStdout } = setup()
      const symbolId = 'core:src/spec-repository.ts:interface:SpecRepository:10:0'
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'resolved',
        kind: 'declaration',
        target: {
          kind: 'declaration',
          declaration: {
            symbolId: symbolId,
            location: { filePath: 'core:src/spec-repository.ts', line: 1, column: 0 },
            kind: 'function',
            form: 'definition',
          },
          logicalSymbol: undefined,
          path: [],
        },
        match: { symbolId, filePath: 'core:src/spec-repository.ts', matchKind: 'qualified' },
      })
      mockProvider.analyzeImpact.mockResolvedValue({
        target: symbolId,
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: ['core:spec-repository'],
        affectedProcesses: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'SpecRepository',
        '--type',
        'specs',
        '--format',
        'json',
      ])

      expect(JSON.parse(getStdout())).toMatchObject({
        status: 'resolved',
        directCallers: [],
        specs: [{ specId: 'core:spec-repository', relation: 'blast-radius' }],
      })
      expect(mockProvider.analyzeImpact).toHaveBeenCalledWith(symbolId, 'upstream', 3, {
        types: ['specs'],
        workspaces: [],
        excludeWorkspaces: [],
      })
    })

    it('reports multiple matching symbols', async () => {
      const { mockProvider, getStdout } = setup()
      const symbols = [
        {
          id: 'src/a.ts:function:parse:5:0',
          name: 'parse',
          kind: 'function',
          filePath: 'src/a.ts',
          line: 5,
          column: 0,
        },
        {
          id: 'src/b.ts:function:parse:10:0',
          name: 'parse',
          kind: 'function',
          filePath: 'src/b.ts',
          line: 10,
          column: 0,
        },
        {
          id: 'src/c.ts:function:parse:15:0',
          name: 'parse',
          kind: 'function',
          filePath: 'src/c.ts',
          line: 15,
          column: 0,
        },
      ]
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'ambiguous',
        candidates: symbols.map((symbol) => ({
          symbolId: symbol.id,
          filePath: symbol.filePath,
          matchKind: 'name' as const,
        })),
        totalCandidates: symbols.length,
      })
      mockProvider.getSymbolsByIds.mockResolvedValue(symbols)
      mockProvider.analyzeImpact.mockResolvedValue({
        target: 'sym',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'parse',
      ])

      const out = getStdout()
      expect(out).toContain('Ambiguous symbol "parse": 3 candidates match')
      expect(out).toContain('--direction was not applied')
      expect(out).toContain(
        'specd graph impact --symbol "src/a.ts:function:parse" --direction dependents',
      )
      expect(mockProvider.getSymbolsByIds).toHaveBeenCalledTimes(1)
      expect(mockProvider.getSymbolsByIds).toHaveBeenCalledWith(symbols.map((s) => s.id))
      expect(mockProvider.getSymbol).not.toHaveBeenCalled()
      expect(mockProvider.analyzeImpact).not.toHaveBeenCalled()
    })

    it('reports no matching symbol without error exit', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveSymbolSelector.mockResolvedValue({ status: 'missing', candidates: [] })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'nonexistent',
      ])

      const out = getStdout()
      expect(out).toContain('No symbol found matching "nonexistent".')
      expect(process.exit).not.toHaveBeenCalledWith(1)
    })

    it('reports a not_found symbol in JSON with kind and status', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveSymbolSelector.mockResolvedValue({ status: 'missing', candidates: [] })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'nonexistent',
        '--format',
        'json',
      ])

      expect(JSON.parse(getStdout())).toEqual({
        kind: 'symbol',
        status: 'not_found',
        error: 'not_found',
        symbol: 'nonexistent',
      })
    })

    it('reports an unresolved symbol instead of claiming it does not exist', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'unresolved',
        reasonCode: 'CONTENT_DIRTY',
        candidates: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'Owner.run',
        '--format',
        'json',
      ])

      expect(JSON.parse(getStdout())).toEqual({
        kind: 'symbol',
        status: 'unresolved',
        error: 'unresolved',
        symbol: 'Owner.run',
        reasonCode: 'CONTENT_DIRTY',
      })
      expect(mockProvider.analyzeResolvedSymbolImpact).not.toHaveBeenCalled()
    })

    it('explains an unresolved symbol in text output without the not-found message', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'unresolved',
        reasonCode: 'COVERAGE_PARTIAL',
        candidates: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'Owner.run',
      ])

      const out = getStdout()
      expect(out).toContain('COVERAGE_PARTIAL')
      expect(out).not.toContain('No symbol found matching')
    })

    it('documents status values and count units in the --help schema', () => {
      const program = makeImpactProgram()
      const impact = program.commands
        .find((command) => command.name() === 'graph')
        ?.commands.find((command) => command.name() === 'impact')
      let help = ''
      impact?.configureOutput({ writeOut: (text) => (help += text) })
      impact?.outputHelp()

      expect(help).toContain('status: "resolved"')
      expect(help).toContain('status: "ambiguous"')
      expect(help).toContain('status: "unresolved" | "not_found"')
      expect(help).toContain('reasonCode')
      expect(help).toContain('--detailed')
      expect(help).toContain('--all-files')
    })

    it('analyzes one unanchored EditChange.execute and does not open storage itself', async () => {
      const { mockProvider, getStdout } = setup()
      const sym = {
        id: 'core:src/edit.ts:method:execute:2:2',
        name: 'execute',
        kind: 'method',
        filePath: 'core:src/edit.ts',
        line: 2,
        column: 2,
      }
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'resolved',
        kind: 'declaration',
        target: {
          kind: 'declaration',
          declaration: {
            symbolId: sym.id,
            location: { filePath: sym.filePath, line: 1, column: 0 },
            kind: 'function',
            form: 'definition',
          },
          logicalSymbol: undefined,
          path: [],
        },
        match: { symbolId: sym.id, filePath: sym.filePath, matchKind: 'qualified' },
      })
      mockProvider.analyzeImpact.mockResolvedValue({
        target: sym.id,
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],
        affectedProcesses: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'EditChange.execute',
      ])

      expect(getStdout()).not.toContain('No symbol found matching "EditChange.execute".')
      expect(process.exit).not.toHaveBeenCalledWith(1)
      expect(mockProvider.analyzeImpact).toHaveBeenCalledWith(sym.id, 'upstream', 3)
      expect(mockProvider.resolveSymbolSelector).toHaveBeenCalledWith('EditChange.execute')
      expect(mockProvider).not.toHaveProperty('database')
      expect(JSON.stringify(mockProvider.resolveSymbolSelector.mock.calls)).not.toContain(
        'package.json',
      )
    })

    it('reports ambiguous owner-qualified text without guessing a target', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'ambiguous',
        candidates: [
          { symbolId: 'a', filePath: 'core:src/a.ts', matchKind: 'name' },
          { symbolId: 'b', filePath: 'core:src/b.ts', matchKind: 'name' },
        ],
        totalCandidates: 2,
      })
      mockProvider.getSymbolsByIds.mockResolvedValue([
        { id: 'a', name: 'execute', kind: 'method', filePath: 'core:src/a.ts', line: 1, column: 0 },
        { id: 'b', name: 'execute', kind: 'method', filePath: 'core:src/b.ts', line: 1, column: 0 },
      ])

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'Owner.execute',
      ])

      expect(getStdout()).toContain('Ambiguous symbol "Owner.execute": 2 candidates match')
      expect(getStdout()).toContain('--direction was not applied')
      expect(mockProvider.analyzeImpact).not.toHaveBeenCalled()
    })

    it('still reports every bare validate match', async () => {
      const { mockProvider, getStdout } = setup()
      const symbols = ['src/a.ts', 'src/b.ts', 'src/c.ts'].map((filePath, index) => ({
        id: `${filePath}:function:validate:${String(index)}:0`,
        name: 'validate',
        kind: 'function',
        filePath,
        projectRelativePath: filePath,
        line: index + 1,
        column: 0,
      }))
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'ambiguous',
        candidates: symbols.map((symbol) => ({
          symbolId: symbol.id,
          filePath: symbol.filePath,
          matchKind: 'name' as const,
        })),
        totalCandidates: symbols.length,
      })
      mockProvider.getSymbolsByIds.mockResolvedValue(symbols)

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'validate',
      ])

      const out = getStdout()
      expect(out).toContain('Ambiguous symbol "validate": 3 candidates match')
      expect(out).toContain('src/a.ts:function:validate')
      expect(out).toContain('src/b.ts:function:validate')
      expect(out).toContain('src/c.ts:function:validate')
      expect(mockProvider.analyzeImpact).not.toHaveBeenCalled()
    })
  })

  describe('multi-file aggregation', () => {
    it('resolves multiple file selectors and aggregates results', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveFileSelector.mockResolvedValueOnce([
        {
          canonicalPath: 'core:src/auth.ts',
          projectRelativePath: 'packages/core/src/auth.ts',
          workspace: 'core',
          kind: 'file',
        },
      ])
      mockProvider.resolveFileSelector.mockResolvedValueOnce([
        {
          canonicalPath: 'core:src/model.ts',
          projectRelativePath: 'packages/core/src/model.ts',
          workspace: 'core',
          kind: 'file',
        },
      ])
      mockProvider.analyzeFileImpact.mockImplementation(async (filePath: string) => {
        if (filePath === 'core:src/auth.ts') {
          return {
            target: 'core:src/auth.ts',
            directDependents: 2,
            indirectDependents: 0,
            transitiveDependents: 0,
            riskLevel: 'MEDIUM',
            affectedFiles: ['src/login.ts', 'src/session.ts'],
            affectedSymbols: [],
            affectedSpecs: [],

            affectedProcesses: [],
            symbols: [
              {
                target: 'core:src/auth.ts:function:validate:10:0',
                riskLevel: 'LOW',
                directDependents: 1,
              },
            ],
          }
        }
        return {
          target: 'core:src/model.ts',
          directDependents: 1,
          indirectDependents: 0,
          transitiveDependents: 0,
          riskLevel: 'LOW',
          affectedFiles: ['src/store.ts'],
          affectedSymbols: [],
          affectedSpecs: [],

          affectedProcesses: [],
          symbols: [
            {
              target: 'core:src/model.ts:function:create:20:0',
              riskLevel: 'LOW',
              directDependents: 0,
            },
          ],
        }
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--file',
        'src/model.ts',
      ])

      const out = getStdout()
      expect(out).toContain('packages/core/src/auth.ts, packages/core/src/model.ts')
      expect(out).toContain('Changed symbols:')
      expect(mockProvider.analyzeFileImpact).toHaveBeenCalledTimes(2)
    })

    it('includes aggregated affected files from all targets', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveFileSelector.mockResolvedValueOnce([
        {
          canonicalPath: 'core:src/a.ts',
          projectRelativePath: 'packages/core/src/a.ts',
          workspace: 'core',
          kind: 'file',
        },
      ])
      mockProvider.resolveFileSelector.mockResolvedValueOnce([
        {
          canonicalPath: 'core:src/b.ts',
          projectRelativePath: 'packages/core/src/b.ts',
          workspace: 'core',
          kind: 'file',
        },
      ])
      mockProvider.analyzeFileImpact.mockImplementation(async (filePath: string) => {
        if (filePath === 'core:src/a.ts') {
          return {
            target: 'core:src/a.ts',
            directDependents: 1,
            indirectDependents: 0,
            transitiveDependents: 0,
            riskLevel: 'LOW',
            affectedFiles: ['src/x.ts'],
            affectedSymbols: [],
            affectedSpecs: [],

            affectedProcesses: [],
            symbols: [],
          }
        }
        return {
          target: 'core:src/b.ts',
          directDependents: 1,
          indirectDependents: 0,
          transitiveDependents: 0,
          riskLevel: 'LOW',
          affectedFiles: ['src/y.ts'],
          affectedSymbols: [],
          affectedSpecs: [],

          affectedProcesses: [],
          symbols: [],
        }
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/a.ts',
        '--file',
        'src/b.ts',
      ])

      const out = getStdout()
      expect(out).toContain('src/x.ts')
      expect(out).toContain('src/y.ts')
      expect(out).toContain('Affected files:   2')
    })
  })

  describe('JSON output format', () => {
    it('outputs valid JSON with expected keys for single file impact', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/auth.ts',
        directDependents: 1,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: ['core:src/login.ts'],
        affectedSymbols: [{ id: 'sym1', name: 'handleLogin', filePath: 'core:src/login.ts' }],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--format',
        'json',
      ])

      const out = getStdout()
      const parsed = JSON.parse(out)
      expect(parsed).toHaveProperty('affectedFiles')
      expect(parsed).toHaveProperty('affectedSymbols')
      expect(parsed).toHaveProperty('symbols')
      expect(parsed).toHaveProperty('riskLevel')
      expect(parsed).toHaveProperty('projectRelativePath', 'packages/core/src/auth.ts')
      expect(parsed).not.toHaveProperty('displayPath')
      expect(parsed.affectedFiles).toEqual(['packages/core/src/login.ts'])
      expect(parsed.affectedSymbols[0]).toMatchObject({
        projectRelativePath: 'packages/core/src/login.ts',
      })
      expect(parsed.affectedSymbols[0]).not.toHaveProperty('displayPath')
    })

    it('outputs valid JSON with per-file breakdown for multiple files', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.getFile.mockImplementation(async (path: string) => ({
        path,
        projectRelativePath: `packages/core/${path.startsWith('core:') ? path.slice('core:'.length) : path}`,
        workspace: 'core',
      }))
      mockProvider.resolveFileSelector.mockResolvedValueOnce([
        {
          canonicalPath: 'core:src/a.ts',
          projectRelativePath: 'packages/core/src/a.ts',
          workspace: 'core',
          kind: 'file',
        },
      ])
      mockProvider.resolveFileSelector.mockResolvedValueOnce([
        {
          canonicalPath: 'core:src/b.ts',
          projectRelativePath: 'packages/core/src/b.ts',
          workspace: 'core',
          kind: 'file',
        },
      ])
      mockProvider.analyzeFileImpact.mockImplementation(async (filePath: string) => {
        if (filePath === 'core:src/a.ts') {
          return {
            target: 'core:src/a.ts',
            directDependents: 1,
            indirectDependents: 0,
            transitiveDependents: 0,
            riskLevel: 'LOW',
            affectedFiles: ['core:src/x.ts'],
            affectedSymbols: [],
            affectedSpecs: [],

            affectedProcesses: [],
            symbols: [],
          }
        }
        return {
          target: 'core:src/b.ts',
          directDependents: 0,
          indirectDependents: 0,
          transitiveDependents: 0,
          riskLevel: 'LOW',
          affectedFiles: [],
          affectedSymbols: [],
          affectedSpecs: [],

          affectedProcesses: [],
          symbols: [],
        }
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/a.ts',
        '--file',
        'src/b.ts',
        '--format',
        'json',
      ])

      const out = getStdout()
      const parsed = JSON.parse(out)
      expect(parsed).toHaveProperty('targets')
      expect(parsed).toHaveProperty('projectRelativeTargets', [
        'packages/core/src/a.ts',
        'packages/core/src/b.ts',
      ])
      expect(parsed).not.toHaveProperty('displayTargets')
      expect(parsed).toHaveProperty('affectedFiles')
      expect(parsed).toHaveProperty('perFile')
      expect(parsed.targets).toEqual(['core:src/a.ts', 'core:src/b.ts'])
      expect(parsed.affectedFiles).toEqual(['packages/core/src/x.ts'])
      expect(parsed.perFile[0]).toHaveProperty('projectRelativePath', 'packages/core/src/a.ts')
      expect(parsed.perFile[0]).not.toHaveProperty('displayPath')
      expect(parsed.perFile[0].result.affectedFiles).toEqual(['packages/core/src/x.ts'])
    })

    it('outputs valid TOON for single and multi-file impact without displayPath or displayTargets', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/auth.ts',
        directDependents: 1,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: ['core:src/login.ts'],
        affectedSymbols: [{ id: 'sym1', name: 'handleLogin', filePath: 'core:src/login.ts' }],
        affectedSpecs: [],
        affectedProcesses: [],
        symbols: [],
      })

      const programSingle = makeImpactProgram()
      await programSingle.parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--format',
        'toon',
      ])

      const outSingle = getStdout()
      expect(outSingle).toContain('projectRelativePath')
      expect(outSingle).toContain('packages/core/src/auth.ts')
      expect(outSingle).not.toContain('displayPath')
      expect(outSingle).not.toContain('displayTargets')
    })

    it('resolves project-relative symbol selectors through provider normalization', async () => {
      const { mockProvider } = setup()
      const sym = {
        id: 'core:src/auth.ts:function:validate:10:0',
        name: 'validate',
        kind: 'function',
        filePath: 'core:src/auth.ts',
        projectRelativePath: 'packages/core/src/auth.ts',
        line: 10,
        column: 0,
      }
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'resolved',
        kind: 'declaration',
        target: {
          kind: 'declaration',
          declaration: {
            symbolId: sym.id,
            location: { filePath: sym.filePath, line: 1, column: 0 },
            kind: 'function',
            form: 'definition',
          },
          logicalSymbol: undefined,
          path: [],
        },
        match: {
          symbolId: sym.id,
          filePath: sym.filePath,
          matchKind: 'qualified',
        },
      })
      mockProvider.analyzeImpact.mockResolvedValue({
        target: sym.id,
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'packages/core/src/auth.ts:function:validate',
      ])

      expect(mockProvider.resolveSymbolSelector).toHaveBeenCalledWith(
        'packages/core/src/auth.ts:function:validate',
      )
    })

    it('rejects incomplete public export selectors before opening the provider', async () => {
      const { getStderr } = setup()

      try {
        await makeImpactProgram().parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--export',
          'createApi',
        ])
      } catch (error) {
        if (!(error instanceof ExitSentinel)) throw error
      }

      expect(getStderr()).toContain('--export and --from must be provided together')
      expect(withProvider).not.toHaveBeenCalled()
    })

    it('uses exact binding lookup when ranked search would omit the selected route', async () => {
      const { mockProvider, getStdout } = setup()
      const target = {
        id: 'logical-api',
        workspace: 'core',
        surface: 'core:src/api.ts',
        name: 'createApi',
        space: 'value',
        ownerId: undefined,
        memberSemantics: undefined,
      }
      const binding = {
        id: 'public-api',
        surface: 'core:src/index.ts',
        exportedName: 'createApi',
        space: 'value',
        targetId: target.id,
      }
      mockProvider.resolveSymbolReference.mockResolvedValue({
        request: {
          workspace: 'core',
          requested: 'createApi',
          publicSurface: 'core:src/index.ts',
        },
        status: 'resolved',
        reasonCode: null,
        health: { fresh: true, complete: true, reasonCodes: [] },
        target,
        resolvedTarget: {
          kind: 'logical-target',
          logicalSymbol: target,
          declarations: [],
          path: [],
        },
        candidates: [],
        path: [{ fromId: binding.id, toId: target.id, kind: 'reexport' }],
      })
      mockProvider.searchReferenceSymbols.mockResolvedValue(
        Array.from({ length: 20 }, (_, index) => ({
          logicalTarget: { ...target, id: `decoy-${String(index)}` },
          declarations: [],
          publicBindings: [
            {
              ...binding,
              id: `decoy-binding-${String(index)}`,
              targetId: `decoy-${String(index)}`,
            },
          ],
          matchedPublicBindings: [],
          hits: [],
          score: 20 - index,
          matchTier: 'exact-public-binding',
          matchReasons: ['public-binding-exact'],
        })),
      )
      mockProvider.getExactPublicBinding.mockResolvedValue({ binding, declarations: [] })
      const emptyImpact = {
        target: '',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
      }
      mockProvider.analyzePublicBindingImpact.mockResolvedValue({
        binding,
        target,
        path: [{ fromId: binding.id, toId: target.id, kind: 'reexport' }],
        bindingImpact: { ...emptyImpact, target: binding.id },
        canonicalImpact: {
          ...emptyImpact,
          target: target.id,
          coveringSpecs: [
            {
              specId: 'core:api',
              minDepth: 0,
              evidence: [{ kind: 'symbol', target: target.id, depth: 0 }],
            },
          ],
        },
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--export',
        'createApi',
        '--from',
        'core:src/index.ts',
      ])

      const out = getStdout()
      expect(out).toContain('Exact public-binding impact:')
      expect(out).toContain('Canonical-symbol impact:')
      expect(out).toContain('Covering specs:')
      expect(out).toContain('core:api (depth=0)')

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--export',
        'createApi',
        '--from',
        'core:src/index.ts',
        '--format',
        'json',
      ])
      const json = JSON.parse(getStdout().slice(out.length)) as {
        coveringSpecs: Array<{ specId: string }>
      }
      expect(json.coveringSpecs.map((spec) => spec.specId)).toEqual(['core:api'])
      expect(mockProvider.getExactPublicBinding).toHaveBeenCalledWith({
        surface: 'core:src/index.ts',
        exportedName: 'createApi',
        space: 'value',
        targetId: target.id,
      })
      expect(mockProvider.searchReferenceSymbols).not.toHaveBeenCalled()
      // One text run and one JSON run.
      expect(mockProvider.analyzePublicBindingImpact).toHaveBeenCalledTimes(2)
    })

    it('given an ambiguous public binding, when text output is rendered, then lists each candidate with its project-relative declaration', async () => {
      const { mockProvider, getStdout } = setup()
      const target = {
        id: 'logical-api',
        workspace: 'core',
        surface: 'core:src/api.ts',
        name: 'createApi',
        space: 'value',
        ownerId: undefined,
        memberSemantics: undefined,
      }
      mockProvider.resolveSymbolReference.mockResolvedValue({
        request: { workspace: 'core', requested: 'createApi', publicSurface: 'core:src/index.ts' },
        status: 'resolved',
        reasonCode: null,
        health: { fresh: true, complete: true, reasonCodes: [] },
        target,
        resolvedTarget: {
          kind: 'logical-target',
          logicalSymbol: target,
          declarations: [
            {
              logicalId: target.id,
              symbolId: 'core:src/api.ts:function:createApi:3:0',
              location: { filePath: 'core:src/api.ts', line: 3, column: 0 },
              kind: 'function',
            },
          ],
          path: [],
        },
        candidates: [],
        path: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--export',
        'createApi',
        '--from',
        'core:src/index.ts',
      ])

      const out = getStdout()
      expect(out).toContain('ambiguous (1 routes)')
      expect(out).toContain('logical-api')
      expect(out).toContain('packages/core/src/api.ts:3')
      expect(mockProvider.analyzePublicBindingImpact).not.toHaveBeenCalled()
    })

    it('renders covering specs with depth and evidence for file impact', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
        coveringSpecs: [
          {
            specId: 'core:auth',
            minDepth: 0,
            evidence: [
              { kind: 'file', target: 'core:src/auth.ts', depth: 0 },
              { kind: 'symbol', target: 'logical:login', depth: 1 },
            ],
          },
          {
            specId: 'core:auth-consumer',
            minDepth: 2,
            evidence: [{ kind: 'file', target: 'cli:src/auth.ts', depth: 2 }],
          },
        ],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
      ])

      const rendered = getStdout()
      expect(rendered).toContain('Covering specs:')
      expect(rendered).toContain('Direct:')
      expect(rendered).toContain('Blast radius:')
      expect(rendered).toContain('core:auth (depth=0)')
      expect(rendered).toContain('file core:src/auth.ts (depth=0)')
      expect(rendered).toContain('symbol logical:login (depth=1)')
    })

    it('preserves complete covering-spec evidence in structured output', async () => {
      const { mockProvider, getStdout } = setup()
      const coveringSpecs = [
        {
          specId: 'core:auth',
          minDepth: 0,
          evidence: [
            { kind: 'file', target: 'core:src/auth.ts', depth: 0 },
            { kind: 'symbol', target: 'logical:login', depth: 1 },
          ],
        },
      ]
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
        coveringSpecs,
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--format',
        'json',
      ])

      expect(JSON.parse(getStdout()).coveringSpecs).toEqual([
        {
          ...coveringSpecs[0],
          evidence: [
            {
              kind: 'file',
              target: 'core:src/auth.ts',
              depth: 0,
              projectRelativePath: 'packages/core/src/auth.ts',
            },
            { kind: 'symbol', target: 'logical:login', depth: 1 },
          ],
        },
      ])
      expect(mockProvider).not.toHaveProperty('getCoveringSpecsForFile')
    })
  })

  describe('impact result filters', () => {
    it('normalizes comma-separated types and kinds plus repeatable workspaces once', async () => {
      const { mockProvider } = setup()
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/auth.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
        symbols: [],
        coveringSpecs: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/auth.ts',
        '--type',
        ' files, symbols,files ',
        '--kind',
        'function,method,function',
        '--workspace',
        ' core ',
        '--workspace',
        'cli',
        '--workspace',
        'core',
        '--exclude-workspace',
        'cli',
        '--exclude-workspace',
        ' cli ',
      ])

      expect(mockProvider.analyzeFileImpact).toHaveBeenCalledWith(
        'core:src/auth.ts',
        'upstream',
        3,
        {
          types: ['files', 'symbols'],
          kinds: ['function', 'method'],
          workspaces: ['core', 'cli'],
          excludeWorkspaces: ['cli'],
        },
      )
    })

    it('rejects invalid types before resolving context or opening the provider', async () => {
      const { getStderr } = setup()

      try {
        await makeImpactProgram().parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--file',
          'src/auth.ts',
          '--type',
          'files,documents',
        ])
      } catch {
        /* ExitSentinel from process.exit(1) */
      }

      expect(getStderr()).toContain(
        'invalid impact type "documents". Expected one or more of: files, symbols, specs',
      )
      expect(process.exit).toHaveBeenCalledWith(1)
      expect(resolveGraphCliContext).not.toHaveBeenCalled()
      expect(withProvider).not.toHaveBeenCalled()
    })

    it('rejects --kind when explicit result types omit symbols before provider access', async () => {
      const { getStderr } = setup()

      try {
        await makeImpactProgram().parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--file',
          'src/auth.ts',
          '--type',
          'files',
          '--kind',
          'function',
        ])
      } catch {
        /* ExitSentinel from process.exit(1) */
      }

      expect(getStderr()).toContain('--kind requires --type to include symbols')
      expect(process.exit).toHaveBeenCalledWith(1)
      expect(resolveGraphCliContext).not.toHaveBeenCalled()
      expect(withProvider).not.toHaveBeenCalled()
    })

    it('delegates the exact filter to symbol, spec, and multiple-file target branches', async () => {
      const { mockProvider } = setup()
      const filter = {
        types: ['files'] as const,
        kinds: undefined,
        workspaces: ['core'],
        excludeWorkspaces: [],
      }
      const impact = {
        target: 'target',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],

        affectedProcesses: [],
      }
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'resolved',
        kind: 'declaration',
        target: {
          kind: 'declaration',
          declaration: {
            symbolId: 'core:src/auth.ts:function:validate:10:0',
            location: { filePath: 'core:src/auth.ts', line: 1, column: 0 },
            kind: 'function',
            form: 'definition',
          },
          logicalSymbol: undefined,
          path: [],
        },
        match: {
          symbolId: 'core:src/auth.ts:function:validate:10:0',
          filePath: 'core:src/auth.ts',
          matchKind: 'full-id',
        },
      })
      mockProvider.analyzeImpact.mockResolvedValue(impact)
      mockProvider.getSpec.mockResolvedValue({ specId: 'core:change' })
      mockProvider.analyzeSpecImpact.mockResolvedValue({ ...impact, affectedSpecs: [] })
      mockProvider.resolveFileSelector.mockResolvedValueOnce([
        {
          canonicalPath: 'core:src/a.ts',
          projectRelativePath: 'packages/core/src/a.ts',
          workspace: 'core',
          kind: 'file',
        },
      ])
      mockProvider.resolveFileSelector.mockResolvedValueOnce([
        {
          canonicalPath: 'core:src/b.ts',
          projectRelativePath: 'packages/core/src/b.ts',
          workspace: 'core',
          kind: 'file',
        },
      ])
      mockProvider.analyzeFilesImpact.mockResolvedValue({
        ...impact,
        symbols: [
          { ...impact, target: 'core:src/a.ts', symbols: [], coveringSpecs: [] },
          { ...impact, target: 'core:src/b.ts', symbols: [], coveringSpecs: [] },
        ],
        coveringSpecs: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'validate',
        '--type',
        'files',
        '--workspace',
        'core',
      ])
      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--spec',
        'core:change',
        '--type',
        'files',
        '--workspace',
        'core',
      ])
      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'src/a.ts',
        '--file',
        'src/b.ts',
        '--type',
        'files',
        '--workspace',
        'core',
      ])

      expect(mockProvider.analyzeImpact).toHaveBeenCalledWith(
        'core:src/auth.ts:function:validate:10:0',
        'upstream',
        3,
        filter,
      )
      expect(mockProvider.analyzeSpecImpact).toHaveBeenCalledWith(
        'core:change',
        'upstream',
        3,
        filter,
      )
      expect(mockProvider.analyzeFilesImpact).toHaveBeenCalledWith(
        ['core:src/a.ts', 'core:src/b.ts'],
        'upstream',
        3,
        filter,
      )
    })

    it('delegates filters for public exports and preserves provider membership in JSON output', async () => {
      const { mockProvider, getStdout } = setup()
      const target = {
        id: 'logical-api',
        workspace: 'core',
        surface: 'core:src/api.ts',
        name: 'createApi',
        space: 'value',
      }
      const binding = {
        id: 'public-api',
        surface: 'core:src/index.ts',
        exportedName: 'createApi',
        space: 'value',
        targetId: target.id,
      }
      mockProvider.resolveSymbolReference.mockResolvedValue({
        request: { workspace: 'core', requested: 'createApi', publicSurface: 'core:src/index.ts' },
        status: 'resolved',
        reasonCode: null,
        health: { fresh: true, complete: true, reasonCodes: [] },
        target,
        resolvedTarget: {
          kind: 'logical-target',
          logicalSymbol: target,
          declarations: [],
          path: [],
        },
        candidates: [],
        path: [],
      })
      mockProvider.getExactPublicBinding.mockResolvedValue({ binding, declarations: [] })
      const providerImpact = {
        target: binding.id,
        directDependents: 1,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: ['core:src/kept.ts'],
        affectedSymbols: [
          {
            id: 'unexpected-but-provider-owned',
            name: 'kept',
            filePath: 'core:src/kept.ts',
            line: 1,
            depth: 1,
          },
        ],
        affectedSpecs: [],

        affectedProcesses: [],
      }
      mockProvider.analyzePublicBindingImpact.mockResolvedValue({
        binding,
        target,
        path: [],
        bindingImpact: providerImpact,
        canonicalImpact: providerImpact,
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--export',
        'createApi',
        '--from',
        'core:src/index.ts',
        '--type',
        'files',
        '--workspace',
        'core',
        '--format',
        'json',
      ])

      expect(mockProvider.analyzePublicBindingImpact).toHaveBeenCalledWith(
        expect.any(Object),
        'upstream',
        3,
        { types: ['files'], kinds: undefined, workspaces: ['core'], excludeWorkspaces: [] },
      )
      const rendered = JSON.parse(getStdout())
      expect(rendered.projectRelativeSurface).toBe('packages/core/src/index.ts')
      expect(rendered.bindingImpact.affectedFiles).toEqual(['packages/core/src/kept.ts'])
      expect(rendered.bindingImpact.affectedSymbols[0]).toMatchObject({
        filePath: 'packages/core/src/kept.ts',
        projectRelativePath: 'packages/core/src/kept.ts',
      })
    })

    it('renders affectedSpecs in text format for symbol and public-binding targets (D-1)', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'resolved',
        kind: 'declaration',
        target: {
          kind: 'declaration',
          declaration: {
            symbolId: 'core:src/auth.ts:function:validate:10:0',
            location: { filePath: 'core:src/auth.ts', line: 1, column: 0 },
            kind: 'function',
            form: 'definition',
          },
          logicalSymbol: undefined,
          path: [],
        },
        match: {
          symbolId: 'core:src/auth.ts:function:validate:10:0',
          filePath: 'core:src/auth.ts',
          matchKind: 'full-id',
        },
      })
      mockProvider.getSymbol.mockResolvedValue({
        id: 'core:src/auth.ts:function:validate:10:0',
        name: 'validate',
        kind: 'function',
        filePath: 'core:src/auth.ts',
        line: 10,
        character: 0,
      })
      mockProvider.analyzeImpact.mockResolvedValue({
        target: 'core:src/auth.ts:function:validate:10:0',
        directDependents: 1,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: ['core:src/auth.ts'],
        affectedSymbols: [],
        affectedSpecs: ['core:auth-spec', 'core:session-spec'],
        affectedProcesses: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'validate',
        '--format',
        'text',
      ])

      const stdout = getStdout()
      expect(stdout).toContain('2 specs')
      expect(stdout).toContain('Affected specs:')
      expect(stdout).toContain('core:auth-spec')
      expect(stdout).toContain('core:session-spec')
    })

    it('rejects invalid --category before provider access', async () => {
      const { getStderr } = setup()

      try {
        await makeImpactProgram().parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--file',
          'packages/core/src/model.ts',
          '--category',
          'fixtures',
        ])
      } catch {
        /* ExitSentinel */
      }

      expect(getStderr()).toContain(
        'invalid category "fixtures". Expected one of: source, test, ignored',
      )
      expect(process.exit).toHaveBeenCalledWith(1)
      expect(withProvider).not.toHaveBeenCalled()
    })

    it('passes comma-separated categories to provider', async () => {
      const { mockProvider } = setup()
      mockProvider.resolveFileSelector.mockResolvedValue([
        { canonicalPath: 'core:src/model.ts', workspace: 'core', kind: 'file' },
      ])
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/model.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        symbols: [],
        coveringSpecs: [],
        omittedCounts: { tests: 0, ignored: 1 },
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'core:src/model.ts',
        '--category',
        'source,test',
      ])

      expect(mockProvider.analyzeFileImpact).toHaveBeenCalledWith(
        'core:src/model.ts',
        'upstream',
        3,
        expect.objectContaining({ categories: ['source', 'test'] }),
      )
    })

    it('rejects invalid category within comma-separated list', async () => {
      const { getStderr } = setup()

      try {
        await makeImpactProgram().parseAsync([
          'node',
          'specd',
          'graph',
          'impact',
          '--file',
          'packages/core/src/model.ts',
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
      expect(withProvider).not.toHaveBeenCalled()
    })

    it('passes category flags (--include-tests, --include-ignored, --all, --category) to provider', async () => {
      const { mockProvider } = setup()
      mockProvider.resolveFileSelector.mockResolvedValue([
        { canonicalPath: 'core:src/model.ts', workspace: 'core', kind: 'file' },
      ])
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/model.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        symbols: [],
        coveringSpecs: [],
        omittedCounts: { tests: 1, ignored: 0 },
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'core:src/model.ts',
        '--include-tests',
      ])

      expect(mockProvider.analyzeFileImpact).toHaveBeenCalledWith(
        'core:src/model.ts',
        'upstream',
        3,
        expect.objectContaining({ includeTests: true }),
      )
    })

    it('renders omission notice in text mode when tests are excluded', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveFileSelector.mockResolvedValue([
        { canonicalPath: 'core:src/model.ts', workspace: 'core', kind: 'file' },
      ])
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/model.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        symbols: [],
        coveringSpecs: [],
        omittedCounts: { tests: 3, ignored: 1 },
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'core:src/model.ts',
        '--format',
        'text',
      ])

      const stdout = getStdout()
      expect(stdout).toContain(
        'ℹ Excluded from results: 3 test files, 1 ignored file. Use --include-tests, --include-ignored, or --all to view them.',
      )
    })

    it('includes omittedCounts in JSON mode', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveFileSelector.mockResolvedValue([
        { canonicalPath: 'core:src/model.ts', workspace: 'core', kind: 'file' },
      ])
      mockProvider.analyzeFileImpact.mockResolvedValue({
        target: 'core:src/model.ts',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        riskLevel: 'LOW',
        affectedFiles: [],
        affectedSymbols: [],
        symbols: [],
        coveringSpecs: [],
        omittedCounts: { tests: 2, ignored: 0 },
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--file',
        'core:src/model.ts',
        '--format',
        'json',
      ])

      const rendered = JSON.parse(getStdout())
      expect(rendered.omittedCounts).toEqual({ tests: 2, ignored: 0 })
    })

    it('outputs projectRelativePath and omits displayPath for symbol impact in JSON mode', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'resolved',
        kind: 'declaration',
        target: {
          kind: 'declaration',
          declaration: {
            symbolId: 'core:src/auth.ts:function:createKernel:10:0',
            location: { filePath: 'core:src/auth.ts', line: 1, column: 0 },
            kind: 'function',
            form: 'definition',
          },
          logicalSymbol: undefined,
          path: [],
        },
        match: {
          symbolId: 'core:src/auth.ts:function:createKernel:10:0',
          filePath: 'core:src/auth.ts',
          matchKind: 'full-id',
        },
      })
      mockProvider.getSymbol.mockResolvedValue({
        id: 'core:src/auth.ts:function:createKernel:10:0',
        name: 'createKernel',
        kind: 'function',
        filePath: 'core:src/auth.ts',
        projectRelativePath: 'packages/core/src/auth.ts',
        line: 10,
        character: 0,
      })
      mockProvider.analyzeImpact.mockResolvedValue({
        target: 'core:src/auth.ts:function:createKernel:10:0',
        directDependents: 2,
        indirectDependents: 1,
        transitiveDependents: 0,
        riskLevel: 'MEDIUM',
        affectedFiles: ['core:src/auth.ts'],
        affectedSymbols: [],
        affectedSpecs: [],
        affectedProcesses: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'createKernel',
        '--detailed',
        '--format',
        'json',
      ])

      const rendered = JSON.parse(getStdout())
      expect(rendered).toHaveProperty('symbol')
      expect(rendered).toHaveProperty('impact')
      expect(rendered.projectRelativePath).toBe('packages/core/src/auth.ts')
      expect(rendered).not.toHaveProperty('displayPath')
      expect(rendered.symbol).not.toHaveProperty('displayPath')
      expect(rendered.impact.affectedFiles).toEqual(['packages/core/src/auth.ts'])
    })

    it('renders logical impact with all declarations, semantic counts, and covering specs in text mode', async () => {
      const { mockProvider, getStdout } = setup()
      const mockLogicalSymbol = {
        id: 'core:kernel:createKernel',
        name: 'createKernel',
        kind: 'function',
        space: 'value',
        workspace: 'core',
        canonicalDeclarationId: 'core:src/kernel.ts:function:createKernel:10:0',
      }
      const mockTarget = {
        kind: 'logical-target',
        logicalSymbol: mockLogicalSymbol,
        declarations: [
          {
            symbolId: 'core:src/kernel.ts:function:createKernel:10:0',
            location: {
              filePath: 'core:src/kernel.ts',
              line: 10,
              column: 0,
              endLine: 20,
              endColumn: 1,
            },
            kind: 'function',
            form: 'definition',
            logicalId: 'core:kernel:createKernel',
          },
          {
            symbolId: 'core:src/kernel-sig.ts:function:createKernel:5:0',
            location: {
              filePath: 'core:src/kernel-sig.ts',
              line: 5,
              column: 0,
              endLine: 5,
              endColumn: 30,
            },
            kind: 'function',
            form: 'signature',
            logicalId: 'core:kernel:createKernel',
          },
        ],
        path: [],
      }

      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'exact',
        match: {
          symbolId: 'core:src/kernel.ts:function:createKernel:10:0',
          logicalId: 'core:kernel:createKernel',
        },
        target: mockTarget,
      })

      mockProvider.analyzeResolvedSymbolImpact = vi.fn().mockResolvedValue({
        target: 'core:kernel:createKernel',
        resolvedTarget: mockTarget,
        semanticAffectedTargets: [
          {
            kind: 'logical-target',
            logicalSymbol: {
              id: 'cli:cmd:runCommand',
              name: 'runCommand',
              kind: 'function',
              space: 'value',
              workspace: 'cli',
              canonicalDeclarationId: 'cli:src/cmd.ts:function:runCommand:1:0',
            },
            declarations: [
              {
                symbolId: 'cli:src/cmd.ts:function:runCommand:1:0',
                location: { filePath: 'cli:src/cmd.ts', line: 1, column: 0 },
                kind: 'function',
                form: 'definition',
              },
            ],
            depth: 1,
            evidence: [],
          },
        ],
        physicalEvidence: [
          {
            relationType: 'CALLS',
            sourceDeclarationId: 'cli:src/cmd.ts:function:runCommand:1:0',
            targetDeclarationId: 'core:src/kernel.ts:function:createKernel:10:0',
            sourceLocation: { filePath: 'cli:src/cmd.ts', line: 5, column: 2 },
            targetLocation: { filePath: 'core:src/kernel.ts', line: 10, column: 0 },
            depth: 1,
          },
        ],
        riskLevel: 'HIGH',
        directDependents: 1,
        indirectDependents: 0,
        transitiveDependents: 0,
        affectedFiles: ['cli:src/cmd.ts'],
        affectedSymbols: [],
        affectedSpecs: [],
        affectedProcesses: [],
        semanticCounts: {
          directLogicalTargets: 1,
          indirectLogicalTargets: 0,
          transitiveLogicalTargets: 0,
          physicalOnlyTargets: 0,
          physicalDeclarationOccurrences: 1,
        },
        coveringSpecs: [
          {
            specId: 'core:kernel',
            minDepth: 0,
            evidence: [{ kind: 'symbol', target: 'core:kernel:createKernel', depth: 0 }],
          },
        ],
        omittedCounts: { tests: 0, ignored: 0 },
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'createKernel',
        '--detailed',
      ])

      const stdout = getStdout()
      expect(stdout).toContain(
        'Impact analysis for logical symbol createKernel (core:kernel:createKernel)',
      )
      expect(stdout).toContain('Target kind:      logical impact')
      expect(stdout).toContain('Declarations:')
      expect(stdout).toContain('function packages/core/src/kernel.ts:10:0 [definition]')
      expect(stdout).toContain('function packages/core/src/kernel-sig.ts:5:0 [signature]')
      expect(stdout).toContain('Semantic counts:')
      expect(stdout).toContain('Logical targets:   1')
      expect(stdout).toContain('Physical decls:    1')
      expect(stdout).toContain('Covering specs:')
      expect(stdout).toContain('core:kernel')
    })

    it('preserves all SDK contracts in JSON output mode for logical symbol impact', async () => {
      const { mockProvider, getStdout } = setup()
      const mockLogicalSymbol = {
        id: 'core:kernel:createKernel',
        name: 'createKernel',
        kind: 'function',
        space: 'value',
        workspace: 'core',
        canonicalDeclarationId: 'core:src/kernel.ts:function:createKernel:10:0',
      }
      const mockTarget = {
        kind: 'logical-target',
        logicalSymbol: mockLogicalSymbol,
        declarations: [
          {
            symbolId: 'core:src/kernel.ts:function:createKernel:10:0',
            location: { filePath: 'core:src/kernel.ts', line: 10, column: 0 },
            kind: 'function',
            form: 'definition',
            logicalId: 'core:kernel:createKernel',
          },
        ],
        path: [],
      }

      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'exact',
        match: {
          symbolId: 'core:src/kernel.ts:function:createKernel:10:0',
          logicalId: 'core:kernel:createKernel',
        },
        target: mockTarget,
      })

      mockProvider.analyzeResolvedSymbolImpact = vi.fn().mockResolvedValue({
        target: 'core:kernel:createKernel',
        resolvedTarget: mockTarget,
        semanticAffectedTargets: [
          {
            kind: 'logical-target',
            logicalSymbol: { ...mockLogicalSymbol, id: 'core:command:run', name: 'run' },
            depth: 1,
            declarations: [
              {
                symbolId: 'core:src/command.ts:function:run:1:0',
                location: { filePath: 'core:src/command.ts', line: 1, column: 0 },
                kind: 'function',
                form: 'definition',
              },
            ],
            evidence: [
              {
                relationType: 'CALLS',
                sourceDeclarationId: 'core:src/command.ts:function:run:1:0',
                targetDeclarationId: 'core:src/kernel.ts:function:createKernel:10:0',
                sourceLocation: { filePath: 'core:src/command.ts', line: 2, column: 2 },
                targetLocation: { filePath: 'core:src/kernel.ts', line: 10, column: 0 },
                depth: 1,
              },
            ],
          },
        ],
        physicalEvidence: [
          {
            relationType: 'CALLS',
            sourceDeclarationId: 'core:src/command.ts:function:run:1:0',
            targetDeclarationId: 'core:src/kernel.ts:function:createKernel:10:0',
            sourceLocation: { filePath: 'core:src/command.ts', line: 2, column: 2 },
            targetLocation: { filePath: 'core:src/kernel.ts', line: 10, column: 0 },
            depth: 1,
          },
        ],
        riskLevel: 'LOW',
        directDependents: 0,
        indirectDependents: 0,
        transitiveDependents: 0,
        affectedFiles: [],
        affectedSymbols: [],
        affectedSpecs: [],
        affectedProcesses: [],
        semanticCounts: {
          directLogicalTargets: 0,
          indirectLogicalTargets: 0,
          transitiveLogicalTargets: 0,
          physicalOnlyTargets: 0,
          physicalDeclarationOccurrences: 1,
        },
        coveringSpecs: [],
        omittedCounts: { tests: 0, ignored: 0 },
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'createKernel',
        '--detailed',
        '--format',
        'json',
      ])

      const parsed = JSON.parse(getStdout())
      expect(parsed.targetKind).toBe('logical-target')
      expect(parsed.resolvedTarget).toBeDefined()
      expect(parsed.resolvedTarget.declarations[0].location.projectRelativePath).toBe(
        'packages/core/src/kernel.ts',
      )
      expect(parsed.logicalSymbol.id).toBe('core:kernel:createKernel')
      expect(parsed.declarations).toHaveLength(1)
      expect(parsed.declarations[0].projectRelativePath).toBe('packages/core/src/kernel.ts')
      expect(parsed.semanticCounts.physicalDeclarationOccurrences).toBe(1)
      // Nested affected-target evidence is projected like top-level evidence.
      expect(parsed.semanticAffectedTargets[0].declarations[0].projectRelativePath).toBe(
        'packages/core/src/command.ts',
      )
      expect(parsed.semanticAffectedTargets[0].evidence[0].sourceLocation.projectRelativePath).toBe(
        'packages/core/src/command.ts',
      )
      expect(parsed.symbol).toBeDefined()
      expect(parsed.impact).toBeDefined()
      expect(parsed.physicalEvidence[0].sourceLocation.projectRelativePath).toBe(
        'packages/core/src/command.ts',
      )
      expect(parsed.physicalEvidence[0].targetLocation.projectRelativePath).toBe(
        'packages/core/src/kernel.ts',
      )
      expect(mockProvider.getSymbol).not.toHaveBeenCalled()

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'createKernel',
        '--detailed',
        '--format',
        'toon',
      ])

      const toon = getStdout()
      expect(toon).toContain('resolvedTarget')
      expect(toon).toContain('packages/core/src/kernel.ts')
      expect(toon).toContain('packages/core/src/command.ts')
      expect(mockProvider.getSymbol).not.toHaveBeenCalled()
    })

    it('collapses depth>=2 transitives to top 5 with workspace summary and uncollapses with --all-files', async () => {
      const { mockProvider, getStdout } = setup()
      const sym = {
        id: 'core:src/auth.ts:function:validate:10:0',
        name: 'validate',
        kind: 'function',
        filePath: 'core:src/auth.ts',
        line: 10,
        column: 0,
      }
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'resolved',
        kind: 'declaration',
        target: {
          kind: 'declaration',
          declaration: {
            symbolId: sym.id,
            location: { filePath: 'core:src/auth.ts', line: 10, column: 0 },
            kind: 'function',
            form: 'definition',
          },
          logicalSymbol: undefined,
          path: [],
        },
        match: { symbolId: sym.id, filePath: 'core:src/auth.ts', matchKind: 'qualified' },
      })
      const transitiveSymbols = Array.from({ length: 8 }, (_, idx) => ({
        id: `cli:src/cmd-${String(idx)}.ts:function:run${String(idx)}:${String(10 + idx)}:0`,
        name: `run${String(idx)}`,
        filePath: `cli:src/cmd-${String(idx)}.ts`,
        line: 10 + idx,
        depth: 2,
      }))
      mockProvider.analyzeImpact.mockResolvedValue({
        target: sym.id,
        directDependents: 1,
        indirectDependents: 8,
        transitiveDependents: 0,
        riskLevel: 'HIGH',
        affectedFiles: ['core:src/login.ts', ...transitiveSymbols.map((s) => s.filePath)],
        affectedSymbols: [
          {
            id: 'core:src/login.ts:function:login:5:0',
            name: 'login',
            filePath: 'core:src/login.ts',
            line: 5,
            depth: 1,
          },
          ...transitiveSymbols,
        ],
        affectedSpecs: ['core:auth'],
        affectedProcesses: [],
      })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'validate',
        '--depth',
        '2',
        '--format',
        'json',
      ])
      const compact = JSON.parse(getStdout()) as {
        readonly status: string
        readonly directCallers: readonly unknown[]
        readonly transitiveFiles: readonly unknown[]
        readonly transitiveByWorkspace: Record<string, number>
        readonly omitted: { readonly transitiveFiles: number; readonly expandCommand: string }
      }
      expect(compact.status).toBe('resolved')
      expect(compact.directCallers).toHaveLength(1)
      expect(compact.transitiveFiles).toHaveLength(5)
      expect(compact.omitted.transitiveFiles).toBe(3)
      expect(compact.omitted.expandCommand).toContain('--all-files')
      expect(compact.transitiveByWorkspace).toEqual({ cli: 3 })

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'validate',
        '--depth',
        '2',
        '--all-files',
        '--format',
        'json',
      ])
      const expanded = JSON.parse(getStdout().trim().split('\n').at(-1)!) as {
        readonly transitiveFiles: readonly unknown[]
        readonly omitted?: Record<string, unknown>
      }
      expect(expanded.transitiveFiles).toHaveLength(8)
      expect(expanded.omitted?.transitiveFiles).toBeUndefined()
    })

    it('emits structured ambiguous JSON and TOON with directionApplied false and exact selectors', async () => {
      const { mockProvider, getStdout } = setup()
      const symbols = [
        {
          id: 'core:src/a.ts:function:run:1:0',
          name: 'run',
          kind: 'function',
          filePath: 'core:src/a.ts',
          projectRelativePath: 'packages/core/src/a.ts',
          line: 1,
          column: 0,
        },
        {
          id: 'cli:src/b.ts:function:run:2:0',
          name: 'run',
          kind: 'function',
          filePath: 'cli:src/b.ts',
          projectRelativePath: 'packages/cli/src/b.ts',
          line: 2,
          column: 0,
        },
      ]
      mockProvider.resolveSymbolSelector.mockResolvedValue({
        status: 'ambiguous',
        candidates: symbols.map((s) => ({
          symbolId: s.id,
          filePath: s.filePath,
          matchKind: 'name',
        })),
        totalCandidates: 2,
      })
      mockProvider.getSymbolsByIds.mockResolvedValue(symbols)

      await makeImpactProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'impact',
        '--symbol',
        'run',
        '--direction',
        'dependents',
        '--format',
        'json',
      ])
      const parsed = JSON.parse(getStdout()) as {
        readonly status: string
        readonly directionApplied: boolean
        readonly candidates: ReadonlyArray<{ readonly selector: string; readonly command: string }>
      }
      expect(parsed.status).toBe('ambiguous')
      expect(parsed.directionApplied).toBe(false)
      expect(parsed.candidates.map((c) => c.selector)).toEqual([
        'packages/core/src/a.ts:function:run',
        'packages/cli/src/b.ts:function:run',
      ])
      expect(parsed.candidates[0]!.command).toContain('--direction dependents')
    })
  })
})
