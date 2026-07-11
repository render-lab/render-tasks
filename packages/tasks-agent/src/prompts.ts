// Pure prompt builders for the agent.* tasks. Kept side-effect free so they're
// trivially unit-testable and so the exact wording the model sees is reviewable
// without running an LLM. Every builder returns { system, prompt }.

import type {
  AgentStepRecord,
  CompressHistoryInput,
  PlanInput,
  ReflectInput,
  RouteInput,
  StepInput,
} from "./types.js";

/** Render the scratchpad so the model can see what it has already tried. */
export function formatHistory(history: AgentStepRecord[]): string {
  if (history.length === 0) return "(none yet)";
  return history
    .map((h, i) => {
      const parts: string[] = [`${i + 1}.`];
      if (h.thought) parts.push(`thought: ${h.thought}`);
      if (h.tool) parts.push(`tool: ${h.tool}(${JSON.stringify(h.args ?? {})})`);
      if (h.observation !== undefined)
        parts.push(`observation: ${h.observation}`);
      return parts.join(" ");
    })
    .join("\n");
}

/**
 * Build the ReAct step prompt. Instructs the model to return ONLY a JSON object
 * matching AgentAction — either a tool call or a final answer — choosing from the
 * tools provided on the input.
 */
export function buildStepPrompt(input: StepInput): {
  system: string;
  prompt: string;
} {
  const toolLines =
    input.tools.length > 0
      ? input.tools
          .map(
            (t) =>
              `- ${t.name}: ${t.description} (args JSON Schema: ${JSON.stringify(
                t.parameters,
              )})`,
          )
          .join("\n")
      : "(no tools available)";

  const system = [
    input.system?.trim(),
    "You are a ReAct agent. You accomplish a goal by choosing one action at a time,",
    "observing the result, and repeating until you can answer.",
    "",
    "Available tools:",
    toolLines,
    "",
    "Respond with ONLY a single JSON object. No prose, no explanation, no markdown fences.",
    'To call a tool: {"type":"tool","tool":"<name>","args":{ ... },"thought":"<why>"}',
    'To finish: {"type":"final","answer":"<the answer>","thought":"<why>"}',
    "The tool name MUST be one of the names listed above. Use type \"final\" once you have enough information.",
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  const prompt = [
    `Goal: ${input.goal}`,
    "",
    "Steps so far:",
    formatHistory(input.history),
    "",
    "What is your next action? Respond with ONLY the JSON object.",
  ].join("\n");

  return { system, prompt };
}

/** Build the planning prompt. The model returns {"steps": ["...", "..."]}. */
export function buildPlanPrompt(input: PlanInput): {
  system: string;
  prompt: string;
} {
  const system = [
    "You are a planning assistant. Break a goal into a short, ordered list of",
    "concrete steps an agent could execute.",
    "",
    'Respond with ONLY a JSON object of the form {"steps":["first step","second step"]}.',
    "No prose, no markdown fences. Keep it to at most 6 steps.",
  ].join("\n");

  const prompt = [
    `Goal: ${input.goal}`,
    input.context ? `\nContext:\n${input.context}` : "",
    "\nProduce the plan as JSON now.",
  ].join("");

  return { system, prompt };
}

/** Build the reflection prompt. The model returns {"done":bool,"critique":"..."}. */
export function buildReflectPrompt(input: ReflectInput): {
  system: string;
  prompt: string;
} {
  const system = [
    "You are a critical reviewer of an agent's progress. Decide whether the goal",
    "has been achieved and give a one-line critique of what to do next.",
    "",
    'Respond with ONLY a JSON object of the form {"done":true|false,"critique":"..."}.',
    "No prose, no markdown fences.",
  ].join("\n");

  const prompt = [
    `Goal: ${input.goal}`,
    "",
    "Steps so far:",
    formatHistory(input.history),
    "",
    "Is the goal achieved? Respond with ONLY the JSON object.",
  ].join("\n");

  return { system, prompt };
}

/**
 * Build the history-compression prompt. Asks for a concise plain-text summary of
 * the trace so it fits back into the model's context. Not JSON — the summary is
 * the raw model text.
 */
export function buildCompressPrompt(input: CompressHistoryInput): {
  system: string;
  prompt: string;
} {
  const maxWords = input.maxWords ?? 150;
  const system = [
    "You compress an AI agent's scratchpad into a short summary so it fits in a",
    "limited context window. Preserve the key facts, decisions, and open threads;",
    "drop redundancy and verbatim tool output.",
    "",
    `Respond with ONLY the summary as plain prose, at most ${maxWords} words.`,
    "No preamble, no markdown fences, no bullet headers.",
  ].join("\n");

  const prompt = [
    "History to summarize:",
    formatHistory(input.history),
    "",
    "Write the summary now.",
  ].join("\n");

  return { system, prompt };
}

/**
 * Build the routing prompt. The model returns
 * {"route":"<name>","reasoning":"..."} choosing one of the named routes.
 */
export function buildRoutePrompt(input: RouteInput): {
  system: string;
  prompt: string;
} {
  const routeLines = input.routes
    .map((r) => `- ${r.name}: ${r.description}`)
    .join("\n");

  const system = [
    "You are a router. Given a goal and a set of named routes, pick the single",
    "best route to handle the goal.",
    "",
    "Available routes:",
    routeLines,
    "",
    'Respond with ONLY a JSON object of the form {"route":"<name>","reasoning":"..."}.',
    "The route MUST be exactly one of the names listed above. No prose, no markdown fences.",
  ].join("\n");

  const prompt = [
    `Goal: ${input.goal}`,
    "",
    "Which route? Respond with ONLY the JSON object.",
  ].join("\n");

  return { system, prompt };
}
