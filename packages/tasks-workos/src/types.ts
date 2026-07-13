// Public DTOs for the workos.* tasks. Every shape here crosses a task
// boundary, so it is strictly JSON-serializable (ADR-0003): no Response,
// Headers, Date, Map, Set, bigint, or vendor client objects. Timestamps are
// RFC 3339 strings; cursors are opaque strings WorkOS hands back.

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

/** WorkOS cursor-pagination envelope — `before`/`after` are opaque cursors. */
export interface ListMetadata {
  before: string | null;
  after: string | null;
}

/**
 * Shared cursor-page request fields. `limit` is bounded 1–100 by the impls;
 * `before` and `after` are mutually exclusive (also enforced in the impls).
 */
export interface PageInput {
  limit?: number;
  before?: string;
  after?: string;
}

export interface OrganizationDTO {
  id: string;
  name: string;
  externalId: string | null;
  domains: string[];
  createdAt: string | null;
  updatedAt: string | null;
}
export interface CreateOrganizationInput {
  name: string;
  externalId?: string;
  domains?: string[];
}
export interface UpdateOrganizationInput {
  organizationId: string;
  name?: string;
  externalId?: string | null;
  domains?: string[];
}

export interface InvitationDTO {
  id: string;
  email: string;
  state: string;
  organizationId: string | null;
  expiresAt: string | null;
  createdAt: string | null;
}
export interface CreateInvitationInput {
  email: string;
  organizationId?: string;
  expiresInDays?: number;
}
export interface RevokeInvitationInput {
  invitationId: string;
}
export interface RevokeInvitationResult {
  invitationId: string;
  revoked: true;
}

export interface CreatePortalLinkInput {
  organizationId: string;
  intent: "sso" | "dsync" | "log_streams" | "certificate_renewal";
  returnUrl?: string;
}
export interface PortalLinkDTO {
  link: string;
  expiresAt: string | null;
}

export interface DirectoryDTO {
  id: string;
  name: string;
  type: string;
  state: string;
  organizationId: string | null;
  domain: string | null;
}
export interface DirectoryUserDTO {
  id: string;
  directoryId: string;
  organizationId: string | null;
  idpId: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  emails: Array<{ primary: boolean; value: string }>;
  state: string;
  rawAttributes: { [key: string]: JsonValue };
}
export interface DirectoryGroupDTO {
  id: string;
  directoryId: string;
  organizationId: string | null;
  name: string;
}

export interface ListDirectoriesInput extends PageInput {
  organizationId?: string;
}
export interface GetDirectoryUserInput {
  directoryUserId: string;
}
export interface ListDirectoryUsersInput extends PageInput {
  directoryId: string;
}
export interface ListDirectoryGroupsInput extends PageInput {
  directoryId: string;
}
export interface ListGroupUsersInput extends PageInput {
  directoryGroupId: string;
}

export interface Page<T> {
  data: T[];
  listMetadata: ListMetadata;
}

export interface WorkOSEventDTO {
  id: string;
  event: string;
  createdAt: string;
  data: JsonValue;
  context: JsonValue | null;
}
export interface ListEventsInput extends PageInput {
  events?: string[];
  organizationId?: string;
  rangeStart?: string;
  rangeEnd?: string;
  order?: "asc" | "desc" | "normal";
}
export interface AwaitEventInput {
  after?: string;
  rangeStart?: string;
  events: string[];
  organizationId?: string;
}
export interface AwaitEventResult {
  event: WorkOSEventDTO;
  cursor: string;
}
