// @render-lab/tasks-render — durable Render control-plane tasks (first-party, ADR-0015).
//
// Importing this module registers render.getService, render.triggerDeploy,
// render.awaitInitialDeployId, render.awaitDeploy, render.scaleService, render.suspendService,
// render.resumeService, render.provisionPostgres, render.provisionKeyValue,
// render.createPrivateService, render.ensureService, render.provisionService,
// render.createProject, render.deleteProject, render.deleteResource, and
// render.getDeployDiagnostics with the Workflows TaskRegistry as a side effect.
//
// Scope is the durable orchestration verbs only — NOT an API mirror. Read-only
// browsing and config CRUD stay with the Dashboard, CLI, Blueprints, and the
// Render MCP.

export * from "./types.js";
export {
  renderFetchPort,
  defaultDeps,
  type RenderPort,
  type RenderDeps,
  type FetchLike,
} from "./client.js";
export {
  RENDER_RETRY,
  AWAIT_DEPLOY_RETRY,
  PROVISION_RETRY,
} from "./retry.js";
export { getService, getServiceImpl } from "./getService.js";
export { triggerDeploy, triggerDeployImpl } from "./triggerDeploy.js";
export { awaitInitialDeployId, awaitInitialDeployIdImpl } from "./awaitInitialDeployId.js";
export { awaitDeploy, awaitDeployImpl } from "./awaitDeploy.js";
export { scaleService, scaleServiceImpl } from "./scaleService.js";
export { suspendService, suspendServiceImpl } from "./suspendService.js";
export { resumeService, resumeServiceImpl } from "./resumeService.js";
export { provisionPostgres, provisionPostgresImpl } from "./provisionPostgres.js";
export { provisionKeyValue, provisionKeyValueImpl } from "./provisionKeyValue.js";
export { createPrivateService, createPrivateServiceImpl } from "./createPrivateService.js";
export { ensureService, ensureServiceImpl, type EnsureServiceResult } from "./ensureService.js";
export {
  provisionService,
  provisionServiceImpl,
  type ProvisionServiceDeps,
} from "./provisionService.js";
export { createProject, createProjectImpl } from "./createProject.js";
export { deleteProject, deleteProjectImpl } from "./deleteProject.js";
export { deleteResource, deleteResourceImpl } from "./deleteResource.js";
export {
  getDeployDiagnostics,
  getDeployDiagnosticsImpl,
} from "./getDeployDiagnostics.js";
