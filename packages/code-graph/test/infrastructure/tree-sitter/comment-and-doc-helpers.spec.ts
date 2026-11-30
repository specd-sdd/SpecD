import { describe, expect, it } from 'vitest'
import {
  cleanCommentText,
  extractFileDescription,
  formatCanonicalThrows,
  normalizeContractText,
} from '../../../src/infrastructure/tree-sitter/comment-and-doc-helpers.js'

describe('comment-and-doc-helpers', () => {
  describe('cleanCommentText', () => {
    it('strips block comment delimiters and shared leading star column while preserving markdown lists', () => {
      const raw = [
        '/**',
        ' * Summary line.',
        ' *',
        ' * - First item',
        ' *   - Nested item',
        ' * - Second item',
        ' */',
      ].join('\r\n')

      expect(cleanCommentText(raw)).toBe(
        ['Summary line.', '', '- First item', '  - Nested item', '- Second item'].join('\n'),
      )
    })

    it('strips single-line // and # markers plus at most one space', () => {
      expect(cleanCommentText('// First line\n//   Indented line')).toBe(
        'First line\n  Indented line',
      )
      expect(cleanCommentText('# Package repo provides storage.\n# Second line.')).toBe(
        'Package repo provides storage.\nSecond line.',
      )
    })

    it('dedents Python triple-quoted docstrings', () => {
      const raw = '"""\n    Module summary.\n\n    Returns:\n        Change: loaded record\n    """'
      expect(cleanCommentText(raw)).toBe('Module summary.\n\nReturns:\n    Change: loaded record')
    })
  })

  describe('extractFileDescription', () => {
    it('prefers explicit moduleDoc over header blocks', () => {
      expect(
        extractFileDescription({
          moduleDoc: '"""Module docstring."""',
          headerBlocks: [{ text: '# Header comment', startLine: 1, endLine: 1 }],
          firstDeclarationLine: 5,
        }),
      ).toBe('Module docstring.')
    })

    it('extracts tagged @fileoverview description while excluding license lines', () => {
      const block = [
        '/**',
        ' * SPDX-License-Identifier: MIT',
        ' * Copyright 2026 SpecD',
        ' * @fileoverview Domain symbol contracts.',
        ' * Handles normalization.',
        ' */',
      ].join('\n')
      expect(
        extractFileDescription({
          headerBlocks: [{ text: block, startLine: 1, endLine: 6 }],
          firstDeclarationLine: 7,
        }),
      ).toBe('Domain symbol contracts.\nHandles normalization.')
    })

    it('accepts other file tags (@file, @module, @package) with the same license exclusion', () => {
      expect(
        extractFileDescription({
          headerBlocks: [
            {
              text: '/**\n * Copyright 2026 SpecD\n * @module Shared helpers.\n */',
              startLine: 1,
              endLine: 4,
            },
          ],
          firstDeclarationLine: 6,
        }),
      ).toBe('Shared helpers.')
    })

    it('skips untagged license-only blocks', () => {
      expect(
        extractFileDescription({
          headerBlocks: [
            { text: '// Copyright 2026 SpecD\n// All rights reserved.', startLine: 1, endLine: 2 },
          ],
          firstDeclarationLine: 5,
        }),
      ).toBeUndefined()
    })

    it('ignores a license-free comment attached to the first declaration', () => {
      expect(
        extractFileDescription({
          headerBlocks: [
            { text: '/** Belongs to the first declaration. */', startLine: 4, endLine: 4 },
          ],
          firstDeclarationLine: 5,
        }),
      ).toBeUndefined()
    })

    it('extracts an untagged license-free header block separated by a blank line from the first declaration', () => {
      expect(
        extractFileDescription({
          headerBlocks: [{ text: '/** File overview block. */', startLine: 1, endLine: 1 }],
          firstDeclarationLine: 3,
        }),
      ).toBe('File overview block.')
    })

    it('returns undefined when no module doc or usable header block exists', () => {
      expect(
        extractFileDescription({
          headerBlocks: [],
          firstDeclarationLine: 1,
        }),
      ).toBeUndefined()
    })
  })

  describe('normalizeContractText and formatCanonicalThrows', () => {
    it('collapses multiline whitespace and strips trailing delimiters', () => {
      expect(
        normalizeContractText('  abstract load(\n    id: string,\n  ): Promise<Change>;  '),
      ).toBe('abstract load( id: string, ): Promise<Change>')
    })

    it('deduplicates throws by normalizedKey while preserving first-seen order', () => {
      expect(
        formatCanonicalThrows([
          { displayName: 'ValidationError', normalizedKey: 'ValidationError' },
          { displayName: '\\App\\ValidationError', normalizedKey: 'ValidationError' },
          { displayName: 'StorageError', normalizedKey: 'StorageError' },
        ]),
      ).toBe('ValidationError, StorageError')
    })
  })
})
