import { describe, expect, it, vi } from 'vitest'
import {
  PackageImportResolver,
  type PackageManifestRecord,
  type PackageRegistry,
} from '../../../src/application/services/package-import-resolver.js'
import { type IndexSession } from '../../../src/domain/value-objects/index-session.js'
import { type LanguageAdapter } from '../../../src/domain/value-objects/language-adapter.js'
import {
  type PackageEcosystem,
  type PackageEntry,
  type PackageEntryRequest,
  type PackageResolutionFacet,
} from '../../../src/domain/value-objects/language-adapter-facets.js'
import {
  SymbolSpace,
  type PublicBinding,
} from '../../../src/domain/value-objects/symbol-reference.js'

interface FakeFile {
  readonly category: 'source' | 'test' | 'ignored'
}

/**
 * Builds a session double exposing only what the resolver reads.
 * @param files - Indexed files by workspace-prefixed path.
 * @param bindings - Public bindings available in the session.
 * @param declarations - Primary declaration symbol id by logical id.
 * @returns A session double and its `findSymbolsByName` spy.
 */
function fakeSession(
  files: Record<string, FakeFile>,
  bindings: readonly PublicBinding[],
  declarations: Record<string, string>,
): { readonly session: IndexSession; readonly findSymbolsByName: ReturnType<typeof vi.fn> } {
  const findSymbolsByName = vi.fn(() => [])
  const session = {
    getFileId: (path: string) => (files[path] === undefined ? undefined : 1),
    getFileCategory: (path: string) => files[path]?.category,
    findPublicBindings: (surface: string, exportedName: string, space: SymbolSpace) =>
      bindings.filter(
        (b) => b.surface === surface && b.exportedName === exportedName && b.space === space,
      ),
    getPrimaryDeclarationSymbolId: (logicalId: string) => declarations[logicalId],
    findSymbolsByName,
  } as unknown as IndexSession
  return { session, findSymbolsByName }
}

/**
 * Builds a public binding.
 * @param id - Binding id.
 * @param surface - Public surface.
 * @param exportedName - Exported spelling.
 * @param space - Symbol space.
 * @param targetId - Logical target.
 * @returns The binding.
 */
function binding(
  id: string,
  surface: string,
  exportedName: string,
  space: SymbolSpace,
  targetId: string | undefined,
): PublicBinding {
  return { id, surface, exportedName, space, targetId }
}

/**
 * Builds an adapter exposing a package resolution facet.
 * @param entries - Entries the facet returns.
 * @param matched - Package the facet matches, or undefined.
 * @param options - Optional ecosystem, normalizer, or spies.
 * @returns The adapter double.
 */
function adapterWith(
  entries: readonly PackageEntry[],
  matched: string | undefined,
  options?: {
    readonly ecosystem?: PackageEcosystem
    readonly normalizeIdentity?: (identity: string) => string
    readonly matchSpecifier?: PackageResolutionFacet['matchSpecifier']
    readonly entrySurface?: (request: PackageEntryRequest) => readonly PackageEntry[]
  },
): LanguageAdapter {
  const packageResolution: PackageResolutionFacet = {
    ecosystem: options?.ecosystem ?? 'npm',
    ...(options?.normalizeIdentity !== undefined
      ? { normalizeIdentity: options.normalizeIdentity }
      : {}),
    identity: () => undefined,
    prepare: () => undefined,
    matchSpecifier: options?.matchSpecifier ?? (() => matched),
    entrySurface: options?.entrySurface ?? (() => entries),
  }
  return { packageResolution } as unknown as LanguageAdapter
}

const ENTRY: PackageEntry = {
  filePath: 'code-graph:src/public.ts',
  surface: 'code-graph:src/public.ts',
}

/**
 * Builds a single-manifest registry for `@specd/code-graph` in `'npm'`.
 * @returns Registry map.
 */
function singleRegistry(): PackageRegistry {
  const record: PackageManifestRecord = {
    ecosystem: 'npm',
    name: '@specd/code-graph',
    normalizedName: '@specd/code-graph',
    packageRoot: '/repo/packages/code-graph',
    manifestPath: '/repo/packages/code-graph/package.json',
    workspaces: ['code-graph'],
  }
  return new Map([['npm', new Map([['@specd/code-graph', [record]]])]])
}

const DEFAULT_ROOTS = new Map([
  ['code-graph', '/repo/packages/code-graph'],
  ['sdk', '/repo/packages/sdk'],
])

describe('PackageImportResolver', () => {
  it('Given a name published by the entry, when resolved, then the target and step are returned', () => {
    const { session } = fakeSession(
      { 'code-graph:src/public.ts': { category: 'source' } },
      [binding('pub1', ENTRY.surface, 'SymbolNode', SymbolSpace.Type, 'logical:SymbolNode')],
      { 'logical:SymbolNode': 'code-graph:src/symbol-node.ts:interface:SymbolNode:1:1' },
    )
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter(adapterWith([ENTRY], '@specd/code-graph'), 'sdk')

    const result = helpers.resolvePackageExport({
      specifier: '@specd/code-graph',
      exportedName: 'SymbolNode',
      spaces: [SymbolSpace.Value, SymbolSpace.Type],
      fromFile: 'sdk:src/a.ts',
      localBindingId: 'local1',
    })

    expect(result).toEqual({
      status: 'resolved',
      targetLogicalId: 'logical:SymbolNode',
      targetSymbolId: 'code-graph:src/symbol-node.ts:interface:SymbolNode:1:1',
      entryFile: 'code-graph:src/public.ts',
      publicBindingId: 'pub1',
      step: { fromId: 'local1', toId: 'pub1', kind: 'import:package' },
    })
  })

  it('Given a unique internal symbol the entry does not publish, when resolved, then not-exported and no name search', () => {
    const { session, findSymbolsByName } = fakeSession(
      { 'code-graph:src/public.ts': { category: 'source' } },
      [],
      {},
    )
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter(adapterWith([ENTRY], '@specd/code-graph'), 'sdk')

    const result = helpers.resolvePackageExport({
      specifier: '@specd/code-graph',
      exportedName: 'Internal',
      spaces: [SymbolSpace.Value],
      fromFile: 'sdk:src/a.ts',
      localBindingId: 'local1',
    })

    expect(result).toEqual({ status: 'unresolved', reason: 'not-exported' })
    expect(findSymbolsByName).not.toHaveBeenCalled()
  })

  it('Given entries with different targets for a name, when resolved, then ambiguous', () => {
    const second: PackageEntry = {
      filePath: 'code-graph:src/other.ts',
      surface: 'code-graph:src/other.ts',
    }
    const { session } = fakeSession(
      {
        'code-graph:src/public.ts': { category: 'source' },
        'code-graph:src/other.ts': { category: 'source' },
      },
      [
        binding('a', ENTRY.surface, 'X', SymbolSpace.Value, 'logical:one'),
        binding('b', second.surface, 'X', SymbolSpace.Value, 'logical:two'),
      ],
      { 'logical:one': 's1', 'logical:two': 's2' },
    )
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter(adapterWith([ENTRY, second], '@specd/code-graph'), 'sdk')

    expect(
      helpers.resolvePackageExport({
        specifier: '@specd/code-graph',
        exportedName: 'X',
        spaces: [SymbolSpace.Value],
        fromFile: 'sdk:src/a.ts',
        localBindingId: 'l',
      }),
    ).toEqual({ status: 'unresolved', reason: 'ambiguous' })
  })

  it('Given a value and a type binding with different targets, when both spaces are asked, then ambiguous', () => {
    const { session } = fakeSession(
      { 'code-graph:src/public.ts': { category: 'source' } },
      [
        binding('a', ENTRY.surface, 'X', SymbolSpace.Value, 'logical:value'),
        binding('b', ENTRY.surface, 'X', SymbolSpace.Type, 'logical:type'),
      ],
      { 'logical:value': 's1', 'logical:type': 's2' },
    )
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter(adapterWith([ENTRY], '@specd/code-graph'), 'sdk')

    expect(
      helpers.resolvePackageExport({
        specifier: '@specd/code-graph',
        exportedName: 'X',
        spaces: [SymbolSpace.Value, SymbolSpace.Type],
        fromFile: 'sdk:src/a.ts',
        localBindingId: 'l',
      }),
    ).toEqual({ status: 'unresolved', reason: 'ambiguous' })
  })

  it('Given duplicate routes with the same target, when resolved, then the lowest binding id is used', () => {
    const { session } = fakeSession(
      { 'code-graph:src/public.ts': { category: 'source' } },
      [
        binding('z', ENTRY.surface, 'X', SymbolSpace.Value, 'logical:one'),
        binding('b', ENTRY.surface, 'X', SymbolSpace.Value, 'logical:one'),
      ],
      { 'logical:one': 's1' },
    )
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter(adapterWith([ENTRY], '@specd/code-graph'), 'sdk')

    const result = helpers.resolvePackageExport({
      specifier: '@specd/code-graph',
      exportedName: 'X',
      spaces: [SymbolSpace.Value],
      fromFile: 'sdk:src/a.ts',
      localBindingId: 'l',
    })

    expect(result.status === 'resolved' && result.publicBindingId).toBe('b')
  })

  it('Given a specifier no facet match, when entries are requested, then package-unknown', () => {
    const { session } = fakeSession({}, [], {})
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter(adapterWith([ENTRY], undefined), 'sdk')

    expect(helpers.packageEntryFiles('express')).toEqual({
      status: 'unresolved',
      reason: 'package-unknown',
    })
  })

  it('Given an adapter without the facet, when entries are requested, then facet-absent', () => {
    const { session } = fakeSession({}, [], {})
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter({} as unknown as LanguageAdapter, 'sdk')

    expect(helpers.packageEntryFiles('@specd/code-graph')).toEqual({
      status: 'unresolved',
      reason: 'facet-absent',
    })
  })

  it('Given only unindexed or test entries, when entries are requested, then no-entry-surface', () => {
    const testEntry: PackageEntry = {
      filePath: 'code-graph:test/x.ts',
      surface: 'code-graph:test/x.ts',
    }
    const missing: PackageEntry = {
      filePath: 'code-graph:src/missing.ts',
      surface: 'code-graph:src/missing.ts',
    }
    const { session } = fakeSession({ 'code-graph:test/x.ts': { category: 'test' } }, [], {})
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter(adapterWith([testEntry, missing], '@specd/code-graph'), 'sdk')

    expect(helpers.packageEntryFiles('@specd/code-graph')).toEqual({
      status: 'unresolved',
      reason: 'no-entry-surface',
    })
  })

  it('Given a binding whose target has no declaration, when resolved, then not-exported', () => {
    const { session } = fakeSession(
      { 'code-graph:src/public.ts': { category: 'source' } },
      [binding('a', ENTRY.surface, 'X', SymbolSpace.Value, 'logical:orphan')],
      {},
    )
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter(adapterWith([ENTRY], '@specd/code-graph'), 'sdk')

    expect(
      helpers.resolvePackageExport({
        specifier: '@specd/code-graph',
        exportedName: 'X',
        spaces: [SymbolSpace.Value],
        fromFile: 'sdk:src/a.ts',
        localBindingId: 'l',
      }),
    ).toEqual({ status: 'unresolved', reason: 'not-exported' })
  })

  it('Given the same name published by another workspace, when resolved, then only the matched package entry is used', () => {
    const decoySurface = 'legacy:src/public.ts'
    const { session } = fakeSession(
      {
        'code-graph:src/public.ts': { category: 'source' },
        [decoySurface]: { category: 'source' },
      },
      [
        binding('decoy', decoySurface, 'SymbolNode', SymbolSpace.Type, 'logical:Decoy'),
        binding('pub1', ENTRY.surface, 'SymbolNode', SymbolSpace.Type, 'logical:SymbolNode'),
      ],
      { 'logical:Decoy': 'legacy:decoy', 'logical:SymbolNode': 'code-graph:real' },
    )
    const helpers = new PackageImportResolver({
      session,
      registry: singleRegistry(),
      workspaceCodeRoots: DEFAULT_ROOTS,
    }).forAdapter(adapterWith([ENTRY], '@specd/code-graph'), 'sdk')

    const result = helpers.resolvePackageExport({
      specifier: '@specd/code-graph',
      exportedName: 'SymbolNode',
      spaces: [SymbolSpace.Type],
      fromFile: 'sdk:src/a.ts',
      localBindingId: 'local1',
    })

    expect(result).toMatchObject({ status: 'resolved', targetSymbolId: 'code-graph:real' })
  })

  it('Given packages in npm and pypi, when matchSpecifier runs for npm, then pypi identities are never passed', () => {
    const seenKnown: string[][] = []
    const npmRecord: PackageManifestRecord = {
      ecosystem: 'npm',
      name: 'utils',
      normalizedName: 'utils',
      packageRoot: '/repo/js-utils',
      manifestPath: '/repo/js-utils/package.json',
      workspaces: ['js-utils'],
    }
    const pyRecord: PackageManifestRecord = {
      ecosystem: 'pypi',
      name: 'py-only',
      normalizedName: 'py-only',
      packageRoot: '/repo/py-only',
      manifestPath: '/repo/py-only/pyproject.toml',
      workspaces: ['py-only'],
    }
    const registry: PackageRegistry = new Map([
      ['npm', new Map([['utils', [npmRecord]]])],
      ['pypi', new Map([['py-only', [pyRecord]]])],
    ])
    const { session } = fakeSession({ 'js-utils:src/index.ts': { category: 'source' } }, [], {})
    const adapter = adapterWith(
      [{ filePath: 'js-utils:src/index.ts', surface: 'js-utils:src/index.ts' }],
      'utils',
      {
        ecosystem: 'npm',
        matchSpecifier: (_spec, known) => {
          seenKnown.push([...known])
          return 'utils'
        },
      },
    )

    const resolver = new PackageImportResolver({
      session,
      registry,
      workspaceCodeRoots: new Map([['app', '/repo/app']]),
    })
    const res = resolver.forAdapter(adapter, 'app').packageEntryFiles('utils')

    expect(res.status).toBe('resolved')
    expect(seenKnown).toEqual([['utils']])
  })

  it('Given a real same-ecosystem collision, when disambiguated by own workspace, ancestor proximity, or unrelated importer, then it resolves or returns ambiguous-package', () => {
    const recA: PackageManifestRecord = {
      ecosystem: 'npm',
      name: 'shared',
      normalizedName: 'shared',
      packageRoot: '/repo/group-a/shared',
      manifestPath: '/repo/group-a/shared/package.json',
      workspaces: ['ws-a'],
    }
    const recB: PackageManifestRecord = {
      ecosystem: 'npm',
      name: 'shared',
      normalizedName: 'shared',
      packageRoot: '/repo/group-b/shared',
      manifestPath: '/repo/group-b/shared/package.json',
      workspaces: ['ws-b'],
    }
    const registry: PackageRegistry = new Map([['npm', new Map([['shared', [recA, recB]]])]])
    const roots = new Map([
      ['ws-a', '/repo/group-a/shared'],
      ['ws-a-child', '/repo/group-a/shared/sub'],
      ['ws-b', '/repo/group-b/shared'],
      ['ws-c', '/repo/other'],
    ])
    const { session } = fakeSession(
      {
        'ws-a:src/index.ts': { category: 'source' },
        'ws-b:src/index.ts': { category: 'source' },
      },
      [],
      {},
    )
    const adapter = adapterWith([], 'shared', {
      ecosystem: 'npm',
      entrySurface: (req) => [
        {
          filePath: `${req.workspaces[0]}:src/index.ts`,
          surface: `${req.workspaces[0]}:src/index.ts`,
        },
      ],
    })
    const resolver = new PackageImportResolver({ session, registry, workspaceCodeRoots: roots })

    // Own workspace wins
    expect(resolver.forAdapter(adapter, 'ws-a').packageEntryFiles('shared')).toMatchObject({
      status: 'resolved',
      workspaces: ['ws-a'],
    })
    // Ancestor codeRoot wins
    expect(resolver.forAdapter(adapter, 'ws-a-child').packageEntryFiles('shared')).toMatchObject({
      status: 'resolved',
      workspaces: ['ws-a'],
    })
    // Unrelated importer gets ambiguous-package
    expect(resolver.forAdapter(adapter, 'ws-c').packageEntryFiles('shared')).toEqual({
      status: 'unresolved',
      reason: 'ambiguous-package',
    })
    // Re-export linking helper enforces the exact same rule
    expect(resolver.forReExportLinking(adapter)('ws-c', 'shared')).toEqual({
      status: 'unresolved',
      reason: 'ambiguous-package',
    })
    expect(resolver.forReExportLinking(adapter)('ws-a', 'shared')).toMatchObject({
      status: 'resolved',
      workspaces: ['ws-a'],
    })
  })

  it('prefers the deeper ancestor codeRoot and handles ..-prefixed child directories, while ties return ambiguous-package', () => {
    const { session } = fakeSession(
      {
        'outer:src/index.ts': { category: 'source' },
        'inner:src/index.ts': { category: 'source' },
      },
      [],
      {},
    )
    const adapter = adapterWith([], 'shared', {
      ecosystem: 'npm',
      entrySurface: (req) =>
        req.workspaces.map((ws) => ({
          filePath: `${ws}:src/index.ts`,
          surface: `${ws}:src/index.ts`,
        })),
    })

    const deepResolver = new PackageImportResolver({
      session,
      registry: new Map([
        [
          'npm',
          new Map([
            [
              'shared',
              [
                {
                  ecosystem: 'npm',
                  name: 'shared',
                  normalizedName: 'shared',
                  packageRoot: '/repo',
                  manifestPath: '/repo/package.json',
                  workspaces: ['outer'],
                },
                {
                  ecosystem: 'npm',
                  name: 'shared',
                  normalizedName: 'shared',
                  packageRoot: '/repo/packages',
                  manifestPath: '/repo/packages/package.json',
                  workspaces: ['inner'],
                },
              ],
            ],
          ]),
        ],
      ]),
      workspaceCodeRoots: new Map([
        ['outer', '/repo'],
        ['inner', '/repo/packages'],
        ['child', '/repo/packages/..work'],
      ]),
    })

    expect(deepResolver.forAdapter(adapter, 'child').packageEntryFiles('shared')).toMatchObject({
      status: 'resolved',
      workspaces: ['inner'],
    })

    const tieResolver = new PackageImportResolver({
      session,
      registry: new Map([
        [
          'npm',
          new Map([
            [
              'shared',
              [
                {
                  ecosystem: 'npm',
                  name: 'shared',
                  normalizedName: 'shared',
                  packageRoot: '/repo/a',
                  manifestPath: '/repo/a/package.json',
                  workspaces: ['outer'],
                },
                {
                  ecosystem: 'npm',
                  name: 'shared',
                  normalizedName: 'shared',
                  packageRoot: '/repo/b',
                  manifestPath: '/repo/b/package.json',
                  workspaces: ['inner'],
                },
              ],
            ],
          ]),
        ],
      ]),
      workspaceCodeRoots: new Map([
        ['outer', '/repo'],
        ['inner', '/repo'],
        ['child', '/repo/sub'],
      ]),
    })

    expect(tieResolver.forAdapter(adapter, 'child').packageEntryFiles('shared')).toEqual({
      status: 'unresolved',
      reason: 'ambiguous-package',
    })
  })
})
