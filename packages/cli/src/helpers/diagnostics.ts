/**
 * Resolves the verbosity level from the command-line arguments.
 *
 * @param argv - The command-line arguments.
 * @returns The number of verbosity flags (e.g., -v, -vv, --verbose).
 */
export function resolveVerbosity(argv: readonly string[]): number {
  let count = 0
  for (const token of argv) {
    if (token === '--verbose') {
      count += 1
      continue
    }
    if (token.startsWith('-') && !token.startsWith('--')) {
      for (const ch of token.slice(1)) {
        if (ch === 'v') count += 1
      }
    }
  }
  return count
}

/**
 * Returns whether this invocation asked for diagnostics: `-v`/`--verbose`, or
 * `SPECD_LOG_LEVEL` set to `debug` or `trace`. The project `logging.level` only
 * governs the log file and is not consulted.
 *
 * @param argv - The command-line arguments.
 * @returns True when stack traces may be printed.
 */
export function isDiagnosticsRequested(argv: readonly string[] = process.argv): boolean {
  const envLevel = process.env.SPECD_LOG_LEVEL
  return resolveVerbosity(argv) > 0 || envLevel === 'debug' || envLevel === 'trace'
}
