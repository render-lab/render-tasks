# ADR-0013: Vendor-first package shape; capability packs by exception

- **Status:** Accepted
- **Date:** 2026-07-09
- **Deciders:** Raph

## Context

[`catalog.md`](../../catalog.md)'s original "one rule" defaulted to **capability** packages
(swappable drivers behind one surface) whenever a workflow author might swap the provider
without rewriting, reserving **brand** packages for cases where the product's object model is
the point. In practice almost everything shipped is already a brand pack (github, slack,
notion, linear, stripe, sentry, jira, discord, intercom, hubspot, shopify, gitlab, figma,
cloudflare, gmail, gcal, gdrive); only a handful are capabilities (llm, email, scrape,
storage, keyvalue, http, agent).

Two forces argue for making brand/vendor the *default*, not the exception:

1. **Partnerships & GTM.** A vendor pack is a clean, ownable unit — "the official ElevenLabs
   task pack for Render Workflows" is a co-marketable, co-maintainable asset. "ElevenLabs is
   one of four drivers behind `voice.synthesize`" is not.
2. **Differentiated tools lose their value under a shared surface.** You choose Firecrawl,
   Exa, Deepgram, or E2B *for* their unique features; a lowest-common-denominator capability
   interface throws away the reason you picked them.

Capability abstractions still genuinely earn their place for **commodities** — things you swap
rather than choose, where the shared interface is honest and swap-demand is real (LLMs, most
obviously — see [ADR-0006](0006-provider-agnostic-llm-contract.md)).

## Decision

**Default to a vendor (brand) package — one pack per product.** Build a capability pack only
for a short, **enumerated** list of commodities.

Decide with one tell: **do people *choose* this tool, or *swap* it?**

- **Choose it** (differentiated features, and/or a partnership to be had) → **vendor pack**,
  full-fidelity to that product's object model (`tasks-elevenlabs`, `tasks-firecrawl`,
  `tasks-exa`, `tasks-e2b`, …).
- **Swap it** freely — a commodity with an honest shared interface → **capability pack**.

The capability exception list is **closed**: `tasks-llm`, `tasks-embed`, `tasks-storage`,
`tasks-keyvalue`, `tasks-http`, `tasks-scrape` (plain fetch/extract), `tasks-email`
(transactional delivery), plus orchestration primitives with no vendor to name (`tasks-agent`,
`tasks-eval`, `tasks-mcp`, native `tasks-rag`). Adding to this list requires an ADR.

Corollary: **differentiated agentic tools are vendor packs, not drivers.** Firecrawl is
`tasks-firecrawl`, not a driver inside `tasks-scrape`; ElevenLabs is `tasks-elevenlabs`, not a
driver inside a `voice` capability. A vendor that also offers a commodity endpoint keeps that
endpoint in the relevant capability pack (e.g. OpenAI's chat/embeddings live in `tasks-llm`/
`tasks-embed`) while its differentiated products get their own vendor packs.

This **supersedes the capability-first framing** of catalog.md's "one rule" (rewritten to
match). [ADR-0006](0006-provider-agnostic-llm-contract.md) stands: `tasks-llm` is the reference
capability exception.

## Consequences

- Most new packages — especially the modern agentic tools — are vendor packs: simpler to
  build (no multi-driver abstraction), full-fidelity to the API, and partnership-ready.
- More packages overall; each is smaller and independently ownable. Maintenance is spread,
  not concentrated in leaky abstractions.
- A few borderline commodities (vector DBs, transactional email) are judgment calls; the
  enumerated list is the tiebreaker, and moving a package across the line is an ADR-worthy
  change.
- A capability *facade* over vendor packs can still be added later **if** real swap-demand
  appears (e.g. a thin `search.web` over `tasks-exa`/`tasks-tavily`) — but only then, never
  speculatively.

## References

- [`catalog.md`](../../catalog.md) — "The one rule that decides a package's shape" (rewritten).
- [ADR-0006](0006-provider-agnostic-llm-contract.md) — the reference capability exception.
