import { describe, it, expect } from 'vitest'
import { createFileNode } from '../../../src/domain/value-objects/file-node.js'

describe('FileNode', () => {
  it('creates a file node with normalized path', () => {
    const node = createFileNode({
      path: 'src\\domain\\file.ts',
      projectRelativePath: '',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'core',
    })
    expect(node.path).toBe('src/domain/file.ts')
    expect(node.language).toBe('typescript')
    expect(node.contentHash).toBe('sha256:abc')
    expect(node.workspace).toBe('core')
    expect(node.description).toBeUndefined()
  })

  it('preserves forward-slash paths', () => {
    const node = createFileNode({
      path: 'src/domain/file.ts',
      projectRelativePath: '',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'core',
    })
    expect(node.path).toBe('src/domain/file.ts')
  })

  it('supports optional description and never carries embedding', () => {
    const withDescription = createFileNode({
      path: 'file.ts',
      projectRelativePath: '',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'core',
      description: 'Module overview',
    })
    expect(withDescription.description).toBe('Module overview')
    expect('embedding' in withDescription).toBe(false)

    const withoutDescription = createFileNode({
      path: 'file.ts',
      projectRelativePath: '',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'core',
    })
    expect(withoutDescription.description).toBeUndefined()
    expect('embedding' in withoutDescription).toBe(false)
  })

  it('equality remains path-only even with different descriptions', () => {
    const fileA = createFileNode({
      path: 'core:src/index.ts',
      projectRelativePath: 'packages/core/src/index.ts',
      language: 'typescript',
      contentHash: 'sha256:hash1',
      workspace: 'core',
      description: 'First overview',
    })
    const fileB = createFileNode({
      path: 'core:src/index.ts',
      projectRelativePath: 'packages/core/src/index.ts',
      language: 'typescript',
      contentHash: 'sha256:hash2',
      workspace: 'core',
      description: 'Second overview',
    })
    expect(fileA.path).toBe(fileB.path)
    expect(fileA.description).not.toBe(fileB.description)
  })

  it('workspace value is passed through as-is', () => {
    const node = createFileNode({
      path: 'org/core/src/index.ts',
      projectRelativePath: '',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'org/core',
    })
    expect(node.workspace).toBe('org/core')
  })

  it('supports root-namespaced canonical paths', () => {
    const node = createFileNode({
      path: 'root:dev/scripts/sync.ts',
      projectRelativePath: 'dev/scripts/sync.ts',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'root',
    })
    expect(node.path).toBe('root:dev/scripts/sync.ts')
    expect(node.workspace).toBe('root')
  })

  it('normalizes projectRelativePath with backslashes', () => {
    const node = createFileNode({
      path: 'core:src/model.ts',
      projectRelativePath: 'packages\\core\\src\\model.ts',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'core',
    })
    expect(node.projectRelativePath).toBe('packages/core/src/model.ts')
  })

  it('preserves forward-slash projectRelativePath', () => {
    const node = createFileNode({
      path: 'core:src/model.ts',
      projectRelativePath: 'packages/core/src/model.ts',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'core',
    })
    expect(node.projectRelativePath).toBe('packages/core/src/model.ts')
  })

  it('defaults projectRelativePath to path when omitted', () => {
    const node = createFileNode({
      path: 'src/index.ts',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'core',
    })
    expect(node.projectRelativePath).toBe('src/index.ts')
  })

  it('defaults category to source when omitted', () => {
    const node = createFileNode({
      path: 'src/index.ts',
      projectRelativePath: '',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'core',
    })
    expect(node.category).toBe('source')
  })

  it('preserves explicit category', () => {
    const testNode = createFileNode({
      path: 'test/foo.spec.ts',
      projectRelativePath: '',
      language: 'typescript',
      contentHash: 'sha256:abc',
      workspace: 'core',
      category: 'test',
    })
    expect(testNode.category).toBe('test')

    const ignoredNode = createFileNode({
      path: 'fixtures/data.json',
      projectRelativePath: '',
      language: 'json',
      contentHash: 'sha256:abc',
      workspace: 'core',
      category: 'ignored',
    })
    expect(ignoredNode.category).toBe('ignored')
  })

  it('FileNode equality still uses canonical path when projectRelativePath differs', () => {
    const fileA = createFileNode({
      path: 'core:src/index.ts',
      projectRelativePath: 'packages/core/src/index.ts',
      language: 'typescript',
      contentHash: 'sha256:hash1',
      workspace: 'core',
    })
    const fileB = createFileNode({
      path: 'core:src/index.ts',
      projectRelativePath: '../../packages/core/src/index.ts',
      language: 'typescript',
      contentHash: 'sha256:hash2',
      workspace: 'core',
    })
    expect(fileA.path).toBe(fileB.path)
    expect(fileA.projectRelativePath).not.toBe(fileB.projectRelativePath)
  })

  it('FileNode projectRelativePath may include parent segments', () => {
    const node = createFileNode({
      path: 'core:src/index.ts',
      projectRelativePath: '../../packages/core/src/index.ts',
      language: 'typescript',
      contentHash: 'sha256:hash',
      workspace: 'core',
    })
    expect(node.projectRelativePath).toBe('../../packages/core/src/index.ts')
  })

  it('File namespace is optional and paired', () => {
    // When omitted, both are undefined
    const nodeWithout = createFileNode({
      path: 'core:src/index.ts',
      language: 'typescript',
      contentHash: 'sha256:hash',
      workspace: 'core',
    })
    expect(nodeWithout.namespace).toBeUndefined()
    expect(nodeWithout.namespaceSeparator).toBeUndefined()
    expect('namespace' in nodeWithout).toBe(false)
    expect('namespaceSeparator' in nodeWithout).toBe(false)

    // When namespace is set without separator, separator defaults to '.'
    const nodeWithNamespaceOnly = createFileNode({
      path: 'core:src/index.ts',
      language: 'php',
      contentHash: 'sha256:hash',
      workspace: 'core',
      namespace: 'App\\Services',
    })
    expect(nodeWithNamespaceOnly.namespace).toBe('App\\Services')
    expect(nodeWithNamespaceOnly.namespaceSeparator).toBe('.')

    // When namespace and separator are both set
    const nodeWithBoth = createFileNode({
      path: 'core:src/index.ts',
      language: 'php',
      contentHash: 'sha256:hash',
      workspace: 'core',
      namespace: 'App\\Services',
      namespaceSeparator: '\\',
    })
    expect(nodeWithBoth.namespace).toBe('App\\Services')
    expect(nodeWithBoth.namespaceSeparator).toBe('\\')

    // When separator is set but namespace is undefined, separator is not set
    const nodeSeparatorOnly = createFileNode({
      path: 'core:src/index.ts',
      language: 'typescript',
      contentHash: 'sha256:hash',
      workspace: 'core',
      namespaceSeparator: '.',
    })
    expect(nodeSeparatorOnly.namespace).toBeUndefined()
    expect(nodeSeparatorOnly.namespaceSeparator).toBeUndefined()
    expect('namespaceSeparator' in nodeSeparatorOnly).toBe(false)

    // Namespace is not part of file equality (path identity)
    const nodeOtherNs = createFileNode({
      path: 'core:src/index.ts',
      language: 'typescript',
      contentHash: 'sha256:hash',
      workspace: 'core',
      namespace: 'Other',
    })
    expect(nodeWithout.path).toBe(nodeOtherNs.path)
  })
})
