import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  completeImpl,
  extractJson,
  DEFAULT_MODEL,
  type CompleteInput,
  type CompleteResult,
} from "@render-lab/tasks-llm";
import { buildRoutePrompt } from "./prompts.js";
import { AGENT_RETRY } from "./retry.js";
import type { RouteInput, RouteResult } from "./types.js";

export interface RouteDeps {
  complete: (input: CompleteInput) => Promise<CompleteResult>;
}

/**
 * Production deps for route. A factory rather than a constant: dispatching a
 * chained run needs the calling task's context, which only exists per run.
 */
export const routeDefaultDeps = (ctx: TaskContext): RouteDeps => ({
  complete: (input) => completeImpl(ctx, input),
});

/**
 * Raw implementation of agent.route — pick one of the given routes for a goal.
 * Asks the model (through the shared `complete` seam) to choose a route name and
 * validates it against the provided routes: an unknown or unparseable choice
 * falls back to the first route rather than throwing, since a route is a
 * best-effort dispatch hint. Throws only when no routes are provided.
 */
export async function routeImpl(
  ctx: TaskContext,
  input: RouteInput,
  deps: RouteDeps = routeDefaultDeps(ctx),
): Promise<RouteResult> {
  if (input.routes.length === 0) {
    throw new Error("agent.route: no routes provided to choose from.");
  }

  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const { system, prompt } = buildRoutePrompt(input);
  const res = await deps.complete({ prompt, system, model, ledger: input.ledger });

  const parsed = extractJson<{ route?: unknown; reasoning?: unknown }>(res.text);
  const chosen = typeof parsed?.route === "string" ? parsed.route : "";
  const match = input.routes.find((r) => r.name === chosen);
  const reasoning =
    typeof parsed?.reasoning === "string" ? parsed.reasoning : undefined;

  if (match) return { route: match.name, reasoning };

  // Fall back to the first route when the model picks nothing valid.
  return {
    route: input.routes[0]!.name,
    reasoning: reasoning
      ? `${reasoning} (fell back to first route)`
      : "fell back to first route (model returned no valid route)",
  };
}

/** Goal-to-route selection. */
export const route = task(
  { name: "agent.route", retry: AGENT_RETRY },
  routeImpl,
);
