/**
 * Converts ASCII uppercase characters (`A`-`Z`) to lowercase (`a`-`z`) while
 * leaving all non-ASCII code points unchanged, matching SQLite's built-in `lower()`.
 *
 * @param value - Input string to fold.
 * @returns ASCII-lowercased string identical to SQLite `lower(value)`.
 */
export function toSqliteAsciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32))
}

/**
 * Produces the space-padded, delimiter-normalized identity component string
 * matching SQLite's `buildIdentityComponentsExpr`: replaces `:`, `/`, `_`, `.`,
 * and `-` with a single space and wraps with leading and trailing spaces.
 *
 * @param nameLc - ASCII-lowercased symbol name.
 * @returns Space-padded component-normalized string.
 */
export function toSymbolIdentityComponents(nameLc: string): string {
  return ` ${nameLc.replace(/[:/_.-]/g, ' ')} `
}

/**
 * Builds an OR-combined FTS5 trigram `MATCH` query string from normalized
 * tokens of length >= 3, escaping embedded double quotes.
 *
 * @param tokens - Normalized tokens, each with length >= 3.
 * @returns FTS5 `MATCH` expression, or an empty string if `tokens` is empty.
 */
export function buildTrigramOrQuery(tokens: readonly string[]): string {
  return tokens.map((token) => `"${token.replaceAll('"', '""')}"`).join(' OR ')
}
