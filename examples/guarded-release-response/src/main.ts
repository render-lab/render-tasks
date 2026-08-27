// Entry point for the guarded-release-response Workflow service.
//
// Importing ./pipeline registers release.guardAndRespond AND, transitively,
// every vendor task it composes — datadog.getMonitor/createIncident/
// awaitMonitorRecovery, posthog.runQuery/awaitQuery, workos.listEvents, and
// launchdarkly.createApprovalRequest/awaitApproval/applyApprovalRequest —
// because each package calls task(...) at module load. All register into the
// one shared @renderinc/sdk TaskRegistry (the peerDependency guarantees a
// single copy), so subtask dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
