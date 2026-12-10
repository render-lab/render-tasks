# ADR-0012: The durable agent loop drives tasks — steps and tool calls are Render subtasks

- **Status:** Partially superseded by [ADR-0032](0032-orchestrator-retries.md) for parent retry and child replay behavior
- **Date:** 2026-07-08
- **Deciders:** Raph

## Context

A ReAct-style agent runs a loop: the model thinks, picks a tool, the tool runs, the
observation feeds back into the next thought, until the model emits a final answer. In a
plain in-memory implementation that loop is a single long-running function — if the process
crashes on step 7 (a deploy, an OOM, a spot-instance reclaim), the whole run is lost and
must restart from step 1, re-paying every LLM call and every tool side effect.

Render Workflows already give us durable, checkpointed tasks with per-task retry and
dashboard lineage ([ADR-0001](0001-sdk-peer-dependency-shared-registry.md),
[ADR-0005](0005-baked-in-retry-vendor-retries-off.md)). The question is how to structure the
agent loop so that a crash mid-loop resumes near where it stopped instead of at the start,
and so each model decision and each tool call is individually observable and retryable.

## Decision

**The agent loop is a durable task that drives other durable tasks. Both the model decision
and every tool call are their own wrapped Render subtasks.**

- **(a) Tools are Render tasks.** A tool is a `ToolBinding { spec: AgentTool; run(args):
  Promise<string> }` whose `run` awaits a *wrapped* task (e.g. `http.request`,
  `notion.appendBlock`) and returns an observation string. Each tool call is therefore a
  durable subtask with its own retry policy and dashboard lineage.
- **(b) The LLM decision is its own task.** `agent.step` wraps the model call that turns the
  goal + history + tool specs into an `AgentAction` (`{type:"tool", ...}` or
  `{type:"final", answer}`). It, too, is a durable subtask.
- **(c) `agent.loop` is a task that orchestrates step → tool → step.** On restart the loop
  task re-runs from the top, but its already-completed subtasks (each `agent.step` and each
  tool call) replay from the SDK's checkpoint cache, fast-forwarding the loop to the point
  where it crashed instead of re-executing them.

Because replay depends on the subtasks being cached, the loop body must be **deterministic
given its history** and must call **wrapped tasks, not `*Impl`s**, for anything that should
checkpoint. `plan` and `reflect` are additional wrapped decision tasks built on the same
seam.

## Consequences

- A crash mid-loop resumes near the failure point: completed steps and tool calls are not
  re-run, so their LLM cost and side effects are not repeated.
- Every model decision and every tool invocation shows up as its own run in the dashboard,
  with its own retry — you can see exactly which tool call failed and why.
- The loop must stay deterministic given history and must dispatch *wrapped* tasks; calling
  a raw `*Impl` inside the loop silently opts that work out of checkpointing and breaks
  clean resume. This is the load-bearing constraint.
- **Alternatives rejected:** (1) *tools as plain JS functions* — simplest, but each tool
  call gets no per-tool retry, no lineage, and no checkpoint, so a crash re-runs every tool;
  (2) *orchestrating the whole loop in user code* — every example re-implements the driver
  and loses the reusable, durable `agent.loop` task.

## References

- [ADR-0004](0004-export-wrapped-task-and-raw-impl.md) — wrapped task vs raw `*Impl`; the
  loop must dispatch the wrapped variants to checkpoint.
- [ADR-0005](0005-baked-in-retry-vendor-retries-off.md) — per-task retry that makes each
  step and tool call independently observable.
- `packages/tasks-agent/` (`step.ts`, `plan.ts`, `reflect.ts`, `loop.ts`, `client.ts`) and
  `examples/durable-agent/`.
