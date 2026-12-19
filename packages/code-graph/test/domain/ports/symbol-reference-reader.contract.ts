import { expect } from 'vitest'
import { type ReferenceFactsWrite } from '../../../src/domain/ports/graph-store.js'
import {
  type LogicalSymbolLookup,
  type SymbolReferenceReader,
} from '../../../src/domain/ports/symbol-reference-reader.js'
import {
  normalizeLogicalDeclaration,
  normalizeLogicalSymbol,
} from '../../../src/domain/services/reference-fact-order.js'
import { IndexCoverageStatus } from '../../../src/domain/value-objects/index-session.js'
import { SymbolKind } from '../../../src/domain/value-objects/symbol-kind.js'
import {
  SymbolSpace,
  type LogicalSymbol,
} from '../../../src/domain/value-objects/symbol-reference.js'
import { ResolveSymbolReference } from '../../../src/application/use-cases/resolve-symbol-reference.js'

const filePath = 'pkg:src/é.ts'
const importPath = 'pkg:src/😀.ts'
const surface = 'pkg:src/index.ts'

export function referenceReaderFixture(): ReferenceFactsWrite {
  const symbols: LogicalSymbol[] = ['x😀', 'x\uE000', 'É'].map((name, index) =>
    normalizeLogicalSymbol({
      id: `logical-${index}`,
      workspace: 'pkg',
      surface,
      name,
      space: SymbolSpace.Value,
      ownerId: index === 1 ? 'logical-0' : undefined,
      memberSemantics: undefined,
      ...(index === 0 ? { qualifiedName: 'Owner.x😀' } : {}),
    }),
  )
  return {
    logicalSymbols: symbols,
    declarations: [10, 2, 1].map((line, index) =>
      normalizeLogicalDeclaration({
        logicalSymbolId: symbols[index === 2 ? 1 : 0]!.id,
        declaration: {
          symbolId: `symbol-${index}`,
          kind: SymbolKind.Function,
          location: { filePath, line, column: 0 },
        },
      }),
    ),
    publicBindings: [
      {
        id: 'public-a',
        surface,
        exportedName: 'Alias',
        space: SymbolSpace.Value,
        targetId: 'logical-0',
      },
      {
        id: 'public-b',
        surface,
        exportedName: 'Alias',
        space: SymbolSpace.Type,
        targetId: undefined,
      },
    ],
    localBindings: ['inner', 'outer'].map((scopeId, index) => ({
      id: `local-${index}`,
      filePath: importPath,
      scopeId,
      localName: 'Alias',
      space: SymbolSpace.Value,
      targetId: index === 0 ? 'logical-0' : undefined,
      range: { startLine: index + 1, startColumn: 0, endLine: index + 1, endColumn: 3 },
    })),
    steps: [
      { fromId: 'local-0', toId: 'public-a', kind: 'import' },
      { fromId: 'public-a', toId: 'logical-0', kind: 'export' },
    ],
    coverage: [
      {
        filePath,
        status: IndexCoverageStatus.Indexed,
        contentHash: 'hash',
        reason: undefined,
        capabilities: ['declarations'],
      },
      {
        filePath: importPath,
        status: IndexCoverageStatus.Partial,
        contentHash: undefined,
        reason: 'partial',
        capabilities: [],
      },
      {
        filePath: 'pkg:src/\uE000.ts',
        status: IndexCoverageStatus.Unsupported,
        contentHash: undefined,
        reason: 'unsupported',
        capabilities: [],
      },
    ],
  }
}

export async function assertReferenceReaderConformance(
  session: SymbolReferenceReader,
  persisted: SymbolReferenceReader,
): Promise<void> {
  const lookup = (name: string): LogicalSymbolLookup => ({
    workspace: 'pkg',
    name,
    surface: undefined,
    space: undefined,
    ownerId: undefined,
    memberKind: undefined,
    memberDispatch: undefined,
    memberAccessor: undefined,
    nativeKind: undefined,
  })
  const operations: Array<(reader: SymbolReferenceReader) => Promise<unknown[]>> = [
    (reader) =>
      reader.findLogicalSymbols([
        lookup('x\uE000'),
        lookup('x😀'),
        lookup('x😀'),
        lookup('unknown'),
      ]),
    (reader) =>
      reader.findLogicalSymbols([
        { ...lookup('x\uE000'), ownerId: 'logical-0' },
        { ...lookup('É'), space: 'type' },
      ]),
    (reader) => reader.findLogicalSymbolsByIds(['logical-1', 'logical-0', 'missing', 'logical-1']),
    (reader) =>
      reader.findLogicalSymbolsByQualifiedNames(['Owner.x😀', 'Owner.x\uE000', 'Owner.x😀']),
    (reader) =>
      reader.findPublicBindings([
        { surface, exportedName: 'Alias', space: undefined },
        { surface, exportedName: 'Alias', space: SymbolSpace.Type },
      ]),
    (reader) =>
      reader.findLocalBindings([
        { filePath: importPath, scopeId: undefined, localName: 'Alias', space: undefined },
        { filePath: importPath, scopeId: 'inner', localName: 'Alias', space: SymbolSpace.Value },
      ]),
    (reader) => reader.findResolutionSteps(['public-a', 'missing', 'local-0', 'public-a']),
    (reader) => reader.findDeclarations(['logical-1', 'missing', 'logical-0', 'logical-1']),
    (reader) =>
      reader.findLogicalDeclarationsByDeclarationIds([
        'symbol-1',
        'missing',
        'symbol-0',
        'symbol-1',
      ]),
    (reader) =>
      reader.findIndexCoverage(['pkg:src/\uE000.ts', filePath, 'missing', importPath, filePath]),
  ]
  for (const operation of operations) {
    expect(await operation(session)).toEqual(await operation(persisted))
  }
  expect(await session.findDeclarations(['logical-1', 'logical-0'])).toEqual(
    await persisted.findDeclarations(['logical-1', 'logical-0']),
  )
  expect(
    (await session.findDeclarations(['logical-1', 'logical-0'])).map(
      (row) => row.declaration.location.line,
    ),
  ).toEqual([1, 2, 10])
  for (const reader of [session, persisted]) {
    expect(
      await Promise.all([
        reader.findLogicalSymbols([]),
        reader.findLogicalSymbolsByIds([]),
        reader.findLogicalSymbolsByQualifiedNames([]),
        reader.findPublicBindings([]),
        reader.findLocalBindings([]),
        reader.findResolutionSteps([]),
        reader.findDeclarations([]),
        reader.findLogicalDeclarationsByDeclarationIds([]),
        reader.findIndexCoverage([]),
      ]),
    ).toEqual(Array.from({ length: 9 }, () => []))
  }
  const inputs = [
    { workspace: 'pkg', requested: 'Alias', filePath: importPath, scopeId: 'inner' },
    { workspace: 'pkg', requested: 'Alias', publicSurface: surface },
    { workspace: 'pkg', requested: 'Owner.x😀', filePath },
    { workspace: 'pkg', requested: 'missing', filePath: importPath },
  ]
  const health = async () => ({ fresh: true, complete: true, reasonCodes: [] })
  expect(await new ResolveSymbolReference(session, health).executeSemanticBatch(inputs)).toEqual(
    await new ResolveSymbolReference(persisted, health).executeSemanticBatch(inputs),
  )
}
