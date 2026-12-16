# ADR-0034: Avoid automatic retries after uncertain writes

Status: Accepted

## Context

The local Render runner repeated seven operations when a simulated provider
accepted a write and then dropped the response. Both language packs produced
two effects. A client timeout cannot establish whether a provider committed a
write, and these tasks do not carry a durable provider deduplication key.

## Decision

Set zero task retries for Gmail send, reply and forward, Slack postMessage and
uploadFile, Notion appendBlock, and Render triggerDeploy. The deploy trigger
also bypasses HTTP backoff. Read-only polling keeps its existing policy.

## Consequences

These writes can fail on the first transient error, even before delivery.
Callers must reconcile the destination before resubmitting. A partial Notion
append can leave earlier chunks in place. Parent replays and explicit reruns
can still duplicate effects. This policy gives no exactly-once guarantee.
