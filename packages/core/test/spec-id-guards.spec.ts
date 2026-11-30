import { glob, readFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseSpecLock } from '../src/domain/services/parse-spec-lock.js'
import { InvalidSpecLockError } from '../src/domain/errors/invalid-spec-lock-error.js'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const coreSrcRoot = join(dirname(fileURLToPath(import.meta.url)), '../src')
const specsRoot = join(repoRoot, 'specs')

const WORKSPACE_RE_LITERAL = '/^[a-z][a-z0-9-]+$/'
const SEGMENT_RE_LITERAL = '/^[a-z0-9_][a-z0-9_-]*$/'

/** Collect absolute paths matching a cwd-relative glob pattern. */
async function collectGlob(cwd: string, pattern: string): Promise<string[]> {
  const matches: string[] = []
  for await (const match of glob(pattern, { cwd })) {
    matches.push(join(cwd, match))
  }
  return matches
}

describe('spec-id guards', () => {
  it('parses every specs/**/spec-lock.json without InvalidSpecLockError', async () => {
    const locks = await collectGlob(specsRoot, '**/spec-lock.json')
    expect(locks.length).toBeGreaterThan(0)

    const contents = await Promise.all(locks.map((lockPath) => readFile(lockPath, 'utf-8')))
    const failures: string[] = []
    for (let i = 0; i < locks.length; i++) {
      const rel = relative(repoRoot, locks[i]!)
      try {
        parseSpecLock(contents[i]!, { specId: rel, location: rel })
      } catch (err) {
        if (err instanceof InvalidSpecLockError) {
          failures.push(`${rel}: ${err.message}`)
        } else {
          throw err
        }
      }
    }

    expect(failures).toEqual([])
  }, 30_000)

  it('keeps workspace and segment regex literals only in spec-id-rules.ts', async () => {
    const files = await collectGlob(coreSrcRoot, '**/*.ts')
    const sources = await Promise.all(files.map((file) => readFile(file, 'utf-8')))
    const offenders: string[] = []

    for (let i = 0; i < files.length; i++) {
      const rel = relative(coreSrcRoot, files[i]!)
      if (rel === join('domain', 'services', 'spec-id-rules.ts')) continue
      const source = sources[i]!
      if (source.includes(WORKSPACE_RE_LITERAL) || source.includes(SEGMENT_RE_LITERAL)) {
        offenders.push(rel)
      }
    }

    expect(offenders).toEqual([])
  }, 30_000)
})
