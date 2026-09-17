# ADR-0030: Notion relation properties return page ids, not resolved titles

- **Status:** Accepted
- **Date:** 2026-09-04
- **Deciders:** @Ho1yShif

## Context

`simplifyProperty` in `tasks-notion` flattens one raw Notion property into a
JSON-serializable value, and every relation column returned `null` through
`default`. Relations were therefore invisible to `queryDatabase`,
`queryDataSource`, and `getPage`, which all flatten through `simplifyPage`.

Notion sends only page ids for a relation. A related row's title is not in the
payload, so returning titles means one `retrieve page` call per id, and Notion has
no batch page-get endpoint.

## Decision

A relation column reads as an array of related page ids.

```ts
case "relation":
  return ((prop.relation as Array<{ id: string }>) ?? []).map((r) => r.id);
```

`simplifyProperty` stays a pure synchronous function with no network access. We do
not ship a task that resolves ids to titles yet. A caller that needs the related
row's fields queries the related data source and joins on the id.

## Consequences

Reading a relation costs nothing and needs no fake in a unit test. Ids are also the
handle a caller needs to write back to the related row, and they stay stable when
someone renames a row.

Callers do the join themselves. That is the cheaper path when the caller already
reads the related database — grouplink queries the people database for each name
and tagline regardless — and it is extra code when the caller wants titles alone.

Do not add the resolve step inside `simplifyProperty`. Fetching per id would put an
unbounded fan-out inside one task attempt, subject to Notion's rate limit, and a
retry would repeat all of it.

Revisit when a caller needs titles without already holding the related rows. The
shape to build then is a general batch read, something like
`notion.getPages({ pageIds })`, not a relation-specific resolver.

`rollup`, `formula`, and `files` still return `null`.

## References

- `packages/tasks-notion/src/client.ts` — the `relation` case in `simplifyProperty`
- [ADR-0003](0003-json-serializable-dtos.md) — only JSON-serializable DTOs cross a
  task boundary
