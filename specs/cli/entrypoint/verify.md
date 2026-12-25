# Verification: CLI Entrypoint

## Requirements

### Requirement: Configuration discovery

#### Scenario: Config found by walking up from CWD

- **GIVEN** CWD is a subdirectory of a project containing `specd.yaml` at the project root
- **WHEN** any `specd` command is run without `--config`
- **THEN** `specd.yaml` at the project root is loaded

#### Scenario: No config found

- **GIVEN** CWD is not under any directory containing `specd.yaml`
- **WHEN** any `specd` command is run without `--config`
- **THEN** the command exits with code 1 and prints an `error:` message to stderr

### Requirement: Config flag override

#### Scenario: Valid explicit config before subcommand (global position)

- **WHEN** `specd --config /abs/path/specd.yaml change list` is run and the file exists
- **THEN** that file is loaded and the subcommand executes successfully

#### Scenario: Valid explicit config after subcommand (local position)

- **WHEN** `specd change list --config /abs/path/specd.yaml` is run and the file exists
- **THEN** that file is loaded and the subcommand executes successfully

#### Scenario: Global config takes effect when subcommand has no local --config

- **GIVEN** `--config /abs/path/specd.yaml` is provided before the subcommand
- **AND** the subcommand does not also specify `--config`
- **WHEN** the action handler runs
- **THEN** `opts.config` is populated with the root-level value via `preAction` propagation

#### Scenario: --config specified twice uses the last value

- **GIVEN** `specd --config /root/specd.yaml change list --config /local/specd.yaml` is run
- **WHEN** Commander parses the command line
- **THEN** the last `--config` value (`/local/specd.yaml`) is used (Commander option override semantics)
- **AND** the command executes normally — no error is produced

#### Scenario: Explicit config file missing

- **WHEN** `specd --config /nonexistent/specd.yaml change list` is run
- **THEN** the command exits with code 1 and prints an `error:` message to stderr

### Requirement: Output conventions

#### Scenario: Normal output goes to stdout

- **WHEN** a command succeeds and produces output
- **THEN** the output is written to stdout only; stderr is empty

#### Scenario: Error goes to stderr

- **WHEN** a command encounters a domain error
- **THEN** the error message is written to stderr only; stdout is empty

### Requirement: Exit codes

#### Scenario: Successful command

- **WHEN** a command completes without error
- **THEN** the process exits with code 0

#### Scenario: Change not found

- **WHEN** a command references a change name that does not exist
- **THEN** the process exits with code 1

#### Scenario: Hook failure

- **WHEN** a `run:` hook exits with a non-zero status during a transition
- **THEN** the process exits with code 2 and the hook's output is forwarded to stdout/stderr

#### Scenario: Unhandled system error

- **WHEN** an unexpected I/O error occurs
- **THEN** the process exits with code 3 and prints a `fatal:` message to stderr

### Requirement: Error message format

#### Scenario: Domain error prefix

- **WHEN** a domain error occurs (e.g. change not found)
- **THEN** stderr contains a line starting with `error:`

#### Scenario: System error prefix

- **WHEN** a system error occurs
- **THEN** stderr contains a line starting with `fatal:`

#### Scenario: Stack trace absent by default

- **GIVEN** neither `-v` nor `SPECD_LOG_LEVEL=debug|trace`, and project `logging.level: debug`
- **WHEN** a domain or system error occurs
- **THEN** no stack trace is printed to stderr

#### Scenario: Stack trace shown on request

- **GIVEN** `-v`, `--verbose`, or `SPECD_LOG_LEVEL` set to `debug` or `trace`
- **WHEN** a `SpecdError` or an unexpected error occurs
- **THEN** the stack trace is included in stderr

### Requirement: Excess arguments rejected

#### Scenario: Extra positional argument rejected

- **WHEN** any leaf command is run with an unexpected extra positional argument (e.g. `specd change list some-name`)
- **THEN** the command exits with code 1 and prints a usage error to stderr

### Requirement: Banner in help

#### Scenario: Banner appears in root help output

- **WHEN** `specd --help` is run
- **THEN** stdout contains the SpecD ASCII art banner before the Commander-generated help text

#### Scenario: Banner does not appear in subcommand help

- **WHEN** `specd change --help` or any other subcommand `--help` is run
- **THEN** stdout does not contain the SpecD ASCII art banner

### Requirement: Auto-show dashboard

#### Scenario: Bare specd invocation with config present shows dashboard

- **GIVEN** `specd.yaml` is discoverable from CWD
- **WHEN** `specd` is run with no subcommand
- **THEN** the project dashboard output is displayed (same as `specd project dashboard`)
- **AND** the process exits with code 0

#### Scenario: specd with only --config and no subcommand shows dashboard

- **GIVEN** a valid `specd.yaml` exists at `/path/to/specd.yaml`
- **WHEN** `specd --config /path/to/specd.yaml` is run with no subcommand
- **THEN** the project dashboard output is displayed
- **AND** the process exits with code 0

#### Scenario: Bare specd invocation without config shows help

- **GIVEN** no `specd.yaml` is discoverable from CWD
- **WHEN** `specd` is run with no subcommand
- **THEN** the standard help text is shown
- **AND** the process exits with code 0

### Requirement: Top-level init alias

#### Scenario: specd init appears in root help output

- **WHEN** `specd --help` is run
- **THEN** the help text includes `init` as a top-level command

#### Scenario: specd init delegates to project init handler

- **GIVEN** a clean directory with no existing `specd.yaml`
- **WHEN** `specd init --workspace default` is run
- **THEN** the command exits with code 0
- **AND** `specd.yaml` is written to the target directory

#### Scenario: specd init rejects excess arguments

- **WHEN** `specd init extra-arg` is run
- **THEN** the command exits with code 1
- **AND** stderr contains a usage error

#### Scenario: specd init --force overwrites existing config

- **GIVEN** a `specd.yaml` already exists
- **WHEN** `specd init --force --workspace default` is run
- **THEN** the command exits with code 0
- **AND** `specd.yaml` is overwritten

### Requirement: JSON/TOON output schema in help

#### Scenario: JSON/TOON output schema documented in help text

- **WHEN** any command that supports `--format json|toon` has its `--help` displayed
- **THEN** the help text includes a `JSON/TOON output schema:` section
- **AND** it shows the output shape as a TypeScript-style type annotation

### Requirement: Host package SDK dependency boundary

#### Scenario: MCP depends on SDK only

- **WHEN** `packages/mcp/package.json` dependencies are inspected
- **THEN** `@specd/sdk` is the specd platform dependency
- **AND** `@specd/core` is absent

### Requirement: Banner version labels

#### Scenario: Root banner shows CLI SDK core and code-graph versions

- **WHEN** `specd --help` is run with a configured project
- **THEN** stdout includes `cli  v`, `sdk   v`, `core  v`, and `graph v` version labels from installed packages

### Requirement: Output format flag

#### Scenario: Text format produces human-readable output

- **WHEN** a command is run with `--format text` (or without `--format`)
- **THEN** stdout contains human-readable text output

#### Scenario: JSON format produces valid JSON to stdout

- **WHEN** a command is run with `--format json`
- **THEN** stdout contains valid JSON
- **AND** the JSON can be parsed by a standard JSON parser

#### Scenario: TOON format produces TOON encoding to stdout

- **WHEN** a command is run with `--format toon`
- **THEN** stdout contains a TOON-encoded representation of the same data model as the JSON output

#### Scenario: Errors go to stderr regardless of format

- **GIVEN** a domain error occurs during a command run with `--format json`
- **WHEN** the command fails
- **THEN** stderr contains an `error:` line in plain text

#### Scenario: Errors in text format produce empty stdout

- **GIVEN** a domain error occurs during a command run with `--format text`
- **WHEN** the command fails
- **THEN** stderr contains an `error:` line in plain text
- **AND** stdout is empty

### Requirement: Structured error output

#### Scenario: JSON format produces structured error on stdout

- **WHEN** the CLI is executed with `--format json` and a `SpecdError` is caught
- **THEN** it emits a structured JSON error to stdout

#### Scenario: CLI validation error produces structured output

- **GIVEN** an invalid output format `--format invalid` is provided
- **WHEN** the CLI is executed with `--format json`
- **THEN** it emits a structured error to stdout
- **AND** the error code is `INVALID_FORMAT` (from `SpecdCliError`)
- **AND** no stack trace is shown in stderr

#### Scenario: Unexpected error produces structured output

- **GIVEN** `--format json` or `--format toon`
- **WHEN** an error outside the Specd Error Contract occurs
- **THEN** stdout holds only `{ result: "error", code: "UNEXPECTED_ERROR", message, exitCode: 3 }` in that format
- **AND** stderr contains the `fatal:` line

### Requirement: Terminal-aware table rendering

#### Scenario: Table columns reduce right-to-left when terminal is constrained

- **GIVEN** a table with columns whose total width exceeds the terminal width
- **WHEN** `renderTable` or `fitColumnsToTerminal` is invoked with a constrained terminal width
- **THEN** the rightmost column width is reduced first down to the minimum threshold (default 10)
- **AND** preceding columns are reduced progressively only after subsequent columns reach the minimum threshold

#### Scenario: Unconstrained non-TTY rendering preserves natural widths

- **GIVEN** a non-interactive environment where `process.stdout.columns` is undefined
- **WHEN** `renderTable` is called without explicit terminal width override
- **THEN** column widths are preserved at their natural unconstrained dimensions

### Requirement: Decoupled program instantiation

#### Scenario: Factory returns executable Commander instance without argument parsing

- **WHEN** `createProgram()` is invoked
- **THEN** a fully assembled Commander `Command` instance is returned with all top-level commands registered
- **AND** the instance can be introspected without parsing CLI arguments or calling `process.exit`

### Requirement: Guide SDK Command Registration

#### Scenario: 'specd guide-sdk' appears in root help as a top-level command

- **WHEN** `specd --help` is executed
- **THEN** `guide-sdk` MUST be listed as a top-level command
- **AND** it MUST be listed as a sibling of `guide`, not nested beneath it

#### Scenario: 'specd guide-sdk' is resolvable

- **WHEN** `specd guide-sdk` is executed with no further arguments
- **THEN** it MUST resolve the command rather than failing as unknown
- **AND** it MUST display the SDK documentation catalog

#### Scenario: Command inherits configuration discovery

- **GIVEN** a `specd.yaml` discovered by walking up from the working directory
- **WHEN** `specd guide-sdk` is executed
- **THEN** the configuration MUST be resolved exactly as it is for `specd guide`

#### Scenario: Command honours the global --config override

- **GIVEN** an explicit `--config` path supplied before the subcommand
- **WHEN** `specd guide-sdk` is executed
- **THEN** the supplied configuration MUST be used

#### Scenario: Command honours the local --config override

- **GIVEN** an explicit `--config` path supplied after the command name
- **WHEN** `specd guide-sdk` is executed
- **THEN** it MUST behave equivalently to the global position

#### Scenario: Successful output goes to stdout and errors to stderr

- **WHEN** `specd guide-sdk` runs successfully
- **THEN** output MUST be written to stdout
- **AND** nothing MUST be written to stderr

#### Scenario: Command follows the standard exit codes

- **WHEN** `specd guide-sdk` succeeds
- **THEN** the exit code MUST be `0`
- **WHEN** a guide domain error occurs, such as an unknown topic
- **THEN** the exit code MUST be `1`

#### Scenario: Command uses the standard CLI error rendering

- **WHEN** `specd guide-sdk` fails with a guide domain error
- **THEN** the message MUST use `error: [<CODE>] <message>`
- **AND** it MUST NOT use a `Guide error:` prefix

#### Scenario: Guide stack traces follow the shared rule

- **GIVEN** neither `-v` nor `SPECD_LOG_LEVEL=debug|trace`
- **WHEN** an expected guide failure occurs
- **THEN** no stack trace is printed
- **AND** with either of them, the stack trace is printed

#### Scenario: Command supports the standard --format flag

- **WHEN** `specd guide-sdk --format json` is executed
- **THEN** structured JSON MUST be emitted
- **WHEN** `specd guide-sdk --format toon` is executed
- **THEN** structured TOON MUST be emitted

#### Scenario: Command help declares its json and toon schemas

- **WHEN** `specd guide-sdk --help` is executed
- **THEN** the help output MUST document the `json` output schema
- **AND** it MUST document the `toon` output schema

#### Scenario: Excess positional arguments are rejected

- **WHEN** `specd guide-sdk one two three` is executed with no argument accepting that arity
- **THEN** the command MUST reject the invocation
- **AND** it MUST exit with the standard error exit code

#### Scenario: Existing commands are unaffected

- **WHEN** the standard command surface is exercised after `guide-sdk` is registered
- **THEN** every pre-existing command MUST behave exactly as before
- **AND** `guide` MUST still serve the user guide collection

#### Scenario: The SDK catalog is not reachable from the main guide entry point

- **WHEN** the main `@specd/guide` entry point is inspected
- **THEN** the SDK collection factory and catalog MUST NOT be exported from it

#### Scenario: The SDK catalog is loaded only when guide-sdk runs

- **GIVEN** a CLI invocation that does not run a `guide-sdk` subcommand
- **WHEN** the process executes
- **THEN** the SDK catalog module MUST NOT be loaded
