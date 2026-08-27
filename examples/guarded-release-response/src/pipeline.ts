import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  getMonitor,
  getMonitorImpl,
  createIncident,
  createIncidentImpl,
  awaitMonitorRecovery,
  awaitMonitorRecoveryImpl,
  defaultDeps as datadogDefaultDeps,
} from "@render-lab/tasks-datadog";
import {
  runQuery,
  runQueryImpl,
  awaitQuery,
  awaitQueryImpl,
  defaultDeps as posthogDefaultDeps,
} from "@render-lab/tasks-posthog";
import type { JsonObject } from "@render-lab/tasks-posthog";
import {
  listEvents,
  listEventsImpl,
  defaultDeps as workosDefaultDeps,
} from "@render-lab/tasks-workos";
import {
  createApprovalRequest,
  createApprovalRequestImpl,
  awaitApproval,
  awaitApprovalImpl,
  applyApprovalRequest,
  applyApprovalRequestImpl,
  defaultDeps as launchdarklyDefaultDeps,
} from "@render-lab/tasks-launchdarkly";
import type { FlagInstruction } from "@render-lab/tasks-launchdarkly";
import {
  loadConfig,
  type GuardedReleaseConfig,
  type GuardedReleaseInput,
} from "./config.js";

/**
 * The workflow result. It carries only JSON-safe IDs, counts, states, and
 * booleans — never a vendor object, monitor payload, or query result body — so
 * it stays well under the Render Workflows 4 MB payload cap.
 */
export interface GuardedReleaseResult {
  action: "none" | "flag-disabled";
  monitorState: string;
  queryId: string;
  affectedEventCount: number;
  incidentId: string | null;
  approvalRequestId: string | null;
  recovered: boolean;
}

/**
 * An impl's signature with the context removed. The forwarding closures below
 * dispatch through ctx.run, so a dependency only needs the task's own input.
 */
type WithoutCtx<F> = F extends (ctx: TaskContext, ...args: infer A) => infer R
  ? (...args: A) => R
  : never;

/**
 * The seam that keeps orchestration hermetically testable. Every vendor task
 * this workflow composes is reached through one injected raw-implementation
 * signature. Tier 1 tests pass `vi.fn()` fakes bound to fake vendor ports;
 * production passes {@link defaultGuardedReleaseDeps}, whose entries invoke the
 * wrapped durable tasks so each retains its package's retry policy, task
 * boundary, and per-run observability.
 */
export interface GuardedReleaseDeps {
  getMonitor: WithoutCtx<typeof getMonitorImpl>;
  createIncident: WithoutCtx<typeof createIncidentImpl>;
  awaitMonitorRecovery: WithoutCtx<typeof awaitMonitorRecoveryImpl>;
  runQuery: WithoutCtx<typeof runQueryImpl>;
  awaitQuery: WithoutCtx<typeof awaitQueryImpl>;
  listEvents: WithoutCtx<typeof listEventsImpl>;
  createApprovalRequest: WithoutCtx<typeof createApprovalRequestImpl>;
  awaitApproval: WithoutCtx<typeof awaitApprovalImpl>;
  applyApprovalRequest: WithoutCtx<typeof applyApprovalRequestImpl>;
}

/**
 * Production wiring: each operation forwards only its JSON input to the wrapped
 * durable task. The wrapped task, called inside the running `guardAndRespond`
 * task, becomes an observable durable sub-task carrying its own retry policy.
 * The forwarding closures deliberately drop the second argument so no vendor
 * port object is ever serialized across a durable task boundary.
 */
// A factory, not a constant: dispatching a wrapped task needs the calling task's context.
const defaultGuardedReleaseDeps = (ctx: TaskContext): GuardedReleaseDeps => ({
  getMonitor: async (input) => ctx.run(getMonitor, input),
  createIncident: async (input) => ctx.run(createIncident, input),
  awaitMonitorRecovery: async (input) => ctx.run(awaitMonitorRecovery, input),
  runQuery: async (input) => ctx.run(runQuery, input),
  awaitQuery: async (input) => ctx.run(awaitQuery, input),
  listEvents: async (input) => ctx.run(listEvents, input),
  createApprovalRequest: async (input) => ctx.run(createApprovalRequest, input),
  awaitApproval: async (input) => ctx.run(awaitApproval, input),
  applyApprovalRequest: async (input) => ctx.run(applyApprovalRequest, input),
});

/** The single flag change this guard proposes: turn the release flag off. */
const TURN_FLAG_OFF: FlagInstruction[] = [{ kind: "turnFlagOff" }];

/**
 * release.guardAndRespond — guard a LaunchDarkly release with Datadog, PostHog,
 * and WorkOS signals.
 *
 *   1. Read the Datadog monitor, start the PostHog query, and read one WorkOS
 *      event page concurrently (independent reads/triggers).
 *   2. Await the async PostHog query by its returned query ID.
 *   3. If the monitor is OK, return with no writes (`action: "none"`).
 *   4. Otherwise open one Datadog incident summarizing the signals.
 *   5. Open a LaunchDarkly approval request holding exactly one `turnFlagOff`.
 *   6. Await human approval (poll-by-throwing; declined/failed are terminal).
 *   7. Apply the approved change.
 *   8. Await the Datadog monitor's return to OK.
 *   9. Return only IDs, counts, states, and booleans.
 */
export async function guardAndRespondImpl(
  ctx: TaskContext,
  config: GuardedReleaseConfig,
  deps: GuardedReleaseDeps = defaultGuardedReleaseDeps(ctx),
): Promise<GuardedReleaseResult> {
  // 1) Independent reads/triggers run concurrently.
  const [monitor, queryRun, eventsPage] = await Promise.all([
    deps.getMonitor({ monitorId: config.datadogMonitorId }, datadogDefaultDeps),
    deps.runQuery(
      {
        query: config.posthogQuery as JsonObject,
        clientQueryId: config.posthogClientQueryId,
      },
      posthogDefaultDeps,
    ),
    deps.listEvents(
      {
        events: config.workosEventTypes,
        after: config.workosAfter,
        rangeStart: config.workosRangeStart,
        order: "asc",
        limit: 100,
      },
      workosDefaultDeps,
    ),
  ]);

  // 2) Await the async query so we fail early on a broken query.
  const queryResult = await deps.awaitQuery(
    { queryId: queryRun.queryId },
    posthogDefaultDeps,
  );

  const monitorState = monitor.overallState;
  const queryId = queryResult.queryId;
  const affectedEventCount = eventsPage.data.length;

  // 3) Healthy monitor: nothing to guard.
  if (monitorState === "OK") {
    return {
      action: "none",
      monitorState,
      queryId,
      affectedEventCount,
      incidentId: null,
      approvalRequestId: null,
      recovered: false,
    };
  }

  // 4) Open a bounded-summary incident (non-idempotent, zero-retry task).
  const incident = await deps.createIncident(
    {
      title: `Guarded release: monitor ${config.datadogMonitorId} is ${monitorState}`,
      customerImpactScope:
        `PostHog query ${queryId} (${queryResult.byteCount} bytes); ` +
        `${affectedEventCount} matching WorkOS event(s) on ${config.launchdarklyFlagKey}.`,
    },
    datadogDefaultDeps,
  );

  // 5) Request human approval to turn the release flag off.
  const approval = await deps.createApprovalRequest(
    {
      projectKey: config.launchdarklyProjectKey,
      flagKey: config.launchdarklyFlagKey,
      environmentKey: config.launchdarklyEnvironmentKey,
      description: `Turn off ${config.launchdarklyFlagKey} after ${monitorState} on Datadog monitor ${config.datadogMonitorId}.`,
      instructions: TURN_FLAG_OFF,
      notifyMemberIds:
        config.approvalMemberIds.length > 0
          ? config.approvalMemberIds
          : undefined,
    },
    launchdarklyDefaultDeps,
  );

  // 6) Block until a human approves. A pending review throws to re-poll;
  //    declined/failed throw distinct terminal errors before any apply.
  await deps.awaitApproval(
    { approvalRequestId: approval.id },
    launchdarklyDefaultDeps,
  );

  // 7) Apply the approved flag change (non-idempotent, zero-retry task).
  await deps.applyApprovalRequest(
    { approvalRequestId: approval.id },
    launchdarklyDefaultDeps,
  );

  // 8) Wait for the monitor to recover.
  const recovery = await deps.awaitMonitorRecovery(
    { monitorId: config.datadogMonitorId },
    datadogDefaultDeps,
  );

  // 9) Return only IDs, counts, states, and booleans.
  return {
    action: "flag-disabled",
    monitorState,
    queryId,
    affectedEventCount,
    incidentId: incident.id,
    approvalRequestId: approval.id,
    recovered: recovery.recovered,
  };
}

/**
 * release.guardAndRespond — wrapped durable task. Importing this module (via
 * ./main) registers it AND, transitively, every datadog/launchdarkly/posthog/
 * workos task it composes, because each package calls task(...) at module load.
 */
export const guardAndRespond = task(
  { name: "release.guardAndRespond" },
  async function guardAndRespond(
    ctx: TaskContext,
    input: GuardedReleaseInput = {},
  ): Promise<GuardedReleaseResult> {
    return guardAndRespondImpl(ctx, loadConfig(input), defaultGuardedReleaseDeps(ctx));
  },
);
