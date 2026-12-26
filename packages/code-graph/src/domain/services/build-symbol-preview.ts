/** Preview window around a symbol declaration. Lines are 1-based and inclusive. */
export interface SymbolPreview {
  readonly snippet: string
  readonly startLine: number
  readonly endLine: number
}

const PREVIEW_CONTEXT_LINES = 2

/**
 * Builds the preview window holding a declaration line plus up to two non-blank
 * lines above and below it, without blank edges. LF and CRLF are equivalent line
 * breaks; a lone CR stays inside its line.
 *
 * @param content - Persisted file content.
 * @param declarationLine - 1-based declaration line.
 * @returns The preview snippet and its line range.
 */
export function buildSymbolPreview(content: string, declarationLine: number): SymbolPreview {
  const lines = content.split(/\r?\n/)
  const targetLine = declarationLine - 1
  const isBlank = (index: number): boolean => lines[index]?.trim().length === 0

  let start = targetLine
  let nonBlankAbove = 0
  while (start > 0 && nonBlankAbove < PREVIEW_CONTEXT_LINES) {
    start--
    if (!isBlank(start)) nonBlankAbove++
  }

  let end = targetLine
  let nonBlankBelow = 0
  while (end < lines.length - 1 && nonBlankBelow < PREVIEW_CONTEXT_LINES) {
    end++
    if (!isBlank(end)) nonBlankBelow++
  }

  while (start < end && isBlank(start)) start++
  while (end > start && isBlank(end)) end--

  return {
    snippet: lines.slice(start, end + 1).join('\n'),
    startLine: start + 1,
    endLine: end + 1,
  }
}
