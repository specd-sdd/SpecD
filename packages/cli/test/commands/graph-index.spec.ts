import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@specd/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@specd/sdk')>()),
  runIsolatedGraphIndex: vi.fn(),
}))

import { runIsolatedGraphIndex, GraphIndexWorkerExitError } from '@specd/sdk'
import { registerGraphIndex } from '../../src/commands/graph/index-graph.js'
import * as resolveContext from '../../src/commands/graph/resolve-graph-cli-context.js'
import {
  captureStderr,
  captureStdout,
  ExitSentinel,
  makeMockConfig,
  makeProgram,
  mockProcessExit,
} from './helpers.js'

const emptyImportDiagnostics = {
  total: 0,
  byReason: {},
  samples: [],
  externalPackageImports: 0,
  adaptersWithoutPackageResolution: [],
}

const result = {
  filesIndexed: 10,
  filesDiscovered: 12,
  documentsIndexed: 3,
  filesRemoved: 1,
  filesSkipped: 2,
  filesSkippedForSize: 0,
  largestSkippedForSize: [],
  sizeExemptAnalysed: [],
  workspaceOverlaps: [],
  workspaceOverlapCount: 0,
  specsDiscovered: 3,
  specsIndexed: 3,
  errors: [{ filePath: 'bad.ts', message: 'parse error' }],
  diagnostics: [],
  duration: 1234,
  vcsRef: 'abc1234',
  graphFingerprint: 'fp-test',
  workspaces: [],
  fullRebuild: false,
  fullRebuildReason: null,
  phaseMetrics: {
    importResolution: { count: 0, durationMs: 0 },
    dependencyFacts: { count: 0, durationMs: 0 },
    adapterRelations: { count: 0, durationMs: 0 },
    reexports: { count: 0, durationMs: 0 },
    hierarchyOverrides: { count: 0, durationMs: 0 },
    persistence: { count: 0, durationMs: 0 },
    searchIndexRebuild: { count: 0, durationMs: 0 },
    specCoverageResolution: { count: 2, durationMs: 120, totalReferences: 4, uniqueReferences: 2 },
  },
  coverage: {
    total: 12,
    byStatus: { indexed: 10, excluded: 0, unsupported: 2, 'parse-failed': 0, partial: 0 },
    reasons: ['no-language-adapter'],
  },
  coverageDiagnostics: [
    {
      specId: 'code-graph:indexer',
      filePath: 'code-graph:src/index.ts',
      symbolName: 'missingSymbol',
      reason: 'SYMBOL_NOT_FOUND',
    },
  ],
  logicalDiagnostics: [],
  importDiagnostics: emptyImportDiagnostics,
}

function makeIndexProgram() {
  const program = makeProgram()
  registerGraphIndex(program.command('graph'))
  return program
}

async function run(program: ReturnType<typeof makeIndexProgram>, ...args: string[]) {
  try {
    await program.parseAsync(['node', 'specd', 'graph', 'index', ...args])
  } catch (error) {
    if (!(error instanceof ExitSentinel)) throw error
  }
}

function setup(mode: 'configured' | 'bootstrap' = 'configured') {
  const config = makeMockConfig()
  vi.spyOn(resolveContext, 'resolveGraphCliContext').mockResolvedValue({
    mode,
    config,
    configFilePath: mode === 'configured' ? '/project/specd.yaml' : null,
    kernel: null,
    projectRoot: '/project',
    vcsRoot: '/project',
  })
  vi.mocked(runIsolatedGraphIndex).mockResolvedValue(result)
  mockProcessExit()
  return config
}

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('graph index', () => {
  it('delegates explicit config as a forced descriptor', async () => {
    const config = setup()
    await run(
      makeIndexProgram(),
      '--config',
      '/project/specd.yaml',
      '--force',
      '--exclude-path',
      '{a,b}/**',
    )
    expect(runIsolatedGraphIndex).toHaveBeenCalledTimes(1)
    expect(runIsolatedGraphIndex).toHaveBeenCalledWith(
      expect.objectContaining({
        storageRoot: config.configPath,
        taskModule: expect.any(URL),
        taskInput: {
          context: { mode: 'forced', configPath: '/project/specd.yaml' },
          index: { force: true, excludePaths: ['{a,b}/**'] },
        },
        onProgress: expect.any(Function),
      }),
    )
    expect(
      (vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].taskModule as URL).pathname,
    ).toContain('graph-index-task.js')
  })

  it('replays automatic discovery from the parent start directory', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/project/packages/app')
    const config = setup()
    await run(makeIndexProgram())
    expect(runIsolatedGraphIndex).toHaveBeenCalledTimes(1)
    expect(runIsolatedGraphIndex).toHaveBeenCalledWith(
      expect.objectContaining({
        storageRoot: config.configPath,
        taskInput: {
          context: { mode: 'discovered', startDir: '/project/packages/app' },
          index: { force: false },
        },
      }),
    )
  })

  it('uses an exact bootstrap descriptor and only supplies progress for text output', async () => {
    setup('bootstrap')
    await run(makeIndexProgram(), '--path', '/tmp/repo', '--format', 'json')
    expect(runIsolatedGraphIndex).toHaveBeenCalledWith(
      expect.objectContaining({
        taskInput: {
          context: { mode: 'bootstrap', projectRoot: '/project', vcsRoot: '/project' },
          index: { force: false },
        },
      }),
    )
    expect(vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onProgress).toBeUndefined()
  })

  it('renders text progress and preserves the successful per-file-error result', async () => {
    setup()
    const stdout = captureStdout()
    await run(makeIndexProgram())
    const onProgress = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onProgress
    onProgress?.({ percent: 12.5, phase: 'symbols' })
    expect(stdout()).toContain('Indexed 10 file(s) in 1234ms')
    expect(stdout()).toContain('bad.ts: parse error')
    expect(stdout()).toContain('coverage:   12 input(s)')
    expect(stdout()).toContain(
      'code-graph:indexer: code-graph:src/index.ts#missingSymbol (SYMBOL_NOT_FOUND)',
    )
    expect(stdout()).toContain('Indexing: 13% symbols')
    expect(stdout()).toContain('specCoverageResolution: 4 references, 2 unique, 120ms')
    // A successful run ends the process explicitly with code 0 (it must not rely on an empty event loop)
    expect(process.exit).toHaveBeenCalledWith(0)
  })

  it('keeps validation failures local and maps worker errors to code 3', async () => {
    setup()
    await run(makeIndexProgram(), '--config', 'a', '--path', 'b')
    expect(runIsolatedGraphIndex).not.toHaveBeenCalled()
    expect(process.exit).toHaveBeenCalledWith(1)

    vi.restoreAllMocks()
    setup()
    vi.mocked(runIsolatedGraphIndex).mockRejectedValueOnce(new Error('GRAPH_INDEX_WORKER_PROTOCOL'))
    await run(makeIndexProgram())
    expect(process.exit).toHaveBeenCalledWith(3)
  })

  it('maps discovered replay failure to code 3 without changing its descriptor', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/project/packages/app')
    setup()
    vi.mocked(runIsolatedGraphIndex).mockRejectedValueOnce(new Error('config disappeared'))
    await run(makeIndexProgram())
    expect(runIsolatedGraphIndex).toHaveBeenCalledWith(
      expect.objectContaining({
        taskInput: {
          context: { mode: 'discovered', startDir: '/project/packages/app' },
          index: { force: false },
        },
      }),
    )
    expect(process.exit).toHaveBeenCalledWith(3)
  })

  it('contains no CLI-owned isolation bypass or direct Code Graph dependency', () => {
    const source = readFileSync(
      new URL('../../src/commands/graph/index-graph.ts', import.meta.url),
      'utf8',
    )
    const packageJson = readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
    expect(source).not.toMatch(
      /child_process|SPECD_GRAPH_INDEX_(?:WORKER|NO_WORKER|LOCK_HELD)|acquireGraphIndexLock/,
    )
    expect(packageJson).not.toContain('"@specd/code-graph"')
  })

  it('renders size-skip section with count, limit, files, YAML snippet and memory note in text mode', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      filesSkippedForSize: 2,
      largestSkippedForSize: [
        {
          filePath: '/project/src/huge.ts',
          projectRelativePath: 'src/huge.ts',
          sizeBytes: 524288,
          limitBytes: 262144,
        },
        {
          filePath: '/project/src/large.ts',
          projectRelativePath: 'src/large.ts',
          sizeBytes: 300000,
          limitBytes: 262144,
        },
      ],
      sizeExemptAnalysed: [],
      workspaceOverlaps: [],
      workspaceOverlapCount: 0,
    })
    const stdout = captureStdout()
    await run(makeIndexProgram())

    const output = stdout()
    expect(output).toContain(
      'size limit: 2 file(s) skipped (larger than graph.maxFileBytes, 262144 bytes)',
    )
    expect(output).toContain('src/huge.ts   512 KB')
    expect(output).toContain('src/large.ts   293 KB')
    expect(output).toContain('to index them anyway, add to specd.yaml:')
    expect(output).toContain('largeFilePaths:')
    expect(output).toContain('- src/huge.ts')
    expect(output).toContain('- src/large.ts')
    expect(output).toContain('or raise graph.maxFileBytes (0 disables the limit).')
    expect(output).toContain(
      'large files cost roughly 3 KB of memory per source byte while they are analysed.',
    )
  })

  it('caps skipped files listing at 10 and prints ... and N more', async () => {
    setup()
    const skippedList = Array.from({ length: 12 }, (_, i) => ({
      filePath: `/project/src/file-${i}.ts`,
      projectRelativePath: `src/file-${i}.ts`,
      sizeBytes: 300000 + i * 1000,
      limitBytes: 262144,
    }))
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      filesSkippedForSize: 12,
      largestSkippedForSize: skippedList,
      sizeExemptAnalysed: [],
      workspaceOverlaps: [],
      workspaceOverlapCount: 0,
    })
    const stdout = captureStdout()
    await run(makeIndexProgram())

    const output = stdout()
    expect(output).toContain('size limit: 12 file(s) skipped')
    expect(output).toContain('src/file-0.ts')
    expect(output).toContain('src/file-9.ts')
    expect(output).toContain('... and 2 more')
  })

  it('accumulates repeated --exclude-path flags into the global layer', async () => {
    setup()
    await run(makeIndexProgram(), '--exclude-path', 'app/tmp/', '--exclude-path', 'app/cache/')
    expect(runIsolatedGraphIndex).toHaveBeenCalledWith(
      expect.objectContaining({
        taskInput: expect.objectContaining({
          index: expect.objectContaining({ excludePaths: ['app/tmp/', 'app/cache/'] }),
        }),
      }),
    )
  })

  it('accepts the listed --exclude-path form', async () => {
    setup()
    await run(makeIndexProgram(), '--exclude-path', 'a', 'b')
    expect(runIsolatedGraphIndex).toHaveBeenCalledWith(
      expect.objectContaining({
        taskInput: expect.objectContaining({
          index: expect.objectContaining({ excludePaths: ['a', 'b'] }),
        }),
      }),
    )
  })

  it('keeps a brace glob as a single --exclude-path pattern', async () => {
    setup()
    await run(makeIndexProgram(), '--exclude-path', '{a,b}/**')
    expect(runIsolatedGraphIndex).toHaveBeenCalledWith(
      expect.objectContaining({
        taskInput: expect.objectContaining({
          index: expect.objectContaining({ excludePaths: ['{a,b}/**'] }),
        }),
      }),
    )
  })

  it('renders the workspace overlap warning for three overlaps', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      workspaceOverlapCount: 3,
      workspaceOverlaps: ['a.ts', 'b.ts', 'c.ts'].map((name) => ({
        projectRelativePath: `app/${name}`,
        workspaces: ['backend', 'backoffice'],
      })),
    })
    const stdout = captureStdout()
    await run(makeIndexProgram())

    const output = stdout()
    expect(output).toContain('workspace overlap: 3 file(s) are indexed by more than one workspace')
    expect(output).toContain('app/a.ts — backend, backoffice')
    expect(output).toContain('app/c.ts — backend, backoffice')
    expect(output).toContain('specd graph why <path>')
    expect(output).toContain('graph.excludePaths')
  })

  it('lists ten overlaps and counts the rest', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      workspaceOverlapCount: 14,
      workspaceOverlaps: Array.from({ length: 14 }, (_, i) => ({
        projectRelativePath: `app/f${String(i).padStart(2, '0')}.ts`,
        workspaces: ['backend', 'backoffice'],
      })),
    })
    const stdout = captureStdout()
    await run(makeIndexProgram())

    const output = stdout()
    expect(output).toContain('app/f09.ts')
    expect(output).not.toContain('app/f10.ts')
    expect(output).toContain('... and 4 more')
  })

  it('prints no overlap section when there are none', async () => {
    setup()
    const stdout = captureStdout()
    await run(makeIndexProgram())
    expect(stdout()).not.toContain('workspace overlap')
  })

  it('carries the overlap diagnostics in json and toon output', async () => {
    setup()
    const overlapResult = {
      ...result,
      workspaceOverlapCount: 1,
      workspaceOverlaps: [
        { projectRelativePath: 'app/a.ts', workspaces: ['backend', 'backoffice'] },
      ],
    }
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce(overlapResult)
    const json = captureStdout()
    await run(makeIndexProgram(), '--format', 'json')
    expect(JSON.parse(json())).toMatchObject({
      workspaceOverlapCount: 1,
      workspaceOverlaps: [
        { projectRelativePath: 'app/a.ts', workspaces: ['backend', 'backoffice'] },
      ],
    })
  })

  it('renders separate exempt list when sizeExemptAnalysed is present', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      filesSkippedForSize: 0,
      largestSkippedForSize: [],
      sizeExemptAnalysed: [
        {
          filePath: '/project/src/exempt.ts',
          projectRelativePath: 'src/exempt.ts',
          sizeBytes: 1572864,
        },
      ],
    })
    const stdout = captureStdout()
    await run(makeIndexProgram())

    const output = stdout()
    expect(output).toContain('size-exempt files analysed:')
    expect(output).toContain('src/exempt.ts   1.5 MB')
  })

  it('leaves text output unchanged when filesSkippedForSize is 0 and sizeExemptAnalysed is empty', async () => {
    setup()
    const stdout = captureStdout()
    await run(makeIndexProgram())

    const output = stdout()
    expect(output).not.toContain('size limit:')
    expect(output).not.toContain('size-exempt files analysed:')
    expect(output).not.toContain('largeFilePaths:')
  })

  it('prints resolution diagnostics as warnings and keeps exit code 0', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      errors: [],
      diagnostics: [
        { filePath: 'backend:<manifest>', message: 'Package identity collision: "a/b"' },
        { filePath: 'cake:<manifest>', message: 'Package identity collision: "a/b"' },
      ],
    })
    const stdout = captureStdout()
    await run(makeIndexProgram())

    const output = stdout()
    expect(output).toContain('finished with 2 diagnostic(s):')
    expect(output).toContain('warning: backend:<manifest>: Package identity collision: "a/b"')
    expect(output).toContain('errors:     0')
    expect(process.exit).toHaveBeenCalledWith(0)
  })

  it('omits the diagnostics section when there are none', async () => {
    setup()
    const stdout = captureStdout()
    await run(makeIndexProgram())

    expect(stdout()).not.toContain('diagnostic(s)')
  })

  it('exposes diagnostics next to errors in json mode', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      diagnostics: [{ filePath: 'backend:<manifest>', message: 'collision' }],
    })
    const stdout = captureStdout()
    await run(makeIndexProgram(), '--format', 'json')

    const json = JSON.parse(stdout())
    expect(json.diagnostics).toEqual([{ filePath: 'backend:<manifest>', message: 'collision' }])
    expect(json.errors).toHaveLength(1)
  })

  it('includes size-skip fields in structured JSON format without hints', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      filesSkippedForSize: 1,
      largestSkippedForSize: [
        {
          filePath: '/project/src/big.ts',
          projectRelativePath: 'src/big.ts',
          sizeBytes: 400000,
          limitBytes: 262144,
        },
      ],
      sizeExemptAnalysed: [],
      workspaceOverlaps: [],
      workspaceOverlapCount: 0,
    })
    const stdout = captureStdout()
    await run(makeIndexProgram(), '--format', 'json')

    const json = JSON.parse(stdout())
    expect(json.filesSkippedForSize).toBe(1)
    expect(json.largestSkippedForSize).toHaveLength(1)
    expect(json.sizeExemptAnalysed).toHaveLength(0)
    expect(stdout()).not.toContain('to index them anyway')
  })

  it('prints warning on stderr for resource-disposal-failed progress in text mode', async () => {
    setup()
    const stderr = captureStderr()
    await run(makeIndexProgram())

    const onProgress = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onProgress
    onProgress?.({
      event: {
        kind: 'resource-disposal-failed',
        filePath: '/project/bad.ts',
        message: 'Disposal failed',
      },
    })

    expect(stderr()).toContain(
      'warning: could not release a parser resource while processing /project/bad.ts: Disposal failed',
    )
  })

  it('prints worker-silent warning blaming the file during file processing', async () => {
    setup()
    const stderr = captureStderr()
    await run(makeIndexProgram())

    const onProgress = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onProgress
    const onEvent = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onEvent
    onProgress?.({ percent: 40, phase: 'Analyzing files — slow.ts' })
    onEvent?.({
      kind: 'worker-silent',
      item: 'slow.ts',
      silentForMs: 15000,
    })

    expect(stderr()).toContain(
      'warning: no progress for 15s while processing slow.ts. If that file is not needed, add it to graph.excludePaths or lower graph.maxFileBytes.',
    )
  })

  it('prints worker-silent warning naming the phase outside file processing', async () => {
    setup()
    const stderr = captureStderr()
    await run(makeIndexProgram())

    const onProgress = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onProgress
    const onEvent = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onEvent
    onProgress?.({ percent: 85, phase: 'Indexing specs' })
    onEvent?.({
      kind: 'worker-silent',
      item: 'slow.ts',
      silentForMs: 12000,
    })

    const errText = stderr()
    expect(errText).toContain('warning: no progress for 12s during Indexing specs.')
    expect(errText).not.toContain('while processing slow.ts')
    expect(errText).not.toContain('graph.excludePaths')
    expect(errText).not.toContain('graph.maxFileBytes')
  })

  it('attributes coverage silence to coverage instead of the prior file', async () => {
    setup()
    const stderr = captureStderr()
    const stdout = captureStdout()
    await run(makeIndexProgram())
    const onProgress = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onProgress
    const onEvent = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onEvent
    onProgress?.({ percent: 80, phase: 'Resolving imports — prior.ts' })
    onProgress?.({ percent: 83, phase: 'Resolving spec coverage — 1/2 references' })
    onEvent?.({ kind: 'worker-silent', item: 'prior.ts', silentForMs: 12000 })

    expect(stdout()).toContain('Indexing: 83% Resolving spec coverage — 1/2 references')
    expect(stderr()).toContain('during Resolving spec coverage — 1/2 references')
    expect(stderr()).not.toContain('while processing prior.ts')
    expect(stderr()).not.toContain('graph.excludePaths')
    expect(stderr()).not.toContain('graph.maxFileBytes')
  })

  it.each(['json', 'toon'])(
    'exposes coverage metrics without progress in %s mode',
    async (format) => {
      setup()
      const stdout = captureStdout()
      await run(makeIndexProgram(), '--format', format)
      expect(vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onProgress).toBeUndefined()
      expect(stdout()).toContain('specCoverageResolution')
      expect(stdout()).toContain('totalReferences')
      expect(stdout()).toContain('uniqueReferences')
      expect(stdout()).not.toContain('Indexing:')
      expect(stdout()).not.toContain('references, 2 unique')
    },
  )

  it('prints duration-only worker-silent warning when no progress phase is known', async () => {
    setup()
    const stderr = captureStderr()
    await run(makeIndexProgram())

    const onEvent = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onEvent
    onEvent?.({
      kind: 'worker-silent',
      item: 'slow.ts',
      silentForMs: 10000,
    })

    const errText = stderr()
    expect(errText).toContain('warning: no progress for 10s.')
    expect(errText).not.toContain('while processing')
    expect(errText).not.toContain('graph.excludePaths')
  })

  it('prints duration-only worker-silent warning when file phase has null item', async () => {
    setup()
    const stderr = captureStderr()
    await run(makeIndexProgram())

    const onProgress = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onProgress
    const onEvent = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0].onEvent
    onProgress?.({ percent: 40, phase: 'Analyzing files' })
    onEvent?.({
      kind: 'worker-silent',
      item: null,
      silentForMs: 8000,
    })

    const errText = stderr()
    expect(errText).toContain('warning: no progress for 8s.')
    expect(errText).not.toContain('while processing')
    expect(errText).not.toContain('graph.excludePaths')
    expect(errText).not.toContain('graph.maxFileBytes')
  })

  it('does not register silence handlers in json mode', async () => {
    setup()
    const stderr = captureStderr()
    await run(makeIndexProgram(), '--format', 'json')

    const call = vi.mocked(runIsolatedGraphIndex).mock.calls[0]?.[0]
    expect(call?.onEvent).toBeUndefined()
    expect(call?.onProgress).toBeUndefined()
    expect(stderr()).not.toContain('warning: no progress')
  })

  it('appends import diagnostics summary in text mode', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      importDiagnostics: {
        total: 2,
        byReason: { 'ambiguous-package': 1, 'not-exported': 1 },
        samples: [
          {
            filePath: 'cli:src/a.ts',
            specifier: '@acme/pkg',
            exportedName: 'Thing',
            reason: 'ambiguous-package',
          },
          {
            filePath: 'cli:src/b.ts',
            specifier: '@acme/other',
            reason: 'not-exported',
          },
        ],
        externalPackageImports: 5,
        adaptersWithoutPackageResolution: ['go'],
      },
    })
    const stdout = captureStdout()
    await run(makeIndexProgram())

    const text = stdout()
    expect(text).toContain('import diagnostics: 2 unresolved import failure(s)')
    expect(text).toContain('ambiguous-package: 1')
    expect(text).toContain('cli:src/a.ts imports "@acme/pkg" (Thing) [ambiguous-package]')
    expect(text).toContain('external packages: 5 (not counted as failures)')
    expect(text).toContain('adapters without package resolution: go')
    expect(text).toContain('note: incremental runs count only files reprocessed in this run')
    const reasonIdx = text.indexOf('by reason:')
    const samplesIdx = text.indexOf('samples:')
    const externalIdx = text.indexOf('external packages:')
    const noteIdx = text.indexOf('note: incremental runs')
    expect(reasonIdx).toBeGreaterThan(-1)
    expect(samplesIdx).toBeGreaterThan(reasonIdx)
    expect(externalIdx).toBeGreaterThan(samplesIdx)
    expect(noteIdx).toBeGreaterThan(externalIdx)
    expect(process.exit).toHaveBeenCalledWith(0)
  })

  it('omits import diagnostics section when empty', async () => {
    setup()
    const stdout = captureStdout()
    await run(makeIndexProgram())

    expect(stdout()).not.toContain('import diagnostics:')
  })

  it('renders informational-only import diagnostics when total is zero', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      importDiagnostics: {
        total: 0,
        byReason: {},
        samples: [],
        externalPackageImports: 4,
        adaptersWithoutPackageResolution: [],
      },
    })
    const stdout = captureStdout()
    await run(makeIndexProgram())

    const text = stdout()
    expect(text).toContain('import diagnostics: 0 unresolved import failure(s)')
    expect(text).toContain('external packages: 4 (not counted as failures)')
  })

  it('exposes full importDiagnostics object in json mode', async () => {
    setup()
    const importDiagnostics = {
      total: 1,
      byReason: { 'no-entry-surface': 1 },
      samples: [
        {
          filePath: 'cli:src/c.ts',
          specifier: '@acme/missing-entry',
          reason: 'no-entry-surface' as const,
        },
      ],
      externalPackageImports: 3,
      adaptersWithoutPackageResolution: [] as string[],
    }
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      importDiagnostics,
    })
    const stdout = captureStdout()
    await run(makeIndexProgram(), '--format', 'json')

    const json = JSON.parse(stdout()) as { importDiagnostics: typeof importDiagnostics }
    expect(json.importDiagnostics).toEqual(importDiagnostics)
    expect(stdout()).not.toContain('import diagnostics:')
  })

  it('lists importDiagnostics in the Commander after-help schema', () => {
    const program = makeIndexProgram()
    const indexCmd = program.commands
      .find((cmd) => cmd.name() === 'graph')
      ?.commands.find((cmd) => cmd.name() === 'index')
    let help = ''
    indexCmd?.configureOutput({ writeOut: (text) => (help += text) })
    indexCmd?.outputHelp()

    expect(help).toContain('importDiagnostics')
  })

  it('documents phase-aware silence, coverage telemetry, and import diagnostics in CLI docs', () => {
    const reference = readFileSync(
      fileURLToPath(new URL('../../../../docs/cli/cli-reference.md', import.meta.url)),
      'utf8',
    )
    const graphDoc = readFileSync(
      fileURLToPath(new URL('../../../../docs/cli/graph.md', import.meta.url)),
      'utf8',
    )
    for (const doc of [reference, graphDoc]) {
      expect(doc).toContain('import diagnostics')
      expect(doc).toContain('Indexing specs')
      expect(doc).toContain('Analyzing files')
      expect(doc).toContain('importDiagnostics')
      expect(doc).toContain('Resolving spec coverage')
      expect(doc).toContain('specCoverageResolution')
    }
  })

  it('renders worker failure diagnostics with exit code 3 in text mode', async () => {
    setup()
    const workerError = new GraphIndexWorkerExitError('Worker crashed')
    workerError.withDiagnostics({
      cause: 'resource-limit',
      lastActivity: { item: 'giant.ts', agoMs: 500 },
      stdoutTail: 'Processing giant.ts\n',
      stderrTail: 'FATAL ERROR: JavaScript heap out of memory\n',
    })
    vi.mocked(runIsolatedGraphIndex).mockRejectedValueOnce(workerError)
    const stderr = captureStderr()

    await run(makeIndexProgram())

    expect(process.exit).toHaveBeenCalledWith(3)
    const errText = stderr()
    expect(errText).toContain('Worker crashed')
    expect(errText).toContain('cause: resource-limit')
    expect(errText).toContain('last file: giant.ts')
    expect(errText).toContain('JavaScript heap out of memory')
  })

  it('carries the failure cause and tails as structured data in json mode, without detail lines', async () => {
    setup()
    const workerError = new GraphIndexWorkerExitError('Worker crashed')
    workerError.withDiagnostics({
      cause: 'native-crash',
      lastActivity: { item: 'giant.ts', agoMs: 500 },
      stdoutTail: 'Processing giant.ts\n',
      stderrTail: 'segmentation fault\n',
    })
    vi.mocked(runIsolatedGraphIndex).mockRejectedValueOnce(workerError)
    const stdout = captureStdout()
    const stderr = captureStderr()

    await run(makeIndexProgram(), '--format', 'json')

    expect(process.exit).toHaveBeenCalledWith(3)
    const payload = JSON.parse(stdout()) as {
      result: string
      metadata: { cause: string; lastActivity: { item: string }; stderrTail: string }
    }
    expect(payload.result).toBe('error')
    expect(payload.metadata.cause).toBe('native-crash')
    expect(payload.metadata.lastActivity.item).toBe('giant.ts')
    expect(payload.metadata.stderrTail).toContain('segmentation fault')
    expect(stderr()).not.toContain('last file:')
  })

  it('carries the failure cause as structured data in toon mode', async () => {
    setup()
    const workerError = new GraphIndexWorkerExitError('Worker crashed')
    workerError.withDiagnostics({
      cause: 'exited',
      lastActivity: null,
      stdoutTail: '',
      stderrTail: '',
    })
    vi.mocked(runIsolatedGraphIndex).mockRejectedValueOnce(workerError)
    const stdout = captureStdout()

    await run(makeIndexProgram(), '--format', 'toon')

    expect(process.exit).toHaveBeenCalledWith(3)
    expect(stdout()).toContain('cause')
    expect(stdout()).toContain('exited')
  })

  it('exposes the size-skip fields in toon mode without hint text', async () => {
    setup()
    vi.mocked(runIsolatedGraphIndex).mockResolvedValueOnce({
      ...result,
      filesSkippedForSize: 1,
      largestSkippedForSize: [
        {
          filePath: '/project/src/big.ts',
          projectRelativePath: 'src/big.ts',
          sizeBytes: 400000,
          limitBytes: 262144,
        },
      ],
      sizeExemptAnalysed: [],
      workspaceOverlaps: [],
      workspaceOverlapCount: 0,
    })
    const stdout = captureStdout()

    await run(makeIndexProgram(), '--format', 'toon')

    expect(stdout()).toContain('filesSkippedForSize')
    expect(stdout()).toContain('src/big.ts')
    expect(stdout()).not.toContain('to index them anyway')
  })

  it('never writes to the project configuration file', () => {
    // The command only reads configuration; it must not import any file-writing primitive
    const source = readFileSync(
      fileURLToPath(new URL('../../src/commands/graph/index-graph.ts', import.meta.url)),
      'utf-8',
    )
    expect(source).not.toMatch(/writeFile|appendFile|createWriteStream|copyFile|rename\(/)
  })
})
