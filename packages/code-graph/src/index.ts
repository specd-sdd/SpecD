// Composition
export { createCodeGraphProvider } from './composition/create-code-graph-provider.js'
export { runIsolatedGraphIndex } from './composition/run-isolated-graph-index.js'
export {
  createSqliteGraphStoreFactory,
  type SqliteGraphStoreFactoryOptions,
} from './composition/create-sqlite-graph-store-factory.js'
export {
  type SqliteRuntimeDescriptor,
  type SQLiteGraphStoreOptions,
} from './infrastructure/sqlite/sqlite-runtime-descriptor.js'
export {
  type CodeGraphCompositionOptions,
  type CodeGraphOptions,
  type GraphStoreFactory,
  type GraphStoreFactoryOptions,
} from './composition/graph-store-factory.js'
export type {
  CodeGraphProvider,
  ExactPublicBindingResult,
  ExactPublicBindingSelector,
} from './composition/code-graph-provider.js'
export type {
  GraphIndexJsonPrimitive,
  GraphIndexJsonValue,
  GraphIndexTaskProgressEmitter,
  GraphIndexTask,
  RunIsolatedGraphIndexInput,
  IsolatedGraphIndexRunner,
} from './application/ports/isolated-graph-index-runner.js'

// Internal-only concrete store adapters
export { SQLiteGraphStore } from './infrastructure/sqlite/sqlite-graph-store.js'
export { AdapterRegistry } from './infrastructure/tree-sitter/adapter-registry.js'
export { TypeScriptLanguageAdapter } from './infrastructure/tree-sitter/typescript-language-adapter.js'
export { PythonLanguageAdapter } from './infrastructure/tree-sitter/python-language-adapter.js'
export { PhpLanguageAdapter } from './infrastructure/tree-sitter/php-language-adapter.js'
export { GoLanguageAdapter } from './infrastructure/tree-sitter/go-language-adapter.js'
export {
  findPackageManifest,
  findManifestField,
  type ManifestInspection,
  type PackageManifestMatch,
  type PackageManifestSearchResult,
} from './infrastructure/tree-sitter/find-manifest-field.js'
export {
  buildLogicalDeclarationFacts,
  buildHierarchyReferenceFacts,
  containsSymbolRange,
  createAdapterDeclarationDescriptor,
  createPhysicalOnlyDeclarationDescriptor,
  createLexicalBindingDeclarationDescriptor,
  findContainingCallableSymbol,
  withEnclosingTypeParents,
  withOwnerParents,
  type AdapterDeclarationDecision,
  type GraphDeclarationDecision,
  type AdapterDeclarationDescriptor,
  type AdapterSyntaxCandidate,
  type CallableContainmentPolicy,
  type LogicalDeclarationDiagnostic,
  type LogicalDeclarationFacts,
  type HierarchyReferenceFacts,
} from './infrastructure/tree-sitter/reference-fact-helpers.js'

// Host use cases
export {
  GetGraphHealth,
  type GetGraphHealthInput,
  type GetGraphHealthResult,
  type CoverageCompleteness,
  type CoverageWarning,
  type IndexCoverageHealthSummary,
} from './application/use-cases/get-graph-health.js'
export { createGetGraphHealth } from './composition/use-cases/get-graph-health.js'
export {
  ExplainGraphPath,
  type ExplainGraphPathInput,
  type ExplainGraphPathResult,
  type ExplainStage,
  type ExplainOutcome,
  type ExplainRuleLayer,
  type ExplainRuleOrigin,
  type ExplainRule,
  type ExplainStep,
  type CandidateVerdict,
  type ExplainVerdict,
  type ExplainDiagnosticCode,
  type ExplainCandidate,
  type ExplainDiagnostic,
} from './application/use-cases/explain-graph-path.js'
export { createExplainGraphPath } from './composition/use-cases/explain-graph-path.js'
export { PATH_SEMANTICS_MARKER } from './application/use-cases/_shared/compute-graph-fingerprint.js'
export {
  UnknownWorkspaceError,
  InvalidGraphWhyPathError,
  GraphWhyRequiresConfigError,
} from './domain/errors/index.js'
export {
  type FileSummary,
  type DocumentSummary,
  type SpecSummary,
  type SymbolSummary,
} from './domain/ports/graph-store.js'
export {
  IndexProjectGraph,
  type IndexProjectGraphInput,
} from './application/use-cases/index-project-graph.js'
export { createIndexProjectGraph } from './composition/use-cases/index-project-graph.js'
export {
  GetSpecCoverage,
  type GetSpecCoverageInput,
  type GetSpecCoverageResult,
} from './application/use-cases/get-spec-coverage.js'
export { createGetSpecCoverage } from './composition/use-cases/get-spec-coverage.js'
export {
  GetChangeSpecCoverage,
  type GetChangeSpecCoverageInput,
  type GetChangeSpecCoverageResult,
} from './application/use-cases/get-change-spec-coverage.js'
export { createGetChangeSpecCoverage } from './composition/use-cases/get-change-spec-coverage.js'
export { ResolveSymbolReference } from './application/use-cases/resolve-symbol-reference.js'
export {
  FreshnessMode,
  FreshnessState,
  IndexedInputKind,
  IndexedResourceKind,
  type FreshnessLatches,
  type IndexedInputObservation,
  type IndexedResourceFreshnessResult,
  type IndexedResourceKey,
  type WorkspaceFreshnessResult,
} from './domain/value-objects/indexed-input-freshness.js'

// Value objects
export { type FileNode } from './domain/value-objects/file-node.js'
export { type DocumentNode } from './domain/value-objects/document-node.js'
export { type SourceRange, type SymbolNode } from './domain/value-objects/symbol-node.js'
export { type SpecNode } from './domain/value-objects/spec-node.js'
export { type Relation } from './domain/value-objects/relation.js'
export { SymbolKind } from './domain/value-objects/symbol-kind.js'
export {
  RelationType,
  SYMBOL_DEPENDENCY_RELATION_TYPES,
  SYMBOL_TRAVERSAL_RELATION_TYPES,
} from './domain/value-objects/relation-type.js'
export { type SymbolQuery } from './domain/value-objects/symbol-query.js'
export { type GraphStatistics } from './domain/value-objects/graph-statistics.js'
export {
  type LanguageAdapter,
  type AdapterDeclarationPolicy,
} from './domain/value-objects/language-adapter.js'
export { type ImportDeclaration } from './domain/value-objects/import-declaration.js'
export { ImportDeclarationKind } from './domain/value-objects/import-declaration-kind.js'
export { type SourceLocation } from './domain/value-objects/source-location.js'
export {
  SymbolSpace,
  MemberKind,
  MemberDispatch,
  MemberAccessor,
  DeclarationOccurrenceForm,
  createLogicalSymbol,
  parseLogicalSymbol,
  createPublicBinding,
  createLocalBinding,
  type SourcePosition,
  type DeclarationOccurrence,
  type MemberSemantics,
  type SymbolPathSegment,
  type StructuredSymbolReference,
  type ParsedSymbolReference,
  type LogicalSymbol,
  type PublicBinding,
  type LocalBinding,
  type ResolutionStep,
  type AdapterCapabilities,
  type HierarchyFact,
  type ReferenceFacts,
  type ResolveSymbolReferenceInput,
  type ResolutionStatus,
  type ResolutionHealth,
  type ResolutionCandidate,
  type LogicalResolutionTarget,
  type DeclarationResolutionTarget,
  type PublicBindingResolutionTarget,
  type ResolvedSymbolTarget,
  type SymbolResolutionResult,
} from './domain/value-objects/symbol-reference.js'
export { IndexCoverageStatus, type IndexCoverage } from './domain/value-objects/index-session.js'
export {
  BindingScopeKind,
  BindingSourceKind,
  type BindingScope,
  type BindingFact,
} from './domain/value-objects/binding-fact.js'
export {
  CallForm,
  RETURN_INFERENCE_REASONS,
  type CallFact,
  type ReturnPrincipalReferenceFact,
  type ThrowTypeFact,
  type ReturnInferenceReason,
  type ResolvedDependency,
} from './domain/value-objects/call-fact.js'
export {
  QualifiedReferenceKind,
  type QualifiedReferenceFact,
  qualifiedReferenceKey,
} from './domain/value-objects/qualified-reference-fact.js'

// Indexer types
export {
  type IndexOptions,
  type IndexProgressCallback,
  type ProjectGraphConfig,
  type WorkspaceIndexTarget,
  type DiscoveredSpec,
} from './domain/value-objects/index-options.js'
export {
  type IndexResult,
  type IndexError,
  type WorkspaceIndexBreakdown,
  type IndexPhaseMetric,
  type IndexPhaseMetrics,
  type SpecCoverageResolutionMetric,
  type IndexCoverageDiagnosticReason,
  type IndexCoverageDiagnostic,
  type IndexRunCoverageSummary,
  type WorkspaceOverlap,
} from './domain/value-objects/index-result.js'
export {
  type IndexSession,
  type RegisterFileInput,
  type RegisterAnalysisInput,
} from './domain/value-objects/index-session.js'
export {
  type ParserResourceScope,
  type ParserResourceDisposer,
  type ParserResourceCloseResult,
  type ParserResourceDisposalFailure,
} from './domain/value-objects/parser-resource-scope.js'
export { InMemoryIndexSession } from './application/use-cases/in-memory-index-session.js'

// Traversal types
export { type TraversalOptions } from './domain/value-objects/traversal-options.js'
export { type TraversalResult } from './domain/value-objects/traversal-result.js'
export {
  IMPACT_RESULT_TYPES,
  type ImpactResultType,
  type ImpactResultFilter,
  type CoveringSpecEvidence,
  type CoveringSpecImpact,
  type ImpactResult,
  type FileImpactResult,
  type PhysicalDependencyEvidence,
  type LogicalAffectedTarget,
  type PhysicalOnlyAffectedTarget,
  type SemanticAffectedTarget,
  type SemanticImpactCounts,
  type ResolvedSymbolImpactResult,
} from './domain/value-objects/impact-result.js'
export { type ChangeDetectionResult } from './domain/value-objects/change-detection-result.js'
export { type RiskLevel } from './domain/value-objects/risk-level.js'
export {
  DEFAULT_HOTSPOT_KINDS,
  type HotspotEntry,
  type HotspotOptions,
  type HotspotResult,
} from './domain/value-objects/hotspot-result.js'

// Search
export { type SearchOptions } from './domain/value-objects/search-options.js'
export { type SymbolSearchHit } from './domain/value-objects/symbol-search-hit.js'
export type {
  ReferenceAwareSymbolHit,
  ReferenceAwareSymbolResult,
  SearchCategory,
  SearchCodeGraphInput,
  SearchCodeGraphResult,
  SymbolSearchMatchTier,
  UnifiedDocumentSearchResult,
  UnifiedSpecSearchResult,
} from './application/use-cases/search-code-graph.js'
export type {
  SourceContentMatch,
  SourceFileSearchResult,
  SourceSearchMatchKind,
  SourceSearchSnippet,
} from './domain/value-objects/source-search.js'
export type {
  PublicBindingImpactResult,
  ResolvedPublicBindingImpactInput,
} from './domain/services/analyze-impact.js'

// Discovery
export {
  DEFAULT_EXCLUDE_PATHS,
  createDiscoveryEvaluator,
  type DiscoverFilesOptions,
  type DiscoveryDecision,
  type DiscoveryEvaluator,
} from './application/use-cases/discover-files.js'

// Domain services
export { expandSymbolName } from './domain/services/expand-symbol-name.js'
export { compileFilePattern, matchesFilePattern } from './domain/services/matches-file-pattern.js'
export { expandSearchQuery, expandSearchToken } from './domain/services/expand-search-query.js'
export { isGraphStale } from './domain/services/is-graph-stale.js'
export { analyzeFilesImpact } from './domain/services/analyze-files-impact.js'
export {
  analyzeImpact,
  analyzeResolvedSymbolImpact,
  analyzePublicBindingImpact,
} from './domain/services/analyze-impact.js'
export {
  collectImpactSpecIds,
  collectLogicalCoveringSpecs,
} from './domain/services/collect-impact-specs.js'
export { normalizeFileSelectorPath } from './application/services/resolve-graph-selector.js'
export type {
  ResolvedFileSelector,
  ResolvedSymbolSelector,
  ResolvedSymbolSelectorResult,
} from './application/services/resolve-graph-selector.js'
export {
  computeGraphFingerprint,
  computeRootFingerprint,
  computeWorkspaceFingerprint,
  parseFingerprintMap,
  serializeFingerprintMap,
  detectFingerprintMismatch,
  type GraphFingerprintInput,
} from './application/use-cases/_shared/compute-graph-fingerprint.js'

// Application services
export { createBootstrapGraphConfig } from './application/services/bootstrap-graph-config.js'
export {
  buildProjectGraphConfig,
  type GraphConfigOverrides,
} from './application/services/build-project-graph-config.js'

// Errors
export { SpecdCodeGraphError } from './domain/errors/specd-code-graph-error.js'
export { InvalidSymbolKindError } from './domain/errors/invalid-symbol-kind-error.js'
export { InvalidRelationTypeError } from './domain/errors/invalid-relation-type-error.js'
export { InvalidGraphSelectorError } from './domain/errors/invalid-graph-selector-error.js'
export { DuplicateSymbolIdError } from './domain/errors/duplicate-symbol-id-error.js'
export { GraphBusyError } from './domain/errors/graph-busy-error.js'
export { GraphProviderStaleError } from './domain/errors/graph-provider-stale-error.js'
export { StoreNotOpenError } from './domain/errors/store-not-open-error.js'
import { readInstalledCodeGraphVersion } from './application/use-cases/_shared/installed-code-graph-version.js'

export { SpecNotFoundError } from './domain/errors/spec-not-found-error.js'
export { StoreOverloadError } from './domain/errors/store-overload-error.js'
export { StoreWorkerError } from './domain/errors/store-worker-error.js'
export { BulkSessionStateError } from './domain/errors/bulk-session-state-error.js'
export { InvalidGraphStoreConfigurationError } from './domain/errors/invalid-graph-store-configuration-error.js'
export { GraphSchemaIncompatibleError } from './domain/errors/graph-schema-incompatible-error.js'
export { GraphDerivationMismatchError } from './domain/errors/graph-derivation-mismatch-error.js'
export {
  GraphStorageRecoveryRequiredError,
  type GraphStorageRecoveryReason,
} from './domain/errors/graph-storage-recovery-required-error.js'
export { GraphStoreRecreateRequiresClosedError } from './domain/errors/graph-store-recreate-requires-closed-error.js'
export {
  GraphIndexWorkerError,
  GraphIndexWorkerStartError,
  GraphIndexTaskContractError,
  GraphIndexTaskExecutionError,
  GraphIndexWorkerProtocolError,
  GraphIndexWorkerExitError,
  GraphIndexWorkerSignalError,
  GraphIndexProgressHandlerError,
} from './domain/errors/isolated-graph-index-errors.js'
export {
  type IndexEvent,
  type FileActivityEvent,
  type FileSkippedEvent,
  type ResourceDisposalFailedEvent,
  type IndexEventReceiver,
  type SizeSkippedFile,
  type SizeExemptFile,
} from './domain/value-objects/index-event.js'
export {
  type GraphIndexTaskAnnouncer,
  type GraphIndexWorkerEvent,
  type GraphIndexFailureCause,
  type GraphIndexWorkerDiagnostics,
} from './domain/value-objects/graph-index-worker-types.js'
export { DEFAULT_MAX_FILE_BYTES } from './application/use-cases/_shared/resolve-effective-graph-config.js'
export { acquireGraphIndexLock, getGraphIndexLockPath } from './infrastructure/index-lock.js'

/** Installed version of `@specd/code-graph`. */
export const CODE_GRAPH_VERSION: string = readInstalledCodeGraphVersion()

export {
  SymbolReferenceReader,
  type ExactPhysicalSymbolReader,
  type LogicalDeclaration,
  type LogicalSymbolLookup,
  type PublicBindingLookup,
  type LocalBindingLookup,
} from './domain/ports/symbol-reference-reader.js'
export { ExactPhysicalReaderRequiredError } from './domain/errors/exact-physical-reader-required-error.js'
export { ScopedCoverageUnsupportedError } from './domain/errors/scoped-coverage-unsupported-error.js'
export { CoverageImplementationStateUnavailableError } from './domain/errors/coverage-implementation-state-unavailable-error.js'
