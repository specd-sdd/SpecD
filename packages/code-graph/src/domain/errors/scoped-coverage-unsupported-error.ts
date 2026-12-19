import { SpecdCodeGraphError } from './specd-code-graph-error.js'

/** The active graph storage writer lacks atomic scoped implementation coverage replacement. */
export class ScopedCoverageUnsupportedError extends SpecdCodeGraphError {
  /** Creates an error before a writer without atomic coverage support mutates storage. */
  constructor() {
    super('The graph store does not support atomic scoped spec coverage replacement.')
  }

  /**
   * Identifies this failure for callers and worker transport.
   * @returns The stable machine-readable error code.
   */
  override get code(): string {
    return 'SCOPED_COVERAGE_UNSUPPORTED'
  }
}
