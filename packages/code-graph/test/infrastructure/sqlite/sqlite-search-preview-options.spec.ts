import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SearchCodeGraph } from '../../../src/application/use-cases/search-code-graph.js'
import { createDocumentNode } from '../../../src/domain/value-objects/document-node.js'
import { createFileNode } from '../../../src/domain/value-objects/file-node.js'
import { createSpecNode } from '../../../src/domain/value-objects/spec-node.js'
import { createSymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import { SymbolKind } from '../../../src/domain/value-objects/symbol-kind.js'
import { SQLiteGraphStore } from '../../../src/infrastructure/sqlite/sqlite-graph-store.js'

/** Line (1-based) holding the only match of the spec and document content. */
const MATCH_LINE = 71
const LATE_MATCH = [
  ...Array.from({ length: MATCH_LINE - 1 }, (_, index) => `filler line ${String(index)}`),
  'needle appears here',
].join('\n')

const COMBINATIONS = [
  { includeSnippet: false, includePreviewRange: false },
  { includeSnippet: true, includePreviewRange: false },
  { includeSnippet: false, includePreviewRange: true },
  { includeSnippet: true, includePreviewRange: true },
]

describe('SearchCodeGraph preview preferences over SQLite', () => {
  let dir: string
  let store: SQLiteGraphStore

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'code-graph-search-preview-'))
    store = new SQLiteGraphStore(dir)
    await store.open()
    const file = createFileNode({
      path: 'web:src/a.ts',
      projectRelativePath: 'packages/web/src/a.ts',
      language: 'typescript',
      contentHash: 'sha256:a',
      workspace: 'web',
      content: 'export function needle() {}\n// needle again',
    })
    const symbol = createSymbolNode({
      name: 'needle',
      kind: SymbolKind.Function,
      filePath: file.path,
      projectRelativePath: file.projectRelativePath,
      line: 1,
      column: 16,
    })
    await store.bulkLoad({
      files: [file],
      symbols: [symbol],
      specs: [
        createSpecNode({
          specId: 'web:search',
          path: 'specs/web/search',
          title: 'Search',
          contentHash: 'sha256:spec',
          content: LATE_MATCH,
          workspace: 'web',
        }),
      ],
      documents: [
        createDocumentNode({
          path: 'web:docs/search.md',
          projectRelativePath: 'packages/web/docs/search.md',
          contentHash: 'sha256:doc',
          content: LATE_MATCH,
          workspace: 'web',
        }),
      ],
      relations: [],
    })
    await store.rebuildFtsIndexes()
  })

  afterEach(async () => {
    await store.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('changes only the requested symbol preview fields', async () => {
    const ranges: unknown[] = []
    for (const preferences of COMBINATIONS) {
      const result = await new SearchCodeGraph(store).execute({
        query: 'needle',
        categories: ['symbols', 'files', 'specs', 'documents'],
        limit: 5,
        ...preferences,
      })

      const hit = result.symbols[0]!.hits[0]!
      expect('snippet' in hit).toBe(preferences.includeSnippet)
      expect('startLine' in hit).toBe(preferences.includePreviewRange)
      expect('endLine' in hit).toBe(preferences.includePreviewRange)

      for (const { startLine, endLine } of [result.specs[0]!, result.documents[0]!]) {
        expect(startLine).toBeGreaterThan(1)
        expect(startLine).toBeLessThanOrEqual(MATCH_LINE)
        expect(endLine).toBeGreaterThanOrEqual(MATCH_LINE)
      }
      expect(
        result.files[0]!.matches.map(({ range }) => [range.startLine, range.startColumn]),
      ).toEqual([[2, 3]])
      expect(hit.symbol.selectionRange).toMatchObject({ startLine: 1, startColumn: 16 })

      ranges.push({
        spec: [result.specs[0]!.startLine, result.specs[0]!.endLine],
        document: [result.documents[0]!.startLine, result.documents[0]!.endLine],
        file: result.files[0]!.matches.map(({ range }) => range),
        selection: hit.symbol.selectionRange,
      })
    }

    expect(ranges).toEqual(COMBINATIONS.map(() => ranges[0]))
  })
})
