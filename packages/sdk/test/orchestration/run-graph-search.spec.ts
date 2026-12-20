import { describe, expect, it, vi } from 'vitest'
import { type CodeGraphProvider } from '@specd/code-graph'
import { type SpecdConfig } from '@specd/core'
import { type SdkHostContext } from '../../src/composition/host-context.js'
import { runGraphSearch } from '../../src/orchestration/run-graph-search.js'

describe('runGraphSearch', () => {
  const mockConfig = {
    projectRoot: '/repo',
    workspaces: [
      { name: 'core', codeRoot: '/repo/packages/core' },
      { name: 'cli', codeRoot: '/repo/packages/cli' },
    ],
  } as unknown as SpecdConfig

  const mockRawSearchResult = {
    symbols: [
      {
        logicalTarget: {
          id: 'log1',
          workspace: 'core',
          surface: 'core:src/auth.ts',
          name: 'Auth',
          space: 'type',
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
        matchTier: 'exact',
        matchReasons: ['direct'],
        hits: [
          {
            symbol: {
              id: 'sym1',
              name: 'Auth',
              kind: 'class',
              filePath: 'core:src/auth.ts',
              projectRelativePath: 'packages/core/src/auth.ts',
              line: 10,
              column: 5,
            },
            score: 100,
            startLine: 10,
            endLine: 20,
          },
        ],
      },
    ],
    files: [
      {
        file: {
          workspace: 'cli',
          path: 'cli:src/main.ts',
          projectRelativePath: 'packages/cli/src/main.ts',
        },
        score: 50,
        totalMatches: 2,
        omittedMatches: 0,
        matches: [],
      },
    ],
    specs: [
      {
        spec: {
          workspace: 'core',
          specId: 'core:auth',
          path: 'specs/core/auth/spec.md',
          title: 'Auth Spec',
          description: 'Auth specification',
        },
        score: 80,
        startLine: 1,
        endLine: 10,
      },
    ],
    documents: [
      {
        document: {
          workspace: 'core',
          path: 'core:docs/overview.md',
          projectRelativePath: 'packages/core/docs/overview.md',
        },
        score: 30,
        startLine: 5,
        endLine: 15,
      },
    ],
    omittedCounts: { tests: 1, ignored: 0 },
  }

  it('projects canonical paths to projectRelativePath across symbols, files, and documents', async () => {
    const mockProvider = {
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    } as unknown as CodeGraphProvider

    const ctx: SdkHostContext = {
      kernel: {
        project: {
          getConfig: {
            execute: vi.fn().mockReturnValue(mockConfig),
          },
        },
      } as any,
      createGraphProvider: () => mockProvider,
    }

    const result = await runGraphSearch(ctx, { query: 'auth', provider: mockProvider })

    // Verify symbol projections
    expect(result.symbols).toHaveLength(1)
    const symGroup = result.symbols[0]!
    expect(symGroup.logicalTarget?.projectRelativePath).toBe('packages/core/src/auth.ts')
    expect(symGroup.declarations[0]!.declaration.location.projectRelativePath).toBe(
      'packages/core/src/auth.ts',
    )
    expect(symGroup.publicBindings[0]!.projectRelativePath).toBe('packages/core/src/index.ts')
    expect(symGroup.hits[0]!.symbol.projectRelativePath).toBe('packages/core/src/auth.ts')

    // Verify files projection & omission of configRelativePath
    expect(result.files).toHaveLength(1)
    expect(result.files[0]!.projectRelativePath).toBe('packages/cli/src/main.ts')
    expect((result.files[0] as any).configRelativePath).toBeUndefined()

    // Verify documents projection & omission of configRelativePath
    expect(result.documents).toHaveLength(1)
    expect(result.documents[0]!.projectRelativePath).toBe('packages/core/docs/overview.md')
    expect((result.documents[0] as any).configRelativePath).toBeUndefined()

    // Verify specs preserved
    expect(result.specs).toHaveLength(1)
    expect(result.specs[0]!.specId).toBe('core:auth')

    // Verify omitted counts
    expect(result.omittedCounts).toEqual({ tests: 1, ignored: 0 })
  })

  it('opens and closes transient provider when provider is not passed', async () => {
    const mockProvider = {
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      isOpen: vi.fn().mockReturnValue(true),
    } as unknown as CodeGraphProvider

    const ctx: SdkHostContext = {
      kernel: {
        project: {
          getConfig: {
            execute: vi.fn().mockReturnValue(mockConfig),
          },
        },
      } as any,
      createGraphProvider: () => mockProvider,
    }

    await runGraphSearch(ctx, { query: 'auth' })

    expect(mockProvider.open).toHaveBeenCalledTimes(1)
    expect(mockProvider.close).toHaveBeenCalledTimes(1)
  })

  it('does not close caller-owned open provider', async () => {
    const mockProvider = {
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      isOpen: vi.fn().mockReturnValue(true),
    } as unknown as CodeGraphProvider

    const ctx: SdkHostContext = {
      kernel: {
        project: {
          getConfig: {
            execute: vi.fn().mockReturnValue(mockConfig),
          },
        },
      } as any,
      createGraphProvider: () => mockProvider,
    }

    await runGraphSearch(ctx, { query: 'auth', provider: mockProvider })

    expect(mockProvider.close).not.toHaveBeenCalled()
  })

  it('forwards all search options and aliases to provider.search', async () => {
    const mockProvider = {
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    } as unknown as CodeGraphProvider

    const ctx: SdkHostContext = {
      kernel: {
        project: {
          getConfig: {
            execute: vi.fn().mockReturnValue(mockConfig),
          },
        },
      } as any,
      createGraphProvider: () => mockProvider,
    }

    await runGraphSearch(ctx, {
      query: 'auth',
      categories: ['symbols', 'files'],
      kinds: ['function' as any],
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
      kinds: ['function'],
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
    const mockProvider = {
      search: vi.fn().mockResolvedValue(mockRawSearchResult),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    } as unknown as CodeGraphProvider

    const ctx: SdkHostContext = {
      kernel: {
        project: {
          getConfig: {
            execute: vi.fn().mockReturnValue(mockConfig),
          },
        },
      } as any,
      createGraphProvider: () => mockProvider,
    }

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

  it('retains snippet in results when includeSnippet: true', async () => {
    const rawWithSnippet = {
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
              matchKind: 'content',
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

    const mockProvider = {
      search: vi.fn().mockResolvedValue(rawWithSnippet),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    } as unknown as CodeGraphProvider

    const ctx: SdkHostContext = {
      kernel: {
        project: {
          getConfig: {
            execute: vi.fn().mockReturnValue(mockConfig),
          },
        },
      } as any,
      createGraphProvider: () => mockProvider,
    }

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
      const rawWithContracts = {
        ...mockRawSearchResult,
        symbols: [
          {
            ...mockRawSearchResult.symbols[0]!,
            hits: [
              {
                symbol: {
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
                  comment: 'Authenticate the current user.',
                  declarationText: 'class Auth',
                  returnTypeText: 'Auth',
                  returnTypeSupplement: 'Auth instance',
                  throwsText: 'AuthError',
                  throwsSupplement: 'AuthError',
                  returnPrincipalLogicalId: 'logical:Auth',
                  returnPrincipalRequiresUnwrap: false,
                },
                score: 100,
                startLine: 10,
                endLine: 20,
              },
            ],
          },
        ],
      }

      const mockProvider = {
        search: vi.fn().mockResolvedValue(rawWithContracts),
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      } as unknown as CodeGraphProvider

      const ctx: SdkHostContext = {
        kernel: {
          project: {
            getConfig: {
              execute: vi.fn().mockReturnValue(mockConfig),
            },
          },
        } as any,
        createGraphProvider: () => mockProvider,
      }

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
      const mockProvider = {
        search: vi.fn().mockResolvedValue(mockRawSearchResult),
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      } as unknown as CodeGraphProvider

      const ctx: SdkHostContext = {
        kernel: {
          project: {
            getConfig: {
              execute: vi.fn().mockReturnValue(mockConfig),
            },
          },
        } as any,
        createGraphProvider: () => mockProvider,
      }

      const result = await runGraphSearch(ctx, { query: 'Auth', limit: 1, provider: mockProvider })

      expect(result.symbols[0]!.selector).toBe('packages/core/src/auth.ts:class:Auth')
      expect(result.symbols[0]!.hits[0]!.symbol.selector).toBe(
        'packages/core/src/auth.ts:class:Auth',
      )
      expect(result.meta).toEqual({ limit: 1, hasMore: true })
      expect(result.otherMatches).toBeUndefined()
    })

    it('populates deduplicated cross-category otherMatches (up to 5 per non-requested category) when filtered', async () => {
      const primaryRaw = {
        ...mockRawSearchResult,
        files: [],
        specs: [],
        documents: [],
      }
      const secondaryRaw = {
        symbols: [],
        files: [
          {
            file: {
              workspace: 'core',
              path: 'core:src/auth.ts',
              projectRelativePath: 'packages/core/src/auth.ts',
            },
            score: 100,
            totalMatches: 7,
            omittedMatches: 0,
            matches: [
              // Duplicate on exact declaration line 10 of primary symbol Auth -> must be omitted
              {
                range: { startLine: 10, startColumn: 0, endLine: 10, endColumn: 4 },
                matchedText: 'Auth',
                matchKind: 'full-query',
                sourceToken: 'auth',
              },
              ...Array.from({ length: 6 }, (_, idx) => ({
                range: { startLine: 20 + idx, startColumn: 2, endLine: 20 + idx, endColumn: 6 },
                matchedText: `AuthUsage${idx}`,
                matchKind: 'full-query',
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
      const mockProvider = {
        search: searchFn,
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      } as unknown as CodeGraphProvider

      const ctx: SdkHostContext = {
        kernel: {
          project: {
            getConfig: {
              execute: vi.fn().mockReturnValue(mockConfig),
            },
          },
        } as any,
        createGraphProvider: () => mockProvider,
      }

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

    it('projects member symbol qualifiedName selectors and omits otherMatches when all 4 categories requested', async () => {
      const rawMember = {
        ...mockRawSearchResult,
        symbols: [
          {
            ...mockRawSearchResult.symbols[0]!,
            logicalTarget: {
              ...mockRawSearchResult.symbols[0]!.logicalTarget,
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
                symbol: {
                  ...mockRawSearchResult.symbols[0]!.hits[0]!.symbol,
                  name: 'read',
                  kind: 'method',
                  filePath: 'core:src/service.ts',
                  projectRelativePath: 'packages/core/src/service.ts',
                  line: 12,
                },
              },
            ],
          },
        ],
      }
      const mockProvider = {
        search: vi.fn().mockResolvedValue(rawMember),
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      } as unknown as CodeGraphProvider
      const ctx: SdkHostContext = {
        kernel: {
          project: {
            getConfig: {
              execute: vi.fn().mockReturnValue(mockConfig),
            },
          },
        } as any,
        createGraphProvider: () => mockProvider,
      }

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
