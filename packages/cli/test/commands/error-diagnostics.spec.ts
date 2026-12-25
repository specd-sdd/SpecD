/**
 * Stack traces and error codes on command error paths that report their own errors.
 * A stack reaches stderr only when the invocation asks for diagnostics.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Command } from 'commander'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  captureStderr,
  captureStdout,
  makeMockChange,
  makeMockConfig,
  makeMockKernel,
  makeProgram,
  mockProcessExit,
} from './helpers.js'

vi.mock('../../src/commands/graph/resolve-graph-cli-context.js', () => ({
  resolveGraphCliContext: vi.fn(),
}))

vi.mock('../../src/helpers/cli-context.js', () => ({
  resolveCliContext: vi.fn(),
  buildCliKernelOptions: vi.fn(() => ({})),
}))

vi.mock('@specd/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@specd/sdk')>()),
  runIsolatedGraphIndex: vi.fn(),
}))

import { createGuideSdkEngine } from '@specd/guide/sdk'
import {
  GraphIndexWorkerExitError,
  InvalidStateTransitionError,
  runIsolatedGraphIndex,
  SpecdError,
} from '@specd/sdk'
import { resolveGraphCliContext } from '../../src/commands/graph/resolve-graph-cli-context.js'
import { resolveCliContext } from '../../src/helpers/cli-context.js'
import { registerGraphSearch } from '../../src/commands/graph/search.js'
import { registerGraphHotspots } from '../../src/commands/graph/hotspots.js'
import { registerGraphImpact } from '../../src/commands/graph/impact.js'
import { registerGraphIndex } from '../../src/commands/graph/index-graph.js'
import { registerGraphStats } from '../../src/commands/graph/stats.js'
import { registerGraphWhy } from '../../src/commands/graph/why.js'
import { registerGuideCommand } from '../../src/commands/guide/index.js'
import { registerGuideSdkCommand } from '../../src/commands/guide-sdk/index.js'
import { registerChangeTransition } from '../../src/commands/change/transition.js'
import { registerSpecOptimizations } from '../../src/commands/spec/optimizations.js'

const STACK_LINE = /^\s+at /m

class ContextError extends SpecdError {
  /**
   * Returns the error code.
   * @returns The code.
   */
  get code(): string {
    return 'CONFIG_VALIDATION_ERROR'
  }

  /** Creates the failure raised while resolving the graph context. */
  constructor() {
    super('config file not found')
  }
}

/**
 * Runs a command and returns what it wrote and how it exited.
 * @param register - Registers the command under test on the program.
 * @param args - Arguments after `node specd`.
 * @returns Captured output and exit code.
 */
async function run(
  register: (program: Command) => void,
  args: readonly string[],
): Promise<{ out: string; err: string; exit: number | undefined }> {
  const stdout = captureStdout()
  const stderr = captureStderr()
  mockProcessExit()
  const program = makeProgram()
  register(program)
  await program.parseAsync(['node', 'specd', ...args]).catch(() => {})
  const exit = vi.mocked(process.exit).mock.calls[0]?.[0]
  return { out: stdout(), err: stderr(), exit: typeof exit === 'number' ? exit : undefined }
}

/**
 * Registers a `graph` subcommand.
 * @param registerSub - Subcommand registration.
 * @returns Program registration function.
 */
function graph(registerSub: (parent: Command) => void): (program: Command) => void {
  return (program) => registerSub(program.command('graph'))
}

function resolveContext(): void {
  const config = makeMockConfig()
  vi.mocked(resolveGraphCliContext).mockResolvedValue({
    mode: 'configured',
    config,
    configFilePath: '/project/specd.yaml',
    kernel: makeMockKernel(),
    projectRoot: '/project',
    vcsRoot: '/project',
  })
}

const graphCommands = [
  ['search', registerGraphSearch, ['graph', 'search', 'x']],
  ['hotspots', registerGraphHotspots, ['graph', 'hotspots']],
  ['impact', registerGraphImpact, ['graph', 'impact', '--symbol', 'x']],
  ['index', registerGraphIndex, ['graph', 'index']],
  ['stats', registerGraphStats, ['graph', 'stats']],
  ['why', registerGraphWhy, ['graph', 'why', 'a.ts']],
] as const

beforeEach(() => {
  vi.stubEnv('SPECD_LOG_LEVEL', '')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe.each(graphCommands)('graph %s context failure', (_name, register, args) => {
  it('keeps the typed code and prints no stack by default', async () => {
    vi.mocked(resolveGraphCliContext).mockRejectedValue(new ContextError())

    const result = await run(graph(register), [...args, '--format', 'json'])

    expect(result.exit).toBe(1)
    expect((JSON.parse(result.out) as { code: string }).code).toBe('CONFIG_VALIDATION_ERROR')
    expect(result.err).not.toMatch(STACK_LINE)
  })

  it('prints the stack when diagnostics are requested', async () => {
    vi.stubEnv('SPECD_LOG_LEVEL', 'debug')
    vi.mocked(resolveGraphCliContext).mockRejectedValue(new ContextError())

    const result = await run(graph(register), args)

    expect(result.err).toMatch(STACK_LINE)
  })

  it('reports an untyped failure as unexpected with exit code 3', async () => {
    vi.mocked(resolveGraphCliContext).mockRejectedValue(new Error('boom'))

    const result = await run(graph(register), [...args, '--format', 'json'])

    expect(result.exit).toBe(3)
    expect((JSON.parse(result.out) as { code: string }).code).toBe('UNEXPECTED_ERROR')
  })
})

describe.each([
  ['search', registerGraphSearch, ['graph', 'search', 'x', '--kind', 'nope']],
  ['hotspots', registerGraphHotspots, ['graph', 'hotspots', '--kind', 'nope']],
  ['impact', registerGraphImpact, ['graph', 'impact', '--symbol', 'x', '--kind', 'nope']],
] as const)('graph %s invalid --kind', (_name, register, args) => {
  it.each([
    ['', false],
    ['debug', true],
  ])('with SPECD_LOG_LEVEL="%s" prints a stack: %s', async (level, expected) => {
    vi.stubEnv('SPECD_LOG_LEVEL', level)
    resolveContext()

    const result = await run(graph(register), args)

    expect(result.exit).toBe(1)
    expect(STACK_LINE.test(result.err)).toBe(expected)
  })
})

describe.each([
  ['without diagnostics', false],
  ['with diagnostics', true],
])('graph index failure %s', (_name, withDiagnostics) => {
  it.each([
    ['', false],
    ['debug', true],
  ])('with SPECD_LOG_LEVEL="%s" prints a stack: %s', async (level, expected) => {
    vi.stubEnv('SPECD_LOG_LEVEL', level)
    resolveContext()
    const failure = new GraphIndexWorkerExitError('Worker crashed')
    if (withDiagnostics) {
      failure.withDiagnostics({
        cause: 'exited',
        lastActivity: null,
        stdoutTail: '',
        stderrTail: '',
      })
    }
    vi.mocked(runIsolatedGraphIndex).mockRejectedValue(failure)

    const result = await run(graph(registerGraphIndex), ['graph', 'index', '--format', 'json'])

    expect(result.exit).toBe(3)
    expect((JSON.parse(result.out) as { code: string }).code).toBe(failure.code)
    expect(STACK_LINE.test(result.err)).toBe(expected)
  })
})

describe.each([
  ['guide', (program: Command) => registerGuideCommand(program)],
  [
    'guide-sdk',
    (program: Command) => registerGuideSdkCommand(program, async () => createGuideSdkEngine()),
  ],
])('%s unknown topic', (name, register) => {
  it.each([
    ['', false],
    ['debug', true],
  ])('with SPECD_LOG_LEVEL="%s" prints a stack: %s', async (level, expected) => {
    vi.stubEnv('SPECD_LOG_LEVEL', level)

    const result = await run(register, [name, 'no-such-topic'])

    expect(result.exit).toBe(1)
    expect(result.err).toContain('UNKNOWN_GUIDE_TOPIC')
    expect(STACK_LINE.test(result.err)).toBe(expected)
  })
})

describe('invalid change transition', () => {
  it.each([
    ['', 'text', false],
    ['debug', 'text', true],
    ['debug', 'json', true],
  ])('with SPECD_LOG_LEVEL="%s" in %s prints a stack: %s', async (level, format, expected) => {
    vi.stubEnv('SPECD_LOG_LEVEL', level)
    const kernel = makeMockKernel()
    vi.mocked(resolveCliContext).mockResolvedValue({
      config: makeMockConfig(),
      configFilePath: null,
      kernel,
    })
    kernel.changes.status.execute.mockResolvedValue({
      change: makeMockChange({ state: 'drafting' }),
      artifactStatuses: [],
      blockers: [],
      nextAction: { targetStep: 'designing', command: null, reason: 'design first' },
    })
    kernel.changes.transition.execute.mockRejectedValue(
      new InvalidStateTransitionError('drafting', 'done'),
    )

    const result = await run(
      (program) => registerChangeTransition(program.command('change')),
      ['change', 'transition', 'my-change', 'done', '--format', format],
    )

    expect(result.exit).toBe(1)
    expect(STACK_LINE.test(result.err)).toBe(expected)
  })
})

describe('invalid optimizations JSON', () => {
  it.each([
    ['', false],
    ['debug', true],
  ])('with SPECD_LOG_LEVEL="%s" prints a stack: %s', async (level, expected) => {
    vi.stubEnv('SPECD_LOG_LEVEL', level)
    const dir = mkdtempSync(join(tmpdir(), 'specd-diag-'))
    const input = join(dir, 'bad.json')
    writeFileSync(input, '{bad json', 'utf8')
    vi.mocked(resolveCliContext).mockResolvedValue({
      config: makeMockConfig(),
      configFilePath: null,
      kernel: makeMockKernel(),
    })

    try {
      const result = await run(
        (program) => registerSpecOptimizations(program.command('spec')),
        ['spec', 'optimizations', 'set', 'auth/login', '--input', input],
      )

      expect(result.exit).toBe(1)
      expect(STACK_LINE.test(result.err)).toBe(expected)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
