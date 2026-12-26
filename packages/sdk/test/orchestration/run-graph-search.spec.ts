import { describe, expect, it, vi } from 'vitest'
import {
  type CodeGraphProvider,
  type DocumentNode,
  type FileNode,
  type SearchCodeGraphResult,
  type SpecNode,
  type SymbolNode,
  SymbolKind,
  SymbolSpace,
} from '@specd/code-graph'
import { GetConfig, type Kernel, type SpecdConfig } from '@specd/core'
import { type SdkHostContext } from '../../src/composition/host-context.js'
import { runGraphSearch } from '../../src/orchestration/run-graph-search.js'

/**
 * Throws when an unused kernel or provider member is accessed.
 * @returns Never; always throws.
 */
function notImplemented(): never {
  throw new Error('not implemented')
}

/**
 * Builds a complete CodeGraphProvider mock.
 * Unused methods are `vi.fn()` stubs.
 * @param overrides - Methods exercised by the current test.
 * @returns Provider satisfying `CodeGraphProvider`.
 */
function createMockGraphProvider(overrides: Partial<CodeGraphProvider>): CodeGraphProvider {
  const provider = {
    open: vi.fn(),
    close: vi.fn(),
    recreate: vi.fn(),
    [Symbol.asyncDispose]: vi.fn(),
    index: vi.fn(),
    getSymbol: vi.fn(),
    findSymbols: vi.fn(),
    getFile: vi.fn(),
    getDocument: vi.fn(),
    getFilesByPaths: vi.fn(),
    getDocumentsByPaths: vi.fn(),
    getSymbolsByIds: vi.fn(),
    getSpecsByIds: vi.fn(),
    findFilesByProjectRelativePath: vi.fn(),
    findDocumentsByProjectRelativePath: vi.fn(),
    resolveFileSelector: vi.fn(),
    resolveSymbolSelector: vi.fn(),
    getSpec: vi.fn(),
    getSpecDependencies: vi.fn(),
    getSpecDependents: vi.fn(),
    getCoveredFiles: vi.fn(),
    getCoveringSpecsForFile: vi.fn(),
    getCoveredSymbols: vi.fn(),
    getCoveringSpecsForSymbol: vi.fn(),
    getStatistics: vi.fn(),
    getGraphHealth: vi.fn(),
    explainPath: vi.fn(),
    resolveSymbolReference: vi.fn(),
    resolveSymbolReferences: vi.fn(),
    getExactPublicBinding: vi.fn(),
    getUpstream: vi.fn(),
    getDownstream: vi.fn(),
    analyzeImpact: vi.fn(),
    analyzeResolvedSymbolImpact: vi.fn(),
    analyzePublicBindingImpact: vi.fn(),
    analyzeFileImpact: vi.fn(),
    analyzeFilesImpact: vi.fn(),
    analyzeSpecImpact: vi.fn(),
    clear: vi.fn(),
    detectChanges: vi.fn(),
    getHotspots: vi.fn(),
    searchSymbols: vi.fn(),
    searchReferenceSymbols: vi.fn(),
    search: vi.fn(),
    searchSpecs: vi.fn(),
    searchDocuments: vi.fn(),
  } satisfies CodeGraphProvider

  return Object.assign(provider, overrides)
}

/**
 * Builds a typed fixture config with the workspaces used by path projection.
 * @returns Complete `SpecdConfig` fixture.
 */
function createSearchConfig(): SpecdConfig {
  const adapter = { adapter: 'fs', config: {} }
  return {
    projectRoot: '/repo',
    configPath: '/repo/.specd/config',
    schemaRef: '@specd/schema-std',
    workspaces: [
      {
        name: 'default',
        specsPath: '/repo/specs',
        specsAdapter: adapter,
        schemasPath: null,
        schemasAdapter: null,
        codeRoot: '/repo',
        ownership: 'owned',
        isExternal: false,
      },
      {
        name: 'core',
        specsPath: '/repo/packages/core/specs',
        specsAdapter: adapter,
        schemasPath: null,
        schemasAdapter: null,
        codeRoot: '/repo/packages/core',
        ownership: 'owned',
        isExternal: false,
      },
      {
        name: 'cli',
        specsPath: '/repo/packages/cli/specs',
        specsAdapter: adapter,
        schemasPath: null,
        schemasAdapter: null,
        codeRoot: '/repo/packages/cli',
        ownership: 'owned',
        isExternal: false,
      },
    ],
    storage: {
      changesPath: '/repo/.specd/changes',
      changesAdapter: adapter,
      draftsPath: '/repo/.specd/drafts',
      draftsAdapter: adapter,
      discardedPath: '/repo/.specd/discarded',
      discardedAdapter: adapter,
      archivePath: '/repo/.specd/archive',
      archiveAdapter: adapter,
    },
    approvals: { spec: false, signoff: false },
  }
}

/**
 * Builds a typed SDK host whose kernel returns the fixture config.
 * Unused kernel members throw `not implemented`.
 * @param config - Fixture project config.
 * @param provider - Provider returned by `createGraphProvider`.
 * @returns Host context for `runGraphSearch`.
 */
function createSearchHost(config: SpecdConfig, provider: CodeGraphProvider): SdkHostContext {
  const kernel: Kernel = {
    get registry() {
      return notImplemented()
    },
    get schemas() {
      return notImplemented()
    },
    get changes() {
      return notImplemented()
    },
    get specs() {
      return notImplemented()
    },
    project: {
      get listWorkspaces() {
        return notImplemented()
      },
      get getProjectSummary() {
        return notImplemented()
      },
      get getProjectContext() {
        return notImplemented()
      },
      get resolveContextSpecs() {
        return notImplemented()
      },
      getConfig: new GetConfig(config),
      get getMetadata() {
        return notImplemented()
      },
      get updateMetadata() {
        return notImplemented()
      },
    },
  }

  return {
    kernel,
    createGraphProvider: () => provider,
  }
}

/**
 * Builds a complete symbol fixture for search hits.
 * @param overrides - Fields that differ from the default Auth class.
 * @returns Symbol node with required graph fields filled.
 */
function createSymbolNode(overrides: Partial<SymbolNode> = {}): SymbolNode {
  return {
    id: 'sym1',
    name: 'Auth',
    kind: 'class',
    filePath: 'core:src/auth.ts',
    projectRelativePath: 'packages/core/src/auth.ts',
    line: 10,
    column: 5,
    endLine: 20,
    endColumn: 1,
    selectionRange: {
      startLine: 10,
      startColumn: 5,
      endLine: 10,
      endColumn: 9,
    },
    parentId: undefined,
    comment: undefined,
    ...overrides,
  }
}

/**
 * Builds a complete file fixture for source-content search rows.
 * @param overrides - Fields that differ from the default CLI main file.
 * @returns File node with required graph fields filled.
 */
function createFileNode(overrides: Partial<FileNode> = {}): FileNode {
  return {
    path: 'cli:src/main.ts',
    projectRelativePath: 'packages/cli/src/main.ts',
    language: 'typescript',
    contentHash: 'file-hash',
    workspace: 'cli',
    category: 'source',
    ...overrides,
  }
}

/**
 * Builds a complete spec fixture for spec search rows.
 * @param overrides - Fields that differ from the default Auth spec.
 * @returns Spec node with required graph fields filled.
 */
function createSpecNode(overrides: Partial<SpecNode> = {}): SpecNode {
  return {
    specId: 'core:auth',
    path: 'specs/core/auth/spec.md',
    title: 'Auth Spec',
    description: 'Auth specification',
    contentHash: 'spec-hash',
    content: '# Auth Spec',
    dependsOn: [],
    workspace: 'core',
    ...overrides,
  }
}

/**
 * Builds a complete document fixture for document search rows.
 * @param overrides - Fields that differ from the default overview document.
 * @returns Document node with required graph fields filled.
 */
function createDocumentNode(overrides: Partial<DocumentNode> = {}): DocumentNode {
  return {
    path: 'core:docs/overview.md',
    projectRelativePath: 'packages/core/docs/overview.md',
    contentHash: 'document-hash',
    content: '# Overview',
    workspace: 'core',
    ...overrides,
  }
}

describe('runGraphSearch', () => {
  const mockConfig = createSearchConfig()

  const mockRawSearchResult: SearchCodeGraphResult = {
    symbols: [
      {
        logicalTarget: {
          id: 'log1',
          workspace: 'core',
          surface: 'core:src/auth.ts',
          name: 'Auth',
          space: 'type',
          ownerId: undefined,
          memberSemantics: undefined,
        },
        declarations: [
          {
            logicalSymbolId: 'log1',
            declaration: {
              logicalId: 'log1',
              symbolId: 'sym1',
              kind: 'class',
              location: {
                filePath: 'core:src/auth.ts',
                line: 10,
                column: 5,
              },
            },
          },
        ],
        publicBindings: [
          {
            id: 'pub1',
            surface: 'core:src/index.ts',
            exportedName: 'Auth',
            space: 'type',
            targetId: 'log1',
          },
        ],
        matchedPublicBindings: [],
        score: 100,
        matchTier: 'exact-declaration',
        matchReasons: ['direct'],
        hits: [
          {
            symbol: createSymbolNode(),
            score: 100,
            snippet: '',
            startLine: 10,
            endLine: 20,
          },
        ],
      },
    ],
    files: [
      {
        file: createFileNode(),
        score: 50,
        totalMatches: 2,
        omittedMatches: 0,
        matches: [],
      },
    ],
    specs: [
      {
        spec: createSpecNode(),
        score: 80,
        snippet: '',
        startLine: 1,
        endLine: 10,
      },
    ],
    documents: [
      {
        document: createDocumentNode(),
        score: 30,
        snippet: '',
        startLine: 5,
        endLine: 15,
      },
    ],
    omittedCounts: { tests: 1, ignored: 0 },
  }

  it('projects canonical paths to projectRelativePath across symbols, files, and documents', async () => {
    const mockProvider = createMockGraphProvider({
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    })
    const ctx = createSearchHost(mockConfig, mockProvider)

    const result = await runGraphSearch(ctx, { query: 'auth', provider: mockProvider })

    expect(result.symbols).toHaveLength(1)
    const symGroup = result.symbols[0]!
    expect(symGroup.logicalTarget?.projectRelativePath).toBe('packages/core/src/auth.ts')
    expect(symGroup.declarations[0]!.declaration.location.projectRelativePath).toBe(
      'packages/core/src/auth.ts',
    )
    expect(symGroup.publicBindings[0]!.projectRelativePath).toBe('packages/core/src/index.ts')
    expect(symGroup.hits[0]!.symbol.projectRelativePath).toBe('packages/core/src/auth.ts')

    expect(result.files).toHaveLength(1)
    expect(result.files[0]!.projectRelativePath).toBe('packages/cli/src/main.ts')
    expect('configRelativePath' in result.files[0]!).toBe(false)

    expect(result.documents).toHaveLength(1)
    expect(result.documents[0]!.projectRelativePath).toBe('packages/core/docs/overview.md')
    expect('configRelativePath' in result.documents[0]!).toBe(false)

    expect(result.specs).toHaveLength(1)
    expect(result.specs[0]!.specId).toBe('core:auth')

    expect(result.omittedCounts).toEqual({ tests: 1, ignored: 0 })
  })

  it('opens and closes transient provider when provider is not passed', async () => {
    const mockProvider = createMockGraphProvider({
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    })
    const ctx = createSearchHost(mockConfig, mockProvider)

    await runGraphSearch(ctx, { query: 'auth' })

    expect(mockProvider.open).toHaveBeenCalledTimes(1)
    expect(mockProvider.close).toHaveBeenCalledTimes(1)
  })

  it('does not close caller-owned open provider', async () => {
    const mockProvider = createMockGraphProvider({
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    })
    const ctx = createSearchHost(mockConfig, mockProvider)

    await runGraphSearch(ctx, { query: 'auth', provider: mockProvider })

    expect(mockProvider.close).not.toHaveBeenCalled()
  })

  it('forwards all search options and aliases to provider.search', async () => {
    const mockProvider = createMockGraphProvider({
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    })
    const ctx = createSearchHost(mockConfig, mockProvider)

    await runGraphSearch(ctx, {
      query: 'auth',
      categories: ['symbols', 'files'],
      kinds: [SymbolKind.Function],
      filePattern: 'src/*.ts',
      exactFile: true,
      workspace: 'core',
      excludePaths: ['node_modules'],
      excludeWorkspaces: ['legacy'],
      fileCategories: ['source'],
      includeTests: true,
      includeIgnored: false,
      limit: 10,
      includeSnippet: true,
      provider: mockProvider,
    })

    expect(mockProvider.search).toHaveBeenCalledWith({
      query: 'auth',
      categories: ['symbols', 'files'],
      limit: 10,
      includeSnippet: true,
      includePreviewRange: false,
      kinds: [SymbolKind.Function],
      filePattern: 'src/*.ts',
      exactFile: true,
      workspace: 'core',
      excludePaths: ['node_modules'],
      excludeWorkspaces: ['legacy'],
      fileCategories: ['source'],
      includeTests: true,
      includeIgnored: false,
    })
  })

  it('maps aliases file/filePattern and snippet/includeSnippet identically', async () => {
    const mockProvider = createMockGraphProvider({
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    })
    const ctx = createSearchHost(mockConfig, mockProvider)

    await runGraphSearch(ctx, {
      query: 'test',
      file: 'src/main.ts',
      snippet: true,
      provider: mockProvider,
    })

    expect(mockProvider.search).toHaveBeenCalledWith(
      expect.objectContaining({
        filePattern: 'src/main.ts',
        includeSnippet: true,
      }),
    )
  })

  it('projects the preview range independently from the snippet', async () => {
    const mockProvider = createMockGraphProvider({
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    })
    const ctx = createSearchHost(mockConfig, mockProvider)

    const ranged = await runGraphSearch(ctx, {
      query: 'Auth',
      includePreviewRange: true,
      provider: mockProvider,
    })
    const bare = await runGraphSearch(ctx, { query: 'Auth', provider: mockProvider })

    expect(ranged.symbols[0]!.hits[0]).toMatchObject({ startLine: 10, endLine: 20 })
    expect(ranged.symbols[0]!.hits[0]).not.toHaveProperty('snippet')
    expect(bare.symbols[0]!.hits[0]).not.toHaveProperty('startLine')
    expect(bare.symbols[0]!.hits[0]).not.toHaveProperty('endLine')
    expect(bare.specs[0]).toMatchObject({ startLine: 1, endLine: 10 })
    expect(mockProvider.search).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeSnippet: false, includePreviewRange: false }),
    )
  })

  it('retains snippet in results when includeSnippet: true', async () => {
    const rawWithSnippet: SearchCodeGraphResult = {
      ...mockRawSearchResult,
      symbols: [
        {
          ...mockRawSearchResult.symbols[0]!,
          hits: [
            {
              ...mockRawSearchResult.symbols[0]!.hits[0]!,
              snippet: 'export class Auth {}',
            },
          ],
        },
      ],
      files: [
        {
          ...mockRawSearchResult.files[0]!,
          matches: [
            {
              range: { startLine: 1, startColumn: 0, endLine: 1, endColumn: 4 },
              matchedText: 'auth',
              matchKind: 'full-query',
              sourceToken: 'auth',
              snippet: {
                content: 'import auth from "./auth";',
                range: { startLine: 1, startColumn: 0, endLine: 1, endColumn: 26 },
              },
            },
          ],
        },
      ],
      specs: [
        {
          ...mockRawSearchResult.specs[0]!,
          snippet: '# Auth Spec\nRequirement',
        },
      ],
      documents: [
        {
          ...mockRawSearchResult.documents[0]!,
          snippet: '# Overview\nAuth is core.',
        },
      ],
    }

    const mockProvider = createMockGraphProvider({
      search: vi.fn().mockResolvedValue(rawWithSnippet),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    })
    const ctx = createSearchHost(mockConfig, mockProvider)

    const result = await runGraphSearch(ctx, {
      query: 'auth',
      includeSnippet: true,
      provider: mockProvider,
    })

    expect(result.symbols[0]!.hits[0]!.snippet).toBe('export class Auth {}')
    expect(result.files[0]!.matches[0]!.snippet).toEqual({
      content: 'import auth from "./auth";',
      range: { startLine: 1, startColumn: 0, endLine: 1, endColumn: 26 },
    })
    expect(result.specs[0]!.snippet).toBe('# Auth Spec\nRequirement')
    expect(result.documents[0]!.snippet).toBe('# Overview\nAuth is core.')
  })

  it('forwards file match range, text, kind, token, and snippet unchanged', async () => {
    const match = {
      range: { startLine: 4, startColumn: 2, endLine: 4, endColumn: 8 },
      matchedText: 'needle',
      matchKind: 'full-query' as const,
      sourceToken: 'needle',
      snippet: {
        content: 'const needle = true',
        range: { startLine: 2, startColumn: 0, endLine: 6, endColumn: 1 },
      },
    }
    const rawWithMatch: SearchCodeGraphResult = {
      ...mockRawSearchResult,
      files: [
        {
          ...mockRawSearchResult.files[0]!,
          matches: [match],
        },
      ],
    }
    const mockProvider = createMockGraphProvider({
      search: vi.fn().mockResolvedValue(rawWithMatch),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    })
    const ctx = createSearchHost(mockConfig, mockProvider)

    const result = await runGraphSearch(ctx, {
      query: 'needle',
      includeSnippet: true,
      provider: mockProvider,
    })

    expect(result.files[0]!.matches[0]).toEqual(match)
    expect('configRelativePath' in result.files[0]!).toBe(false)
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

    it('exposes flat declarationText without leaking other contract fields', async () => {
      const rawWithContracts: SearchCodeGraphResult = {
        ...mockRawSearchResult,
        symbols: [
          {
            ...mockRawSearchResult.symbols[0]!,
            hits: [
              {
                symbol: createSymbolNode({
                  comment: 'Authenticate the current user.',
                  declarationText: 'class Auth',
                  returnTypeText: 'Auth',
                  returnTypeSupplement: 'Auth instance',
                  throwsText: 'AuthError',
                  throwsSupplement: 'AuthError',
                  returnPrincipalLogicalId: 'logical:Auth',
                  returnPrincipalRequiresUnwrap: false,
                }),
                score: 100,
                snippet: '',
                startLine: 10,
                endLine: 20,
              },
            ],
          },
        ],
      }

      const mockProvider = createMockGraphProvider({
        search: vi.fn().mockResolvedValue(rawWithContracts),
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })
      const ctx = createSearchHost(mockConfig, mockProvider)

      const result = await runGraphSearch(ctx, { query: 'auth', provider: mockProvider })
      const projected = result.symbols[0]!.hits[0]!.symbol

      expect(projected.declarationText).toBe('class Auth')
      expect(projected.comment).toBe('Authenticate the current user.')
      for (const field of LEAKED_CONTRACT_FIELDS) {
        expect(projected).not.toHaveProperty(field)
      }
    })
  })

  describe('universal selector, otherMatches, and meta', () => {
    it('projects universal selectors and meta on search results', async () => {
      const mockProvider = createMockGraphProvider({
        search: vi.fn().mockResolvedValue(mockRawSearchResult),
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })
      const ctx = createSearchHost(mockConfig, mockProvider)

      const result = await runGraphSearch(ctx, { query: 'Auth', limit: 1, provider: mockProvider })

      expect(result.symbols[0]!.selector).toBe('packages/core/src/auth.ts:class:Auth')
      expect(result.symbols[0]!.hits[0]!.symbol.selector).toBe(
        'packages/core/src/auth.ts:class:Auth',
      )
      expect(result.meta).toEqual({ limit: 1, hasMore: true })
      expect(result.otherMatches).toBeUndefined()
    })

    it('populates deduplicated cross-category otherMatches (up to 5 per non-requested category) when filtered', async () => {
      const primaryRaw: SearchCodeGraphResult = {
        ...mockRawSearchResult,
        files: [],
        specs: [],
        documents: [],
      }
      const secondaryRaw: SearchCodeGraphResult = {
        symbols: [],
        files: [
          {
            file: createFileNode({
              workspace: 'core',
              path: 'core:src/auth.ts',
              projectRelativePath: 'packages/core/src/auth.ts',
            }),
            score: 100,
            totalMatches: 7,
            omittedMatches: 0,
            matches: [
              {
                range: { startLine: 10, startColumn: 0, endLine: 10, endColumn: 4 },
                matchedText: 'Auth',
                matchKind: 'full-query',
                sourceToken: 'auth',
              },
              ...Array.from({ length: 6 }, (_, idx) => ({
                range: { startLine: 20 + idx, startColumn: 2, endLine: 20 + idx, endColumn: 6 },
                matchedText: `AuthUsage${idx}`,
                matchKind: 'full-query' as const,
                sourceToken: 'auth',
              })),
            ],
          },
        ],
        specs: mockRawSearchResult.specs,
        documents: [],
        omittedCounts: { tests: 0, ignored: 0 },
      }

      const searchFn = vi.fn().mockResolvedValueOnce(primaryRaw).mockResolvedValueOnce(secondaryRaw)
      const mockProvider = createMockGraphProvider({
        search: searchFn,
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })
      const ctx = createSearchHost(mockConfig, mockProvider)

      const result = await runGraphSearch(ctx, {
        query: 'Auth',
        categories: ['symbols'],
        limit: 10,
        provider: mockProvider,
      })

      expect(searchFn).toHaveBeenCalledTimes(2)
      expect(searchFn).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          categories: ['files', 'specs', 'documents'],
          limit: 5,
          includeSnippet: false,
        }),
      )

      const fileMatches = (result.otherMatches ?? []).filter((m) => m.type === 'file')
      const specMatches = (result.otherMatches ?? []).filter((m) => m.type === 'spec')
      const docMatches = (result.otherMatches ?? []).filter((m) => m.type === 'document')

      expect(fileMatches).toHaveLength(5)
      expect(fileMatches.some((m) => m.line === 10)).toBe(false)
      expect(specMatches).toHaveLength(1)
      expect(docMatches).toHaveLength(0)
    })

    it('keeps spec otherMatches when a file filter is set', async () => {
      const empty: SearchCodeGraphResult = {
        symbols: [],
        files: [],
        specs: [],
        documents: [],
        omittedCounts: { tests: 0, ignored: 0 },
      }
      const searchFn = vi
        .fn()
        .mockResolvedValueOnce(empty)
        .mockResolvedValueOnce({ ...empty, specs: mockRawSearchResult.specs })
      const mockProvider = createMockGraphProvider({
        search: searchFn,
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })

      const result = await runGraphSearch(createSearchHost(mockConfig, mockProvider), {
        query: 'Auth',
        categories: ['symbols'],
        filePattern: 'no/such/path/*',
        limit: 10,
        provider: mockProvider,
      })

      expect((result.otherMatches ?? []).map((match) => match.type)).toEqual(['spec'])
    })

    it('keeps filePattern on the secondary otherMatches search request', async () => {
      const primaryRaw: SearchCodeGraphResult = {
        ...mockRawSearchResult,
        files: [],
        specs: [],
        documents: [],
      }
      const secondaryRaw: SearchCodeGraphResult = {
        symbols: [],
        files: [],
        specs: [],
        documents: [],
        omittedCounts: { tests: 0, ignored: 0 },
      }
      const searchFn = vi.fn().mockResolvedValueOnce(primaryRaw).mockResolvedValueOnce(secondaryRaw)
      const mockProvider = createMockGraphProvider({
        search: searchFn,
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })
      const ctx = createSearchHost(mockConfig, mockProvider)

      await runGraphSearch(ctx, {
        query: 'Auth',
        categories: ['symbols'],
        filePattern: '*/composition/*',
        limit: 10,
        provider: mockProvider,
      })

      expect(searchFn).toHaveBeenCalledTimes(2)
      expect(searchFn).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          categories: ['files', 'specs', 'documents'],
          filePattern: '*/composition/*',
        }),
      )
    })

    it('given a barrel --file keep, when otherMatches symbols are projected, then the symbol path matches the selector', async () => {
      const barrelGroup = {
        ...mockRawSearchResult.symbols[0]!,
        logicalTarget: {
          ...mockRawSearchResult.symbols[0]!.logicalTarget!,
          surface: 'core:src/change.ts',
          name: 'Change',
        },
        declarations: [
          {
            logicalSymbolId: 'log1',
            declaration: {
              logicalId: 'log1',
              symbolId: 'sym-change',
              kind: SymbolKind.Class,
              location: {
                filePath: 'core:src/change.ts',
                projectRelativePath: 'packages/core/src/change.ts',
                line: 4,
                column: 0,
              },
            },
          },
        ],
        publicBindings: [
          {
            id: 'pub-barrel',
            surface: 'core:src/index.ts',
            exportedName: 'Change',
            space: SymbolSpace.Type,
            targetId: 'log1',
          },
        ],
        matchedPublicBindings: [],
        hits: [],
      }
      const primaryRaw: SearchCodeGraphResult = {
        ...mockRawSearchResult,
        symbols: [],
        files: [],
        documents: [],
      }
      const secondaryRaw: SearchCodeGraphResult = {
        symbols: [barrelGroup],
        files: [],
        specs: [],
        documents: [],
        omittedCounts: { tests: 0, ignored: 0 },
      }
      const searchFn = vi.fn().mockResolvedValueOnce(primaryRaw).mockResolvedValueOnce(secondaryRaw)
      const mockProvider = createMockGraphProvider({
        search: searchFn,
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })
      const ctx = createSearchHost(mockConfig, mockProvider)

      const result = await runGraphSearch(ctx, {
        query: 'Change',
        categories: ['specs'],
        filePattern: 'packages/core/src/index*',
        limit: 10,
        provider: mockProvider,
      })

      expect(result.otherMatches).toEqual([
        {
          type: 'symbol',
          path: 'packages/core/src/index.ts',
          line: 1,
          label: 'packages/core/src/index.ts:class:Change',
        },
      ])
    })

    it('given a declaration that matches --file, when otherMatches symbols are projected, then path and line come from it', async () => {
      const barrelGroup = {
        ...mockRawSearchResult.symbols[0]!,
        logicalTarget: {
          ...mockRawSearchResult.symbols[0]!.logicalTarget!,
          surface: 'core:src/change.ts',
          name: 'Change',
        },
        declarations: [
          {
            logicalSymbolId: 'log1',
            declaration: {
              logicalId: 'log1',
              symbolId: 'sym-change',
              kind: SymbolKind.Class,
              location: {
                filePath: 'core:src/change.ts',
                projectRelativePath: 'packages/core/src/change.ts',
                line: 4,
                column: 0,
              },
            },
          },
        ],
        publicBindings: [
          {
            id: 'pub-barrel',
            surface: 'core:src/index.ts',
            exportedName: 'Change',
            space: SymbolSpace.Type,
            targetId: 'log1',
          },
        ],
        matchedPublicBindings: [],
        hits: [],
      }
      const primaryRaw: SearchCodeGraphResult = {
        ...mockRawSearchResult,
        symbols: [],
        files: [],
        documents: [],
      }
      const secondaryRaw: SearchCodeGraphResult = {
        symbols: [barrelGroup],
        files: [],
        specs: [],
        documents: [],
        omittedCounts: { tests: 0, ignored: 0 },
      }
      const searchFn = vi.fn().mockResolvedValueOnce(primaryRaw).mockResolvedValueOnce(secondaryRaw)
      const mockProvider = createMockGraphProvider({
        search: searchFn,
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })
      const ctx = createSearchHost(mockConfig, mockProvider)

      const result = await runGraphSearch(ctx, {
        query: 'Change',
        categories: ['specs'],
        filePattern: 'packages/core/src/change*',
        limit: 10,
        provider: mockProvider,
      })

      expect(result.otherMatches).toEqual([
        {
          type: 'symbol',
          path: 'packages/core/src/change.ts',
          line: 4,
          label: 'packages/core/src/change.ts:class:Change',
        },
      ])
    })

    it('given no path matches --file, when otherMatches symbols are projected, then the symbol is dropped', async () => {
      const barrelGroup = {
        ...mockRawSearchResult.symbols[0]!,
        logicalTarget: {
          ...mockRawSearchResult.symbols[0]!.logicalTarget!,
          surface: 'core:src/change.ts',
          name: 'Change',
        },
        declarations: [
          {
            logicalSymbolId: 'log1',
            declaration: {
              logicalId: 'log1',
              symbolId: 'sym-change',
              kind: SymbolKind.Class,
              location: {
                filePath: 'core:src/change.ts',
                projectRelativePath: 'packages/core/src/change.ts',
                line: 4,
                column: 0,
              },
            },
          },
        ],
        publicBindings: [
          {
            id: 'pub-barrel',
            surface: 'core:src/index.ts',
            exportedName: 'Change',
            space: SymbolSpace.Type,
            targetId: 'log1',
          },
        ],
        matchedPublicBindings: [],
        hits: [],
      }
      const primaryRaw: SearchCodeGraphResult = {
        ...mockRawSearchResult,
        symbols: [],
        files: [],
        documents: [],
      }
      const secondaryRaw: SearchCodeGraphResult = {
        symbols: [barrelGroup],
        files: [],
        specs: [],
        documents: [],
        omittedCounts: { tests: 0, ignored: 0 },
      }
      const searchFn = vi.fn().mockResolvedValueOnce(primaryRaw).mockResolvedValueOnce(secondaryRaw)
      const mockProvider = createMockGraphProvider({
        search: searchFn,
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })
      const ctx = createSearchHost(mockConfig, mockProvider)

      const result = await runGraphSearch(ctx, {
        query: 'Change',
        categories: ['specs'],
        filePattern: 'packages/core/src/(absent)*',
        limit: 10,
        provider: mockProvider,
      })

      expect(result.otherMatches).toBeUndefined()
    })

    it('given a barrel --file keep, when otherMatches documents are projected, then non-matching document paths are omitted', async () => {
      const primaryRaw: SearchCodeGraphResult = {
        ...mockRawSearchResult,
        symbols: [],
        files: [],
        documents: [],
      }
      const secondaryRaw: SearchCodeGraphResult = {
        symbols: [],
        files: [],
        specs: [],
        documents: [
          {
            document: {
              workspace: 'core',
              path: 'core:src/index.ts',
              projectRelativePath: 'packages/core/src/index.ts',
              contentHash: 'hash-index',
              content: 'export { Change }',
            },
            score: 40,
            snippet: 'export { Change }',
            startLine: 1,
            endLine: 1,
          },
          {
            document: {
              workspace: 'core',
              path: 'core:docs/architecture.md',
              projectRelativePath: 'packages/core/docs/architecture.md',
              contentHash: 'hash-docs',
              content: '# Architecture',
            },
            score: 30,
            snippet: '# Architecture',
            startLine: 1,
            endLine: 1,
          },
        ],
        omittedCounts: { tests: 0, ignored: 0 },
      }
      const searchFn = vi.fn().mockResolvedValueOnce(primaryRaw).mockResolvedValueOnce(secondaryRaw)
      const mockProvider = createMockGraphProvider({
        search: searchFn,
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })
      const ctx = createSearchHost(mockConfig, mockProvider)

      const result = await runGraphSearch(ctx, {
        query: 'Change',
        categories: ['specs'],
        filePattern: 'packages/core/src/index*',
        limit: 10,
        provider: mockProvider,
      })

      expect(result.otherMatches).toEqual([
        {
          type: 'document',
          path: 'packages/core/src/index.ts',
          line: 1,
          label: 'packages/core/src/index.ts',
        },
      ])
    })

    it('projects member symbol qualifiedName selectors and omits otherMatches when all 4 categories requested', async () => {
      const rawMember: SearchCodeGraphResult = {
        ...mockRawSearchResult,
        symbols: [
          {
            ...mockRawSearchResult.symbols[0]!,
            logicalTarget: {
              ...mockRawSearchResult.symbols[0]!.logicalTarget!,
              name: 'read',
              qualifiedName: 'Reader.read',
              surface: 'core:src/service.ts',
            },
            declarations: [
              {
                logicalSymbolId: 'logical:Reader.read',
                declaration: {
                  logicalId: 'logical:Reader.read',
                  symbolId: 'core:src/service.ts:method:read:12:2',
                  kind: 'method',
                  location: {
                    filePath: 'core:src/service.ts',
                    projectRelativePath: 'packages/core/src/service.ts',
                    line: 12,
                    column: 2,
                  },
                },
              },
            ],
            hits: [
              {
                ...mockRawSearchResult.symbols[0]!.hits[0]!,
                symbol: createSymbolNode({
                  name: 'read',
                  kind: 'method',
                  filePath: 'core:src/service.ts',
                  projectRelativePath: 'packages/core/src/service.ts',
                  line: 12,
                }),
              },
            ],
          },
        ],
      }
      const mockProvider = createMockGraphProvider({
        search: vi.fn().mockResolvedValue(rawMember),
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      })
      const ctx = createSearchHost(mockConfig, mockProvider)

      const result = await runGraphSearch(ctx, {
        query: 'Reader.read',
        categories: ['symbols', 'files', 'specs', 'documents'],
        provider: mockProvider,
      })

      expect(result.symbols[0]!.selector).toBe('packages/core/src/service.ts:method:Reader.read')
      expect(result.symbols[0]!.hits[0]!.symbol.selector).toBe(
        'packages/core/src/service.ts:method:Reader.read',
      )
      expect(result.otherMatches).toBeUndefined()
    })
  })
})
