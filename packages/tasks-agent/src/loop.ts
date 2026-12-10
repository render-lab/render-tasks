import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type AgentDeps } from "./client.js";
import { LOOP_RETRY } from "./retry.js";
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
 * Children keep their own retry policies. The parent has zero retries because
 * rerunning it would repeat completed decisions and tool effects.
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
export const loop = task({ name: "agent.loop", retry: LOOP_RETRY }, loopImpl);
