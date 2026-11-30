/**
 * Shared pure helpers for comment delimiter cleaning, contract text normalization,
 * and language-agnostic file description extraction.
 */

const LICENSE_MARKER_PATTERN =
  /(?:SPDX-License-Identifier|^\s*Copyright\b|All rights reserved|Licensed under\b)/im

const FILE_TAG_PATTERN = /^\s*@(fileoverview|file|module|package)\b\s*(.*)$/i

/**
 * Normalizes line endings to LF (`\n`).
 * @param text - Raw input text.
 * @returns LF-normalized text.
 */
export function normalizeLineEndings(text: string): string {
  return text.replaceAll('\r\n', '\n').replaceAll('\r', '\n')
}

/**
 * Normalizes contract text (declaration header, return type, throws) by collapsing
 * whitespace and newlines to single spaces and removing trailing semicolons/colons.
 * @param text - Raw source text snippet.
 * @returns Normalized single-line contract text, or undefined if empty.
 */
export function normalizeContractText(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  const collapsed = normalizeLineEndings(text)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[;:]\s*$/, '')
    .trim()
  return collapsed.length > 0 ? collapsed : undefined
}

/**
 * Dedents a multiline string by stripping the minimum common leading indentation
 * across all non-empty lines.
 * @param text - LF-normalized multiline text.
 * @returns Dedented text.
 */
function dedentLines(text: string): string {
  const lines = text.split('\n')
  let minIndent = Number.POSITIVE_INFINITY
  for (const line of lines) {
    if (line.trim().length === 0) continue
    const match = /^[ \t]*/.exec(line)
    const indent = match ? match[0].length : 0
    if (indent < minIndent) minIndent = indent
  }
  if (!Number.isFinite(minIndent) || minIndent === 0) {
    return text.trim()
  }
  return lines
    .map((line) => (line.trim().length === 0 ? '' : line.slice(minIndent)))
    .join('\n')
    .trim()
}

/**
 * Cleans language comment delimiters column-aware while preserving internal formatting
 * such as markdown bullet lists.
 *
 * - Single-line comments (`//`, `#`) strip the marker and at most one following space.
 * - Python triple-quoted docstrings (`"""..."""`, `'''...'''`) strip quotes and dedent.
 * - Block comments (`/* ... *\/`, `/** ... *\/`) strip outer delimiters and strip a
 *   leading `*` column (plus at most one space) ONLY when every non-empty interior line
 *   has a leading `*`.
 *
 * @param raw - Raw comment or docstring text from the parser.
 * @returns Cleaned text, or undefined when empty after cleaning.
 */
export function cleanCommentText(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined
  const text = normalizeLineEndings(raw).trim()
  if (text.length === 0) return undefined

  // Python triple-quoted docstring (with optional string prefix r/u/f/b)
  const tripleMatch = /^[rRuUfFbB]{0,2}("""|''')([\s\S]*)\1$/.exec(text)
  if (tripleMatch !== null) {
    const inner = tripleMatch[2] ?? ''
    const cleaned = dedentLines(inner)
    return cleaned.length > 0 ? cleaned : undefined
  }

  // Block comment /* ... */ or /** ... */
  if (text.startsWith('/*') && text.endsWith('*/')) {
    const inner = text.startsWith('/**') ? text.slice(3, -2) : text.slice(2, -2)
    const rawLines = inner.split('\n')
    // Trim leading/trailing empty lines from multi-line block delimiters
    while (rawLines.length > 0 && rawLines[0]!.trim().length === 0) rawLines.shift()
    while (rawLines.length > 0 && rawLines[rawLines.length - 1]!.trim().length === 0) {
      rawLines.pop()
    }
    if (rawLines.length === 0) return undefined

    const nonEmpty = rawLines.filter((line) => line.trim().length > 0)
    const allHaveLeadingStar = nonEmpty.every((line) => /^\s*\*(?!\/)/.test(line))
    const stripped = allHaveLeadingStar
      ? rawLines.map((line) => {
          if (line.trim().length === 0) return ''
          return line.replace(/^\s*\* ?/, '')
        })
      : rawLines.map((line) => (line.trim().length === 0 ? '' : line))

    const cleaned = allHaveLeadingStar
      ? stripped.join('\n').trim()
      : dedentLines(stripped.join('\n'))
    return cleaned.length > 0 ? cleaned : undefined
  }

  // Single-line comments (// or #), possibly consecutive lines
  const lines = text.split('\n')
  const allDoubleSlash = lines.every((l) => l.trim().length === 0 || /^\s*\/\//.test(l))
  if (allDoubleSlash) {
    const cleaned = lines
      .map((l) => (l.trim().length === 0 ? '' : l.replace(/^\s*\/\/\/? ?/, '')))
      .join('\n')
      .trim()
    return cleaned.length > 0 ? cleaned : undefined
  }

  const allHash = lines.every((l) => l.trim().length === 0 || /^\s*#/.test(l))
  if (allHash) {
    const cleaned = lines
      .map((l) => (l.trim().length === 0 ? '' : l.replace(/^\s*# ?/, '')))
      .join('\n')
      .trim()
    return cleaned.length > 0 ? cleaned : undefined
  }

  return text
}

/**
 * Header comment block candidate preceding the first declaration in a source file.
 */
export interface HeaderCommentBlock {
  /** Raw comment text as extracted from the parse tree. */
  readonly text: string
  /** 1-based start line of the comment block. */
  readonly startLine: number
  /** 1-based end line of the comment block. */
  readonly endLine: number
}

/**
 * Extracts `FileNode.description` following the 6-step language-agnostic precedence rule:
 * 1. Explicit module documentation (`moduleDoc`, e.g. Python module docstring, Go package doc) wins.
 * 2. Header block explicitly tagged `@fileoverview`/`@file`/`@module`/`@package` wins even when
 *    mixed with license lines (only the tagged description text is retained; license lines excluded).
 * 3. Untagged header blocks containing license markers are skipped.
 * 4. First untagged, license-free header block NOT attached to the first declaration (separated by
 *    at least one blank line, i.e. `block.endLine + 1 < firstDeclarationLine`) is used.
 * 5. A comment directly preceding the first declaration belongs to that declaration, never the file.
 * 6. Otherwise returns `undefined`.
 *
 * @param params - Module doc, leading header blocks, and 1-based line of the first declaration.
 * @param params.moduleDoc - Explicit module documentation when the language provides one.
 * @param params.headerBlocks - Leading header comment blocks preceding the first declaration.
 * @param params.firstDeclarationLine - 1-based line of the first declaration, if known.
 * @returns Cleaned file description or `undefined`.
 */
export function extractFileDescription(params: {
  readonly moduleDoc?: string | undefined
  readonly headerBlocks: readonly HeaderCommentBlock[]
  readonly firstDeclarationLine?: number | undefined
}): string | undefined {
  if (params.moduleDoc !== undefined) {
    const cleaned = cleanCommentText(params.moduleDoc)
    if (cleaned !== undefined) return cleaned
  }

  for (const block of params.headerBlocks) {
    const cleaned = cleanCommentText(block.text)
    if (cleaned === undefined) continue

    const lines = cleaned.split('\n')
    const tagIndex = lines.findIndex((line) => FILE_TAG_PATTERN.test(line))
    if (tagIndex !== -1) {
      const collected: string[] = []
      const firstMatch = FILE_TAG_PATTERN.exec(lines[tagIndex]!)
      const firstRemainder = firstMatch?.[2]?.trim() ?? ''
      if (firstRemainder.length > 0 && !LICENSE_MARKER_PATTERN.test(firstRemainder)) {
        collected.push(firstRemainder)
      }
      for (let i = tagIndex + 1; i < lines.length; i++) {
        const line = lines[i]!
        if (/^\s*@\w+/.test(line)) break
        if (LICENSE_MARKER_PATTERN.test(line)) continue
        collected.push(line)
      }
      const tagged = collected.join('\n').trim()
      if (tagged.length > 0) return tagged
      continue
    }

    if (LICENSE_MARKER_PATTERN.test(cleaned)) {
      continue
    }

    const isAttachedToFirstDecl =
      params.firstDeclarationLine !== undefined && block.endLine + 1 >= params.firstDeclarationLine
    if (isAttachedToFirstDecl) {
      continue
    }

    return cleaned
  }

  return undefined
}

/**
 * Deduplicates and joins thrown error type names in canonical order (`", "`).
 * @param entries - Ordered throw type entries with raw display name and normalized dedup key.
 * @returns Canonical `throwsText` string, or `undefined` when empty.
 */
export function formatCanonicalThrows(
  entries: readonly { readonly displayName: string; readonly normalizedKey: string }[],
): string | undefined {
  const seen = new Set<string>()
  const ordered: string[] = []
  for (const entry of entries) {
    const display = normalizeContractText(entry.displayName)
    const key = entry.normalizedKey.trim()
    if (display === undefined || key.length === 0 || seen.has(key)) continue
    seen.add(key)
    ordered.push(display)
  }
  return ordered.length > 0 ? ordered.join(', ') : undefined
}
