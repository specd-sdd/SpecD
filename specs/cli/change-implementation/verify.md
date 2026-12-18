# Verification: cli:change-implementation

## Requirements

### Requirement: Command signature

#### Scenario: Subcommands are reachable

- **WHEN** `specd changes implementation --help` is run
- **THEN** it lists `list`, `add`, `resolve`, `unresolve`, `ignore`, `remove`, `review`, and `start` as subcommands

### Requirement: Add subcommand

#### Scenario: Add creates tracked file when none existed

- **GIVEN** `packages/core/src/domain/entities/change.ts` is not yet tracked
- **WHEN** `specd changes implementation add <name> --spec core:change --file packages/core/src/domain/entities/change.ts` is run
- **THEN** the confirmed file-level link is created
- **AND** the file is added to `trackedImplementationFiles` with state `open`

#### Scenario: Add refines an existing spec-plus-file link with symbols

- **GIVEN** a file-level link already exists for `core:change` and `packages/core/src/domain/entities/change.ts`
- **WHEN** `specd changes implementation add <name> --spec core:change --file packages/core/src/domain/entities/change.ts --symbol Change.transition` is run
- **THEN** the same `spec + file` link is enriched with the symbol refinement
- **AND** no duplicate peer file-level link is created

#### Scenario: Adding a link to a missing file fails

- **GIVEN** the file `packages/core/src/missing-file.ts` does not exist on disk
- **WHEN** `specd changes implementation add <name> --spec core:change --file packages/core/src/missing-file.ts` is run
- **THEN** the command fails with `ImplementationFileNotFoundError`
- **AND** the change manifest is not modified

### Requirement: Resolve subcommand

#### Scenario: Resolve closes tracked-file review for multiple files

- **GIVEN** tracked implementation files `f1.ts` and `f2.ts` are in `open` state
- **AND** both files exist on disk
- **WHEN** `specd changes implementation resolve <name> --file f1.ts --file f2.ts` is run
- **THEN** both tracked files move to `resolved`
- **AND** `--file f1.ts f2.ts` has the same effect

#### Scenario: Resolving a missing file fails

- **GIVEN** the file `missing.ts` does not exist on disk
- **WHEN** `specd changes implementation resolve <name> --file missing.ts` is run
- **THEN** the command fails with `ImplementationFileNotFoundError`
- **AND** no tracked-file states are updated

#### Scenario: Resolving an untracked file fails

- **GIVEN** `packages/core/src/untracked.ts` exists on disk
- **AND** it is not currently tracked by the change
- **WHEN** `specd changes implementation resolve <name> --file packages/core/src/untracked.ts` is run
- **THEN** the command fails
- **AND** it does not create a new tracked entry

#### Scenario: Resolving a removed file fails

- **GIVEN** `packages/core/src/missing.ts` is tracked as `removed`
- **WHEN** `specd changes implementation resolve <name> --file packages/core/src/missing.ts` is run
- **THEN** the command fails with `ImplementationFileNotFoundError`
- **AND** the state remains `removed`

#### Scenario: Resolve a file whose name contains a comma

- **GIVEN** the tracked file `a, b.md` is `open` and exists on disk
- **WHEN** `specd changes implementation resolve <name> --file "a, b.md"` is run
- **THEN** the tracked file moves to `resolved`

#### Scenario: One missing file aborts the whole resolve

- **GIVEN** `f1.ts` is tracked and exists, `missing.ts` does not exist
- **WHEN** `specd changes implementation resolve <name> --file f1.ts --file missing.ts` is run
- **THEN** the command fails with `ImplementationFileNotFoundError` quoting `missing.ts`
- **AND** `f1.ts` remains `open`

### Requirement: Unresolve subcommand

#### Scenario: Unresolving an existing file reopens review

- **GIVEN** `packages/core/src/example.ts` is tracked as `resolved`
- **AND** it exists on disk
- **WHEN** `specd changes implementation unresolve <name> --file packages/core/src/example.ts` is run
- **THEN** the file state moves to `open`

#### Scenario: Unresolving an untracked file fails

- **GIVEN** `packages/core/src/untracked.ts` exists on disk
- **AND** it is not currently tracked by the change
- **WHEN** `specd changes implementation unresolve <name> --file packages/core/src/untracked.ts` is run
- **THEN** the command fails
- **AND** it does not create a new tracked entry

#### Scenario: Unresolving a removed file fails

- **GIVEN** `packages/core/src/missing.ts` is tracked as `removed`
- **AND** it does not exist on disk
- **WHEN** `specd changes implementation unresolve <name> --file packages/core/src/missing.ts` is run
- **THEN** the command fails with `ImplementationFileNotFoundError`
- **AND** the state remains `removed`

#### Scenario: Unresolve accepts repeated names and names with commas

- **GIVEN** tracked files `a.ts` and `b, c.ts` are `resolved` and exist
- **WHEN** `specd changes implementation unresolve <name> --file a.ts --file "b, c.ts"` is run
- **THEN** both files move to `open`

### Requirement: Ignore subcommand

#### Scenario: Ignore marks multiple files as ignored

- **GIVEN** tracked implementation files `f3.ts` and `f4.ts` are in `open` state
- **AND** both files exist on disk
- **WHEN** `specd changes implementation ignore <name> --file f3.ts --file f4.ts` is run
- **THEN** both tracked files move to `ignored`

#### Scenario: Ignoring a new missing file fails

- **GIVEN** the file `new-missing.ts` is NOT currently tracked
- **AND** it does not exist on disk
- **WHEN** `specd changes implementation ignore <name> --file new-missing.ts` is run
- **THEN** the command fails with `ImplementationFileNotFoundError`
- **AND** no tracked-file states are updated

#### Scenario: Ignoring a missing-but-tracked file succeeds

- **GIVEN** `packages/core/src/deleted.ts` is tracked as `removed`
- **AND** it does not exist on disk
- **WHEN** `specd changes implementation ignore <name> --file packages/core/src/deleted.ts` is run
- **THEN** the file state moves to `ignored`

#### Scenario: Ignoring a linked tracked file preserves confirmed links

- **GIVEN** `packages/core/src/example.ts` is already tracked by the change
- **AND** a confirmed implementation link exists for that file
- **WHEN** `specd changes implementation ignore <name> --file packages/core/src/example.ts` is run
- **THEN** the file state moves to `ignored`
- **AND** the confirmed implementation link remains present

#### Scenario: Ignore a file whose name contains a comma

- **GIVEN** the tracked file `Análisis, dependencias y casos de uso.md` is in `open` state
- **WHEN** `specd changes implementation ignore <name> --file "Análisis, dependencias y casos de uso.md"` is run
- **THEN** the tracked file moves to `ignored`
- **AND** the command does not fail with `Implementation file "dependencias y casos de uso.md" does not exist`

#### Scenario: A comma-joined value is one name

- **WHEN** `specd changes implementation ignore <name> --file f3.ts,f4.ts` is run
- **THEN** the value is treated as one file named `f3.ts,f4.ts`
- **AND** the command fails with `ImplementationFileNotFoundError` quoting `f3.ts,f4.ts`

### Requirement: Remove subcommand

#### Scenario: Removing one symbol preserves the remaining refinements

- **GIVEN** a confirmed `spec + file` link with symbols `["Change.invalidate", "Change.transition"]`
- **WHEN** `specd changes implementation remove <name> --spec core:change --file <path> --symbol Change.invalidate` is run
- **THEN** only `Change.transition` remains on that link

#### Scenario: Removing last symbol preserves explicit file-level link

- **GIVEN** a `spec + file` link whose file-level presence was explicitly created earlier
- **AND** it currently has one remaining symbol refinement
- **WHEN** that last symbol is removed
- **THEN** the explicit file-level link remains

#### Scenario: Remove forwards spec and symbol raw, including a comma in a symbol

- **WHEN** `specd changes implementation remove <name> --spec auth/login --file x.ts --symbol "A.b, c"` is run
- **THEN** the command forwards `auth/login` and the single symbol `A.b, c` unchanged to the use case

#### Scenario: Remove delegates deferred removal for deleted persisted file

- **GIVEN** a file has a persisted link in the target spec's persisted state and is absent from disk
- **WHEN** `specd changes implementation remove <name> --spec core:change --file packages/core/src/deleted.ts` is run
- **THEN** the command succeeds and returns `implementationTracking.removedLinks` containing the deferred removal

### Requirement: Shared path semantics

#### Scenario: Manual add uses raw project-relative path instead of workspace:path

- **WHEN** `specd changes implementation add <name> --spec core:change --file packages/core/src/domain/entities/change.ts` is run
- **THEN** the command accepts the raw project-relative path
- **AND** it does not require the user to provide `core:src/domain/entities/change.ts`

### Requirement: List subcommand

#### Scenario: List renders SDK outcomes without fallback

- **GIVEN** stored links resolve through a re-export, hierarchy path, ambiguity, and incomplete coverage
- **WHEN** `changes implementation list` runs
- **THEN** it renders the SDK projection with stored values unchanged
- **AND** no CLI same-file or rightmost-segment query occurs

#### Scenario: List includes pending deferred removals and out-of-scope removal targets

- **GIVEN** a change has pending `removedLinks` including one targeting a spec outside `change.specIds`
- **WHEN** `specd changes implementation list <name>` runs in text, json, or toon format
- **THEN** `removedLinks` is rendered in the output
- **AND** `outOfScopeSpecIds` includes the out-of-scope deferred-removal spec ID

### Requirement: Review subcommand

#### Scenario: Review distinguishes missing from inconclusive absence

- **GIVEN** one absent symbol has current complete coverage and another has dirty or parse-failed coverage
- **WHEN** implementation review runs
- **THEN** the first is missing and the second unresolved
- **AND** neither stored link is mutated

#### Scenario: Review renders pending deferred removals without mutating tracking state

- **GIVEN** a change has pending `removedLinks`
- **WHEN** `specd changes implementation review <name>` runs
- **THEN** pending deferred removals are displayed in text, json, and toon output
- **AND** neither active tracking nor persisted spec state is mutated

### Requirement: Start subcommand

#### Scenario: Start explicitly activates implementation tracking

- **GIVEN** an active change where implementation tracking is inactive
- **WHEN** running `specd changes implementation start <name>`
- **THEN** it executes `UpdateImplementationTracking` with action `'start'`
- **AND** tracking becomes active
- **AND** re-running `start` succeeds idempotently

### Requirement: Raw values and unambiguous listings

#### Scenario: Spec ID is passed raw

- **WHEN** `specd changes implementation add <name> --spec auth/login --file x.ts` is run
- **THEN** the command forwards `auth/login` unchanged and the use case normalizes it

#### Scenario: Values are never trimmed

- **WHEN** `--file " spaced.md "` is passed
- **THEN** the command forwards `spaced.md` with its spaces

#### Scenario: Text listing prints one name per line

- **WHEN** `specd changes implementation list <name>` prints tracked files in text format
- **THEN** each file name appears on its own line, never joined with commas

#### Scenario: Structured output keeps arrays

- **WHEN** the list is printed with `--format json`
- **THEN** file names are JSON array entries
