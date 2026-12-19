import { SpecdCodeGraphError } from './specd-code-graph-error.js'

/** A potentially affected spec lacks authoritative implementation state for coverage projection. */
export class CoverageImplementationStateUnavailableError extends SpecdCodeGraphError {
  /**
   * Creates an actionable error for an unavailable spec implementation state.
   * @param specId - Canonical spec identifier.
   */
  constructor(specId: string) {
    super(
      `Cannot reproject implementation coverage for ${specId}: canonical implementation state is unavailable. Make the workspace repository available and retry indexing.`,
    )
  }

  /**
   * Identifies this failure for callers and worker transport.
   * @returns The stable machine-readable error code.
   */
  override get code(): string {
    return 'COVERAGE_IMPLEMENTATION_STATE_UNAVAILABLE'
  }
}
