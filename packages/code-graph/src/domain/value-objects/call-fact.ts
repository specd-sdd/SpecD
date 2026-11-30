import { RelationType } from './relation-type.js'
import { type SourceLocation } from './source-location.js'

/**
 * Closed vocabulary for normalized call syntax emitted by adapters.
 */
export const CallForm = {
  Free: 'free',
  Member: 'member',
  Static: 'static',
  Constructor: 'constructor',
} as const

/**
 * Union type of valid normalized call forms.
 */
export type CallForm = (typeof CallForm)[keyof typeof CallForm]

/**
 * Normalized source-language invocation or construction fact.
 */
export interface CallFact {
  /** Workspace-prefixed file path containing the call syntax. */
  readonly filePath: string
  /** Enclosing scope id when the adapter can identify it. */
  readonly scopeId: string | undefined
  /**
   * Enclosing caller symbol id when parser range containment and callable eligibility prove it.
   * Callers must be eligible containing callable declarations only; nearest-preceding symbols
   * and lexical bindings are forbidden as callers. When unproven, this remains undefined.
   */
  readonly callerSymbolId: string | undefined
  /** Normalized syntactic call form. */
  readonly form: CallForm
  /** Called member, function, or constructor name. */
  readonly name: string
  /** Receiver or namespace name for member/static calls. */
  readonly receiverName: string | undefined
  /** Direct target candidate name when available. */
  readonly targetName: string | undefined
  /** Call arity when statically known. */
  readonly arity: number | undefined
  /** Source location of the call syntax. */
  readonly location: SourceLocation
  /** Whether the call site applies the language's explicit unwrap operator (e.g. `await`, `?`). */
  readonly unwrappedAtCallSite?: boolean | undefined
  /** Whether this call or construction is the direct operand of a throw/raise statement. */
  readonly isDirectThrowOperand?: boolean | undefined
  /** Local binding name initialized by this call when single-initializer and never reassigned. */
  readonly assignedBindingName?: string | undefined
  /** Local binding id initialized by this call when available for resolution_steps anchoring. */
  readonly assignedBindingId?: string | undefined
  /** Optional deterministic adapter metadata for diagnostics or tests. */
  readonly metadata: Readonly<Record<string, unknown>> | undefined
}

/**
 * Adapter-emitted reference to the unwrapped principal return type of a physical declaration.
 */
export interface ReturnPrincipalReferenceFact {
  /** Physical symbol id of the declaring function, method, or signature. */
  readonly symbolId: string
  /** Workspace-prefixed file path containing the declaration. */
  readonly filePath: string
  /** Unwrapped principal type name as written in source. */
  readonly typeName: string
  /** Optional namespace or import qualifier before the type name. */
  readonly qualifier?: string | undefined
  /** Whether obtaining the principal requires an explicit unwrap operator at the call site. */
  readonly requiresUnwrap: boolean
  /** Source location of the return type reference. */
  readonly location: SourceLocation
}

/**
 * Adapter-emitted error type reference raised by a physical declaration.
 */
export interface ThrowTypeFact {
  /** Physical symbol id of the declaration that raises the error type. */
  readonly sourceSymbolId: string
  /** Workspace-prefixed file path containing the declaration. */
  readonly filePath: string
  /** Thrown error type name as written in source. */
  readonly typeName: string
  /** Optional namespace or import qualifier before the error type name. */
  readonly qualifier?: string | undefined
  /** Provenance category of the throw evidence. */
  readonly source: 'header' | 'body' | 'annotation' | 'documentation'
  /** Source location of the throw evidence. */
  readonly location: SourceLocation
}

/**
 * Named deterministic reason codes recorded in resolution_steps for return-driven typing.
 */
export const RETURN_INFERENCE_REASONS = {
  PrincipalResolved: 'return-principal-resolved',
  ReturnTypeMissing: 'return-type-missing',
  PrincipalAmbiguous: 'return-principal-ambiguous',
  OverloadReturnMismatch: 'overload-return-mismatch',
  CalleeUnresolved: 'callee-unresolved',
  UnwrapRequiredMissing: 'unwrap-required-missing',
  DepthExceeded: 'inference-depth-exceeded',
} as const

/**
 * Union type of named return-inference resolution reason codes.
 */
export type ReturnInferenceReason =
  (typeof RETURN_INFERENCE_REASONS)[keyof typeof RETURN_INFERENCE_REASONS]

/**
 * Deterministic dependency edge resolved from binding and call facts.
 */
export interface ResolvedDependency {
  /** Source symbol id for the dependency relation. */
  readonly sourceSymbolId: string
  /** Target symbol id for the dependency relation. */
  readonly targetSymbolId: string
  /** Persisted dependency relation type emitted by scoped resolution. */
  readonly relationType:
    | typeof RelationType.Calls
    | typeof RelationType.Constructs
    | typeof RelationType.UsesType
    | typeof RelationType.Returns
    | typeof RelationType.Throws
  /** Human-readable deterministic reason for accepting the edge. */
  readonly reason: string
  /** Source location that produced the dependency. */
  readonly location: SourceLocation
}
