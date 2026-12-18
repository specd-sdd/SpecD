---
'@specd/specd': minor
---

20261218 - change-deferred-implementation-removals: Adds explicit deferred implementation-link removals to active changes so obsolete file-level and symbol-level links can be recorded in manifest.json (removedImplementationLinks) even when the target file no longer exists on disk, while keeping spec-lock.json untouched until archival. During ArchiveChange, deferred removals are applied atomically before additive link merges through SpecRepository, and both the SDK review builder and CLI (changes implementation list/review/remove) surface scheduled removals alongside confirmed links (Closes #67).

Modified packages:

- @specd/core
- @specd/sdk
- @specd/cli

Specs affected:

- `core:change`
- `core:change-manifest`
- `core:update-implementation-tracking`
- `core:get-implementation-review`
- `core:archive-change`
- `sdk:build-implementation-review`
- `cli:change-implementation`
