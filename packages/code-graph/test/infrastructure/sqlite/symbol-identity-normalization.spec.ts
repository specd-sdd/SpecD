import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import {
  buildTrigramOrQuery,
  toSqliteAsciiLower,
  toSymbolIdentityComponents,
} from '../../../src/infrastructure/sqlite/symbol-identity-normalization.js'

describe('symbol-identity-normalization', () => {
  describe('toSqliteAsciiLower', () => {
    it('matches SQLite built-in lower() identically for ASCII and non-ASCII strings', () => {
      const db = new Database(':memory:')
      try {
        const lowerStmt = db.prepare('SELECT lower(?) AS value')
        const samples = [
          '',
          'SearchCodeGraph',
          'CodeGraphProvider.search',
          'core:change',
          'ABC_123-xyz/foo.bar',
          'İndexService',
          'ΣymbolParser',
          'ÄÖÜ_Test',
          'ΩmegaHandler',
          '🚀LaunchApp',
        ]
        for (const sample of samples) {
          const sqliteLower = (lowerStmt.get(sample) as { value: string }).value
          expect(toSqliteAsciiLower(sample)).toBe(sqliteLower)
        }
      } finally {
        db.close()
      }
    })
  })

  describe('toSymbolIdentityComponents', () => {
    it('matches SQLite 5-delimiter component normalization identically', () => {
      const db = new Database(':memory:')
      try {
        const compStmt = db.prepare(
          `SELECT (' ' || replace(replace(replace(replace(replace(lower(?), ':', ' '), '/', ' '), '_', ' '), '.', ' '), '-', ' ') || ' ') AS value`,
        )
        const samples = [
          '',
          'core:change',
          'CodeGraphProvider.search',
          'my_pkg/sub-dir:Item.name',
          'SearchCodeGraph',
          'İndex_Service:run',
        ]
        for (const sample of samples) {
          const sqliteComp = (compStmt.get(sample) as { value: string }).value
          expect(toSymbolIdentityComponents(toSqliteAsciiLower(sample))).toBe(sqliteComp)
        }
      } finally {
        db.close()
      }
    })
  })

  describe('buildTrigramOrQuery', () => {
    it('formats empty, single, multi-token, and quote-containing tokens', () => {
      expect(buildTrigramOrQuery([])).toBe('')
      expect(buildTrigramOrQuery(['search'])).toBe('"search"')
      expect(buildTrigramOrQuery(['search', 'code', 'graph'])).toBe('"search" OR "code" OR "graph"')
      expect(buildTrigramOrQuery(['a"b', 'foo'])).toBe('"a""b" OR "foo"')
    })
  })
})
