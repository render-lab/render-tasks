# ADR-0028: pgvector ops live in the tasks-render-postgres pack

- **Status:** Accepted
- **Date:** 2026-08-03
- **Deciders:** Raph

## Context

Render Managed Postgres ships pgvector, and "RAG on Render" is a story the platform
already tells — but the first-party postgres pack offered nothing above raw
`postgres.query`. Every workflow that wants a vector store hand-rolled the same
things: extension + table + ANN-index DDL (where index type, operator class, and
dimensions are exactly what people get wrong on day one), vector-literal formatting,
cosine-search SQL, and upsert plumbing. The shadow-content pipeline is a live
example: its `RAG_SEARCH_SQL` and its stale, orphaned `documents` table both exist
because there was no pack surface for this. A planned `tasks-rag` capability pack
(fetch → chunk → embed → sync) will need these primitives below it, so they must be
independently useful first.

## Decision

Four vector tasks and one shared helper module ship inside `tasks-render-postgres`,
not a new pack: `postgres.setupVectorStore`, `postgres.upsertVectors`,
`postgres.searchVectors`, `postgres.deleteVectors` (`src/setupVectorStore.ts`,
`upsertVectors.ts`, `searchVectors.ts`, `deleteVectors.ts`), plus
`src/identifiers.ts` (`quoteIdent`, `vectorLiteral` — no `task()` call, a utility
module like `retry.ts`).

- **Placement.** pgvector is a Postgres *extension*, not a vendor with its own API —
  it belongs with the pack that already owns the Render Postgres connection
  (`PostgresPort`, `PG_RETRY`), per [ADR-0015](0015-render-first-party-primitive-packs.md)'s
  first-party-primitive territory. No new package, no client changes.
- **Naming mirrors `tasks-pinecone` where the surface matches.** `upsertVectors` and
  `deleteVectors` are exact mirrors of `pinecone.upsertVectors` /
  `pinecone.deleteVectors`. Search is `searchVectors`, not Pinecone's bare
  `search` — the `postgres` namespace already carries general-purpose query tasks
  (`postgres.query`), so the `Vectors` suffix keeps the vector surface
  self-describing there. The shared goal stands regardless: one portable mental
  model across vector stores. Setup is `setupVectorStore` — pgvector needs DDL
  where Pinecone has `provisionIndex`.
- **Schema is opinionated and canonical**: `id text PK, content text, metadata
  jsonb, embedding vector(N), created_at timestamptz, updated_at timestamptz`. Only
  the table name is configurable; column-name configurability is out of scope for
  v1.
- **Cosine-only v1** (`<=>`, `vector_cosine_ops`). Other metrics are a later,
  additive change.
- **Identifier safety is confined to one helper.** `quoteIdent` is the sole place
  SQL is assembled from input — every task passes its `table` input through it
  exactly once, validated against `^[a-zA-Z_][a-zA-Z0-9_]{0,62}$` before any query
  runs. Embeddings and all other values are always bound parameters;
  `vectorLiteral` formats them as `[1,2,3]` text bound with an explicit `::vector`
  cast, never interpolated.
- **Embedding-model fingerprints are out of this pack.** "Which model produced
  these vectors" belongs to the future `tasks-rag` pack; this pack only guarantees
  dimension mismatches fail loudly (pgvector's own error, surfaced untouched).

### Rejected alternatives

- **A separate `tasks-pgvector` pack.** Rejected: pgvector is a Postgres extension,
  not a vendor product with an API of its own — there is nothing to give it an
  independent client, retry policy, or credential story. Splitting it out would
  duplicate the `PostgresPort`/`PG_RETRY` machinery `tasks-render-postgres` already
  owns for one connection.
- **A generic `tasks-vector` capability.** Rejected under [ADR-0013](0013-vendor-first-package-shape.md)'s
  tell: people *choose* a vector store the way they choose a database, not swap it
  like a commodity driver. Each vendor/first-party pack (`tasks-pinecone`,
  `tasks-render-postgres`) owns its own surface instead of hiding behind a
  lowest-common-denominator interface.

## Consequences

- `tasks-render-postgres` stays the one pack a workflow needs for both relational
  and vector access to its Render Postgres instance — no second connection, no
  second credential to wire.
- The naming overlap with `tasks-pinecone` means a workflow swapping vector
  stores carries over `upsertVectors`/`deleteVectors` unchanged; only the search
  call's name differs (`searchVectors` here vs. `pinecone.search`) — a smaller,
  known gap rather than a full mental-model swap, even though the two packs live
  in different placement categories (first-party primitive vs. vendor pack).
- Column-name configurability and non-cosine metrics are deferred; if real demand
  shows up, they are additive changes to this pack, not a reason to split it.
- A future contributor building `tasks-rag` composes on top of these four tasks
  rather than re-deriving DDL or search SQL — and owns embedding-model fingerprints
  itself, since this pack deliberately does not track them.

## References

- Design spec: `docs/superpowers/specs/2026-08-03-pgvector-ops-design.md`.
- Implementation: `packages/tasks-render-postgres/src/identifiers.ts`,
  `src/setupVectorStore.ts`, `src/upsertVectors.ts`, `src/searchVectors.ts`,
  `src/deleteVectors.ts`.
- [ADR-0015](0015-render-first-party-primitive-packs.md) — first-party primitive
  placement this decision follows.
- [ADR-0013](0013-vendor-first-package-shape.md) — the choose-vs-swap tell used to
  reject a generic `tasks-vector` capability.
- Naming reference: `packages/tasks-pinecone/src/upsertVectors.ts`,
  `search.ts`, `deleteVectors.ts`.
