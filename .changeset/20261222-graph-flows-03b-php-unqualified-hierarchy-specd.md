---
'@specd/specd': minor
---

20261222 - graph-flows-03b-php-unqualified-hierarchy: PHP hierarchy clauses that name a type without a matching class-like use now resolve unique same-namespace Parent and leading-backslash \Parent targets, while Other\Base and \A\Base stay on the qualified-name path. Import provenance is written only when a matching class-like use resolved to that hierarchy target; fallback and no-use qualified-name edges keep precedence and the recorded clause range. Compact indexing still records the hierarchy resolution step, and Pass 2 candidate groups use session data only.

Modified packages:

- @specd/code-graph

Specs affected:

- `code-graph:php-language-adapter`
