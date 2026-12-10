# ADR-0032: Retry individual operations in task orchestrators

Status: Accepted

## Context

On SDK 1.15 and CLI 2.43, a task retry after a successful child produced a second child run ID and repeated its effect. Both the agent loop and service provisioning previously assumed the runtime would reuse that result.

## Decision

Disable automatic parent retries in the agent loop and service provisioning. A tool keeps its own retry policy. Provisioning reconciles the service, then dispatches the read-only deploy check with its specific deploy ID. Only that child retries a pending deploy. A failed deploy returns its status so existing callers can repair it.

Use a separately named flow for orchestration that must resume completed actions. Preserve existing task slugs for callers using task dispatch. Side effects inside a retried child still require vendor idempotency or reconciliation.

## Consequences

The agent task can stop after a partially completed run. Callers must inspect its child runs before restarting it. A failed provisioning parent can also be started explicitly after inspection. The read-only deploy child uses its existing 30-minute polling window.
