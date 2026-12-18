---
'@specd/specd': patch
---

20261218 - archive-merge-persisted-implementation: Fixes ArchiveChange so archive-time materialization merges confirmed implementationLinks additively onto each spec's persisted spec-lock.json.implementation array via SpecRepository and applyPersistedImplementationMutation, instead of overwriting previously persisted links (Phase 1 of #67). Deduplicates and merges raw paths normalizing to the same canonical workspace:path, deduplicates symbols on initial insert, and preserves existing links on spec-only changes and --allow-out-of-scope publications. Also restores 708 verified historical implementation links across 144 spec-lock.json files dropped by prior archive commits using specd specs implementation add (Refs #67).

Modified packages:

- @specd/core

Specs affected:

- `core:archive-change`
- `core:spec-lock`
