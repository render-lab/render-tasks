// @render-lab/tasks-agent — durable ReAct agent tasks.
//
// Importing this module registers agent.plan, agent.step, agent.reflect, and
// agent.loop with the Workflows TaskRegistry as a side effect (each `task(...)`
// call runs at load). Tools are themselves Render tasks (ADR-0012): a workflow
// registers a `ToolBinding` whose `run` awaits a wrapped task, and `agent.loop`
// dispatches tool calls as durable subtasks that replay from checkpoint on a
// mid-loop crash. Each task also exports its raw `*Impl` for wrapping/testing.

export * from "./types.js";
export {
  toolRegistry,
  registerAgentTool,
  defaultDeps,
  type AgentDeps,
  type ToolBinding,
} from "./client.js";
export { AGENT_RETRY } from "./retry.js";
export {
  buildStepPrompt,
  buildPlanPrompt,
  buildReflectPrompt,
  formatHistory,
} from "./prompts.js";
export { step, stepImpl, stepDefaultDeps, type StepDeps } from "./step.js";
export { plan, planImpl, planDefaultDeps, type PlanDeps } from "./plan.js";
export {
  reflect,
  reflectImpl,
  reflectDefaultDeps,
  type ReflectDeps,
} from "./reflect.js";
export { loop, loopImpl } from "./loop.js";
