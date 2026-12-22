import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { toPortableGraphPath } from '../../../src/domain/services/split-workspace-identity.js'
import { tmpdir } from 'node:os'
import { PhpLanguageAdapter } from '../../../src/infrastructure/tree-sitter/php-language-adapter.js'
import { SymbolKind } from '../../../src/domain/value-objects/symbol-kind.js'
import { RelationType } from '../../../src/domain/value-objects/relation-type.js'
import { ImportDeclarationKind } from '../../../src/domain/value-objects/import-declaration-kind.js'
import {
  BindingSourceKind,
  type BindingFact,
} from '../../../src/domain/value-objects/binding-fact.js'
import { CallForm, type CallFact } from '../../../src/domain/value-objects/call-fact.js'
import { type SourceRange, type SymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import { type Relation, createRelation } from '../../../src/domain/value-objects/relation.js'
import {
  buildScopedBindingEnvironment,
  resolveDependencyFacts,
} from '../../../src/domain/services/scoped-binding-environment.js'
import { type ImportDeclaration } from '../../../src/domain/value-objects/import-declaration.js'
import { type FileAnalysis } from '../../../src/domain/value-objects/file-analysis.js'
import { InMemoryIndexSession } from '../../../src/application/use-cases/in-memory-index-session.js'
import {
  parseLogicalSymbol,
  MemberDispatch,
  MemberKind,
} from '../../../src/domain/value-objects/symbol-reference.js'
import {
  setStructuralWorkObserverForTesting,
  type StructuralWorkKind,
  type StructuralWorkObserver,
} from '../../../src/infrastructure/tree-sitter/reference-fact-helpers.js'
import { collectPhpDirectMemberEvidence } from '../../../src/infrastructure/tree-sitter/php-language-adapter.js'
import { createImportResolutionContext } from '../../helpers/import-resolution-context.js'
import {
  type PackageResolutionFacet,
  type QualifiedNameResolutionFacet,
  type RelativeImportResolutionFacet,
  type SymbolReferenceSyntaxFacet,
} from '../../../src/domain/value-objects/language-adapter-facets.js'

interface TestAdapter {
  languages(): string[]
  extensions(): Record<string, string>
  resolutionManifests(): readonly string[]
  readonly packageResolution: PackageResolutionFacet
  readonly relativeImportResolution: RelativeImportResolutionFacet
  readonly qualifiedNameResolution: QualifiedNameResolutionFacet
  readonly symbolReferenceSyntax: SymbolReferenceSyntaxFacet
  extractSymbols(filePath: string, content: string): SymbolNode[]
  extractNamespace(content: string): string | undefined
  extractImportedNames(filePath: string, content: string): ImportDeclaration[]
  extractBindingFacts(
    filePath: string,
    content: string,
    symbols: readonly SymbolNode[],
    imports: readonly ImportDeclaration[],
  ): BindingFact[]
  extractCallFacts(filePath: string, content: string, symbols: readonly SymbolNode[]): CallFact[]
  extractRelations(
    filePath: string,
    content: string,
    relationSymbols: readonly SymbolNode[],
    importMap?: ReadonlyMap<string, string>,
    filePaths?: ReadonlySet<string>,
  ): Relation[]
}

const baseAdapter = new PhpLanguageAdapter()
const adapter = baseAdapter as unknown as TestAdapter

function sliceRange(content: string, range: SourceRange): string {
  const lines = content.split('\n')
  const offsetAt = (line: number, column: number): number =>
    lines.slice(0, line - 1).reduce((offset, value) => offset + value.length + 1, 0) + column
  return content.slice(
    offsetAt(range.startLine, range.startColumn),
    offsetAt(range.endLine, range.endColumn),
  )
}

adapter.extractSymbols = (filePath: string, content: string): SymbolNode[] => {
  const session = new InMemoryIndexSession()
  session.registerFile({
    filePath,
    projectRelativePath: filePath,
    language: 'php',
    contentHash: 'abc',
    workspace: 'ws',
  })
  const draft = baseAdapter.analyzeFile(filePath, content, {
    session,
    workspaceName: 'ws',
  })
  return draft.symbols as SymbolNode[]
}

adapter.extractNamespace = (content: string): string | undefined => {
  const session = new InMemoryIndexSession()
  const draft = baseAdapter.analyzeFile('dummy.php', content, {
    session,
    workspaceName: 'ws',
  })
  return draft.namespace
}

adapter.extractImportedNames = (filePath: string, content: string): ImportDeclaration[] => {
  const session = new InMemoryIndexSession()
  session.registerFile({
    filePath,
    projectRelativePath: filePath,
    language: 'php',
    contentHash: 'abc',
    workspace: 'ws',
  })
  const draft = baseAdapter.analyzeFile(filePath, content, {
    session,
    workspaceName: 'ws',
  })
  return draft.imports as ImportDeclaration[]
}

adapter.extractBindingFacts = (
  filePath: string,
  content: string,
  symbols: readonly SymbolNode[],
  imports: readonly ImportDeclaration[],
): BindingFact[] => {
  const session = new InMemoryIndexSession()
  session.registerFile({
    filePath,
    projectRelativePath: filePath,
    language: 'php',
    contentHash: 'abc',
    workspace: 'ws',
  })
  const draft = baseAdapter.analyzeFile(filePath, content, {
    session,
    workspaceName: 'ws',
  })
  return draft.bindingFacts as BindingFact[]
}

adapter.extractCallFacts = (
  filePath: string,
  content: string,
  symbols: readonly SymbolNode[],
): CallFact[] => {
  const session = new InMemoryIndexSession()
  session.registerFile({
    filePath,
    projectRelativePath: filePath,
    language: 'php',
    contentHash: 'abc',
    workspace: 'ws',
  })
  const draft = baseAdapter.analyzeFile(filePath, content, {
    session,
    workspaceName: 'ws',
  })
  return draft.callFacts as CallFact[]
}

adapter.extractRelations = (
  filePath: string,
  content: string,
  relationSymbols: readonly SymbolNode[],
  importMap: ReadonlyMap<string, string> = new Map(),
  filePaths: ReadonlySet<string> = new Set(),
): Relation[] => {
  const session = new InMemoryIndexSession()

  // Register all filePaths in session
  for (const fp of filePaths) {
    session.registerFile({
      filePath: fp,
      projectRelativePath: fp,
      language: 'php',
      contentHash: 'abc',
      workspace: 'ws',
    })
  }

  // Group and register relationSymbols by filePath
  const symbolsByPath = new Map<string, SymbolNode[]>()
  for (const s of relationSymbols) {
    let list = symbolsByPath.get(s.filePath)
    if (!list) {
      list = []
      symbolsByPath.set(s.filePath, list)
    }
    list.push(s)
  }

  for (const [path, syms] of symbolsByPath.entries()) {
    if (path !== filePath) {
      session.registerFile({
        filePath: path,
        projectRelativePath: path,
        language: 'php',
        contentHash: 'abc',
        workspace: 'ws',
      })
      session.registerAnalysis({
        filePath: path,
        analysis: {
          language: 'php',
          symbols: syms,
          imports: [],
          bindingFacts: [],
          callFacts: [],
        },
      })
    }
  }

  // Register target file
  session.registerFile({
    filePath,
    projectRelativePath: filePath,
    language: 'php',
    contentHash: 'abc',
    workspace: 'ws',
  })

  const draft = baseAdapter.analyzeFile(filePath, content, {
    session,
    workspaceName: 'ws',
  })
  const analysis = session.registerAnalysis({
    filePath,
    analysis: draft,
  })
  const resolved = baseAdapter.resolveImports(
    analysis,
    createImportResolutionContext(
      {
        session,
        qualifiedNames: new Map(),
        packageToWorkspace: new Map(),
      },
      baseAdapter,
    ),
  )
  const resolvedImports = {
    importMap: new Map([...resolved.importMap, ...importMap]),
    fileImports: resolved.fileImports,
    steps: [],
    diagnostics: [],
  }
  const adapterRelations = baseAdapter.buildRelations(analysis, {
    session,
    resolvedImports,
  })
  const symbolLookup = {
    findByName: (name: string, prefix?: string) => session.findSymbolsByName(name, prefix),
    findByFile: (path: string) => session.findSymbolsByFile(path),
  }
  const dependencies = resolveDependencyFacts({
    environment: buildScopedBindingEnvironment({
      analysis,
      importMap: resolvedImports.importMap,
      symbolLookup,
    }),
    analysis,
    symbolLookup,
  }).map((dependency) =>
    createRelation({
      source: dependency.sourceSymbolId,
      target: dependency.targetSymbolId,
      type: dependency.relationType,
    }),
  )
  return [...adapterRelations, ...dependencies]
}

describe('PhpLanguageAdapter', () => {
  it('reports supported languages', () => {
    expect(adapter.languages()).toEqual(['php'])
  })

  it('keeps use aliases as local bindings rather than public exports', () => {
    const session = new InMemoryIndexSession()
    const facts = baseAdapter.analyzeFile(
      'src/Service.php',
      '<?php\nnamespace App;\nuse Vendor\\Package\\Canonical as Alias;\nclass Service {}\n',
      { session, workspaceName: 'workspace' },
    ).referenceFacts

    expect(baseAdapter.capabilities()).toMatchObject({
      publicBindings: false,
      localBindings: true,
      hierarchy: true,
    })
    expect(facts?.localBindings.map((item) => item.localName)).toContain('Alias')
    expect(facts?.publicBindings).toEqual([])
    expect(facts?.hierarchy).toEqual([])
  })

  it('owner-qualifies methods and emits local hierarchy evidence', () => {
    const session = new InMemoryIndexSession()
    const facts = baseAdapter.analyzeFile(
      'src/Service.php',
      `<?php
namespace App;
interface Persistable {
  public function save(): void;
}
class BaseService {
  public function save(): void {}
}
class ChildService extends BaseService implements Persistable {
  public function save(): void {}
}
`,
      { session, workspaceName: 'workspace' },
    ).referenceFacts!

    const saves = facts.declarations
      .map((declaration) => parseLogicalSymbol(declaration.logicalId ?? ''))
      .filter((logical) => logical?.name === 'save')
    expect(saves.length).toBeGreaterThanOrEqual(2)
    expect(new Set(saves.map((logical) => logical?.ownerId)).size).toBe(saves.length)
    expect(facts.hierarchy.map((fact) => fact.kind)).toEqual(['extends', 'implements'])
    expect(facts.steps.map((step) => step.kind)).toEqual(['extends:0', 'implements:0'])
  })

  it('retains static and constructor forms and simple trait composition', () => {
    const facts = baseAdapter.analyzeFile(
      'src/Forms.php',
      `<?php
namespace App;
trait Saves {
  public function save(): void {}
}
class Service {
  use Saves;
  public function __construct() {}
  public static function create(): void {}
}
`,
      { session: new InMemoryIndexSession(), workspaceName: 'workspace' },
    ).referenceFacts!

    const forms = facts.declarations
      .map((declaration) => parseLogicalSymbol(declaration.logicalId ?? ''))
      .filter((logical) => logical?.ownerId !== undefined)
      .map((logical) => [logical?.name, logical?.memberSemantics])
    expect(forms).toEqual(
      expect.arrayContaining([
        ['save', { kind: 'method', dispatch: 'instance' }],
        ['__construct', { kind: 'constructor' }],
        ['create', { kind: 'method', dispatch: 'static' }],
      ]),
    )
    expect(facts.hierarchy).toEqual([expect.objectContaining({ kind: 'trait', precedence: 0 })])
    expect(facts.steps).toEqual([expect.objectContaining({ kind: 'trait:0' })])
  })

  it('does not guess trait precedence when adaptation syntax is present', () => {
    const facts = baseAdapter.analyzeFile(
      'src/Traits.php',
      `<?php
trait FirstTrait { public function save(): void {} }
trait SecondTrait { public function save(): void {} }
class Service {
  use FirstTrait, SecondTrait { FirstTrait::save insteadof SecondTrait; }
}
`,
      { session: new InMemoryIndexSession(), workspaceName: 'workspace' },
    ).referenceFacts!

    expect(facts.hierarchy.filter((fact) => fact.kind === 'trait')).toEqual([])
    expect(facts.steps.filter((step) => step.kind.startsWith('trait:'))).toEqual([])
  })

  it('owner-qualifies a compact same-line class method', () => {
    const facts = baseAdapter.analyzeFile(
      'src/Compact.php',
      '<?php class Service { public function run(): void {} }',
      { session: new InMemoryIndexSession(), workspaceName: 'workspace' },
    ).referenceFacts!
    const run = facts.declarations
      .map((declaration) => parseLogicalSymbol(declaration.logicalId ?? ''))
      .find((logical) => logical?.name === 'run')

    expect(run?.ownerId).toBeDefined()
  })

  describe('extractSymbols', () => {
    it('extracts function definitions', () => {
      const code = '<?php\nfunction greet(string $name): string { return $name; }'
      const symbols = adapter.extractSymbols('main.php', code)
      expect(
        symbols.some((s: SymbolNode) => s.name === 'greet' && s.kind === SymbolKind.Function),
      ).toBe(true)
    })

    it('extracts parser-authoritative construct and declared-name ranges', () => {
      const code = `<?php
class UserService {
  public function execute(): void {}
}`
      const symbol = adapter
        .extractSymbols('main.php', code)
        .find((candidate) => candidate.name === 'UserService')!
      const construct = sliceRange(code, {
        startLine: symbol.line,
        startColumn: symbol.column,
        endLine: symbol.endLine,
        endColumn: symbol.endColumn,
      })

      expect(construct).toBe(`class UserService {
  public function execute(): void {}
}`)
      expect(sliceRange(code, symbol.selectionRange)).toBe('UserService')
      expect(symbol.id).toBe('main.php:class:UserService:2:0')
    })

    it('extracts class declarations', () => {
      const code = '<?php\nclass User {}'
      const symbols = adapter.extractSymbols('main.php', code)
      expect(
        symbols.some((s: SymbolNode) => s.name === 'User' && s.kind === SymbolKind.Class),
      ).toBe(true)
    })

    it('extracts methods inside classes', () => {
      const code =
        '<?php\nclass User {\n  public function login(): void {}\n  public function logout(): void {}\n}'
      const symbols = adapter.extractSymbols('main.php', code)
      const methods = symbols.filter((s: SymbolNode) => s.kind === SymbolKind.Method)
      expect(methods).toHaveLength(2)
    })

    it('extracts interface declarations', () => {
      const code = '<?php\ninterface Repo { public function find(): void; }'
      const symbols = adapter.extractSymbols('main.php', code)
      expect(
        symbols.some((s: SymbolNode) => s.name === 'Repo' && s.kind === SymbolKind.Interface),
      ).toBe(true)
    })

    it('extracts enum declarations', () => {
      const code = '<?php\nenum Status { case Active; }'
      const symbols = adapter.extractSymbols('main.php', code)
      expect(
        symbols.some((s: SymbolNode) => s.name === 'Status' && s.kind === SymbolKind.Enum),
      ).toBe(true)
    })

    it('extracts trait declarations as type', () => {
      const code = '<?php\ntrait Loggable {}'
      const symbols = adapter.extractSymbols('main.php', code)
      expect(
        symbols.some((s: SymbolNode) => s.name === 'Loggable' && s.kind === SymbolKind.Type),
      ).toBe(true)
    })

    it('extracts const declarations as variable', () => {
      const code = '<?php\nconst MAX = 10;'
      const symbols = adapter.extractSymbols('main.php', code)
      expect(
        symbols.some((s: SymbolNode) => s.name === 'MAX' && s.kind === SymbolKind.Variable),
      ).toBe(true)
    })

    it('extracts methods from interfaces', () => {
      const code =
        '<?php\ninterface Repo {\n  public function find(): void;\n  public function save(): void;\n}'
      const symbols = adapter.extractSymbols('main.php', code)
      const methods = symbols.filter((s: SymbolNode) => s.kind === SymbolKind.Method)
      expect(methods).toHaveLength(2)
    })
  })

  describe('extractRelations', () => {
    it('creates DEFINES relations for all symbols', () => {
      const code = '<?php\nfunction foo() {}\nfunction bar() {}'
      const symbols = adapter.extractSymbols('main.php', code)
      const relations = adapter.extractRelations('main.php', code, symbols, new Map())
      const defines = relations.filter((r: Relation) => r.type === RelationType.Defines)
      expect(defines).toHaveLength(symbols.length)
    })

    it('creates EXTENDS, IMPLEMENTS, and OVERRIDES for local declarations', () => {
      const code = `<?php
interface Persistable {
  public function save(): void;
}

class BaseService {
  public function save(): void {}
}

class UserService extends BaseService implements Persistable {
  public function save(): void {}
}`
      const symbols = adapter.extractSymbols('main.php', code)
      const relations = adapter.extractRelations('main.php', code, symbols, new Map())
      expect(relations.some((relation: Relation) => relation.type === RelationType.Extends)).toBe(
        true,
      )
      expect(
        relations.some((relation: Relation) => relation.type === RelationType.Implements),
      ).toBe(true)
      expect(relations.some((relation: Relation) => relation.type === RelationType.Overrides)).toBe(
        true,
      )
    })

    it('uses injected filePaths for existence checks in dynamic loaders', () => {
      const code = '<?php $this->loadModel("User");'
      const filePath = 'app/controllers/users_controller.php'
      const targetPath = 'app/models/user.php'
      const filePaths = new Set([targetPath])

      const relations = adapter.extractRelations(filePath, code, [], new Map(), filePaths)

      const imports = relations.filter((r: Relation) => r.type === RelationType.Imports)
      expect(imports).toHaveLength(1)
      expect(imports[0]?.target).toBe(targetPath)
    })

    it('creates EXTENDS for imported types', () => {
      const code = `<?php
use App\\BaseService;

class UserService extends BaseService {}`
      const symbols = adapter.extractSymbols('main.php', code)
      const relations = adapter.extractRelations(
        'main.php',
        code,
        symbols,
        new Map([['BaseService', 'src/BaseService.php:class:BaseService:1:0']]),
      )
      const extendsRelation = relations.find(
        (relation: Relation) => relation.type === RelationType.Extends,
      )
      expect(extendsRelation?.target).toBe('src/BaseService.php:class:BaseService:1:0')
    })
  })

  describe('shared fact extraction', () => {
    it('emits require, use alias, construction, type, and framework facts', () => {
      const code = `<?php
use App\\Service as Svc;
require_once 'literal.php';
class ArticlesController {
  var $uses = array('Article');
  private Svc $svc;
  public function save(Svc $svc): Svc {
    $created = new Svc();
    $this->Article->save();
    return $created;
  }
}`
      const symbols = adapter.extractSymbols('Controller.php', code)
      const imports = adapter.extractImportedNames('Controller.php', code)
      const bindingFacts = adapter.extractBindingFacts('Controller.php', code, symbols, imports)
      const callFacts = adapter.extractCallFacts('Controller.php', code, symbols)

      expect(
        imports.some((item: ImportDeclaration) => item.kind === ImportDeclarationKind.Require),
      ).toBe(true)
      expect(
        bindingFacts.some(
          (fact: BindingFact) =>
            fact.sourceKind === BindingSourceKind.ImportedType && fact.name === 'Svc',
        ),
      ).toBe(true)
      expect(
        bindingFacts.some(
          (fact: BindingFact) =>
            fact.sourceKind === BindingSourceKind.FrameworkManaged && fact.targetName === 'Article',
        ),
      ).toBe(true)
      expect(
        callFacts.some(
          (fact: CallFact) => fact.form === CallForm.Constructor && fact.name === 'Svc',
        ),
      ).toBe(true)
      expect(
        callFacts.some(
          (fact: CallFact) =>
            fact.form === CallForm.Member &&
            fact.receiverName === 'Article' &&
            fact.name === 'save',
        ),
      ).toBe(true)
    })
  })

  describe('enclosing this, promoted properties, and same-namespace calls', () => {
    const widgetBody = `class Widget extends BaseWidget {
    function _helper($x) { }
    private function build($x) { }

    function first()  { return $this->_helper(1); }
    function second() { return $this->_helper(2); }
    function third()  { return $this->build(3); }
    function fourth() { return $this->missing(4); }
    function fifth()  { return $this->inherited(5); }
}`

    const registerAnalyzed = (
      session: InMemoryIndexSession,
      filePath: string,
      content: string,
      category?: 'source' | 'test',
    ): FileAnalysis => {
      const workspace = filePath.includes(':') ? filePath.slice(0, filePath.indexOf(':')) : 'ws'
      session.registerFile({
        filePath,
        projectRelativePath: filePath.includes(':')
          ? filePath.slice(filePath.indexOf(':') + 1)
          : filePath,
        language: 'php',
        contentHash: 'abc',
        workspace,
        ...(category === undefined ? {} : { category }),
      })
      return session.registerAnalysis({
        filePath,
        analysis: baseAdapter.analyzeFile(filePath, content, {
          session,
          workspaceName: workspace,
        }),
      })
    }

    const emptyResolvedImports = (): {
      importMap: Map<string, string>
      fileImports: string[]
      steps: []
      diagnostics: []
    } => ({
      importMap: new Map<string, string>(),
      fileImports: [],
      steps: [],
      diagnostics: [],
    })

    const resolveCalls = (analysis: FileAnalysis, session: InMemoryIndexSession): Relation[] => {
      const symbolLookup = {
        findByName: (name: string, prefix?: string) => session.findSymbolsByName(name, prefix),
        findByFile: (path: string) => session.findSymbolsByFile(path),
        findById: (id: string) => session.findSymbolById(id),
      }
      const environment = buildScopedBindingEnvironment({
        analysis,
        importMap: new Map(),
        symbolLookup,
      })
      return resolveDependencyFacts({ environment, analysis, symbolLookup }).map((dependency) =>
        createRelation({
          source: dependency.sourceSymbolId,
          target: dependency.targetSymbolId,
          type: dependency.relationType,
        }),
      )
    }

    const assertWidgetThisCalls = (filePath: string, content: string): void => {
      const session = new InMemoryIndexSession()
      const analysis = registerAnalyzed(session, filePath, content)
      const relations = resolveCalls(analysis, session)
      const byName = (name: string): SymbolNode =>
        analysis.symbols.find((symbol) => symbol.name === name)!
      const calls = relations.filter((relation) => relation.type === RelationType.Calls)
      expect(
        calls.filter(
          (relation) =>
            relation.source === byName('first').id && relation.target === byName('_helper').id,
        ),
      ).toHaveLength(1)
      expect(
        calls.filter(
          (relation) =>
            relation.source === byName('second').id && relation.target === byName('_helper').id,
        ),
      ).toHaveLength(1)
      expect(
        calls.filter(
          (relation) =>
            relation.source === byName('third').id && relation.target === byName('build').id,
        ),
      ).toHaveLength(1)
      expect(calls.some((relation) => relation.source === byName('fourth').id)).toBe(false)
      expect(analysis.symbols.some((symbol) => symbol.name === 'missing')).toBe(false)
    }

    it('resolves enclosing $this calls without a namespace', () => {
      assertWidgetThisCalls('ws:src/Widget.php', `<?php\n${widgetBody}\n`)
    })

    it('resolves enclosing $this calls inside a declared namespace', () => {
      assertWidgetThisCalls('ws:src/Widget.php', `<?php\nnamespace App\\Demo;\n${widgetBody}\n`)
    })

    it('does not invent an inherited $this member on the enclosing class', () => {
      const content = `<?php
class BaseWidget {
  function inherited($x) { }
}
${widgetBody}
`
      const session = new InMemoryIndexSession()
      const analysis = registerAnalyzed(session, 'ws:src/Widget.php', content)
      const relations = resolveCalls(analysis, session)
      const widget = analysis.symbols.find(
        (symbol) => symbol.name === 'Widget' && symbol.kind === SymbolKind.Class,
      )!
      const fifth = analysis.symbols.find((symbol) => symbol.name === 'fifth')!
      expect(
        relations.some(
          (relation) => relation.type === RelationType.Calls && relation.source === fifth.id,
        ),
      ).toBe(false)
      expect(
        analysis.symbols.some(
          (symbol) => symbol.name === 'inherited' && symbol.parentId === widget.id,
        ),
      ).toBe(false)
    })

    it('types $this->repo->find() from a promoted constructor property', () => {
      const content = `<?php
class Repo {
  function find() { }
}
class Widget {
  function __construct(private Repo $repo) { }
  function useRepo() { return $this->repo->find(); }
}
`
      const session = new InMemoryIndexSession()
      const analysis = registerAnalyzed(session, 'ws:src/Widget.php', content)
      const relations = resolveCalls(analysis, session)
      const useRepo = analysis.symbols.find((symbol) => symbol.name === 'useRepo')!
      const find = analysis.symbols.find((symbol) => symbol.name === 'find')!
      const repoBinding = analysis.bindingFacts.find(
        (fact) => fact.sourceKind === BindingSourceKind.Property && fact.name === 'repo',
      )
      expect(repoBinding).toBeDefined()
      expect(repoBinding?.targetSymbolId).toBeUndefined()
      expect(
        relations.some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === useRepo.id &&
            relation.target === find.id,
        ),
      ).toBe(true)
    })

    it('emits no promoted binding when the type is missing, primitive, or a union', () => {
      const cases = [
        `function __construct(private $repo) { }`,
        `function __construct(private int $repo) { }`,
        `function __construct(private Repo|Other $repo) { }`,
        `function __construct(private Repo&Other $repo) { }`,
        `function __construct(private ?Repo $repo) { }`,
        `function __construct(private Repo|null $repo) { }`,
      ]
      for (const ctor of cases) {
        const content = `<?php
class Widget {
  ${ctor}
  function useRepo() { return $this->repo->find(); }
}
`
        const session = new InMemoryIndexSession()
        const analysis = registerAnalyzed(session, 'ws:src/Widget.php', content)
        expect(
          analysis.bindingFacts.some(
            (fact) => fact.sourceKind === BindingSourceKind.Property && fact.name === 'repo',
          ),
        ).toBe(false)
        const relations = resolveCalls(analysis, session)
        const useRepo = analysis.symbols.find((symbol) => symbol.name === 'useRepo')!
        expect(
          relations.some(
            (relation) => relation.type === RelationType.Calls && relation.source === useRepo.id,
          ),
        ).toBe(false)
      }
    })

    it('resolves unqualified same-namespace calls without use', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/Helper.php',
        `<?php
namespace App\\Demo;
class Helper {
  function run() { }
}
function helper() { }
`,
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php
namespace App\\Demo;
class Caller {
  function go() {
    Helper::run();
    new Helper();
    helper();
  }
}
`,
      )
      const relations = baseAdapter.buildRelations(caller, {
        session,
        resolvedImports: {
          importMap: new Map(),
          fileImports: [],
          steps: [],
          diagnostics: [],
        },
      })
      const go = caller.symbols.find((symbol) => symbol.name === 'go')!
      const helperClass = session
        .findSymbolsByFile('ws:src/Helper.php')
        .find((symbol) => symbol.name === 'Helper' && symbol.kind === SymbolKind.Class)!
      const run = session
        .findSymbolsByFile('ws:src/Helper.php')
        .find((symbol) => symbol.name === 'run')!
      const helperFn = session
        .findSymbolsByFile('ws:src/Helper.php')
        .find((symbol) => symbol.name === 'helper' && symbol.kind === SymbolKind.Function)!
      expect(
        relations.some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === go.id &&
            relation.target === run.id,
        ),
      ).toBe(true)
      expect(
        relations.some(
          (relation) =>
            relation.type === RelationType.Constructs &&
            relation.source === go.id &&
            relation.target === helperClass.id,
        ),
      ).toBe(true)
      expect(
        relations.some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === go.id &&
            relation.target === helperFn.id,
        ),
      ).toBe(true)
    })

    it('leaves ambiguous, foreign, and imported short names unresolved by namespace index', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/HelperA.php',
        `<?php\nnamespace App\\Demo;\nclass Helper { function run() {} }\n`,
      )
      registerAnalyzed(
        session,
        'ws:src/HelperB.php',
        `<?php\nnamespace App\\Demo;\nclass Helper { function run() {} }\n`,
      )
      const ambiguous = registerAnalyzed(
        session,
        'ws:src/Ambiguous.php',
        `<?php\nnamespace App\\Demo;\nclass C { function go() { Helper::run(); } }\n`,
      )
      const foreign = registerAnalyzed(
        session,
        'ws:src/Other.php',
        `<?php\nnamespace App\\Other;\nclass C { function go() { Helper::run(); } }\n`,
      )
      const importedTarget = registerAnalyzed(
        session,
        'ws:src/ImportedHelper.php',
        `<?php\nnamespace Other\\Ns;\nclass Helper { function run() {} }\n`,
      )
      const withUse = registerAnalyzed(
        session,
        'ws:src/WithUse.php',
        `<?php\nnamespace App\\Demo;\nuse Other\\Ns\\Helper;\nclass C { function go() { Helper::run(); } }\n`,
      )

      const emptyImports = {
        importMap: new Map<string, string>(),
        fileImports: [] as string[],
        steps: [],
        diagnostics: [],
      }
      expect(
        baseAdapter
          .buildRelations(ambiguous, { session, resolvedImports: emptyImports })
          .some((relation) => relation.type === RelationType.Calls),
      ).toBe(false)
      expect(
        baseAdapter
          .buildRelations(foreign, { session, resolvedImports: emptyImports })
          .some((relation) => relation.type === RelationType.Calls),
      ).toBe(false)

      const importedHelper = importedTarget.symbols.find(
        (symbol) => symbol.name === 'Helper' && symbol.kind === SymbolKind.Class,
      )!
      const importedRun = importedTarget.symbols.find((symbol) => symbol.name === 'run')!
      const useRelations = baseAdapter.buildRelations(withUse, {
        session,
        resolvedImports: {
          importMap: new Map([['Helper', importedHelper.id]]),
          fileImports: [importedTarget.filePath],
          steps: [],
          diagnostics: [],
        },
      })
      const go = withUse.symbols.find((symbol) => symbol.name === 'go')!
      const symbolLookup = {
        findByName: (name: string, prefix?: string) => session.findSymbolsByName(name, prefix),
        findByFile: (path: string) => session.findSymbolsByFile(path),
        findById: (id: string) => session.findSymbolById(id),
      }
      const dependencyRelations = resolveDependencyFacts({
        environment: buildScopedBindingEnvironment({
          analysis: withUse,
          importMap: new Map([['Helper', importedHelper.id]]),
          symbolLookup,
        }),
        analysis: withUse,
        symbolLookup,
      }).map((dependency) =>
        createRelation({
          source: dependency.sourceSymbolId,
          target: dependency.targetSymbolId,
          type: dependency.relationType,
        }),
      )
      const all = [...useRelations, ...dependencyRelations]
      expect(
        all.some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === go.id &&
            relation.target === importedRun.id,
        ),
      ).toBe(true)
      expect(
        useRelations.filter(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.metadata?.['reason'] === 'php-same-namespace',
        ),
      ).toHaveLength(0)
    })

    it('keeps a use import when the same short name is unique in the caller namespace', () => {
      const session = new InMemoryIndexSession()
      const local = registerAnalyzed(
        session,
        'ws:src/LocalHelper.php',
        `<?php\nnamespace App\\Demo;\nclass Helper { function run() {} }\n`,
      )
      const imported = registerAnalyzed(
        session,
        'ws:src/ImportedHelper.php',
        `<?php\nnamespace Other\\Ns;\nclass Helper { function run() {} }\n`,
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php\nnamespace App\\Demo;\nuse Other\\Ns\\Helper;\nclass C { function go() { Helper::run(); } }\n`,
      )
      const importedHelper = imported.symbols.find(
        (symbol) => symbol.name === 'Helper' && symbol.kind === SymbolKind.Class,
      )!
      const importedRun = imported.symbols.find((symbol) => symbol.name === 'run')!
      const localRun = local.symbols.find((symbol) => symbol.name === 'run')!
      const relations = baseAdapter.buildRelations(caller, {
        session,
        resolvedImports: {
          importMap: new Map([['Helper', importedHelper.id]]),
          fileImports: [imported.filePath],
          steps: [],
          diagnostics: [],
        },
      })
      const go = caller.symbols.find((symbol) => symbol.name === 'go')!
      const symbolLookup = {
        findByName: (name: string, prefix?: string) => session.findSymbolsByName(name, prefix),
        findByFile: (path: string) => session.findSymbolsByFile(path),
        findById: (id: string) => session.findSymbolById(id),
      }
      const dependencyRelations = resolveDependencyFacts({
        environment: buildScopedBindingEnvironment({
          analysis: caller,
          importMap: new Map([['Helper', importedHelper.id]]),
          symbolLookup,
        }),
        analysis: caller,
        symbolLookup,
      }).map((dependency) =>
        createRelation({
          source: dependency.sourceSymbolId,
          target: dependency.targetSymbolId,
          type: dependency.relationType,
        }),
      )
      const all = [...relations, ...dependencyRelations]
      expect(
        all.some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === go.id &&
            relation.target === importedRun.id,
        ),
      ).toBe(true)
      expect(all.some((relation) => relation.target === localRun.id)).toBe(false)
      expect(
        relations.some((relation) => relation.metadata?.['reason'] === 'php-same-namespace'),
      ).toBe(false)
    })

    it('does not resolve qualified names through the caller namespace tail', () => {
      const session = new InMemoryIndexSession()
      const helper = registerAnalyzed(
        session,
        'ws:src/Helper.php',
        `<?php\nnamespace App\\Demo;\nclass Helper { function run() {} }\nfunction helper() {}\n`,
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php
namespace App\\Demo;
class Caller {
  function go() {
    \\Other\\Ns\\Helper::run();
    Other\\Helper::run();
    new \\Other\\Ns\\Helper();
    \\helper();
  }
}
`,
      )
      const relations = baseAdapter.buildRelations(caller, {
        session,
        resolvedImports: emptyResolvedImports(),
      })
      const helperIds = new Set(helper.symbols.map((symbol) => symbol.id))
      expect(
        relations.some(
          (relation) =>
            relation.metadata?.['reason'] === 'php-same-namespace' &&
            helperIds.has(relation.target),
        ),
      ).toBe(false)
    })

    it('does not match the same namespace in another workspace', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws-a:src/Helper.php',
        `<?php\nnamespace App\\Demo;\nclass Helper { function run() {} }\n`,
      )
      const caller = registerAnalyzed(
        session,
        'ws-b:src/Caller.php',
        `<?php\nnamespace App\\Demo;\nclass C { function go() { Helper::run(); } }\n`,
      )
      expect(
        baseAdapter
          .buildRelations(caller, { session, resolvedImports: emptyResolvedImports() })
          .some((relation) => relation.type === RelationType.Calls),
      ).toBe(false)
    })

    it('does not emit CALLS when the only same-named member is a class constant', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/Helper.php',
        `<?php\nnamespace App\\Demo;\nclass Helper { const run = 1; }\n`,
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php\nnamespace App\\Demo;\nclass C { function go() { Helper::run(); } }\n`,
      )
      expect(
        baseAdapter
          .buildRelations(caller, { session, resolvedImports: emptyResolvedImports() })
          .some((relation) => relation.type === RelationType.Calls),
      ).toBe(false)
    })

    it('emits a promoted property binding and no edge when the type is not unique', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(session, 'ws:src/RepoB.php', `<?php\nclass Repo { function find() {} }\n`)
      const analysis = registerAnalyzed(
        session,
        'ws:src/Widget.php',
        `<?php
class Repo { function find() {} }
class Widget {
  function __construct(private Repo $repo) {}
  function useRepo() { return $this->repo->find(); }
}
`,
      )
      const repoBinding = analysis.bindingFacts.find(
        (fact) => fact.sourceKind === BindingSourceKind.Property && fact.name === 'repo',
      )
      expect(repoBinding).toBeDefined()
      expect(repoBinding?.targetSymbolId).toBeUndefined()
      const useRepo = analysis.symbols.find((symbol) => symbol.name === 'useRepo')!
      expect(
        resolveCalls(analysis, session).some(
          (relation) => relation.type === RelationType.Calls && relation.source === useRepo.id,
        ),
      ).toBe(false)
    })

    it('types a promoted property from a unique class in another file', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(session, 'ws:src/Repo.php', `<?php\nclass Repo { function find() {} }\n`)
      const analysis = registerAnalyzed(
        session,
        'ws:src/Widget.php',
        `<?php
class Widget {
  function __construct(private Repo $repo) {}
  function useRepo() { return $this->repo->find(); }
}
`,
      )
      const useRepo = analysis.symbols.find((symbol) => symbol.name === 'useRepo')!
      const find = session
        .findSymbolsByFile('ws:src/Repo.php')
        .find((symbol) => symbol.name === 'find')!
      const repoBinding = analysis.bindingFacts.find(
        (fact) => fact.sourceKind === BindingSourceKind.Property && fact.name === 'repo',
      )
      expect(repoBinding).toBeDefined()
      expect(repoBinding?.targetSymbolId).toBeUndefined()
      expect(
        resolveCalls(analysis, session).some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === useRepo.id &&
            relation.target === find.id,
        ),
      ).toBe(true)
    })

    it('binds this on a trait and an enum and not on an interface', () => {
      const traitSession = new InMemoryIndexSession()
      const traitAnalysis = registerAnalyzed(
        traitSession,
        'ws:src/Widget.php',
        `<?php
trait Widget {
  function _helper() {}
  function first() { return $this->_helper(); }
}
`,
      )
      const enumSession = new InMemoryIndexSession()
      const enumAnalysis = registerAnalyzed(
        enumSession,
        'ws:src/Widget.php',
        `<?php
enum Widget {
  case A;
  function _helper() {}
  function first() { return $this->_helper(); }
}
`,
      )
      for (const [analysis, session] of [
        [traitAnalysis, traitSession],
        [enumAnalysis, enumSession],
      ] as const) {
        const first = analysis.symbols.find((symbol) => symbol.name === 'first')!
        const helper = analysis.symbols.find((symbol) => symbol.name === '_helper')!
        expect(
          resolveCalls(analysis, session).some(
            (relation) =>
              relation.type === RelationType.Calls &&
              relation.source === first.id &&
              relation.target === helper.id,
          ),
        ).toBe(true)
      }
      const interfaceAnalysis = registerAnalyzed(
        new InMemoryIndexSession(),
        'ws:src/Widget.php',
        `<?php\ninterface Widget { function first(); }\n`,
      )
      expect(
        interfaceAnalysis.bindingFacts.some(
          (fact) => fact.sourceKind === BindingSourceKind.Receiver && fact.name === 'this',
        ),
      ).toBe(false)
    })

    it('does not call a property or a same-name method and property through this', () => {
      const propertySession = new InMemoryIndexSession()
      const propertyOnly = registerAnalyzed(
        propertySession,
        'ws:src/Widget.php',
        `<?php
class Widget {
  public $label;
  function read() { return $this->label(); }
}
`,
      )
      const read = propertyOnly.symbols.find((symbol) => symbol.name === 'read')!
      expect(
        resolveCalls(propertyOnly, propertySession).some(
          (relation) => relation.type === RelationType.Calls && relation.source === read.id,
        ),
      ).toBe(false)

      const homonymSession = new InMemoryIndexSession()
      const homonym = registerAnalyzed(
        homonymSession,
        'ws:src/Widget.php',
        `<?php
class Widget {
  public $run;
  function run() {}
  function go() { return $this->run(); }
}
`,
      )
      const go = homonym.symbols.find((symbol) => symbol.name === 'go')!
      expect(
        resolveCalls(homonym, homonymSession).some(
          (relation) => relation.type === RelationType.Calls && relation.source === go.id,
        ),
      ).toBe(false)
    })

    it('does not call a same-namespace method that shares its name with a constant', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/Helper.php',
        `<?php\nnamespace App\\Demo;\nclass Helper { const run = 1; function run() {} }\n`,
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php\nnamespace App\\Demo;\nclass C { function go() { Helper::run(); } }\n`,
      )
      expect(
        baseAdapter
          .buildRelations(caller, { session, resolvedImports: emptyResolvedImports() })
          .some((relation) => relation.type === RelationType.Calls),
      ).toBe(false)
    })

    it('records phpQualifiedName on qualified call facts only', () => {
      const session = new InMemoryIndexSession()
      const analysis = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php
namespace App\\Demo;
class Caller {
  function go() {
    \\Other\\Ns\\Helper::run();
    new \\Other\\Ns\\Helper();
    \\helper();
    Helper::run();
  }
}
`,
      )
      const qualified = analysis.callFacts.filter(
        (fact) => fact.metadata?.['phpQualifiedName'] === true,
      )
      expect(qualified).toHaveLength(3)
      expect(
        qualified.some(
          (fact) =>
            fact.form === CallForm.Static && fact.receiverName === 'Helper' && fact.name === 'run',
        ),
      ).toBe(true)
      expect(
        qualified.some((fact) => fact.form === CallForm.Constructor && fact.name === 'Helper'),
      ).toBe(true)
      expect(qualified.some((fact) => fact.form === CallForm.Free && fact.name === 'helper')).toBe(
        true,
      )
      expect(
        analysis.callFacts.some(
          (fact) =>
            fact.form === CallForm.Static &&
            fact.receiverName === 'Helper' &&
            fact.name === 'run' &&
            fact.metadata?.['phpQualifiedName'] !== true,
        ),
      ).toBe(true)
    })

    it('does not resolve a same-namespace name declared only in a test file', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:tests/Helper.php',
        `<?php\nnamespace App\\Demo;\nclass Helper { function run() {} }\n`,
        'test',
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php\nnamespace App\\Demo;\nclass C { function go() { Helper::run(); } }\n`,
      )
      expect(
        baseAdapter
          .buildRelations(caller, { session, resolvedImports: emptyResolvedImports() })
          .some((relation) => relation.type === RelationType.Calls),
      ).toBe(false)
    })

    it('keeps a promoted call when a function and another workspace share the type name', () => {
      const session = new InMemoryIndexSession()
      const repo = registerAnalyzed(
        session,
        'ws:src/Repo.php',
        `<?php\nclass Repo { function find() {} }\n`,
      )
      registerAnalyzed(session, 'ws:src/repo-fn.php', `<?php\nfunction Repo() {}\n`)
      registerAnalyzed(session, 'ws-b:src/Repo.php', `<?php\nclass Repo { function find() {} }\n`)
      const analysis = registerAnalyzed(
        session,
        'ws:src/Widget.php',
        `<?php
class Widget {
  function __construct(private Repo $repo) {}
  function useRepo() { return $this->repo->find(); }
}
`,
      )
      const useRepo = analysis.symbols.find((symbol) => symbol.name === 'useRepo')!
      const find = repo.symbols.find((symbol) => symbol.name === 'find')!
      const repoBinding = analysis.bindingFacts.find(
        (fact) => fact.sourceKind === BindingSourceKind.Property && fact.name === 'repo',
      )
      expect(repoBinding).toBeDefined()
      expect(repoBinding?.targetSymbolId).toBeUndefined()
      expect(
        resolveCalls(analysis, session).some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === useRepo.id &&
            relation.target === find.id,
        ),
      ).toBe(true)
    })

    it('does not call this when the only member is a class constant or an enum case', () => {
      const constantSession = new InMemoryIndexSession()
      const constantClass = registerAnalyzed(
        constantSession,
        'ws:src/Widget.php',
        `<?php
class Widget {
  const run = 1;
  function go() { return $this->run(); }
}
`,
      )
      const enumSession = new InMemoryIndexSession()
      const enumType = registerAnalyzed(
        enumSession,
        'ws:src/Widget.php',
        `<?php
enum Widget {
  case A;
  function go() { return $this->A(); }
}
`,
      )
      for (const [analysis, session] of [
        [constantClass, constantSession],
        [enumType, enumSession],
      ] as const) {
        const go = analysis.symbols.find((symbol) => symbol.name === 'go')!
        expect(
          resolveCalls(analysis, session).some(
            (relation) => relation.type === RelationType.Calls && relation.source === go.id,
          ),
        ).toBe(false)
      }
    })

    it('does not emit a same-namespace call when a property shares the method name', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/Helper.php',
        `<?php\nnamespace App\\Demo;\nclass Helper { public $run; function run() {} }\n`,
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php\nnamespace App\\Demo;\nclass C { function go() { Helper::run(); } }\n`,
      )
      expect(
        baseAdapter
          .buildRelations(caller, { session, resolvedImports: emptyResolvedImports() })
          .some((relation) => relation.type === RelationType.Calls),
      ).toBe(false)
    })

    it('keeps one file-global edge for a namespaced same-file call', () => {
      const session = new InMemoryIndexSession()
      const analysis = registerAnalyzed(
        session,
        'ws:src/Helper.php',
        `<?php
namespace App\\Demo;
class Helper {
  function run() {}
  function go() { Helper::run(); }
}
`,
      )
      const go = analysis.symbols.find((symbol) => symbol.name === 'go')!
      const run = analysis.symbols.find((symbol) => symbol.name === 'run')!
      const calls = resolveCalls(analysis, session).filter(
        (relation) =>
          relation.type === RelationType.Calls &&
          relation.source === go.id &&
          relation.target === run.id,
      )
      expect(calls).toHaveLength(1)
      const relations = baseAdapter.buildRelations(analysis, {
        session,
        resolvedImports: emptyResolvedImports(),
      })
      expect(
        relations.some((relation) => relation.metadata?.['reason'] === 'php-same-namespace'),
      ).toBe(false)
    })

    it('keeps a promoted call when members share the type name', () => {
      const session = new InMemoryIndexSession()
      const repo = registerAnalyzed(
        session,
        'ws:src/Repo.php',
        `<?php\nclass Repo { function find() {} }\n`,
      )
      registerAnalyzed(
        session,
        'ws:src/Other.php',
        `<?php
class Other {
  public $Repo;
  const Repo = 1;
  function Repo() {}
}
`,
      )
      const analysis = registerAnalyzed(
        session,
        'ws:src/Widget.php',
        `<?php
class Widget {
  function __construct(private Repo $repo) {}
  function useRepo() { return $this->repo->find(); }
}
`,
      )
      const useRepo = analysis.symbols.find((symbol) => symbol.name === 'useRepo')!
      const find = repo.symbols.find((symbol) => symbol.name === 'find')!
      const repoBinding = analysis.bindingFacts.find(
        (fact) => fact.sourceKind === BindingSourceKind.Property && fact.name === 'repo',
      )
      expect(repoBinding).toBeDefined()
      expect(repoBinding?.targetSymbolId).toBeUndefined()
      expect(
        resolveCalls(analysis, session).some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === useRepo.id &&
            relation.target === find.id,
        ),
      ).toBe(true)
    })

    it('suppresses a promoted call for a second interface, trait, or enum', () => {
      const cases = [
        `<?php\ninterface Repo { function find(); }\n`,
        `<?php\ntrait Repo { function find() {} }\n`,
        `<?php\nenum Repo { case A; function find() {} }\n`,
      ]
      for (const extra of cases) {
        const session = new InMemoryIndexSession()
        registerAnalyzed(session, 'ws:src/Repo.php', `<?php\nclass Repo { function find() {} }\n`)
        registerAnalyzed(session, 'ws:src/Extra.php', extra)
        const analysis = registerAnalyzed(
          session,
          'ws:src/Widget.php',
          `<?php
class Widget {
  function __construct(private Repo $repo) {}
  function useRepo() { return $this->repo->find(); }
}
`,
        )
        const binding = analysis.bindingFacts.find(
          (fact) => fact.sourceKind === BindingSourceKind.Property && fact.name === 'repo',
        )
        expect(binding).toBeDefined()
        expect(binding?.targetSymbolId).toBeUndefined()
        const useRepo = analysis.symbols.find((symbol) => symbol.name === 'useRepo')!
        expect(
          resolveCalls(analysis, session).some(
            (relation) => relation.type === RelationType.Calls && relation.source === useRepo.id,
          ),
        ).toBe(false)
      }
    })

    it('resolves a class and a function that share a simple name', () => {
      const session = new InMemoryIndexSession()
      const helper = registerAnalyzed(
        session,
        'ws:src/Helper.php',
        `<?php
namespace App\\Demo;
class Helper { function run() {} }
function Helper() {}
`,
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php
namespace App\\Demo;
class C {
  function go() {
    Helper::run();
    Helper();
  }
}
`,
      )
      const relations = baseAdapter.buildRelations(caller, {
        session,
        resolvedImports: emptyResolvedImports(),
      })
      const go = caller.symbols.find((symbol) => symbol.name === 'go')!
      const run = helper.symbols.find((symbol) => symbol.name === 'run')!
      const helperFn = helper.symbols.find(
        (symbol) => symbol.name === 'Helper' && symbol.kind === SymbolKind.Function,
      )!
      expect(
        relations.some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === go.id &&
            relation.target === run.id,
        ),
      ).toBe(true)
      expect(
        relations.some(
          (relation) =>
            relation.type === RelationType.Calls &&
            relation.source === go.id &&
            relation.target === helperFn.id,
        ),
      ).toBe(true)
    })

    it('keeps the loadModel import when the enclosing class has no loadModel method', () => {
      const session = new InMemoryIndexSession()
      const modelPath = 'php-app:app/models/user.php'
      registerAnalyzed(
        session,
        modelPath,
        `<?php\nclass User { public function save(): void {} }\n`,
      )
      const caller = registerAnalyzed(
        session,
        'php-app:app/controllers/posts_controller.php',
        `<?php\nclass PostsController {\n  public function index() {\n    $this->loadModel('User');\n  }\n}\n`,
      )
      const relations = baseAdapter.buildRelations(caller, {
        session,
        resolvedImports: emptyResolvedImports(),
      })
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: 'php-app:app/controllers/posts_controller.php',
          target: modelPath,
          type: RelationType.Imports,
        }),
      )
      expect(relations.some((relation) => relation.type === RelationType.Calls)).toBe(false)
      const index = caller.symbols.find((symbol) => symbol.name === 'index')!
      expect(
        resolveCalls(caller, session).some(
          (relation) => relation.type === RelationType.Calls && relation.source === index.id,
        ),
      ).toBe(false)
    })
  })

  describe('extractImportedNames', () => {
    it('parses use statement', () => {
      const code = '<?php\nuse App\\Models\\User;'
      const imports = adapter.extractImportedNames('main.php', code)
      expect(imports).toHaveLength(1)
      expect(imports[0]!.originalName).toBe('User')
      expect(imports[0]!.specifier).toContain('User')
      expect(imports[0]!.isRelative).toBe(false)
    })

    it('parses aliased use statement', () => {
      const code = '<?php\nuse App\\Models\\User as U;'
      const imports = adapter.extractImportedNames('main.php', code)
      expect(imports).toHaveLength(1)
      expect(imports[0]!.originalName).toBe('User')
      expect(imports[0]!.localName).toBe('U')
    })

    it('all use statements are non-relative', () => {
      const code = '<?php\nuse App\\Models\\User;'
      const imports = adapter.extractImportedNames('main.php', code)
      expect(imports[0]!.isRelative).toBe(false)
    })
  })

  describe('extractNamespace', () => {
    it('extracts namespace from PHP file', () => {
      const code = '<?php\nnamespace App\\Models;\n\nclass User {}'
      const ns = adapter.extractNamespace('<?php\nnamespace App\\Models;\n\nclass User {}')
      expect(ns).toBe('App\\Models')
    })

    it('returns undefined when no namespace declared', () => {
      const ns = adapter.extractNamespace('<?php\nclass User {}')
      expect(ns).toBeUndefined()
    })

    it('qualified name matches use statement specifier', () => {
      const fileContent = '<?php\nnamespace App\\Models;\n\nclass User {}'
      const ns = adapter.extractNamespace(fileContent)
      const symbols = adapter.extractSymbols('src/Models/User.php', fileContent)
      const userSymbol = symbols.find((s: SymbolNode) => s.name === 'User')

      const importContent = '<?php\nuse App\\Models\\User;'
      const imports = adapter.extractImportedNames('main.php', importContent)

      // The qualified name ns + '\' + symbolName should match the import specifier
      const qualifiedName = `${ns}\\${userSymbol!.name}`
      expect(qualifiedName).toBe(imports[0]!.specifier)
    })
  })

  describe('extensions', () => {
    it('maps .php to php', () => {
      expect(adapter.extensions()).toEqual({ '.php': 'php' })
    })
  })

  describe('buildQualifiedName', () => {
    it('builds qualified name from namespace and symbol', () => {
      expect(adapter.qualifiedNameResolution.build('App\\Models', 'User')).toBe('App\\Models\\User')
    })

    it('works with single-level namespace', () => {
      expect(adapter.qualifiedNameResolution.build('App', 'Config')).toBe('App\\Config')
    })
  })

  describe('resolutionManifests', () => {
    it('given php adapter, when asked for manifests, then returns composer.json', () => {
      expect(adapter.resolutionManifests()).toEqual(['composer.json'])
    })
  })

  describe('getPackageIdentity', () => {
    let tempDir: string

    afterEach(() => {
      if (tempDir) rmSync(tempDir, { recursive: true, force: true })
    })

    it('reads name from composer.json', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-pkg-'))
      writeFileSync(join(tempDir, 'composer.json'), JSON.stringify({ name: 'acme/auth' }))
      expect(adapter.packageResolution.identity(tempDir)?.name).toBe('acme/auth')
    })

    it('returns undefined when no composer.json', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-pkg-'))
      expect(adapter.packageResolution.identity(tempDir)).toBeUndefined()
    })

    it('walks up to find composer.json above codeRoot', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-pkg-'))
      writeFileSync(join(tempDir, 'composer.json'), JSON.stringify({ name: 'acme/auth' }))
      const subDir = join(tempDir, 'src')
      mkdirSync(subDir)
      expect(adapter.packageResolution.identity(subDir, tempDir)?.name).toBe('acme/auth')
    })
  })

  describe('resolveQualifiedNameToPath', () => {
    let tempDir: string

    /**
     * Prepares the PSR-4 metadata of one workspace in a fresh session.
     * @param codeRoot - Workspace code root.
     * @returns The prepared session.
     */
    function prepared(codeRoot: string, indexed: readonly string[] = []): InMemoryIndexSession {
      const session = new InMemoryIndexSession()
      for (const filePath of indexed) {
        session.registerFile({
          filePath,
          projectRelativePath: filePath.slice('w:'.length),
          language: 'php',
          contentHash: 'x',
          workspace: 'w',
        })
      }
      adapter.packageResolution.prepare({
        session,
        workspaces: [{ name: 'w', codeRoot, repoRoot: codeRoot }],
        projectRoot: codeRoot,
      })
      return session
    }

    afterEach(() => {
      if (tempDir) rmSync(tempDir, { recursive: true, force: true })
    })

    it('resolves qualified name to the indexed workspace-prefixed file id via PSR-4', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-psr4-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } }),
      )
      const result = adapter.qualifiedNameResolution.resolveToPath(
        'App\\Models\\User',
        tempDir,
        prepared(tempDir, ['w:src/Models/User.php']),
      )
      expect(result).toBe('w:src/Models/User.php')
    })

    it('never returns a file that is not indexed', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-psr4-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } }),
      )
      expect(
        adapter.qualifiedNameResolution.resolveToPath(
          'App\\Models\\User',
          tempDir,
          prepared(tempDir),
        ),
      ).toBeUndefined()
    })

    it('longest prefix wins', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-psr4-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({
          autoload: { 'psr-4': { 'App\\': 'src/', 'App\\Models\\': 'src/models/' } },
        }),
      )
      const target = 'w:src/models/User.php'
      const session = prepared(tempDir, ['w:src/Models/User.php', target])
      const result = adapter.qualifiedNameResolution.resolveToPath(
        'App\\Models\\User',
        tempDir,
        session,
      )
      expect(result).toBe(target)
    })

    it('returns undefined when no matching prefix', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-psr4-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } }),
      )
      expect(
        adapter.qualifiedNameResolution.resolveToPath(
          'Vendor\\Lib\\Foo',
          tempDir,
          prepared(tempDir),
        ),
      ).toBeUndefined()
    })

    it('returns undefined when no composer.json', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-psr4-'))
      expect(
        adapter.qualifiedNameResolution.resolveToPath(
          'App\\Models\\User',
          tempDir,
          prepared(tempDir),
        ),
      ).toBeUndefined()
    })

    it('reads only prepared data, so a deleted composer.json does not change the result', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-psr4-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } }),
      )
      const session = prepared(tempDir, ['w:src/Http/Controller.php'])
      rmSync(join(tempDir, 'composer.json'))
      const result = adapter.qualifiedNameResolution.resolveToPath(
        'App\\Http\\Controller',
        tempDir,
        session,
      )
      expect(result).toBe('w:src/Http/Controller.php')
    })

    it('returns undefined for a workspace that was never prepared', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-psr4-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } }),
      )
      const session = new InMemoryIndexSession()
      expect(
        adapter.qualifiedNameResolution.resolveToPath('App\\Models\\User', tempDir, session),
      ).toBeUndefined()
    })
  })

  describe('extractRelations — require/include', () => {
    it('require_once with relative string literal emits IMPORTS when the target is indexed', () => {
      const root = join(tmpdir(), 'php-require')
      const filePath = join(root, 'app', 'controllers', 'PostsController.php')
      const targetPath = toPortableGraphPath(resolve(root, 'app', 'models', 'Post.php'))
      const content = `<?php\nrequire_once '../models/Post.php';`
      const targetSymbols = adapter.extractSymbols(targetPath, '<?php\nclass Post {}')
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      const importsRels = relations.filter((r: Relation) => r.type === RelationType.Imports)
      expect(importsRels).toHaveLength(1)
      expect(importsRels[0]!.target).toBe(targetPath)
    })

    it('require_once from a Windows drive absolute importer emits portable IMPORTS on any host', () => {
      const filePath =
        'C:\\Users\\RUNNER~1\\AppData\\Local\\Temp\\php-require\\app\\controllers\\PostsController.php'
      const targetPath = 'C:/Users/RUNNER~1/AppData/Local/Temp/php-require/app/models/Post.php'
      const content = `<?php\nrequire_once '../models/Post.php';`
      const targetSymbols = adapter.extractSymbols(targetPath, '<?php\nclass Post {}')
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      const importsRels = relations.filter((r: Relation) => r.type === RelationType.Imports)
      expect(importsRels).toHaveLength(1)
      expect(importsRels[0]!.target).toBe(targetPath)
    })

    it('require_once from a UNC absolute importer emits portable IMPORTS on any host', () => {
      const filePath = '\\\\server\\share\\app\\controllers\\PostsController.php'
      const targetPath = '//server/share/app/models/Post.php'
      const content = `<?php\nrequire_once '../models/Post.php';`
      const targetSymbols = adapter.extractSymbols(targetPath, '<?php\nclass Post {}')
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      const importsRels = relations.filter((r: Relation) => r.type === RelationType.Imports)
      expect(importsRels).toHaveLength(1)
      expect(importsRels[0]!.target).toBe(targetPath)
    })

    it('require_once emits no relation when the target is not indexed', () => {
      const root = join(tmpdir(), 'php-require-missing')
      const filePath = join(root, 'app', 'controllers', 'PostsController.php')
      const content = `<?php\nrequire_once '../models/Post.php';`
      const relations = adapter.extractRelations(filePath, content, [], new Map())
      expect(relations.filter((r: Relation) => r.type === RelationType.Imports)).toHaveLength(0)
    })

    it('include with relative path emits IMPORTS when the target is indexed', () => {
      const root = join(tmpdir(), 'php-include')
      const filePath = join(root, 'app', 'bootstrap.php')
      const targetPath = toPortableGraphPath(resolve(root, 'app', 'helpers', 'url_helper.php'))
      const content = `<?php\ninclude 'helpers/url_helper.php';`
      const targetSymbols = adapter.extractSymbols(targetPath, '<?php\nfunction url_helper() {}')
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      const importsRels = relations.filter((r: Relation) => r.type === RelationType.Imports)
      expect(importsRels).toHaveLength(1)
      expect(importsRels[0]!.target).toBe(targetPath)
    })

    it('require with variable is silently dropped', () => {
      const content = `<?php\nrequire_once $path;`
      const relations = adapter.extractRelations('ctrl.php', content, [], new Map())
      expect(relations.filter((r: Relation) => r.type === RelationType.Imports)).toHaveLength(0)
    })

    it('require with concatenation is silently dropped', () => {
      const content = `<?php\nrequire_once APPPATH . 'models/Post.php';`
      const relations = adapter.extractRelations('ctrl.php', content, [], new Map())
      expect(relations.filter((r: Relation) => r.type === RelationType.Imports)).toHaveLength(0)
    })

    it('require_once alongside use statements produces only the resolved require relation', () => {
      const root = join(tmpdir(), 'php-require-use')
      const filePath = join(root, 'app', 'controllers', 'PostsController.php')
      const targetPath = toPortableGraphPath(join(root, 'app', 'controllers', 'bootstrap.php'))
      const content = `<?php\nuse App\\Models\\User;\nrequire_once 'bootstrap.php';`
      const targetSymbols = adapter.extractSymbols(targetPath, '<?php\nfunction boot() {}')
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      const importsRels = relations.filter((r: Relation) => r.type === RelationType.Imports)
      expect(importsRels.map((r: Relation) => r.target)).toEqual([targetPath])
    })
  })

  describe('extractRelations — dynamic loaders', () => {
    it('CakePHP uses property emits IMPORTS when target resolves', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const content = `<?php\nclass PostsController {\n  var $uses = array('Article');\n}`
      const targetPath = 'php-app:app/models/article.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Article { public function save(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })

    it('$this->loadModel emits IMPORTS when target resolves', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const content = `<?php\nclass PostsController {\n  public function index() {\n    $this->loadModel('User');\n  }\n}`
      const targetPath = 'php-app:app/models/user.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass User { public function save(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })

    it('App::uses emits IMPORTS when target resolves', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const content = `<?php\nApp::uses('Controller', 'Controller');`
      const targetPath = 'php-app:app/controllers/controller_controller.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Controller { public function beforeFilter(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })

    it('$this->load->model emits IMPORTS when target resolves', () => {
      const filePath = 'ci:application/controllers/posts.php'
      const content = `<?php\nclass CI_Controller {\n  public function index() {\n    $this->load->model('User_model');\n  }\n}`
      const targetPath = 'ci:application/models/user_model.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass User_model { public function find(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })

    it('Yii::import emits IMPORTS when target resolves', () => {
      const filePath = 'yii:protected/controllers/PostController.php'
      const content = `<?php\nYii::import('application.models.User');`
      const targetPath = 'yii:protected/models/User.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass User { public function save(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })

    it('dynamic variable argument is silently dropped', () => {
      const content = `<?php\nclass C { public function f() { $this->loadModel($modelName); } }`
      const relations = adapter.extractRelations('ctrl.php', content, [], new Map())
      expect(relations.filter((r: Relation) => r.type === RelationType.Imports)).toHaveLength(0)
    })

    it('unrelated ->get() is not detected', () => {
      const content = `<?php\nclass Foo {\n  public function bar() {\n    $this->get('someService');\n  }\n}`
      const relations = adapter.extractRelations('foo.php', content, [], new Map())
      expect(relations.filter((r: Relation) => r.type === RelationType.Imports)).toHaveLength(0)
    })

    it('multiple loaders in same file all detected', () => {
      const filePath = 'ci:application/controllers/ctrl.php'
      const content = `<?php\nclass Ctrl {\n  public function index() {\n    $this->load->model('Post');\n    $this->load->library('email');\n  }\n}`
      const allSymbols = [
        ...adapter.extractSymbols(
          'ci:application/models/post.php',
          `<?php\nclass Post { public function save(): void {} }`,
        ),
        ...adapter.extractSymbols(
          'ci:application/libraries/email.php',
          `<?php\nclass Email { public function send(): void {} }`,
        ),
      ]
      const relations = adapter.extractRelations(filePath, content, allSymbols, new Map())
      expect(relations.filter((r: Relation) => r.type === RelationType.Imports)).toHaveLength(2)
    })

    it('uses() global function emits IMPORTS when target resolves', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const content = `<?php\nuses('Sanitize');`
      const targetPath = 'php-app:app/models/sanitize.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Sanitize { public function clean(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })

    it('bare loadController emits IMPORTS when target resolves', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const content = `<?php\nclass PostsController {\n  public function index() {\n    loadController('Admin');\n  }\n}`
      const targetPath = 'php-app:app/controllers/admin_controller.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass AdminController { public function index(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })

    it('bare loadComponent emits IMPORTS when target resolves', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const content = `<?php\nclass PostsController {\n  public function index() {\n    loadComponent('Auth');\n  }\n}`
      const targetPath = 'php-app:app/controllers/components/auth.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass AuthComponent { public function startup(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })

    it('Laravel app class literal emits IMPORTS when target resolves', () => {
      const filePath = 'laravel:app/Http/Controllers/PostController.php'
      const content = `<?php\nclass PostController {\n  public function index() {\n    app(App\\Services\\Mailer::class);\n  }\n}`
      const targetPath = 'laravel:app/App/Services/Mailer.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Mailer { public function send(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })

    it('Symfony get class literal emits IMPORTS when target resolves', () => {
      const filePath = 'symfony:src/Controller/PostController.php'
      const content = `<?php\nclass PostController {\n  public function index() {\n    $this->get(App\\Service\\Mailer::class);\n  }\n}`
      const targetPath = 'symfony:src/App/Service/Mailer.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Mailer { public function send(): void {} }`,
      )
      const relations = adapter.extractRelations(filePath, content, targetSymbols, new Map())
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: filePath,
          target: targetPath,
          type: RelationType.Imports,
        }),
      )
    })
  })

  describe('extractRelations — loaded-instance calls', () => {
    it('emits CALLS for a CakePHP uses property used inside a method', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const controllerContent = [
        '<?php',
        'class PostsController {',
        "  var $uses = array('Article');",
        '  public function index() {',
        '    $this->Article->save();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetPath = 'php-app:app/models/article.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Article { public function save(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      const caller = controllerSymbols.find(
        (symbol: SymbolNode) => symbol.kind === SymbolKind.Method,
      )
      const callee = targetSymbols.find((symbol: SymbolNode) => symbol.kind === SymbolKind.Method)
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: caller?.id,
          target: callee?.id,
          type: RelationType.Calls,
        }),
      )
    })

    it('emits CALLS for a loaded model alias used in the same method', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const controllerContent = [
        '<?php',
        'class PostsController {',
        '  public function index() {',
        "    $this->loadModel('Article');",
        '    $this->Article->save();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetPath = 'php-app:app/models/article.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Article { public function save(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      const caller = controllerSymbols.find(
        (symbol: SymbolNode) => symbol.kind === SymbolKind.Method,
      )
      const callee = targetSymbols.find((symbol: SymbolNode) => symbol.kind === SymbolKind.Method)
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: caller?.id,
          target: callee?.id,
          type: RelationType.Calls,
        }),
      )
    })

    it('emits CALLS for a local variable alias assigned from a loaded model', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const controllerContent = [
        '<?php',
        'class PostsController {',
        '  public function index() {',
        "    $this->loadModel('Article');",
        '    $model = $this->Article;',
        '    $model->find();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetPath = 'php-app:app/models/article.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Article { public function find(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      const caller = controllerSymbols.find(
        (symbol: SymbolNode) => symbol.kind === SymbolKind.Method,
      )
      const callee = targetSymbols.find((symbol: SymbolNode) => symbol.kind === SymbolKind.Method)
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: caller?.id,
          target: callee?.id,
          type: RelationType.Calls,
        }),
      )
    })

    it('emits CALLS for an explicitly constructed instance after loadModel', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const controllerContent = [
        '<?php',
        'class PostsController {',
        '  public function index() {',
        "    $this->loadModel('Article');",
        '    $article = new Article();',
        '    $article->save();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetPath = 'php-app:app/models/article.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Article { public function save(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      const caller = controllerSymbols.find(
        (symbol: SymbolNode) => symbol.kind === SymbolKind.Method,
      )
      const callee = targetSymbols.find((symbol: SymbolNode) => symbol.kind === SymbolKind.Method)
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: caller?.id,
          target: callee?.id,
          type: RelationType.Calls,
        }),
      )
    })

    it('emits CALLS for Yii createObject class literal assignment', () => {
      const filePath = 'yii:protected/controllers/PostController.php'
      const controllerContent = [
        '<?php',
        'class PostController {',
        '  public function index() {',
        '    $mailer = Yii::createObject(App\\Services\\Mailer::class);',
        '    $mailer->send();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetPath = 'yii:app/App/Services/Mailer.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Mailer { public function send(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      const caller = controllerSymbols.find(
        (symbol: SymbolNode) => symbol.kind === SymbolKind.Method,
      )
      const callee = targetSymbols.find((symbol: SymbolNode) => symbol.kind === SymbolKind.Method)
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: caller?.id,
          target: callee?.id,
          type: RelationType.Calls,
        }),
      )
    })

    it('emits CALLS for Laravel app class literal assignment', () => {
      const filePath = 'laravel:app/Http/Controllers/PostController.php'
      const controllerContent = [
        '<?php',
        'class PostController {',
        '  public function index() {',
        '    $mailer = app(App\\Services\\Mailer::class);',
        '    $mailer->send();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetPath = 'laravel:app/App/Services/Mailer.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Mailer { public function send(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      const caller = controllerSymbols.find(
        (symbol: SymbolNode) => symbol.kind === SymbolKind.Method,
      )
      const callee = targetSymbols.find((symbol: SymbolNode) => symbol.kind === SymbolKind.Method)
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: caller?.id,
          target: callee?.id,
          type: RelationType.Calls,
        }),
      )
    })

    it('emits CALLS for Symfony get class literal assignment', () => {
      const filePath = 'symfony:src/Controller/PostController.php'
      const controllerContent = [
        '<?php',
        'class PostController {',
        '  public function index() {',
        '    $mailer = $this->get(App\\Service\\Mailer::class);',
        '    $mailer->send();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetPath = 'symfony:src/App/Service/Mailer.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Mailer { public function send(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      const caller = controllerSymbols.find(
        (symbol: SymbolNode) => symbol.kind === SymbolKind.Method,
      )
      const callee = targetSymbols.find((symbol: SymbolNode) => symbol.kind === SymbolKind.Method)
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: caller?.id,
          target: callee?.id,
          type: RelationType.Calls,
        }),
      )
    })

    it('emits CALLS for Zend loader followed by explicit new', () => {
      const filePath = 'zend:app/controllers/PostController.php'
      const controllerContent = [
        '<?php',
        'class PostController {',
        '  public function index() {',
        "    Zend_Loader::loadClass('Foo_Bar');",
        '    $service = new Foo_Bar();',
        '    $service->run();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetPath = 'zend:src/Foo_Bar.php'
      const targetSymbols = adapter.extractSymbols(
        targetPath,
        `<?php\nclass Foo_Bar { public function run(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      const caller = controllerSymbols.find(
        (symbol: SymbolNode) => symbol.kind === SymbolKind.Method,
      )
      const callee = targetSymbols.find((symbol: SymbolNode) => symbol.kind === SymbolKind.Method)
      expect(relations).toContainEqual(
        expect.objectContaining({
          source: caller?.id,
          target: callee?.id,
          type: RelationType.Calls,
        }),
      )
    })

    it('drops unresolved alias calls', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const controllerContent = [
        '<?php',
        'class PostsController {',
        '  public function index() {',
        "    $this->loadModel('Article');",
        '    $this->Article->missing();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetSymbols = adapter.extractSymbols(
        'php-app:app/models/article.php',
        `<?php\nclass Article { public function save(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      expect(
        relations.filter((relation: Relation) => relation.type === RelationType.Calls),
      ).toHaveLength(0)
    })

    it('does not propagate aliases across methods', () => {
      const filePath = 'php-app:app/controllers/posts_controller.php'
      const controllerContent = [
        '<?php',
        'class PostsController {',
        '  public function first() {',
        "    $this->loadModel('Article');",
        '  }',
        '  public function second() {',
        '    $this->Article->save();',
        '  }',
        '}',
      ].join('\n')
      const controllerSymbols = adapter.extractSymbols(filePath, controllerContent)
      const targetSymbols = adapter.extractSymbols(
        'php-app:app/models/article.php',
        `<?php\nclass Article { public function save(): void {} }`,
      )
      const relations = adapter.extractRelations(
        filePath,
        controllerContent,
        [...controllerSymbols, ...targetSymbols],
        new Map(),
      )
      expect(
        relations.filter((relation: Relation) => relation.type === RelationType.Calls),
      ).toHaveLength(0)
    })
  })
})

describe('PhpLanguageAdapter member spelling', () => {
  it('parses :: and dotted spellings to the same segments', () => {
    expect(baseAdapter.symbolReferenceSyntax.parse('ArchiveChange::execute')).toEqual(
      baseAdapter.symbolReferenceSyntax.parse('ArchiveChange.execute'),
    )
    expect(
      baseAdapter.symbolReferenceSyntax.parse('ArchiveChange::execute').candidates[0]?.segments,
    ).toEqual([
      { name: 'ArchiveChange', role: 'type' },
      { name: 'execute', role: 'member' },
    ])
  })

  it('does not claim TypeScript files', () => {
    expect(baseAdapter.extensions()['.ts']).toBeUndefined()
    expect(baseAdapter.languages()).not.toContain('typescript')
  })
})

describe('PhpLanguageAdapter drive-letter paths', () => {
  it('keeps a drive letter in the resolved import path', () => {
    const resolved = baseAdapter.relativeImportResolution.resolve('C:/repo/src/a.php', './b.php')
    expect(resolved).toBe('C:/repo/src/b.php')
  })
})

describe('PhpLanguageAdapter dependency detection enhancements', () => {
  it('extracts class properties and class constants as SymbolKind.Property with class parentId', () => {
    const code = `<?php
class User {
    public int $id;
    protected string $name = 'default';
    public const MAX_USERS = 100;
}
`
    const symbols = adapter.extractSymbols('models/User.php', code)
    const userClass = symbols.find((s) => s.name === 'User' && s.kind === SymbolKind.Class)!
    expect(userClass).toBeDefined()

    const idProp = symbols.find((s) => s.name === 'id')
    const nameProp = symbols.find((s) => s.name === 'name')
    const maxConst = symbols.find((s) => s.name === 'MAX_USERS')

    expect(idProp).toBeDefined()
    expect(idProp?.kind).toBe(SymbolKind.Property)
    expect(idProp?.parentId).toBe(userClass.id)

    expect(nameProp).toBeDefined()
    expect(nameProp?.kind).toBe(SymbolKind.Property)
    expect(nameProp?.parentId).toBe(userClass.id)

    expect(maxConst).toBeDefined()
    expect(maxConst?.kind).toBe(SymbolKind.Property)
    expect(maxConst?.parentId).toBe(userClass.id)
  })

  it('extracts enum cases as SymbolKind.Property with enum parentId', () => {
    const code = `<?php
enum Status: string {
    case Active = 'active';
    case Inactive = 'inactive';
}
`
    const symbols = adapter.extractSymbols('models/Status.php', code)
    const statusEnum = symbols.find((s) => s.name === 'Status' && s.kind === SymbolKind.Enum)!
    expect(statusEnum).toBeDefined()

    const activeCase = symbols.find((s) => s.name === 'Active')
    const inactiveCase = symbols.find((s) => s.name === 'Inactive')

    expect(activeCase).toBeDefined()
    expect(activeCase?.kind).toBe(SymbolKind.Property)
    expect(activeCase?.parentId).toBe(statusEnum.id)

    expect(inactiveCase).toBeDefined()
    expect(inactiveCase?.kind).toBe(SymbolKind.Property)
    expect(inactiveCase?.parentId).toBe(statusEnum.id)
  })

  it('sets container logical owner and parentId for properties and class constants in referenceFacts', () => {
    const code = `<?php
namespace App\\Models;

class Order {
    public string $orderId;
    public const STATUS_NEW = 'new';
}
`
    const session = new InMemoryIndexSession()
    const draft = baseAdapter.analyzeFile('src/Models/Order.php', code, {
      session,
      workspaceName: 'php-app',
    })

    const orderClass = draft.symbols.find((s) => s.name === 'Order' && s.kind === SymbolKind.Class)!
    const propSymbol = draft.symbols.find((s) => s.name === 'orderId')!
    const constSymbol = draft.symbols.find((s) => s.name === 'STATUS_NEW')!

    expect(propSymbol.parentId).toBe(orderClass.id)
    expect(constSymbol.parentId).toBe(orderClass.id)

    const declarations = draft.referenceFacts?.declarations ?? []
    const logicals = declarations.map((d) => parseLogicalSymbol(d.logicalId ?? ''))
    const orderLogical = logicals.find((s) => s?.name === 'Order')
    const propLogical = logicals.find((s) => s?.name === 'orderId')
    const constLogical = logicals.find((s) => s?.name === 'STATUS_NEW')

    expect(orderLogical).toBeDefined()
    expect(propLogical).toBeDefined()
    expect(propLogical?.ownerId).toBe(orderLogical?.id)

    expect(constLogical).toBeDefined()
    expect(constLogical?.ownerId).toBe(orderLogical?.id)
  })
})

describe('PhpLanguageAdapter parser authority and resolution', () => {
  const registerPhp = (session: InMemoryIndexSession, filePath: string): void => {
    session.registerFile({
      filePath,
      projectRelativePath: filePath,
      language: 'php',
      contentHash: 'abc',
      workspace: 'ws',
    })
  }

  describe('declaration classification', () => {
    it('declares types and their members but never locals, parameters or closures', () => {
      const session = new InMemoryIndexSession()
      registerPhp(session, 'ws:src/a.php')
      const draft = baseAdapter.analyzeFile(
        'ws:src/a.php',
        `<?php
namespace N;
trait T { public function t() {} }
enum Suit { case Hearts; const X = 1; }
class C {
  use T;
  public int $prop = 1;
  const K = 2;
  public function m($param) {
    $local = 1;
    $fn = function ($x) { return $x; };
    $arrow = fn($y) => $y;
    return $fn($local);
  }
}
$top = new C();
`,
        { session, workspaceName: 'ws' },
      )
      const declared = (draft.referenceFacts?.declarations ?? []).map((declaration) => {
        const logical = parseLogicalSymbol(declaration.logicalId ?? '')
        return `${logical?.ownerId === undefined ? 'top' : 'member'}:${logical?.name ?? ''}`
      })

      expect(declared.sort()).toEqual(
        [
          'top:C',
          'top:T',
          'top:Suit',
          'member:K',
          'member:m',
          'member:t',
          'member:X',
          'member:prop',
          'member:Hearts',
        ].sort(),
      )
      for (const name of ['local', 'param', 'fn', 'arrow', 'top', 'x', 'y']) {
        expect(declared.some((entry) => entry.endsWith(`:${name}`))).toBe(false)
      }
    })
  })

  describe('textual lookalikes', () => {
    const targets = [
      ...adapter.extractSymbols('php-app:app/models/article.php', '<?php\nclass Article {}'),
      ...adapter.extractSymbols('php-app:app/models/helper.php', '<?php\nfunction helper() {}'),
    ]
    const imports = (content: string): Relation[] =>
      adapter
        .extractRelations('php-app:app/controllers/posts_controller.php', content, targets)
        .filter((relation: Relation) => relation.type === RelationType.Imports)

    it('emits nothing for loader and require text inside comments, strings and heredocs', () => {
      const content = [
        '<?php',
        'class PostsController {',
        '  public function index() {',
        "    // $this->loadModel('Article');",
        "    /* $this->loadModel('Article'); */",
        '    $text = "$this->loadModel(\'Article\');";',
        "    $single = '$this->loadModel(\\'Article\\');';",
        '    $doc = <<<EOT',
        "$this->loadModel('Article');",
        "require_once 'helper.php';",
        'EOT;',
        '  }',
        '}',
      ].join('\n')

      expect(imports(content)).toEqual([])
    })

    it('emits one import for the real loader call and none for its lookalike', () => {
      const content = [
        '<?php',
        'class PostsController {',
        '  public function index() {',
        '    $note = "$this->loadModel(\'Ghost\');";',
        "    $this->loadModel('Article');",
        '  }',
        '}',
      ].join('\n')

      const found = imports(content)
      expect(found).toHaveLength(1)
      expect(found[0]!.target).toBe('php-app:app/models/article.php')
    })
  })

  describe('unresolved evidence persists no relation', () => {
    it('drops a loader whose literal names no indexed target', () => {
      const content = `<?php\nclass C {\n  public function f() {\n    $this->loadModel('Ghost');\n    uses('Phantom');\n  }\n}`
      const relations = adapter.extractRelations('php-app:app/controllers/c.php', content, [])

      expect(
        relations.filter((relation: Relation) => relation.type === RelationType.Imports),
      ).toEqual([])
    })

    it('drops a namespace use with no PSR-4 or qualified-name proof', () => {
      const session = new InMemoryIndexSession()
      registerPhp(session, 'ws:src/main.php')
      const draft = baseAdapter.analyzeFile(
        'ws:src/main.php',
        '<?php\nuse Vendor\\Missing\\Thing;\nclass Main {}',
        { session, workspaceName: 'ws' },
      )
      const analysis = session.registerAnalysis({ filePath: 'ws:src/main.php', analysis: draft })
      const resolved = baseAdapter.resolveImports(
        analysis,
        createImportResolutionContext(
          {
            session,
            qualifiedNames: new Map(),
            packageToWorkspace: new Map(),
          },
          baseAdapter,
        ),
      )

      expect(resolved.importMap.size).toBe(0)
      expect(resolved.fileImports).toEqual([])
      expect(
        baseAdapter
          .buildRelations(analysis, { session, resolvedImports: resolved })
          .filter((relation: Relation) => relation.type === RelationType.Imports),
      ).toEqual([])
    })
  })

  describe('unqualified and global hierarchy resolution', () => {
    const registerAnalyzed = (
      session: InMemoryIndexSession,
      filePath: string,
      content: string,
      category?: 'source' | 'test',
    ): FileAnalysis => {
      const workspace = filePath.includes(':') ? filePath.slice(0, filePath.indexOf(':')) : 'ws'
      session.registerFile({
        filePath,
        projectRelativePath: filePath.includes(':')
          ? filePath.slice(filePath.indexOf(':') + 1)
          : filePath,
        language: 'php',
        contentHash: 'abc',
        workspace,
        ...(category === undefined ? {} : { category }),
      })
      return session.registerAnalysis({
        filePath,
        analysis: baseAdapter.analyzeFile(filePath, content, {
          session,
          workspaceName: workspace,
        }),
      })
    }

    const emptyResolvedImports = (): {
      importMap: Map<string, string>
      fileImports: string[]
      steps: []
      diagnostics: []
    } => ({
      importMap: new Map<string, string>(),
      fileImports: [],
      steps: [],
      diagnostics: [],
    })

    const hierarchyOf = (
      analysis: FileAnalysis,
      session: InMemoryIndexSession,
      resolvedImports: ReturnType<typeof emptyResolvedImports> = emptyResolvedImports(),
    ): Relation[] =>
      baseAdapter
        .buildRelations(analysis, { session, resolvedImports })
        .filter(
          (relation) =>
            relation.type === RelationType.Extends ||
            relation.type === RelationType.Implements ||
            (relation.type === RelationType.UsesType &&
              relation.metadata?.['hierarchyKind'] === 'trait'),
        )

    const symbolNamed = (analysis: FileAnalysis, name: string): SymbolNode =>
      analysis.symbols.find((symbol) => symbol.name === name && symbol.parentId === undefined)!

    const logicalIdOf = (analysis: FileAnalysis, name: string): string => {
      const symbolId = symbolNamed(analysis, name).id
      const logicalId = analysis.referenceFacts?.declarations.find(
        (declaration) => declaration.symbolId === symbolId,
      )?.logicalId
      expect(logicalId).toBeDefined()
      return logicalId!
    }

    const writtenNameRange = (
      line: number,
      prefix: string,
      written: string,
    ): { startLine: number; startColumn: number; endLine: number; endColumn: number } => ({
      startLine: line,
      startColumn: prefix.length,
      endLine: line,
      endColumn: prefix.length + written.length,
    })

    it('given a unique same-namespace parent, when the child extends it without use, then EXTENDS is a same-namespace fallback', () => {
      const session = new InMemoryIndexSession()
      const parent = registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Parent {}\n`,
      )
      const edges = hierarchyOf(child, session)
      const expectedSourceRange = writtenNameRange(3, 'class Child extends ', 'Parent')
      expect(edges).toHaveLength(1)
      expect(edges[0]).toMatchObject({
        type: RelationType.Extends,
        source: symbolNamed(child, 'Child').id,
        target: symbolNamed(parent, 'Parent').id,
        metadata: {
          reason: 'php-same-namespace',
          precedence: 0,
          sourceRange: expectedSourceRange,
        },
      })
      expect(edges[0]?.metadata?.['importProvenance']).toBeUndefined()
      const facts = session.getHierarchyFacts()
      expect(facts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            childId: logicalIdOf(child, 'Child'),
            parentId: logicalIdOf(parent, 'Parent'),
            kind: 'extends',
            precedence: 0,
            sourceRange: expectedSourceRange,
          }),
        ]),
      )
      expect(facts.every((fact) => fact.importProvenance === undefined)).toBe(true)
    })

    it('given unique same-namespace Contract and Loggable, when implements and trait use omit use, then both hierarchy edges resolve', () => {
      const session = new InMemoryIndexSession()
      const contract = registerAnalyzed(
        session,
        'ws:src/Contract.php',
        `<?php\nnamespace App\\Demo;\ninterface Contract {}\n`,
      )
      const trait = registerAnalyzed(
        session,
        'ws:src/Loggable.php',
        `<?php\nnamespace App\\Demo;\ntrait Loggable {}\n`,
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php\nnamespace App\\Demo;\nclass Impl implements Contract {}\nclass UsesTrait { use Loggable; }\n`,
      )
      const edges = hierarchyOf(caller, session)
      const implementsRange = writtenNameRange(3, 'class Impl implements ', 'Contract')
      const traitRange = writtenNameRange(4, 'class UsesTrait { use ', 'Loggable')
      const implementsEdge = edges.find(
        (relation) =>
          relation.type === RelationType.Implements &&
          relation.source === symbolNamed(caller, 'Impl').id &&
          relation.target === symbolNamed(contract, 'Contract').id,
      )
      const traitEdge = edges.find(
        (relation) =>
          relation.type === RelationType.UsesType &&
          relation.source === symbolNamed(caller, 'UsesTrait').id &&
          relation.target === symbolNamed(trait, 'Loggable').id &&
          relation.metadata?.['hierarchyKind'] === 'trait',
      )
      expect(implementsEdge).toMatchObject({
        metadata: {
          reason: 'php-same-namespace',
          precedence: 0,
          sourceRange: implementsRange,
        },
      })
      expect(implementsEdge?.metadata?.['importProvenance']).toBeUndefined()
      expect(traitEdge).toMatchObject({
        metadata: {
          reason: 'php-same-namespace',
          precedence: 0,
          sourceRange: traitRange,
          hierarchyKind: 'trait',
        },
      })
      expect(traitEdge?.metadata?.['importProvenance']).toBeUndefined()
      const facts = session.getHierarchyFacts()
      expect(facts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            childId: logicalIdOf(caller, 'Impl'),
            parentId: logicalIdOf(contract, 'Contract'),
            kind: 'implements',
            precedence: 0,
            sourceRange: implementsRange,
          }),
          expect.objectContaining({
            childId: logicalIdOf(caller, 'UsesTrait'),
            parentId: logicalIdOf(trait, 'Loggable'),
            kind: 'trait',
            precedence: 0,
            sourceRange: traitRange,
          }),
        ]),
      )
      expect(facts.every((fact) => fact.importProvenance === undefined)).toBe(true)
    })

    it('given unique class Contract and class Loggable, when implements and trait use omit use, then both edges target the classes', () => {
      const session = new InMemoryIndexSession()
      const contract = registerAnalyzed(
        session,
        'ws:src/Contract.php',
        `<?php\nnamespace App\\Demo;\nclass Contract {}\n`,
      )
      const loggable = registerAnalyzed(
        session,
        'ws:src/Loggable.php',
        `<?php\nnamespace App\\Demo;\nclass Loggable {}\n`,
      )
      const caller = registerAnalyzed(
        session,
        'ws:src/Caller.php',
        `<?php\nnamespace App\\Demo;\nclass Impl implements Contract {}\nclass UsesTrait { use Loggable; }\n`,
      )
      const edges = hierarchyOf(caller, session)
      expect(
        edges.some(
          (relation) =>
            relation.type === RelationType.Implements &&
            relation.source === symbolNamed(caller, 'Impl').id &&
            relation.target === symbolNamed(contract, 'Contract').id,
        ),
      ).toBe(true)
      expect(
        edges.some(
          (relation) =>
            relation.type === RelationType.UsesType &&
            relation.source === symbolNamed(caller, 'UsesTrait').id &&
            relation.target === symbolNamed(loggable, 'Loggable').id &&
            relation.metadata?.['hierarchyKind'] === 'trait',
        ),
      ).toBe(true)
    })

    it('given a unique same-namespace enum Status, when the child extends Status without use, then EXTENDS targets the enum', () => {
      const session = new InMemoryIndexSession()
      const status = registerAnalyzed(
        session,
        'ws:src/Status.php',
        `<?php\nnamespace App\\Demo;\nenum Status {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Status {}\n`,
      )
      const edges = hierarchyOf(child, session)
      expect(edges).toHaveLength(1)
      expect(edges[0]).toMatchObject({
        type: RelationType.Extends,
        source: symbolNamed(child, 'Child').id,
        target: symbolNamed(status, 'Status').id,
      })
      expect(edges[0]?.metadata?.['importProvenance']).toBeUndefined()
    })

    it('given two global files, when the child extends Parent without use, then EXTENDS uses the global surface', () => {
      const session = new InMemoryIndexSession()
      const parent = registerAnalyzed(session, 'ws:src/Parent.php', `<?php\nclass Parent {}\n`)
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nclass Child extends Parent {}\n`,
      )
      const edges = hierarchyOf(child, session)
      const expectedSourceRange = writtenNameRange(2, 'class Child extends ', 'Parent')
      expect(edges).toHaveLength(1)
      expect(edges[0]).toMatchObject({
        type: RelationType.Extends,
        target: symbolNamed(parent, 'Parent').id,
        metadata: {
          reason: 'php-global-namespace',
          precedence: 0,
          sourceRange: expectedSourceRange,
        },
      })
      expect(edges[0]?.metadata?.['importProvenance']).toBeUndefined()
    })

    it('given a namespaced child and a global Parent, when the clause is extends \\Parent, then EXTENDS targets the global class', () => {
      const session = new InMemoryIndexSession()
      const parent = registerAnalyzed(session, 'ws:src/Parent.php', `<?php\nclass Parent {}\n`)
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends \\Parent {}\n`,
      )
      expect(session.findSymbolByQualifiedName('Parent')).toBeUndefined()
      const edges = hierarchyOf(child, session)
      const expectedSourceRange = writtenNameRange(3, 'class Child extends ', '\\Parent')
      expect(edges).toHaveLength(1)
      expect(edges[0]).toMatchObject({
        type: RelationType.Extends,
        target: symbolNamed(parent, 'Parent').id,
        metadata: {
          reason: 'php-global-namespace',
          precedence: 0,
          sourceRange: expectedSourceRange,
        },
      })
      expect(edges[0]?.metadata?.['importProvenance']).toBeUndefined()
    })

    it('given a use alias of Parent, when a namespaced child extends \\Parent, then EXTENDS targets the global class', () => {
      const session = new InMemoryIndexSession()
      const globalParent = registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nclass Parent {}\n`,
      )
      const aliasedParent = registerAnalyzed(
        session,
        'ws:src/AliasedParent.php',
        `<?php\nnamespace Other\\Ns;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nuse Other\\Ns\\Parent;\nclass Child extends \\Parent {}\n`,
      )
      const aliasedId = symbolNamed(aliasedParent, 'Parent').id
      const edges = hierarchyOf(child, session, {
        importMap: new Map([['Parent', aliasedId]]),
        fileImports: ['ws:src/AliasedParent.php'],
        steps: [],
        diagnostics: [],
      })
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(symbolNamed(globalParent, 'Parent').id)
      expect(edges[0]?.target).not.toBe(aliasedId)
    })

    it('given a namespace-less file with Parent and another global Parent, when Child extends \\Parent, then EXTENDS targets the same-file class', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(session, 'ws:src/OtherParent.php', `<?php\nclass Parent {}\n`)
      const childFile = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nclass Parent {}\nclass Child extends \\Parent {}\n`,
      )
      const edges = hierarchyOf(childFile, session).filter(
        (relation) => relation.type === RelationType.Extends,
      )
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(symbolNamed(childFile, 'Parent').id)
    })

    it('given a namespaced same-file Parent and a unique global Parent, when Child extends \\Parent, then EXTENDS targets the global class', () => {
      const session = new InMemoryIndexSession()
      const globalParent = registerAnalyzed(
        session,
        'ws:src/GlobalParent.php',
        `<?php\nclass Parent {}\n`,
      )
      const childFile = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\nclass Child extends \\Parent {}\n`,
      )
      const edges = hierarchyOf(childFile, session)
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(symbolNamed(globalParent, 'Parent').id)
      expect(edges[0]?.target).not.toBe(symbolNamed(childFile, 'Parent').id)
    })

    it('given two Parent declarations on the same surface, when a child extends Parent or \\Parent, then no EXTENDS is emitted', () => {
      const namespaced = new InMemoryIndexSession()
      registerAnalyzed(
        namespaced,
        'ws:src/ParentA.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      registerAnalyzed(
        namespaced,
        'ws:src/ParentB.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const namespacedChild = registerAnalyzed(
        namespaced,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Parent {}\n`,
      )
      expect(hierarchyOf(namespacedChild, namespaced)).toEqual([])

      const globalSession = new InMemoryIndexSession()
      registerAnalyzed(globalSession, 'ws:src/ParentA.php', `<?php\nclass Parent {}\n`)
      registerAnalyzed(globalSession, 'ws:src/ParentB.php', `<?php\nclass Parent {}\n`)
      const globalChild = registerAnalyzed(
        globalSession,
        'ws:src/Child.php',
        `<?php\nclass Child extends Parent {}\n`,
      )
      const leadingChild = registerAnalyzed(
        globalSession,
        'ws:src/Leading.php',
        `<?php\nnamespace App\\Demo;\nclass Leading extends \\Parent {}\n`,
      )
      expect(hierarchyOf(globalChild, globalSession)).toEqual([])
      expect(hierarchyOf(leadingChild, globalSession)).toEqual([])
    })

    it('given no class-like Missing, when a child extends Missing, then no EXTENDS is emitted', () => {
      const session = new InMemoryIndexSession()
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Missing {}\n`,
      )
      expect(hierarchyOf(child, session)).toEqual([])
    })

    it('given an unresolved matching use of Parent, when the child extends Parent, then same-namespace fallback is suppressed', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nuse Other\\Ns\\Missing as Parent;\nclass Child extends Parent {}\n`,
      )
      expect(hierarchyOf(child, session)).toEqual([])
    })

    it('given an unresolved simple use of Parent, when the child extends Parent, then same-namespace fallback is suppressed', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nuse Parent;\nclass Child extends Parent {}\n`,
      )
      expect(hierarchyOf(child, session)).toEqual([])
    })

    it('given an unresolved grouped use of Parent, when the child extends Parent, then same-namespace fallback is suppressed', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nuse Other\\Ns\\{Missing as Parent};\nclass Child extends Parent {}\n`,
      )
      expect(hierarchyOf(child, session)).toEqual([])
    })

    it('given an unresolved qualified use of Parent, when the child extends Parent, then same-namespace fallback is suppressed', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nuse Other\\Ns\\Parent;\nclass Child extends Parent {}\n`,
      )
      expect(hierarchyOf(child, session)).toEqual([])
    })

    it('given a function use of Parent, when the child extends Parent, then same-namespace fallback still resolves', () => {
      const session = new InMemoryIndexSession()
      const parent = registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nuse function Other\\Ns\\Parent;\nclass Child extends Parent {}\n`,
      )
      const edges = hierarchyOf(child, session)
      expect(edges).toHaveLength(1)
      expect(edges[0]).toMatchObject({
        type: RelationType.Extends,
        source: symbolNamed(child, 'Child').id,
        target: symbolNamed(parent, 'Parent').id,
      })
    })

    it('given a const use of Parent, when the child extends Parent, then same-namespace fallback still resolves', () => {
      const session = new InMemoryIndexSession()
      const parent = registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nuse const Other\\Ns\\Parent;\nclass Child extends Parent {}\n`,
      )
      const edges = hierarchyOf(child, session)
      expect(edges).toHaveLength(1)
      expect(edges[0]).toMatchObject({
        type: RelationType.Extends,
        source: symbolNamed(child, 'Child').id,
        target: symbolNamed(parent, 'Parent').id,
      })
    })

    it('given a use import of Other\\Ns\\Parent, when App\\Demo also declares Parent, then EXTENDS targets the imported parent', () => {
      const session = new InMemoryIndexSession()
      const sameSurface = registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const imported = registerAnalyzed(
        session,
        'ws:src/ImportedParent.php',
        `<?php\nnamespace Other\\Ns;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nuse Other\\Ns\\Parent;\nclass Child extends Parent {}\n`,
      )
      const importedId = symbolNamed(imported, 'Parent').id
      const edges = hierarchyOf(child, session, {
        importMap: new Map([['Parent', importedId]]),
        fileImports: ['ws:src/ImportedParent.php'],
        steps: [],
        diagnostics: [],
      })
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(importedId)
      expect(edges[0]?.target).not.toBe(symbolNamed(sameSurface, 'Parent').id)
      expect(edges[0]?.metadata?.['importProvenance']).toMatchObject({ kind: 'import' })
    })

    it('given a same-file Parent and another same-surface Parent, when Child extends Parent, then exactly one EXTENDS targets the same-file class', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws:src/OtherParent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const childFile = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\nclass Child extends Parent {}\n`,
      )
      const edges = hierarchyOf(childFile, session).filter(
        (relation) => relation.type === RelationType.Extends,
      )
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(symbolNamed(childFile, 'Parent').id)
    })

    it('given extends Other\\Base, when a unique Base exists on another surface, then the clause stays on the qualified path', () => {
      const session = new InMemoryIndexSession()
      const qualified = registerAnalyzed(
        session,
        'ws:src/Base.php',
        `<?php\nnamespace Other;\nclass Base {}\n`,
      )
      const decoy = registerAnalyzed(
        session,
        'ws:src/Decoy.php',
        `<?php\nnamespace App\\Demo;\nclass Base {}\n`,
      )
      const namespacedChild = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Other\\Base {}\n`,
      )
      const namespacedEdges = hierarchyOf(namespacedChild, session)
      expect(
        namespacedEdges.some((relation) => relation.target === symbolNamed(qualified, 'Base').id),
      ).toBe(false)
      expect(
        namespacedEdges.some((relation) => relation.target === symbolNamed(decoy, 'Base').id),
      ).toBe(false)
      expect(
        namespacedEdges.every((relation) => relation.metadata?.['importProvenance'] === undefined),
      ).toBe(true)

      const prefixedSession = new InMemoryIndexSession()
      const unprefixed = registerAnalyzed(
        prefixedSession,
        'ws:src/Base.php',
        `<?php\nnamespace Other;\nclass Base {}\n`,
      )
      registerAnalyzed(
        prefixedSession,
        'ws:src/Decoy.php',
        `<?php\nnamespace App\\Demo;\nclass Base {}\n`,
      )
      const prefixed = registerAnalyzed(
        prefixedSession,
        'ws:src/PrefixedBase.php',
        `<?php\nnamespace App\\Demo\\Other;\nclass Base {}\n`,
      )
      const prefixedChild = registerAnalyzed(
        prefixedSession,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Other\\Base {}\n`,
      )
      const prefixedEdges = hierarchyOf(prefixedChild, prefixedSession)
      expect(prefixedEdges).toHaveLength(1)
      expect(prefixedEdges[0]?.target).toBe(symbolNamed(prefixed, 'Base').id)
      expect(prefixedEdges[0]?.target).not.toBe(symbolNamed(unprefixed, 'Base').id)

      const globalChild = registerAnalyzed(
        session,
        'ws:src/GlobalChild.php',
        `<?php\nclass GlobalChild extends Other\\Base {}\n`,
      )
      const globalEdges = hierarchyOf(globalChild, session)
      const globalRange = writtenNameRange(2, 'class GlobalChild extends ', 'Other\\Base')
      expect(
        globalEdges.some((relation) => relation.target === symbolNamed(decoy, 'Base').id),
      ).toBe(false)
      expect(globalEdges[0]?.target).toBe(symbolNamed(qualified, 'Base').id)
      expect(globalEdges[0]?.metadata).toMatchObject({
        precedence: 0,
        sourceRange: globalRange,
      })
      expect(globalEdges[0]?.metadata?.['importProvenance']).toBeUndefined()
      const facts = session.getHierarchyFacts()
      expect(facts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            childId: logicalIdOf(globalChild, 'GlobalChild'),
            parentId: logicalIdOf(qualified, 'Base'),
            kind: 'extends',
            precedence: 0,
            sourceRange: globalRange,
          }),
        ]),
      )
      expect(
        facts.some(
          (fact) =>
            fact.childId === logicalIdOf(globalChild, 'GlobalChild') &&
            fact.parentId === logicalIdOf(qualified, 'Base') &&
            fact.importProvenance !== undefined,
        ),
      ).toBe(false)
    })

    it('given extends \\A\\Base without use, when A\\Base is indexed, then EXTENDS is not import provenance', () => {
      const session = new InMemoryIndexSession()
      const qualified = registerAnalyzed(
        session,
        'ws:src/Base.php',
        `<?php\nnamespace A;\nclass Base {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends \\A\\Base {}\n`,
      )
      const edges = hierarchyOf(child, session)
      const expectedSourceRange = writtenNameRange(3, 'class Child extends ', '\\A\\Base')
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(symbolNamed(qualified, 'Base').id)
      expect(edges[0]?.metadata).toMatchObject({
        precedence: 0,
        sourceRange: expectedSourceRange,
      })
      expect(edges[0]?.metadata?.['importProvenance']).toBeUndefined()
      const facts = session.getHierarchyFacts()
      expect(facts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            childId: logicalIdOf(child, 'Child'),
            parentId: logicalIdOf(qualified, 'Base'),
            kind: 'extends',
            precedence: 0,
            sourceRange: expectedSourceRange,
          }),
        ]),
      )
      expect(
        facts.some(
          (fact) =>
            fact.childId === logicalIdOf(child, 'Child') &&
            fact.parentId === logicalIdOf(qualified, 'Base') &&
            fact.importProvenance !== undefined,
        ),
      ).toBe(false)
    })

    it('given a class Helper and a function Helper, when Child extends Helper, then EXTENDS targets the class', () => {
      const session = new InMemoryIndexSession()
      const helper = registerAnalyzed(
        session,
        'ws:src/Helper.php',
        `<?php\nnamespace App\\Demo;\nclass Helper {}\nfunction Helper() {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Helper {}\n`,
      )
      const edges = hierarchyOf(child, session)
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(symbolNamed(helper, 'Helper').id)
    })

    it('given the only Parent is a test file, when a production child extends Parent, then no EXTENDS is emitted', () => {
      const productionSession = new InMemoryIndexSession()
      registerAnalyzed(
        productionSession,
        'ws:tests/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
        'test',
      )
      const productionChild = registerAnalyzed(
        productionSession,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Parent {}\n`,
      )
      expect(hierarchyOf(productionChild, productionSession)).toEqual([])

      const testCallerSession = new InMemoryIndexSession()
      const sourceParent = registerAnalyzed(
        testCallerSession,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const testChild = registerAnalyzed(
        testCallerSession,
        'ws:tests/Child.php',
        `<?php\nnamespace App\\Demo;\nclass TestChild extends Parent {}\n`,
        'test',
      )
      const edges = hierarchyOf(testChild, testCallerSession)
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(symbolNamed(sourceParent, 'Parent').id)
    })

    it('given Parent in ws-a, when a ws-b child extends Parent, then no EXTENDS crosses the workspace', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(
        session,
        'ws-a:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws-b:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Parent {}\n`,
      )
      expect(hierarchyOf(child, session)).toEqual([])
    })

    it('given a global Parent in ws-a, when a ws-b namespaced child extends \\Parent, then no EXTENDS crosses the workspace', () => {
      const session = new InMemoryIndexSession()
      registerAnalyzed(session, 'ws-a:src/Parent.php', `<?php\nclass Parent {}\n`)
      const child = registerAnalyzed(
        session,
        'ws-b:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends \\Parent {}\n`,
      )
      expect(hierarchyOf(child, session)).toEqual([])
    })

    it('given a compact session, when unique same-namespace extends and \\Parent are resolved, then edges emit without parent typeInfos', () => {
      const session = new InMemoryIndexSession({ compactMemory: true })
      const parent = registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Parent {}\n`,
      )
      const globalParent = registerAnalyzed(
        session,
        'ws:src/GlobalParent.php',
        `<?php\nclass Parent {}\n`,
      )
      const leadingChild = registerAnalyzed(
        session,
        'ws:src/Leading.php',
        `<?php\nnamespace App\\Demo;\nclass Leading extends \\Parent {}\n`,
      )
      expect(session.getAnalysis('ws:src/Parent.php')?.parserState).toBeUndefined()
      expect(hierarchyOf(child, session)[0]?.target).toBe(symbolNamed(parent, 'Parent').id)
      expect(hierarchyOf(leadingChild, session)[0]?.target).toBe(
        symbolNamed(globalParent, 'Parent').id,
      )
    })

    it('given a compact session and a unique same-namespace Parent, when the child extends Parent without use, then a hierarchy resolution step is recorded', () => {
      const session = new InMemoryIndexSession({ compactMemory: true })
      const parent = registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Parent {}\n`,
      )
      const edges = hierarchyOf(child, session)
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(symbolNamed(parent, 'Parent').id)
      expect(edges[0]?.metadata?.['reason']).toBe('php-same-namespace')
      expect(session.getResolutionSteps()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fromId: logicalIdOf(child, 'Child'),
            toId: logicalIdOf(parent, 'Parent'),
            kind: 'extends:0',
          }),
        ]),
      )
    })

    it('given a compact session and a unique global Parent, when a namespaced child extends \\Parent, then a hierarchy resolution step is recorded', () => {
      const session = new InMemoryIndexSession({ compactMemory: true })
      const parent = registerAnalyzed(session, 'ws:src/Parent.php', `<?php\nclass Parent {}\n`)
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends \\Parent {}\n`,
      )
      const edges = hierarchyOf(child, session)
      expect(edges).toHaveLength(1)
      expect(edges[0]?.target).toBe(symbolNamed(parent, 'Parent').id)
      expect(edges[0]?.metadata?.['reason']).toBe('php-global-namespace')
      expect(session.getResolutionSteps()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fromId: logicalIdOf(child, 'Child'),
            toId: logicalIdOf(parent, 'Parent'),
            kind: 'extends:0',
          }),
        ]),
      )
    })

    it('given a hydrated parent, when only the child is reanalyzed, then namespaced and global parents still resolve', () => {
      const first = new InMemoryIndexSession()
      const namespacedParent = registerAnalyzed(
        first,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const compact = new InMemoryIndexSession({ compactMemory: true })
      compact.hydratePersistedFile(
        {
          path: 'ws:src/Parent.php',
          projectRelativePath: 'src/Parent.php',
          language: 'php',
          contentHash: 'abc',
          workspace: 'ws',
          category: 'source',
          namespace: namespacedParent.namespace,
          namespaceSeparator: namespacedParent.namespaceSeparator,
        },
        namespacedParent.symbols,
      )
      expect(compact.getAnalysis('ws:src/Parent.php')).toBeDefined()
      expect(compact.getAnalysis('ws:src/Parent.php')?.namespace).toBe('App\\Demo')
      const namespacedChild = registerAnalyzed(
        compact,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Parent {}\n`,
      )
      expect(hierarchyOf(namespacedChild, compact)[0]?.target).toBe(
        symbolNamed(namespacedParent, 'Parent').id,
      )

      const globalFirst = new InMemoryIndexSession()
      const globalParent = registerAnalyzed(
        globalFirst,
        'ws:src/GlobalParent.php',
        `<?php\nclass Parent {}\n`,
      )
      const globalCompact = new InMemoryIndexSession({ compactMemory: true })
      globalCompact.hydratePersistedFile(
        {
          path: 'ws:src/GlobalParent.php',
          projectRelativePath: 'src/GlobalParent.php',
          language: 'php',
          contentHash: 'abc',
          workspace: 'ws',
          category: 'source',
        },
        globalParent.symbols,
      )
      expect(globalCompact.getAnalysis('ws:src/GlobalParent.php')).toBeDefined()
      expect(globalCompact.getAnalysis('ws:src/GlobalParent.php')?.namespace).toBeUndefined()
      const leadingChild = registerAnalyzed(
        globalCompact,
        'ws:src/Leading.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends \\Parent {}\n`,
      )
      expect(hierarchyOf(leadingChild, globalCompact)[0]?.target).toBe(
        symbolNamed(globalParent, 'Parent').id,
      )
    })

    it('given mixed namespaced, global, and hydrated parents, when Pass 2 runs twice, then hierarchy candidate groups are cached once', () => {
      const first = new InMemoryIndexSession()
      const hydratedParent = registerAnalyzed(
        first,
        'ws:src/Hydrated.php',
        `<?php\nclass Hydrated {}\n`,
      )
      const session = new InMemoryIndexSession({ compactMemory: true })
      session.hydratePersistedFile(
        {
          path: 'ws:src/Hydrated.php',
          projectRelativePath: 'src/Hydrated.php',
          language: 'php',
          contentHash: 'abc',
          workspace: 'ws',
          category: 'source',
        },
        hydratedParent.symbols,
      )
      expect(session.getAnalysis('ws:src/Hydrated.php')).toBeDefined()
      expect(session.getAnalysis('ws:src/Hydrated.php')?.namespace).toBeUndefined()
      registerAnalyzed(session, 'ws:src/GlobalParent.php', `<?php\nclass Parent {}\n`)
      const namespacedChild = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends \\Parent {}\n`,
      )
      const hydratedChild = registerAnalyzed(
        session,
        'ws:src/UsesHydrated.php',
        `<?php\nclass UsesHydrated extends Hydrated {}\n`,
      )
      hierarchyOf(namespacedChild, session)
      const cached = session.getAdapterState('php-hierarchy-candidate-groups')
      expect(cached).toBeDefined()
      hierarchyOf(hydratedChild, session)
      expect(session.getAdapterState('php-hierarchy-candidate-groups')).toBe(cached)
      expect(hierarchyOf(hydratedChild, session)[0]?.target).toBe(
        symbolNamed(hydratedParent, 'Hydrated').id,
      )
    })

    it('given a hierarchy clause, when Pass 2 builds relations, then candidate groups perform no filesystem I/O', () => {
      const session = new InMemoryIndexSession()
      const parent = registerAnalyzed(
        session,
        'ws:src/Parent.php',
        `<?php\nnamespace App\\Demo;\nclass Parent {}\n`,
      )
      const child = registerAnalyzed(
        session,
        'ws:src/Child.php',
        `<?php\nnamespace App\\Demo;\nclass Child extends Parent {}\n`,
      )
      const readSpy = vi.spyOn(fs, 'readFileSync')
      const existsSpy = vi.spyOn(fs, 'existsSync')
      const realpathSpy = vi.spyOn(fs, 'realpathSync')
      try {
        const edges = hierarchyOf(child, session)
        expect(readSpy).not.toHaveBeenCalled()
        expect(existsSpy).not.toHaveBeenCalled()
        expect(realpathSpy).not.toHaveBeenCalled()
        expect(edges).toHaveLength(1)
        expect(edges[0]?.target).toBe(symbolNamed(parent, 'Parent').id)
        expect(session.getAdapterState('php-hierarchy-candidate-groups')).toBeDefined()
      } finally {
        readSpy.mockRestore()
        existsSpy.mockRestore()
        realpathSpy.mockRestore()
      }
    })
  })

  describe('imported hierarchy provenance', () => {
    it('pairs each persisted EXTENDS edge with exactly one matching shared fact', () => {
      const session = new InMemoryIndexSession()
      const register = (
        filePath: string,
        content: string,
      ): ReturnType<typeof session.registerAnalysis> => {
        registerPhp(session, filePath)
        return session.registerAnalysis({
          filePath,
          analysis: baseAdapter.analyzeFile(filePath, content, { session, workspaceName: 'ws' }),
        })
      }
      const parent = register('ws:src/Base.php', '<?php\nnamespace App;\nclass Base {}')
      const child = register(
        'ws:src/Child.php',
        '<?php\nnamespace App\\Sub;\nuse App\\Base;\nclass Child extends Base {}',
      )
      const parentSymbol = parent.symbols.find((symbol) => symbol.name === 'Base')!
      const childSymbol = child.symbols.find((symbol) => symbol.name === 'Child')!

      const relations = baseAdapter.buildRelations(child, {
        session,
        resolvedImports: {
          importMap: new Map([['Base', parentSymbol.id]]),
          fileImports: ['ws:src/Base.php'],
          steps: [],
          diagnostics: [],
        },
      })

      const extendsRelation = relations.find(
        (relation: Relation) => relation.type === RelationType.Extends,
      )
      expect(extendsRelation?.target).toBe(parentSymbol.id)
      // `class Child extends Base {}` on line 4: the range is the written `extends` name.
      const nameColumn = 'class Child extends '.length
      const expectedSourceRange = {
        startLine: 4,
        startColumn: nameColumn,
        endLine: 4,
        endColumn: nameColumn + 'Base'.length,
      }
      expect(childSymbol.line).toBe(4)
      const expectedImportProvenance = {
        kind: 'import',
        requestedName: 'Base',
        resolvedTargetSymbolId: parentSymbol.id,
      }
      expect(extendsRelation?.metadata).toMatchObject({
        sourceRange: expectedSourceRange,
        importProvenance: expectedImportProvenance,
      })
      const hierarchy = session.getHierarchyFacts()
      expect(hierarchy).toHaveLength(1)
      expect(hierarchy[0]).toMatchObject({
        kind: 'extends',
        precedence: 0,
        sourceRange: expectedSourceRange,
        importProvenance: expectedImportProvenance,
      })
    })
  })

  describe('Pass 2 session isolation', () => {
    const roots: string[] = []
    afterEach(() => {
      for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
    })

    const resolveWithPsr4 = (
      autoloadDir: string,
    ): { resolved: readonly string[]; target: string } => {
      const root = mkdtempSync(join(tmpdir(), 'php-psr4-'))
      roots.push(root)
      writeFileSync(
        join(root, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'App\\': `${autoloadDir}/` } } }),
      )
      const session = new InMemoryIndexSession()
      const filePath = 'ws:main.php'
      registerPhp(session, filePath)
      const draft = baseAdapter.analyzeFile(
        filePath,
        '<?php\nuse App\\Models\\User;\nclass Main {}',
        { session, workspaceName: 'ws', codeRoot: root, repoRoot: root },
      )
      const analysis = session.registerAnalysis({ filePath, analysis: draft })
      const target = `ws:${autoloadDir}/Models/User.php`
      registerPhp(session, target)
      // Pass 2 must rely on session-prepared metadata only: remove the manifest from disk.
      rmSync(join(root, 'composer.json'))
      const resolved = baseAdapter.resolveImports(
        analysis,
        createImportResolutionContext(
          {
            session,
            qualifiedNames: new Map(),
            packageToWorkspace: new Map(),
            codeRoot: root,
            repoRoot: root,
          },
          baseAdapter,
        ),
      )
      return { resolved: resolved.fileImports, target }
    }

    it('resolves from prepared metadata after the manifest disappears from disk', () => {
      const { resolved, target } = resolveWithPsr4('src')
      expect(resolved).toEqual([target])
    })

    it('does not leak PSR-4 maps between consecutive sessions', () => {
      const first = resolveWithPsr4('src')
      const second = resolveWithPsr4('lib')
      expect(first.resolved).toEqual([first.target])
      expect(second.resolved).toEqual([second.target])
      expect(second.target).toContain('lib')
    })

    it('treats missing session metadata as unresolved instead of rereading disk', () => {
      const root = mkdtempSync(join(tmpdir(), 'php-psr4-missing-'))
      roots.push(root)
      writeFileSync(
        join(root, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } }),
      )
      const session = new InMemoryIndexSession()
      const filePath = 'ws:main.php'
      registerPhp(session, filePath)
      // Analyzed without a codeRoot, so no metadata is prepared for this session.
      const draft = baseAdapter.analyzeFile(
        filePath,
        '<?php\nuse App\\Models\\User;\nclass Main {}',
        { session, workspaceName: 'ws' },
      )
      const analysis = session.registerAnalysis({ filePath, analysis: draft })
      registerPhp(session, 'ws:src/Models/User.php')

      const resolved = baseAdapter.resolveImports(
        analysis,
        createImportResolutionContext(
          {
            session,
            qualifiedNames: new Map(),
            packageToWorkspace: new Map(),
            codeRoot: root,
            repoRoot: root,
          },
          baseAdapter,
        ),
      )

      expect(resolved.fileImports).toEqual([])
    })
  })
})

describe('PHP routine-local and module state classification', () => {
  it('keeps routine locals and static variables out of the logical surface', () => {
    const session = new InMemoryIndexSession()
    session.registerFile({
      filePath: 'ws:s.php',
      projectRelativePath: 'ws:s.php',
      language: 'php',
      contentHash: 'x',
      workspace: 'ws',
    })
    const draft = baseAdapter.analyzeFile(
      'ws:s.php',
      '<?php\nconst MODULE = 1;\nfunction run() {\n  $localVar = 1;\n  static $counter = 0;\n}\n',
      { session, workspaceName: 'ws' },
    )
    const logical = (draft.referenceFacts?.declarations ?? []).map(
      (declaration) => parseLogicalSymbol(declaration.logicalId ?? '')?.name,
    )

    expect(logical.sort()).toEqual(['MODULE', 'run'])
    expect(draft.symbols.some((symbol) => ['localVar', 'counter'].includes(symbol.name))).toBe(
      false,
    )
  })
})

describe('PhpLanguageAdapter calls, PSR-4 arrays and written hierarchy spelling', () => {
  const callsFrom = (
    filePath: string,
    content: string,
    others: readonly SymbolNode[] = [],
  ): Relation[] =>
    adapter
      .extractRelations(filePath, content, others)
      .filter((relation: Relation) => relation.type === RelationType.Calls)

  const symbolNamed = (symbols: readonly SymbolNode[], name: string): SymbolNode =>
    symbols.find((symbol) => symbol.name === name)!

  it('emits a CALLS fact for a free function call to a same-file function', () => {
    const filePath = 'ws:src/f.php'
    const content = '<?php\nfunction helper() {}\nfunction run() {\n  helper();\n}\n'
    const symbols = adapter.extractSymbols(filePath, content)

    expect(callsFrom(filePath, content)).toEqual([
      expect.objectContaining({
        source: symbolNamed(symbols, 'run').id,
        target: symbolNamed(symbols, 'helper').id,
      }),
    ])
  })

  it('emits nothing for a free call to a function that is neither imported nor in the file', () => {
    const other = adapter.extractSymbols('ws:src/other.php', '<?php\nfunction helper() {}\n')
    const content = '<?php\nfunction run() {\n  helper();\n  strlen("x");\n}\n'

    expect(callsFrom('ws:src/f.php', content, other)).toEqual([])
  })

  it('resolves self:: and static:: calls to methods of the enclosing class', () => {
    const filePath = 'ws:src/c.php'
    const content = [
      '<?php',
      'class C {',
      '  public static function a() {}',
      '  public static function b() {}',
      '  public function run() {',
      '    self::a();',
      '    static::b();',
      '  }',
      '}',
    ].join('\n')
    const symbols = adapter.extractSymbols(filePath, content)
    const run = symbolNamed(symbols, 'run')

    const targets = callsFrom(filePath, content)
      .filter((relation: Relation) => relation.source === run.id)
      .map((relation: Relation) => relation.target)
      .sort()
    expect(targets).toEqual([symbolNamed(symbols, 'a').id, symbolNamed(symbols, 'b').id].sort())
  })

  it('resolves parent:: calls to the base class method', () => {
    const base = adapter.extractSymbols(
      'ws:src/base.php',
      '<?php\nclass Base {\n  public function boot() {}\n}\n',
    )
    const filePath = 'ws:src/child.php'
    const content =
      '<?php\nclass Child extends Base {\n  public function boot() {\n    parent::boot();\n  }\n}\n'
    const symbols = adapter.extractSymbols(filePath, content)

    const calls = callsFrom(filePath, content, base)
    expect(calls).toEqual([
      expect.objectContaining({
        source: symbolNamed(symbols, 'boot').id,
        target: symbolNamed(base, 'boot').id,
      }),
    ])
  })

  it('resolves Class::method() for a class declared in the same file and ignores unknown classes', () => {
    const filePath = 'ws:src/s.php'
    const content = [
      '<?php',
      'class Util {',
      '  public static function make() {}',
      '}',
      'function run() {',
      '  Util::make();',
      '  Ghost::make();',
      '}',
    ].join('\n')
    const symbols = adapter.extractSymbols(filePath, content)

    expect(callsFrom(filePath, content)).toEqual([
      expect.objectContaining({
        source: symbolNamed(symbols, 'run').id,
        target: symbolNamed(symbols, 'make').id,
      }),
    ])
  })

  describe('composer PSR-4 arrays', () => {
    const roots: string[] = []
    afterEach(() => {
      for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
    })

    it('accepts an array of directories for one prefix and picks the indexed candidate', () => {
      const root = mkdtempSync(join(tmpdir(), 'php-psr4-array-'))
      roots.push(root)
      writeFileSync(
        join(root, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'App\\': ['src/', 'lib/'] } } }),
      )
      const session = new InMemoryIndexSession()
      const filePath = 'ws:main.php'
      session.registerFile({
        filePath,
        projectRelativePath: 'main.php',
        language: 'php',
        contentHash: 'x',
        workspace: 'ws',
      })
      const analysis = session.registerAnalysis({
        filePath,
        analysis: baseAdapter.analyzeFile(
          filePath,
          '<?php\nuse App\\Models\\User;\nclass Main {}',
          {
            session,
            workspaceName: 'ws',
            codeRoot: root,
            repoRoot: root,
          },
        ),
      })
      const target = 'ws:lib/Models/User.php'
      session.registerFile({
        filePath: target,
        projectRelativePath: 'lib/Models/User.php',
        language: 'php',
        contentHash: 'x',
        workspace: 'ws',
      })

      const resolved = baseAdapter.resolveImports(
        analysis,
        createImportResolutionContext(
          {
            session,
            qualifiedNames: new Map(),
            packageToWorkspace: new Map(),
            codeRoot: root,
            repoRoot: root,
          },
          baseAdapter,
        ),
      )

      expect(resolved.fileImports).toEqual([target])
    })
  })

  describe('hierarchy targets keep their written spelling', () => {
    const analyzeInto = (
      session: InMemoryIndexSession,
      filePath: string,
      content: string,
    ): ReturnType<InMemoryIndexSession['registerAnalysis']> => {
      session.registerFile({
        filePath,
        projectRelativePath: filePath,
        language: 'php',
        contentHash: 'x',
        workspace: 'ws',
      })
      return session.registerAnalysis({
        filePath,
        analysis: baseAdapter.analyzeFile(filePath, content, { session, workspaceName: 'ws' }),
      })
    }
    const extendsTargets = (
      session: InMemoryIndexSession,
      analysis: ReturnType<InMemoryIndexSession['registerAnalysis']>,
    ): string[] =>
      baseAdapter
        .buildRelations(analysis, {
          session,
          resolvedImports: baseAdapter.resolveImports(
            analysis,
            createImportResolutionContext(
              {
                session,
                qualifiedNames: session.getQualifiedNames(),
                packageToWorkspace: new Map(),
              },
              baseAdapter,
            ),
          ),
        })
        .filter((relation: Relation) => relation.type === RelationType.Extends)
        .map((relation: Relation) => relation.target)

    it('resolves a fully qualified parent through its namespace, not by its tail name', () => {
      const session = new InMemoryIndexSession()
      const wanted = analyzeInto(session, 'ws:src/A/Base.php', '<?php\nnamespace A;\nclass Base {}')
      analyzeInto(session, 'ws:src/B/Base.php', '<?php\nnamespace B;\nclass Base {}')
      const child = analyzeInto(
        session,
        'ws:src/Child.php',
        '<?php\nnamespace App;\nclass Child extends \\A\\Base {}',
      )

      expect(extendsTargets(session, child)).toEqual([
        wanted.symbols.find((symbol) => symbol.name === 'Base')!.id,
      ])
    })

    it('does not match an unrelated same-named import for a different qualified parent', () => {
      const session = new InMemoryIndexSession()
      analyzeInto(session, 'ws:src/B/Base.php', '<?php\nnamespace B;\nclass Base {}')
      const child = analyzeInto(
        session,
        'ws:src/Child.php',
        '<?php\nnamespace App;\nuse B\\Base;\nclass Child extends Other\\Base {}',
      )

      expect(extendsTargets(session, child)).toEqual([])
    })
  })
})

describe('PHP imported clause-name ranges', () => {
  const hierarchyRanges = (
    lang: string,
    files: Record<string, string>,
    main: string,
    importMap: (session: InMemoryIndexSession) => ReadonlyMap<string, string>,
  ): Array<{ type: string; target: string; range: unknown }> => {
    const session = new InMemoryIndexSession()
    let analysis: ReturnType<InMemoryIndexSession['registerAnalysis']> | undefined
    for (const [filePath, content] of Object.entries(files)) {
      session.registerFile({
        filePath,
        projectRelativePath: filePath,
        language: lang,
        contentHash: 'x',
        workspace: 'ws',
      })
      const registered = session.registerAnalysis({
        filePath,
        analysis: baseAdapter.analyzeFile(filePath, content, { session, workspaceName: 'ws' }),
      })
      if (filePath === main) analysis = registered
    }
    return baseAdapter
      .buildRelations(analysis!, {
        session,
        resolvedImports: {
          importMap: importMap(session),
          fileImports: [],
          steps: [],
          diagnostics: [],
        },
      })
      .filter((relation) => relation.metadata?.['importProvenance'] !== undefined)
      .map((relation) => ({
        type: relation.type,
        target: relation.target,
        range: relation.metadata?.['sourceRange'],
      }))
  }
  const idOf = (session: InMemoryIndexSession, file: string, name: string): string =>
    session.findSymbolsByFile(file).find((symbol) => symbol.name === name)!.id
  const at = (line: number, text: string, needle: string) => {
    const column = text.indexOf(needle)
    return {
      startLine: line,
      startColumn: column,
      endLine: line,
      endColumn: column + needle.length,
    }
  }

  it('records the written-name range for implements and trait edges', () => {
    const classLine = 'class C implements I {'
    const useLine = '  use T;'
    const edges = hierarchyRanges(
      'php',
      {
        'ws:I.php': '<?php\nnamespace Iface;\ninterface I {}\n',
        'ws:T.php': '<?php\nnamespace Traits;\ntrait T {}\n',
        'ws:C.php': `<?php\nuse Iface\\I;\nuse Traits\\T;\n${classLine}\n${useLine}\n}\n`,
      },
      'ws:C.php',
      (session) =>
        new Map([
          ['I', idOf(session, 'ws:I.php', 'I')],
          ['T', idOf(session, 'ws:T.php', 'T')],
        ]),
    )

    expect(edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: RelationType.Implements,
          range: at(4, classLine, 'I'),
        }),
        expect.objectContaining({
          type: RelationType.UsesType,
          range: at(5, useLine, 'T'),
        }),
      ]),
    )
  })
})

describe('PHP structural boundary regressions', () => {
  const analyze = (filePath: string, content: string) => {
    const session = new InMemoryIndexSession()
    session.registerFile({
      filePath,
      projectRelativePath: filePath,
      language: 'php',
      contentHash: 'x',
      workspace: 'ws',
    })
    return baseAdapter.analyzeFile(filePath, content, { session, workspaceName: 'ws' })
  }
  const callerName = (draft: ReturnType<typeof analyze>, call: string): string | undefined => {
    const fact = draft.callFacts.find((item) => item.name === call)
    return draft.symbols.find((symbol) => symbol.id === fact?.callerSymbolId)?.name
  }

  it('keeps the method as caller after a method-local assignment', () => {
    const draft = analyze(
      'ws:c.php',
      '<?php\nclass C {\n  public function doWork() {\n    $x = helper();\n    after();\n  }\n}\n',
    )

    expect(callerName(draft, 'helper')).toBe('doWork')
    expect(callerName(draft, 'after')).toBe('doWork')
    expect(draft.symbols.map((symbol) => symbol.name)).not.toContain('x')
  })

  it('keeps distinct owners and column-correct callers for compact one-line classes', () => {
    const draft = analyze(
      'ws:compact.php',
      '<?php\nclass A { function a() { x(); } } class B { function b() { y(); } }\n',
    )
    const ownerOf = (method: string): string | undefined => {
      const symbol = draft.symbols.find((item) => item.name === method)
      return draft.symbols.find((item) => item.id === symbol?.parentId)?.name
    }

    expect(ownerOf('a')).toBe('A')
    expect(ownerOf('b')).toBe('B')
    expect(callerName(draft, 'x')).toBe('a')
    expect(callerName(draft, 'y')).toBe('b')
  })

  it('does not let braces or keywords inside strings and heredocs change structure', () => {
    const draft = analyze(
      'ws:look.php',
      [
        '<?php',
        'class C {',
        '  public function m() {',
        '    $s = "} class Fake { function f() {";',
        '    $h = <<<EOT',
        '} class Other { function g() {',
        'EOT;',
        '    z();',
        '  }',
        '}',
      ].join('\n'),
    )

    expect(draft.symbols.map((symbol) => symbol.name).sort()).toEqual(['C', 'm'])
    expect(callerName(draft, 'z')).toBe('m')
  })
})

describe('PHP framework loader families', () => {
  interface LoaderFamily {
    readonly name: string
    readonly filePath: string
    readonly call: string
    readonly targetPath: string
    readonly targetCode: string
  }
  const klass = (name: string): string => `<?php\nclass ${name} { public function go(): void {} }`
  const families: readonly LoaderFamily[] = [
    {
      name: 'CakePHP ClassRegistry::init',
      filePath: 'php-app:app/controllers/posts_controller.php',
      call: "ClassRegistry::init('Article');",
      targetPath: 'php-app:app/models/article.php',
      targetCode: klass('Article'),
    },
    {
      name: 'CakePHP App::import',
      filePath: 'php-app:app/controllers/posts_controller.php',
      call: "App::import('Model', 'Article');",
      targetPath: 'php-app:app/models/article.php',
      targetCode: klass('Article'),
    },
    {
      name: 'CodeIgniter load->helper',
      filePath: 'ci:application/controllers/ctrl.php',
      call: "$this->load->helper('url');",
      targetPath: 'ci:application/helpers/url_helper.php',
      targetCode: '<?php\nfunction site_url() {}',
    },
    {
      name: 'Laravel resolve()',
      filePath: 'laravel:app/Http/PostController.php',
      call: 'resolve(App\\Services\\Mailer::class);',
      targetPath: 'laravel:src/App/Services/Mailer.php',
      targetCode: klass('Mailer'),
    },
    {
      name: 'Laravel app()',
      filePath: 'laravel:app/Http/PostController.php',
      call: 'app(App\\Services\\Mailer::class);',
      targetPath: 'laravel:src/App/Services/Mailer.php',
      targetCode: klass('Mailer'),
    },
    {
      name: 'Symfony $this->get()',
      filePath: 'symfony:src/Controller/PostController.php',
      call: '$this->get(App\\Service\\Mailer::class);',
      targetPath: 'symfony:src/App/Service/Mailer.php',
      targetCode: klass('Mailer'),
    },
    {
      name: 'Yii::createObject',
      filePath: 'yii:protected/controllers/PostController.php',
      call: 'Yii::createObject(App\\Services\\Mailer::class);',
      targetPath: 'yii:src/App/Services/Mailer.php',
      targetCode: klass('Mailer'),
    },
    {
      name: 'Zend_Loader::loadClass',
      filePath: 'zend:library/PostController.php',
      call: "Zend_Loader::loadClass('Mailer');",
      targetPath: 'zend:src/Mailer.php',
      targetCode: klass('Mailer'),
    },
  ]
  const host = (body: string): string =>
    `<?php\nclass Host {\n  public function run() {\n${body}\n  }\n}\n`
  const importsOf = (family: LoaderFamily, content: string): string[] =>
    adapter
      .extractRelations(
        family.filePath,
        content,
        adapter.extractSymbols(family.targetPath, family.targetCode),
        new Map(),
      )
      .filter((relation: Relation) => relation.type === RelationType.Imports)
      .map((relation: Relation) => relation.target)

  it.each(families)('$name: a real call imports the indexed target', (family) => {
    expect(importsOf(family, host(`    ${family.call}`))).toEqual([family.targetPath])
  })

  it.each(families)('$name: a call without an indexed target imports nothing', (family) => {
    const relations = adapter
      .extractRelations(family.filePath, host(`    ${family.call}`), [], new Map())
      .filter((relation: Relation) => relation.type === RelationType.Imports)

    expect(relations).toEqual([])
  })

  it.each(families)(
    '$name: the same text in a comment, string and heredoc imports nothing',
    (family) => {
      const decoys = [
        `    // ${family.call}`,
        `    /* ${family.call} */`,
        `    $text = "${family.call.replaceAll('"', '')}";`,
        '    $doc = <<<EOT',
        family.call,
        'EOT;',
      ].join('\n')

      expect(importsOf(family, host(decoys))).toEqual([])
    },
  )

  it('Drupal::service never invents a target for a service id', () => {
    const family: LoaderFamily = {
      name: 'Drupal::service',
      filePath: 'drupal:modules/custom/src/Controller.php',
      call: "\\Drupal::service('foo.bar');",
      targetPath: 'drupal:src/FooBar.php',
      targetCode: klass('FooBar'),
    }

    expect(importsOf(family, host(`    ${family.call}`))).toEqual([])
  })

  describe('PHP package resolution hardening', () => {
    let tempDir: string

    afterEach(() => {
      if (tempDir !== undefined) rmSync(tempDir, { recursive: true, force: true })
    })

    it('Scenario: Prepare parses composer.json once and autoload and autoload-dev share a prefix', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-prep-once-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({
          name: 'fixture/pkg',
          autoload: { 'psr-4': { 'App\\': 'src/' } },
          'autoload-dev': { 'psr-4': { 'App\\': 'tests/' } },
        }),
      )

      const session = new InMemoryIndexSession()
      baseAdapter.packageResolution.prepare?.({
        session,
        workspaces: [{ name: 'ws', codeRoot: tempDir }],
        projectRoot: tempDir,
      })

      // Delete manifest from disk
      rmSync(join(tempDir, 'composer.json'))

      // Prepared state has both src/ and tests/ in order
      const state = session.getAdapterState<{
        psr4ByCodeRoot: Map<string, Array<[string, string]>>
      }>('php-resolution-metadata')
      const canonicalTemp = realpathSync(tempDir)
      const entries = state?.psr4ByCodeRoot.get(tempDir)
      expect(entries).toBeDefined()
      expect(entries).toEqual([
        ['App\\', toPortableGraphPath(join(canonicalTemp, 'src'))],
        ['App\\', toPortableGraphPath(join(canonicalTemp, 'tests'))],
      ])
    })

    it('Scenario: Candidates follow the longest prefix first', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-longest-prefix-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({
          name: 'fixture/pkg',
          autoload: {
            'psr-4': {
              'App\\': 'src/',
              'App\\Http\\': 'src/Http/',
            },
          },
        }),
      )

      const session = new InMemoryIndexSession()
      session.registerFile({
        filePath: 'pkg:src/Http/Kernel.php',
        projectRelativePath: 'src/Http/Kernel.php',
        language: 'php',
        contentHash: 'hash',
        workspace: 'pkg',
      })
      session.registerFile({
        filePath: 'app:main.php',
        projectRelativePath: 'main.php',
        language: 'php',
        contentHash: 'hash',
        workspace: 'app',
      })

      baseAdapter.packageResolution.prepare?.({
        session,
        workspaces: [
          { name: 'pkg', codeRoot: tempDir },
          { name: 'app', codeRoot: tempDir },
        ],
        projectRoot: tempDir,
      })

      const surface = baseAdapter.packageResolution.entrySurface({
        session,
        packageRoot: '',
        workspaces: ['pkg'],
        packageName: 'fixture/pkg',
        specifier: 'App\\Http\\Kernel',
      })

      // The candidate for App\Http\ comes before the one for App\
      expect(surface[0]?.filePath).toBe('pkg:src/Http/Kernel.php')

      // In import resolution, only the first candidate that is an indexed file is imported
      const draft = baseAdapter.analyzeFile(
        'app:main.php',
        '<?php\nuse App\\Http\\Kernel;\n$k = new Kernel();\n',
        { session, workspaceName: 'app' },
      )
      const analysis: FileAnalysis = {
        fileId: 2,
        filePath: 'app:main.php',
        projectRelativePath: 'main.php',
        contentHash: 'hash',
        workspace: 'app',
        language: 'php',
        symbols: draft.symbols,
        imports: draft.imports,
        bindingFacts: draft.bindingFacts,
        callFacts: draft.callFacts,
      }

      const resolved = baseAdapter.resolveImports(
        analysis,
        createImportResolutionContext(
          {
            session,
            packageToWorkspace: new Map([['fixture/pkg', 'pkg']]),
          },
          baseAdapter,
        ),
      )

      expect(resolved.fileImports).toEqual(['pkg:src/Http/Kernel.php'])
    })

    it('Scenario: Own PSR-4 fallback without a Composer name', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-own-psr4-'))
      // No name in composer.json
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({
          autoload: { 'psr-4': { 'App\\': 'src/' } },
        }),
      )

      const session = new InMemoryIndexSession()
      session.registerFile({
        filePath: 'ws:src/Models/User.php',
        projectRelativePath: 'src/Models/User.php',
        language: 'php',
        contentHash: 'hash',
        workspace: 'ws',
      })
      session.registerFile({
        filePath: 'ws:src/Main.php',
        projectRelativePath: 'src/Main.php',
        language: 'php',
        contentHash: 'hash',
        workspace: 'ws',
      })

      baseAdapter.packageResolution.prepare?.({
        session,
        workspaces: [{ name: 'ws', codeRoot: tempDir }],
        projectRoot: tempDir,
      })

      const draft = baseAdapter.analyzeFile(
        'ws:src/Main.php',
        '<?php\nuse App\\Models\\User;\n$u = new User();\n',
        { session, workspaceName: 'ws', codeRoot: tempDir, repoRoot: tempDir },
      )
      const analysis: FileAnalysis = {
        fileId: 2,
        filePath: 'ws:src/Main.php',
        projectRelativePath: 'src/Main.php',
        contentHash: 'hash',
        workspace: 'ws',
        language: 'php',
        symbols: draft.symbols,
        imports: draft.imports,
        bindingFacts: draft.bindingFacts,
        callFacts: draft.callFacts,
      }

      const resolved = baseAdapter.resolveImports(
        analysis,
        createImportResolutionContext(
          {
            session,
            packageToWorkspace: new Map(),
            codeRoot: tempDir,
            repoRoot: tempDir,
          },
          baseAdapter,
        ),
      )

      expect(resolved.fileImports).toEqual(['ws:src/Models/User.php'])
    })

    it('Scenario: Own PSR-4 fallback never returns a test file for production code', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-test-dev-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({
          autoload: { 'psr-4': { 'App\\': 'src/' } },
          'autoload-dev': { 'psr-4': { 'App\\': 'tests/' } },
        }),
      )

      const session = new InMemoryIndexSession()
      session.registerFile({
        filePath: 'ws:tests/UserTest.php',
        projectRelativePath: 'tests/UserTest.php',
        language: 'php',
        contentHash: 'hash',
        workspace: 'ws',
        category: 'test',
      })
      session.registerFile({
        filePath: 'ws:src/Main.php',
        projectRelativePath: 'src/Main.php',
        language: 'php',
        contentHash: 'hash',
        workspace: 'ws',
      })

      baseAdapter.packageResolution.prepare?.({
        session,
        workspaces: [{ name: 'ws', codeRoot: tempDir }],
        projectRoot: tempDir,
      })

      // Production file imports UserTest
      const prodDraft = baseAdapter.analyzeFile(
        'ws:src/Main.php',
        '<?php\nuse App\\UserTest;\n$u = new UserTest();\n',
        { session, workspaceName: 'ws', codeRoot: tempDir, repoRoot: tempDir },
      )
      const prodAnalysis: FileAnalysis = {
        fileId: 2,
        filePath: 'ws:src/Main.php',
        projectRelativePath: 'src/Main.php',
        contentHash: 'hash',
        workspace: 'ws',
        language: 'php',
        symbols: prodDraft.symbols,
        imports: prodDraft.imports,
        bindingFacts: prodDraft.bindingFacts,
        callFacts: prodDraft.callFacts,
      }

      const prodResolved = baseAdapter.resolveImports(
        prodAnalysis,
        createImportResolutionContext(
          {
            session,
            codeRoot: tempDir,
            repoRoot: tempDir,
          },
          baseAdapter,
        ),
      )
      // Production file cannot import autoload-dev test file
      expect(prodResolved.fileImports).toEqual([])

      // But a test file CAN import it
      session.registerFile({
        filePath: 'ws:tests/OtherTest.php',
        projectRelativePath: 'tests/OtherTest.php',
        language: 'php',
        contentHash: 'hash',
        workspace: 'ws',
        category: 'test',
      })
      const testDraft = baseAdapter.analyzeFile(
        'ws:tests/OtherTest.php',
        '<?php\nuse App\\UserTest;\n$u = new UserTest();\n',
        { session, workspaceName: 'ws', codeRoot: tempDir, repoRoot: tempDir },
      )
      const testAnalysis: FileAnalysis = {
        fileId: 3,
        filePath: 'ws:tests/OtherTest.php',
        projectRelativePath: 'tests/OtherTest.php',
        contentHash: 'hash',
        workspace: 'ws',
        language: 'php',
        symbols: testDraft.symbols,
        imports: testDraft.imports,
        bindingFacts: testDraft.bindingFacts,
        callFacts: testDraft.callFacts,
      }

      const testResolved = baseAdapter.resolveImports(
        testAnalysis,
        createImportResolutionContext(
          {
            session,
            codeRoot: tempDir,
            repoRoot: tempDir,
          },
          baseAdapter,
        ),
      )
      expect(testResolved.fileImports).toEqual(['ws:tests/UserTest.php'])
    })

    it('Scenario: composer.json without a name is skipped for identity', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-nameless-'))
      writeFileSync(join(tempDir, 'composer.json'), JSON.stringify({ name: 'parent/pkg' }))
      const subDir = join(tempDir, 'sub')
      mkdirSync(subDir, { recursive: true })
      writeFileSync(
        join(subDir, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'Sub\\': 'src/' } } }),
      )

      const skippedMessages: string[] = []
      const report = (msg: string) => skippedMessages.push(msg)

      const identity = baseAdapter.packageResolution.identity(subDir, tempDir, report)
      expect(identity?.name).toBe('parent/pkg')
      expect(skippedMessages).toHaveLength(1)
      expect(skippedMessages[0]).toContain('Package manifest skipped (no identity):')
    })

    it('Scenario: standalone nameless composer.json without a named ancestor reports a skipped diagnostic', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-standalone-nameless-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } }),
      )

      const skippedMessages: string[] = []
      const identity = baseAdapter.packageResolution.identity(tempDir, tempDir, (msg) =>
        skippedMessages.push(msg),
      )

      expect(identity).toBeUndefined()
      expect(skippedMessages).toHaveLength(1)
      expect(skippedMessages[0]).toContain('Package manifest skipped (no identity):')
    })

    it('Scenario: Composer root manifest spanning nested workspaces resolves PSR-4 file to owning child workspace', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-nested-surface-'))
      const appDir = join(tempDir, 'app')
      const appWebDir = join(appDir, 'webroot')
      mkdirSync(join(appDir, 'src', 'Service'), { recursive: true })
      mkdirSync(appWebDir, { recursive: true })
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({
          name: 'acme/mono',
          autoload: { 'psr-4': { 'App\\': 'app/src/' } },
        }),
      )

      const session = new InMemoryIndexSession()
      session.registerFile({
        filePath: 'app:src/Service/Mailer.php',
        projectRelativePath: 'app/src/Service/Mailer.php',
        language: 'php',
        contentHash: 'h',
        workspace: 'app',
        category: 'source',
      })

      baseAdapter.packageResolution.prepare({
        session,
        workspaces: [
          { name: 'root', codeRoot: tempDir, repoRoot: tempDir },
          { name: 'app', codeRoot: appDir, repoRoot: tempDir },
          { name: 'app-web', codeRoot: appWebDir, repoRoot: tempDir },
        ],
        projectRoot: tempDir,
      })

      const entries = baseAdapter.packageResolution.entrySurface({
        specifier: 'App\\Service\\Mailer',
        packageName: 'acme/mono',
        packageRoot: tempDir,
        workspaces: ['app', 'app-web', 'root'],
        session,
      })

      expect(entries[0]?.filePath).toBe('app:src/Service/Mailer.php')
    })

    it('Scenario: Prepare prefers named composer.json over nearest nameless composer.json', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-prefer-named-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({
          name: 'parent/pkg',
          autoload: { 'psr-4': { 'Parent\\': 'src/' } },
        }),
      )
      const subDir = join(tempDir, 'sub')
      mkdirSync(subDir, { recursive: true })
      writeFileSync(
        join(subDir, 'composer.json'),
        JSON.stringify({
          autoload: { 'psr-4': { 'Sub\\': 'src/' } },
        }),
      )

      const session = new InMemoryIndexSession()
      baseAdapter.packageResolution.prepare?.({
        session,
        workspaces: [{ name: 'sub-ws', codeRoot: subDir, repoRoot: tempDir }],
        projectRoot: tempDir,
      })

      const owners =
        session.getAdapterState<readonly { workspace: string; packageName: string }[]>(
          'php-package-owners',
        )
      expect(owners).toEqual([{ workspace: 'sub-ws', codeRoot: subDir, packageName: 'parent/pkg' }])
    })

    it('Scenario: entrySurface performs no filesystem access during Pass 2', () => {
      tempDir = mkdtempSync(join(tmpdir(), 'php-no-io-entry-surface-'))
      writeFileSync(
        join(tempDir, 'composer.json'),
        JSON.stringify({
          name: 'fixture/pkg',
          autoload: { 'psr-4': { 'App\\': 'src/' } },
        }),
      )

      const session = new InMemoryIndexSession()
      baseAdapter.packageResolution.prepare?.({
        session,
        workspaces: [{ name: 'pkg', codeRoot: tempDir, repoRoot: tempDir }],
        projectRoot: tempDir,
      })

      const fsSpy = vi.spyOn(fs, 'realpathSync')
      try {
        const surface = baseAdapter.packageResolution.entrySurface({
          session,
          packageRoot: '',
          workspaces: ['pkg'],
          packageName: 'fixture/pkg',
          specifier: 'App\\Models\\User',
        })
        expect(surface).toBeDefined()
        expect(fsSpy).not.toHaveBeenCalled()
      } finally {
        fsSpy.mockRestore()
      }
    })
  })
})

function registerPhpTestFile(session: InMemoryIndexSession, filePath: string): void {
  session.registerFile({
    filePath,
    projectRelativePath: filePath,
    language: 'php',
    contentHash: 'abc',
    workspace: 'ws',
  })
}

describe('PHP direct and nested member semantics (Task 2.7)', () => {
  it('Scenario: Direct and nested declarations retain their own semantics', () => {
    const session = new InMemoryIndexSession()
    registerPhpTestFile(session, 'ws:src/members.php')
    const code = `<?php
namespace App;

interface Greeter {
  public function greet(): string;
}

trait LoggerTrait {
  public function log(string $msg): void {}
}

enum Status {
  case Active;
  case Inactive;
}

class Service implements Greeter {
  use LoggerTrait;

  public const TIMEOUT = 30;
  private string $name;

  public function __construct(string $name) {
    $this->name = $name;
  }

  public function greet(): string {
    // Nested anonymous class with its own method
    $helper = new class {
      public function innerMethod(): int { return 42; }
    };
    return "Hello " . $this->name;
  }

  /* Multiline comment
     before static modifier */
  public static
  function createDefault(): self {
    return new self("default");
  }
}
`
    const draft = baseAdapter.analyzeFile('ws:src/members.php', code, {
      session,
      workspaceName: 'ws',
    })

    const typeInfos = (
      draft.parserState as unknown as {
        typeInfos: Array<{
          name: string
          methodsByName: Record<string, string>
          memberSymbolIds: readonly string[]
          memberFormsById: Record<string, { kind: MemberKind; dispatch?: MemberDispatch }>
        }>
      }
    ).typeInfos

    const serviceInfo = typeInfos.find((t) => t.name === 'Service')
    expect(serviceInfo).toBeDefined()
    expect(serviceInfo?.methodsByName['greet']).toBeDefined()
    expect(serviceInfo?.methodsByName['createDefault']).toBeDefined()
    expect(serviceInfo?.methodsByName['__construct']).toBeDefined()

    // Service methods should NOT include innerMethod from the nested anonymous class
    expect(serviceInfo?.methodsByName['innerMethod']).toBeUndefined()

    const constructId = serviceInfo!.methodsByName['__construct']!
    const greetId = serviceInfo!.methodsByName['greet']!
    const createDefaultId = serviceInfo!.methodsByName['createDefault']!

    expect(serviceInfo!.memberFormsById[constructId]?.kind).toBe(MemberKind.Constructor)
    expect(serviceInfo!.memberFormsById[greetId]?.kind).toBe(MemberKind.Method)
    expect(serviceInfo!.memberFormsById[greetId]?.dispatch).toBe(MemberDispatch.Instance)
    expect(serviceInfo!.memberFormsById[createDefaultId]?.kind).toBe(MemberKind.Method)
    expect(serviceInfo!.memberFormsById[createDefaultId]?.dispatch).toBe(MemberDispatch.Static)

    // Enum check
    const statusInfo = typeInfos.find((t) => t.name === 'Status')
    expect(statusInfo).toBeDefined()
    expect(statusInfo?.memberSymbolIds.length).toBe(2)

    // Interface check
    const greeterInfo = typeInfos.find((t) => t.name === 'Greeter')
    expect(greeterInfo).toBeDefined()
    expect(greeterInfo?.methodsByName['greet']).toBeDefined()
  })
})

describe('PHP structural bounds and compact parser state (Task 2.8)', () => {
  it('Scenario: Large class body is not traversed per method and retains no routine source', () => {
    const session = new InMemoryIndexSession()
    registerPhpTestFile(session, 'ws:src/large.php')
    const counts = new Map<StructuralWorkKind, number>()
    const observer: StructuralWorkObserver = {
      record(kind): void {
        counts.set(kind, (counts.get(kind) ?? 0) + 1)
      },
    }
    const adapter = new PhpLanguageAdapter()
    setStructuralWorkObserverForTesting(adapter, observer)

    // Generate 400 methods with unique bodies and routine body markers
    const methods = Array.from({ length: 400 }, (_, i) => {
      return `  public function action${i}() {
    $a = 1;
    $b = 2;
    $c = $a + $b;
    // UNIQUE_BODY_MARKER_${i}
    return $c;
  }`
    }).join('\n')

    const code = `<?php
namespace App;

class LargeController {
${methods}
}
`
    const draft = adapter.analyzeFile('ws:src/large.php', code, {
      session,
      workspaceName: 'ws',
    })

    const parserState = draft.parserState as unknown as {
      kind: string
      typeInfos: Array<{
        name: string
        memberSymbolIds: readonly string[]
        methodsByName: Record<string, string>
      }>
      scopes?: unknown
    }

    expect(parserState.kind).toBe('php')
    // scopes must be absent from newly produced parser state
    expect('scopes' in parserState).toBe(false)

    // Serialized parser state must NOT retain routine body text
    const serialized = JSON.stringify(parserState)
    expect(serialized.includes('UNIQUE_BODY_MARKER_')).toBe(false)

    // Confirm that 400 methods were extracted
    const controller = parserState.typeInfos.find((t) => t.name === 'LargeController')
    expect(controller).toBeDefined()
    expect(controller?.memberSymbolIds.length).toBe(400)
    expect(Object.keys(controller?.methodsByName ?? {}).length).toBe(400)
    // The declaration list plus its two structural children are visited once; method bodies are never entered.
    expect(counts.get('owner-member-node-visited')).toBe(402)

    // Body growth comparison: 400 methods with small bodies must yield the EXACT same owner-member-node-visited count
    const smallCounts = new Map<StructuralWorkKind, number>()
    const smallObserver: StructuralWorkObserver = {
      record(kind): void {
        smallCounts.set(kind, (smallCounts.get(kind) ?? 0) + 1)
      },
    }
    const smallAdapter = new PhpLanguageAdapter()
    setStructuralWorkObserverForTesting(smallAdapter, smallObserver)
    const smallMethods = Array.from(
      { length: 400 },
      (_, i) => `  public function action${i}() { return 1; }`,
    ).join('\n')
    const smallCode = `<?php\nnamespace App;\nclass SmallController {\n${smallMethods}\n}\n`
    registerPhpTestFile(session, 'ws:src/small.php')
    smallAdapter.analyzeFile('ws:src/small.php', smallCode, {
      session,
      workspaceName: 'ws',
    })
    expect(smallCounts.get('owner-member-node-visited')).toBe(402)
    expect(counts.get('owner-member-node-visited')).toBe(
      smallCounts.get('owner-member-node-visited'),
    )
  })
})

describe('PHP complete output parity (Task 2.9)', () => {
  it('Scenario: Indexed and baseline semantics are equivalent across analysis artifacts', () => {
    const session = new InMemoryIndexSession()
    registerPhpTestFile(session, 'ws:src/sample.php')

    const code = `<?php
namespace App\\Http;

use App\\Models\\User;
use App\\Services\\AuthService as Auth;

class LoginController {
  private Auth $auth;

  public function __construct(Auth $auth) {
    $this->auth = $auth;
  }

  public function login(string $email, string $password): bool {
    $user = User::findByEmail($email);
    if (!$user) {
      return false;
    }
    return $this->auth->verify($user, $password);
  }
}
`
    const draft = baseAdapter.analyzeFile('ws:src/sample.php', code, {
      session,
      workspaceName: 'ws',
    })

    // Complete normalized symbol parity: exact names and kinds
    const symbolSummaries = draft.symbols.map((s) => ({ name: s.name, kind: s.kind }))
    expect(symbolSummaries).toEqual([
      { name: 'LoginController', kind: SymbolKind.Class },
      { name: 'auth', kind: SymbolKind.Property },
      { name: '__construct', kind: SymbolKind.Method },
      { name: 'login', kind: SymbolKind.Method },
    ])

    // Complete normalized import parity
    expect(draft.imports).toEqual([
      {
        specifier: 'App\\Models\\User',
        localName: 'User',
        originalName: 'User',
        isRelative: false,
        kind: 'named',
      },
      {
        specifier: 'App\\Services\\AuthService',
        localName: 'Auth',
        originalName: 'AuthService',
        isRelative: false,
        kind: 'named',
      },
    ])

    // TypeInfos accurately populated
    const parserState = draft.parserState as unknown as {
      typeInfos: Array<{
        name: string
        methodsByName: Record<string, string>
        memberSymbolIds: readonly string[]
      }>
    }
    const info = parserState.typeInfos.find((t) => t.name === 'LoginController')
    expect(info).toBeDefined()
    expect(info?.methodsByName['__construct']).toBeDefined()
    expect(info?.methodsByName['login']).toBeDefined()

    // Complete call facts parity with exact scopes
    const callSummaries = draft.callFacts?.map((c) => ({
      name: c.name,
      form: c.form,
      scopeId: c.scopeId,
      receiverName: c.receiverName,
    }))
    expect(callSummaries).toEqual([
      {
        name: 'findByEmail',
        form: 'static',
        scopeId: info?.methodsByName['login'],
        receiverName: 'User',
      },
      {
        name: 'verify',
        form: 'member',
        scopeId: info?.methodsByName['login'],
        receiverName: 'auth',
      },
    ])
  })

  describe('Parser-owned resource registration', () => {
    it('registers SgRoot into session.parserResources and leaves no keepalive in session state', () => {
      const phpAdapter = new PhpLanguageAdapter()
      const session = new InMemoryIndexSession()
      const draft = phpAdapter.analyzeFile('file.php', '<?php function test() {}', {
        session,
        workspaceName: 'ws',
      })

      expect(draft.symbols.length).toBe(1)
      expect(session.parserResources.size).toBe(1)
      expect(session.getAdapterState('napi-keepalive')).toBeUndefined()

      const closeResult = session.parserResources.close()
      expect(closeResult.registered).toBe(1)
      expect(session.parserResources.size).toBe(0)
    })
  })
})

describe('symbol contracts', () => {
  const analyze = (filePath: string, content: string) => {
    const session = new InMemoryIndexSession()
    session.registerFile({
      filePath,
      projectRelativePath: filePath,
      language: 'php',
      contentHash: 'x',
      workspace: 'ws',
    })
    return baseAdapter.analyzeFile(filePath, content, { session, workspaceName: 'ws' })
  }

  it('Given header PHPDoc and @return/@throws, When analyzed, Then description supplements and namespace throws dedup', () => {
    const draft = analyze(
      'ws:src/Repo.php',
      [
        '<?php',
        '/**',
        ' * App domain helpers.',
        ' */',
        'namespace App\\Domain;',
        '',
        'use App\\Domain\\NotFoundError;',
        '',
        'class Repo {',
        '  /**',
        '   * @return ?Change',
        '   * @throws \\App\\Domain\\NotFoundError',
        '   */',
        '  public function load($id) {',
        '    throw new NotFoundError();',
        '  }',
        '}',
        '',
        'class Change {}',
        'class NotFoundError extends \\Exception {}',
      ].join('\n'),
    )
    const load = draft.symbols.find((symbol) => symbol.name === 'load')!
    const principal = draft.returnPrincipalFacts?.find((fact) => fact.symbolId === load.id)
    const ctorCall = draft.callFacts.find((fact) => fact.name === 'NotFoundError')

    expect(draft.fileDescription).toBe('App domain helpers.')
    expect(load.returnTypeText).toBe('?Change')
    expect(load.returnTypeSupplement).toBe('?Change')
    expect(principal).toMatchObject({ typeName: 'Change', requiresUnwrap: false })
    expect(load.throwsText).toBe('NotFoundError')
    expect(load.throwsText?.split(', ')).toHaveLength(1)
    expect(ctorCall?.isDirectThrowOperand).toBe(true)
  })

  it('Given never-reassigned $var = call(), When analyzed, Then CallInitialized emits; reassignment suppresses', () => {
    const draft = analyze(
      'ws:src/assign.php',
      [
        '<?php',
        'function assign_ok() {',
        '  $x = helper();',
        '  return $x;',
        '}',
        'function assign_re() {',
        '  $x = helper();',
        '  $x = other();',
        '  return $x;',
        '}',
        'function helper() { return 1; }',
        'function other() { return 2; }',
      ].join('\n'),
    )
    const okCall = draft.callFacts.find(
      (fact) =>
        fact.name === 'helper' &&
        fact.callerSymbolId === draft.symbols.find((symbol) => symbol.name === 'assign_ok')?.id,
    )
    const reCalls = draft.callFacts.filter(
      (fact) =>
        fact.callerSymbolId === draft.symbols.find((symbol) => symbol.name === 'assign_re')?.id,
    )

    expect(okCall?.assignedBindingName).toBe('x')
    expect(
      draft.bindingFacts.some(
        (fact) => fact.sourceKind === BindingSourceKind.CallInitialized && fact.name === 'x',
      ),
    ).toBe(true)
    expect(reCalls.every((fact) => fact.assignedBindingName === undefined)).toBe(true)
  })

  it('Given ?Change and Change|null returns, When analyzed, Then ReturnType targets terminal Change', () => {
    const draft = analyze(
      'ws:src/Returns.php',
      [
        '<?php',
        'class Change {}',
        'function nullable(): ?Change { return null; }',
        'function union_null(): Change|null { return null; }',
      ].join('\n'),
    )
    const returnFacts = draft.bindingFacts.filter(
      (fact) => fact.sourceKind === BindingSourceKind.ReturnType,
    )

    expect(returnFacts.some((fact) => fact.targetName === 'Change')).toBe(true)
    expect(returnFacts.every((fact) => fact.targetName !== '?Change')).toBe(true)
    expect(returnFacts.every((fact) => fact.targetName !== 'Change|null')).toBe(true)
    expect(returnFacts.every((fact) => fact.targetName?.toLowerCase() !== 'null')).toBe(true)
  })
})
