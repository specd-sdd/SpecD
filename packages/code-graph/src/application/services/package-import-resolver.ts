import { isAbsolute, relative } from 'node:path'
import { type IndexSession } from '../../domain/value-objects/index-session.js'
import { type LanguageAdapter } from '../../domain/value-objects/language-adapter.js'
import {
  type PackageEcosystem,
  type PackageEntry,
  type PackageEntryResolution,
  type PackageExportRequest,
  type PackageExportResolution,
} from '../../domain/value-objects/language-adapter-facets.js'

/**
 * One canonical package manifest and the workspaces that resolve to it.
 */
export interface PackageManifestRecord {
  /** Ecosystem this package belongs to. */
  readonly ecosystem: PackageEcosystem
  /** Representative raw package name as declared in the manifest or config override. */
  readonly name: string
  /** Normalized comparison key produced by `facet.normalizeIdentity` (or exact name). */
  readonly normalizedName: string
  /** Canonical directory path of the manifest (or workspace codeRoot for synthetic config override). */
  readonly packageRoot: string
  /** Canonical manifest file path, or synthetic key `config:<workspace>:<ecosystem>`. */
  readonly manifestPath: string
  /** Sorted workspace names claiming this manifest. */
  readonly workspaces: readonly string[]
}

/**
 * Ecosystem-namespaced registry mapping `ecosystem -> normalizedName -> distinct manifest records`.
 */
export type PackageRegistry = ReadonlyMap<
  PackageEcosystem,
  ReadonlyMap<string, readonly PackageManifestRecord[]>
>

/**
 * Dependencies of {@link PackageImportResolver}.
 */
export interface PackageImportResolverDeps {
  /** Run-scoped session holding files, declarations, and public bindings. */
  readonly session: IndexSession
  /** Ecosystem-namespaced, manifest-backed package registry for the run. */
  readonly registry: PackageRegistry
  /** Canonical codeRoot per configured workspace name, used for ancestor proximity disambiguation. */
  readonly workspaceCodeRoots: ReadonlyMap<string, string>
  /**
   * Adapters whose `packageResolution` facet failed during the run. They are treated as if they
   * did not provide the facet. The set may grow while the run is in progress.
   */
  readonly disabledPackageResolution?: ReadonlySet<LanguageAdapter>
}

/**
 * The two helpers handed to an adapter through `ImportResolutionContext`.
 */
export interface PackageImportHelpers {
  /** Matches a specifier to a package and returns its indexed, non-test entries. */
  readonly packageEntryFiles: (specifier: string) => PackageEntryResolution
  /** Resolves an exported name through the public bindings of the package entries. */
  readonly resolvePackageExport: (request: PackageExportRequest) => PackageExportResolution
}

/**
 * Returns whether `ancestor` contains `target` (both canonical filesystem paths).
 * @param ancestor - Canonical candidate ancestor directory.
 * @param target - Canonical target directory.
 * @returns True when `target` equals `ancestor` or lies strictly inside it.
 */
function isAncestorPath(ancestor: string, target: string): boolean {
  if (ancestor === target) return true
  const rel = relative(ancestor, target).replaceAll('\\', '/')
  return rel !== '' && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)
}

/**
 * Resolves package-specifier imports generically across ecosystems and manifests.
 *
 * The importing adapter's `packageResolution` facet supplies every language-specific fact
 * (ecosystem, optional identity normalization, which package a specifier names, and which
 * files that package publishes). This service isolates lookups by ecosystem, disambiguates
 * real same-ecosystem collisions by importer workspace or nearest ancestor `codeRoot`,
 * reads the public bindings of the resolved entries, and resolves the imported name. It
 * contains no language rules, performs no I/O, and never searches symbols by name.
 */
export class PackageImportResolver {
  /**
   * Creates a resolver bound to one indexing run.
   * @param deps - Session, ecosystem package registry, and workspace code roots of the run.
   */
  constructor(private readonly deps: PackageImportResolverDeps) {}

  /**
   * Builds the helpers bound to one importing adapter and importing workspace.
   * @param adapter - Adapter whose `packageResolution` facet is consulted.
   * @param importerWorkspace - Name of the workspace containing the importing file.
   * @returns The two context helpers.
   */
  forAdapter(adapter: LanguageAdapter, importerWorkspace: string): PackageImportHelpers {
    const packageEntryFiles = (specifier: string): PackageEntryResolution =>
      this.entryFiles(adapter, importerWorkspace, specifier)
    return {
      packageEntryFiles,
      resolvePackageExport: (request) => this.resolveExport(packageEntryFiles, request),
    }
  }

  /**
   * Builds the ecosystem-scoped, importer-aware package entry helper for `ReExportLinkContext`.
   * @param adapter - Adapter whose `reExportLinking` facet is running.
   * @returns Helper resolving non-relative re-export specifiers for a given importer workspace.
   */
  forReExportLinking(
    adapter: LanguageAdapter,
  ): (importerWorkspace: string, specifier: string) => PackageEntryResolution {
    return (importerWorkspace, specifier) => this.entryFiles(adapter, importerWorkspace, specifier)
  }

  /**
   * Disambiguates a real same-ecosystem collision between distinct manifests.
   * Prefers (1) the unique manifest claimed by `importerWorkspace`, else (2) the unique
   * manifest with the deepest ancestor `codeRoot` containing the importer's `codeRoot`.
   * @param records - Distinct conflicting manifest records.
   * @param importerWorkspace - Name of the importing workspace.
   * @returns The uniquely selected manifest record, or `undefined` when still ambiguous.
   */
  private disambiguateManifest(
    records: readonly PackageManifestRecord[],
    importerWorkspace: string,
  ): PackageManifestRecord | undefined {
    const ownMatches = records.filter((record) => record.workspaces.includes(importerWorkspace))
    if (ownMatches.length === 1) return ownMatches[0]
    if (ownMatches.length > 1) return undefined

    const importerRoot = this.deps.workspaceCodeRoots.get(importerWorkspace)
    if (importerRoot === undefined) return undefined

    let bestDepth = -1
    let bestRecords: PackageManifestRecord[] = []
    for (const record of records) {
      let recordBestDepth = -1
      for (const ws of record.workspaces) {
        const wsRoot = this.deps.workspaceCodeRoots.get(ws)
        if (wsRoot !== undefined && isAncestorPath(wsRoot, importerRoot)) {
          if (wsRoot.length > recordBestDepth) {
            recordBestDepth = wsRoot.length
          }
        }
      }
      if (recordBestDepth < 0) continue
      if (recordBestDepth > bestDepth) {
        bestDepth = recordBestDepth
        bestRecords = [record]
      } else if (recordBestDepth === bestDepth) {
        bestRecords.push(record)
      }
    }

    return bestRecords.length === 1 ? bestRecords[0] : undefined
  }

  /**
   * Matches the specifier to a known package within the adapter's ecosystem and keeps
   * the entries that can be used.
   * @param adapter - Importing adapter.
   * @param importerWorkspace - Name of the importing workspace.
   * @param specifier - Import specifier as written.
   * @returns The usable entries, or the reason there are none.
   */
  private entryFiles(
    adapter: LanguageAdapter,
    importerWorkspace: string,
    specifier: string,
  ): PackageEntryResolution {
    const facet =
      this.deps.disabledPackageResolution?.has(adapter) === true
        ? undefined
        : adapter.packageResolution
    if (facet === undefined) return { status: 'unresolved', reason: 'facet-absent' }
    const { session, registry } = this.deps
    const ecosystemMap = registry.get(facet.ecosystem)
    if (ecosystemMap === undefined || ecosystemMap.size === 0) {
      return { status: 'unresolved', reason: 'package-unknown' }
    }
    const knownPackages: string[] = []
    for (const records of ecosystemMap.values()) {
      const representative = records[0]?.name
      if (representative !== undefined) knownPackages.push(representative)
    }
    const matchedName = facet.matchSpecifier(specifier, knownPackages, session)
    if (matchedName === undefined) return { status: 'unresolved', reason: 'package-unknown' }
    const normalizedKey = facet.normalizeIdentity
      ? facet.normalizeIdentity(matchedName)
      : matchedName
    const records = ecosystemMap.get(normalizedKey)
    if (records === undefined || records.length === 0) {
      return { status: 'unresolved', reason: 'package-unknown' }
    }
    const selected =
      records.length === 1 ? records[0] : this.disambiguateManifest(records, importerWorkspace)
    if (selected === undefined) {
      return { status: 'unresolved', reason: 'ambiguous-package' }
    }
    const entries = facet
      .entrySurface({
        specifier,
        packageName: selected.name,
        packageRoot: selected.packageRoot,
        workspaces: selected.workspaces,
        session,
      })
      .filter(
        (entry: PackageEntry) =>
          session.getFileId(entry.filePath) !== undefined &&
          session.getFileCategory(entry.filePath) !== 'test',
      )
    if (entries.length === 0) return { status: 'unresolved', reason: 'no-entry-surface' }
    return {
      status: 'resolved',
      packageName: selected.name,
      packageRoot: selected.packageRoot,
      workspaces: selected.workspaces,
      entries,
    }
  }

  /**
   * Resolves an exported name through the public bindings of the package entries.
   * @param packageEntryFiles - Entry lookup bound to the importing adapter and workspace.
   * @param request - Specifier, exported name, symbol spaces, and step source.
   * @returns The resolved target with its provenance step, or the reason it is unresolved.
   */
  private resolveExport(
    packageEntryFiles: (specifier: string) => PackageEntryResolution,
    request: PackageExportRequest,
  ): PackageExportResolution {
    const resolution = packageEntryFiles(request.specifier)
    if (resolution.status === 'unresolved') return resolution
    const { session } = this.deps
    const hits: {
      readonly entry: PackageEntry
      readonly bindingId: string
      readonly target: string
    }[] = []
    for (const entry of resolution.entries) {
      for (const space of request.spaces) {
        for (const binding of session.findPublicBindings(
          entry.surface,
          request.exportedName,
          space,
        )) {
          if (binding.targetId === undefined) continue
          hits.push({ entry, bindingId: binding.id, target: binding.targetId })
        }
      }
    }
    if (hits.length === 0) return { status: 'unresolved', reason: 'not-exported' }
    const targets = new Set(hits.map((hit) => hit.target))
    if (targets.size > 1) return { status: 'unresolved', reason: 'ambiguous' }
    const [first] = [...hits].sort((left, right) => left.bindingId.localeCompare(right.bindingId))
    if (first === undefined) return { status: 'unresolved', reason: 'not-exported' }
    const targetSymbolId = session.getPrimaryDeclarationSymbolId(first.target)
    if (targetSymbolId === undefined) return { status: 'unresolved', reason: 'not-exported' }
    return {
      status: 'resolved',
      targetLogicalId: first.target,
      targetSymbolId,
      entryFile: first.entry.filePath,
      publicBindingId: first.bindingId,
      step: { fromId: request.localBindingId, toId: first.bindingId, kind: 'import:package' },
    }
  }
}
