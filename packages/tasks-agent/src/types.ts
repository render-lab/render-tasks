// JSON-serializable DTOs for the agent.* tasks. Everything that crosses a task
// boundary — including tool args, step history, and the loop result — round-trips
// as JSON. Tools are Render tasks (see ADR-0012), so a tool's args and its string
// observation are the only things that travel across the tool boundary.

export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [k: string]: Json };

/** Declares a tool the agent may call. `parameters` is a JSON Schema for its args. */
export interface AgentTool {
  name: string;
  description: string;
  parameters: { [k: string]: Json };
}

/** One entry in the agent's scratchpad — a thought, the tool it ran, and the result. */
export interface AgentStepRecord {
  thought?: string;
  tool?: string;
  args?: { [k: string]: Json };
  observation?: string;
}

/** A single decision from the model: call a tool, or finish with a final answer. */
export interface AgentAction {
  type: "tool" | "final";
  thought?: string;
  tool?: string;
  args?: { [k: string]: Json };
  answer?: string;
}

export interface PlanInput {
  goal: string;
  context?: string;
  model?: string;
  /** Cost-ledger id, forwarded to every underlying llm call (see llm.costReport). */
  ledger?: string;
}

export interface PlanResult {
  steps: string[];
  model: string;
}

export interface StepInput {
  goal: string;
  history: AgentStepRecord[];
  tools: AgentTool[];
  system?: string;
  model?: string;
  /** Cost-ledger id, forwarded to every underlying llm call (see llm.costReport). */
  ledger?: string;
}

export interface StepResult extends AgentAction {
  model: string;
}

export interface ReflectInput {
  goal: string;
  history: AgentStepRecord[];
  model?: string;
  /** Cost-ledger id, forwarded to every underlying llm call (see llm.costReport). */
  ledger?: string;
}

export interface ReflectResult {
  done: boolean;
  critique: string;
  model: string;
}

export interface LoopInput {
  goal: string;
  /** Restrict the loop to these registered tools. Omit to expose all of them. */
  toolNames?: string[];
  maxSteps?: number;
  system?: string;
  model?: string;
  /** Cost-ledger id, forwarded to every underlying llm call (see llm.costReport). */
  ledger?: string;
}

export interface LoopResult {
  answer: string;
  steps: AgentStepRecord[];
  stepCount: number;
  stoppedReason: "final" | "maxSteps";
}

/** Run one named tool as its own durable subtask. `args` are the tool's JSON args. */
export interface RunToolInput {
  tool: string;
  args?: { [k: string]: Json };
}

export interface RunToolResult {
  tool: string;
  output: string;
}

/** Compress a long agent trace into a short summary that fits the model's context. */
export interface CompressHistoryInput {
  history: AgentStepRecord[];
  /** Soft cap on the summary length. Defaults to 150. */
  maxWords?: number;
  model?: string;
  /** Cost-ledger id, forwarded to every underlying llm call (see llm.costReport). */
  ledger?: string;
}

export interface CompressHistoryResult {
  summary: string;
}

/** One candidate route (tool-set / sub-workflow) the router may pick. */
export interface AgentRoute {
  name: string;
  description: string;
}

/** Pick one of `routes` for a goal. */
export interface RouteInput {
  goal: string;
  routes: AgentRoute[];
  model?: string;
  /** Cost-ledger id, forwarded to every underlying llm call (see llm.costReport). */
  ledger?: string;
}

export interface RouteResult {
  route: string;
  reasoning?: string;
}

/** A KV-backed scratchpad op: read (`get`) or write (`set`) one key. */
export interface MemoryInput {
  op: "get" | "set";
  key: string;
  /** Required for `set`; ignored for `get`. */
  value?: string;
}

export type MemoryResult =
  | { key: string; value: string | null }
  | { key: string; ok: true };
