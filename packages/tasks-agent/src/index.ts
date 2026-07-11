// @render-lab/tasks-agent — durable ReAct agent tasks.
//
// Importing this module registers agent.plan, agent.step, agent.reflect,
// agent.loop, agent.runTool, agent.compressHistory, agent.route, and agent.memory
// with the Workflows TaskRegistry as a side effect (each `task(...)` call runs at
// load). Tools are themselves Render tasks (ADR-0012): a workflow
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
  buildCompressPrompt,
  buildRoutePrompt,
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
export {
  runTool,
  runToolImpl,
  runToolDefaultDeps,
  type RunToolDeps,
} from "./runTool.js";
export {
  compressHistory,
  compressHistoryImpl,
  compressHistoryDefaultDeps,
  type CompressHistoryDeps,
} from "./compressHistory.js";
export {
  route,
  routeImpl,
  routeDefaultDeps,
  type RouteDeps,
} from "./route.js";
export {
  memory,
  memoryImpl,
  memoryDefaultDeps,
  requireKv,
  type MemoryDeps,
  type MemoryKvPort,
} from "./memory.js";
