import { type Spec, type SpecPath, type SpecRepository as SpecRepositoryPort } from '@specd/core'
import { SpecRepository } from '@specd/core/ports'

type PersistedState = Awaited<ReturnType<SpecRepositoryPort['readPersistedState']>>
type SpecPublication = Parameters<SpecRepositoryPort['publish']>[1]
type SpecMetadata = Parameters<SpecRepositoryPort['writeMetadataSnapshot']>[1]
type SpecArtifact = NonNullable<Awaited<ReturnType<SpecRepositoryPort['artifact']>>>
type ResolveFromPathResult = NonNullable<Awaited<ReturnType<SpecRepositoryPort['resolveFromPath']>>>
type SpecSearchResult = Awaited<ReturnType<SpecRepositoryPort['search']>>[number]
type SpecListOptions = Parameters<SpecRepositoryPort['list']>[1]
type SpecListEntry = Awaited<ReturnType<SpecRepositoryPort['list']>>['items'][number]
type ArtifactMeta = Awaited<ReturnType<SpecRepositoryPort['artifactMeta']>>
type SpecMetaOptions = Parameters<SpecRepositoryPort['artifactMeta']>[2]
type MetadataSnapshot = Awaited<ReturnType<SpecRepositoryPort['readMetadataSnapshot']>>
type PersistedSpecState = Parameters<SpecRepositoryPort['writePersistedState']>[1]

/**
 * Throws for a mock port method that graph indexing tests never call.
 *
 * @param method - SpecRepository method name.
 * @returns Never; always throws.
 */
function notImplemented(method: string): never {
  throw new Error(`not implemented: ${method}`)
}

/** Builds a paginated list envelope for mock spec repositories. */
export function makeListResult(specs: Spec[]) {
  const items = specs.map((spec) => ({
    workspace: spec.workspace,
    path: spec.name.toFsPath('/'),
    title: spec.name.toString().split('/').at(-1) ?? spec.name.toString(),
  }))
  return {
    items,
    meta: { total: items.length, count: items.length, limit: items.length },
  }
}

/**
 * Complete in-memory {@link SpecRepository} mock for graph indexing tests.
 *
 * Implements every port method. Indexing reads stay stubbed; unused writes throw.
 */
class MockSpecRepository extends SpecRepository {
  private readonly specs: Spec[]
  private readonly byPath: Map<string, Spec>
  private readonly metadataMap: Map<string, Record<string, unknown>>
  private readonly persistedState: PersistedState

  /**
   * Creates a mock repository bound to a synthetic workspace.
   *
   * @param specs - Specs returned by list/get.
   * @param metadataMap - Optional metadata keyed by spec name.
   * @param persistedState - Optional persisted semantic state.
   */
  constructor(
    specs: Spec[],
    metadataMap: Map<string, Record<string, unknown>>,
    persistedState: PersistedState,
  ) {
    super({ workspace: 'ws', ownership: 'owned', isExternal: false, configPath: '/tmp' })
    this.specs = specs
    this.byPath = new Map(specs.map((spec) => [spec.name.toFsPath('/'), spec]))
    this.metadataMap = metadataMap
    this.persistedState = persistedState
    this.get = this.get.bind(this)
    this.list = this.list.bind(this)
    this.count = this.count.bind(this)
    this.reindex = this.reindex.bind(this)
    this.artifact = this.artifact.bind(this)
    this.save = this.save.bind(this)
    this.publish = this.publish.bind(this)
    this.delete = this.delete.bind(this)
    this.readPersistedState = this.readPersistedState.bind(this)
    this.writePersistedState = this.writePersistedState.bind(this)
    this.artifactMeta = this.artifactMeta.bind(this)
    this.persistedStateMeta = this.persistedStateMeta.bind(this)
    this.generatedMetadataMeta = this.generatedMetadataMeta.bind(this)
    this.readMetadataSnapshot = this.readMetadataSnapshot.bind(this)
    this.writeMetadataSnapshot = this.writeMetadataSnapshot.bind(this)
    this.specFingerprint = this.specFingerprint.bind(this)
    this.search = this.search.bind(this)
    this.resolveFromPath = this.resolveFromPath.bind(this)
  }

  override async get(name: SpecPath): Promise<Spec | null> {
    return this.byPath.get(name.toFsPath('/')) ?? null
  }

  override async list(
    _prefix?: SpecPath,
    _options?: SpecListOptions,
  ): Promise<{
    items: readonly SpecListEntry[]
    meta: { total: number; count: number; limit: number }
  }> {
    return makeListResult(this.specs)
  }

  override async count(): Promise<number> {
    return this.specs.length
  }

  override async reindex(): Promise<void> {
    notImplemented('reindex')
  }

  override async artifact(_spec: Spec, _filename: string): Promise<SpecArtifact | null> {
    return { content: '# Spec Content' } as SpecArtifact
  }

  override async save(
    _spec: Spec,
    _artifact: SpecArtifact,
    _options?: { force?: boolean },
  ): Promise<void> {
    notImplemented('save')
  }

  override async publish(_spec: Spec, _publication: SpecPublication): Promise<void> {
    notImplemented('publish')
  }

  override async delete(_spec: Spec): Promise<void> {
    notImplemented('delete')
  }

  override async readPersistedState(
    _spec: Spec,
    _options?: { readonly lenientDependsOn?: boolean },
  ): Promise<PersistedState> {
    return this.persistedState
  }

  override async writePersistedState(
    _spec: Spec,
    _state: PersistedSpecState,
    _options: { readonly expectedRevision: string | null },
  ): Promise<NonNullable<PersistedState>> {
    return notImplemented('writePersistedState')
  }

  override async artifactMeta(
    _spec: Spec,
    _filename: string,
    _options?: SpecMetaOptions,
  ): Promise<ArtifactMeta> {
    return notImplemented('artifactMeta')
  }

  override async persistedStateMeta(
    _spec: Spec,
    options?: SpecMetaOptions,
  ): Promise<{ lastModified: string; hash?: string }> {
    return options?.includeHash === true
      ? { lastModified: new Date().toISOString(), hash: 'sha256:test' }
      : { lastModified: new Date().toISOString() }
  }

  override async generatedMetadataMeta(_spec: Spec, _options?: SpecMetaOptions): Promise<null> {
    return null
  }

  override async readMetadataSnapshot(spec: Spec): Promise<MetadataSnapshot> {
    const meta = this.metadataMap.get(spec.name.toString())
    if (meta === undefined) {
      return { kind: 'missing' as const, revision: null }
    }
    return { kind: 'present' as const, metadata: meta as never, revision: 'sha256:test' }
  }

  override async writeMetadataSnapshot(
    _spec: Spec,
    _metadata: SpecMetadata,
    _options: { readonly expectedRevision: string | null },
  ): Promise<MetadataSnapshot> {
    return notImplemented('writeMetadataSnapshot')
  }

  override async specFingerprint(_spec: Spec): Promise<string> {
    return notImplemented('specFingerprint')
  }

  override async search(
    _query: string,
    _options?: { limit?: number },
  ): Promise<SpecSearchResult[]> {
    return notImplemented('search')
  }

  override async resolveFromPath(
    _inputPath: string,
    _from?: SpecPath,
  ): Promise<ResolveFromPathResult | null> {
    return notImplemented('resolveFromPath')
  }
}

/** Creates a mock {@link SpecRepository} with list/get stamp APIs used by graph indexing. */
export function makeMockSpecRepository(
  specs: Spec[] = [],
  metadataMap: Map<string, Record<string, unknown>> = new Map(),
  persistedState: PersistedState = null,
): SpecRepositoryPort {
  return new MockSpecRepository(specs, metadataMap, persistedState)
}
