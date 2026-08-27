import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createFlagImpl } from "../src/createFlag.js";
import { getFlagImpl } from "../src/getFlag.js";
import { setFlagEnabledImpl } from "../src/setFlagEnabled.js";
import { setFlagRolloutImpl } from "../src/setFlagRollout.js";
import { addFlagTargetImpl } from "../src/addFlagTarget.js";
import { removeFlagTargetImpl } from "../src/removeFlagTarget.js";
import { createApprovalRequestImpl } from "../src/createApprovalRequest.js";
import { getApprovalRequestImpl } from "../src/getApprovalRequest.js";
import { reviewApprovalRequestImpl } from "../src/reviewApprovalRequest.js";
import { awaitApprovalImpl } from "../src/awaitApproval.js";
import { applyApprovalRequestImpl } from "../src/applyApprovalRequest.js";
import { scheduleFlagChangeImpl } from "../src/scheduleFlagChange.js";
import type { LaunchDarklyDeps, LaunchDarklyPort } from "../src/client.js";
import type {
  ApprovalRequestDTO,
  FeatureFlagDTO,
  ScheduledChangeDTO,
} from "../src/types.js";

const flag: FeatureFlagDTO = {
  key: "release-x",
  name: "Release X",
  description: "",
  kind: "boolean",
  temporary: true,
  archived: false,
  variations: [
    { id: "v-true", value: true, name: null, description: null },
    { id: "v-false", value: false, name: null, description: null },
  ],
  environments: { production: { on: false, version: 3 } },
};

const approval: ApprovalRequestDTO = {
  id: "apr-1",
  projectKey: "default",
  flagKey: "release-x",
  environmentKey: "production",
  description: "Turn on release X",
  reviewStatus: "pending",
  status: "pending",
  creationDate: "2026-07-13T00:00:00Z",
  executionDate: null,
};

const scheduledChange: ScheduledChangeDTO = {
  id: "sched-1",
  executionDate: "2026-07-14T00:00:00Z",
  instructions: [{ kind: "turnFlagOn" }],
};

/** A LaunchDarklyPort whose unspecified methods throw `unexpected call`. */
function fakeDeps(partial: Partial<LaunchDarklyPort>): LaunchDarklyDeps {
  const unexpected = (name: string) => async () => {
    throw new Error(`unexpected call: ${name}`);
  };
  return {
    launchdarkly: {
      createFlag: partial.createFlag ?? unexpected("createFlag"),
      getFlag: partial.getFlag ?? unexpected("getFlag"),
      setFlagEnabled: partial.setFlagEnabled ?? unexpected("setFlagEnabled"),
      setFlagRollout: partial.setFlagRollout ?? unexpected("setFlagRollout"),
      addFlagTarget: partial.addFlagTarget ?? unexpected("addFlagTarget"),
      removeFlagTarget: partial.removeFlagTarget ?? unexpected("removeFlagTarget"),
      createApprovalRequest:
        partial.createApprovalRequest ?? unexpected("createApprovalRequest"),
      getApprovalRequest:
        partial.getApprovalRequest ?? unexpected("getApprovalRequest"),
      reviewApprovalRequest:
        partial.reviewApprovalRequest ?? unexpected("reviewApprovalRequest"),
      applyApprovalRequest:
        partial.applyApprovalRequest ?? unexpected("applyApprovalRequest"),
      scheduleFlagChange:
        partial.scheduleFlagChange ?? unexpected("scheduleFlagChange"),
    },
  };
}

describe("flag tasks", () => {
  it("createFlagImpl rejects zero variations and delegates once otherwise", async () => {
    const createFlag = vi.fn(async () => flag);
    const deps = fakeDeps({ createFlag });
    await expect(
      createFlagImpl(
        fakeCtx(),
        { projectKey: "default", flagKey: "release-x", name: "Release X", variations: [] },
        deps,
      ),
    ).rejects.toThrow(/at least one variation/);
    expect(createFlag).not.toHaveBeenCalled();

    const input = {
      projectKey: "default",
      flagKey: "release-x",
      name: "Release X",
      variations: [{ value: true }, { value: false }],
    };
    await expect(createFlagImpl(fakeCtx(), input, deps)).resolves.toEqual(flag);
    expect(createFlag).toHaveBeenCalledTimes(1);
    expect(createFlag).toHaveBeenCalledWith(input);
  });

  it("getFlagImpl returns the mapped DTO", async () => {
    const getFlag = vi.fn(async () => flag);
    const deps = fakeDeps({ getFlag });
    const input = { projectKey: "default", flagKey: "release-x" };
    await expect(getFlagImpl(fakeCtx(), input, deps)).resolves.toEqual(flag);
    expect(getFlag).toHaveBeenCalledWith(input);
  });

  it("setFlagEnabledImpl calls the convergent port with the desired boolean", async () => {
    const setFlagEnabled = vi.fn(async () => ({
      ...flag,
      environments: { production: { on: true, version: 4 } },
    }));
    const deps = fakeDeps({ setFlagEnabled });
    const input = {
      projectKey: "default",
      flagKey: "release-x",
      environmentKey: "production",
      enabled: true,
    };
    const result = await setFlagEnabledImpl(fakeCtx(), input, deps);
    expect(result.environments.production?.on).toBe(true);
    expect(setFlagEnabled).toHaveBeenCalledWith(input);
  });

  it("setFlagRolloutImpl rejects totals other than 100000 and passes valid weights", async () => {
    const setFlagRollout = vi.fn(async () => flag);
    const deps = fakeDeps({ setFlagRollout });
    await expect(
      setFlagRolloutImpl(
        fakeCtx(),
        {
          projectKey: "default",
          flagKey: "release-x",
          environmentKey: "production",
          rollout: [{ variationId: "v-true", weight: 50_000 }],
        },
        deps,
      ),
    ).rejects.toThrow(/total exactly 100000/);
    await expect(
      setFlagRolloutImpl(
        fakeCtx(),
        {
          projectKey: "default",
          flagKey: "release-x",
          environmentKey: "production",
          rollout: [{ variationId: "v-true", weight: 50_000.5 }],
        },
        deps,
      ),
    ).rejects.toThrow(/nonnegative integers/);
    expect(setFlagRollout).not.toHaveBeenCalled();

    const input = {
      projectKey: "default",
      flagKey: "release-x",
      environmentKey: "production",
      rollout: [
        { variationId: "v-true", weight: 30_000 },
        { variationId: "v-false", weight: 70_000 },
      ],
    };
    await expect(setFlagRolloutImpl(fakeCtx(), input, deps)).resolves.toEqual(flag);
    expect(setFlagRollout).toHaveBeenCalledWith(input);
  });

  it("addFlagTargetImpl rejects empty values and passes contextKind", async () => {
    const addFlagTarget = vi.fn(async () => flag);
    const deps = fakeDeps({ addFlagTarget });
    await expect(
      addFlagTargetImpl(
        fakeCtx(),
        {
          projectKey: "default",
          flagKey: "release-x",
          environmentKey: "production",
          variationId: "v-true",
          values: [],
        },
        deps,
      ),
    ).rejects.toThrow(/at least one target value/);
    expect(addFlagTarget).not.toHaveBeenCalled();

    const input = {
      projectKey: "default",
      flagKey: "release-x",
      environmentKey: "production",
      variationId: "v-true",
      values: ["user-1"],
      contextKind: "user",
    };
    await addFlagTargetImpl(fakeCtx(), input, deps);
    expect(addFlagTarget).toHaveBeenCalledWith(input);
  });

  it("removeFlagTargetImpl rejects empty values and passes contextKind", async () => {
    const removeFlagTarget = vi.fn(async () => flag);
    const deps = fakeDeps({ removeFlagTarget });
    await expect(
      removeFlagTargetImpl(
        fakeCtx(),
        {
          projectKey: "default",
          flagKey: "release-x",
          environmentKey: "production",
          variationId: "v-true",
          values: [],
        },
        deps,
      ),
    ).rejects.toThrow(/at least one target value/);
    expect(removeFlagTarget).not.toHaveBeenCalled();

    const input = {
      projectKey: "default",
      flagKey: "release-x",
      environmentKey: "production",
      variationId: "v-true",
      values: ["user-1"],
      contextKind: "user",
    };
    await removeFlagTargetImpl(fakeCtx(), input, deps);
    expect(removeFlagTarget).toHaveBeenCalledWith(input);
  });
});

describe("approval tasks", () => {
  it("createApprovalRequestImpl rejects no instructions and delegates once", async () => {
    const createApprovalRequest = vi.fn(async () => approval);
    const deps = fakeDeps({ createApprovalRequest });
    await expect(
      createApprovalRequestImpl(
        fakeCtx(),
        {
          projectKey: "default",
          flagKey: "release-x",
          environmentKey: "production",
          description: "Turn on release X",
          instructions: [],
        },
        deps,
      ),
    ).rejects.toThrow(/at least one instruction/);
    expect(createApprovalRequest).not.toHaveBeenCalled();

    const input = {
      projectKey: "default",
      flagKey: "release-x",
      environmentKey: "production",
      description: "Turn on release X",
      instructions: [{ kind: "turnFlagOn" as const }],
    };
    await expect(createApprovalRequestImpl(fakeCtx(), input, deps)).resolves.toEqual(approval);
    expect(createApprovalRequest).toHaveBeenCalledTimes(1);
    expect(createApprovalRequest).toHaveBeenCalledWith(input);
  });

  it("getApprovalRequestImpl returns the DTO", async () => {
    const getApprovalRequest = vi.fn(async () => approval);
    const deps = fakeDeps({ getApprovalRequest });
    await expect(
      getApprovalRequestImpl(fakeCtx(), { approvalRequestId: "apr-1" }, deps),
    ).resolves.toEqual(approval);
    expect(getApprovalRequest).toHaveBeenCalledWith("apr-1");
  });

  it("reviewApprovalRequestImpl requires a comment for a comment review and delegates once", async () => {
    const reviewApprovalRequest = vi.fn(async () => approval);
    const deps = fakeDeps({ reviewApprovalRequest });
    await expect(
      reviewApprovalRequestImpl(
        fakeCtx(),
        { approvalRequestId: "apr-1", kind: "comment" },
        deps,
      ),
    ).rejects.toThrow(/requires a comment/);
    expect(reviewApprovalRequest).not.toHaveBeenCalled();

    const input = {
      approvalRequestId: "apr-1",
      kind: "approve" as const,
      comment: "ship it",
    };
    await reviewApprovalRequestImpl(fakeCtx(), input, deps);
    expect(reviewApprovalRequest).toHaveBeenCalledTimes(1);
    expect(reviewApprovalRequest).toHaveBeenCalledWith(input);
  });

  it("waits for a pending approval and resolves an approved request", async () => {
    const getApprovalRequest = vi
      .fn()
      .mockResolvedValueOnce({ ...approval, reviewStatus: "pending" as const })
      .mockResolvedValueOnce({ ...approval, reviewStatus: "approved" as const });
    const deps = fakeDeps({ getApprovalRequest });
    await expect(
      awaitApprovalImpl(fakeCtx(), { approvalRequestId: "apr-1" }, deps),
    ).rejects.toThrow(/still pending/);
    await expect(
      awaitApprovalImpl(fakeCtx(), { approvalRequestId: "apr-1" }, deps),
    ).resolves.toEqual({ approvalRequestId: "apr-1", reviewStatus: "approved" });
  });

  it("awaitApprovalImpl throws distinct declined and failed errors", async () => {
    const declined = fakeDeps({
      getApprovalRequest: vi.fn(async () => ({
        ...approval,
        reviewStatus: "declined" as const,
      })),
    });
    await expect(
      awaitApprovalImpl(fakeCtx(), { approvalRequestId: "apr-1" }, declined),
    ).rejects.toThrow(/was declined/);

    const failed = fakeDeps({
      getApprovalRequest: vi.fn(async () => ({
        ...approval,
        status: "failed" as const,
      })),
    });
    await expect(
      awaitApprovalImpl(fakeCtx(), { approvalRequestId: "apr-1" }, failed),
    ).rejects.toThrow(/failed to apply/);
  });

  it("applyApprovalRequestImpl delegates once and returns status", async () => {
    const applyApprovalRequest = vi.fn(async () => ({
      approvalRequestId: "apr-1",
      status: "completed" as const,
    }));
    const deps = fakeDeps({ applyApprovalRequest });
    await expect(
      applyApprovalRequestImpl(fakeCtx(), { approvalRequestId: "apr-1" }, deps),
    ).resolves.toEqual({ approvalRequestId: "apr-1", status: "completed" });
    expect(applyApprovalRequest).toHaveBeenCalledTimes(1);
    expect(applyApprovalRequest).toHaveBeenCalledWith("apr-1");
  });
});

describe("scheduled changes", () => {
  it("scheduleFlagChangeImpl rejects an invalid RFC 3339 date and delegates once otherwise", async () => {
    const scheduleFlagChange = vi.fn(async () => scheduledChange);
    const deps = fakeDeps({ scheduleFlagChange });
    await expect(
      scheduleFlagChangeImpl(
        fakeCtx(),
        {
          projectKey: "default",
          flagKey: "release-x",
          environmentKey: "production",
          executionDate: "next tuesday",
          instructions: [{ kind: "turnFlagOn" }],
        },
        deps,
      ),
    ).rejects.toThrow(/RFC 3339/);
    expect(scheduleFlagChange).not.toHaveBeenCalled();

    const input = {
      projectKey: "default",
      flagKey: "release-x",
      environmentKey: "production",
      executionDate: "2026-07-14T00:00:00Z",
      instructions: [{ kind: "turnFlagOn" as const }],
    };
    await expect(scheduleFlagChangeImpl(fakeCtx(), input, deps)).resolves.toEqual(
      scheduledChange,
    );
    expect(scheduleFlagChange).toHaveBeenCalledTimes(1);
    expect(scheduleFlagChange).toHaveBeenCalledWith(input);
  });
});
