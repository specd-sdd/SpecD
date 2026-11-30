import { type FileNode } from './file-node.js'
import { type DocumentNode } from './document-node.js'
import { type SymbolNode } from './symbol-node.js'
import { type ImportDeclaration } from './import-declaration.js'
import { type BindingFact } from './binding-fact.js'
import {
  type CallFact,
  type ReturnPrincipalReferenceFact,
  type ThrowTypeFact,
} from './call-fact.js'
import { type QualifiedReferenceFact } from './qualified-reference-fact.js'
import { type ReferenceFacts } from './symbol-reference.js'

/**
 * ParserState allows adapters to preserve small, compact, per-file parser-specific
 * runtime facts between Pass 1 and Pass 2.
 */
export interface ParserState {
  readonly kind: string
  readonly [key: string]: unknown
}

/**
 * AdapterSessionState allows adapters to share small, deterministic run-scoped
 * caches across files in the same indexing run.
 */
export interface AdapterSessionState {
  readonly kind: string
  readonly [key: string]: unknown
}

/**
 * Represents the complete compact result of one adapter analysis pass over one file.
 */
export interface FileAnalysisDraft {
  readonly language: string
  readonly namespace?: string
  /** Separator joining `namespace` and a symbol name in qualified names; defaults to `.`. */
  readonly namespaceSeparator?: string
  /** Optional cleaned file-level documentation extracted by the language adapter. */
  readonly fileDescription?: string | undefined
  readonly fileNode?: FileNode
  readonly documentNode?: DocumentNode
  readonly symbols: readonly SymbolNode[]
  readonly imports: readonly ImportDeclaration[]
  readonly bindingFacts: readonly BindingFact[]
  readonly callFacts: readonly CallFact[]
  /** Optional adapter-emitted unwrapped principal return-type reference facts. */
  readonly returnPrincipalFacts?: readonly ReturnPrincipalReferenceFact[] | undefined
  /** Optional adapter-emitted throw error-type reference facts. */
  readonly throwFacts?: readonly ThrowTypeFact[] | undefined
  /** Optional language-semantic reference facts, additive to legacy nodes and relations. */
  readonly referenceFacts?: ReferenceFacts
  /** Optional syntactic evidence of `qualifier.name` references (see QualifiedReferenceFact). */
  readonly qualifiedReferenceFacts?: readonly QualifiedReferenceFact[]
  readonly parserState?: ParserState
}

/**
 * Represents the registered file analysis, augmented with run-level file metadata and IDs.
 */
export interface FileAnalysis extends FileAnalysisDraft {
  readonly fileId: number
  readonly filePath: string
  readonly contentHash: string
  readonly workspace: string
  readonly projectRelativePath: string
}
