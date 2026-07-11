// Web service entry point: the webhook trigger for this workflow. Deploy as a
// Render web service (start: node dist/trigger-server.js).
//
// Config from env: WORKFLOW_SLUG + RENDER_API_KEY (dispatch), DISPATCH_TOKEN
// (bearer for POST /tasks/:task), GITLAB_WEBHOOK_SECRET (POST /webhooks/gitlab),
// PORT (set by Render). Only dispatch credentials live here — the vendor keys
// (GITLAB_TOKEN, REDIS_URL, …) belong to the Workflow service, not this one.
//
// This file imports ONLY the registration-free /webhooks subpath of tasks-gitlab
// (ADR-0017), so serving a webhook never registers workflow tasks in this process.
import { gitlabAdapter } from "@render-lab/tasks-gitlab/webhooks";
import { serveDispatchServer } from "@render-lab/triggers";

/** The slice of a GitLab Merge Request Hook payload this trigger reads. */
interface MergeRequestHook {
  object_attributes?: { action?: string; iid?: number };
  project?: { path_with_namespace?: string };
}

serveDispatchServer({
  webhooks: {
    gitlab: gitlabAdapter({
      onEvent: ({ event, payload }) => {
        // Only react to a merge request opened or updated (a new push may have
        // turned the pipeline green); everything else is ignored.
        if (event !== "Merge Request Hook") return null;
        const hook = payload as MergeRequestHook;
        const action = hook.object_attributes?.action;
        if (action !== "open" && action !== "update") return null;

        const project = hook.project?.path_with_namespace;
        const mrIid = hook.object_attributes?.iid;
        if (typeof project !== "string" || typeof mrIid !== "number") return null;

        return { task: "mergeTrain.run", args: [{ project, mrIid }] };
      },
    }),
  },
});

console.log(`merge-train trigger server listening on :${process.env.PORT ?? 3000}`);
