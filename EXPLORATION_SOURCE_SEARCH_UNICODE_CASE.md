# Source search: non-ASCII case folding (`İ`)

Date: 2026-12-25. Found while implementing `graph-search-file-source-perf`. Left out of that change.

## Symptom

`specd graph search 'İstanbul' --files` returns nothing for a file containing `İstanbul`
(SQLite store).

## Cause

JavaScript and SQLite lowercase `İ` (U+0130) differently.

- `'İ'.toLowerCase()` gives two code units: `i` + U+0307.
- `searchSourceCandidates` (`packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`)
  lowercases every term in JS before querying.
- `file_content_fts` (`tokenize = 'trigram'`) does not treat that pair as equal to `İ`.

So no candidate file is returned and the exact-match step never runs. The exact-match step
already handles both spellings (`foldedForms` in `search-code-graph.ts`). Its unit test
passes because the in-memory store lowercases content in JS.

The candidate query terms were not changed by `graph-search-file-source-perf`, so the gap
predates it.

## Probe results (SQLite 3.51.3)

Content rows: precomposed `İstanbul`, decomposed `i̇stanbul`, `istanbul`, `ISTANBUL`.

| Query term                            | trigram (current)      | trigram `remove_diacritics 1` | porter   | `instr(lower(content), ?)` |
| ------------------------------------- | ---------------------- | ----------------------------- | -------- | -------------------------- |
| `İstanbul` lowercased by JS (current) | decomposed only        | all four                      | all four | decomposed only            |
| `İstanbul` with `İ` kept              | precomposed only       | all four                      | all four | precomposed only           |
| `istanbul`                            | `istanbul`, `ISTANBUL` | all four                      | all four | `istanbul`, `ISTANBUL`     |

- Symbols, specs and documents use `porter` tables, so this probe suggests they are not
  affected. Not checked end to end.
- Related gap: SQLite `lower()` folds ASCII only (`lower('İ CAFÉ')` is `İ cafÉ`). Queries
  whose terms are all shorter than 3 characters use `instr(lower(content), ?)`, so they are
  case-sensitive for non-ASCII letters (`é` does not find `É`). The trigram index does fold
  `É`/`é`, so longer terms are fine.

## Options

1. **Add the precomposed spelling to the candidate terms** (recommended). After lowercasing,
   for each term containing `i` + U+0307 also query the same term with `İ`. Query-only, no
   schema change, no reindex. Covers the trigram and `instr` branches. The page size and
   cursor logic are unaffected.
2. **`tokenize = 'trigram remove_diacritics 1'`.** Needs a schema change and a reindex. It also
   makes `cafeteria` match `CAFÉTERIA` at the candidate stage; the exact-match step would then
   find no occurrence, so those candidates cost work and show nothing. A behaviour decision.
3. **Keep the limit** and state it in `code-graph:graph-store`.

## For the future change

- Specs: `code-graph:graph-store` (candidate lookup). `code-graph:composition` already requires
  case-insensitive source matching with original offsets.
- Test against the SQLite store, not only the in-memory one: a contract test in
  `packages/code-graph/test/domain/ports/graph-store.contract.ts` covers both.
- Cases: precomposed and decomposed content; a 1–2 character term with a non-ASCII letter.
- Decide whether `istanbul` should find `İstanbul`. Today it does not, in either store.
