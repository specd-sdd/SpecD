import { SpecdCodeGraphError } from './specd-code-graph-error.js'

/** An exact declaration request requires complete physical symbol evidence. */
export class ExactPhysicalReaderRequiredError extends SpecdCodeGraphError {
  /** Creates an error for an exact request against a semantic-only reader. */
  constructor() {
    super('Exact declaration resolution requires a complete physical symbol reader.')
  }

  /**
   * Identifies this failure for callers and worker transport.
   * @returns The stable machine-readable error code.
   */
  override get code(): string {
    return 'EXACT_PHYSICAL_READER_REQUIRED'
  }
}
