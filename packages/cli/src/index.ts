#!/usr/bin/env node
import { createProgram } from './program.js'
import { handleError } from './handle-error.js'

export { createProgram } from './program.js'

/**
 * Reads `--format` from CLI argv for process-level error reporting.
 * Prefers the last `json` or `toon` value so structured errors still emit when a
 * later invalid `--format` is also present. Otherwise the last `--format` wins.
 * @param argv - Process argument vector.
 * @returns Raw format string, or `undefined` when `--format` is absent.
 */
function formatFromArgv(argv: readonly string[]): string | undefined {
  let format: string | undefined
  let structuredFormat: string | undefined
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === undefined) continue
    let value: string | undefined
    if (arg === '--format') {
      value = argv[index + 1]
    } else if (arg.startsWith('--format=')) {
      value = arg.slice('--format='.length)
    }
    if (value === undefined) continue
    format = value
    if (value === 'json' || value === 'toon') structuredFormat = value
  }
  return structuredFormat ?? format
}

const program = createProgram()
program.parseAsync(process.argv).catch((err: unknown) => {
  handleError(err, formatFromArgv(process.argv))
})
