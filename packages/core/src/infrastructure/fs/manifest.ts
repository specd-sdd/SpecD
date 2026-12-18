/**
 * Internal types for the `manifest.json` file format.
 *
 * These types are private to the `fs/` infrastructure layer and must not be
 * exported from the package's public `index.ts`. They exist solely to provide
 * a typed surface for JSON serialization and deserialization.
 */

import { z } from 'zod'
import { type ArtifactStatus } from '../../domain/value-objects/artifact-status.js'
import { type InvalidationPolicy } from '../../domain/value-objects/invalidation-policy.js'

/** Actor identity as stored in the manifest JSON. */
export interface ManifestActorIdentity {
  /** Display name of the actor. */
  readonly name: string
  /** Email address of the actor. */
  readonly email: string
  /** Optional provider identifier (e.g. 'git', 'ldap', 'sso'). */
  readonly provider?: string
  /** Optional unique identifier within the provider (e.g. LDAP DN, employee ID). */
  readonly providerId?: string
  /** Optional bag of additional identity metadata. */
  readonly metadata?: Record<string, string>
}

/** A single file within a manifest artifact. */
export interface ManifestArtifactFile {
  /** File key (artifact type id for scope:change, specId for scope:spec). */
  readonly key: string
  /** Relative filename within the change directory. */
  readonly filename: string
  /** Persisted file state. Optional only for defensive loading of old manifests. */
  readonly state?: ArtifactStatus
  /**
   * The hash recorded at last validation.
   *
   * - `null` — not yet validated
   * - `"__skipped__"` — optional artifact explicitly not produced
   * - `"sha256:..."` — validated
   */
  readonly validatedHash: string | null
  /** Whether the file's current state differs from its validated baseline. Defaults to `false`. */
  readonly hasDrift?: boolean
}

/** A single artifact descriptor as stored in the manifest `artifacts` array. */
export interface ManifestArtifact {
  /** The artifact type identifier (e.g. `"proposal"`, `"specs"`). */
  readonly type: string
  /** Whether the artifact is optional in the schema. */
  readonly optional: boolean
  /** Artifact type IDs that must be complete before this one can be validated. */
  readonly requires: string[]
  /** Persisted aggregate artifact state. Optional only for defensive loading of old manifests. */
  readonly state?: ArtifactStatus
  /** Per-file tracking entries. */
  readonly files: ManifestArtifactFile[]
}

/** Allowed review states for tracked implementation files. */
export type ManifestTrackedImplementationFileState = 'open' | 'resolved' | 'ignored' | 'removed'

/** A tracked implementation file entry persisted in `manifest.json`. */
export interface ManifestTrackedImplementationFile {
  /** Raw project-relative file path. */
  readonly file: string
  /** Explicit review state for the tracked file. */
  readonly state: ManifestTrackedImplementationFileState
}

/** A confirmed implementation link persisted in `manifest.json`. */
export interface ManifestImplementationLink {
  /** Canonical spec ID owning the implementation link. */
  readonly specId: string
  /** Raw project-relative file path. */
  readonly file: string
  /**
   * Whether the file-level link was explicitly created.
   *
   * `false` means the file-level presence exists only as the container for
   * symbol-level refinements.
   */
  readonly fileLinkExplicit: boolean
  /** Optional symbol-level refinements for the `specId + file` link. */
  readonly symbols?: string[]
}

/** A deferred implementation-link removal persisted in `manifest.json`. */
export interface ManifestRemovedImplementationLink {
  /** Canonical spec ID whose persisted implementation link should be removed. */
  readonly specId: string
  /** Raw project-relative logical file path. */
  readonly file: string
  /** Optional non-empty symbol names to remove from the persisted link. */
  readonly symbols?: string[]
}

/** Raw JSON shape for artifact/file payloads attached to invalidation events. */
export interface RawInvalidatedArtifactEntry {
  readonly type: string
  readonly files: string[]
}

/** Raw persisted invalidation causes accepted by the fs manifest reader. */
export type RawInvalidatedCause =
  | 'spec-change'
  | 'artifact-drift'
  | 'artifact-review-required'
  | 'spec-overlap-conflict'

/** Raw JSON shape of a `created` event. */
export interface RawCreatedEvent {
  /** Event discriminant. */
  readonly type: 'created'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who created the change. */
  readonly by: ManifestActorIdentity
  /** Spec paths at creation time. */
  readonly specIds: string[]
  /** Schema name at creation time. */
  readonly schemaName: string
  /** Schema version at creation time. */
  readonly schemaVersion: number
}

/** Raw JSON shape of a `transitioned` event. */
export interface RawTransitionedEvent {
  /** Event discriminant. */
  readonly type: 'transitioned'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who triggered the transition. */
  readonly by: ManifestActorIdentity
  /** The state transitioned from. */
  readonly from: string
  /** The state transitioned to. */
  readonly to: string
}

/** Raw JSON shape of a `spec-approved` event. */
export interface RawSpecApprovedEvent {
  /** Event discriminant. */
  readonly type: 'spec-approved'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who approved the spec. */
  readonly by: ManifestActorIdentity
  /** Free-text rationale for the approval. */
  readonly reason: string
  /** Hashes of the artifacts reviewed during approval, keyed by artifact type. */
  readonly artifactHashes: Record<string, string>
}

/** Raw JSON shape of a `signed-off` event. */
export interface RawSignedOffEvent {
  /** Event discriminant. */
  readonly type: 'signed-off'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who signed off. */
  readonly by: ManifestActorIdentity
  /** Free-text rationale for the sign-off. */
  readonly reason: string
  /** Hashes of the artifacts reviewed during sign-off, keyed by artifact type. */
  readonly artifactHashes: Record<string, string>
}

/** Raw JSON shape of an `invalidated` event. */
export interface RawInvalidatedEvent {
  /** Event discriminant. */
  readonly type: 'invalidated'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who triggered the invalidation. */
  readonly by: ManifestActorIdentity
  /** The reason the approval was invalidated. */
  readonly cause: RawInvalidatedCause
  /** Human-readable invalidation summary. */
  readonly message: string
  /** Artifact/file payload that triggered the invalidation. */
  readonly affectedArtifacts: RawInvalidatedArtifactEntry[]
}

/** Raw JSON shape of an `archive-failed` event. */
export interface RawArchiveFailedEvent {
  /** Event discriminant. */
  readonly type: 'archive-failed'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who triggered the archive attempt. */
  readonly by: ManifestActorIdentity
  /** Archive phase that failed. */
  readonly step: 'prepare' | 'commit' | 'archive' | 'metadata'
  /** Human-readable failure summary. */
  readonly message: string
  /** Whether permanent archive commit had already begun. */
  readonly commitStarted: boolean
}

/** Raw JSON shape of a `drafted` event. */
export interface RawDraftedEvent {
  /** Event discriminant. */
  readonly type: 'drafted'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who shelved the change. */
  readonly by: ManifestActorIdentity
  /** Optional explanation for shelving. */
  readonly reason?: string
}

/** Raw JSON shape of a `restored` event. */
export interface RawRestoredEvent {
  /** Event discriminant. */
  readonly type: 'restored'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who restored the change. */
  readonly by: ManifestActorIdentity
}

/** Raw JSON shape of a `discarded` event. */
export interface RawDiscardedEvent {
  /** Event discriminant. */
  readonly type: 'discarded'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who discarded the change. */
  readonly by: ManifestActorIdentity
  /** Mandatory reason for discarding. */
  readonly reason: string
  /** Optional list of change names that replace this one. */
  readonly supersededBy?: string[]
}

/** Raw JSON shape of an `artifacts-synced` event. */
export interface RawArtifactsSyncedEvent {
  /** Event discriminant. */
  readonly type: 'artifacts-synced'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** System actor that performed the sync. */
  readonly by: ManifestActorIdentity
  /** Artifact type IDs added by the sync. */
  readonly typesAdded: string[]
  /** Artifact type IDs removed by the sync. */
  readonly typesRemoved: string[]
  /** Files added within existing or new artifacts. */
  readonly filesAdded: Array<{ type: string; key: string }>
  /** Files removed from existing artifacts. */
  readonly filesRemoved: Array<{ type: string; key: string }>
}

/** Raw JSON shape of an `artifact-skipped` event. */
export interface RawArtifactSkippedEvent {
  /** Event discriminant. */
  readonly type: 'artifact-skipped'
  /** ISO 8601 timestamp. */
  readonly at: string
  /** Actor who skipped the artifact. */
  readonly by: ManifestActorIdentity
  /** The artifact type ID that was skipped. */
  readonly artifactId: string
  /** Optional explanation for skipping. */
  readonly reason?: string
}

/** Raw JSON shape of a `description-updated` event. */
export interface RawDescriptionUpdatedEvent {
  readonly type: 'description-updated'
  readonly at: string
  readonly by: ManifestActorIdentity
  readonly description: string
}

/** Discriminated union of all raw event JSON shapes. */
export type RawChangeEvent =
  | RawCreatedEvent
  | RawTransitionedEvent
  | RawSpecApprovedEvent
  | RawSignedOffEvent
  | RawInvalidatedEvent
  | RawArchiveFailedEvent
  | RawDraftedEvent
  | RawRestoredEvent
  | RawDiscardedEvent
  | RawArtifactSkippedEvent
  | RawArtifactsSyncedEvent
  | RawDescriptionUpdatedEvent

// ---- Zod validation schemas ----

export const actorIdentitySchema = z.object({
  name: z.string(),
  email: z.string(),
  provider: z.string().optional(),
  providerId: z.string().optional(),
  metadata: z.record(z.string()).optional(),
})

const artifactStatusSchema = z.enum([
  'missing',
  'in-progress',
  'complete',
  'skipped',
  'pending-review',
  'drifted-pending-review',
])

export const manifestArtifactFileSchema = z.object({
  key: z.string(),
  filename: z.string(),
  state: artifactStatusSchema.optional(),
  validatedHash: z.string().nullable(),
  hasDrift: z.boolean().optional(),
})

export const manifestArtifactSchema = z.object({
  type: z.string(),
  optional: z.boolean(),
  requires: z.array(z.string()),
  state: artifactStatusSchema.optional(),
  files: z.array(manifestArtifactFileSchema),
})

export const manifestTrackedImplementationFileSchema = z.object({
  file: z.string(),
  state: z.enum(['open', 'resolved', 'ignored', 'removed']),
})

export const manifestImplementationLinkSchema = z
  .object({
    specId: z.string(),
    file: z.string(),
    fileLinkExplicit: z.boolean(),
    symbols: z.array(z.string()).optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.fileLinkExplicit && (value.symbols === undefined || value.symbols.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fileLinkExplicit'],
        message: 'fileLinkExplicit=false requires one or more symbols',
      })
    }
  })

export const manifestRemovedImplementationLinkSchema = z.object({
  specId: z.string().min(1),
  file: z.string().min(1),
  symbols: z.array(z.string().min(1)).min(1).optional(),
})

export const rawChangeEventSchema = z
  .object({
    type: z.string(),
    at: z.string(),
    by: actorIdentitySchema,
  })
  .passthrough()

export const changeManifestSchema = z.object({
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  description: z.string().optional(),
  archivedAt: z.string().optional(),
  archivedBy: actorIdentitySchema.optional(),
  schema: z.object({
    name: z.string(),
    version: z.number(),
  }),
  workspaces: z.array(z.string()).optional(),
  specIds: z.array(z.string()),
  specDependsOn: z.record(z.string(), z.array(z.string())).optional(),
  invalidationPolicy: z.enum(['none', 'surgical', 'downstream', 'global']).optional(),
  implementationTrackingStartedAt: z.string().datetime().optional().nullable(),
  trackedImplementationFiles: z.array(manifestTrackedImplementationFileSchema).optional(),
  implementationLinks: z.array(manifestImplementationLinkSchema).optional(),
  removedImplementationLinks: z.array(manifestRemovedImplementationLinkSchema).optional(),
  artifacts: z.array(manifestArtifactSchema),
  history: z.array(rawChangeEventSchema),
})

/** The top-level structure of a `manifest.json` file. */
export interface ChangeManifest {
  /** The change slug; immutable after creation. */
  readonly name: string
  /** ISO 8601 creation timestamp; immutable after creation. */
  readonly createdAt: string
  /**
   * ISO 8601 timestamp of the last manifest mutation.
   *
   * Absent in legacy manifests; derived on load from `createdAt` and `history`.
   */
  readonly updatedAt?: string
  /** Optional free-text description of the change's purpose. */
  readonly description?: string
  /**
   * ISO 8601 timestamp when the change was archived.
   *
   * Present only in manifests that have been moved to the archive directory.
   * Absent from active, drafted, and discarded change manifests.
   */
  readonly archivedAt?: string
  /**
   * Git identity of the actor who archived the change.
   *
   * Present only in manifests that have been moved to the archive directory.
   */
  readonly archivedBy?: ManifestActorIdentity
  /** Schema name and version recorded at creation; never updated. */
  readonly schema: {
    /** Schema name (e.g. `"@specd/schema-std"`). */
    readonly name: string
    /** Schema version integer. */
    readonly version: number
  }
  /**
   * Legacy workspace IDs field.
   *
   * No longer written on save. Accepted on load for backward compatibility
   * with manifests created before workspaces became a computed property.
   */
  readonly workspaces?: string[]
  /** Current snapshot of spec paths being modified. */
  readonly specIds: string[]
  /**
   * Per-spec declared dependencies, keyed by spec ID.
   *
   * Captured during change authoring to track dependencies even before
   * `metadata.json` is generated. Omitted from the manifest when empty.
   */
  readonly specDependsOn?: Record<string, string[]>
  /** Invalidation policy for this change. Defaults to `'downstream'` when absent. */
  readonly invalidationPolicy?: InvalidationPolicy
  /** ISO 8601 timestamp when implementation tracking started. */
  readonly implementationTrackingStartedAt?: string | null
  /** Optional tracked implementation files under review for the active change. */
  readonly trackedImplementationFiles?: ManifestTrackedImplementationFile[]
  /** Optional confirmed implementation links for the active change. */
  readonly implementationLinks?: ManifestImplementationLink[]
  /** Optional deferred implementation-link removals for the active change. */
  readonly removedImplementationLinks?: ManifestRemovedImplementationLink[]
  /** Artifact descriptors including their validation hashes. */
  readonly artifacts: ManifestArtifact[]
  /** Append-only event history. */
  readonly history: RawChangeEvent[]
}
