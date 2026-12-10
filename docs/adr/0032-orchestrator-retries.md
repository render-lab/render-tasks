# ADR-0032: Retry individual operations in task orchestrators

Status: Accepted

## Context

On hosted Render with SDK 1.15, a task parent intentionally failed after its child finished. The second parent attempt created a different child run. The agent loop and service provisioning had assumed that Render would reuse the first child result. [Hosted verification](../verification-tracker.md#hosted-approval-flow-on-december-10-2026)

## Decision

Disable automatic parent retries in the agent loop and service provisioning. A tool keeps its own retry policy. Provisioning reconciles the service, then dispatches the read-only deploy check with its specific deploy ID. When the initial ID is absent, a read-only child retries a service-specific lookup until an ID is available. The status child then polls only that ID. A failed deploy returns its status so existing callers can repair it.

Use a separately named flow for orchestration that must resume completed actions. Preserve existing task slugs for callers using task dispatch. Side effects inside a retried child still require vendor idempotency or reconciliation.

## Consequences

The agent task can stop after a partially completed run. Callers must inspect its child runs before restarting it. A failed provisioning parent can also be started explicitly after inspection. The read-only deploy child uses its existing 30-minute polling window.
