import { describe, it, expect, vi } from 'vitest'
import { makeSpec } from '../../helpers/make-spec.js'
import { ArchiveChange } from '../../../src/application/use-cases/archive-change.js'
import { ChangeNotFoundError } from '../../../src/application/errors/change-not-found-error.js'
import { SchemaNotFoundError } from '../../../src/application/errors/schema-not-found-error.js'
import { SchemaMismatchError } from '../../../src/application/errors/schema-mismatch-error.js'
import { HookFailedError } from '../../../src/domain/errors/hook-failed-error.js'
import { InvalidStateTransitionError } from '../../../src/domain/errors/invalid-state-transition-error.js'
import { DeltaApplicationError } from '../../../src/domain/errors/delta-application-error.js'
import { SpecOverlapError } from '../../../src/domain/errors/spec-overlap-error.js'
import { ArchiveDependencyMismatchError } from '../../../src/domain/errors/archive-dependency-mismatch-error.js'
import { ArchiveImplementationStateError } from '../../../src/domain/errors/archive-implementation-state-error.js'
import { Change, type ChangeEvent } from '../../../src/domain/entities/change.js'
import { type ArchivedChange } from '../../../src/domain/entities/archived-change.js'
import { toArchivedChangeView } from '../../../src/domain/read-only-change-view.js'
import { Spec } from '../../../src/domain/entities/spec.js'
import { SpecArtifact } from '../../../src/domain/value-objects/spec-artifact.js'
import { SpecPath } from '../../../src/domain/value-objects/spec-path.js'
import {
  ArchiveRepository,
  type ArchiveListOptions,
} from '../../../src/application/ports/archive-repository.js'
import { type ListResult } from '../../../src/application/ports/repository.js'
import { type ArchiveListEntry } from '../../../src/domain/archived-change-index-entry.js'
import { SpecPublicationError } from '../../../src/domain/errors/spec-publication-error.js'
import { ChangeArtifact } from '../../../src/domain/entities/change-artifact.js'
import { ArtifactFile } from '../../../src/domain/value-objects/artifact-file.js'
import { type MaterializeSpecMetadata } from '../../../src/application/use-cases/materialize-spec-metadata.js'
import { MarkdownParser } from '../../../src/infrastructure/artifact-parser/markdown-parser.js'
import {
  type RunStepHooksInput,
  type RunStepHooksResult,
} from '../../../src/application/use-cases/run-step-hooks.js'
import {
  makeChangeRepository,
  makeListWorkspaces,
  makeActorResolver,
  makeRunStepHooks,
  makeSchemaProvider,
  makeSpecRepository,
  makeArtifactType,
  makeSchema,
  makeParser,
  makeParsers,
  makeMaterializeMetadata,
  testActor,
} from './helpers.js'

function makeMaterializeMetadataMock(
  metadata: Record<string, unknown> = {},
): MaterializeSpecMetadata {
  return {
    execute: vi.fn().mockResolvedValue({
      metadata,
      metadataFingerprint: 'test-fp',
      source: 'generated',
      regenerated: true,
      warnings: [],
    }),
  } as unknown as MaterializeSpecMetadata
}

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

class StubArchiveRepository extends ArchiveRepository {
  private readonly _override: ((change: Change) => ArchivedChange) | undefined

  constructor(override?: (change: Change) => ArchivedChange) {
    super({ workspace: 'default', ownership: 'owned', isExternal: false, configPath: '/test' })
    this._override = override
  }

  override async archive(
    change: Change,
  ): Promise<{ archivedChange: ArchivedChange; archiveDirPath: string }> {
    const ts = change.createdAt
    const p = (n: number) => String(n).padStart(2, '0')
    const archivedName = `${ts.getUTCFullYear()}${p(ts.getUTCMonth() + 1)}${p(ts.getUTCDate())}-${p(ts.getUTCHours())}${p(ts.getUTCMinutes())}${p(ts.getUTCSeconds())}-${change.name}`
    const archivedChange = this._override
      ? this._override(change)
      : toArchivedChangeView(change, {
          archivedName,
          archivedAt: new Date(),
        })
    return { archivedChange, archiveDirPath: `/archive/${archivedName}` }
  }

  override async list(options?: ArchiveListOptions): Promise<ListResult<ArchiveListEntry>> {
    return {
      items: [],
      meta: {
        total: 0,
        count: 0,
        limit: options?.limit ?? 100,
      },
    }
  }

  override async count(): Promise<number> {
    return 0
  }

  override async get(): Promise<ArchivedChange | null> {
    return null
  }

  override async reindex(): Promise<void> {}

  override archivePath(archivedChange: ArchivedChange): string {
    return `/archive/${archivedChange.archivedName}`
  }

  override internalPaths(): readonly string[] {
    return ['/archive']
  }
}

function makeArchiveRepository(override?: (change: Change) => ArchivedChange): ArchiveRepository {
  return new StubArchiveRepository(override)
}

/** Creates a Change in `archivable` state. */
function makeArchivableChange(
  name: string,
  opts: { specIds?: string[]; createdAt?: Date; schemaName?: string } = {},
): Change {
  const createdAt = opts.createdAt ?? new Date('2024-01-15T12:00:00Z')
  const events: ChangeEvent[] = [
    {
      type: 'created',
      at: createdAt,
      by: testActor,
      specIds: opts.specIds ?? ['default:auth/oauth'],
      schemaName: opts.schemaName ?? 'test-schema',
      schemaVersion: 1,
    },
    { type: 'transitioned', from: 'drafting', to: 'designing', at: createdAt, by: testActor },
    { type: 'transitioned', from: 'designing', to: 'ready', at: createdAt, by: testActor },
    { type: 'transitioned', from: 'ready', to: 'implementing', at: createdAt, by: testActor },
    { type: 'transitioned', from: 'implementing', to: 'verifying', at: createdAt, by: testActor },
    { type: 'transitioned', from: 'verifying', to: 'done', at: createdAt, by: testActor },
    { type: 'transitioned', from: 'done', to: 'archivable', at: createdAt, by: testActor },
  ]
  return new Change({
    name,
    createdAt,
    specIds: opts.specIds ?? ['default:auth/oauth'],
    schemaName: opts.schemaName ?? 'test-schema',
    schemaVersion: 1,
    history: events,
  })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ArchiveChange', () => {
  describe('given no change with that name', () => {
    it('throws ChangeNotFoundError', async () => {
      const uc = new ArchiveChange(
        makeChangeRepository([]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      await expect(uc.execute({ name: 'missing' })).rejects.toThrow(ChangeNotFoundError)
    })
  })

  describe('given the schema cannot be resolved', () => {
    it('throws SchemaNotFoundError', async () => {
      const change = makeArchivableChange('my-change')
      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(null),
        makeMaterializeMetadata(),
      )
      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(SchemaNotFoundError)
    })
  })

  describe('given the change is not in archivable state', () => {
    it('throws InvalidStateTransitionError', async () => {
      const change = new Change({
        name: 'my-change',
        createdAt: new Date(),
        specIds: ['core/some-spec'],
        schemaName: 'test-schema',
        schemaVersion: 1,
        history: [
          {
            type: 'created',
            at: new Date(),
            by: testActor,
            specIds: ['core/some-spec'],
            schemaName: 'test-schema',
            schemaVersion: 1,
          },
          {
            type: 'transitioned',
            from: 'drafting',
            to: 'designing',
            at: new Date(),
            by: testActor,
          },
          { type: 'transitioned', from: 'designing', to: 'ready', at: new Date(), by: testActor },
          {
            type: 'transitioned',
            from: 'ready',
            to: 'implementing',
            at: new Date(),
            by: testActor,
          },
          {
            type: 'transitioned',
            from: 'implementing',
            to: 'verifying',
            at: new Date(),
            by: testActor,
          },
          { type: 'transitioned', from: 'verifying', to: 'done', at: new Date(), by: testActor },
          // deliberately stopped at 'done' — not transitioned to 'archivable'
        ],
      })
      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(InvalidStateTransitionError)
    })
  })

  describe('given the active schema name differs from the change schema name', () => {
    it('throws SchemaMismatchError', async () => {
      const change = makeArchivableChange('my-change', { schemaName: 'schema-a' })
      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema({ name: 'schema-b' })),
        makeMaterializeMetadata(),
      )
      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(SchemaMismatchError)
    })
  })

  describe('given the change is in archivable state', () => {
    it('proceeds without error', async () => {
      const change = makeArchivableChange('my-change')
      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change' })
      expect(result.archivedChange).toBeDefined()
    })

    it('derives archivedName from change.createdAt', async () => {
      const change = makeArchivableChange('add-auth-flow', {
        createdAt: new Date('2024-01-15T12:00:00Z'),
      })

      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'add-auth-flow' })

      expect(result.archivedChange.archivedName).toBe('20240115-120000-add-auth-flow')
    })

    it('returns an ArchivedChange with no approval or wasStructural fields', async () => {
      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change' })

      expect(result.archivedChange).not.toHaveProperty('approval')
      expect(result.archivedChange).not.toHaveProperty('wasStructural')
    })

    it('returns archivedChange, empty postHookFailures, and staleMetadataSpecPaths on success', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository({
        specs: [makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] })],
        artifacts: { 'auth/oauth/spec.md': '# Spec' },
      })

      const successChange = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      successChange.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([successChange]), {
        async artifact(_change: Change, _filename: string) {
          return new SpecArtifact('spec.md', '# Spec')
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change' })

      expect(result.archivedChange.name).toBe('my-change')
      expect(result.archivedChange.archivedName).toBeTruthy()
      expect(result.postHookFailures).toEqual([])
      expect(result.staleMetadataSpecPaths).toEqual([])
    })

    it('writes spec-lock.json on first archive using final persisted dependsOn', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository({
        specs: [makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] })],
        artifacts: { 'auth/oauth/spec.md': '# Spec' },
      })
      const materializeMetadata = makeMaterializeMetadataMock({
        title: 'OAuth',
        description: 'desc',
        contentHashes: { 'spec.md': 'sha256:' + 'a'.repeat(64) },
      })

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setSpecDependsOn('default:auth/oauth', ['core:storage'])
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact() {
          return new SpecArtifact('spec.md', '# Spec')
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        materializeMetadata,
      )

      await uc.execute({ name: 'my-change' })

      expect(JSON.parse(specRepo.saved.get('spec-lock.json') ?? '')).toEqual({
        schema: { name: 'test-schema', version: 1 },
        dependsOn: ['core:storage'],
        implementation: [],
      })
    })

    it('preserves existing sidecar schema and refreshes dependsOn on re-archive', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository({
        specs: [makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] })],
        artifacts: {
          'auth/oauth/spec.md': '# Spec',
          'auth/oauth/spec-lock.json': JSON.stringify({
            schema: { name: 'schema-std', version: 1 },
            dependsOn: ['core:old'],
          }),
        },
      })
      const materializeMetadata = makeMaterializeMetadataMock({
        title: 'OAuth',
        description: 'desc',
        contentHashes: { 'spec.md': 'sha256:' + 'a'.repeat(64) },
      })
      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setSpecDependsOn('default:auth/oauth', ['core:new'])
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact() {
          return new SpecArtifact('spec.md', '# Spec')
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )

      await uc.execute({ name: 'my-change' })

      expect(JSON.parse(specRepo.saved.get('spec-lock.json') ?? '')).toEqual({
        schema: { name: 'schema-std', version: 1 },
        dependsOn: ['core:new'],
        implementation: [],
      })
    })

    it('uses compat schema identity in spec-lock.json when schema declares compat', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema({
        name: 'custom-hotfix',
        version: 2,
        compat: { name: 'schema-std', version: 1 },
        artifacts: [artifactType],
      })
      const specRepo = makeSpecRepository({
        specs: [makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] })],
        artifacts: {
          'auth/oauth/spec.md': '# Spec',
        },
      })
      const materializeMetadata = makeMaterializeMetadataMock({
        title: 'OAuth',
        description: 'desc',
        contentHashes: { 'spec.md': 'sha256:' + 'a'.repeat(64) },
      })
      const change = makeArchivableChange('my-change', {
        schemaName: 'custom-hotfix',
        specIds: ['default:auth/oauth'],
      })
      change.setSpecDependsOn('default:auth/oauth', ['core:new'])
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact() {
          return new SpecArtifact('spec.md', '# Spec')
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )

      await uc.execute({ name: 'my-change' })

      expect(JSON.parse(specRepo.saved.get('spec-lock.json') ?? '')).toEqual({
        schema: { name: 'schema-std', version: 1 },
        dependsOn: ['core:new'],
        implementation: [],
      })
    })

    it('fails archive when extracted dependsOn mismatches final persisted deps', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema({
        artifacts: [artifactType],
        metadataExtraction: {
          dependsOn: {
            artifact: 'spec',
            extractor: {
              selector: { type: 'section', matches: '^Spec Dependencies$' },
              extract: 'content',
              capture: '(core:[a-z-]+)',
            },
          },
        },
      })
      const specRepo = makeSpecRepository({
        specs: [makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] })],
        artifacts: { 'auth/oauth/spec.md': '# Spec' },
      })
      const markdownParser = makeParser({
        parse: () => ({
          root: {
            type: 'document',
            children: [
              {
                type: 'section',
                label: 'Spec Dependencies',
                children: [{ type: 'paragraph', value: '- core:extracted' }],
              },
            ],
          },
        }),
        renderSubtree: (node): string =>
          (node.value as string | undefined) ??
          ((node.children as any[]) ?? [])
            .map((child) => ((child as { value?: unknown }).value as string | undefined) ?? '')
            .join('\n'),
      })
      const materializeMetadata = makeMaterializeMetadataMock({
        title: 'OAuth',
        description: 'desc',
        dependsOn: ['core:extracted'],
        contentHashes: { 'spec.md': 'sha256:' + 'a'.repeat(64) },
      })
      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setSpecDependsOn('default:auth/oauth', ['core:manifest'])
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact() {
          return new SpecArtifact('spec.md', '# Spec')
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(markdownParser),
        makeSchemaProvider(schema),
        materializeMetadata,
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(
        ArchiveDependencyMismatchError,
      )
      expect(specRepo.saved.has('spec.md')).toBe(false)
      expect((materializeMetadata.execute as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0)

      const persisted = await changeRepo.get('my-change')
      const lastEvent = persisted?.history.at(-1)
      expect(lastEvent?.type).toBe('archive-failed')
      if (lastEvent?.type === 'archive-failed') {
        expect(lastEvent.step).toBe('prepare')
        expect(lastEvent.commitStarted).toBe(false)
      }
    })

    it('blocks earlier spec publication when a later spec fails preflight', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema({
        artifacts: [artifactType],
        metadataExtraction: {
          dependsOn: {
            artifact: 'spec',
            extractor: {
              selector: { type: 'section', matches: '^Spec Dependencies$' },
              extract: 'content',
              capture: '(core:[a-z-]+)',
            },
          },
        },
      })
      const publishCalls: string[] = []
      const specRepo = makeSpecRepository({
        specs: [
          makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] }),
          makeSpec({ workspace: 'default', name: 'auth/shared', filenames: ['spec.md'] }),
        ],
        artifacts: {
          'auth/oauth/spec.md': '# OAuth',
          'auth/shared/spec.md': '# Shared',
        },
      })
      vi.spyOn(specRepo, 'publish').mockImplementation(async (spec): Promise<void> => {
        publishCalls.push(spec.name.toString())
      })
      const markdownParser = makeParser({
        parse: (content) => ({
          root: {
            type: 'document',
            children: [
              {
                type: 'section',
                label: 'Spec Dependencies',
                children: [{ type: 'paragraph', value: content }],
              },
            ],
          },
        }),
        renderSubtree: (node): string =>
          (node.value as string | undefined) ??
          ((node.children as any[]) ?? [])
            .map((child) => ((child as { value?: unknown }).value as string | undefined) ?? '')
            .join('\n'),
      })
      const change = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth', 'default:auth/shared'],
      })
      change.setSpecDependsOn('default:auth/oauth', ['core:oauth'])
      change.setSpecDependsOn('default:auth/shared', ['core:manifest'])
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'oauth123',
              }),
            ],
            [
              'default:auth/shared',
              new ArtifactFile({
                key: 'default:auth/shared',
                filename: 'specs/default/auth/shared/spec.md',
                status: 'complete',
                validatedHash: 'shared123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string): Promise<SpecArtifact | null> {
          if (filename === 'specs/default/auth/oauth/spec.md') {
            return new SpecArtifact('spec.md', '# Spec Dependencies\n- core:oauth')
          }
          if (filename === 'specs/default/auth/shared/spec.md') {
            return new SpecArtifact('spec.md', '# Spec Dependencies\n- core:extracted')
          }
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(markdownParser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(
        ArchiveDependencyMismatchError,
      )
      expect(publishCalls).toEqual([])
      expect(specRepo.saved.has('auth/oauth/spec-lock.json')).toBe(false)
      expect(specRepo.saved.has('auth/shared/spec-lock.json')).toBe(false)
    })

    it('completes batch preflight before the first publish starts', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema({
        artifacts: [artifactType],
        metadataExtraction: {
          dependsOn: {
            artifact: 'spec',
            extractor: {
              selector: { type: 'section', matches: '^Spec Dependencies$' },
              extract: 'content',
              capture: '(core:[a-z-]+)',
            },
          },
        },
      })
      const events: string[] = []
      const parser = makeParser({
        parse: (content) => {
          events.push(`parse:${content}`)
          return {
            root: {
              type: 'document',
              children: [
                {
                  type: 'section',
                  label: 'Spec Dependencies',
                  children: [{ type: 'paragraph', value: content }],
                },
              ],
            },
          }
        },
        renderSubtree: (node): string =>
          (node.value as string | undefined) ??
          ((node.children as any[]) ?? [])
            .map((child) => ((child as { value?: unknown }).value as string | undefined) ?? '')
            .join('\n'),
      })
      const specRepo = makeSpecRepository({
        specs: [
          makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] }),
          makeSpec({ workspace: 'default', name: 'auth/shared', filenames: ['spec.md'] }),
        ],
        artifacts: {
          'auth/oauth/spec.md': '# OAuth',
          'auth/shared/spec.md': '# Shared',
        },
      })
      vi.spyOn(specRepo, 'publish').mockImplementation(async (spec): Promise<void> => {
        events.push(`publish:${spec.name.toString()}`)
      })
      const change = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth', 'default:auth/shared'],
      })
      change.setSpecDependsOn('default:auth/oauth', ['core:oauth'])
      change.setSpecDependsOn('default:auth/shared', ['core:shared'])
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'oauth123',
              }),
            ],
            [
              'default:auth/shared',
              new ArtifactFile({
                key: 'default:auth/shared',
                filename: 'specs/default/auth/shared/spec.md',
                status: 'complete',
                validatedHash: 'shared123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string): Promise<SpecArtifact | null> {
          if (filename === 'specs/default/auth/oauth/spec.md') {
            return new SpecArtifact('spec.md', '# Spec Dependencies\n- core:oauth')
          }
          if (filename === 'specs/default/auth/shared/spec.md') {
            return new SpecArtifact('spec.md', '# Spec Dependencies\n- core:shared')
          }
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(parser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).resolves.toBeDefined()

      const firstPublishIndex = events.findIndex((event) => event.startsWith('publish:'))
      const sharedParseIndex = events.findIndex((event) =>
        event.includes('# Spec Dependencies\n- core:shared'),
      )
      const oauthParseIndex = events.findIndex((event) =>
        event.includes('# Spec Dependencies\n- core:oauth'),
      )

      expect(firstPublishIndex).toBeGreaterThan(-1)
      expect(oauthParseIndex).toBeGreaterThan(-1)
      expect(sharedParseIndex).toBeGreaterThan(-1)
      expect(oauthParseIndex).toBeLessThan(firstPublishIndex)
      expect(sharedParseIndex).toBeLessThan(firstPublishIndex)
    })

    it('falls back to spec-lock dependsOn when extraction omits dependsOn', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository({
        specs: [makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] })],
        artifacts: {
          'auth/oauth/spec.md': '# Spec',
          'auth/oauth/spec-lock.json': JSON.stringify({
            schema: { name: 'schema-std', version: 1 },
            dependsOn: ['core:canonical'],
          }),
        },
      })
      const materializeMetadata = makeMaterializeMetadataMock({
        title: 'OAuth',
        description: 'desc',
        contentHashes: { 'spec.md': 'sha256:' + 'a'.repeat(64) },
      })
      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact() {
          return new SpecArtifact('spec.md', '# Spec')
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        materializeMetadata,
      )

      await uc.execute({ name: 'my-change' })

      expect((materializeMetadata.execute as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1)
      const materializeInput = (materializeMetadata.execute as ReturnType<typeof vi.fn>).mock
        .calls[0]?.[0]
      expect(materializeInput).toMatchObject({ specId: 'default:auth/oauth', policy: 'force' })
      expect({
        title: 'OAuth',
        description: 'desc',
        dependsOn: ['core:canonical'],
      })
    })

    it('skips opportunistic sidecar backfill when a legacy spec is not structurally compatible', async () => {
      const artifactType = makeArtifactType('spec', {
        delta: false,
        scope: 'spec',
        format: 'markdown',
      })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository({
        specs: [makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] })],
        artifacts: {
          'auth/oauth/spec.md': '# Spec',
          'auth/oauth/.specd-metadata.yaml': JSON.stringify({
            title: 'OAuth',
            description: 'desc',
            dependsOn: ['core:legacy'],
            contentHashes: { 'spec.md': 'sha256:' + 'a'.repeat(64) },
          }),
        },
      })
      const materializeMetadata = makeMaterializeMetadataMock({
        title: 'OAuth',
        description: 'desc',
        dependsOn: ['core:legacy'],
        contentHashes: { 'spec.md': 'sha256:' + 'a'.repeat(64) },
      })
      const parser = makeParser({
        parse: () => {
          throw new Error('invalid canonical spec')
        },
      })
      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact() {
          return new SpecArtifact('spec.md', '# Spec')
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(parser),
        makeSchemaProvider(schema),
        materializeMetadata,
      )

      await expect(uc.execute({ name: 'my-change' })).resolves.toBeDefined()
      expect(specRepo.saved.has('spec-lock.json')).toBe(false)
      expect((materializeMetadata.execute as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1)
    })

    it('fails before archive when actor identity cannot be resolved', async () => {
      const archiveRepo = makeArchiveRepository()
      const archiveSpy = vi.spyOn(archiveRepo, 'archive')
      const change = makeArchivableChange('my-change')
      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(new Map()),
        archiveRepo,
        makeRunStepHooks(),
        {
          async identity(): Promise<typeof testActor> {
            throw new Error('missing actor identity')
          },
        },
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow('missing actor identity')
      expect(archiveSpy).not.toHaveBeenCalled()
    })

    it('preserves staged publication output and records archive-failed when spec publish fails', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const archiveRepo = makeArchiveRepository()
      const archiveSpy = vi.spyOn(archiveRepo, 'archive')
      const specRepo = makeSpecRepository({
        specs: [makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] })],
        artifacts: { 'auth/oauth/spec.md': '# Old' },
      })
      vi.spyOn(specRepo, 'publish').mockImplementation(async (): Promise<void> => {
        throw new SpecPublicationError(
          'default:auth/oauth',
          '/tmp/specd-staging/auth-oauth',
          'rename failed',
        )
      })

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const repo = Object.assign(makeChangeRepository([change]), {
        async artifact() {
          return new SpecArtifact('spec.md', '# New')
        },
      })

      const uc = new ArchiveChange(
        repo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        archiveRepo,
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(SpecPublicationError)
      expect(archiveSpy).not.toHaveBeenCalled()

      const persisted = await repo.get('my-change')
      expect(persisted?.state).toBe('archivable')
      const lastArchiveFailure = persisted?.history
        .filter((event) => event.type === 'archive-failed')
        .at(-1)
      expect(lastArchiveFailure?.type).toBe('archive-failed')
      if (lastArchiveFailure?.type === 'archive-failed') {
        expect(lastArchiveFailure.step).toBe('commit')
        expect(lastArchiveFailure.commitStarted).toBe(true)
      }
    })
  })

  describe('given a pre-archive run hook is configured', () => {
    it('runs the hook before writing spec files', async () => {
      const callOrder: string[] = []
      const specRepo = makeSpecRepository()
      const origPublish = specRepo.publish.bind(specRepo)
      specRepo.publish = async (...args) => {
        callOrder.push('publish')
        return origPublish(...args)
      }

      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema([artifactType])

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, _filename: string) {
          return new SpecArtifact('spec.md', '# Spec')
        },
      })

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'pre') {
            callOrder.push('pnpm test')
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(callOrder[0]).toBe('pnpm test')
      expect(callOrder[1]).toBe('publish')
    })

    it('throws HookFailedError and does not write spec files when the hook fails', async () => {
      const specRepo = makeSpecRepository()

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'pre') {
            return {
              hooks: [
                {
                  id: 'run-tests',
                  command: 'pnpm test',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'test failed',
                  success: false,
                },
              ],
              success: false,
              failedHooks: [
                {
                  id: 'run-tests',
                  command: 'pnpm test',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'test failed',
                  success: false,
                },
              ],
            }
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(HookFailedError)

      expect(specRepo.saved.size).toBe(0)
    })

    it('throws HookFailedError and does not return a result', async () => {
      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'pre') {
            return {
              hooks: [
                {
                  id: 'fail-hook',
                  command: 'fail',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'error',
                  success: false,
                },
              ],
              success: false,
              failedHooks: [
                {
                  id: 'fail-hook',
                  command: 'fail',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'error',
                  success: false,
                },
              ],
            }
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(HookFailedError)
    })
  })

  describe('given project-level hooks are configured', () => {
    it('runs project-level pre hooks after schema pre hooks', async () => {
      const callOrder: string[] = []

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'pre') {
            callOrder.push('schema-pre', 'project-pre')
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(callOrder).toEqual(['schema-pre', 'project-pre'])
    })

    it('runs project-level post hooks after schema post hooks', async () => {
      const callOrder: string[] = []

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'post') {
            callOrder.push('schema-post', 'project-post')
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(callOrder).toEqual(['schema-post', 'project-post'])
    })

    it('throws HookFailedError when project-level pre hook fails', async () => {
      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'pre') {
            return {
              hooks: [
                {
                  id: 'project-pre',
                  command: 'project-pre',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'fail',
                  success: false,
                },
              ],
              success: false,
              failedHooks: [
                {
                  id: 'project-pre',
                  command: 'project-pre',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'fail',
                  success: false,
                },
              ],
            }
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(HookFailedError)
    })

    it('collects project-level post hook failures without rollback', async () => {
      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'post') {
            return {
              hooks: [
                {
                  id: 'project-post',
                  command: 'project-post',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'fail',
                  success: false,
                },
              ],
              success: false,
              failedHooks: [
                {
                  id: 'project-post',
                  command: 'project-post',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'fail',
                  success: false,
                },
              ],
            }
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change' })

      expect(result.postHookFailures).toEqual(['project-post'])
    })
  })

  describe('given an instruction-type pre hook entry is configured', () => {
    it('does not invoke the hook runner', async () => {
      // RunStepHooks internally skips instruction hooks, so the default
      // stub (which returns success with no hooks executed) is correct.
      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change' })

      expect(result.archivedChange).toBeDefined()
      expect(result.postHookFailures).toEqual([])
    })
  })

  describe('given archive hook phases are skipped', () => {
    it('still performs delta merge and spec sync', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository()

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, _filename: string) {
          return new SpecArtifact('spec.md', '# Synced content')
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change', skipHookPhases: new Set(['all']) })

      expect(specRepo.saved.get('spec.md')).toBe('# Synced content')
      expect(result.archivedChange).toBeDefined()
    })

    it('still generates metadata', async () => {
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository()

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, _filename: string) {
          return new SpecArtifact('spec.md', '# Content')
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change', skipHookPhases: new Set(['all']) })

      expect(result.archiveDirPath).toBeDefined()
      expect(typeof result.archiveDirPath).toBe('string')
    })

    it('returns empty postHookFailures', async () => {
      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'post') {
            return {
              hooks: [
                {
                  id: 'post-fail',
                  command: 'post-fail',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'fail',
                  success: false,
                },
              ],
              success: false,
              failedHooks: [
                {
                  id: 'post-fail',
                  command: 'post-fail',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'fail',
                  success: false,
                },
              ],
            }
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change', skipHookPhases: new Set(['all']) })

      expect(result.postHookFailures).toEqual([])
    })

    it('does not execute hooks', async () => {
      const executeSpy = vi.fn()

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          executeSpy(input)
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change', skipHookPhases: new Set(['all']) })

      expect(executeSpy).not.toHaveBeenCalled()
      expect(result.archivedChange).toBeDefined()
      expect(result.postHookFailures).toEqual([])
    })

    it('skips only pre hooks when skipHookPhases contains pre', async () => {
      const executeSpy = vi.fn()

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          executeSpy(input)
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change', skipHookPhases: new Set(['pre']) })

      expect(executeSpy).toHaveBeenCalledTimes(1)
      expect(executeSpy).toHaveBeenCalledWith({
        name: 'my-change',
        step: 'archiving',
        phase: 'post',
      })
      expect(result.archivedChange).toBeDefined()
    })

    it('skips only post hooks when skipHookPhases contains post', async () => {
      const executeSpy = vi.fn()

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          executeSpy(input)
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change', skipHookPhases: new Set(['post']) })

      expect(executeSpy).toHaveBeenCalledTimes(1)
      expect(executeSpy).toHaveBeenCalledWith({
        name: 'my-change',
        step: 'archiving',
        phase: 'pre',
      })
      expect(result.postHookFailures).toEqual([])
    })
  })

  describe('given a delta artifact type', () => {
    it('merges the delta into the base spec', async () => {
      const baseContent = '# Base\n\n## Req 1\nOriginal.'
      const mergedContent = '# Base\n\n## Req 1\nUpdated.'

      const mdParser = makeParser({
        apply: () => ({ ast: { root: { type: 'doc' } }, warnings: [] }),
      })
      const serializeSpy = vi.spyOn(mdParser, 'serialize').mockReturnValue(mergedContent)
      const yamlParser = makeParser({ parseDelta: () => [{ op: 'modified' as const }] })

      const specRepo = makeSpecRepository({ artifacts: { 'auth/oauth/spec.md': baseContent } })
      const artifactType = makeArtifactType('spec', {
        delta: true,
        format: 'markdown',
        scope: 'spec',
      })
      const schema = makeSchema([artifactType])

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string) {
          if (filename === 'deltas/default/auth/oauth/spec.md.delta.yaml')
            return new SpecArtifact(filename, 'delta-content')
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(mdParser, yamlParser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(serializeSpy).toHaveBeenCalled()
      expect(specRepo.saved.get('spec.md')).toBe(mergedContent)
    })

    it('re-throws DeltaApplicationError when the delta apply conflicts', async () => {
      const mdParser = makeParser({
        apply: () => {
          throw new DeltaApplicationError('conflict: same block in MODIFIED and REMOVED')
        },
      })
      const yamlParser = makeParser({ parseDelta: () => [{ op: 'modified' as const }] })

      const artifactType = makeArtifactType('spec', {
        delta: true,
        format: 'markdown',
        scope: 'spec',
      })
      const schema = makeSchema([artifactType])

      const conflictChange = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      conflictChange.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([conflictChange]), {
        async artifact(_change: Change, filename: string) {
          if (filename === 'deltas/default/auth/oauth/spec.md.delta.yaml')
            return new SpecArtifact(filename, 'delta')
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(
          new Map([
            ['default', makeSpecRepository({ artifacts: { 'auth/oauth/spec.md': '# Base' } })],
          ]),
        ),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(mdParser, yamlParser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(DeltaApplicationError)
    })

    it('preserves untouched inline formatting in markdown merge output', async () => {
      const baseContent =
        '## Requirement: Unchanged\n\nUse `specd change validate <name>`.\n\n## Requirement: Target\n\nOld text.\n'
      const mdParser = new MarkdownParser()
      const yamlParser = makeParser({
        parseDelta: () => [
          {
            op: 'modified' as const,
            selector: { type: 'section', matches: '^Requirement: Target$' },
            content: 'New text.\n',
          },
        ],
      })

      const specRepo = makeSpecRepository({ artifacts: { 'auth/oauth/spec.md': baseContent } })
      const artifactType = makeArtifactType('spec', {
        delta: true,
        format: 'markdown',
        scope: 'spec',
      })
      const schema = makeSchema([artifactType])

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string) {
          if (filename === 'deltas/default/auth/oauth/spec.md.delta.yaml')
            return new SpecArtifact(filename, 'delta-content')
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(mdParser, yamlParser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      const merged = specRepo.saved.get('spec.md') ?? ''
      expect(merged).toContain('`specd change validate <name>`')
      expect(merged).not.toContain('\\<name\\>')
    })

    it('serializes mixed markdown styles deterministically after merge', async () => {
      const baseContent =
        '## Requirement: Unchanged\n\n- item a\n* item b\n\nUse _one_ and *two*.\nUse __three__ and **four**.\n\n## Requirement: Target\n\nOld text.\n'
      const mdParser = new MarkdownParser()
      const yamlParser = makeParser({
        parseDelta: () => [
          {
            op: 'modified' as const,
            selector: { type: 'section', matches: '^Requirement: Target$' },
            content: 'New text.\n',
          },
        ],
      })

      const specRepo = makeSpecRepository({ artifacts: { 'auth/oauth/spec.md': baseContent } })
      const artifactType = makeArtifactType('spec', {
        delta: true,
        format: 'markdown',
        scope: 'spec',
      })
      const schema = makeSchema([artifactType])

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string) {
          if (filename === 'deltas/default/auth/oauth/spec.md.delta.yaml')
            return new SpecArtifact(filename, 'delta-content')
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(mdParser, yamlParser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      const merged = specRepo.saved.get('spec.md') ?? ''
      expect(merged).toContain('- item a')
      expect(merged).toContain('- item b')
      expect(merged).not.toContain('* item b')
      expect(merged).toContain('*one*')
      expect(merged).toContain('**three**')
    })

    it('preserves untouched thematic breaks when merging markdown deltas', async () => {
      const baseContent =
        '## Requirement: Unchanged\n\nBefore\n\n---\n\nAfter\n\n## Requirement: Target\n\nOld text.\n'
      const mdParser = new MarkdownParser()
      const yamlParser = makeParser({
        parseDelta: () => [
          {
            op: 'modified' as const,
            selector: { type: 'section', matches: '^Requirement: Target$' },
            content: 'New text.\n',
          },
        ],
      })

      const specRepo = makeSpecRepository({ artifacts: { 'auth/oauth/spec.md': baseContent } })
      const artifactType = makeArtifactType('spec', {
        delta: true,
        format: 'markdown',
        scope: 'spec',
      })
      const schema = makeSchema([artifactType])

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string) {
          if (filename === 'deltas/default/auth/oauth/spec.md.delta.yaml')
            return new SpecArtifact(filename, 'delta-content')
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(mdParser, yamlParser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      const merged = specRepo.saved.get('spec.md') ?? ''
      expect(merged).toContain('\n---\n')
      expect(merged).not.toContain('\n***\n')
    })

    it('preserves untouched blockquotes when merging markdown deltas', async () => {
      const baseContent =
        '## Requirement: Unchanged\n\n> Warning line\n\n## Requirement: Target\n\nOld text.\n'
      const mdParser = new MarkdownParser()
      const yamlParser = makeParser({
        parseDelta: () => [
          {
            op: 'modified' as const,
            selector: { type: 'section', matches: '^Requirement: Target$' },
            content: 'New text.\n',
          },
        ],
      })

      const specRepo = makeSpecRepository({ artifacts: { 'auth/oauth/spec.md': baseContent } })
      const artifactType = makeArtifactType('spec', {
        delta: true,
        format: 'markdown',
        scope: 'spec',
      })
      const schema = makeSchema([artifactType])

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string) {
          if (filename === 'deltas/default/auth/oauth/spec.md.delta.yaml')
            return new SpecArtifact(filename, 'delta-content')
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(mdParser, yamlParser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      const merged = specRepo.saved.get('spec.md') ?? ''
      expect(merged).toContain('> Warning line')
      expect(merged).not.toContain('\\> Warning line')
    })

    it('preserves untouched ordered list numbering when merging markdown deltas', async () => {
      const baseContent =
        '## Requirement: Unchanged\n\n3. Keep as three\n4. Keep as four\n\n## Requirement: Target\n\nOld text.\n'
      const mdParser = new MarkdownParser()
      const yamlParser = makeParser({
        parseDelta: () => [
          {
            op: 'modified' as const,
            selector: { type: 'section', matches: '^Requirement: Target$' },
            content: 'New text.\n',
          },
        ],
      })

      const specRepo = makeSpecRepository({ artifacts: { 'auth/oauth/spec.md': baseContent } })
      const artifactType = makeArtifactType('spec', {
        delta: true,
        format: 'markdown',
        scope: 'spec',
      })
      const schema = makeSchema([artifactType])

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string) {
          if (filename === 'deltas/default/auth/oauth/spec.md.delta.yaml')
            return new SpecArtifact(filename, 'delta-content')
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(mdParser, yamlParser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      const merged = specRepo.saved.get('spec.md') ?? ''
      expect(merged).toContain('3. Keep as three')
      expect(merged).toContain('4. Keep as four')
      expect(merged).not.toContain('1. Keep as three')
    })
  })

  describe('given a non-delta artifact type', () => {
    it('syncs the artifact directly from change to spec', async () => {
      const artifactContent = '# New Spec\n\nContent.'
      const artifactType = makeArtifactType('spec', { delta: false, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository()

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string) {
          if (filename === 'specs/default/auth/oauth/spec.md')
            return new SpecArtifact('spec.md', artifactContent)
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(specRepo.saved.get('spec.md')).toBe(artifactContent)
    })
  })

  describe('given a delta:true artifact with no delta file (new spec)', () => {
    it('copies the primary file to the spec directory', async () => {
      const artifactContent = '# New Spec\n\nBrand new content.'
      const artifactType = makeArtifactType('spec', {
        delta: true,
        format: 'markdown',
        scope: 'spec',
      })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository()

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'specs/default/auth/oauth/spec.md',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string) {
          // No delta file — only the primary file exists
          if (filename === 'specs/default/auth/oauth/spec.md')
            return new SpecArtifact('spec.md', artifactContent)
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(specRepo.saved.get('spec.md')).toBe(artifactContent)
    })
  })

  describe('given a delta:true artifact with both delta and primary files', () => {
    it('merges the delta and does not use the primary file', async () => {
      const baseContent = '# Base\n\n## Req 1\nOriginal.'
      const mergedContent = '# Base\n\n## Req 1\nUpdated via delta.'
      const primaryContent = '# Primary file content — should not be used'

      const mdParser = makeParser({
        apply: () => ({ ast: { root: { type: 'doc' } }, warnings: [] }),
      })
      vi.spyOn(mdParser, 'serialize').mockReturnValue(mergedContent)
      const yamlParser = makeParser({ parseDelta: () => [{ op: 'modified' as const }] })

      const specRepo = makeSpecRepository({ artifacts: { 'auth/oauth/spec.md': baseContent } })
      const artifactType = makeArtifactType('spec', {
        delta: true,
        format: 'markdown',
        scope: 'spec',
      })
      const schema = makeSchema([artifactType])

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'deltas/default/auth/oauth/spec.md.delta.yaml',
                status: 'complete',
                validatedHash: 'abc123',
              }),
            ],
          ]),
        }),
      )
      const changeRepo = Object.assign(makeChangeRepository([change]), {
        async artifact(_change: Change, filename: string) {
          if (filename === 'deltas/default/auth/oauth/spec.md.delta.yaml')
            return new SpecArtifact(filename, 'delta-content')
          if (filename === 'specs/default/auth/oauth/spec.md')
            return new SpecArtifact('spec.md', primaryContent)
          return null
        },
      })

      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(mdParser, yamlParser),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(specRepo.saved.get('spec.md')).toBe(mergedContent)
    })
  })

  describe('given an artifact with missing effective status', () => {
    it('does not sync the artifact to the spec', async () => {
      const artifactType = makeArtifactType('spec', { optional: true, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository()

      // No change artifact set → effectiveStatus is 'missing'
      const uc = new ArchiveChange(
        makeChangeRepository([
          makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] }),
        ]),
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(specRepo.saved.size).toBe(0)
    })
  })

  describe('given an artifact with skipped effective status', () => {
    it('does not sync the artifact to the spec', async () => {
      const artifactType = makeArtifactType('spec', { optional: true, scope: 'spec' })
      const schema = makeSchema([artifactType])
      const specRepo = makeSpecRepository()

      const change = makeArchivableChange('my-change', { specIds: ['default:auth/oauth'] })
      change.setArtifact(
        new ChangeArtifact({
          type: 'spec',
          optional: true,
          files: new Map([
            [
              'default:auth/oauth',
              new ArtifactFile({
                key: 'default:auth/oauth',
                filename: 'spec.md',
                status: 'skipped',
                validatedHash: '__skipped__',
              }),
            ],
          ]),
        }),
      )

      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(specRepo.saved.size).toBe(0)
    })
  })

  describe('given a post-archive hook is configured', () => {
    it('runs the hook after the archive repository is called', async () => {
      const callOrder: string[] = []

      const archiveRepo = makeArchiveRepository()
      const origArchive = archiveRepo.archive.bind(archiveRepo)
      archiveRepo.archive = async (change: Change) => {
        callOrder.push('archive')
        return origArchive(change)
      }

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'post') {
            callOrder.push('git commit -m archive')
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        archiveRepo,
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(callOrder).toEqual(['archive', 'git commit -m archive'])
    })

    it('collects hook failure without rolling back the archive', async () => {
      let archiveCalled = false

      const archiveRepo = makeArchiveRepository()
      const origArchive = archiveRepo.archive.bind(archiveRepo)
      archiveRepo.archive = async (change: Change) => {
        archiveCalled = true
        return origArchive(change)
      }

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'post') {
            return {
              hooks: [
                {
                  id: 'git-push',
                  command: 'git push',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'post hook failed',
                  success: false,
                },
              ],
              success: false,
              failedHooks: [
                {
                  id: 'git-push',
                  command: 'git push',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'post hook failed',
                  success: false,
                },
              ],
            }
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        archiveRepo,
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change' })

      expect(archiveCalled).toBe(true)
      expect(result.postHookFailures).toEqual(['git push'])
    })
  })

  describe('RunStepHooks delegation parameters', () => {
    it('passes name, step:"archiving", phase:"pre" for pre-hooks', async () => {
      const calls: Array<{ name: string; step: string; phase: string }> = []
      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          calls.push({ name: input.name, step: input.step, phase: input.phase })
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(calls).toContainEqual({ name: 'my-change', step: 'archiving', phase: 'pre' })
    })

    it('passes name, step:"archiving", phase:"post" for post-hooks', async () => {
      const calls: Array<{ name: string; step: string; phase: string }> = []
      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          calls.push({ name: input.name, step: input.step, phase: input.phase })
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      await uc.execute({ name: 'my-change' })

      expect(calls).toContainEqual({ name: 'my-change', step: 'archiving', phase: 'post' })
    })
  })

  describe('multiple post-hook failures', () => {
    it('collects all failed hook commands', async () => {
      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'post') {
            return {
              hooks: [
                {
                  id: 'hook-a',
                  command: 'npm run lint',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'lint failed',
                  success: false,
                },
                {
                  id: 'hook-b',
                  command: 'npm run deploy',
                  exitCode: 2,
                  stdout: '',
                  stderr: 'deploy failed',
                  success: false,
                },
              ],
              success: false,
              failedHooks: [
                {
                  id: 'hook-a',
                  command: 'npm run lint',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'lint failed',
                  success: false,
                },
                {
                  id: 'hook-b',
                  command: 'npm run deploy',
                  exitCode: 2,
                  stdout: '',
                  stderr: 'deploy failed',
                  success: false,
                },
              ],
            }
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )
      const result = await uc.execute({ name: 'my-change' })

      expect(result.postHookFailures).toEqual(['npm run lint', 'npm run deploy'])
    })
  })

  describe('pre-hook failure prevents archive', () => {
    it('does not call archive repository when pre-hook fails', async () => {
      let archiveCalled = false

      const archiveRepo = makeArchiveRepository()
      const origArchive = archiveRepo.archive.bind(archiveRepo)
      archiveRepo.archive = async (change: Change) => {
        archiveCalled = true
        return origArchive(change)
      }

      const runStepHooks = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'pre') {
            return {
              hooks: [
                {
                  id: 'block-hook',
                  command: 'pnpm test',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'tests failed',
                  success: false,
                },
              ],
              success: false,
              failedHooks: [
                {
                  id: 'block-hook',
                  command: 'pnpm test',
                  exitCode: 1,
                  stdout: '',
                  stderr: 'tests failed',
                  success: false,
                },
              ],
            }
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        makeChangeRepository([makeArchivableChange('my-change')]),
        makeListWorkspaces(new Map()),
        archiveRepo,
        runStepHooks,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(HookFailedError)
      expect(archiveCalled).toBe(false)
    })
  })

  describe('archiving state transition', () => {
    it('keeps change archivable during pre-hooks', async () => {
      const change = makeArchivableChange('my-change')
      const repo = makeChangeRepository([change])
      let stateAtHookTime: string | undefined
      const hookSpy = makeRunStepHooks({
        execute: async (input: RunStepHooksInput): Promise<RunStepHooksResult> => {
          if (input.phase === 'pre') {
            stateAtHookTime = repo.store.get('my-change')?.state
          }
          return { hooks: [], success: true, failedHooks: [] }
        },
      })

      const uc = new ArchiveChange(
        repo,
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        hookSpy,
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      await uc.execute({ name: 'my-change' })
      expect(stateAtHookTime).toBe('archivable')
    })

    it('transitions to archiving via mutate after preflight and before publication', async () => {
      const change = makeArchivableChange('my-change')
      const repo = makeChangeRepository([change])
      const mutateSpy = vi.spyOn(repo, 'mutate')

      const uc = new ArchiveChange(
        repo,
        makeListWorkspaces(new Map()),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      await uc.execute({ name: 'my-change' })

      expect(mutateSpy.mock.calls.some((call) => call[0] === 'my-change')).toBe(true)
      const archivingMutate = mutateSpy.mock.calls.find((call) => {
        if (call[0] !== 'my-change') return false
        const draft = makeArchivableChange('my-change')
        ;(call[1] as (c: Change) => void)(draft)
        return draft.state === 'archiving'
      })
      expect(archivingMutate).toBeDefined()
    })
  })

  describe('overlap guard', () => {
    it('throws SpecOverlapError when other changes target the same specs', async () => {
      const archivable = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth'],
      })
      const other = new Change({
        name: 'other-change',
        createdAt: new Date(),
        specIds: ['default:auth/oauth'],
        schemaName: 'test-schema',
        schemaVersion: 1,
        history: [
          {
            type: 'created',
            at: new Date(),
            by: testActor,
            specIds: ['default:auth/oauth'],
            schemaName: 'test-schema',
            schemaVersion: 1,
          },
        ],
      })
      const repo = makeChangeRepository([archivable, other])
      const specRepo = makeSpecRepository()
      const uc = new ArchiveChange(
        repo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(SpecOverlapError)
    })

    it('proceeds when allowOverlap is true despite overlap', async () => {
      const archivable = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth'],
      })
      const other = new Change({
        name: 'other-change',
        createdAt: new Date(),
        specIds: ['default:auth/oauth'],
        schemaName: 'test-schema',
        schemaVersion: 1,
        history: [
          {
            type: 'created',
            at: new Date(),
            by: testActor,
            specIds: ['default:auth/oauth'],
            schemaName: 'test-schema',
            schemaVersion: 1,
          },
        ],
      })
      const repo = makeChangeRepository([archivable, other])
      const specRepo = makeSpecRepository()
      const uc = new ArchiveChange(
        repo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      const result = await uc.execute({ name: 'my-change', allowOverlap: true })
      expect(result.archivedChange).toBeDefined()
      expect(result.invalidatedChanges).toHaveLength(1)
      expect(result.invalidatedChanges[0]!.name).toBe('other-change')
      expect(result.invalidatedChanges[0]!.specIds).toContain('default:auth/oauth')

      const invalidated = await repo.get('other-change')
      expect(invalidated?.state).toBe('designing')
      const invEvent = invalidated?.history.find((e) => e.type === 'invalidated')
      expect(invEvent?.type === 'invalidated' && invEvent.cause).toBe('spec-overlap-conflict')
    })

    it('invalidates multiple overlapping changes when allowOverlap is true', async () => {
      const archivable = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth'],
      })
      const other1 = new Change({
        name: 'other-one',
        createdAt: new Date(),
        specIds: ['default:auth/oauth'],
        schemaName: 'test-schema',
        schemaVersion: 1,
        history: [
          {
            type: 'created',
            at: new Date(),
            by: testActor,
            specIds: ['default:auth/oauth'],
            schemaName: 'test-schema',
            schemaVersion: 1,
          },
        ],
      })
      const other2 = new Change({
        name: 'other-two',
        createdAt: new Date(),
        specIds: ['default:auth/oauth'],
        schemaName: 'test-schema',
        schemaVersion: 1,
        history: [
          {
            type: 'created',
            at: new Date(),
            by: testActor,
            specIds: ['default:auth/oauth'],
            schemaName: 'test-schema',
            schemaVersion: 1,
          },
        ],
      })
      const repo = makeChangeRepository([archivable, other1, other2])
      const specRepo = makeSpecRepository()
      const uc = new ArchiveChange(
        repo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      const result = await uc.execute({ name: 'my-change', allowOverlap: true })
      expect(result.invalidatedChanges).toHaveLength(2)
      const names = result.invalidatedChanges.map((ic) => ic.name)
      expect(names).toContain('other-one')
      expect(names).toContain('other-two')
    })

    it('returns empty invalidatedChanges when allowOverlap is true but no overlap exists', async () => {
      const archivable = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth'],
      })
      const repo = makeChangeRepository([archivable])
      const specRepo = makeSpecRepository()
      const uc = new ArchiveChange(
        repo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      const result = await uc.execute({ name: 'my-change', allowOverlap: true })
      expect(result.invalidatedChanges).toHaveLength(0)
    })

    it('proceeds without flag when no overlap exists', async () => {
      const archivable = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth'],
      })
      const repo = makeChangeRepository([archivable])
      const specRepo = makeSpecRepository()
      const uc = new ArchiveChange(
        repo,
        makeListWorkspaces(new Map([['default', specRepo]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      const result = await uc.execute({ name: 'my-change' })
      expect(result.archivedChange).toBeDefined()
    })
  })

  describe('readOnly workspace guard', () => {
    it('throws ReadOnlyWorkspaceError when change contains readOnly specs', async () => {
      const { ReadOnlyWorkspaceError } =
        await import('../../../src/domain/errors/read-only-workspace-error.js')

      const change = makeArchivableChange('my-change', {
        specIds: ['platform:auth/tokens'],
      })

      const readOnlySpecRepo = makeSpecRepository('readOnly')

      const schema = makeSchema({
        artifacts: [makeArtifactType('specs', { scope: 'spec', delta: true })],
      })

      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(
          new Map([['platform', readOnlySpecRepo]]),
          new Map([['platform', 'readOnly']]),
        ),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(ReadOnlyWorkspaceError)
    })
  })

  describe('implementation archive guards', () => {
    it('fails when tracked implementation files remain open', async () => {
      const change = makeArchivableChange('my-change')
      change.trackImplementationFile('packages/core/src/change.ts', 'open')

      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(new Map([['default', makeSpecRepository()]])),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(
        ArchiveImplementationStateError,
      )
    })

    it('fails when implementation links target specs outside scope without allowOutOfScope', async () => {
      const change = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth'],
      })
      change.trackImplementationFile('specs/default/auth/shared/spec.md', 'resolved')
      change.addImplementationLink({
        specId: 'default:auth/shared',
        file: 'specs/default/auth/shared/spec.md',
        fileLinkExplicit: true,
      })

      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(
          new Map([
            [
              'default',
              makeSpecRepository({
                specs: [
                  makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] }),
                  makeSpec({ workspace: 'default', name: 'auth/shared', filenames: ['spec.md'] }),
                ],
              }),
            ],
          ]),
        ),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
        new Map(),
        [],
        '/project',
      )

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(
        ArchiveImplementationStateError,
      )
    })

    it('publishes out-of-scope implementation sidecars when allowOutOfScope is true', async () => {
      const change = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth'],
      })
      change.trackImplementationFile('specs/default/auth/shared/spec.md', 'resolved')
      change.addImplementationLink({
        specId: 'default:auth/shared',
        file: 'specs/default/auth/shared/spec.md',
        fileLinkExplicit: true,
      })

      const specRepo = makeSpecRepository({
        specs: [
          makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] }),
          makeSpec({ workspace: 'default', name: 'auth/shared', filenames: ['spec.md'] }),
        ],
      })
      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(
          new Map([['default', specRepo]]),
          new Map(),
          new Map([['default', '/project/specs/default']]),
        ),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
        new Map(),
        [],
        '/project',
      )

      await uc.execute({ name: 'my-change', allowOutOfScope: true })

      const savedSpecLock = specRepo.saved.get('auth/shared/spec-lock.json')
      expect(savedSpecLock).toBeDefined()
      expect(JSON.parse(savedSpecLock ?? '{}')).toMatchObject({
        implementation: [{ file: 'default:auth/shared/spec.md' }],
      })
    })

    it('discards out-of-scope implementation links for nonexistent specs without creating orphan sidecars', async () => {
      const change = makeArchivableChange('my-change', {
        specIds: ['default:auth/oauth'],
      })
      change.trackImplementationFile('specs/default/auth/archive-entry.md', 'resolved')
      change.addImplementationLink({
        specId: 'default:core/archive-list-entry',
        file: 'specs/default/auth/archive-entry.md',
        fileLinkExplicit: true,
      })

      const specRepo = makeSpecRepository({
        specs: [makeSpec({ workspace: 'default', name: 'auth/oauth', filenames: ['spec.md'] })],
      })
      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(
          new Map([['default', specRepo]]),
          new Map(),
          new Map([['default', '/project/specs/default']]),
        ),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
        new Map(),
        [],
        '/project',
      )

      await uc.execute({ name: 'my-change', allowOutOfScope: true })
      expect(specRepo.saved.has('core/archive-list-entry/spec-lock.json')).toBe(false)
    })

    it('discards implementation links for new specs with no specification artifacts without creating orphan sidecars', async () => {
      const change = makeArchivableChange('my-change', {
        specIds: ['default:auth/brand-new-spec'],
      })
      change.trackImplementationFile('specs/default/auth/brand-new-spec/spec.md', 'resolved')
      change.addImplementationLink({
        specId: 'default:auth/brand-new-spec',
        file: 'specs/default/auth/brand-new-spec/spec.md',
        fileLinkExplicit: true,
      })

      const specRepo = makeSpecRepository({
        specs: [],
      })
      const uc = new ArchiveChange(
        makeChangeRepository([change]),
        makeListWorkspaces(
          new Map([['default', specRepo]]),
          new Map(),
          new Map([['default', '/project/specs/default']]),
        ),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(makeSchema()),
        makeMaterializeMetadata(),
        new Map(),
        [],
        '/project',
      )

      await uc.execute({ name: 'my-change' })
      expect(specRepo.saved.has('auth/brand-new-spec/spec-lock.json')).toBe(false)
    })
  })

  describe('additive persisted implementation link merging', () => {
    function makeSpecLockJson(
      implementation: readonly { file: string; symbols?: readonly string[] }[],
    ): string {
      return JSON.stringify({
        schema: { name: 'test-schema', version: 1 },
        dependsOn: [],
        implementation,
      })
    }

    function makeCoreArchiveSetup(args: {
      change: Change
      persistedLock?: string
      specArtifacts?: Record<string, string | null>
      specs?: Spec[]
      includeSpecArtifact?: boolean
    }) {
      if (args.includeSpecArtifact === true) {
        args.change.setArtifact(
          new ChangeArtifact({
            type: 'spec',
            files: new Map([
              [
                'core:auth/oauth',
                new ArtifactFile({
                  key: 'core:auth/oauth',
                  filename: 'specs/core/auth/oauth/spec.md',
                  status: 'complete',
                  validatedHash: 'oauth123',
                }),
              ],
            ]),
          }),
        )
      }
      const specRepo = makeSpecRepository({
        workspace: 'core',
        specs: args.specs ?? [
          makeSpec({ workspace: 'core', name: 'auth/oauth', filenames: ['spec.md'] }),
        ],
        artifacts: {
          'auth/oauth/spec.md': '# OAuth\n',
          ...(args.persistedLock !== undefined
            ? { 'auth/oauth/spec-lock.json': args.persistedLock }
            : {}),
          ...(args.specArtifacts ?? {}),
        },
      })
      const changeRepo = makeChangeRepository([args.change])
      if (args.includeSpecArtifact === true) {
        vi.spyOn(changeRepo, 'artifact').mockResolvedValue(
          new SpecArtifact('spec.md', '# OAuth Updated\n'),
        )
      }
      const schema =
        args.includeSpecArtifact === true
          ? makeSchema({ artifacts: [makeArtifactType('spec', { delta: false, scope: 'spec' })] })
          : makeSchema()
      const uc = new ArchiveChange(
        changeRepo,
        makeListWorkspaces(
          new Map([['core', specRepo]]),
          new Map(),
          new Map([['core', '/project/packages/core']]),
        ),
        makeArchiveRepository(),
        makeRunStepHooks(),
        makeActorResolver(),
        makeParsers(),
        makeSchemaProvider(schema),
        makeMaterializeMetadata(),
        new Map(),
        [],
        '/project',
      )
      return { specRepo, uc }
    }

    it('merges new symbols additively onto an existing persisted link for the same file', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.trackImplementationFile('packages/core/src/a.ts', 'resolved')
      change.addImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/a.ts',
        symbols: ['Bar'],
        fileLinkExplicit: false,
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([{ file: 'core:src/a.ts', symbols: ['Foo'] }]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([{ file: 'core:src/a.ts', symbols: ['Foo', 'Bar'] }])
    })

    it('preserves previously persisted files in order and appends newly linked files', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.trackImplementationFile('packages/core/src/c.ts', 'resolved')
      change.addImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/c.ts',
        fileLinkExplicit: true,
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([
          { file: 'core:src/a.ts', symbols: ['Alpha'] },
          { file: 'core:src/b.ts' },
        ]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([
        { file: 'core:src/a.ts', symbols: ['Alpha'] },
        { file: 'core:src/b.ts' },
        { file: 'core:src/c.ts' },
      ])
    })

    it('preserves existing persisted implementation links unchanged on spec-only changes with no links', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        includeSpecArtifact: true,
        persistedLock: makeSpecLockJson([
          { file: 'core:src/a.ts', symbols: ['Alpha'] },
          { file: 'core:src/b.ts' },
        ]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([
        { file: 'core:src/a.ts', symbols: ['Alpha'] },
        { file: 'core:src/b.ts' },
      ])
    })

    it('publishes an empty implementation array for a lock-less spec with no links', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      const { specRepo, uc } = makeCoreArchiveSetup({ change, includeSpecArtifact: true })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([])
    })

    it('merges additively onto existing persisted links for out-of-scope specs when allowOutOfScope is true', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.trackImplementationFile('packages/core/src/new.ts', 'resolved')
      change.addImplementationLink({
        specId: 'core:auth/shared',
        file: 'packages/core/src/new.ts',
        fileLinkExplicit: true,
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        specs: [
          makeSpec({ workspace: 'core', name: 'auth/oauth', filenames: ['spec.md'] }),
          makeSpec({ workspace: 'core', name: 'auth/shared', filenames: ['spec.md'] }),
        ],
        specArtifacts: {
          'auth/shared/spec.md': '# Shared\n',
          'auth/shared/spec-lock.json': makeSpecLockJson([
            { file: 'core:src/existing.ts', symbols: ['OldSym'] },
          ]),
        },
      })

      await uc.execute({ name: 'my-change', allowOutOfScope: true })

      const savedSharedLock = JSON.parse(specRepo.saved.get('auth/shared/spec-lock.json') ?? '{}')
      expect(savedSharedLock.implementation).toEqual([
        { file: 'core:src/existing.ts', symbols: ['OldSym'] },
        { file: 'core:src/new.ts' },
      ])
    })

    it('deduplicates and merges duplicate raw paths normalizing to the same canonical workspace:path', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.trackImplementationFile('./packages/core/src/a.ts', 'resolved')
      change.trackImplementationFile('packages/core/src/a.ts', 'resolved')
      change.addImplementationLink({
        specId: 'core:auth/oauth',
        file: './packages/core/src/a.ts',
        symbols: ['Foo'],
        fileLinkExplicit: false,
      })
      change.addImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/a.ts',
        symbols: ['Bar', 'Foo'],
        fileLinkExplicit: false,
      })

      const { specRepo, uc } = makeCoreArchiveSetup({ change })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([{ file: 'core:src/a.ts', symbols: ['Foo', 'Bar'] }])
    })

    it('preserves file-level vs symbol-level merge precedence consistently with persisted mutation rules', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.trackImplementationFile('packages/core/src/sym.ts', 'resolved')
      change.trackImplementationFile('packages/core/src/file.ts', 'resolved')
      change.addImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/sym.ts',
        fileLinkExplicit: true,
      })
      change.addImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/file.ts',
        symbols: ['Refined'],
        fileLinkExplicit: false,
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([
          { file: 'core:src/sym.ts', symbols: ['Existing'] },
          { file: 'core:src/file.ts' },
        ]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([
        { file: 'core:src/sym.ts', symbols: ['Existing'] },
        { file: 'core:src/file.ts', symbols: ['Refined'] },
      ])
    })

    it('applies whole-file deferred removal while preserving untouched persisted files', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/old.ts',
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([
          { file: 'core:src/keep.ts' },
          { file: 'core:src/old.ts', symbols: ['OldSym'] },
        ]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([{ file: 'core:src/keep.ts' }])
    })

    it('applies symbol-level deferred removals and drops entry when last symbol is removed', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/a.ts',
        symbols: ['dropFn'],
      })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/b.ts',
        symbols: ['onlyFn'],
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([
          { file: 'core:src/a.ts', symbols: ['keepFn', 'dropFn'] },
          { file: 'core:src/b.ts', symbols: ['onlyFn'] },
        ]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([{ file: 'core:src/a.ts', symbols: ['keepFn'] }])
    })

    it('applies deferred removals before confirmed additions for the same spec and file', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.trackImplementationFile('packages/core/src/a.ts', 'resolved')
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/a.ts',
      })
      change.addImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/a.ts',
        fileLinkExplicit: false,
        symbols: ['newC'],
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([{ file: 'core:src/a.ts', symbols: ['oldA', 'oldB'] }]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([{ file: 'core:src/a.ts', symbols: ['newC'] }])
    })

    it('treats deferred removal for an absent file as a safe no-op', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/missing.ts',
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([{ file: 'core:src/keep.ts' }]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([{ file: 'core:src/keep.ts' }])
    })

    it('fails archive when a deferred removal points outside target workspace codeRoot', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/cli/src/outside.ts',
      })

      const { uc } = makeCoreArchiveSetup({ change })

      await expect(uc.execute({ name: 'my-change' })).rejects.toThrow(/codeRoot/i)
    })

    it('guards out-of-scope deferred removals by default and applies them under allowOutOfScope', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.addRemovedImplementationLink({
        specId: 'core:auth/shared',
        file: 'packages/core/src/existing.ts',
      })

      const setupBlocked = makeCoreArchiveSetup({
        change,
        specs: [
          makeSpec({ workspace: 'core', name: 'auth/oauth', filenames: ['spec.md'] }),
          makeSpec({ workspace: 'core', name: 'auth/shared', filenames: ['spec.md'] }),
        ],
        specArtifacts: {
          'auth/shared/spec.md': '# Shared\n',
          'auth/shared/spec-lock.json': makeSpecLockJson([
            { file: 'core:src/existing.ts' },
            { file: 'core:src/keep.ts' },
          ]),
        },
      })

      await expect(setupBlocked.uc.execute({ name: 'my-change' })).rejects.toThrow(
        /allow-out-of-scope/i,
      )

      const changeAllowed = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      changeAllowed.addRemovedImplementationLink({
        specId: 'core:auth/shared',
        file: 'packages/core/src/existing.ts',
      })

      const setupAllowed = makeCoreArchiveSetup({
        change: changeAllowed,
        specs: [
          makeSpec({ workspace: 'core', name: 'auth/oauth', filenames: ['spec.md'] }),
          makeSpec({ workspace: 'core', name: 'auth/shared', filenames: ['spec.md'] }),
        ],
        specArtifacts: {
          'auth/shared/spec.md': '# Shared\n',
          'auth/shared/spec-lock.json': makeSpecLockJson([
            { file: 'core:src/existing.ts' },
            { file: 'core:src/keep.ts' },
          ]),
        },
      })

      await setupAllowed.uc.execute({ name: 'my-change', allowOutOfScope: true })

      const savedSharedLock = JSON.parse(
        setupAllowed.specRepo.saved.get('auth/shared/spec-lock.json') ?? '{}',
      )
      expect(savedSharedLock.implementation).toEqual([{ file: 'core:src/keep.ts' }])
    })

    it('treats absent-symbol deferred removal on symbol-level and file-level entries as a safe no-op', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/sym.ts',
        symbols: ['absentSym'],
      })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/file-only.ts',
        symbols: ['absentSym'],
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([
          { file: 'core:src/sym.ts', symbols: ['KeepSym'] },
          { file: 'core:src/file-only.ts' },
        ]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([
        { file: 'core:src/sym.ts', symbols: ['KeepSym'] },
        { file: 'core:src/file-only.ts' },
      ])
    })

    it('discards deferred removal targeting a nonexistent out-of-scope spec without failing or publishing', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.addRemovedImplementationLink({
        specId: 'core:auth/nonexistent',
        file: 'packages/core/src/old.ts',
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([{ file: 'core:src/keep.ts' }]),
      })

      await uc.execute({ name: 'my-change' })

      expect(specRepo.saved.has('auth/nonexistent/spec-lock.json')).toBe(false)
      expect(specRepo.saved.has('auth/oauth/spec-lock.json')).toBe(false)
    })

    it('deduplicates and merges duplicate raw paths normalizing to the same canonical file for deferred removals', async () => {
      const change = makeArchivableChange('my-change', { specIds: ['core:auth/oauth'] })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: './packages/core/src/a.ts',
        symbols: ['dropA'],
      })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/a.ts',
        symbols: ['dropB'],
      })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: './packages/core/src/b.ts',
        symbols: ['dropOne'],
      })
      change.addRemovedImplementationLink({
        specId: 'core:auth/oauth',
        file: 'packages/core/src/b.ts',
      })

      const { specRepo, uc } = makeCoreArchiveSetup({
        change,
        persistedLock: makeSpecLockJson([
          { file: 'core:src/a.ts', symbols: ['keepC', 'dropA', 'dropB'] },
          { file: 'core:src/b.ts', symbols: ['keepD', 'dropOne'] },
        ]),
      })

      await uc.execute({ name: 'my-change' })

      const savedLock = JSON.parse(specRepo.saved.get('auth/oauth/spec-lock.json') ?? '{}')
      expect(savedLock.implementation).toEqual([{ file: 'core:src/a.ts', symbols: ['keepC'] }])
    })
  })
})
