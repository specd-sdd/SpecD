# cli:change-implementation

## Purpose

Implementation traceability needs an explicit workflow surface during an active change so operators and agents can review changed files, confirm spec links, and close the review loop before archive. `specd changes implementation` is the CLI command group that manages tracked implementation files and confirmed implementation links.

## Requirements

### Requirement: Command signature

Implementation tracking features SHALL be exposed under the `specd changes implementation` command group, with the subcommands `list`, `add`, `resolve`, `unresolve`, `ignore`, `remove`, `review`, and `start`.

Repeatable and variadic options (`--file`, `--symbol`) collect each value as one whole string; the command MUST NOT define a second accumulator that splits or trims, and shares the CLI's single repeatable-option helper.

### Requirement: List subcommand

`specd changes implementation list <name>` MUST return the current implementation-tracking state of the change.

Its output MUST include:

- tracked implementation files grouped by review state (`open`, `resolved`, `ignored`, `removed`)
- confirmed implementation links grouped by `specId` and file
- symbol-level refinements when a link has `symbols`
- pending deferred implementation-link removals (`removedLinks`, showing `specId`, `file`, and optional `symbols`)
- out-of-scope sidecar spec IDs (`outOfScopeSpecIds`) covering both confirmed `links` and pending `removedLinks` targeting specs outside `change.specIds`
- the SDK implementation-review projection for every symbol-level link, including `resolved`, `ambiguous`, `unresolved`, or `missing` status, machine-readable reason, canonical logical target, candidates, graph health/coverage, and binding or hierarchy provenance when present

The CLI SHALL obtain this projection from `sdk:build-implementation-review`. It MUST NOT implement exact-file, rightmost-member, same-name, re-export, or hierarchy fallback policy and MUST NOT rewrite stored link values.

### Requirement: Add subcommand

`specd changes implementation add <name> --spec <specId> --file <path> [--symbol <name> ...]` SHALL create or enrich a confirmed implementation link.

The command MUST:

- use the raw project-relative file path exactly as supplied by the user after path normalization
- validate that the file exists on disk at the supplied path; if the file is missing, the command MUST throw `ImplementationFileNotFoundError` and not modify the change manifest
- create or confirm the file-level link for the `spec + file` set
- refine that same `spec + file` set with symbol-level traceability when one or more `--symbol` values are provided
- ensure the file is present in `trackedImplementationFiles`, creating a tracked entry with state `open` when it was not already tracked
- preserve the distinction between explicit file-level links and file presence that exists only as the container for symbol-level links

### Requirement: Resolve subcommand

`specd changes implementation resolve <name> --file <paths...>` SHALL mark one or more tracked implementation files as fully reviewed for the current change.

The command MUST:

- accept one or more whole file names, either repeating the option (`--file a --file b`) or listing them after one option (`--file a b`); every value is one whole name, passed to `UpdateImplementationTracking` as an entry of `files` unchanged, and is never split on commas or trimmed
- rely on `UpdateImplementationTracking` to validate that EVERY file exists on disk and to throw `ImplementationFileNotFoundError` quoting the full name if any is missing, aborting the whole operation
- accept only files that are already tracked by the change; it MUST NOT create a new tracked entry or move an untracked file directly to `resolved`

Resolving a file means:

- all relevant spec/file/symbol links for that file have been captured for this change
- there is no remaining implementation classification work for that tracked file

`resolve` MUST update tracked-file review state only. It MUST NOT add, remove, or rewrite implementation links.

Files in the `removed` state MUST NOT be resolved unless they are first resurrected to `open` via a refresh that confirms their physical existence.

### Requirement: Unresolve subcommand

`specd changes implementation unresolve <name> --file <paths...>` SHALL move one or more tracked implementation files back to `open`.

The command MUST:

- accept one or more whole file names (`--file a --file b` or `--file a b`); every value is one whole name, passed unchanged, never split on commas or trimmed
- rely on `UpdateImplementationTracking` to validate that EVERY file exists on disk and to throw `ImplementationFileNotFoundError` if any file is missing, aborting the operation
- accept only files that are already tracked by the change
- accept tracked files currently in `resolved` or `ignored` state
- reject files currently in `removed` state until a refresh confirms their physical existence and returns them to `open`
- update tracked-file review state only; it MUST NOT add, remove, or rewrite implementation links

Unresolving a file means the implementation review for that file is reopened explicitly by the operator or agent, provided the file still exists on disk.

### Requirement: Ignore subcommand

`specd changes implementation ignore <name> --file <paths...>` SHALL mark one or more tracked implementation files as `ignored`.

The command MUST:

- accept one or more whole file names (`--file a --file b` or `--file a b`); every value is one whole name, passed unchanged, never split on commas or trimmed, so a file such as `Análisis, dependencias.md` can be ignored
- permit ignoring a file even if it is physically missing from disk, provided the file is already tracked by the change (including those in the `removed` state)
- for files NOT currently tracked, rely on `UpdateImplementationTracking` to validate their physical existence on disk before adding them as `ignored`; if a new file is missing, `ImplementationFileNotFoundError` is thrown quoting the full name
- preserve confirmed implementation links for the file; the command MUST NOT reject the state transition solely because links still exist

Ignoring a file means that file remains part of tracked review history for the change but is excluded from unresolved tracked-file review. `ignore` MUST operate on tracked-file state, not by deleting the tracked entry outright.

### Requirement: Remove subcommand

`specd changes implementation remove <name> --spec <specId> --file <path> [--symbol <name> ...]` SHALL remove confirmed implementation links and, when a matching link or symbol is already persisted in `spec-lock.json`, schedule a deferred removal for archive time via `UpdateImplementationTracking`.

When one or more `--symbol` values are supplied, the command MUST remove only those symbol-level links for the `spec + file` set (and schedule deferred removals only for requested symbols that exist in persisted state).

When no `--symbol` is supplied, the command MUST remove the whole `spec + file` set, including any symbol-level refinements attached to it (and schedule a whole-file deferred removal if the file exists in persisted state).

`remove` MUST NOT require the target file to exist on disk.

If the last symbol is removed from a `spec + file` set whose file-level presence was never explicitly created, the command MAY remove the whole `spec + file` set. If the file-level link was explicitly created earlier, removing symbols MUST preserve that file-level link.

### Requirement: Review subcommand

`specd changes implementation review <name>` SHALL support implementation-traceability integrity review using the same SDK projection as `list` and change status.

The review flow MUST:

- use current tracked implementation files, confirmed links, and pending deferred removals (`removedLinks`) as raw input
- render pending deferred removals (`removedLinks`) clearly in text, JSON, and TOON output
- render structured `resolved`, `ambiguous`, `unresolved`, and `missing` outcomes without selecting an ambiguous candidate
- distinguish incomplete/non-current graph evidence from a fresh, complete proof of absence
- distinguish symbol diagnostics from archive-time materialization and workspace-boundary failures
- surface when sidecar maintenance (from either confirmed `links` or pending `removedLinks`) would require updates outside current spec scope
- leave active tracking and archived sidecars unchanged

### Requirement: Start subcommand

`specd changes implementation start <name>` SHALL explicitly activate implementation tracking for an active change.

The command MUST:

- delegate execution exclusively to `UpdateImplementationTracking` with action `'start'`
- succeed idempotently if implementation tracking is already active for the change
- support `--format text|json|toon` and `--config <path>`
- render structured confirmation including the change name, active tracking status (`trackingActive: true`), and the timestamp when tracking commenced

### Requirement: Shared path semantics

Manual implementation management and autodetection MUST use the same raw project-relative file-path semantics during the active change.

The CLI MUST NOT require users to enter canonical `workspace:path` identities during change-time authoring. That normalization belongs to archive-time materialization.

### Requirement: Raw values and unambiguous listings

Every subcommand MUST pass `--file` values, `--symbol` values, and `--spec <specId>` to the use case exactly as typed. The command MUST NOT split any of them on commas, trim them, or validate, qualify, or normalize a spec ID; `UpdateImplementationTracking` applies the rules of `core:spec-id-format`.

Text output that lists file names or other names MUST print one name per line, never joined by a separator that a name can contain. JSON and TOON output keep names as arrays.

## Spec Dependencies

- [`core:change`](../../core/change/spec.md) — tracked implementation file state and confirmed link behavior
- [`sdk:build-implementation-review`](../../sdk/build-implementation-review/spec.md) — shared graph-enriched review projection
- [`core:update-implementation-tracking`](../../core/update-implementation-tracking/spec.md) — core mutation primitive for tracked files and confirmed links
- [`core:get-implementation-review`](../../core/get-implementation-review/spec.md) — core read model for implementation review
- [`core:refresh-implementation-tracking`](../../core/refresh-implementation-tracking/spec.md) — autodetection-driven refresh path reused by implementation review flows
