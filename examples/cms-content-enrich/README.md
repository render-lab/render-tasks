# cms-content-enrich

Demo [Render Workflow](https://render.com/docs/workflows): when a document is published in [Sanity](https://www.sanity.io), enrich it with an LLM-generated SEO/social summary and write the summary back.

Composes two task packages:

- [`@render-lab/tasks-sanity`](../../packages/tasks-sanity) — `sanity.getDocument`, `sanity.patchDocument`
- [`@render-lab/tasks-llm`](../../packages/tasks-llm) — `llm.summarize`

```
Sanity publish webhook  ─▶  cms.enrichDocument
                              1. sanity.getDocument   (fetch the published doc)
                              2. llm.summarize        (generate an excerpt)
                              3. sanity.patchDocument  (write it back, unless DRY_RUN)
```

Each `ctx.run` on a package task is a durable, independently-retried chained run — the whole workflow is ~30 lines of glue in [`src/enrich.ts`](src/enrich.ts).

## Run it

```bash
pnpm -r build                                              # build the packages first
cp examples/cms-content-enrich/.env.example examples/cms-content-enrich/.env  # then fill it in
render workflows dev -- pnpm -C examples/cms-content-enrich dev
render workflows tasks list --local                        # see sanity.*, llm.*, cms.enrichDocument
render workflows start cms.enrichDocument --local --input='[{"documentId":"<id>","dryRun":true}]'
```

`DRY_RUN=true` (the default) generates the summary but does not patch Sanity. Set `DRY_RUN=false` (or pass `{ dryRun: false }`) to write the `excerpt` field back.

## Trigger on publish

Point a Sanity [GROQ-powered webhook](https://www.sanity.io/docs/webhooks) at the trigger web service and map it to `cms.enrichDocument` with the published document id:

```ts
import { sanityAdapter } from "@render-lab/tasks-sanity/webhooks";

const adapter = sanityAdapter({
  // secret defaults to SANITY_WEBHOOK_SECRET
  onEvent: ({ payload }) =>
    payload._type === "post"
      ? { task: "cms.enrichDocument", args: [{ documentId: payload._id }] }
      : null,
});
```

## Tests

- `pnpm -C examples/cms-content-enrich test` — Tier 1 composition test (hermetic; fakes injected at the vendor boundary).
- `RUN_LIVE=1 pnpm -C examples/cms-content-enrich test:live` — Tier 2, hits real Sanity + LLM (dry-run); needs the env vars above plus a real `CMS_ENRICH_DOCUMENT_ID`.
