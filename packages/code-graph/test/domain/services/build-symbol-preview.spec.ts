import { describe, it, expect } from 'vitest'
import { buildSymbolPreview } from '../../../src/domain/services/build-symbol-preview.js'

const LINES = ['', 'one', '', 'two', 'target', 'three', '', 'four', 'five', '']

describe('buildSymbolPreview', () => {
  it('keeps two non-blank lines on each side and trims blank edges', () => {
    expect(buildSymbolPreview(LINES.join('\n'), 5)).toEqual({
      snippet: 'one\n\ntwo\ntarget\nthree\n\nfour',
      startLine: 2,
      endLine: 8,
    })
  })

  it('stops at the start and end of the file', () => {
    expect(buildSymbolPreview('target', 1)).toEqual({
      snippet: 'target',
      startLine: 1,
      endLine: 1,
    })
  })

  it('returns identical previews for LF and CRLF content', () => {
    const lf = buildSymbolPreview(LINES.join('\n'), 5)
    const crlf = buildSymbolPreview(LINES.join('\r\n'), 5)

    expect(crlf).toEqual(lf)
    expect(crlf.snippet).not.toContain('\r')
  })

  it('does not split a line on a lone carriage return', () => {
    expect(buildSymbolPreview('a\rb\ntarget', 2)).toEqual({
      snippet: 'a\rb\ntarget',
      startLine: 1,
      endLine: 2,
    })
  })
})
