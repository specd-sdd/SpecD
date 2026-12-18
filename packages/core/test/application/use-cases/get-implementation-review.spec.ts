import { describe, it, expect } from 'vitest'
import { GetImplementationReview } from '../../../src/application/use-cases/get-implementation-review.js'
import { ChangeNotFoundError } from '../../../src/application/errors/change-not-found-error.js'
import { makeChange, makeChangeRepository } from './helpers.js'

describe('GetImplementationReview', () => {
  it('throws ChangeNotFoundError when the change does not exist', async () => {
    const uc = new GetImplementationReview(makeChangeRepository())
    await expect(uc.execute({ name: 'missing' })).rejects.toThrow(ChangeNotFoundError)
  })

  it('returns trackedFiles, links, removedLinks, and specIds from ChangeRepository only', async () => {
    const change = makeChange('review-removed', { specIds: ['core:change'] })
    change.trackImplementationFile('packages/core/src/a.ts', 'open')
    change.addImplementationLink({
      specId: 'core:change',
      file: 'packages/core/src/a.ts',
      fileLinkExplicit: true,
    })
    change.addRemovedImplementationLink({
      specId: 'core:change',
      file: 'packages/core/src/legacy.ts',
    })
    change.addRemovedImplementationLink({
      specId: 'core:change',
      file: 'packages/core/src/b.ts',
      symbols: ['oldFn'],
    })

    const uc = new GetImplementationReview(makeChangeRepository([change]))
    const result = await uc.execute({ name: 'review-removed' })

    expect(result.specIds).toEqual(['core:change'])
    expect(result.implementationTracking.trackedFiles).toEqual([
      { file: 'packages/core/src/a.ts', state: 'open' },
    ])
    expect(result.implementationTracking.links).toEqual([
      { specId: 'core:change', file: 'packages/core/src/a.ts', fileLinkExplicit: true },
    ])
    expect(result.implementationTracking.removedLinks).toEqual([
      { specId: 'core:change', file: 'packages/core/src/legacy.ts' },
      { specId: 'core:change', file: 'packages/core/src/b.ts', symbols: ['oldFn'] },
    ])
  })
})
