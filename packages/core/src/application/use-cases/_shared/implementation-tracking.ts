import {
  type Change,
  type ImplementationLink,
  type RemovedImplementationLink,
  type TrackedImplementationFile,
} from '../../../domain/entities/change.js'

/** Raw implementation-tracking projection returned by core use cases. */
export interface ImplementationTrackingProjection {
  /** Tracked implementation files with explicit review state. */
  readonly trackedFiles: readonly TrackedImplementationFile[]
  /** Confirmed file-level and symbol-level implementation links. */
  readonly links: readonly ImplementationLink[]
  /** Pending deferred removals of previously persisted implementation links. */
  readonly removedLinks: readonly RemovedImplementationLink[]
}

/**
 * Projects the implementation-tracking state from a change.
 *
 * @param change - The change whose implementation state should be exposed
 * @returns Raw implementation-tracking projection
 */
export function projectImplementationTracking(change: Change): ImplementationTrackingProjection {
  return {
    trackedFiles: change.trackedImplementationFiles,
    links: change.implementationLinks,
    removedLinks: change.removedImplementationLinks,
  }
}
