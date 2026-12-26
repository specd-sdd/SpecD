import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  captureStderr,
  captureStdout,
  ExitSentinel,
  makeMockConfig,
  makeMockKernel,
  makeProgram,
  mockProcessExit,
} from './helpers.js'
import { handleError } from '../../src/handle-error.js'

vi.mock('../../src/commands/graph/resolve-graph-cli-context.js', () => ({
  resolveGraphCliContext: vi.fn(),
}))

vi.mock('../../src/commands/graph/with-provider.js', () => ({
  withProvider: vi.fn(),
}))

import { resolveGraphCliContext } from '../../src/commands/graph/resolve-graph-cli-context.js'
import { withProvider } from '../../src/commands/graph/with-provider.js'
import { registerGraphSearch } from '../../src/commands/graph/search.js'

const EMPTY_RESULT = { symbols: [], files: [], specs: [], documents: [] } as const

function makeReferenceSymbolResult() {
  const binding = {
    id: 'binding-id',
    workspace: 'core',
    surface: 'core:src/index.ts',
    exportedName: 'Change',
    space: 'value',
    targetLogicalId: 'typescript:value:core:src/change.ts:Change',
    provenance: 'named-re-export',
    confidence: 'exact',
    evidence: 'export { Change }',
  }
  return {
    logicalTarget: {
      id: 'typescript:value:core:src/change.ts:Change',
      workspace: 'core',
      surface: 'core:src/change.ts',
      space: 'value',
      name: 'Change',
      ownerId: null,
      memberSemantics: null,
      kind: 'class',
    },
    declarations: [
      {
        logicalSymbolId: 'typescript:value:core:src/change.ts:Change',
        declaration: {
          logicalId: 'typescript:value:core:src/change.ts:Change',
          symbolId: 'core:src/change.ts:class:Change:4:0',
          location: {
            filePath: 'core:src/change.ts',
            projectRelativePath: 'packages/core/src/change.ts',
            line: 4,
            column: 0,
          },
          kind: 'class',
        },
      },
    ],
    publicBindings: [binding],
    matchedPublicBindings: [binding],
    hits: [
      {
        symbol: {
          id: 'core:src/change.ts:class:Change:4:0',
          name: 'Change',
          kind: 'class',
          filePath: 'core:src/change.ts',
          projectRelativePath: 'packages/core/src/change.ts',
          line: 4,
          column: 0,
          endLine: 8,
          endColumn: 1,
          selectionRange: { startLine: 4, startColumn: 6, endLine: 4, endColumn: 12 },
        },
        score: 100,
        startLine: 4,
        endLine: 4,
      },
    ],
    score: 100,
    matchTier: 'exact-public-binding',
    matchReasons: ['public-binding-case-exact'],
  }
}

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
    search: vi.fn().mockResolvedValue(EMPTY_RESULT),
    searchSymbols: vi.fn(),
    searchReferenceSymbols: vi.fn(),
    searchSpecs: vi.fn(),
    searchDocuments: vi.fn(),
    getFile: vi.fn().mockResolvedValue(undefined),
    getDocument: vi.fn().mockResolvedValue(undefined),
  }
  vi.mocked(withProvider).mockImplementation(async (_config, format, fn) => {
    try {
      await fn(mockProvider as never)
    } catch (err) {
      handleError(err, format)
    }
  })

  const getStdout = captureStdout()
  const getStderr = captureStderr()
  mockProcessExit()
  return { mockProvider, getStdout, getStderr }
}

function makeSearchProgram() {
  const program = makeProgram()
  registerGraphSearch(program.command('graph'))
  return program
}

afterEach(() => vi.restoreAllMocks())

describe('graph search', () => {
  it('passes explicit config and bootstrap paths to context resolution', async () => {
    setup()
    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'kernel',
      '--config',
      '/tmp/other/specd.yaml',
    ])
    expect(resolveGraphCliContext).toHaveBeenLastCalledWith({
      configPath: '/tmp/other/specd.yaml',
      repoPath: undefined,
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'kernel',
      '--path',
      '/tmp/repo',
    ])
    expect(resolveGraphCliContext).toHaveBeenLastCalledWith({
      configPath: undefined,
      repoPath: '/tmp/repo',
    })
  })

  it('delegates exactly once to unified Code Graph search with all categories by default', async () => {
    const { mockProvider } = setup()
    await makeSearchProgram().parseAsync(['node', 'specd', 'graph', 'search', 'Change'])

    expect(mockProvider.search).toHaveBeenCalledTimes(1)
    expect(mockProvider.search).toHaveBeenCalledWith({
      query: 'Change',
      categories: ['symbols', 'files', 'specs', 'documents'],
      limit: 10,
      includeSnippet: false,
      includePreviewRange: false,
    })
    expect(mockProvider.searchSymbols).not.toHaveBeenCalled()
    expect(mockProvider.searchReferenceSymbols).not.toHaveBeenCalled()
    expect(mockProvider.searchSpecs).not.toHaveBeenCalled()
    expect(mockProvider.searchDocuments).not.toHaveBeenCalled()
  })

  it('keeps --files distinct from --file and passes every filter in one request', async () => {
    const { mockProvider } = setup()
    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'analyzeFileImpact',
      '--symbols',
      '--files',
      '--file',
      '*:src/*',
      '--workspace',
      'code-graph',
      '--kind',
      'function,method',
      '--exclude-path',
      '*.spec.ts',
      '--exclude-workspace',
      'cli',
      '--limit',
      '7',
      '--snippet',
    ])

    expect(mockProvider.search).toHaveBeenCalledWith({
      query: 'analyzeFileImpact',
      categories: ['symbols', 'files'],
      limit: 7,
      includeSnippet: true,
      includePreviewRange: true,
      kinds: ['function', 'method'],
      filePattern: '*:src/*',
      workspace: 'code-graph',
      excludePaths: ['*.spec.ts'],
      excludeWorkspaces: ['cli'],
    })
  })

  it('renders grouped symbols and precise source occurrences from the unified result', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      symbols: [
        {
          logicalTarget: null,
          declarations: [],
          publicBindings: [],
          hits: [
            {
              symbol: {
                id: 'core:src/api.ts:function:run:2:9',
                name: 'run',
                kind: 'function',
                filePath: 'core:src/api.ts',
                line: 2,
                column: 9,
                endLine: 4,
                endColumn: 1,
                selectionRange: {
                  startLine: 2,
                  startColumn: 9,
                  endLine: 2,
                  endColumn: 12,
                },
                parentId: undefined,
                comment: undefined,
              },
              score: 100,
              snippet: 'function run() {}',
              startLine: 2,
              endLine: 2,
            },
          ],
          score: 100,
          matchTier: 'exact-declaration',
          matchReasons: ['declaration-case-exact'],
        },
      ],
      files: [
        {
          file: {
            path: 'core:src/messages.ts',
            projectRelativePath: 'src/messages.ts',
            language: 'typescript',
            contentHash: 'sha256:file',
            workspace: 'core',
            content: 'const message = "run now"',
          },
          score: 50,
          matches: [
            {
              range: { startLine: 1, startColumn: 17, endLine: 1, endColumn: 20 },
              matchedText: 'run',
              matchKind: 'full-query',
              sourceToken: 'run',
              snippet: {
                range: { startLine: 1, startColumn: 0, endLine: 1, endColumn: 25 },
                content: 'const message = "run now"',
              },
            },
          ],
        },
      ],
      specs: [],
      documents: [],
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'run',
      '--symbols',
      '--files',
      '--snippet',
    ])

    const output = getStdout()
    expect(output).toContain('Symbols (1 shown, limit 10):')
    expect(output).toContain('function:run')
    expect(output).toContain('Files (1, limit 10):')
    expect(output).toContain('1:17')
    expect(output).toContain('const message = "run now"')
  })

  it.each(['text', 'json', 'toon'])(
    'given --snippet, when compact %s is rendered, then previews follow the format contract',
    async (format) => {
      const { mockProvider, getStdout } = setup()
      mockProvider.search.mockResolvedValue({
        symbols: [
          {
            logicalTarget: null,
            declarations: [],
            publicBindings: [],
            matchedPublicBindings: [],
            hits: [
              {
                symbol: {
                  id: 'core:src/api.ts:function:run:2:9',
                  name: 'run',
                  kind: 'function',
                  filePath: 'core:src/api.ts',
                  projectRelativePath: 'src/api.ts',
                  line: 2,
                  column: 9,
                },
                score: 100,
                snippet: 'symbolPreview',
                startLine: 2,
                endLine: 3,
              },
            ],
            score: 100,
            matchTier: 'exact-declaration',
            matchReasons: [],
          },
        ],
        files: [
          {
            file: {
              path: 'core:src/messages.ts',
              projectRelativePath: 'src/messages.ts',
              workspace: 'core',
            },
            score: 50,
            matches: [
              {
                range: { startLine: 4, startColumn: 0, endLine: 4, endColumn: 3 },
                matchedText: 'run',
                matchKind: 'full-query',
                sourceToken: 'run',
                snippet: {
                  range: { startLine: 4, startColumn: 0, endLine: 5, endColumn: 1 },
                  content: 'filePreview',
                },
              },
            ],
          },
        ],
        specs: [
          {
            spec: { specId: 'core:run', path: 'specs/core/run', workspace: 'core' },
            score: 10,
            snippet: 'specPreview',
            startLine: 6,
            endLine: 7,
          },
        ],
        documents: [
          {
            document: {
              path: 'core:docs/run.md',
              projectRelativePath: 'docs/run.md',
              workspace: 'core',
            },
            score: 5,
            snippet: 'documentPreview',
            startLine: 8,
            endLine: 9,
          },
        ],
      })

      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'run',
        '--snippet',
        '--format',
        format,
      ])

      const output = getStdout()
      expect(output).not.toContain('snippetRange')
      const previews = ['symbolPreview', 'filePreview', 'specPreview', 'documentPreview']
      for (const preview of previews) expect(output).toContain(preview)
      if (format === 'text') {
        for (const header of ['L2-L3', 'L4-L5', 'L6-L7', 'L8-L9']) {
          expect(output).toContain(`snippet @ ${header}:`)
        }
        expect(output.match(/>>>/g)).toHaveLength(4)
        expect(output.match(/<<</g)).toHaveLength(4)
      } else {
        expect(output).not.toContain('>>>')
      }
    },
  )

  it('renders only actionable declaration and directly matched export paths in --detailed text', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.getFile.mockImplementation(async (path: string) => ({
      projectRelativePath:
        path === 'core:src/index.ts' ? 'packages/core/src/index.ts' : 'packages/core/src/change.ts',
    }))
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      symbols: [makeReferenceSymbolResult()],
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'Change',
      '--symbols',
      '--detailed',
    ])

    const output = getStdout()
    expect(output).toContain('matched export: packages/core/src/index.ts::Change')
    expect(output).toContain('declaration: packages/core/src/change.ts:4:0')
    expect(output).not.toContain('typescript:value:core:src/change.ts:Change')
  })

  it('renders omitted source occurrence counts per file', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      files: [
        {
          file: {
            path: 'core:src/messages.ts',
            projectRelativePath: 'packages/core/src/messages.ts',
            language: 'typescript',
            contentHash: 'hash',
            workspace: 'core',
          },
          score: 50,
          matches: [],
          totalMatches: 55,
          omittedMatches: 45,
        },
      ],
    })

    await makeSearchProgram().parseAsync(['node', 'specd', 'graph', 'search', 'Change', '--files'])

    expect(getStdout()).toContain('+55 more')
  })

  it('serializes all four category keys and source ranges in --detailed json', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      symbols: [makeReferenceSymbolResult()],
      files: [
        {
          file: {
            path: 'root:a.ts',
            projectRelativePath: 'a.ts',
            language: 'typescript',
            contentHash: 'hash',
            workspace: 'root',
          },
          score: 10,
          totalMatches: 12,
          omittedMatches: 11,
          matches: [
            {
              range: { startLine: 3, startColumn: 2, endLine: 3, endColumn: 8 },
              matchedText: 'Change',
              matchKind: 'raw-token',
              sourceToken: 'change',
            },
          ],
        },
      ],
    })
    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'Change',
      '--files',
      '--detailed',
      '--format',
      'json',
    ])

    const parsed = JSON.parse(getStdout()) as {
      readonly symbols: ReadonlyArray<{
        readonly publicBindings: readonly unknown[]
        readonly matchedPublicBindings: ReadonlyArray<{
          readonly id: string
          readonly projectRelativePath: string
        }>
        readonly hits: ReadonlyArray<{
          readonly symbol: Record<string, unknown>
        }>
      }>
      readonly files: ReadonlyArray<{
        readonly projectRelativePath: string
        readonly totalMatches: number
        readonly omittedMatches: number
        readonly matches: ReadonlyArray<{ readonly range: Record<string, number> }>
      }>
      readonly specs: readonly unknown[]
      readonly documents: readonly unknown[]
    }
    expect(Object.keys(parsed)).toEqual(
      expect.arrayContaining(['symbols', 'files', 'specs', 'documents', 'meta', 'omittedCounts']),
    )
    expect(parsed.symbols[0]!.publicBindings).toHaveLength(1)
    expect(parsed.symbols[0]!.matchedPublicBindings).toEqual([
      expect.objectContaining({
        id: 'binding-id',
        projectRelativePath: 'packages/core/src/index.ts',
      }),
    ])
    expect(parsed.symbols[0]!.hits[0]!.symbol).toMatchObject({
      projectRelativePath: 'packages/core/src/change.ts',
    })
    expect(parsed.symbols[0]!.hits[0]!.symbol).not.toHaveProperty('configRelativePath')
    expect(parsed.files[0]).toMatchObject({
      projectRelativePath: 'a.ts',
      totalMatches: 12,
      omittedMatches: 11,
    })
    expect(parsed.files[0]).not.toHaveProperty('configRelativePath')
    expect(parsed.files[0]!.matches[0]!.range).toEqual({
      startLine: 3,
      startColumn: 2,
      endLine: 3,
      endColumn: 8,
    })
  })

  it('emits symbol preview ranges in --detailed json only with --snippet', async () => {
    const reference = makeReferenceSymbolResult()
    const hit = reference.hits[0]!
    const ranged = { ...hit, startLine: 4, endLine: 9 }
    for (const [flags, expected] of [
      [[], { startLine: undefined, endLine: undefined }],
      [['--snippet'], { startLine: 4, endLine: 9 }],
    ] as const) {
      const { mockProvider, getStdout } = setup()
      mockProvider.search.mockResolvedValue({
        ...EMPTY_RESULT,
        symbols: [{ ...reference, hits: [ranged] }],
      })
      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'Change',
        '--detailed',
        '--format',
        'json',
        ...flags,
      ])

      const parsed = JSON.parse(getStdout()) as {
        readonly symbols: ReadonlyArray<{
          readonly hits: ReadonlyArray<{ readonly startLine?: number; readonly endLine?: number }>
        }>
      }
      const emitted = parsed.symbols[0]!.hits[0]!
      expect({ startLine: emitted.startLine, endLine: emitted.endLine }).toEqual(expected)
      vi.mocked(process.stdout.write).mockClear()
    }
  })

  it('preserves the unified files category and exact ranges in --detailed toon output', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      symbols: [makeReferenceSymbolResult()],
      files: [
        {
          file: {
            path: 'root:a.ts',
            projectRelativePath: 'a.ts',
            language: 'typescript',
            contentHash: 'hash',
            workspace: 'root',
          },
          score: 10,
          totalMatches: 12,
          omittedMatches: 11,
          matches: [
            {
              range: { startLine: 3, startColumn: 2, endLine: 3, endColumn: 8 },
              matchedText: 'Change',
              matchKind: 'raw-token',
              sourceToken: 'change',
            },
          ],
        },
      ],
    })
    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'Change',
      '--files',
      '--detailed',
      '--format',
      'toon',
    ])

    const rendered = getStdout()
    expect(rendered).toContain('files[1]')
    expect(rendered).toContain('matchedPublicBindings[1]')
    expect(rendered).toContain('packages/core/src/index.ts')
    expect(rendered).toContain('totalMatches: 12')
    expect(rendered).toContain('omittedMatches: 11')
    expect(rendered).toContain('startLine: 3')
    expect(rendered).toContain('matchKind: raw-token')
  })

  it('keeps spec content independent from snippet output', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      specs: [
        {
          spec: {
            specId: 'cli:graph-search',
            path: 'graph-search',
            title: 'Graph Search',
            description: 'Search graph results.',
            content: '# Graph Search',
            workspace: 'cli',
          },
          score: 1000,
          snippet: 'Graph Search',
          startLine: 1,
          endLine: 1,
        },
      ],
    })
    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'graph search',
      '--specs',
      '--format',
      'json',
      '--spec-content',
    ])

    const parsed = JSON.parse(getStdout())
    expect(parsed.specs[0].content).toBe('# Graph Search')
    expect(parsed.specs[0]).not.toHaveProperty('snippet')
  })

  it('rejects invalid input before opening the provider', async () => {
    const { getStderr, mockProvider } = setup()
    try {
      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'target',
        '--kind',
        'unknownKind',
      ])
    } catch {
      // ExitSentinel
    }
    expect(getStderr()).toContain("invalid --kind value 'unknownkind'")
    expect(mockProvider.search).not.toHaveBeenCalled()
  })

  it('rejects invalid --category before opening provider', async () => {
    const { getStderr, mockProvider } = setup()
    try {
      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'target',
        '--category',
        'unknown',
      ])
    } catch {
      // ExitSentinel
    }
    expect(getStderr()).toContain(
      'invalid category "unknown". Expected one of: source, test, ignored',
    )
    expect(mockProvider.search).not.toHaveBeenCalled()
  })

  it('rejects --spec-content with text format', async () => {
    const { getStderr, mockProvider } = setup()
    try {
      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'hook',
        '--spec-content',
        '--format',
        'text',
      ])
    } catch {
      // ExitSentinel
    }
    expect(getStderr()).toContain('--spec-content requires --format json or --format toon')
    expect(mockProvider.search).not.toHaveBeenCalled()
  })

  it('passes --category test to search input', async () => {
    const { mockProvider } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      omittedCounts: { tests: 0, ignored: 0 },
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'target',
      '--category',
      'test',
    ])

    expect(mockProvider.search).toHaveBeenCalledWith(
      expect.objectContaining({
        fileCategories: ['test'],
      }),
    )
  })

  it('passes comma-separated categories to search input', async () => {
    const { mockProvider } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      omittedCounts: { tests: 0, ignored: 0 },
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'target',
      '--category',
      'source,test',
    ])

    expect(mockProvider.search).toHaveBeenCalledWith(
      expect.objectContaining({
        fileCategories: ['source', 'test'],
      }),
    )
  })

  it('rejects invalid category within comma-separated list', async () => {
    const { mockProvider, getStderr } = setup()
    try {
      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'target',
        '--category',
        'source,invalid',
      ])
    } catch {
      // ExitSentinel
    }
    expect(getStderr()).toContain(
      'invalid category "invalid". Expected one of: source, test, ignored',
    )
    expect(mockProvider.search).not.toHaveBeenCalled()
  })

  it('passes --include-tests, --include-ignored, --all to search input', async () => {
    const { mockProvider } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      omittedCounts: { tests: 0, ignored: 0 },
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'target',
      '--include-tests',
      '--include-ignored',
    ])

    expect(mockProvider.search).toHaveBeenCalledWith(
      expect.objectContaining({
        includeTests: true,
        includeIgnored: true,
      }),
    )
  })

  it('displays omission notice in text mode when tests are excluded', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      omittedCounts: { tests: 3, ignored: 0 },
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'target',
      '--format',
      'text',
    ])

    const stdout = getStdout()
    expect(stdout).toContain('No results found')
    expect(stdout).toContain('Excluded:')
    expect(stdout).toContain('3 test files')
  })

  it('prints the compact no-results sentence for the unique token', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue(EMPTY_RESULT)

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'qqqqzzzzxxxx9999uniquetoken',
      '--format',
      'text',
    ])

    expect(getStdout()).toContain('No results found for "qqqqzzzzxxxx9999uniquetoken".')
  })

  it('prints the detailed omission prefix in --detailed text mode', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      omittedCounts: { tests: 3, ignored: 0 },
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'target',
      '--detailed',
      '--format',
      'text',
    ])

    expect(getStdout()).toContain('Excluded from results:')
  })

  it('includes omitted in compact JSON mode and omittedCounts in --detailed JSON mode', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      omittedCounts: { tests: 4, ignored: 1 },
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'target',
      '--format',
      'json',
    ])

    const compact = JSON.parse(getStdout())
    expect(compact.omitted).toEqual({ tests: 4, ignored: 1 })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'target',
      '--detailed',
      '--format',
      'json',
    ])

    const detailed = JSON.parse(getStdout().trim().split('\n').at(-1)!)
    expect(detailed.omittedCounts).toEqual({ tests: 4, ignored: 1 })
  })

  it('given zero omitted counts and no expandCommand, when compact JSON is rendered, then omitted is absent', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      omittedCounts: { tests: 0, ignored: 0 },
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'target',
      '--format',
      'json',
    ])

    const compact = JSON.parse(getStdout()) as Record<string, unknown>
    expect(compact).not.toHaveProperty('omitted')
    expect(compact.meta).toEqual({ limit: 10, hasMore: false })
  })

  it('includes document results with repository-relative path and omits configRelativePath in JSON mode', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      documents: [
        {
          document: {
            workspace: 'core',
            path: 'core:docs/architecture.md',
            projectRelativePath: 'packages/core/docs/architecture.md',
            contentHash: 'hash123',
            content: '# Architecture Overview',
          },
          score: 85,
          snippet: 'Architecture Overview',
          startLine: 1,
          endLine: 5,
        },
      ],
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'Architecture',
      '--documents',
      '--format',
      'json',
    ])

    const parsed = JSON.parse(getStdout())
    expect(parsed.documents).toHaveLength(1)
    const doc = parsed.documents[0]
    expect(doc.workspace).toBe('core')
    expect(doc.path).toBe('packages/core/docs/architecture.md')
    expect(doc.line).toBe(1)
    expect(doc).not.toHaveProperty('configRelativePath')
    expect(doc).not.toHaveProperty('content')
  })

  it('renders document results grouped separately under Documents header in text mode', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      documents: [
        {
          document: {
            workspace: 'core',
            path: 'core:docs/architecture.md',
            projectRelativePath: 'packages/core/docs/architecture.md',
            contentHash: 'hash123',
            content: '# Architecture Overview',
          },
          score: 85,
          snippet: 'Architecture Overview',
          startLine: 1,
          endLine: 5,
        },
      ],
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'Architecture',
      '--documents',
      '--format',
      'text',
    ])

    const stdout = getStdout()
    expect(stdout).toContain('Documents (1, limit 10):')
    expect(stdout).toContain('packages/core/docs/architecture.md')
  })

  describe('symbol contracts', () => {
    const LEAKED_CONTRACT_FIELDS = [
      'returnTypeText',
      'returnTypeSupplement',
      'throwsText',
      'throwsSupplement',
      'returnPrincipalLogicalId',
      'returnPrincipalRequiresUnwrap',
    ] as const

    function makeContractSymbolResult() {
      const base = makeReferenceSymbolResult()
      return {
        ...base,
        hits: [
          {
            ...base.hits[0]!,
            symbol: {
              ...base.hits[0]!.symbol,
              declarationText: 'class Change',
              returnTypeText: 'Change',
              returnTypeSupplement: 'Change',
              throwsText: 'ChangeError',
              throwsSupplement: 'ChangeError',
              returnPrincipalLogicalId: 'logical:Change',
              returnPrincipalRequiresUnwrap: false,
            },
          },
        ],
      }
    }

    function setupWithContracts() {
      const ctx = setup()
      ctx.mockProvider.getFile.mockImplementation(async (path: string) => ({
        projectRelativePath:
          path === 'core:src/index.ts'
            ? 'packages/core/src/index.ts'
            : 'packages/core/src/change.ts',
      }))
      ctx.mockProvider.search.mockResolvedValue({
        ...EMPTY_RESULT,
        symbols: [makeContractSymbolResult()],
      })
      return ctx
    }

    it('includes declarationText in text output', async () => {
      const { getStdout } = setupWithContracts()
      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'Change',
        '--symbols',
        '--format',
        'text',
      ])
      const textOut = getStdout()
      expect(textOut).toContain('class Change')
      for (const field of LEAKED_CONTRACT_FIELDS) {
        expect(textOut).not.toContain(field)
      }
    })

    it('includes declarationText in compact json output on exactSymbols', async () => {
      const { getStdout } = setupWithContracts()
      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'Change',
        '--symbols',
        '--format',
        'json',
      ])
      const jsonOut = getStdout()
      const parsed = JSON.parse(jsonOut) as {
        readonly exactSymbols: ReadonlyArray<Record<string, unknown>>
      }
      expect(parsed.exactSymbols[0]!.declarationText).toBe('class Change')
      for (const field of LEAKED_CONTRACT_FIELDS) {
        expect(parsed.exactSymbols[0]).not.toHaveProperty(field)
        expect(jsonOut).not.toContain(`"${field}"`)
      }
    })

    it('includes declarationText in toon output', async () => {
      const { getStdout } = setupWithContracts()
      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'Change',
        '--symbols',
        '--format',
        'toon',
      ])
      const toonOut = getStdout()
      expect(toonOut).toContain('declarationText')
      expect(toonOut).toContain('class Change')
      for (const field of LEAKED_CONTRACT_FIELDS) {
        expect(toonOut).not.toContain(field)
      }
    })

    it('enumerates declarationText in search help schema', async () => {
      const { getStdout } = setup()
      await makeSearchProgram()
        .parseAsync(['node', 'specd', 'graph', 'search', '--help'])
        .catch(() => {
          // commander exits after printing help
        })
      const help = getStdout()
      expect(help).toContain('JSON/TOON output schema:')
      expect(help).not.toContain('JSON/TOON output schema (compact default')
      expect(help).toContain('declarationText')
      expect(help).toContain('--detailed')
      expect(help).toContain('--docs')
      expect(help.replaceAll(/\s+/g, ' ')).toContain(
        'filter symbols, source files, and documents by file path',
      )
    })

    it('truncates multiline declarationText to 120 chars on exactSymbols, omits it on relatedSymbols, and supports --docs and otherMatches', async () => {
      const ctx = setup()
      const longDecl = `export async function veryLongSignature(\n  alpha: FirstParam,\n  beta: SecondParam,\n  gamma: ThirdParam,\n): Promise<ExtremelyLongReturnTypeName>`
      const exactGroup = {
        ...makeReferenceSymbolResult(),
        matchTier: 'exact-declaration',
        hits: [
          {
            ...makeReferenceSymbolResult().hits[0]!,
            symbol: {
              ...makeReferenceSymbolResult().hits[0]!.symbol,
              declarationText: longDecl,
              comment: 'Cleaned exact comment.',
            },
          },
        ],
      }
      const relatedGroup = {
        ...makeReferenceSymbolResult(),
        matchTier: 'logical-component',
        hits: [
          {
            ...makeReferenceSymbolResult().hits[0]!,
            symbol: {
              ...makeReferenceSymbolResult().hits[0]!.symbol,
              name: 'ChangeHelper',
              declarationText: 'function ChangeHelper(): void',
              comment: 'Related helper comment.',
            },
          },
        ],
      }
      ctx.mockProvider.search
        .mockResolvedValueOnce({ ...EMPTY_RESULT, symbols: [exactGroup, relatedGroup] })
        .mockResolvedValueOnce({
          ...EMPTY_RESULT,
          specs: [
            {
              spec: {
                specId: 'core:change',
                path: 'change',
                title: 'Change',
                description: 'Change entity',
                workspace: 'core',
              },
              score: 50,
              startLine: 1,
              endLine: 5,
            },
          ],
        })

      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'Change',
        '--symbols',
        '--docs',
        '--format',
        'json',
      ])

      const compact = JSON.parse(ctx.getStdout()) as {
        readonly exactSymbols: ReadonlyArray<Record<string, unknown>>
        readonly relatedSymbols: ReadonlyArray<Record<string, unknown>>
        readonly otherMatches: ReadonlyArray<Record<string, unknown>>
        readonly meta: { readonly limit: number; readonly hasMore: boolean }
      }
      const decl = compact.exactSymbols[0]!.declarationText as string
      expect(decl.length).toBeLessThanOrEqual(120)
      expect(decl).not.toContain('\n')
      expect(decl.endsWith('...')).toBe(true)
      expect(compact.exactSymbols[0]!.comment).toBe('Cleaned exact comment.')
      expect(compact.relatedSymbols[0]).not.toHaveProperty('declarationText')
      expect(compact.relatedSymbols[0]!.comment).toBe('Related helper comment.')
      expect(compact.otherMatches).toEqual([
        { type: 'spec', path: 'change', line: 1, label: 'core:change' },
      ])
      expect(compact.meta).toEqual({ limit: 10, hasMore: false })
      expect(compact).not.toHaveProperty('files')
      expect(compact).not.toHaveProperty('documents')
    })

    it('given a barrel --file keep, when otherMatches symbols are rendered, then the symbol path matches the selector', async () => {
      const { mockProvider, getStdout } = setup()
      mockProvider.search
        .mockResolvedValueOnce({
          ...EMPTY_RESULT,
          specs: [
            {
              spec: {
                specId: 'core:change',
                path: 'change',
                title: 'Change',
                description: 'Change entity',
                workspace: 'core',
              },
              score: 50,
              startLine: 1,
              endLine: 5,
            },
          ],
        })
        .mockResolvedValueOnce({
          ...EMPTY_RESULT,
          symbols: [makeReferenceSymbolResult()],
        })

      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'Change',
        '--documents',
        '--file',
        'packages/core/src/index*',
        '--format',
        'json',
      ])

      const compact = JSON.parse(getStdout()) as {
        readonly otherMatches: ReadonlyArray<Record<string, unknown>>
      }
      expect(compact.otherMatches).toEqual([
        {
          type: 'symbol',
          path: 'packages/core/src/index.ts',
          line: 1,
          label: 'packages/core/src/index.ts:class:Change',
        },
      ])
    })
  })

  it('exits with code 3 when the provider cannot be opened', async () => {
    setup()
    vi.mocked(withProvider).mockImplementation(async (_config, format) => {
      handleError(new Error('provider open failed'), format)
    })

    await expect(
      makeSearchProgram().parseAsync(['node', 'specd', 'graph', 'search', 'kernel']),
    ).rejects.toBeInstanceOf(ExitSentinel)
    expect(process.exit).toHaveBeenCalledWith(3)
  })

  it('exits with code 3 when the provider reports GRAPH_BUSY after open', async () => {
    const { mockProvider } = setup()
    mockProvider.search.mockRejectedValue(
      Object.assign(
        new Error('The code graph is currently being indexed. Try again in a few seconds.'),
        {
          specd: true,
          code: 'GRAPH_BUSY',
        },
      ),
    )

    await expect(
      makeSearchProgram().parseAsync(['node', 'specd', 'graph', 'search', 'kernel']),
    ).rejects.toBeInstanceOf(ExitSentinel)
    expect(process.exit).toHaveBeenCalledWith(3)
    expect(mockProvider.search).toHaveBeenCalled()
  })

  it('exits with code 3 when the provider reports GRAPH_PROVIDER_STALE after open', async () => {
    const { mockProvider } = setup()
    mockProvider.search.mockRejectedValue(
      Object.assign(new Error('The graph provider is stale and must be reopened.'), {
        specd: true,
        code: 'GRAPH_PROVIDER_STALE',
      }),
    )

    await expect(
      makeSearchProgram().parseAsync(['node', 'specd', 'graph', 'search', 'kernel']),
    ).rejects.toBeInstanceOf(ExitSentinel)
    expect(process.exit).toHaveBeenCalledWith(3)
  })

  it('returns after a successful search without calling process.exit(0)', async () => {
    setup()
    await makeSearchProgram().parseAsync(['node', 'specd', 'graph', 'search', 'kernel'])
    expect(process.exit).not.toHaveBeenCalledWith(0)
  })

  it('given a project-relative SDK wildcard, when file search runs, then the CLI forwards the selector and renders the SDK file', async () => {
    const { mockProvider, getStdout } = setup()
    mockProvider.search.mockResolvedValue({
      ...EMPTY_RESULT,
      files: [
        {
          file: {
            path: 'sdk:src/orchestration/build-implementation-review.ts',
            projectRelativePath: 'packages/sdk/src/orchestration/build-implementation-review.ts',
            language: 'typescript',
            contentHash: 'hash',
            workspace: 'sdk',
          },
          score: 10,
          totalMatches: 1,
          omittedMatches: 0,
          matches: [
            {
              range: { startLine: 1, startColumn: 0, endLine: 1, endColumn: 22 },
              matchedText: 'implementation review',
              matchKind: 'full-query',
            },
          ],
        },
      ],
    })

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'implementation review',
      '--files',
      '--file',
      'packages/sdk/**',
      '--format',
      'json',
    ])

    expect(mockProvider.search).toHaveBeenCalledWith(
      expect.objectContaining({
        query: 'implementation review',
        categories: ['files'],
        filePattern: 'packages/sdk/**',
      }),
    )
    expect(getStdout()).toContain('packages/sdk/src/orchestration/build-implementation-review.ts')
  })

  it('given a backslash --file selector, when search runs, then the selector is forwarded as filePattern', async () => {
    const { mockProvider } = setup()

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'Change',
      '--symbols',
      '--file',
      'packages\\core\\src\\index*',
    ])

    expect(mockProvider.search).toHaveBeenCalledWith(
      expect.objectContaining({
        query: 'Change',
        categories: ['symbols'],
        filePattern: 'packages\\core\\src\\index*',
      }),
    )
  })
})

describe('graph search --file and specs', () => {
  const warning = 'warning: --file does not apply to specs; spec results are not filtered'

  it('fails before opening the provider when specs are the only selector', async () => {
    const { getStdout, getStderr } = setup()
    vi.mocked(withProvider).mockClear()

    await expect(
      makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'x',
        '--specs',
        '--file',
        'src/*',
        '--format',
        'json',
      ]),
    ).rejects.toThrow(ExitSentinel)

    expect(process.exit).toHaveBeenCalledWith(1)
    expect(getStderr()).toContain('--file does not apply to specs')
    expect((JSON.parse(getStdout()) as { result: string }).result).toBe('error')
    expect(vi.mocked(withProvider)).not.toHaveBeenCalled()
  })

  it('warns once and keeps stdout parseable when specs run with another selector', async () => {
    const { getStdout, getStderr, mockProvider } = setup()

    await makeSearchProgram().parseAsync([
      'node',
      'specd',
      'graph',
      'search',
      'x',
      '--specs',
      '--symbols',
      '--file',
      'src/*',
      '--format',
      'json',
    ])

    expect(getStderr().split(warning)).toHaveLength(2)
    expect(() => JSON.parse(getStdout()) as unknown).not.toThrow()
    expect(mockProvider.search).toHaveBeenCalled()
  })

  it.each([[[]], [['--symbols']], [['--documents']]])(
    'does not warn with selectors %j',
    async (selectors) => {
      const { getStderr } = setup()

      await makeSearchProgram().parseAsync([
        'node',
        'specd',
        'graph',
        'search',
        'x',
        ...selectors,
        '--file',
        'src/*',
      ])

      expect(getStderr()).not.toContain('does not apply to specs')
    },
  )

  it('states the rule in the --file help', () => {
    const search = makeSearchProgram()
      .commands.find((command) => command.name() === 'graph')
      ?.commands.find((command) => command.name() === 'search')
    const file = search?.options.find((option) => option.long === '--file')

    expect(file?.description).toContain('does not apply to specs')
  })
})
