import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { IndexCodeGraph } from '../../../src/application/use-cases/index-code-graph.js'
import { emptyResolutionManifestSource } from '../../../src/application/ports/resolution-manifest-source.js'
import { emptyRepositoryRootSource } from '../../../src/application/ports/repository-root-source.js'
import { NodeWorkspaceAccessibilitySource } from '../../../src/infrastructure/fs/node-workspace-accessibility-source.js'
import { AdapterRegistry } from '../../../src/infrastructure/tree-sitter/adapter-registry.js'
import { GoLanguageAdapter } from '../../../src/infrastructure/tree-sitter/go-language-adapter.js'
import { RelationType } from '../../../src/domain/value-objects/relation-type.js'
import { type IndexOptions } from '../../../src/domain/value-objects/index-options.js'
import { type Relation } from '../../../src/domain/value-objects/relation.js'
import { type SymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import { InMemoryGraphStore } from '../../helpers/in-memory-graph-store.js'
import { makeMockSpecRepository } from '../../helpers/make-mock-spec-repository.js'

/**
 * Writes files under a directory.
 * @param root - Directory that receives the files.
 * @param files - Relative path to content.
 */
function write(root: string, files: Record<string, string>): void {
  for (const [relative, content] of Object.entries(files)) {
    const target = join(root, relative)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
}

describe('IndexCodeGraph Go method CALLS via shared Member path', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-go-method-calls-'))
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true })
  })

  /**
   * Indexes one Go workspace.
   * @param files - Relative path to Go/module content under the workspace.
   * @returns Persisted relations and symbols.
   */
  async function index(
    files: Record<string, string>,
  ): Promise<{ store: InMemoryGraphStore; relations: Relation[] }> {
    write(join(tempDir, 'app'), files)
    const store = new InMemoryGraphStore(tempDir)
    await store.open()
    const registry = new AdapterRegistry()
    registry.register(new GoLanguageAdapter())
    const indexer = new IndexCodeGraph(
      store,
      registry,
      emptyResolutionManifestSource,
      emptyRepositoryRootSource,
      new NodeWorkspaceAccessibilitySource(),
    )
    const workspace: IndexOptions['workspaces'][number] = {
      name: 'app',
      prefix: null,
      codeRoot: join(tempDir, 'app'),
      specRepo: makeMockSpecRepository(),
      ownership: 'owned',
      isExternal: false,
    }
    await indexer.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [workspace],
      graphConfig: { includePaths: [], testPaths: ['**/tests/**'], workspaces: new Map() },
    })
    return {
      store,
      relations: store.allRelationsForTest(),
    }
  }

  /**
   * Finds symbols by name from the store.
   * @param store - Indexed graph store.
   * @param name - Symbol name.
   * @returns Matching symbols.
   */
  async function symbolsNamed(store: InMemoryGraphStore, name: string): Promise<SymbolNode[]> {
    return store.findSymbols({ name })
  }

  it('Given a typed param method call, When indexed, Then CALLS reaches the owned method', async () => {
    const { store, relations } = await index({
      'go.mod': 'module example.com/app\n\ngo 1.22\n',
      'store.go': [
        'package main',
        '',
        'type Store struct{}',
        '',
        'func (st Store) Save() {}',
        '',
        'func Run(st Store) {',
        '  st.Save()',
        '}',
      ].join('\n'),
    })
    const run = (await symbolsNamed(store, 'Run'))[0]
    const save = (await symbolsNamed(store, 'Save'))[0]

    expect(save?.parentId).toBeDefined()
    expect(relations).toContainEqual(
      expect.objectContaining({
        type: RelationType.Calls,
        source: run?.id,
        target: save?.id,
      }),
    )
  })

  it('Given an interface-typed receiver, When indexed, Then CALLS reaches the interface method', async () => {
    const { store, relations } = await index({
      'go.mod': 'module example.com/app\n\ngo 1.22\n',
      'store.go': [
        'package main',
        '',
        'type Store interface {',
        '  Save()',
        '}',
        '',
        'type Disk struct{}',
        '',
        'func (d Disk) Save() {}',
        '',
        'func Run(st Store) {',
        '  st.Save()',
        '}',
      ].join('\n'),
    })
    const run = (await symbolsNamed(store, 'Run'))[0]
    const iface = (await symbolsNamed(store, 'Store'))[0]
    const saves = await symbolsNamed(store, 'Save')
    const ifaceSave = saves.find((symbol) => symbol.parentId === iface?.id)
    const implSave = saves.find((symbol) => symbol.parentId !== iface?.id)

    expect(ifaceSave).toBeDefined()
    expect(relations).toContainEqual(
      expect.objectContaining({
        type: RelationType.Calls,
        source: run?.id,
        target: ifaceSave?.id,
      }),
    )
    expect(
      relations.some(
        (relation) =>
          relation.type === RelationType.Calls &&
          relation.source === run?.id &&
          relation.target === implSave?.id,
      ),
    ).toBe(false)
  })

  it('Given a proven field method receiver, When indexed, Then CALLS reaches the field type method', async () => {
    const { store, relations } = await index({
      'go.mod': 'module example.com/app\n\ngo 1.22\n',
      'service.go': [
        'package main',
        '',
        'type Repo struct{}',
        '',
        'func (r Repo) Find() {}',
        '',
        'type Service struct {',
        '  repo Repo',
        '}',
        '',
        'func (s Service) Run() {',
        '  s.repo.Find()',
        '}',
      ].join('\n'),
    })
    const run = (await symbolsNamed(store, 'Run'))[0]
    const find = (await symbolsNamed(store, 'Find'))[0]

    expect(find?.parentId).toBeDefined()
    expect(relations).toContainEqual(
      expect.objectContaining({
        type: RelationType.Calls,
        source: run?.id,
        target: find?.id,
      }),
    )
  })

  it('Given an unknown receiver selector, When indexed, Then no method CALLS is emitted', async () => {
    const { store, relations } = await index({
      'go.mod': 'module example.com/app\n\ngo 1.22\n',
      'main.go': [
        'package main',
        '',
        'type Store struct{}',
        '',
        'func (st Store) Save() {}',
        '',
        'func Run() {',
        '  var unknown interface{}',
        '  unknown.Save()',
        '}',
      ].join('\n'),
    })
    const run = (await symbolsNamed(store, 'Run'))[0]
    const save = (await symbolsNamed(store, 'Save'))[0]

    expect(
      relations.some(
        (relation) =>
          relation.type === RelationType.Calls &&
          relation.source === run?.id &&
          relation.target === save?.id,
      ),
    ).toBe(false)
  })

  it('Given a package selector beside a same-named local method, When indexed, Then CALLS does not target that method', async () => {
    const { store, relations } = await index({
      'go.mod': 'module example.com/app\n\ngo 1.22\n',
      'auth/user.go': 'package auth\n\nfunc NewUser() {}\n',
      'local.go': 'package main\n\ntype auth struct{}\n\nfunc (a auth) NewUser() {}\n',
      'main.go':
        'package main\n\nimport "example.com/app/auth"\n\nfunc Run() {\n\tauth.NewUser()\n}\n',
    })
    const run = (await symbolsNamed(store, 'Run'))[0]
    const localType = (await symbolsNamed(store, 'auth')).find(
      (symbol) => symbol.kind === 'class' || symbol.kind === 'type',
    )
    const localMethod = (await symbolsNamed(store, 'NewUser')).find(
      (symbol) => symbol.parentId === localType?.id,
    )
    const imported = (await symbolsNamed(store, 'NewUser')).find(
      (symbol) => symbol.parentId === undefined && symbol.filePath.includes('auth/user.go'),
    )

    expect(localMethod).toBeDefined()
    expect(
      relations.some(
        (relation) =>
          relation.type === RelationType.Calls &&
          relation.source === run?.id &&
          relation.target === localMethod?.id,
      ),
    ).toBe(false)
    expect(
      relations.some(
        (relation) =>
          relation.type === RelationType.Calls &&
          relation.source === run?.id &&
          relation.target === imported?.id,
      ),
    ).toBe(true)
  })

  it('Given a package-qualified parameter type, When indexed, Then CALLS does not use a same simple name', async () => {
    const { store, relations } = await index({
      'go.mod': 'module example.com/app\n\ngo 1.22\n',
      'models/user.go': 'package models\n\ntype User struct{}\n\nfunc (u User) Save() {}\n',
      'main.go': [
        'package main',
        '',
        'import "example.com/app/models"',
        '',
        'func Run(u models.User) {',
        '  u.Save()',
        '}',
      ].join('\n'),
    })
    const run = (await symbolsNamed(store, 'Run'))[0]
    const user = (await symbolsNamed(store, 'User'))[0]
    const save = (await symbolsNamed(store, 'Save')).find((symbol) => symbol.parentId === user?.id)

    expect(save).toBeDefined()
    expect(
      relations.some(
        (relation) =>
          relation.type === RelationType.Calls &&
          relation.source === run?.id &&
          relation.target === save?.id,
      ),
    ).toBe(false)
  })
})
