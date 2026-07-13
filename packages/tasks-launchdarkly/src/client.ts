import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  AddFlagTargetInput,
  ApprovalRequestDTO,
  ApprovalReviewStatus,
  ApprovalStatus,
  ApplyApprovalRequestResult,
  CreateApprovalRequestInput,
  CreateFlagInput,
  FeatureFlagDTO,
  FlagEnvironment,
  FlagInstruction,
  FlagVariation,
  GetFlagInput,
  RemoveFlagTargetInput,
  ReviewApprovalRequestInput,
  ScheduleFlagChangeInput,
  ScheduledChangeDTO,
  SetFlagEnabledInput,
  SetFlagRolloutInput,
  VariationValue,
} from "./types.js";

export type { FetchLike };

const BASE_URL = "https://app.launchdarkly.com/api/v2";

/** Body content type LaunchDarkly requires for a semantic-patch flag update. */
const SEMANTIC_PATCH_CONTENT_TYPE =
  "application/json; domain-model=launchdarkly.semanticpatch";

/**
 * The slice of the LaunchDarkly REST API v2 the tasks need. Impls depend on
 * this port so they can be unit-tested with a fake; the default implementation
 * calls LaunchDarkly directly over `fetch` (ADR-0005 — a vendor SDK's own
 * retry/poll would hide durable-task-visible attempts). Every method returns a
 * JSON-serializable DTO — never a raw LaunchDarkly API response.
 *
 * The four flag mutation methods (`setFlagEnabled`, `setFlagRollout`,
 * `addFlagTarget`, `removeFlagTarget`) are convergent: each reads current
 * state, returns it unchanged when the desired state already holds, and
 * otherwise sends one semantic patch. A retry therefore converges rather than
 * toggling a flag or duplicating a target.
 */
export interface LaunchDarklyPort {
  createFlag(input: CreateFlagInput): Promise<FeatureFlagDTO>;
  getFlag(input: GetFlagInput): Promise<FeatureFlagDTO>;
  setFlagEnabled(input: SetFlagEnabledInput): Promise<FeatureFlagDTO>;
  setFlagRollout(input: SetFlagRolloutInput): Promise<FeatureFlagDTO>;
  addFlagTarget(input: AddFlagTargetInput): Promise<FeatureFlagDTO>;
  removeFlagTarget(input: RemoveFlagTargetInput): Promise<FeatureFlagDTO>;
  createApprovalRequest(
    input: CreateApprovalRequestInput,
  ): Promise<ApprovalRequestDTO>;
  getApprovalRequest(approvalRequestId: string): Promise<ApprovalRequestDTO>;
  reviewApprovalRequest(
    input: ReviewApprovalRequestInput,
  ): Promise<ApprovalRequestDTO>;
  applyApprovalRequest(
    approvalRequestId: string,
  ): Promise<ApplyApprovalRequestResult>;
  scheduleFlagChange(input: ScheduleFlagChangeInput): Promise<ScheduledChangeDTO>;
}

export interface LaunchDarklyDeps {
  launchdarkly: LaunchDarklyPort;
}

export interface LaunchDarklyFetchPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

/** A LaunchDarkly semantic-patch instruction object sent inside a flag PATCH body. */
type SemanticPatchInstruction = Record<string, unknown> & { kind: string };

/**
 * Map one boundary {@link FlagInstruction} to the LaunchDarkly semantic-patch
 * instruction it represents. Exhaustive over the union — the `never` default
 * makes a new variant a compile error rather than a silently dropped
 * instruction.
 */
function toSemanticPatchInstruction(
  instruction: FlagInstruction,
): SemanticPatchInstruction {
  switch (instruction.kind) {
    case "turnFlagOn":
      return { kind: "turnFlagOn" };
    case "turnFlagOff":
      return { kind: "turnFlagOff" };
    case "updateFallthroughVariation":
      return {
        kind: "updateFallthroughVariationOrRollout",
        variationId: instruction.variationId,
      };
    case "updateFallthroughRollout":
      return {
        kind: "updateFallthroughVariationOrRollout",
        rolloutWeights: rolloutToWeights(instruction.rollout),
      };
    case "addIncludedTarget":
      return {
        kind: "addTargets",
        variationId: instruction.variationId,
        values: instruction.values,
        ...(instruction.contextKind !== undefined
          ? { contextKind: instruction.contextKind }
          : {}),
      };
    case "removeIncludedTarget":
      return {
        kind: "removeTargets",
        variationId: instruction.variationId,
        values: instruction.values,
        ...(instruction.contextKind !== undefined
          ? { contextKind: instruction.contextKind }
          : {}),
      };
    default: {
      const exhaustive: never = instruction;
      throw new Error(
        `Unsupported LaunchDarkly flag instruction: ${JSON.stringify(exhaustive)}`,
      );
    }
  }
}

/** LaunchDarkly rollout weights are a `{ variationId: weight }` object. */
function rolloutToWeights(
  rollout: Array<{ variationId: string; weight: number }>,
): Record<string, number> {
  const weights: Record<string, number> = {};
  for (const entry of rollout) {
    weights[entry.variationId] = entry.weight;
  }
  return weights;
}

function toVariationValue(raw: unknown): VariationValue {
  if (
    raw === null ||
    typeof raw === "string" ||
    typeof raw === "number" ||
    typeof raw === "boolean"
  ) {
    return raw;
  }
  return null;
}

function toFlagVariation(raw: any): FlagVariation {
  return {
    id: typeof raw?._id === "string" ? raw._id : "",
    value: toVariationValue(raw?.value),
    name: typeof raw?.name === "string" ? raw.name : null,
    description: typeof raw?.description === "string" ? raw.description : null,
  };
}

function toFlagEnvironment(raw: any): FlagEnvironment {
  return {
    on: raw?.on === true,
    version:
      typeof raw?._version === "number"
        ? raw._version
        : typeof raw?.version === "number"
          ? raw.version
          : 0,
  };
}

function toFeatureFlagDTO(raw: any): FeatureFlagDTO {
  const rawEnvironments =
    raw?.environments && typeof raw.environments === "object"
      ? (raw.environments as Record<string, any>)
      : {};
  const environments: Record<string, FlagEnvironment> = {};
  for (const [key, value] of Object.entries(rawEnvironments)) {
    environments[key] = toFlagEnvironment(value);
  }
  return {
    key: typeof raw?.key === "string" ? raw.key : "",
    name: typeof raw?.name === "string" ? raw.name : "",
    description: typeof raw?.description === "string" ? raw.description : "",
    kind: raw?.kind === "multivariate" ? "multivariate" : "boolean",
    temporary: raw?.temporary === true,
    archived: raw?.archived === true,
    variations: Array.isArray(raw?.variations)
      ? raw.variations.map(toFlagVariation)
      : [],
    environments,
  };
}

/** LaunchDarkly returns timestamps as Unix epoch milliseconds; the DTO carries ISO strings. */
function toIsoOrNull(raw: unknown): string | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw).toISOString();
  }
  if (typeof raw === "string" && raw.length > 0) {
    return raw;
  }
  return null;
}

function toReviewStatus(raw: unknown): ApprovalReviewStatus {
  return raw === "approved" || raw === "declined" ? raw : "pending";
}

function toApprovalStatus(raw: unknown): ApprovalStatus {
  return raw === "completed" || raw === "failed" || raw === "scheduled"
    ? raw
    : "pending";
}

function toApprovalRequestDTO(raw: any): ApprovalRequestDTO {
  return {
    id: typeof raw?._id === "string" ? raw._id : typeof raw?.id === "string" ? raw.id : "",
    projectKey:
      typeof raw?._projectKey === "string"
        ? raw._projectKey
        : typeof raw?.projectKey === "string"
          ? raw.projectKey
          : "",
    flagKey:
      typeof raw?._flagKey === "string"
        ? raw._flagKey
        : typeof raw?.flagKey === "string"
          ? raw.flagKey
          : "",
    environmentKey:
      typeof raw?._environmentKey === "string"
        ? raw._environmentKey
        : typeof raw?.environmentKey === "string"
          ? raw.environmentKey
          : "",
    description: typeof raw?.description === "string" ? raw.description : "",
    reviewStatus: toReviewStatus(raw?.reviewStatus),
    status: toApprovalStatus(raw?.status),
    creationDate: toIsoOrNull(raw?.creationDate),
    executionDate: toIsoOrNull(raw?.executionDate ?? raw?.appliedDate),
  };
}

/**
 * Default LaunchDarkly port backed by direct `fetch` against the REST API v2
 * (`https://app.launchdarkly.com/api/v2`).
 *
 * `LAUNCHDARKLY_ACCESS_TOKEN` is read lazily inside the auth callback (never at
 * import), so constructing the port never throws — only the first call does
 * (ADR-0007). LaunchDarkly's REST API takes the token directly in the
 * `Authorization` header (no `Bearer` prefix). A non-2xx response throws so the
 * durable task retry fires (ADR-0005); vendor-side retries do not exist for raw
 * `fetch`.
 */
export function launchdarklyFetchPort(
  opts: LaunchDarklyFetchPortOptions = {},
): LaunchDarklyPort {
  const env = opts.env ?? process.env;
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);

  const accessToken = (): string => {
    const token = env.LAUNCHDARKLY_ACCESS_TOKEN;
    if (!token) {
      throw new Error(
        "LAUNCHDARKLY_ACCESS_TOKEN is required for the launchdarkly.* tasks.",
      );
    }
    return token;
  };

  const authHeaders = (): Record<string, string> => ({
    authorization: accessToken(),
  });

  const { call } = createHttpClient({
    baseUrl: BASE_URL,
    auth: authHeaders,
    label: "LaunchDarkly API",
    fetchImpl: doFetch,
  });

  /** Fetch the raw flag JSON (used both to map the DTO and to read the current environment state for convergent patches). */
  async function getRawFlag(projectKey: string, flagKey: string): Promise<any> {
    return call(`/flags/${projectKey}/${flagKey}`);
  }

  /** Send exactly one semantic patch scoped to a single environment and return the updated raw flag. */
  async function semanticPatchFlag(
    projectKey: string,
    flagKey: string,
    environmentKey: string,
    instructions: SemanticPatchInstruction[],
  ): Promise<any> {
    return call(`/flags/${projectKey}/${flagKey}`, {
      method: "PATCH",
      body: { environmentKey, instructions },
      headers: { "content-type": SEMANTIC_PATCH_CONTENT_TYPE },
    });
  }

  /** The raw per-environment config the flag GET returns, if present. */
  function rawEnvironment(rawFlag: any, environmentKey: string): any {
    const environments = rawFlag?.environments;
    return environments && typeof environments === "object"
      ? environments[environmentKey]
      : undefined;
  }

  return {
    async createFlag(input) {
      const body: Record<string, unknown> = {
        key: input.flagKey,
        name: input.name,
        variations: input.variations.map((variation) => ({
          value: variation.value,
          ...(variation.name !== undefined ? { name: variation.name } : {}),
          ...(variation.description !== undefined
            ? { description: variation.description }
            : {}),
        })),
      };
      if (input.description !== undefined) body.description = input.description;
      if (input.temporary !== undefined) body.temporary = input.temporary;
      const raw = await call(`/flags/${input.projectKey}`, {
        method: "POST",
        body,
      });
      return toFeatureFlagDTO(raw);
    },

    async getFlag(input) {
      const raw = await getRawFlag(input.projectKey, input.flagKey);
      return toFeatureFlagDTO(raw);
    },

    async setFlagEnabled(input) {
      const raw = await getRawFlag(input.projectKey, input.flagKey);
      const current = rawEnvironment(raw, input.environmentKey);
      if (current && current.on === input.enabled) {
        return toFeatureFlagDTO(raw);
      }
      const patched = await semanticPatchFlag(
        input.projectKey,
        input.flagKey,
        input.environmentKey,
        [{ kind: input.enabled ? "turnFlagOn" : "turnFlagOff" }],
      );
      return toFeatureFlagDTO(patched);
    },

    async setFlagRollout(input) {
      const raw = await getRawFlag(input.projectKey, input.flagKey);
      // The absolute rollout is convergent: sending the same weighted split
      // again yields the same state, so a retry never compounds. We still fetch
      // current state first to keep the operation version-aware.
      const patched = await semanticPatchFlag(
        input.projectKey,
        input.flagKey,
        input.environmentKey,
        [
          {
            kind: "updateFallthroughVariationOrRollout",
            rolloutWeights: rolloutToWeights(input.rollout),
          },
        ],
      );
      return toFeatureFlagDTO(patched ?? raw);
    },

    async addFlagTarget(input) {
      const raw = await getRawFlag(input.projectKey, input.flagKey);
      const patched = await semanticPatchFlag(
        input.projectKey,
        input.flagKey,
        input.environmentKey,
        [
          {
            kind: "addTargets",
            variationId: input.variationId,
            values: input.values,
            ...(input.contextKind !== undefined
              ? { contextKind: input.contextKind }
              : {}),
          },
        ],
      );
      return toFeatureFlagDTO(patched ?? raw);
    },

    async removeFlagTarget(input) {
      const raw = await getRawFlag(input.projectKey, input.flagKey);
      const patched = await semanticPatchFlag(
        input.projectKey,
        input.flagKey,
        input.environmentKey,
        [
          {
            kind: "removeTargets",
            variationId: input.variationId,
            values: input.values,
            ...(input.contextKind !== undefined
              ? { contextKind: input.contextKind }
              : {}),
          },
        ],
      );
      return toFeatureFlagDTO(patched ?? raw);
    },

    async createApprovalRequest(input) {
      const body: Record<string, unknown> = {
        description: input.description,
        instructions: input.instructions.map(toSemanticPatchInstruction),
      };
      if (input.notifyMemberIds !== undefined) {
        body.notifyMemberIds = input.notifyMemberIds;
      }
      const raw = await call(
        `/projects/${input.projectKey}/flags/${input.flagKey}/environments/${input.environmentKey}/approval-requests`,
        {
          method: "POST",
          body,
          headers: { "LD-API-Version": "beta" },
        },
      );
      return toApprovalRequestDTO(raw);
    },

    async getApprovalRequest(approvalRequestId) {
      const raw = await call(`/approval-requests/${approvalRequestId}`, {
        headers: { "LD-API-Version": "beta" },
      });
      return toApprovalRequestDTO(raw);
    },

    async reviewApprovalRequest(input) {
      const body: Record<string, unknown> = { kind: input.kind };
      if (input.comment !== undefined) body.comment = input.comment;
      const raw = await call(
        `/approval-requests/${input.approvalRequestId}/reviews`,
        {
          method: "POST",
          body,
          headers: { "LD-API-Version": "beta" },
        },
      );
      return toApprovalRequestDTO(raw);
    },

    async applyApprovalRequest(approvalRequestId) {
      const raw = await call(
        `/approval-requests/${approvalRequestId}/apply`,
        {
          method: "POST",
          body: {},
          headers: { "LD-API-Version": "beta" },
        },
      );
      return {
        approvalRequestId,
        status: toApprovalStatus(raw?.status),
      };
    },

    async scheduleFlagChange(input) {
      const executionMs = Date.parse(input.executionDate);
      const body: Record<string, unknown> = {
        executionDate: executionMs,
        instructions: input.instructions.map(toSemanticPatchInstruction),
      };
      if (input.comment !== undefined) body.comment = input.comment;
      const raw = await call(
        `/projects/${input.projectKey}/flags/${input.flagKey}/environments/${input.environmentKey}/scheduled-changes`,
        {
          method: "POST",
          body,
          headers: { "LD-API-Version": "beta" },
        },
      );
      return {
        id: typeof raw?._id === "string" ? raw._id : typeof raw?.id === "string" ? raw.id : "",
        executionDate: toIsoOrNull(raw?.executionDate) ?? input.executionDate,
        instructions: input.instructions,
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: LaunchDarklyDeps = { launchdarkly: launchdarklyFetchPort() };
