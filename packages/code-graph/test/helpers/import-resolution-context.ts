import {
  PackageImportResolver,
  type PackageManifestRecord,
  type PackageRegistry,
} from '../../src/application/services/package-import-resolver.js'
import {
  type ImportResolutionContext,
  type LanguageAdapter,
} from '../../src/domain/value-objects/language-adapter.js'
import {
  type PackageEcosystem,
  type ReExportLinkContext,
} from '../../src/domain/value-objects/language-adapter-facets.js'
import { type IndexSession } from '../../src/domain/value-objects/index-session.js'

/**
 * Optional test-only inputs accepted by {@link createImportResolutionContext}.
 */
export type TestImportResolutionContextInput = Pick<ImportResolutionContext, 'session'> &
  Partial<Omit<ImportResolutionContext, 'session'>> & {
    /** Optional shorthand map from package name to workspace name (wrapped into the adapter's ecosystem). */
    readonly packageToWorkspace?: ReadonlyMap<string, string>
    /** Optional explicit package registry. */
    readonly registry?: PackageRegistry
    /** Optional importing workspace name (defaults to `''`). */
    readonly importerWorkspace?: string
  }

/**
 * Converts a legacy flat `packageToWorkspace` map into a single-ecosystem {@link PackageRegistry}.
 * @param ecosystem - Ecosystem identifier of the adapter under test.
 * @param packageToWorkspace - Flat package name to workspace name map.
 * @param normalize - Optional ecosystem identity normalizer.
 * @returns An equivalent ecosystem-namespaced registry.
 */
function registryFromFlatMap(
  ecosystem: PackageEcosystem,
  packageToWorkspace: ReadonlyMap<string, string>,
  normalize?: (identity: string) => string,
): PackageRegistry {
  const byName = new Map<string, PackageManifestRecord[]>()
  for (const [name, workspace] of packageToWorkspace) {
    const normalizedName = normalize ? normalize(name) : name
    byName.set(normalizedName, [
      {
        ecosystem,
        name,
        normalizedName,
        packageRoot: `/${workspace}`,
        manifestPath: `/${workspace}/manifest`,
        workspaces: [workspace],
      },
    ])
  }
  return new Map([[ecosystem, byName]])
}

/**
 * Builds a complete {@link ImportResolutionContext} for tests that only care about a few members.
 *
 * Members that are not supplied default to an empty workspace list and to package helpers that
 * report `facet-absent`, which is what an adapter without package resolution would see. When an
 * adapter is given, the package helpers are the real {@link PackageImportResolver} bound to it,
 * so a test exercises the same lookup the indexer uses.
 * @param base - Members the test supplies; any member may be overridden.
 * @param adapter - Adapter whose `packageResolution` facet backs the package helpers.
 * @returns A context with every required member present.
 */
export function createImportResolutionContext(
  base: TestImportResolutionContextInput,
  adapter?: LanguageAdapter,
): ImportResolutionContext {
  const {
    packageToWorkspace,
    registry: explicitRegistry,
    importerWorkspace = '',
    ...contextBase
  } = base
  const workspaceCodeRoots = new Map(
    (contextBase.workspaces ?? []).map((ws) => [ws.name, ws.codeRoot]),
  )
  const facet = adapter?.packageResolution
  const registry: PackageRegistry =
    explicitRegistry ??
    (facet !== undefined && packageToWorkspace !== undefined
      ? registryFromFlatMap(facet.ecosystem, packageToWorkspace, facet.normalizeIdentity)
      : new Map())
  const helpers =
    adapter === undefined
      ? {
          packageEntryFiles: (): ReturnType<ImportResolutionContext['packageEntryFiles']> => ({
            status: 'unresolved',
            reason: 'facet-absent',
          }),
          resolvePackageExport: (): ReturnType<
            ImportResolutionContext['resolvePackageExport']
          > => ({
            status: 'unresolved',
            reason: 'facet-absent',
          }),
        }
      : new PackageImportResolver({
          session: contextBase.session,
          registry,
          workspaceCodeRoots,
        }).forAdapter(adapter, importerWorkspace)
  return {
    qualifiedNames: new Map(),
    workspaces: [],
    ...helpers,
    ...contextBase,
  }
}

/**
 * Builds a {@link ReExportLinkContext} backed by the real {@link PackageImportResolver} for adapter unit tests.
 * @param session - Indexed session.
 * @param adapter - Adapter whose `reExportLinking` facet is being tested.
 * @param packageToWorkspace - Optional flat package-to-workspace map wrapped in `adapter.packageResolution.ecosystem`.
 * @returns A complete `ReExportLinkContext`.
 */
export function createReExportLinkContext(
  session: IndexSession,
  adapter: LanguageAdapter,
  packageToWorkspace: ReadonlyMap<string, string> = new Map(),
): ReExportLinkContext {
  const facet = adapter.packageResolution
  const registry: PackageRegistry =
    facet !== undefined
      ? registryFromFlatMap(facet.ecosystem, packageToWorkspace, facet.normalizeIdentity)
      : new Map()
  const resolver = new PackageImportResolver({
    session,
    registry,
    workspaceCodeRoots: new Map(),
  })
  return {
    session,
    resolvePackageEntries: resolver.forReExportLinking(adapter),
  }
}
