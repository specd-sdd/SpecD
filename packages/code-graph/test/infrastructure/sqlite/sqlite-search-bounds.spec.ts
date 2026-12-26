import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SQLiteGraphDatabase } from '../../../src/infrastructure/sqlite/sqlite-graph-database.js'
import { createFileNode } from '../../../src/domain/value-objects/file-node.js'
import { createSymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import { createSpecNode } from '../../../src/domain/value-objects/spec-node.js'
import { createDocumentNode } from '../../../src/domain/value-objects/document-node.js'
import { SymbolKind } from '../../../src/domain/value-objects/symbol-kind.js'

/** One statement execution observed on the SQLite connection. */
interface Execution {
  readonly sql: string
  readonly rows: number
}

interface RecordedStatement {
  all(...params: unknown[]): unknown[]
  get(...params: unknown[]): unknown
}

interface RecordedConnection {
  prepare(sql: string): RecordedStatement
}

/**
 * Records every `all` and `get` issued through the database connection.
 * @param database - Open database.
 * @returns The live execution log.
 */
function record(database: SQLiteGraphDatabase): Execution[] {
  const log: Execution[] = []
  const connection = database['db'] as unknown as RecordedConnection
  const prepare = connection.prepare.bind(connection)
  connection.prepare = (sql) => {
    const statement = prepare(sql)
    return {
      all: (...params) => {
        const rows = statement.all(...params)
        log.push({ sql, rows: rows.length })
        return rows
      },
      get: (...params) => {
        const row = statement.get(...params)
        log.push({ sql, rows: row === undefined ? 0 : 1 })
        return row
      },
    }
  }
  return log
}

const SELECTOR_PATHS = ['app/(auth)/a', 'app/[id]/b', 'app/c+d/c', 'app/100%/d', 'app/e_f/e']

/**
 * Builds a file whose symbol matches the shared query token.
 * @param path - Workspace-relative path without extension.
 * @param names - Symbol names declared by the file.
 * @returns File and symbol fixtures.
 */
function fixture(path: string, names: readonly string[]) {
  const file = createFileNode({
    path: `web:${path}.ts`,
    projectRelativePath: `packages/web/${path}.ts`,
    language: 'typescript',
    contentHash: `sha256:${path}`,
    workspace: 'web',
    content: names.map((name) => `export function ${name}() {}`).join('\n'),
  })
  const symbols = names.map((name, index) =>
    createSymbolNode({
      name,
      kind: SymbolKind.Function,
      filePath: file.path,
      projectRelativePath: file.projectRelativePath,
      line: index + 1,
      column: 0,
    }),
  )
  return { file, symbols }
}

describe('SQLiteGraphDatabase bounded search', () => {
  let dir: string
  let database: SQLiteGraphDatabase

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'code-graph-search-bounds-'))
    database = new SQLiteGraphDatabase()
    await database.open(dir)
    const fixtures = [
      fixture('src/shared', ['needleOne', 'needleTwo', 'needleThree']),
      ...SELECTOR_PATHS.map((path, index) => fixture(path, [`needle${String(index)}`])),
    ]
    for (const { file, symbols } of fixtures) {
      database.upsertFile(file, symbols, [])
      database.upsertDocument(
        createDocumentNode({
          path: `${file.path}.md`,
          projectRelativePath: `${file.projectRelativePath}.md`,
          contentHash: file.contentHash,
          content: 'needle',
          workspace: 'web',
        }),
      )
      database.upsertSpec(
        createSpecNode({
          specId: `web:needle/${file.contentHash}`,
          path: file.path,
          title: 'needle',
          contentHash: file.contentHash,
          content: 'needle',
          workspace: 'web',
        }),
        [],
      )
    }
    database.rebuildFtsIndexes()
  })

  afterEach(() => {
    database.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('never selects file content when no preview is requested', () => {
    const log = record(database)

    const hits = database.searchSymbols('needle', { query: 'needle', limit: 3 })

    expect(hits).toHaveLength(3)
    expect(log).toHaveLength(1)
    expect(log[0]!.sql).not.toContain('content')
    expect(Object.keys(hits[0]!).sort()).toEqual(['score', 'symbol'])
  })

  it('reads each retained file once after the limit', () => {
    const log = record(database)

    const hits = database.searchSymbols('needle', {
      query: 'needle',
      limit: 3,
      filePattern: 'web:src/*',
      includeSnippet: true,
    })

    expect(hits).toHaveLength(3)
    expect(log).toHaveLength(2)
    expect(log[0]!.sql).not.toContain('files')
    expect(log[1]!.sql).toContain('FROM files')
  })

  it('hands no more rows than the limit to JavaScript', () => {
    const log = record(database)

    database.searchSymbols('needle', { query: 'needle', limit: 2 })
    database.searchSpecs('needle', { query: 'needle', limit: 2 })
    database.searchDocuments('needle', { query: 'needle', limit: 2 })

    // One symbol statement, then ranking, node and snippet statements for specs and documents.
    expect(log.map((execution) => execution.rows)).toEqual([2, 2, 2, 2, 2, 2, 2])
  })

  it('reads spec and document content and snippets only after the limit', () => {
    const searches = [
      () => database.searchSpecs('needle', { query: 'needle', limit: 2 }),
      () => database.searchDocuments('needle', { query: 'needle', limit: 2 }),
    ]

    for (const search of searches) {
      const log = record(database)

      const hits = search()

      const [ranking, ...followUps] = log
      expect(ranking!.sql).not.toContain('snippet(')
      expect(ranking!.sql).not.toMatch(/\.content\b/)
      expect(followUps).toHaveLength(2)
      expect(followUps.every((execution) => execution.rows <= 2)).toBe(true)
      expect(hits.map((hit) => hit.snippet)).toEqual(['needle', 'needle'])
      expect(hits.map((hit) => hit.score)).toEqual(
        hits.map((hit) => hit.score).sort((a, b) => b - a),
      )
    }
  })

  it('returns an empty snippet for a hit found only through its identity', () => {
    const options = { query: 'eedl', limit: 1 }

    expect(database.searchSpecs('eedl', options).map((hit) => hit.snippet)).toEqual([''])
    database.upsertDocument(
      createDocumentNode({
        path: 'web:docs/repository.md',
        projectRelativePath: 'packages/web/docs/repository.md',
        contentHash: 'sha256:repository',
        content: 'unrelated',
        workspace: 'web',
      }),
    )
    database.rebuildFtsIndexes()

    const documents = database.searchDocuments('pository', { query: 'pository' })

    expect(documents.map((hit) => [hit.document.path, hit.snippet])).toEqual([
      ['web:docs/repository.md', ''],
    ])
  })

  it('runs only the ranking statement when no spec or document is retained', () => {
    const options = { query: 'needle', excludeWorkspaces: ['web'] }
    const log = record(database)

    expect(database.searchSpecs('needle', options)).toEqual([])
    expect(database.searchDocuments('needle', options)).toEqual([])
    expect(log).toHaveLength(2)
  })

  it('matches selector metacharacters literally on project-relative paths', () => {
    for (const path of SELECTOR_PATHS) {
      const filePattern = `packages/web/${path}.ts`

      const hits = database.searchSymbols('needle', { query: 'needle', filePattern })

      expect(hits.map((hit) => hit.symbol.filePath)).toEqual([`web:${path}.ts`])
    }
  })

  it('returns a lower-ranked row when higher-ranked rows are filtered out', () => {
    const excludePaths = ['web:src/*', 'web:app/(*', 'web:app/[*', 'web:app/c*', 'web:app/1*']
    const options = { query: 'needle', limit: 1, excludePaths }

    expect(database.searchSymbols('needle', options).map((hit) => hit.symbol.filePath)).toEqual([
      'web:app/e_f/e.ts',
    ])
    expect(database.searchSpecs('needle', options).map((hit) => hit.spec.path)).toEqual([
      'web:app/e_f/e.ts',
    ])
    expect(database.searchDocuments('needle', options).map((hit) => hit.document.path)).toEqual([
      'web:app/e_f/e.ts.md',
    ])
  })

  it('does not read files whose candidates were cut by the limit', () => {
    const log = record(database)

    database.searchSymbols('needle', { query: 'needle', limit: 1, includeSnippet: true })

    expect(log).toHaveLength(2)
  })

  it('applies kind, workspace, and excluded-workspace filters before the limit', () => {
    const trapFile = createFileNode({
      path: 'web:src/kind-trap.ts',
      projectRelativePath: 'packages/web/src/kind-trap.ts',
      language: 'typescript',
      contentHash: 'sha256:kind-trap',
      workspace: 'web',
      content: 'export class needle {}',
    })
    const trap = createSymbolNode({
      name: 'needle',
      kind: SymbolKind.Class,
      filePath: trapFile.path,
      projectRelativePath: trapFile.projectRelativePath,
      line: 1,
      column: 0,
    })
    const file = createFileNode({
      path: 'api:src/z.ts',
      projectRelativePath: 'packages/api/src/z.ts',
      language: 'typescript',
      contentHash: 'sha256:api',
      workspace: 'api',
      content: 'export function needle() {}',
    })
    const symbol = createSymbolNode({
      name: 'needle',
      kind: SymbolKind.Function,
      filePath: file.path,
      projectRelativePath: file.projectRelativePath,
      line: 1,
      column: 0,
    })
    database.upsertFile(trapFile, [trap], [])
    database.upsertFile(file, [symbol], [])
    database.rebuildFtsIndexes()

    expect(
      database.searchSymbols('needle', { query: 'needle', limit: 1 }).map((hit) => hit.symbol.id),
    ).toEqual([trap.id])

    for (const filter of [
      { kinds: [SymbolKind.Function] },
      { excludeWorkspaces: ['web'] },
      { workspace: 'api' },
    ]) {
      const hits = database.searchSymbols('needle', { query: 'needle', limit: 1, ...filter })

      expect(hits.map((hit) => hit.symbol.id)).toEqual([symbol.id])
    }
  })

  it('treats a negative limit as empty rather than unlimited', () => {
    const options = { query: 'needle', limit: -1 }

    expect(database.searchSymbols('needle', options)).toEqual([])
    expect(database.searchSpecs('needle', options)).toEqual([])
    expect(database.searchDocuments('needle', options)).toEqual([])
  })

  it('selects no content when reading file summaries by path', () => {
    const log = record(database)

    const summaries = database.getFileSummariesByPaths([
      'web:src/shared.ts',
      'web:missing.ts',
      'web:src/shared.ts',
    ])

    expect(summaries.map((summary) => summary.path)).toEqual(['web:src/shared.ts'])
    expect(summaries[0]).not.toHaveProperty('content')
    expect(summaries[0]).not.toHaveProperty('description')
    expect(log).toHaveLength(1)
    expect(log[0]!.sql).toContain('FROM files')
    expect(log[0]!.sql).not.toMatch(/\bcontent\b/)
    expect(log[0]!.sql).not.toMatch(/\bdescription\b/)
    expect(log[0]!.rows).toBe(1)
    expect(database.getFileSummariesByPaths([])).toEqual([])
  })
})
