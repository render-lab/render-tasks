import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { toolRegistry, type ToolBinding } from "./client.js";
import { AGENT_RETRY } from "./retry.js";
import type { RunToolInput, RunToolResult } from "./types.js";

/**
 * Dependency of agent.runTool: the tool registry to resolve the named tool
 * against. Defaults to the module-global `toolRegistry` that a workflow populates
 * with `registerAgentTool` — the same registry `agent.loop` dispatches through.
 * Tests inject a fake registry.
 */
export interface RunToolDeps {
  tools: Record<string, ToolBinding>;
}

export const runToolDefaultDeps: RunToolDeps = {
  tools: toolRegistry,
};

/**
 * Raw implementation of agent.runTool — execute ONE named tool as its own durable
 * subtask. Resolves the tool by name in the injected registry and awaits its
 * `binding.run(args)`, mirroring exactly how `agent.loop` dispatches a tool call
 * (client.ts `ToolBinding.run` → a wrapped subtask). Throws a clear error when the
 * named tool isn't registered so AGENT_RETRY doesn't mask a caller mistake.
 *
 * Use this to run a single tool directly (without the full ReAct loop) while still
 * getting durable retry + dashboard lineage for the call.
 */
export async function runToolImpl(
  ctx: TaskContext,
  input: RunToolInput,
  deps: RunToolDeps = runToolDefaultDeps,
): Promise<RunToolResult> {
  const binding = deps.tools[input.tool];
  if (!binding) {
    throw new Error(
      `agent.runTool: unknown tool "${input.tool}". Register it with ` +
        `registerAgentTool(...) before calling it.`,
    );
  }

  const output = await binding.run(ctx, input.args ?? {});
  return { tool: input.tool, output };
}

/** Run one registered tool as a subtask. */
export const runTool = task(
  { name: "agent.runTool", retry: AGENT_RETRY },
  runToolImpl,
);
