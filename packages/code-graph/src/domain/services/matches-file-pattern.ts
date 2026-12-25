/**
 * Compiles a `--file` selector into a path predicate.
 * `*` is the only wildcard and every other character matches literally. Matching is
 * anchored and case-insensitive, and `\` is normalised to `/` on both sides.
 *
 * @param filePattern - Exact path or wildcard selector.
 * @returns Predicate that tests one path against the selector.
 */
export function compileFilePattern(filePattern: string): (filePath: string) => boolean {
  const body = filePattern
    .replaceAll('\\', '/')
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*')
  const pattern = new RegExp(`^${body}$`, 'i')
  return (filePath) => pattern.test(filePath.replaceAll('\\', '/'))
}

/**
 * Returns whether a selector matches either path form of a graph resource.
 *
 * @param filePattern - Exact path or wildcard selector.
 * @param canonicalPath - Canonical graph path, when known.
 * @param projectRelativePath - Project-relative path, when known.
 * @returns True when one of the known paths matches.
 */
export function matchesFilePattern(
  filePattern: string,
  canonicalPath: string | undefined,
  projectRelativePath?: string,
): boolean {
  const matches = compileFilePattern(filePattern)
  return (
    (canonicalPath !== undefined && matches(canonicalPath)) ||
    (projectRelativePath !== undefined && matches(projectRelativePath))
  )
}
