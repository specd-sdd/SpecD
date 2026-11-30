import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { InMemoryGraphStore } from '../../helpers/in-memory-graph-store.js'
import { getUpstream } from '../../../src/domain/services/get-upstream.js'
import { getDownstream } from '../../../src/domain/services/get-downstream.js'
import {
  analyzeImpact,
  analyzePublicBindingImpact,
  analyzeResolvedSymbolImpact,
} from '../../../src/domain/services/analyze-impact.js'
import { analyzeFileImpact } from '../../../src/domain/services/analyze-file-impact.js'
import { analyzeSpecImpact } from '../../../src/domain/services/analyze-spec-impact.js'
import { detectChanges } from '../../../src/domain/services/detect-changes.js'
import { createFileNode } from '../../../src/domain/value-objects/file-node.js'
import { createSymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import { createRelation } from '../../../src/domain/value-objects/relation.js'
import { createSpecNode } from '../../../src/domain/value-objects/spec-node.js'
import { SymbolKind } from '../../../src/domain/value-objects/symbol-kind.js'
import { RelationType } from '../../../src/domain/value-objects/relation-type.js'
import {
  createLogicalSymbol,
  createPublicBinding,
  DeclarationOccurrenceForm,
  type ResolvedSymbolTarget,
} from '../../../src/domain/value-objects/symbol-reference.js'

function sym(name: string, filePath: string, line: number) {
  return createSymbolNode({ name, kind: SymbolKind.Function, filePath, line, column: 0 })
}

function file(path: string) {
  return createFileNode({
    path,
    projectRelativePath: '',
    language: 'typescript',
    contentHash: 'sha256:x',
    workspace: '/p',
  })
}

/**
 * Records spec -> symbol coverage the way indexing does: through the symbol's logical target.
 * @param store - Store that already holds the spec and symbol.
 * @param specId - Covering spec.
 * @param symbol - Covered physical declaration.
 */
async function coverSymbolLogically(
  store: InMemoryGraphStore,
  specId: string,
  symbol: ReturnType<typeof sym>,
): Promise<void> {
  const logical = createLogicalSymbol({
    workspace: 'default',
    surface: symbol.filePath,
    name: symbol.name,
    space: 'value',
  })
  await store.replaceReferenceFacts({
    logicalSymbols: [logical],
    declarations: [{ logicalSymbolId: logical.id, declaration: declOcc(symbol, logical.id) }],
    steps: [],
    publicBindings: [],
    localBindings: [],
    coverage: [],
  })
  await store.addRelations([
    createRelation({ source: specId, target: logical.id, type: RelationType.CoversSymbol }),
  ])
}

function fileInWorkspace(path: string, workspace: string) {
  return createFileNode({
    path,
    projectRelativePath: '',
    language: 'typescript',
    contentHash: 'sha256:x',
    workspace,
  })
}

function declOcc(symbol: ReturnType<typeof sym>, logicalId?: string) {
  return {
    logicalId,
    symbolId: symbol.id,
    location: {
      filePath: symbol.filePath,
      line: symbol.line,
      column: symbol.column,
      endLine: symbol.endLine,
      endColumn: symbol.endColumn,
    },
    kind: symbol.kind,
    form: DeclarationOccurrenceForm.Definition,
  }
}

describe('Traversal services', () => {
  let store: InMemoryGraphStore

  beforeEach(async () => {
    store = new InMemoryGraphStore()
    await store.open()
  })

  afterEach(async () => {
    await store.close()
  })

  describe('getUpstream', () => {
    it('returns empty for no callers', async () => {
      const s = sym('target', 'a.ts', 1)
      await store.upsertFile(
        file('a.ts'),
        [s],
        [createRelation({ source: 'a.ts', target: s.id, type: RelationType.Defines })],
      )

      const result = await getUpstream(store, s.id)
      expect(result.totalCount).toBe(0)
      expect(result.truncated).toBe(false)
    })

    it('returns direct callers at depth 1', async () => {
      const target = sym('target', 'a.ts', 1)
      const caller = sym('caller', 'b.ts', 1)

      await store.upsertFile(file('a.ts'), [target], [])
      await store.upsertFile(
        file('b.ts'),
        [caller],
        [createRelation({ source: caller.id, target: target.id, type: RelationType.Calls })],
      )

      const result = await getUpstream(store, target.id)
      expect(result.totalCount).toBe(1)
      expect(result.levels.get(1)).toHaveLength(1)
      expect(result.levels.get(1)![0]!.name).toBe('caller')
    })

    it('includes CONSTRUCTS and USES_TYPE as upstream dependency edges', async () => {
      const target = sym('TemplateExpander', 'template.ts', 1)
      const constructorCaller = sym('create', 'composition.ts', 1)
      const typeUser = sym('NodeHookRunner', 'runner.ts', 1)

      await store.upsertFile(file('template.ts'), [target], [])
      await store.upsertFile(
        file('composition.ts'),
        [constructorCaller],
        [
          createRelation({
            source: constructorCaller.id,
            target: target.id,
            type: RelationType.Constructs,
          }),
        ],
      )
      await store.upsertFile(
        file('runner.ts'),
        [typeUser],
        [
          createRelation({
            source: typeUser.id,
            target: target.id,
            type: RelationType.UsesType,
          }),
        ],
      )

      const result = await getUpstream(store, target.id)
      expect(
        result.levels
          .get(1)
          ?.map((symbol) => symbol.name)
          .sort(),
      ).toEqual(['NodeHookRunner', 'create'])
    })

    it('includes RETURNS and THROWS as upstream dependency edges', async () => {
      const change = sym('Change', 'change.ts', 1)
      const invalidError = sym('InvalidChangeError', 'errors.ts', 1)
      const loadChange = sym('loadChange', 'load.ts', 1)
      const validateChange = sym('validateChange', 'validate.ts', 1)

      await store.upsertFile(file('change.ts'), [change], [])
      await store.upsertFile(file('errors.ts'), [invalidError], [])
      await store.upsertFile(
        file('load.ts'),
        [loadChange],
        [
          createRelation({
            source: loadChange.id,
            target: change.id,
            type: RelationType.Returns,
          }),
        ],
      )
      await store.upsertFile(
        file('validate.ts'),
        [validateChange],
        [
          createRelation({
            source: validateChange.id,
            target: invalidError.id,
            type: RelationType.Throws,
          }),
        ],
      )

      const returnsUpstream = await getUpstream(store, change.id)
      const throwsUpstream = await getUpstream(store, invalidError.id)
      expect(returnsUpstream.levels.get(1)?.map((symbol) => symbol.name)).toEqual(['loadChange'])
      expect(throwsUpstream.levels.get(1)?.map((symbol) => symbol.name)).toEqual(['validateChange'])
    })

    it('groups callers by depth', async () => {
      const a = sym('a', 'x.ts', 1)
      const b = sym('b', 'x.ts', 2)
      const c = sym('c', 'x.ts', 3)

      await store.upsertFile(
        file('x.ts'),
        [a, b, c],
        [
          createRelation({ source: b.id, target: a.id, type: RelationType.Calls }),
          createRelation({ source: c.id, target: b.id, type: RelationType.Calls }),
        ],
      )

      const result = await getUpstream(store, a.id)
      expect(result.levels.get(1)).toHaveLength(1)
      expect(result.levels.get(2)).toHaveLength(1)
      expect(result.totalCount).toBe(2)
    })

    it('breaks cycles', async () => {
      const a = sym('a', 'x.ts', 1)
      const b = sym('b', 'x.ts', 2)

      await store.upsertFile(
        file('x.ts'),
        [a, b],
        [
          createRelation({ source: b.id, target: a.id, type: RelationType.Calls }),
          createRelation({ source: a.id, target: b.id, type: RelationType.Calls }),
        ],
      )

      const result = await getUpstream(store, a.id)
      expect(result.totalCount).toBe(1)
      // The cycle neither re-reports the start symbol nor loops into extra levels.
      expect([...result.levels.keys()]).toEqual([1])
      expect(result.levels.get(1)!.map((symbol) => symbol.id)).toEqual([b.id])
    })

    it('breaks a three-symbol cycle after visiting each member once', async () => {
      const a = sym('a', 'x.ts', 1)
      const b = sym('b', 'x.ts', 2)
      const c = sym('c', 'x.ts', 3)

      await store.upsertFile(
        file('x.ts'),
        [a, b, c],
        [
          createRelation({ source: b.id, target: a.id, type: RelationType.Calls }),
          createRelation({ source: c.id, target: b.id, type: RelationType.Calls }),
          createRelation({ source: a.id, target: c.id, type: RelationType.Calls }),
        ],
      )

      const result = await getUpstream(store, a.id, { maxDepth: 10 })

      expect(result.totalCount).toBe(2)
      expect(result.levels.get(1)!.map((symbol) => symbol.id)).toEqual([b.id])
      expect(result.levels.get(2)!.map((symbol) => symbol.id)).toEqual([c.id])
      expect(result.levels.has(3)).toBe(false)
    })

    it('respects maxDepth', async () => {
      const a = sym('a', 'x.ts', 1)
      const b = sym('b', 'x.ts', 2)
      const c = sym('c', 'x.ts', 3)

      await store.upsertFile(
        file('x.ts'),
        [a, b, c],
        [
          createRelation({ source: b.id, target: a.id, type: RelationType.Calls }),
          createRelation({ source: c.id, target: b.id, type: RelationType.Calls }),
        ],
      )

      const result = await getUpstream(store, a.id, { maxDepth: 1 })
      expect(result.totalCount).toBe(1)
      expect(result.truncated).toBe(true)
    })

    it('includes extenders, implementors, and overriders as upstream dependents', async () => {
      const baseClass = createSymbolNode({
        name: 'BaseService',
        kind: SymbolKind.Class,
        filePath: 'types.ts',
        line: 1,
        column: 0,
      })
      const contract = createSymbolNode({
        name: 'Persistable',
        kind: SymbolKind.Interface,
        filePath: 'types.ts',
        line: 5,
        column: 0,
      })
      const baseMethod = createSymbolNode({
        name: 'save',
        kind: SymbolKind.Method,
        filePath: 'types.ts',
        line: 2,
        column: 2,
      })
      const childClass = createSymbolNode({
        name: 'UserService',
        kind: SymbolKind.Class,
        filePath: 'user.ts',
        line: 1,
        column: 0,
      })
      const childMethod = createSymbolNode({
        name: 'save',
        kind: SymbolKind.Method,
        filePath: 'user.ts',
        line: 2,
        column: 2,
      })

      await store.upsertFile(
        file('types.ts'),
        [baseClass, contract, baseMethod],
        [createRelation({ source: 'types.ts', target: baseClass.id, type: RelationType.Defines })],
      )
      await store.upsertFile(
        file('user.ts'),
        [childClass, childMethod],
        [
          createRelation({
            source: childClass.id,
            target: baseClass.id,
            type: RelationType.Extends,
          }),
          createRelation({
            source: childClass.id,
            target: contract.id,
            type: RelationType.Implements,
          }),
          createRelation({
            source: childMethod.id,
            target: baseMethod.id,
            type: RelationType.Overrides,
          }),
        ],
      )

      const classUpstream = await getUpstream(store, baseClass.id)
      const interfaceUpstream = await getUpstream(store, contract.id)
      const methodUpstream = await getUpstream(store, baseMethod.id)

      expect(classUpstream.levels.get(1)?.map((symbol) => symbol.name)).toContain('UserService')
      expect(interfaceUpstream.levels.get(1)?.map((symbol) => symbol.name)).toContain('UserService')
      expect(methodUpstream.levels.get(1)?.map((symbol) => symbol.name)).toContain('save')
    })

    it('reads a wide upstream frontier through one logical relation batch', async () => {
      const target = sym('target', 'target.ts', 1)
      const callers = Array.from({ length: 128 }, (_, index) =>
        sym(`caller${String(index)}`, 'callers.ts', index + 1),
      )
      await store.upsertFile(file('target.ts'), [target], [])
      await store.upsertFile(
        file('callers.ts'),
        callers,
        callers.map((caller, index) =>
          createRelation({
            source: caller.id,
            target: target.id,
            type: index % 2 === 0 ? RelationType.Calls : RelationType.UsesType,
          }),
        ),
      )
      const relationBatch = vi.spyOn(store, 'getIncomingSymbolRelations')
      const symbolBatch = vi.spyOn(store, 'getSymbolsByIds')

      const result = await getUpstream(store, target.id, { maxDepth: 1, includeFiles: false })

      expect(result.totalCount).toBe(callers.length)
      expect(relationBatch).toHaveBeenCalledTimes(2)
      expect(relationBatch.mock.calls[0]?.[0]).toEqual([target.id])
      expect(relationBatch.mock.calls[1]?.[0]).toHaveLength(callers.length)
      expect(symbolBatch).toHaveBeenCalledTimes(1)
      expect(symbolBatch.mock.calls[0]?.[0]).toHaveLength(callers.length)
    })

    it('supports includeFiles to traverse file importers', async () => {
      const target = sym('target', 'y.ts', 1)
      const importerSym = sym('importerSym', 'x.ts', 1)

      await store.upsertFile(file('y.ts'), [target], [])
      await store.upsertFile(
        file('x.ts'),
        [importerSym],
        [createRelation({ source: 'x.ts', target: 'y.ts', type: RelationType.Imports })],
      )

      const resultWithFiles = await getUpstream(store, target.id, { includeFiles: true })
      expect(resultWithFiles.levels.get(1)?.map((s) => s.name)).toContain('importerSym')

      const resultWithoutFiles = await getUpstream(store, target.id, { includeFiles: false })
      expect(resultWithoutFiles.totalCount).toBe(0)
    })
  })

  describe('getDownstream', () => {
    it('returns callees at depth 1', async () => {
      const caller = sym('caller', 'a.ts', 1)
      const callee = sym('callee', 'b.ts', 1)

      await store.upsertFile(file('a.ts'), [caller], [])
      await store.upsertFile(
        file('b.ts'),
        [callee],
        [createRelation({ source: caller.id, target: callee.id, type: RelationType.Calls })],
      )

      const result = await getDownstream(store, caller.id)
      expect(result.totalCount).toBe(1)
    })

    it('includes CONSTRUCTS and USES_TYPE as downstream dependency edges', async () => {
      const source = sym('create', 'composition.ts', 1)
      const constructed = sym('TemplateExpander', 'template.ts', 1)
      const port = sym('GraphStore', 'graph-store.ts', 1)

      await store.upsertFile(
        file('composition.ts'),
        [source, constructed, port],
        [
          createRelation({
            source: source.id,
            target: constructed.id,
            type: RelationType.Constructs,
          }),
          createRelation({
            source: source.id,
            target: port.id,
            type: RelationType.UsesType,
          }),
        ],
      )

      const result = await getDownstream(store, source.id)
      expect(
        result.levels
          .get(1)
          ?.map((symbol) => symbol.name)
          .sort(),
      ).toEqual(['GraphStore', 'TemplateExpander'])
    })

    it('includes RETURNS and THROWS as downstream dependency edges', async () => {
      const loadChange = sym('loadChange', 'load.ts', 1)
      const validateChange = sym('validateChange', 'validate.ts', 1)
      const change = sym('Change', 'change.ts', 1)
      const invalidError = sym('InvalidChangeError', 'errors.ts', 1)

      await store.upsertFile(
        file('load.ts'),
        [loadChange, change],
        [
          createRelation({
            source: loadChange.id,
            target: change.id,
            type: RelationType.Returns,
          }),
        ],
      )
      await store.upsertFile(
        file('validate.ts'),
        [validateChange, invalidError],
        [
          createRelation({
            source: validateChange.id,
            target: invalidError.id,
            type: RelationType.Throws,
          }),
        ],
      )

      const returnsDownstream = await getDownstream(store, loadChange.id)
      const throwsDownstream = await getDownstream(store, validateChange.id)
      expect(returnsDownstream.levels.get(1)?.map((symbol) => symbol.name)).toEqual(['Change'])
      expect(throwsDownstream.levels.get(1)?.map((symbol) => symbol.name)).toEqual([
        'InvalidChangeError',
      ])
    })

    it('includes hierarchy targets as downstream dependencies', async () => {
      const childClass = createSymbolNode({
        name: 'UserService',
        kind: SymbolKind.Class,
        filePath: 'user.ts',
        line: 1,
        column: 0,
      })
      const baseClass = createSymbolNode({
        name: 'BaseService',
        kind: SymbolKind.Class,
        filePath: 'types.ts',
        line: 1,
        column: 0,
      })

      await store.upsertFile(
        file('types.ts'),
        [baseClass],
        [createRelation({ source: 'types.ts', target: baseClass.id, type: RelationType.Defines })],
      )
      await store.upsertFile(
        file('user.ts'),
        [childClass],
        [
          createRelation({
            source: childClass.id,
            target: baseClass.id,
            type: RelationType.Extends,
          }),
        ],
      )

      const result = await getDownstream(store, childClass.id)
      expect(result.levels.get(1)?.map((symbol) => symbol.name)).toContain('BaseService')
    })

    it('reads a wide downstream frontier through one logical relation batch', async () => {
      const source = sym('source', 'source.ts', 1)
      const targets = Array.from({ length: 128 }, (_, index) =>
        sym(`target${String(index)}`, 'targets.ts', index + 1),
      )
      await store.upsertFile(file('source.ts'), [source], [])
      await store.upsertFile(
        file('targets.ts'),
        targets,
        targets.map((target, index) =>
          createRelation({
            source: source.id,
            target: target.id,
            type: index % 2 === 0 ? RelationType.Constructs : RelationType.UsesType,
          }),
        ),
      )
      const relationBatch = vi.spyOn(store, 'getOutgoingSymbolRelations')
      const symbolBatch = vi.spyOn(store, 'getSymbolsByIds')

      const result = await getDownstream(store, source.id, { maxDepth: 1, includeFiles: false })

      expect(result.totalCount).toBe(targets.length)
      expect(relationBatch).toHaveBeenCalledTimes(2)
      expect(relationBatch.mock.calls[0]?.[0]).toEqual([source.id])
      expect(relationBatch.mock.calls[1]?.[0]).toHaveLength(targets.length)
      expect(symbolBatch).toHaveBeenCalledTimes(1)
      expect(symbolBatch.mock.calls[0]?.[0]).toHaveLength(targets.length)
    })

    it('supports includeFiles to traverse file importees', async () => {
      const source = sym('source', 'x.ts', 1)
      const importeeSym = sym('importeeSym', 'y.ts', 1)

      await store.upsertFile(
        file('y.ts'),
        [importeeSym],
        [createRelation({ source: 'y.ts', target: importeeSym.id, type: RelationType.Exports })],
      )
      await store.upsertFile(
        file('x.ts'),
        [source],
        [createRelation({ source: 'x.ts', target: 'y.ts', type: RelationType.Imports })],
      )

      const resultWithFiles = await getDownstream(store, source.id, { includeFiles: true })
      expect(resultWithFiles.levels.get(1)?.map((s) => s.name)).toContain('importeeSym')

      const resultWithoutFiles = await getDownstream(store, source.id, { includeFiles: false })
      expect(resultWithoutFiles.totalCount).toBe(0)
    })
  })

  describe('analyzeImpact', () => {
    it('computes risk level from dependents', async () => {
      const target = sym('target', 'a.ts', 1)
      const callers = Array.from({ length: 7 }, (_, i) => sym(`c${i}`, 'b.ts', i + 1))

      await store.upsertFile(file('a.ts'), [target], [])
      await store.upsertFile(
        file('b.ts'),
        callers,
        callers.map((c) =>
          createRelation({ source: c.id, target: target.id, type: RelationType.Calls }),
        ),
      )

      const result = await analyzeImpact(store, target.id, 'upstream')
      expect(result.directDependents).toBe(7)
      expect(result.riskLevel).toBe('HIGH')
    })

    it('populates depth on affectedSymbols', async () => {
      const a = sym('a', 'x.ts', 1)
      const b = sym('b', 'x.ts', 2)
      const c = sym('c', 'x.ts', 3)
      const d = sym('d', 'x.ts', 4)

      await store.upsertFile(
        file('x.ts'),
        [a, b, c, d],
        [
          createRelation({ source: b.id, target: a.id, type: RelationType.Calls }),
          createRelation({ source: c.id, target: b.id, type: RelationType.Calls }),
          createRelation({ source: d.id, target: c.id, type: RelationType.Calls }),
        ],
      )

      const result = await analyzeImpact(store, a.id, 'upstream')
      const byName = new Map(result.affectedSymbols.map((s) => [s.name, s]))
      expect(byName.get('b')!.depth).toBe(1)
      expect(byName.get('c')!.depth).toBe(2)
      expect(byName.get('d')!.depth).toBe(3)
    })

    it('respects custom maxDepth', async () => {
      const a = sym('a', 'x.ts', 1)
      const b = sym('b', 'x.ts', 2)
      const c = sym('c', 'x.ts', 3)
      const d = sym('d', 'x.ts', 4)
      const e = sym('e', 'x.ts', 5)

      await store.upsertFile(
        file('x.ts'),
        [a, b, c, d, e],
        [
          createRelation({ source: b.id, target: a.id, type: RelationType.Calls }),
          createRelation({ source: c.id, target: b.id, type: RelationType.Calls }),
          createRelation({ source: d.id, target: c.id, type: RelationType.Calls }),
          createRelation({ source: e.id, target: d.id, type: RelationType.Calls }),
        ],
      )

      const result = await analyzeImpact(store, a.id, 'upstream', 5)
      expect(result.affectedSymbols).toHaveLength(4)
      expect(result.affectedSymbols.some((s) => s.name === 'e')).toBe(true)
    })

    it('defaults maxDepth to 3', async () => {
      const a = sym('a', 'x.ts', 1)
      const b = sym('b', 'x.ts', 2)
      const c = sym('c', 'x.ts', 3)
      const d = sym('d', 'x.ts', 4)
      const e = sym('e', 'x.ts', 5)

      await store.upsertFile(
        file('x.ts'),
        [a, b, c, d, e],
        [
          createRelation({ source: b.id, target: a.id, type: RelationType.Calls }),
          createRelation({ source: c.id, target: b.id, type: RelationType.Calls }),
          createRelation({ source: d.id, target: c.id, type: RelationType.Calls }),
          createRelation({ source: e.id, target: d.id, type: RelationType.Calls }),
        ],
      )

      const result = await analyzeImpact(store, a.id, 'upstream')
      expect(result.affectedSymbols).toHaveLength(3)
      expect(result.affectedSymbols.some((s) => s.name === 'e')).toBe(false)
    })

    it('maxDepth 1 returns only direct dependents', async () => {
      const a = sym('a', 'x.ts', 1)
      const b = sym('b', 'x.ts', 2)
      const c = sym('c', 'x.ts', 3)

      await store.upsertFile(
        file('x.ts'),
        [a, b, c],
        [
          createRelation({ source: b.id, target: a.id, type: RelationType.Calls }),
          createRelation({ source: c.id, target: b.id, type: RelationType.Calls }),
        ],
      )

      const result = await analyzeImpact(store, a.id, 'upstream', 1)
      expect(result.affectedSymbols).toHaveLength(1)
      expect(result.affectedSymbols[0]!.depth).toBe(1)
      expect(result.indirectDependents).toBe(0)
      expect(result.transitiveDependents).toBe(0)
    })

    it('treats hierarchy dependents as direct impact', async () => {
      const baseClass = createSymbolNode({
        name: 'BaseService',
        kind: SymbolKind.Class,
        filePath: 'base.ts',
        line: 1,
        column: 0,
      })
      const childClass = createSymbolNode({
        name: 'UserService',
        kind: SymbolKind.Class,
        filePath: 'user.ts',
        line: 1,
        column: 0,
      })

      await store.upsertFile(file('base.ts'), [baseClass], [])
      await store.upsertFile(
        file('user.ts'),
        [childClass],
        [
          createRelation({
            source: childClass.id,
            target: baseClass.id,
            type: RelationType.Extends,
          }),
        ],
      )

      const result = await analyzeImpact(store, baseClass.id, 'upstream')
      expect(result.directDependents).toBe(1)
      expect(result.affectedFiles).toContain('user.ts')
      expect(result.affectedSymbols.map((symbol) => symbol.name)).toContain('UserService')
    })

    it('resolves imported-file symbols deterministically from the connected call subgraph', async () => {
      const target = sym('target', 'core.ts', 1)
      const facade = sym('facade', 'consumer.ts', 1)
      const helper = sym('helper', 'consumer.ts', 2)
      const helperTwo = sym('helperTwo', 'consumer.ts', 3)

      await store.upsertFile(file('core.ts'), [target], [])
      await store.upsertFile(
        file('consumer.ts'),
        [facade, helper, helperTwo],
        [
          createRelation({
            source: 'consumer.ts',
            target: 'core.ts',
            type: RelationType.Imports,
          }),
          createRelation({ source: facade.id, target: target.id, type: RelationType.Calls }),
          createRelation({ source: helper.id, target: facade.id, type: RelationType.Calls }),
          createRelation({ source: helperTwo.id, target: helper.id, type: RelationType.Calls }),
        ],
      )

      const result = await analyzeImpact(store, target.id, 'upstream')
      const affectedNames = result.affectedSymbols.map((symbol) => symbol.name).sort()

      expect(affectedNames).toEqual(['facade', 'helper', 'helperTwo'])
      expect(result.affectedFiles).toContain('consumer.ts')
      expect(result.directDependents).toBe(1)
    })

    it('admits only matching filtered endpoints before counts, depth, risk, and cycles', async () => {
      const target = sym('target', 'target.ts', 1)
      const admitted = sym('admitted', 'included.ts', 1)
      const transitive = sym('transitive', 'transitive.ts', 1)
      const excludedWorkspace = sym('excludedWorkspace', 'excluded.ts', 1)
      const excludedKind = createSymbolNode({
        name: 'excludedKind',
        kind: SymbolKind.Class,
        filePath: 'class.ts',
        line: 1,
        column: 0,
      })

      await store.upsertFile(fileInWorkspace('target.ts', 'root'), [target], [])
      await store.upsertFile(
        fileInWorkspace('included.ts', 'included'),
        [admitted],
        [createRelation({ source: admitted.id, target: target.id, type: RelationType.Calls })],
      )
      await store.upsertFile(
        fileInWorkspace('transitive.ts', 'included'),
        [transitive],
        [
          createRelation({ source: transitive.id, target: admitted.id, type: RelationType.Calls }),
          createRelation({ source: target.id, target: transitive.id, type: RelationType.Calls }),
        ],
      )
      await store.upsertFile(
        fileInWorkspace('excluded.ts', 'excluded'),
        [excludedWorkspace],
        [
          createRelation({
            source: excludedWorkspace.id,
            target: target.id,
            type: RelationType.Calls,
          }),
        ],
      )
      await store.upsertFile(
        fileInWorkspace('class.ts', 'included'),
        [excludedKind],
        [
          createRelation({
            source: excludedKind.id,
            target: target.id,
            type: RelationType.Calls,
          }),
        ],
      )

      const result = await analyzeImpact(store, target.id, 'upstream', 3, undefined, {
        types: ['symbols'],
        kinds: [SymbolKind.Function],
        workspaces: ['included', 'excluded'],
        excludeWorkspaces: ['excluded'],
      })

      expect(result.directDependents).toBe(1)
      expect(result.indirectDependents).toBe(1)
      expect(result.transitiveDependents).toBe(0)
      expect(result.riskLevel).toBe('MEDIUM')
      expect(result.affectedFiles).toEqual([])
      expect(result.affectedSymbols).toEqual([
        expect.objectContaining({ id: admitted.id, depth: 1 }),
        expect.objectContaining({ id: transitive.id, depth: 2 }),
      ])
    })

    it('materializes selected categories while an empty filter preserves legacy output', async () => {
      const target = sym('target', 'target.ts', 1)
      const caller = sym('caller', 'caller.ts', 1)
      await store.upsertFile(file('target.ts'), [target], [])
      await store.upsertFile(
        file('caller.ts'),
        [caller],
        [createRelation({ source: caller.id, target: target.id, type: RelationType.Calls })],
      )

      const legacy = await analyzeImpact(store, target.id, 'upstream')
      const emptyFilter = await analyzeImpact(store, target.id, 'upstream', 3, undefined, {})
      const filesOnly = await analyzeImpact(store, target.id, 'upstream', 3, undefined, {
        types: ['files'],
      })

      expect(emptyFilter).toEqual(legacy)
      expect(filesOnly.affectedFiles).toEqual(['caller.ts'])
      expect(filesOnly.affectedSymbols).toEqual([])
      expect(filesOnly.affectedProcesses).toEqual([])
      expect(filesOnly.directDependents).toBe(1)
    })

    it('derives specs-only symbol impact from root and admitted coverage', async () => {
      const target = sym('SpecRepository', 'core:src/spec-repository.ts', 1)
      const caller = sym('caller', 'cli:src/command.ts', 1)
      const targetLogical = createLogicalSymbol({
        workspace: 'core',
        surface: target.filePath,
        name: target.name,
        space: 'value',
      })
      await store.bulkLoad({
        files: [fileInWorkspace(target.filePath, 'core'), fileInWorkspace(caller.filePath, 'cli')],
        symbols: [target, caller],
        specs: [
          {
            specId: 'core:spec-repository',
            workspace: 'core',
            path: 'spec-repository',
            title: 'Spec repository',
            description: '',
            contentHash: 'sha256:root',
            content: '',
            dependsOn: [],
          },
          {
            specId: 'cli:graph-impact',
            workspace: 'cli',
            path: 'graph-impact',
            title: 'Graph impact',
            description: '',
            contentHash: 'sha256:caller',
            content: '',
            dependsOn: [],
          },
        ],
        relations: [
          createRelation({ source: caller.id, target: target.id, type: RelationType.Calls }),
          createRelation({
            source: 'cli:graph-impact',
            target: caller.filePath,
            type: RelationType.CoversFile,
          }),
        ],
      })
      await store.replaceReferenceFacts({
        logicalSymbols: [targetLogical],
        declarations: [
          {
            logicalSymbolId: targetLogical.id,
            declaration: declOcc(target, targetLogical.id),
          },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })
      await store.addRelations([
        createRelation({
          source: 'core:spec-repository',
          target: targetLogical.id,
          type: RelationType.CoversSymbol,
        }),
        createRelation({
          source: 'cli:graph-impact',
          target: caller.filePath,
          type: RelationType.CoversFile,
        }),
      ])

      const result = await analyzeImpact(store, target.id, 'upstream', 3, undefined, {
        types: ['specs'],
      })

      expect(result.affectedSpecs).toEqual(['cli:graph-impact', 'core:spec-repository'])
      expect(result.affectedFiles).toEqual([])
      expect(result.affectedSymbols).toEqual([])
      expect(result.directDependents).toBe(1)
    })
  })

  describe('analyzeFileImpact', () => {
    it('merges impact across all symbols in a file', async () => {
      const s1 = sym('fn1', 'a.ts', 1)
      const s2 = sym('fn2', 'a.ts', 5)
      const caller = sym('caller', 'b.ts', 1)

      await store.upsertFile(file('a.ts'), [s1, s2], [])
      await store.upsertFile(
        file('b.ts'),
        [caller],
        [createRelation({ source: caller.id, target: s1.id, type: RelationType.Calls })],
      )

      const result = await analyzeFileImpact(store, 'a.ts', 'upstream')
      expect(result.symbols).toHaveLength(2)
      expect(result.affectedFiles).toContain('b.ts')
    })

    it('keeps required file-impact category arrays empty when they are not selected', async () => {
      const target = sym('target', 'a.ts', 1)
      const caller = sym('caller', 'b.ts', 1)
      await store.upsertFile(file('a.ts'), [target], [])
      await store.upsertFile(
        file('b.ts'),
        [caller],
        [createRelation({ source: caller.id, target: target.id, type: RelationType.Calls })],
      )

      const result = await analyzeFileImpact(store, 'a.ts', 'upstream', 3, undefined, {
        types: ['files'],
      })

      expect(result.affectedFiles).toEqual(['b.ts'])
      expect(result.affectedSymbols).toEqual([])
      expect(result.symbols).toEqual([])
      expect(result.coveringSpecs).toEqual([])
      expect(result.affectedProcesses).toEqual([])
    })
  })

  describe('detectChanges', () => {
    it('detects affected symbols from changed files', async () => {
      const target = sym('target', 'a.ts', 1)
      const caller = sym('caller', 'b.ts', 1)

      await store.upsertFile(file('a.ts'), [target], [])
      await store.upsertFile(
        file('b.ts'),
        [caller],
        [createRelation({ source: caller.id, target: target.id, type: RelationType.Calls })],
      )

      const result = await detectChanges(store, ['a.ts'])
      expect(result.changedSymbols).toHaveLength(1)
      expect(result.summary).toContain('1 symbol(s) changed')
    })

    it('returns summary for files with no symbols', async () => {
      const result = await detectChanges(store, ['nonexistent.ts'])
      expect(result.riskLevel).toBe('LOW')
      expect(result.summary).toContain('No symbols found')
    })
  })

  describe('analyzeSpecImpact', () => {
    it('combines dependsOn, covers-file, and covers-symbol relations', async () => {
      const coveredSymbol = sym('transition', 'core:src/change.ts', 10)

      await store.bulkLoad({
        files: [file('core:src/change.ts'), file('core:src/status.ts')],
        symbols: [coveredSymbol],
        specs: [
          {
            specId: 'core:change',
            workspace: 'core',
            path: 'change',
            title: 'Change',
            description: '',
            contentHash: 'sha256:change',
            content: '',
            dependsOn: [],
          },
          {
            specId: 'core:get-status',
            workspace: 'core',
            path: 'get-status',
            title: 'GetStatus',
            description: '',
            contentHash: 'sha256:get-status',
            content: '',
            dependsOn: [],
          },
        ],
        relations: [],
      })
      await coverSymbolLogically(store, 'core:change', coveredSymbol)
      // Reference-fact replacement resets coverage, so file coverage and dependencies follow it.
      await store.addRelations([
        createRelation({
          source: 'core:get-status',
          target: 'core:change',
          type: RelationType.DependsOn,
        }),
        createRelation({
          source: 'core:change',
          target: 'core:src/change.ts',
          type: RelationType.CoversFile,
        }),
        createRelation({
          source: 'core:get-status',
          target: 'core:src/status.ts',
          type: RelationType.CoversFile,
        }),
      ])

      const result = await analyzeSpecImpact(store, 'core:change', 'upstream', 3)

      expect(result.affectedSpecs).toEqual(['core:get-status'])
      expect(result.affectedFiles).toEqual(['core:src/change.ts', 'core:src/status.ts'])
      expect(result.affectedSymbols.map((symbol) => symbol.name)).toEqual(['transition'])
      expect(result.directDependents).toBe(1)
    })

    it('derives files from covered symbols when types is files only (D-2)', async () => {
      const coveredSymbol = sym('transition', 'core:src/change.ts', 10)

      await store.bulkLoad({
        files: [file('core:src/change.ts')],
        symbols: [coveredSymbol],
        specs: [
          {
            specId: 'core:change',
            workspace: 'core',
            path: 'change',
            title: 'Change',
            description: '',
            contentHash: 'sha256:change',
            content: '',
            dependsOn: [],
          },
        ],
        relations: [],
      })
      await coverSymbolLogically(store, 'core:change', coveredSymbol)

      const result = await analyzeSpecImpact(store, 'core:change', 'upstream', 3, undefined, {
        types: ['files'],
      })

      expect(result.affectedFiles).toEqual(['core:src/change.ts'])
      expect(result.affectedSymbols).toEqual([])
      expect(result.affectedSpecs).toEqual([])
    })

    it('does not dispatch unrequested symbol coverage query when types is specs only (D-5)', async () => {
      const querySpy = vi.spyOn(store, 'queryImpactFrontier')
      await store.bulkLoad({
        files: [],
        symbols: [],
        specs: [
          {
            specId: 'core:change',
            workspace: 'core',
            path: 'change',
            title: 'Change',
            description: '',
            contentHash: 'sha256:change',
            content: '',
            dependsOn: [],
          },
        ],
        relations: [],
      })

      const result = await analyzeSpecImpact(store, 'core:change', 'upstream', 3, undefined, {
        types: ['specs'],
      })

      expect(result.affectedSpecs).toEqual([])
      // Verify queryImpactFrontier was NOT called with resource: 'symbol' or 'file' for coverage
      const coverageCalls = querySpy.mock.calls.filter(
        ([input]) => input.resource === 'symbol' || input.resource === 'file',
      )
      expect(coverageCalls).toHaveLength(0)
    })
  })

  describe('analyzeImpact risk thresholds', () => {
    async function indexTargetWithCallers(
      count: number,
      prefix = 'caller',
    ): Promise<ReturnType<typeof sym>> {
      const target = sym('target', 'target.ts', 1)
      await store.upsertFile(file('target.ts'), [target], [])
      for (let i = 0; i < count; i++) {
        const caller = sym(`${prefix}${i}`, `${prefix}${i}.ts`, 1)
        await store.upsertFile(
          file(`${prefix}${i}.ts`),
          [caller],
          [createRelation({ source: caller.id, target: target.id, type: RelationType.Calls })],
        )
      }
      return target
    }

    it('maps no dependents to LOW', async () => {
      const target = sym('target', 'a.ts', 1)
      await store.upsertFile(file('a.ts'), [target], [])
      const result = await analyzeImpact(store, target.id, 'upstream')
      expect(result.riskLevel).toBe('LOW')
      expect(result.directDependents).toBe(0)
    })

    it('maps four direct dependents to MEDIUM', async () => {
      const target = await indexTargetWithCallers(4)
      const result = await analyzeImpact(store, target.id, 'upstream')
      expect(result.riskLevel).toBe('MEDIUM')
      expect(result.directDependents).toBe(4)
    })

    it('maps eight direct dependents to HIGH', async () => {
      const target = await indexTargetWithCallers(8)
      const result = await analyzeImpact(store, target.id, 'upstream')
      expect(result.riskLevel).toBe('HIGH')
      expect(result.directDependents).toBe(8)
    })

    it('maps twenty-five total dependents to CRITICAL', async () => {
      const target = await indexTargetWithCallers(25)
      const result = await analyzeImpact(store, target.id, 'upstream')
      expect(result.riskLevel).toBe('CRITICAL')
      expect(result.directDependents).toBe(25)
    })
  })

  describe('Category filtering during impact traversal', () => {
    function fileWithCategory(path: string, category: 'source' | 'test' | 'ignored') {
      return createFileNode({
        path,
        projectRelativePath: '',
        language: 'typescript',
        contentHash: 'sha256:x',
        workspace: '/p',
        category,
      })
    }

    it('test callers do not inflate risk level or dependents', async () => {
      const target = sym('target', 'src/target.ts', 1)
      const prodCaller = sym('prodCaller', 'src/prod.ts', 1)
      await store.upsertFile(fileWithCategory('src/target.ts', 'source'), [target], [])
      await store.upsertFile(
        fileWithCategory('src/prod.ts', 'source'),
        [prodCaller],
        [createRelation({ source: prodCaller.id, target: target.id, type: RelationType.Calls })],
      )

      for (let i = 0; i < 20; i++) {
        const testCaller = sym(`testCaller${i}`, `test/test-${i}.spec.ts`, 1)
        await store.upsertFile(
          fileWithCategory(`test/test-${i}.spec.ts`, 'test'),
          [testCaller],
          [createRelation({ source: testCaller.id, target: target.id, type: RelationType.Calls })],
        )
      }

      const result = await analyzeImpact(store, target.id, 'upstream')
      expect(result.directDependents).toBe(1)
      expect(result.riskLevel).toBe('LOW')
      expect(result.omittedCounts?.tests).toBe(20)
      expect(result.omittedFiles?.tests).toHaveLength(20)
      expect(result.affectedSymbols.map((s) => s.name)).toEqual(['prodCaller'])
    })

    it('category filter prunes BFS traversal through test files', async () => {
      // Module A -> called by Test T -> called by Module B
      // Upstream traversal from A should halt at T and NOT reach B
      const symA = sym('fnA', 'src/module-a.ts', 1)
      const symT = sym('testT', 'test/module.spec.ts', 1)
      const symB = sym('fnB', 'src/module-b.ts', 1)

      await store.upsertFile(fileWithCategory('src/module-a.ts', 'source'), [symA], [])
      await store.upsertFile(
        fileWithCategory('test/module.spec.ts', 'test'),
        [symT],
        [createRelation({ source: symT.id, target: symA.id, type: RelationType.Calls })],
      )
      await store.upsertFile(
        fileWithCategory('src/module-b.ts', 'source'),
        [symB],
        [createRelation({ source: symB.id, target: symT.id, type: RelationType.Calls })],
      )

      const result = await analyzeImpact(store, symA.id, 'both')
      expect(result.affectedSymbols.map((s) => s.name)).not.toContain('fnB')
      expect(result.affectedSymbols.map((s) => s.name)).not.toContain('testT')
      expect(result.omittedCounts?.tests).toBe(1)
      expect(result.omittedFiles?.tests).toContain('test/module.spec.ts')
    })

    it('anchored test target traverses dependencies', async () => {
      const testFile = fileWithCategory('test/my.spec.ts', 'test')
      const sourceFile = fileWithCategory('src/index.ts', 'source')
      const targetSym = sym('testCase', 'test/my.spec.ts', 1)
      const depSym = sym('mainFn', 'src/index.ts', 1)

      await store.upsertFile(
        testFile,
        [targetSym],
        [
          createRelation({
            source: 'test/my.spec.ts',
            target: 'src/index.ts',
            type: RelationType.Imports,
          }),
          createRelation({ source: targetSym.id, target: depSym.id, type: RelationType.Calls }),
        ],
      )
      await store.upsertFile(sourceFile, [depSym], [])

      const result = await analyzeFileImpact(store, 'test/my.spec.ts', 'downstream')
      expect(result.affectedFiles).toContain('src/index.ts')
      expect(result.affectedSymbols.map((s) => s.name)).toContain('mainFn')
    })
  })

  describe('Immutability checks', () => {
    it('does not mutate the store when running traversals', async () => {
      const target = sym('target', 'a.ts', 1)
      const caller = sym('caller', 'b.ts', 1)

      await store.upsertFile(file('a.ts'), [target], [])
      await store.upsertFile(
        file('b.ts'),
        [caller],
        [createRelation({ source: caller.id, target: target.id, type: RelationType.Calls })],
      )

      const statsBefore = await store.getStatistics()

      await getUpstream(store, target.id)
      await getDownstream(store, caller.id)
      await analyzeImpact(store, target.id, 'upstream')

      const statsAfter = await store.getStatistics()
      expect(statsAfter.fileCount).toBe(statsBefore.fileCount)
      expect(statsAfter.symbolCount).toBe(statsBefore.symbolCount)
      expect(statsAfter.specCount).toBe(statsBefore.specCount)
    })
  })

  describe('analyzeResolvedSymbolImpact', () => {
    it('seeds traversal from every contributing declaration of a logical target', async () => {
      const decl1 = sym('target', 'a.ts', 1)
      const decl2 = sym('target', 'a2.ts', 1)
      const caller1 = sym('caller1', 'b.ts', 1)
      const caller2 = sym('caller2', 'c.ts', 1)

      await store.upsertFile(file('a.ts'), [decl1], [])
      await store.upsertFile(file('a2.ts'), [decl2], [])
      await store.upsertFile(
        file('b.ts'),
        [caller1],
        [createRelation({ source: caller1.id, target: decl1.id, type: RelationType.Calls })],
      )
      await store.upsertFile(
        file('c.ts'),
        [caller2],
        [createRelation({ source: caller2.id, target: decl2.id, type: RelationType.Calls })],
      )

      const targetLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'target',
        space: 'value',
      })

      await store.replaceReferenceFacts({
        logicalSymbols: [targetLogical],
        declarations: [
          { logicalSymbolId: targetLogical.id, declaration: declOcc(decl1, targetLogical.id) },
          { logicalSymbolId: targetLogical.id, declaration: declOcc(decl2, targetLogical.id) },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })

      const target: ResolvedSymbolTarget = {
        kind: 'logical-target',
        logicalSymbol: targetLogical,
        declarations: [declOcc(decl1, targetLogical.id), declOcc(decl2, targetLogical.id)],
        path: [],
      }

      const result = await analyzeResolvedSymbolImpact(store, target, 'upstream')

      expect(result.resolvedTarget).toBe(target)
      expect(result.directDependents).toBe(2)
      expect(result.physicalEvidence).toHaveLength(2)
      expect(result.physicalEvidence.map((e) => e.sourceDeclarationId).sort()).toEqual([
        caller1.id,
        caller2.id,
      ])
    })

    it('reports a logical target reached at two depths once, at the shallower depth, with one deduplicated coverage frontier', async () => {
      const targetDecl = sym('target', 'a.ts', 1)
      const nearDecl = sym('caller', 'b.ts', 1)
      const farDecl = sym('caller', 'b.ts', 10)

      await store.upsertFile(file('a.ts'), [targetDecl], [])
      await store.upsertFile(
        file('b.ts'),
        [nearDecl, farDecl],
        [
          createRelation({ source: nearDecl.id, target: targetDecl.id, type: RelationType.Calls }),
          createRelation({ source: farDecl.id, target: nearDecl.id, type: RelationType.Calls }),
        ],
      )
      const targetLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'target',
        space: 'value',
      })
      const callerLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'caller',
        space: 'value',
      })
      await store.replaceReferenceFacts({
        logicalSymbols: [targetLogical, callerLogical],
        declarations: [
          { logicalSymbolId: targetLogical.id, declaration: declOcc(targetDecl, targetLogical.id) },
          { logicalSymbolId: callerLogical.id, declaration: declOcc(nearDecl, callerLogical.id) },
          { logicalSymbolId: callerLogical.id, declaration: declOcc(farDecl, callerLogical.id) },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })
      const frontier = vi.spyOn(store, 'queryImpactFrontier')

      const result = await analyzeResolvedSymbolImpact(
        store,
        {
          kind: 'logical-target',
          logicalSymbol: targetLogical,
          declarations: [declOcc(targetDecl, targetLogical.id)],
          path: [],
        },
        'upstream',
      )

      expect(result.semanticAffectedTargets).toHaveLength(1)
      expect(result.semanticAffectedTargets[0]).toMatchObject({ kind: 'logical-target', depth: 1 })
      const coverageQueries = frontier.mock.calls
        .map(([input]) => input)
        .filter((input) => input.relationTypes.includes(RelationType.CoversSymbol))
      expect(coverageQueries).toHaveLength(1)
      const logicalFrontier = coverageQueries[0]!.frontier
      expect([...logicalFrontier].sort()).toEqual([callerLogical.id, targetLogical.id].sort())
      expect(logicalFrontier.some((id) => id === nearDecl.id || id === farDecl.id)).toBe(false)
    })

    it('aggregates multiple declarations of a reached target into one logical target and preserves physical counts', async () => {
      const targetDecl = sym('target', 'a.ts', 1)
      const callerDecl1 = sym('caller', 'b.ts', 1)
      const callerDecl2 = sym('caller', 'b.ts', 10)

      await store.upsertFile(file('a.ts'), [targetDecl], [])
      await store.upsertFile(
        file('b.ts'),
        [callerDecl1, callerDecl2],
        [
          createRelation({
            source: callerDecl1.id,
            target: targetDecl.id,
            type: RelationType.Calls,
          }),
          createRelation({
            source: callerDecl2.id,
            target: targetDecl.id,
            type: RelationType.Calls,
          }),
        ],
      )

      const targetLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'target',
        space: 'value',
      })
      const callerLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'caller',
        space: 'value',
      })

      await store.replaceReferenceFacts({
        logicalSymbols: [targetLogical, callerLogical],
        declarations: [
          { logicalSymbolId: targetLogical.id, declaration: declOcc(targetDecl, targetLogical.id) },
          {
            logicalSymbolId: callerLogical.id,
            declaration: declOcc(callerDecl1, callerLogical.id),
          },
          {
            logicalSymbolId: callerLogical.id,
            declaration: declOcc(callerDecl2, callerLogical.id),
          },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })

      const target: ResolvedSymbolTarget = {
        kind: 'logical-target',
        logicalSymbol: targetLogical,
        declarations: [declOcc(targetDecl, targetLogical.id)],
        path: [],
      }

      const result = await analyzeResolvedSymbolImpact(store, target, 'upstream')

      expect(result.semanticAffectedTargets).toHaveLength(1)
      const reachedTarget = result.semanticAffectedTargets[0]!
      expect(reachedTarget.kind).toBe('logical-target')
      if (reachedTarget.kind === 'logical-target') {
        expect(reachedTarget.logicalSymbol.id).toBe(callerLogical.id)
        expect(reachedTarget.declarations).toHaveLength(2)
      }
      expect(result.semanticCounts.directLogicalTargets).toBe(1)
      expect(result.semanticCounts.physicalDeclarationOccurrences).toBe(2)
      expect(result.directDependents).toBe(1)
      expect(result.riskLevel).toBe('LOW')
    })

    it('does not implicitly widen exact declaration impact to other declarations', async () => {
      const decl1 = sym('target', 'a.ts', 1)
      const decl2 = sym('target', 'a2.ts', 1)
      const caller1 = sym('caller1', 'b.ts', 1)
      const caller2 = sym('caller2', 'c.ts', 1)

      await store.upsertFile(file('a.ts'), [decl1], [])
      await store.upsertFile(file('a2.ts'), [decl2], [])
      await store.upsertFile(
        file('b.ts'),
        [caller1],
        [createRelation({ source: caller1.id, target: decl1.id, type: RelationType.Calls })],
      )
      await store.upsertFile(
        file('c.ts'),
        [caller2],
        [createRelation({ source: caller2.id, target: decl2.id, type: RelationType.Calls })],
      )

      const targetLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'target',
        space: 'value',
      })

      await store.replaceReferenceFacts({
        logicalSymbols: [targetLogical],
        declarations: [
          { logicalSymbolId: targetLogical.id, declaration: declOcc(decl1, targetLogical.id) },
          { logicalSymbolId: targetLogical.id, declaration: declOcc(decl2, targetLogical.id) },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })

      const exactTarget: ResolvedSymbolTarget = {
        kind: 'declaration',
        declaration: declOcc(decl1, targetLogical.id),
        logicalSymbol: targetLogical,
        path: [],
      }

      const result = await analyzeResolvedSymbolImpact(store, exactTarget, 'upstream')

      expect(result.target).toBe(decl1.id)
      expect(result.directDependents).toBe(1)
      expect(result.physicalEvidence).toHaveLength(1)
      expect(result.physicalEvidence[0]!.sourceDeclarationId).toBe(caller1.id)
    })

    it('classifies unmapped physical declarations as physical-only', async () => {
      const targetDecl = sym('target', 'a.ts', 1)
      const anonCaller = sym('anon', 'b.ts', 5)
      const coverageQuerySpy = vi.spyOn(store, 'queryImpactFrontier')

      await store.upsertFile(file('a.ts'), [targetDecl], [])
      await store.upsertFile(
        file('b.ts'),
        [anonCaller],
        [
          createRelation({
            source: anonCaller.id,
            target: targetDecl.id,
            type: RelationType.Calls,
          }),
        ],
      )

      const targetLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'target',
        space: 'value',
      })

      // Neither the target declaration nor the reached caller has a stored logical mapping.
      const target: ResolvedSymbolTarget = {
        kind: 'logical-target',
        logicalSymbol: targetLogical,
        declarations: [declOcc(targetDecl, targetLogical.id)],
        path: [],
      }

      const result = await analyzeResolvedSymbolImpact(store, target, 'upstream')

      expect(result.semanticAffectedTargets).toHaveLength(1)
      const reached = result.semanticAffectedTargets[0]!
      expect(reached.kind).toBe('physical-only')
      if (reached.kind === 'physical-only') {
        expect(reached.declaration.id).toBe(anonCaller.id)
      }
      expect(result.semanticCounts.physicalOnlyTargets).toBe(1)
      expect(result.semanticCounts.directLogicalTargets).toBe(0)
      expect(result.coveringSpecs).toEqual([])
      expect(
        coverageQuerySpy.mock.calls.filter(
          ([input]) =>
            input.resource === 'spec' && input.relationTypes?.includes(RelationType.CoversSymbol),
        ),
      ).toHaveLength(0)
    })

    it('collects covering specs with contributing declaration evidence', async () => {
      const targetDecl = sym('target', 'a.ts', 1)
      const callerDecl = sym('caller', 'b.ts', 1)

      await store.upsertFile(file('a.ts'), [targetDecl], [])
      await store.upsertFile(
        file('b.ts'),
        [callerDecl],
        [
          createRelation({
            source: callerDecl.id,
            target: targetDecl.id,
            type: RelationType.Calls,
          }),
        ],
      )

      const targetLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'target',
        space: 'value',
      })
      const callerLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'caller',
        space: 'value',
      })

      await store.replaceReferenceFacts({
        logicalSymbols: [targetLogical, callerLogical],
        declarations: [
          { logicalSymbolId: targetLogical.id, declaration: declOcc(targetDecl, targetLogical.id) },
          { logicalSymbolId: callerLogical.id, declaration: declOcc(callerDecl, callerLogical.id) },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })

      const spec = createSpecNode({
        specId: 'spec:caller-spec',
        path: 'specs/caller.md',
        title: 'Caller Spec',
        description: '',
        content: '',
        contentHash: 'hash:1',
        workspace: 'default',
      })
      await store.upsertSpec(spec, [
        createRelation({
          source: 'spec:caller-spec',
          target: callerLogical.id,
          type: RelationType.CoversSymbol,
        }),
      ])

      const target: ResolvedSymbolTarget = {
        kind: 'logical-target',
        logicalSymbol: targetLogical,
        declarations: [declOcc(targetDecl, targetLogical.id)],
        path: [],
      }

      const result = await analyzeResolvedSymbolImpact(store, target, 'upstream')

      expect(result.affectedSpecs).toEqual(['spec:caller-spec'])
      expect(result.coveringSpecs).toHaveLength(1)
      expect(result.coveringSpecs[0]!.specId).toBe('spec:caller-spec')
      expect(result.coveringSpecs[0]!.evidence).toEqual([
        {
          kind: 'symbol',
          target: callerLogical.id,
          depth: 1,
          declarations: [callerDecl.id],
        },
      ])
    })

    it("given a logical target whose dependents are all physical-only, when impact runs, then it still reports the target's own covering spec at depth 0 with one coverage query", async () => {
      const targetDecl = sym('target', 'a.ts', 1)
      const anonCaller = sym('anon', 'b.ts', 5)
      const coverageQuerySpy = vi.spyOn(store, 'queryImpactFrontier')

      await store.upsertFile(file('a.ts'), [targetDecl], [])
      await store.upsertFile(
        file('b.ts'),
        [anonCaller],
        [
          createRelation({
            source: anonCaller.id,
            target: targetDecl.id,
            type: RelationType.Calls,
          }),
        ],
      )
      const targetLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'target',
        space: 'value',
      })
      await store.replaceReferenceFacts({
        logicalSymbols: [targetLogical],
        declarations: [
          { logicalSymbolId: targetLogical.id, declaration: declOcc(targetDecl, targetLogical.id) },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })
      await store.upsertSpec(
        createSpecNode({
          specId: 'spec:target-spec',
          path: 'specs/target.md',
          title: 'Target Spec',
          description: '',
          content: '',
          contentHash: 'hash:target',
          workspace: 'default',
        }),
        [
          createRelation({
            source: 'spec:target-spec',
            target: targetLogical.id,
            type: RelationType.CoversSymbol,
          }),
        ],
      )

      const result = await analyzeResolvedSymbolImpact(
        store,
        {
          kind: 'logical-target',
          logicalSymbol: targetLogical,
          declarations: [declOcc(targetDecl, targetLogical.id)],
          path: [],
        },
        'upstream',
      )

      expect(result.coveringSpecs).toHaveLength(1)
      expect(result.coveringSpecs[0]!.specId).toBe('spec:target-spec')
      expect(result.coveringSpecs[0]!.minDepth).toBe(0)
      expect(result.coveringSpecs[0]!.evidence).toEqual([
        { kind: 'symbol', target: targetLogical.id, depth: 0, declarations: [targetDecl.id] },
      ])
      expect(
        coverageQuerySpy.mock.calls.filter(
          ([input]) =>
            input.resource === 'spec' && input.relationTypes?.includes(RelationType.CoversSymbol),
        ),
      ).toHaveLength(1)
    })

    it('given a public export whose canonical target has two declarations reached by one caller, when binding impact runs, then the canonical view counts the caller once logically', async () => {
      const decl1 = sym('exported', 'a.ts', 1)
      const decl2 = sym('exported', 'a.ts', 9)
      const caller = sym('caller', 'b.ts', 1)
      await store.upsertFile(file('a.ts'), [decl1, decl2], [])
      await store.upsertFile(
        file('b.ts'),
        [caller],
        [
          createRelation({ source: caller.id, target: decl1.id, type: RelationType.Calls }),
          createRelation({ source: caller.id, target: decl2.id, type: RelationType.Calls }),
        ],
      )
      const targetLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'exported',
        space: 'value',
      })
      const callerLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'caller',
        space: 'value',
      })
      await store.replaceReferenceFacts({
        logicalSymbols: [targetLogical, callerLogical],
        declarations: [
          { logicalSymbolId: targetLogical.id, declaration: declOcc(decl1, targetLogical.id) },
          { logicalSymbolId: targetLogical.id, declaration: declOcc(decl2, targetLogical.id) },
          { logicalSymbolId: callerLogical.id, declaration: declOcc(caller, callerLogical.id) },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })
      const binding = createPublicBinding({
        surface: 'a.ts',
        exportedName: 'exported',
        space: 'value',
        targetId: targetLogical.id,
      })

      const result = await analyzePublicBindingImpact(
        store,
        {
          binding,
          target: targetLogical,
          declarations: [declOcc(decl1, targetLogical.id), declOcc(decl2, targetLogical.id)],
          path: [],
        },
        'upstream',
      )

      expect(result.canonicalImpact.semanticAffectedTargets).toHaveLength(1)
      expect(result.canonicalImpact.semanticCounts.directLogicalTargets).toBe(1)
      expect(result.canonicalImpact.semanticCounts.physicalDeclarationOccurrences).toBe(1)
      expect(result.canonicalImpact.target).toBe(targetLogical.id)
      expect(result.bindingImpact.target).toBe(binding.id)
    })

    it('given a reached declaration mapped to a logical id with no stored logical symbol, when impact runs, then it stays visible as declaration-only evidence', async () => {
      const targetDecl = sym('target', 'a.ts', 1)
      const callerDecl = sym('caller', 'b.ts', 1)
      await store.upsertFile(file('a.ts'), [targetDecl], [])
      await store.upsertFile(
        file('b.ts'),
        [callerDecl],
        [
          createRelation({
            source: callerDecl.id,
            target: targetDecl.id,
            type: RelationType.Calls,
          }),
        ],
      )
      const targetLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'surface:test',
        name: 'target',
        space: 'value',
      })
      vi.spyOn(store, 'findLogicalDeclarationsByDeclarationIds').mockResolvedValue([
        { logicalSymbolId: 'logical:missing', declaration: declOcc(callerDecl, 'logical:missing') },
      ])

      const result = await analyzeResolvedSymbolImpact(
        store,
        {
          kind: 'logical-target',
          logicalSymbol: targetLogical,
          declarations: [declOcc(targetDecl, targetLogical.id)],
          path: [],
        },
        'upstream',
      )

      expect(result.semanticAffectedTargets).toHaveLength(1)
      const reached = result.semanticAffectedTargets[0]!
      expect(reached.kind).toBe('physical-only')
      if (reached.kind === 'physical-only') expect(reached.declaration.id).toBe(callerDecl.id)
    })
  })

  describe('symbol contracts', () => {
    function declOccWithForm(
      symbol: ReturnType<typeof createSymbolNode>,
      form: (typeof DeclarationOccurrenceForm)[keyof typeof DeclarationOccurrenceForm],
      logicalId?: string,
    ) {
      return {
        logicalId,
        symbolId: symbol.id,
        location: {
          filePath: symbol.filePath,
          line: symbol.line,
          column: symbol.column,
          endLine: symbol.endLine,
          endColumn: symbol.endColumn,
        },
        kind: symbol.kind,
        form,
      }
    }

    it('preserves impact recall for RETURNS and THROWS dependents', async () => {
      const change = createSymbolNode({
        name: 'Change',
        kind: SymbolKind.Class,
        filePath: 'change.ts',
        line: 1,
        column: 0,
      })
      const invalidError = createSymbolNode({
        name: 'InvalidChangeError',
        kind: SymbolKind.Class,
        filePath: 'errors.ts',
        line: 1,
        column: 0,
      })
      const loadChange = createSymbolNode({
        name: 'loadChange',
        kind: SymbolKind.Function,
        filePath: 'load.ts',
        line: 1,
        column: 0,
      })
      const validateChange = createSymbolNode({
        name: 'validateChange',
        kind: SymbolKind.Function,
        filePath: 'validate.ts',
        line: 1,
        column: 0,
      })

      await store.upsertFile(file('change.ts'), [change], [])
      await store.upsertFile(file('errors.ts'), [invalidError], [])
      await store.upsertFile(
        file('load.ts'),
        [loadChange],
        [
          createRelation({
            source: loadChange.id,
            target: change.id,
            type: RelationType.Returns,
          }),
        ],
      )
      await store.upsertFile(
        file('validate.ts'),
        [validateChange],
        [
          createRelation({
            source: validateChange.id,
            target: invalidError.id,
            type: RelationType.Throws,
          }),
        ],
      )

      const changeImpact = await analyzeImpact(store, change.id, 'upstream')
      expect(changeImpact.affectedSymbols.map((s) => s.name)).toContain('loadChange')

      const throwsImpact = await analyzeImpact(store, invalidError.id, 'upstream')
      expect(throwsImpact.affectedSymbols.map((s) => s.name)).toContain('validateChange')
    })

    it('propagates shape-member Property impact to container and declaration-merged siblings', async () => {
      const sourceRange = createSymbolNode({
        name: 'SourceRange',
        kind: SymbolKind.Type,
        filePath: 'source-range.ts',
        line: 1,
        column: 0,
      })
      const symbolNode = createSymbolNode({
        name: 'SymbolNode',
        kind: SymbolKind.Class,
        filePath: 'symbol-node.ts',
        line: 1,
        column: 0,
        endLine: 30,
        endColumn: 1,
      })
      const symbolNodeSibling = createSymbolNode({
        name: 'SymbolNode',
        kind: SymbolKind.Class,
        filePath: 'symbol-node.d.ts',
        line: 1,
        column: 0,
        endLine: 30,
        endColumn: 1,
      })
      const selectionRange = createSymbolNode({
        name: 'selectionRange',
        kind: SymbolKind.Property,
        filePath: 'symbol-node.ts',
        line: 10,
        column: 2,
        endLine: 10,
        endColumn: 40,
        parentId: symbolNode.id,
      })
      const consumer = createSymbolNode({
        name: 'useSymbolNode',
        kind: SymbolKind.Function,
        filePath: 'consumer.ts',
        line: 1,
        column: 0,
      })

      await store.upsertFile(file('source-range.ts'), [sourceRange], [])
      await store.upsertFile(
        file('symbol-node.ts'),
        [symbolNode, selectionRange],
        [
          createRelation({
            source: selectionRange.id,
            target: sourceRange.id,
            type: RelationType.UsesType,
          }),
        ],
      )
      await store.upsertFile(file('symbol-node.d.ts'), [symbolNodeSibling], [])
      await store.upsertFile(
        file('consumer.ts'),
        [consumer],
        [
          createRelation({
            source: consumer.id,
            target: symbolNode.id,
            type: RelationType.Calls,
          }),
        ],
      )

      const sourceLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'source-range.ts',
        name: 'SourceRange',
        space: 'type',
      })
      const containerLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'symbol-node',
        name: 'SymbolNode',
        space: 'type',
      })
      const propLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'symbol-node',
        name: 'selectionRange',
        space: 'property',
      })
      const consumerLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'consumer.ts',
        name: 'useSymbolNode',
        space: 'value',
      })

      await store.replaceReferenceFacts({
        logicalSymbols: [sourceLogical, containerLogical, propLogical, consumerLogical],
        declarations: [
          {
            logicalSymbolId: sourceLogical.id,
            declaration: declOccWithForm(
              sourceRange,
              DeclarationOccurrenceForm.Definition,
              sourceLogical.id,
            ),
          },
          {
            logicalSymbolId: containerLogical.id,
            declaration: declOccWithForm(
              symbolNode,
              DeclarationOccurrenceForm.Definition,
              containerLogical.id,
            ),
          },
          {
            logicalSymbolId: containerLogical.id,
            declaration: declOccWithForm(
              symbolNodeSibling,
              DeclarationOccurrenceForm.Declaration,
              containerLogical.id,
            ),
          },
          {
            logicalSymbolId: propLogical.id,
            declaration: declOccWithForm(
              selectionRange,
              DeclarationOccurrenceForm.Definition,
              propLogical.id,
            ),
          },
          {
            logicalSymbolId: consumerLogical.id,
            declaration: declOccWithForm(
              consumer,
              DeclarationOccurrenceForm.Definition,
              consumerLogical.id,
            ),
          },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })

      const result = await analyzeResolvedSymbolImpact(
        store,
        {
          kind: 'logical-target',
          logicalSymbol: sourceLogical,
          declarations: [
            declOccWithForm(sourceRange, DeclarationOccurrenceForm.Definition, sourceLogical.id),
          ],
          path: [],
        },
        'upstream',
      )

      const byId = new Map(result.affectedSymbols.map((s) => [s.id, s]))
      expect(byId.get(selectionRange.id)?.depth).toBe(1)
      expect(byId.get(symbolNode.id)?.depth).toBe(2)
      expect(byId.get(symbolNodeSibling.id)?.depth).toBe(2)
      expect(byId.get(consumer.id)?.depth).toBe(3)
    })

    it('propagates Method+Signature shape members to their parent container', async () => {
      const helperType = createSymbolNode({
        name: 'HelperType',
        kind: SymbolKind.Type,
        filePath: 'helper.ts',
        line: 1,
        column: 0,
      })
      const iface = createSymbolNode({
        name: 'Readable',
        kind: SymbolKind.Interface,
        filePath: 'readable.ts',
        line: 1,
        column: 0,
        endLine: 20,
        endColumn: 1,
      })
      const abstractMethod = createSymbolNode({
        name: 'read',
        kind: SymbolKind.Method,
        filePath: 'readable.ts',
        line: 5,
        column: 2,
        endLine: 5,
        endColumn: 30,
        parentId: iface.id,
      })

      await store.upsertFile(file('helper.ts'), [helperType], [])
      await store.upsertFile(
        file('readable.ts'),
        [iface, abstractMethod],
        [
          createRelation({
            source: abstractMethod.id,
            target: helperType.id,
            type: RelationType.UsesType,
          }),
        ],
      )

      const helperLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'helper.ts',
        name: 'HelperType',
        space: 'type',
      })
      const ifaceLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'readable.ts',
        name: 'Readable',
        space: 'type',
      })
      const methodLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'readable.ts',
        name: 'read',
        space: 'property',
      })

      await store.replaceReferenceFacts({
        logicalSymbols: [helperLogical, ifaceLogical, methodLogical],
        declarations: [
          {
            logicalSymbolId: helperLogical.id,
            declaration: declOccWithForm(
              helperType,
              DeclarationOccurrenceForm.Definition,
              helperLogical.id,
            ),
          },
          {
            logicalSymbolId: ifaceLogical.id,
            declaration: declOccWithForm(
              iface,
              DeclarationOccurrenceForm.Definition,
              ifaceLogical.id,
            ),
          },
          {
            logicalSymbolId: methodLogical.id,
            declaration: declOccWithForm(
              abstractMethod,
              DeclarationOccurrenceForm.Signature,
              methodLogical.id,
            ),
          },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })

      const result = await analyzeResolvedSymbolImpact(
        store,
        {
          kind: 'logical-target',
          logicalSymbol: helperLogical,
          declarations: [
            declOccWithForm(helperType, DeclarationOccurrenceForm.Definition, helperLogical.id),
          ],
          path: [],
        },
        'upstream',
      )

      const byId = new Map(result.affectedSymbols.map((s) => [s.id, s]))
      expect(byId.get(abstractMethod.id)?.depth).toBe(1)
      expect(byId.get(iface.id)?.depth).toBe(2)
    })

    it('does not climb from implemented methods or Variable locals to their containers', async () => {
      const helperType = createSymbolNode({
        name: 'HelperType',
        kind: SymbolKind.Type,
        filePath: 'helper.ts',
        line: 1,
        column: 0,
      })
      const service = createSymbolNode({
        name: 'Service',
        kind: SymbolKind.Class,
        filePath: 'service.ts',
        line: 1,
        column: 0,
        endLine: 40,
        endColumn: 1,
      })
      const implementedMethod = createSymbolNode({
        name: 'process',
        kind: SymbolKind.Method,
        filePath: 'service.ts',
        line: 5,
        column: 2,
        endLine: 20,
        endColumn: 3,
        parentId: service.id,
      })
      const localVar = createSymbolNode({
        name: 'tmp',
        kind: SymbolKind.Variable,
        filePath: 'service.ts',
        line: 8,
        column: 4,
        endLine: 8,
        endColumn: 20,
        parentId: implementedMethod.id,
      })

      await store.upsertFile(file('helper.ts'), [helperType], [])
      await store.upsertFile(
        file('service.ts'),
        [service, implementedMethod, localVar],
        [
          createRelation({
            source: implementedMethod.id,
            target: helperType.id,
            type: RelationType.UsesType,
          }),
          createRelation({
            source: localVar.id,
            target: helperType.id,
            type: RelationType.UsesType,
          }),
        ],
      )

      const helperLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'helper.ts',
        name: 'HelperType',
        space: 'type',
      })
      const serviceLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'service.ts',
        name: 'Service',
        space: 'type',
      })
      const methodLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'service.ts',
        name: 'process',
        space: 'property',
      })
      const localLogical = createLogicalSymbol({
        workspace: 'default',
        surface: 'service.ts',
        name: 'tmp',
        space: 'value',
      })

      await store.replaceReferenceFacts({
        logicalSymbols: [helperLogical, serviceLogical, methodLogical, localLogical],
        declarations: [
          {
            logicalSymbolId: helperLogical.id,
            declaration: declOccWithForm(
              helperType,
              DeclarationOccurrenceForm.Definition,
              helperLogical.id,
            ),
          },
          {
            logicalSymbolId: serviceLogical.id,
            declaration: declOccWithForm(
              service,
              DeclarationOccurrenceForm.Definition,
              serviceLogical.id,
            ),
          },
          {
            logicalSymbolId: methodLogical.id,
            declaration: declOccWithForm(
              implementedMethod,
              DeclarationOccurrenceForm.Definition,
              methodLogical.id,
            ),
          },
          {
            logicalSymbolId: localLogical.id,
            declaration: declOccWithForm(
              localVar,
              DeclarationOccurrenceForm.Definition,
              localLogical.id,
            ),
          },
        ],
        steps: [],
        publicBindings: [],
        localBindings: [],
        coverage: [],
      })

      const result = await analyzeResolvedSymbolImpact(
        store,
        {
          kind: 'logical-target',
          logicalSymbol: helperLogical,
          declarations: [
            declOccWithForm(helperType, DeclarationOccurrenceForm.Definition, helperLogical.id),
          ],
          path: [],
        },
        'upstream',
      )

      const reachedIds = new Set(result.affectedSymbols.map((s) => s.id))
      expect(reachedIds.has(implementedMethod.id)).toBe(true)
      expect(reachedIds.has(localVar.id)).toBe(true)
      expect(reachedIds.has(service.id)).toBe(false)
    })
  })
})
