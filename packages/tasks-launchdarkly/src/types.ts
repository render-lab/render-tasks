// JSON-serializable DTOs that cross the launchdarkly.* task boundary (ADR-0003).
//
// Every type here is a plain JSON value: no Date (timestamps are ISO strings or
// null), no Map/Set, no bigint, no Response/Headers, and no vendor client
// object. The client maps LaunchDarkly's REST responses into these shapes.

/** The value carried by a single flag variation. LaunchDarkly allows JSON values; the tasks bound them to the JSON scalars a workflow reasonably passes as input. */
export type VariationValue = string | number | boolean | null;

export interface FlagVariation {
  id: string;
  value: VariationValue;
  name: string | null;
  description: string | null;
}

export interface FlagEnvironment {
  on: boolean;
  version: number;
}

export interface FeatureFlagDTO {
  key: string;
  name: string;
  description: string;
  kind: "boolean" | "multivariate";
  temporary: boolean;
  archived: boolean;
  variations: FlagVariation[];
  environments: Record<string, FlagEnvironment>;
}

export interface FlagRef {
  projectKey: string;
  flagKey: string;
}

export interface FlagEnvironmentRef extends FlagRef {
  environmentKey: string;
}

export interface CreateFlagInput extends FlagRef {
  name: string;
  description?: string;
  temporary?: boolean;
  variations: Array<{ value: VariationValue; name?: string; description?: string }>;
}

export interface GetFlagInput extends FlagRef {}

export interface SetFlagEnabledInput extends FlagEnvironmentRef {
  enabled: boolean;
}

export interface SetFlagRolloutInput extends FlagEnvironmentRef {
  rollout: Array<{ variationId: string; weight: number }>;
}

export interface AddFlagTargetInput extends FlagEnvironmentRef {
  variationId: string;
  values: string[];
  contextKind?: string;
}

export interface RemoveFlagTargetInput extends FlagEnvironmentRef {
  variationId: string;
  values: string[];
  contextKind?: string;
}

/**
 * The subset of LaunchDarkly semantic-patch flag instructions the approval and
 * scheduled-change tasks expose. The client maps each variant to a
 * LaunchDarkly semantic-patch instruction through an exhaustive switch.
 */
export type FlagInstruction =
  | { kind: "turnFlagOn" }
  | { kind: "turnFlagOff" }
  | { kind: "updateFallthroughVariation"; variationId: string }
  | {
      kind: "updateFallthroughRollout";
      rollout: Array<{ variationId: string; weight: number }>;
    }
  | {
      kind: "addIncludedTarget";
      variationId: string;
      values: string[];
      contextKind?: string;
    }
  | {
      kind: "removeIncludedTarget";
      variationId: string;
      values: string[];
      contextKind?: string;
    };

export type ApprovalReviewStatus = "pending" | "approved" | "declined";
export type ApprovalStatus = "pending" | "completed" | "failed" | "scheduled";

export interface ApprovalRequestDTO {
  id: string;
  projectKey: string;
  flagKey: string;
  environmentKey: string;
  description: string;
  reviewStatus: ApprovalReviewStatus;
  status: ApprovalStatus;
  creationDate: string | null;
  executionDate: string | null;
}

export interface CreateApprovalRequestInput extends FlagEnvironmentRef {
  description: string;
  instructions: FlagInstruction[];
  notifyMemberIds?: string[];
}

export interface GetApprovalRequestInput {
  approvalRequestId: string;
}

export interface ReviewApprovalRequestInput {
  approvalRequestId: string;
  kind: "approve" | "decline" | "comment";
  comment?: string;
}

export interface AwaitApprovalInput {
  approvalRequestId: string;
}

export interface AwaitApprovalResult {
  approvalRequestId: string;
  reviewStatus: "approved";
}

export interface ApplyApprovalRequestInput {
  approvalRequestId: string;
}

export interface ApplyApprovalRequestResult {
  approvalRequestId: string;
  status: ApprovalStatus;
}

export interface ScheduleFlagChangeInput extends FlagEnvironmentRef {
  executionDate: string;
  instructions: FlagInstruction[];
  comment?: string;
}

export interface ScheduledChangeDTO {
  id: string;
  executionDate: string;
  instructions: FlagInstruction[];
}
