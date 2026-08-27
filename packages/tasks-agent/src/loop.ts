import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type AgentDeps } from "./client.js";
import { AGENT_RETRY } from "./retry.js";
import type {
  AgentStepRecord,
  AgentTool,
  LoopInput,
  LoopResult,
} from "./types.js";

/**
 * Raw implementation of agent.loop — the durable ReAct driver.
 *
 * It repeats: ask `deps.step` for the next action, and either finish (a "final"
 * action) or dispatch a tool (`binding.run(args)`) and record the observation.
 *
 * Durability (ADR-0012): in production `deps.step` is the wrapped `agent.step`
 * task and each `binding.run` awaits a wrapped tool task, so both are durable
 * subtasks. If the process crashes mid-loop, the SDK re-runs `agent.loop` from
 * the top, but every completed subtask (each step decision and each tool call)
 * replays from the checkpoint cache — fast-forwarding to exactly where it left
 * off. This only holds while the loop is **deterministic given `history`**: don't
 * introduce nondeterminism (clocks, randomness) outside the wrapped subtasks.
 */
export async function loopImpl(
  ctx: TaskContext,
  input: LoopInput,
  deps: AgentDeps = defaultDeps(ctx),
): Promise<LoopResult> {
  const toolMap: Record<string, AgentDeps["tools"][string]> = input.toolNames
    ? Object.fromEntries(
        input.toolNames
          .filter((name) => deps.tools[name])
          .map((name) => [name, deps.tools[name]!]),
      )
    : deps.tools;

  const specs: AgentTool[] = Object.values(toolMap).map((b) => b.spec);
  const maxSteps = input.maxSteps ?? 10;
  const history: AgentStepRecord[] = [];
  let lastObservation = "";

  for (let i = 0; i < maxSteps; i++) {
    const action = await deps.step({
      goal: input.goal,
      history,
      tools: specs,
      system: input.system,
      model: input.model,
      ledger: input.ledger,
    });

    if (action.type === "final") {
      return {
        answer: action.answer ?? "",
        steps: history,
        stepCount: history.length,
        stoppedReason: "final",
      };
    }

    const toolName = action.tool ?? "";
    const binding = toolMap[toolName];
    if (!binding) {
      history.push({
        thought: action.thought,
        tool: toolName,
        args: action.args,
        observation: `error: unknown tool "${toolName}"`,
      });
      continue;
    }

    const observation = await binding.run(ctx, action.args ?? {});
    lastObservation = observation;
    history.push({
      thought: action.thought,
      tool: toolName,
      args: action.args,
      observation,
    });
  }

  return {
    answer: lastObservation,
    steps: history,
    stepCount: history.length,
    stoppedReason: "maxSteps",
  };
}

/** The ReAct loop; drives step -> tool -> step. */
export const loop = task({ name: "agent.loop", retry: AGENT_RETRY }, loopImpl);
