import pino from 'pino'
import pretty from 'pino-pretty'
import { describe, expect, it, vi } from 'vitest'
import { createDefaultLogger } from '../../../src/infrastructure/logging/pino-logger.js'

vi.mock('pino-pretty', async (importOriginal) => {
  const actual = await importOriginal<{ default: (options: object) => unknown }>()
  return { default: vi.fn(actual.default) }
})

describe('createDefaultLogger', () => {
  it('routes entries to callback destinations', async () => {
    const onLog = vi.fn()
    const logger = createDefaultLogger([
      {
        target: 'callback',
        level: 'info',
        format: 'json',
        onLog,
      },
    ])

    logger.info('hello', { feature: 'logging' })
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(onLog).toHaveBeenCalled()
    const firstCall = onLog.mock.calls[0]?.[0]
    expect(firstCall?.message).toBe('hello')
  })

  it('given a json console destination, when created, then it writes to fd 2', () => {
    const destination = vi.spyOn(pino, 'destination')

    createDefaultLogger([{ target: 'console', level: 'info', format: 'json' }])
    createDefaultLogger([])

    expect(destination.mock.calls).toEqual([[2], [2]])
    destination.mockRestore()
  })

  it('given a pretty console destination, when created, then it writes to fd 2', () => {
    createDefaultLogger([{ target: 'console', level: 'info', format: 'pretty' }])

    expect(pretty).toHaveBeenCalledWith(expect.objectContaining({ destination: 2 }))
  })

  it('supports child logger creation', () => {
    const logger = createDefaultLogger([])
    const child = logger.child({ scope: 'child' })
    expect(typeof child.info).toBe('function')
    expect(() => child.info('ok')).not.toThrow()
  })

  it('exposes level checks', () => {
    const logger = createDefaultLogger([])
    expect(logger.isLevelEnabled('debug')).toBe(false)
    expect(logger.isLevelEnabled('info')).toBe(true)
  })
})
