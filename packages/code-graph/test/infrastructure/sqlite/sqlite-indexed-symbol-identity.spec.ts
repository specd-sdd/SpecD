import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SQLiteGraphDatabase } from '../../../src/infrastructure/sqlite/sqlite-graph-database.js'
import { SQLiteGraphStore } from '../../../src/infrastructure/sqlite/sqlite-graph-store.js'
import { SQLITE_SCHEMA_VERSION } from '../../../src/infrastructure/sqlite/schema.js'
import { GraphStorageRecoveryRequiredError } from '../../../src/domain/errors/graph-storage-recovery-required-error.js'
import { createFileNode } from '../../../src/domain/value-objects/file-node.js'
import { createSymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import {
  SymbolKind,
  type SymbolKind as SymbolKindValue,
} from '../../../src/domain/value-objects/symbol-kind.js'
import { readStorageGeneration } from '../../../src/infrastructure/storage-generation.js'

interface CapturedQuery {
  readonly sql: string
  readonly params: readonly unknown[]
}

interface RawStatement {
  all(...params: unknown[]): unknown[]
  get(...params: unknown[]): unknown
}

interface RawConnection {
  prepare(sql: string): RawStatement
}

function captureSearchStatements(database: SQLiteGraphDatabase): CapturedQuery[] {
  const captured: CapturedQuery[] = []
  const connection = database['db'] as unknown as RawConnection
  const originalPrepare = connection.prepare.bind(connection)
  connection.prepare = (sql: string) => {
    const stmt = originalPrepare(sql)
    return {
      all: (...params: unknown[]) => {
        if (sql.includes('WITH raw_candidates AS')) {
          captured.push({ sql, params })
        }
        return stmt.all(...params)
      },
      get: (...params: unknown[]) => stmt.get(...params),
    }
  }
  return captured
}

function explainPlan(database: SQLiteGraphDatabase, query: CapturedQuery): string[] {
  const connection = database['db'] as unknown as RawConnection
  const rows = connection.prepare(`EXPLAIN QUERY PLAN ${query.sql}`).all(...query.params) as Array<{
    detail: string
  }>
  return rows.map((row) => row.detail)
}

function makeFile(workspace: string, relPath: string, content: string) {
  return createFileNode({
    path: `${workspace}:${relPath}`,
    projectRelativePath: `packages/${workspace}/${relPath}`,
    language: 'typescript',
    contentHash: `sha256:${workspace}:${relPath}`,
    workspace,
    content,
  })
}

function makeSymbol(
  filePath: string,
  projectRelativePath: string,
  name: string,
  kind: SymbolKindValue = SymbolKind.Function,
  line = 1,
  comment?: string,
) {
  return createSymbolNode({
    name,
    kind,
    filePath,
    projectRelativePath,
    line,
    column: 0,
    ...(comment !== undefined ? { comment } : {}),
  })
}

describe('SQLite indexed symbol identity search (schema v18)', () => {
  const tempDirs: string[] = []

  function createTempDir(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('creates v18 stored name_lc/name_comp columns, symbol_name_tri, and rejects v17 or missing columns', async () => {
    expect(SQLITE_SCHEMA_VERSION).toBe(18)

    const dir = createTempDir('code-graph-v18-schema-')
    const store = new SQLiteGraphStore(dir)
    await store.open()
    await store.close()

    const dbPath = join(dir, 'graph', 'code-graph.sqlite')
    const raw = new Database(dbPath)
    try {
      const symbolColumns = raw.prepare('PRAGMA table_xinfo(symbols)').all() as Array<{
        name: string
        hidden: number
      }>
      const nameLc = symbolColumns.find((col) => col.name === 'name_lc')
      const nameComp = symbolColumns.find((col) => col.name === 'name_comp')
      expect(nameLc).toBeDefined()
      expect(nameLc?.hidden).toBe(0)
      expect(nameComp).toBeDefined()
      expect(nameComp?.hidden).toBe(0)

      const triTable = raw
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name = 'symbol_name_tri'",
        )
        .get() as { name: string; sql: string } | undefined
      expect(triTable?.name).toBe('symbol_name_tri')
      expect(triTable?.sql).toContain('trigram')

      // Stamp v17 to verify rejection and destructive recreate recovery
      raw.prepare("UPDATE meta SET value = '17' WHERE key = 'schemaVersion'").run()
    } finally {
      raw.close()
    }

    const genBefore = readStorageGeneration(dir)
    const v17Store = new SQLiteGraphStore(dir)
    await expect(v17Store.open()).rejects.toThrow(GraphStorageRecoveryRequiredError)
    await v17Store.recreate()
    expect(readStorageGeneration(dir).token).not.toBe(genBefore.token)
    await v17Store.open()
    await v17Store.close()

    // Simulate a v18 DB missing name_lc / name_comp
    const corruptDir = createTempDir('code-graph-v18-missing-cols-')
    const corruptStore = new SQLiteGraphStore(corruptDir)
    await corruptStore.open()
    await corruptStore.close()

    const corruptDb = new Database(join(corruptDir, 'graph', 'code-graph.sqlite'))
    try {
      corruptDb.exec('PRAGMA foreign_keys = OFF; DROP TABLE symbols;')
      corruptDb.exec(`
        CREATE TABLE symbols (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          kind TEXT NOT NULL,
          file_path TEXT NOT NULL,
          project_relative_path TEXT NOT NULL DEFAULT '',
          parent_id TEXT,
          line INTEGER NOT NULL,
          column_number INTEGER NOT NULL,
          end_line INTEGER NOT NULL,
          end_column INTEGER NOT NULL,
          selection_start_line INTEGER NOT NULL,
          selection_start_column INTEGER NOT NULL,
          selection_end_line INTEGER NOT NULL,
          selection_end_column INTEGER NOT NULL,
          comment TEXT,
          declaration_text TEXT,
          return_type_text TEXT,
          return_type_supplement TEXT,
          throws_text TEXT,
          throws_supplement TEXT,
          return_principal_logical_id TEXT,
          return_principal_requires_unwrap INTEGER,
          search_text TEXT NOT NULL
        );
      `)
    } finally {
      corruptDb.close()
    }

    const reopenCorrupt = new SQLiteGraphStore(corruptDir)
    await expect(reopenCorrupt.open()).rejects.toThrow(GraphStorageRecoveryRequiredError)
    await reopenCorrupt.close()
  })

  it('uses symbol_name_tri without SCAN symbols for >=3-char queries and omits fallback branch', async () => {
    const dir = createTempDir('code-graph-v18-plan-')
    const db = new SQLiteGraphDatabase()
    await db.open(dir)
    try {
      const file = makeFile(
        'core',
        'src/search.ts',
        [
          'export class SearchCodeGraph {}',
          'export class CodeGraphProvider { search() {} }',
          'export class ChangeRepository {}',
          'export class InvalidGraphStoreConfigurationError {}',
          'export function score() {}',
          'export const core_change = 1',
        ].join('\n'),
      )
      db.upsertFile(
        file,
        [
          makeSymbol(file.path, file.projectRelativePath, 'SearchCodeGraph', SymbolKind.Class, 1),
          makeSymbol(
            file.path,
            file.projectRelativePath,
            'CodeGraphProvider.search',
            SymbolKind.Method,
            2,
          ),
          makeSymbol(file.path, file.projectRelativePath, 'ChangeRepository', SymbolKind.Class, 3),
          makeSymbol(
            file.path,
            file.projectRelativePath,
            'InvalidGraphStoreConfigurationError',
            SymbolKind.Class,
            4,
          ),
          makeSymbol(file.path, file.projectRelativePath, 'score', SymbolKind.Function, 5),
          makeSymbol(file.path, file.projectRelativePath, 'core:change', SymbolKind.Variable, 6),
        ],
        [],
      )
      db.rebuildFtsIndexes()

      const captured = captureSearchStatements(db)
      const queries = [
        'SearchCodeGraph',
        'CodeGraphProvider.search',
        'core:change',
        'pository',
        'figuration',
      ]

      for (const q of queries) {
        captured.length = 0
        const hits = db.searchSymbols(q, { query: q, limit: 20 })
        expect(hits.length).toBeGreaterThan(0)
        expect(captured.length).toBe(1)

        const stmt = captured[0]!
        expect(stmt.sql).toContain('FROM symbol_name_tri')
        expect(stmt.sql).not.toContain('instr(s.name_lc')
        expect(stmt.sql).not.toContain('WHERE 0')

        const plan = explainPlan(db, stmt)
        expect(plan.some((line) => line.includes('symbol_name_tri'))).toBe(true)
        expect(plan.some((line) => /\bSCAN\s+(?:symbols|s)\b/.test(line))).toBe(false)
      }
    } finally {
      db.close()
    }
  })

  it('uses short-token fallback for 1-2 char tokens while preserving ranking and exact/component/fragment equivalence', async () => {
    const dir = createTempDir('code-graph-v18-ranking-')
    const db = new SQLiteGraphDatabase()
    await db.open(dir)
    try {
      const f1 = makeFile(
        'core',
        'src/a.ts',
        'export function id() {}\nexport const x = 1\nexport function ab() {}',
      )
      const f2 = makeFile(
        'cli',
        'src/b.ts',
        'export class core_change {}\nexport class score {}\nexport class ChangeRepository {}\nexport function helper() {}',
      )
      db.upsertFile(
        f1,
        [
          makeSymbol(f1.path, f1.projectRelativePath, 'id', SymbolKind.Function, 1),
          makeSymbol(f1.path, f1.projectRelativePath, 'x', SymbolKind.Variable, 2),
          makeSymbol(f1.path, f1.projectRelativePath, 'ab', SymbolKind.Function, 3),
          makeSymbol(f1.path, f1.projectRelativePath, 'idSearch', SymbolKind.Function, 4),
        ],
        [],
      )
      db.upsertFile(
        f2,
        [
          makeSymbol(f2.path, f2.projectRelativePath, 'core:change', SymbolKind.Class, 1),
          makeSymbol(f2.path, f2.projectRelativePath, 'score', SymbolKind.Class, 2),
          makeSymbol(f2.path, f2.projectRelativePath, 'ChangeRepository', SymbolKind.Class, 3),
          makeSymbol(
            f2.path,
            f2.projectRelativePath,
            'helper',
            SymbolKind.Function,
            4,
            'mentions pository in comment',
          ),
        ],
        [],
      )
      db.rebuildFtsIndexes()

      const captured = captureSearchStatements(db)

      // Short-token-only query
      const idHits = db.searchSymbols('id', { query: 'id', limit: 10 })
      expect(idHits[0]?.symbol.name).toBe('id')
      expect(idHits.map((h) => h.symbol.name)).toContain('idSearch')
      expect(captured[captured.length - 1]?.sql).toContain('instr(s.name_lc, ?)')
      expect(captured[captured.length - 1]?.sql).not.toContain('FROM symbol_name_tri')

      // Mixed short + long token query
      const mixedHits = db.searchSymbols('id search', { query: 'id search', limit: 10 })
      expect(mixedHits[0]?.symbol.name).toBe('idSearch')
      expect(captured[captured.length - 1]?.sql).toContain('FROM symbol_name_tri')
      expect(captured[captured.length - 1]?.sql).toContain('instr(s.name_lc, ?)')

      // Component match (core in core:change) outranks arbitrary substring (core in score)
      const coreHits = db.searchSymbols('core', { query: 'core', limit: 10 })
      const coreIdx = coreHits.findIndex((h) => h.symbol.name === 'core:change')
      const scoreIdx = coreHits.findIndex((h) => h.symbol.name === 'score')
      expect(coreIdx).toBeGreaterThanOrEqual(0)
      expect(scoreIdx).toBeGreaterThan(coreIdx)

      // Fragment-only match outranks comment-only match
      const fragHits = db.searchSymbols('pository', { query: 'pository', limit: 10 })
      expect(fragHits[0]?.symbol.name).toBe('ChangeRepository')

      // Filters apply before limit
      const filtered = db.searchSymbols('core', {
        query: 'core',
        workspace: 'cli',
        kinds: [SymbolKind.Class],
        limit: 1,
      })
      expect(filtered).toHaveLength(1)
      expect(filtered[0]?.symbol.name).toBe('core:change')
    } finally {
      db.close()
    }
  })

  it('persists name_lc matching SQLite ASCII-only lower() for non-ASCII symbols across upsertFile and bulk staging', async () => {
    const dir = createTempDir('code-graph-v18-nonascii-')
    const db = new SQLiteGraphDatabase()
    await db.open(dir)
    try {
      const f1 = makeFile('core', 'src/unicode1.ts', 'export class İndexService {}')
      const f2 = makeFile('core', 'src/unicode2.ts', 'export class ΣymbolParser {}')

      db.upsertFile(
        f1,
        [makeSymbol(f1.path, f1.projectRelativePath, 'İndexService', SymbolKind.Class, 1)],
        [],
      )

      db.beginBulkStagingSession()
      db.stageBulkFiles([f2])
      db.stageBulkSymbols([
        makeSymbol(f2.path, f2.projectRelativePath, 'ΣymbolParser', SymbolKind.Class, 1),
      ])
      db.commitBulkStagingSession({ rebuildSearchIndexes: true })

      const raw = db['db'] as unknown as RawConnection
      const mismatched = raw
        .prepare(
          'SELECT id, name, name_lc, lower(name) AS sql_lc FROM symbols WHERE name_lc != lower(name)',
        )
        .all()
      expect(mismatched).toEqual([])

      const hits = db.searchSymbols('Service', { query: 'Service', limit: 10 })
      expect(hits.map((h) => h.symbol.name)).toContain('İndexService')
    } finally {
      db.close()
    }
  })

  it('keeps symbol_name_tri synchronized across upsertFile, removeFile, bulk staging, rebuildFtsIndexes, and clear', async () => {
    const dir = createTempDir('code-graph-v18-sync-')
    const db = new SQLiteGraphDatabase()
    await db.open(dir)
    try {
      const assertSynced = () => {
        const raw = db['db'] as unknown as RawConnection
        const symRows = raw.prepare('SELECT id, name_lc FROM symbols ORDER BY id').all()
        const triRows = raw.prepare('SELECT id, name_lc FROM symbol_name_tri ORDER BY id').all()
        expect(triRows).toEqual(symRows)
      }

      const f1 = makeFile('core', 'src/one.ts', 'export class AlphaService {}')
      const f2 = makeFile('core', 'src/two.ts', 'export class BetaRepo {}')

      // 1. upsertFile insert
      db.upsertFile(
        f1,
        [makeSymbol(f1.path, f1.projectRelativePath, 'AlphaService', SymbolKind.Class, 1)],
        [],
      )
      assertSynced()
      expect(
        db.searchSymbols('AlphaService', { query: 'AlphaService' }).map((h) => h.symbol.name),
      ).toEqual(['AlphaService'])

      // 2. upsertFile update
      db.upsertFile(
        f1,
        [makeSymbol(f1.path, f1.projectRelativePath, 'GammaRepo', SymbolKind.Class, 1)],
        [],
      )
      assertSynced()
      expect(db.searchSymbols('AlphaService', { query: 'AlphaService' })).toEqual([])
      expect(
        db.searchSymbols('GammaRepo', { query: 'GammaRepo' }).map((h) => h.symbol.name),
      ).toEqual(['GammaRepo'])

      // 3. bulk staging with rebuildSearchIndexes: false
      db.beginBulkStagingSession()
      db.stageBulkFiles([f2])
      db.stageBulkSymbols([
        makeSymbol(f2.path, f2.projectRelativePath, 'BetaRepo', SymbolKind.Class, 1),
      ])
      db.commitBulkStagingSession({ rebuildSearchIndexes: false })
      assertSynced()
      expect(db.searchSymbols('BetaRepo', { query: 'BetaRepo' })[0]?.symbol.name).toBe('BetaRepo')

      // 4. bulk staging removal + rebuildSearchIndexes: true
      db.beginBulkStagingSession()
      db.stageBulkRemovals('file', [f1.path])
      db.commitBulkStagingSession({ rebuildSearchIndexes: true })
      assertSynced()

      // 5. removeFile
      db.removeFile(f2.path)
      assertSynced()

      // 6. rebuildFtsIndexes and clear
      db.upsertFile(
        f1,
        [makeSymbol(f1.path, f1.projectRelativePath, 'DeltaRepo', SymbolKind.Class, 1)],
        [],
      )
      db.rebuildFtsIndexes()
      assertSynced()
      db.clear()
      assertSynced()
    } finally {
      db.close()
    }
  })

  it('produces identical symbol search results and scores for LF and CRLF indexed sources', async () => {
    const lfDir = createTempDir('code-graph-v18-lf-')
    const crlfDir = createTempDir('code-graph-v18-crlf-')
    const lfDb = new SQLiteGraphDatabase()
    const crlfDb = new SQLiteGraphDatabase()
    await lfDb.open(lfDir)
    await crlfDb.open(crlfDir)
    try {
      const lines = [
        'export class ChangeRepository {',
        '  findById() {}',
        '}',
        'export function searchCoreChange() {}',
      ]
      const lfFile = makeFile('core', 'src/repo.ts', lines.join('\n'))
      const crlfFile = makeFile('core', 'src/repo.ts', lines.join('\r\n'))

      const makeSyms = (file: ReturnType<typeof makeFile>) => [
        makeSymbol(file.path, file.projectRelativePath, 'ChangeRepository', SymbolKind.Class, 1),
        makeSymbol(file.path, file.projectRelativePath, 'findById', SymbolKind.Method, 2),
        makeSymbol(file.path, file.projectRelativePath, 'searchCoreChange', SymbolKind.Function, 4),
      ]

      lfDb.upsertFile(lfFile, makeSyms(lfFile), [])
      crlfDb.upsertFile(crlfFile, makeSyms(crlfFile), [])

      const checkParity = () => {
        for (const q of ['ChangeRepository', 'pository', 'core change', 'id']) {
          const lfHits = lfDb.searchSymbols(q, { query: q, limit: 10 })
          const crlfHits = crlfDb.searchSymbols(q, { query: q, limit: 10 })
          expect(lfHits.map((h) => ({ id: h.symbol.id, score: h.score }))).toEqual(
            crlfHits.map((h) => ({ id: h.symbol.id, score: h.score })),
          )
        }
      }

      checkParity()
      lfDb.rebuildFtsIndexes()
      crlfDb.rebuildFtsIndexes()
      checkParity()
    } finally {
      lfDb.close()
      crlfDb.close()
    }
  })
})
