import { step } from "./step.js";
import type { AgentTool, Json, StepInput, StepResult } from "./types.js";

/**
 * A tool the agent loop can call. **Tools are Render tasks** (ADR-0012): `run`
 * awaits a *wrapped* task, so every tool call becomes a durable subtask with its
 * own retry policy and dashboard lineage, and replays from the SDK's checkpoint
 * cache when the loop task re-runs after a crash. `run` returns the observation
 * string that gets fed back into the model's next step.
 */
export interface ToolBinding {
  spec: AgentTool;
  run(args: { [k: string]: Json }): Promise<string>;
}

/**
 * Dependencies of the agent loop. `step` must be the **wrapped** `agent.step`
 * task (so each decision is a durable subtask); `tools` maps a tool name to its
 * binding. Tests inject a fake `step` and fake tool bindings.
 */
export interface AgentDeps {
  step: (input: StepInput) => Promise<StepResult>;
  tools: Record<string, ToolBinding>;
}

/**
 * Module-global registry of agent tools. A workflow registers its tools once at
 * load via `registerAgentTool`, and `defaultDeps.tools` points at this object so
 * `agent.loop` can dispatch by name. Kept as a mutable singleton so registration
 * is a simple import side effect, mirroring how `task(...)` registers by import.
 */
export const toolRegistry: Record<string, ToolBinding> = {};

/** Register (or replace) a tool the agent loop can dispatch by name. */
export function registerAgentTool(binding: ToolBinding): void {
  toolRegistry[binding.spec.name] = binding;
}

/**
 * Default deps used by the wrapped `agent.loop` task in production: the real
 * durable `agent.step` task and the module-global tool registry. `step` is called
 * through a thin wrapper so it stays the wrapped (checkpointed) task, not the impl.
 */
export const defaultDeps: AgentDeps = {
  step: async (input) => step(input),
  tools: toolRegistry,
};
