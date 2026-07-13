import {
  createHttpClient,
  throwIfNotOk,
  type FetchLike,
} from "@render-lab/tasks-core";
import type {
  CreateInvitationInput,
  CreateOrganizationInput,
  CreatePortalLinkInput,
  DirectoryDTO,
  DirectoryGroupDTO,
  DirectoryUserDTO,
  InvitationDTO,
  JsonValue,
  ListDirectoriesInput,
  ListDirectoryGroupsInput,
  ListDirectoryUsersInput,
  ListEventsInput,
  ListGroupUsersInput,
  ListMetadata,
  OrganizationDTO,
  Page,
  PortalLinkDTO,
  UpdateOrganizationInput,
  WorkOSEventDTO,
} from "./types.js";

export type { FetchLike };

const BASE_URL = "https://api.workos.com";

/**
 * The slice of the WorkOS REST API the tasks need. Impls depend on this port so
 * they can be unit-tested with a fake; the default implementation calls WorkOS
 * directly over `fetch` (ADR-0005 — a vendor SDK's own retry/paginate would hide
 * durable-task-visible attempts). Every method returns a JSON-serializable DTO —
 * never a raw WorkOS response. `awaitEvent` is not a port method: it composes
 * `listEvents`, so its poll-by-throwing logic lives in the task impl.
 */
export interface WorkOSPort {
  createOrganization(input: CreateOrganizationInput): Promise<OrganizationDTO>;
  updateOrganization(input: UpdateOrganizationInput): Promise<OrganizationDTO>;
  createInvitation(input: CreateInvitationInput): Promise<InvitationDTO>;
  revokeInvitation(invitationId: string): Promise<"revoked" | "absent">;
  createPortalLink(input: CreatePortalLinkInput): Promise<PortalLinkDTO>;
  listDirectories(input: ListDirectoriesInput): Promise<Page<DirectoryDTO>>;
  getDirectoryUser(directoryUserId: string): Promise<DirectoryUserDTO>;
  listDirectoryUsers(
    input: ListDirectoryUsersInput,
  ): Promise<Page<DirectoryUserDTO>>;
  listDirectoryGroups(
    input: ListDirectoryGroupsInput,
  ): Promise<Page<DirectoryGroupDTO>>;
  listGroupUsers(input: ListGroupUsersInput): Promise<Page<DirectoryUserDTO>>;
  listEvents(input: ListEventsInput): Promise<Page<WorkOSEventDTO>>;
}

export interface WorkOSDeps {
  workos: WorkOSPort;
}

export interface WorkOSHttpPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

/** Build a query string from key/value pairs; arrays repeat the key, `undefined` is dropped. */
function buildQuery(
  params: Record<string, string | number | string[] | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) search.append(key, item);
    } else {
      search.append(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

/** Map a raw WorkOS `list_metadata` object into the DTO envelope. */
function toListMetadata(raw: any): ListMetadata {
  const meta = raw ?? {};
  return {
    before: meta.before ?? null,
    after: meta.after ?? null,
  };
}

/** WorkOS org domains come back as `{ domain }` objects (or plain strings). */
function toDomains(raw: any): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) =>
    typeof entry === "string" ? entry : (entry?.domain ?? ""),
  );
}

function toOrganization(raw: any): OrganizationDTO {
  return {
    id: raw?.id ?? "",
    name: raw?.name ?? "",
    externalId: raw?.external_id ?? null,
    domains: toDomains(raw?.domains),
    createdAt: raw?.created_at ?? null,
    updatedAt: raw?.updated_at ?? null,
  };
}

function toInvitation(raw: any): InvitationDTO {
  return {
    id: raw?.id ?? "",
    email: raw?.email ?? "",
    state: raw?.state ?? "",
    organizationId: raw?.organization_id ?? null,
    expiresAt: raw?.expires_at ?? null,
    createdAt: raw?.created_at ?? null,
  };
}

function toPortalLink(raw: any): PortalLinkDTO {
  return {
    link: raw?.link ?? "",
    expiresAt: raw?.expires_at ?? null,
  };
}

function toDirectory(raw: any): DirectoryDTO {
  return {
    id: raw?.id ?? "",
    name: raw?.name ?? "",
    type: raw?.type ?? "",
    state: raw?.state ?? "",
    organizationId: raw?.organization_id ?? null,
    domain: raw?.domain ?? null,
  };
}

function toEmails(raw: any): Array<{ primary: boolean; value: string }> {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => ({
    primary: entry?.primary === true,
    value: entry?.value ?? "",
  }));
}

/**
 * Map a raw directory user, stripping the deprecated embedded `groups`
 * property WorkOS may still return — group membership is resolved only through
 * the dedicated group-users endpoint, so it never crosses this task boundary.
 */
function toDirectoryUser(raw: any): DirectoryUserDTO {
  return {
    id: raw?.id ?? "",
    directoryId: raw?.directory_id ?? "",
    organizationId: raw?.organization_id ?? null,
    idpId: raw?.idp_id ?? null,
    username: raw?.username ?? null,
    firstName: raw?.first_name ?? null,
    lastName: raw?.last_name ?? null,
    emails: toEmails(raw?.emails),
    state: raw?.state ?? "",
    rawAttributes: (raw?.raw_attributes ?? {}) as { [key: string]: JsonValue },
  };
}

function toDirectoryGroup(raw: any): DirectoryGroupDTO {
  return {
    id: raw?.id ?? "",
    directoryId: raw?.directory_id ?? "",
    organizationId: raw?.organization_id ?? null,
    name: raw?.name ?? "",
  };
}

function toEvent(raw: any): WorkOSEventDTO {
  return {
    id: raw?.id ?? "",
    event: raw?.event ?? "",
    createdAt: raw?.created_at ?? "",
    data: (raw?.data ?? null) as JsonValue,
    context: (raw?.context ?? null) as JsonValue | null,
  };
}

/** Map one raw WorkOS list response (`{ data, list_metadata }`) into a DTO page. */
function toPage<T>(raw: any, map: (item: any) => T): Page<T> {
  const data: any[] = Array.isArray(raw?.data) ? raw.data : [];
  return {
    data: data.map(map),
    listMetadata: toListMetadata(raw?.list_metadata),
  };
}

/**
 * Default WorkOS port backed by direct `fetch` against `https://api.workos.com`.
 *
 * `WORKOS_API_KEY` is read lazily inside the auth callback (never at import), so
 * constructing the port never throws — only the first call does (ADR-0007). A
 * non-2xx response throws so the durable task retry fires (ADR-0005); vendor-side
 * retries do not exist for raw `fetch`. Cursor pages (`before`/`after`) and their
 * `list_metadata` are passed through verbatim — this port never auto-drains an
 * unbounded list.
 */
export function workosFetchPort(opts: WorkOSHttpPortOptions = {}): WorkOSPort {
  const env = opts.env ?? process.env;
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);

  const apiKey = (): string => {
    const key = env.WORKOS_API_KEY;
    if (!key) {
      throw new Error("WORKOS_API_KEY is required for the workos.* tasks.");
    }
    return key;
  };

  const authHeaders = (): Record<string, string> => ({
    authorization: `Bearer ${apiKey()}`,
  });

  const { call } = createHttpClient({
    baseUrl: BASE_URL,
    auth: authHeaders,
    label: "WorkOS API",
    fetchImpl: doFetch,
  });

  return {
    async createOrganization(input) {
      const body: Record<string, unknown> = { name: input.name };
      if (input.externalId !== undefined) body.external_id = input.externalId;
      if (input.domains !== undefined) {
        body.domain_data = input.domains.map((domain) => ({
          domain,
          state: "verified",
        }));
      }
      const data = await call("/organizations", { method: "POST", body });
      return toOrganization(data);
    },

    async updateOrganization(input) {
      const body: Record<string, unknown> = {};
      if (input.name !== undefined) body.name = input.name;
      if (input.externalId !== undefined) body.external_id = input.externalId;
      if (input.domains !== undefined) {
        body.domain_data = input.domains.map((domain) => ({
          domain,
          state: "verified",
        }));
      }
      const data = await call(
        `/organizations/${encodeURIComponent(input.organizationId)}`,
        { method: "PATCH", body },
      );
      return toOrganization(data);
    },

    async createInvitation(input) {
      const body: Record<string, unknown> = { email: input.email };
      if (input.organizationId !== undefined) {
        body.organization_id = input.organizationId;
      }
      if (input.expiresInDays !== undefined) {
        body.expires_in_days = input.expiresInDays;
      }
      const data = await call("/user_management/invitations", {
        method: "POST",
        body,
      });
      return toInvitation(data);
    },

    async revokeInvitation(invitationId) {
      // Direct fetch (not `call`) so a 404 — invitation already revoked or
      // gone — normalizes to "absent" instead of throwing. Repeated revoke is
      // therefore convergent and safe to retry.
      const res = await doFetch(
        `${BASE_URL}/user_management/invitations/${encodeURIComponent(invitationId)}`,
        {
          method: "DELETE",
          headers: {
            "content-type": "application/json",
            ...authHeaders(),
          },
        },
      );
      if (res.status === 404) return "absent";
      await throwIfNotOk(res, "WorkOS API /user_management/invitations");
      return "revoked";
    },

    async createPortalLink(input) {
      const body: Record<string, unknown> = {
        organization: input.organizationId,
        intent: input.intent,
      };
      if (input.returnUrl !== undefined) body.return_url = input.returnUrl;
      const data = await call("/portal/generate_link", {
        method: "POST",
        body,
      });
      return toPortalLink(data);
    },

    async listDirectories(input) {
      const query = buildQuery({
        organization_id: input.organizationId,
        limit: input.limit,
        before: input.before,
        after: input.after,
      });
      const data = await call(`/directories${query}`);
      return toPage(data, toDirectory);
    },

    async getDirectoryUser(directoryUserId) {
      const data = await call(
        `/directory_users/${encodeURIComponent(directoryUserId)}`,
      );
      return toDirectoryUser(data);
    },

    async listDirectoryUsers(input) {
      const query = buildQuery({
        directory: input.directoryId,
        limit: input.limit,
        before: input.before,
        after: input.after,
      });
      const data = await call(`/directory_users${query}`);
      return toPage(data, toDirectoryUser);
    },

    async listDirectoryGroups(input) {
      const query = buildQuery({
        directory: input.directoryId,
        limit: input.limit,
        before: input.before,
        after: input.after,
      });
      const data = await call(`/directory_groups${query}`);
      return toPage(data, toDirectoryGroup);
    },

    async listGroupUsers(input) {
      const query = buildQuery({
        limit: input.limit,
        before: input.before,
        after: input.after,
      });
      const data = await call(
        `/directory_groups/${encodeURIComponent(input.directoryGroupId)}/users${query}`,
      );
      return toPage(data, toDirectoryUser);
    },

    async listEvents(input) {
      const query = buildQuery({
        events: input.events,
        organization_id: input.organizationId,
        range_start: input.rangeStart,
        range_end: input.rangeEnd,
        order: input.order,
        limit: input.limit,
        after: input.after,
      });
      const data = await call(`/events${query}`);
      return toPage(data, toEvent);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: WorkOSDeps = { workos: workosFetchPort() };
