/**
 * Input required to format a deterministic universal symbol selector.
 */
export interface UniversalSelectorInput {
  readonly projectRelativePath: string
  readonly kind: string
  readonly name: string
  readonly ownerName?: string | undefined
  readonly qualifiedName?: string | undefined
}

/**
 * Formats a deterministic, edit-resilient universal symbol selector in
 * `<projectRelativePath>:<kind>:<qualifiedIdentifier>` form.
 *
 * Normalizes Windows backslashes to POSIX `/` so selectors remain identical
 * across platforms.
 *
 * @param input - Projected symbol metadata.
 * @returns The canonical universal selector string.
 */
export function formatUniversalSelector(input: UniversalSelectorInput): string {
  const normalizedPath = input.projectRelativePath.replace(/\\/g, '/')
  const qualified =
    input.qualifiedName !== undefined && input.qualifiedName.length > 0
      ? input.qualifiedName
      : input.ownerName !== undefined && input.ownerName.length > 0
        ? `${input.ownerName}.${input.name}`
        : input.name
  return `${normalizedPath}:${input.kind}:${qualified}`
}

/**
 * Normalizes declaration text to a single line (collapsing CRLF/LF and runs
 * of whitespace) and truncates it to `maxLength` characters with a `...` suffix.
 *
 * @param raw - Raw declaration text from the code graph.
 * @param maxLength - Maximum character length of the returned string (default 120).
 * @returns Single-line normalized declaration text.
 */
export function normalizeDeclarationText(raw: string, maxLength = 120): string {
  const collapsed = raw.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
  if (collapsed.length <= maxLength) {
    return collapsed
  }
  if (maxLength <= 3) {
    return collapsed.slice(0, Math.max(0, maxLength))
  }
  return `${collapsed.slice(0, maxLength - 3).trimEnd()}...`
}
