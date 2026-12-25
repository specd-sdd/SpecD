import { normalizeSnippet } from './normalize-snippet.js'

/**
 * Appends a text-mode snippet block using the normalized CLI snippet format.
 *
 * @param lines - Mutable output line buffer.
 * @param snippet - Raw snippet text from the graph provider.
 * @param startLine - First 1-based line included in the snippet.
 * @param endLine - Last 1-based line included in the snippet.
 */
export function renderSnippetBlock(
  lines: string[],
  snippet: string,
  startLine: number,
  endLine: number,
): void {
  lines.push(`    snippet @ L${String(startLine)}-L${String(endLine)}:`)
  lines.push('      >>>')
  lines.push(normalizeSnippet(snippet, { margin: 6 }))
  lines.push('      <<<')
}
