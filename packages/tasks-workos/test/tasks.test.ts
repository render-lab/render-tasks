import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { WorkOSDeps, WorkOSPort } from "../src/client.js";
import type {
  DirectoryUserDTO,
  InvitationDTO,
  OrganizationDTO,
  Page,
  PortalLinkDTO,
  WorkOSEventDTO,
} from "../src/types.js";
import { createOrganizationImpl } from "../src/createOrganization.js";
import { updateOrganizationImpl } from "../src/updateOrganization.js";
import { createInvitationImpl } from "../src/createInvitation.js";
import { revokeInvitationImpl } from "../src/revokeInvitation.js";
import { createPortalLinkImpl } from "../src/createPortalLink.js";
import { listDirectoriesImpl } from "../src/listDirectories.js";
import { getDirectoryUserImpl } from "../src/getDirectoryUser.js";
import { listDirectoryUsersImpl } from "../src/listDirectoryUsers.js";
import { listDirectoryGroupsImpl } from "../src/listDirectoryGroups.js";
import { listGroupUsersImpl } from "../src/listGroupUsers.js";
import { listEventsImpl } from "../src/listEvents.js";
import { awaitEventImpl } from "../src/awaitEvent.js";

/**
 * A WorkOSPort whose every method throws `unexpected call: <name>`. A test
 * overrides only the methods it exercises; touching any other method fails loud.
 */
function fakeDeps(partial: Partial<WorkOSPort>): WorkOSDeps {
  const unexpected =
    (name: string) =>
    async (): Promise<never> => {
      throw new Error(`unexpected call: ${name}`);
    };
  const port: WorkOSPort = {
    createOrganization: partial.createOrganization ?? unexpected("createOrganization"),
    updateOrganization: partial.updateOrganization ?? unexpected("updateOrganization"),
    createInvitation: partial.createInvitation ?? unexpected("createInvitation"),
    revokeInvitation: partial.revokeInvitation ?? unexpected("revokeInvitation"),
    createPortalLink: partial.createPortalLink ?? unexpected("createPortalLink"),
    listDirectories: partial.listDirectories ?? unexpected("listDirectories"),
    getDirectoryUser: partial.getDirectoryUser ?? unexpected("getDirectoryUser"),
    listDirectoryUsers: partial.listDirectoryUsers ?? unexpected("listDirectoryUsers"),
    listDirectoryGroups: partial.listDirectoryGroups ?? unexpected("listDirectoryGroups"),
    listGroupUsers: partial.listGroupUsers ?? unexpected("listGroupUsers"),
    listEvents: partial.listEvents ?? unexpected("listEvents"),
  };
  return { workos: port };
}

const organization: OrganizationDTO = {
  id: "org_1",
  name: "Acme",
  externalId: null,
  domains: ["acme.example"],
  createdAt: "2026-07-13T00:00:00Z",
  updatedAt: "2026-07-13T00:00:00Z",
};

const invitation: InvitationDTO = {
  id: "invitation_1",
  email: "user@acme.example",
  state: "pending",
  organizationId: "org_1",
  expiresAt: "2026-07-20T00:00:00Z",
  createdAt: "2026-07-13T00:00:00Z",
};

const portalLink: PortalLinkDTO = {
  link: "https://id.workos.com/portal/launch?secret=abc",
  expiresAt: "2026-07-13T00:05:00Z",
};

const directoryUser: DirectoryUserDTO = {
  id: "directory_user_1",
  directoryId: "directory_1",
  organizationId: "org_1",
  idpId: "idp-1",
  username: "user",
  firstName: "Ada",
  lastName: "Lovelace",
  emails: [{ primary: true, value: "user@acme.example" }],
  state: "active",
  rawAttributes: {},
};

function page<T>(data: T[], after: string | null = null): Page<T> {
  return { data, listMetadata: { before: null, after } };
}

const workosEvent: WorkOSEventDTO = {
  id: "event_1",
  event: "dsync.user.created",
  createdAt: "2026-07-13T00:00:00Z",
  data: { id: "directory_user_1" },
  context: null,
};

describe("organization impls", () => {
  it("createOrganizationImpl delegates once and returns the org", async () => {
    const createOrganization = vi.fn(async () => organization);
    const result = await createOrganizationImpl(
      fakeCtx(),
      { name: "Acme" },
      fakeDeps({ createOrganization }),
    );
    expect(createOrganization).toHaveBeenCalledTimes(1);
    expect(result).toEqual(organization);
  });

  it("updateOrganizationImpl passes an absolute patch", async () => {
    const updateOrganization = vi.fn(async () => organization);
    await updateOrganizationImpl(
      fakeCtx(),
      { organizationId: "org_1", name: "Acme Inc" },
      fakeDeps({ updateOrganization }),
    );
    expect(updateOrganization).toHaveBeenCalledWith({
      organizationId: "org_1",
      name: "Acme Inc",
    });
  });

  it("updateOrganizationImpl rejects an empty patch before the port", async () => {
    const updateOrganization = vi.fn(async () => organization);
    await expect(
      updateOrganizationImpl(
        fakeCtx(),
        { organizationId: "org_1" },
        fakeDeps({ updateOrganization }),
      ),
    ).rejects.toThrow(/at least one field/);
    expect(updateOrganization).not.toHaveBeenCalled();
  });
});

describe("invitation impls", () => {
  it("createInvitationImpl delegates once and returns the invitation", async () => {
    const createInvitation = vi.fn(async () => invitation);
    const result = await createInvitationImpl(
      fakeCtx(),
      { email: "user@acme.example" },
      fakeDeps({ createInvitation }),
    );
    expect(createInvitation).toHaveBeenCalledTimes(1);
    expect(result).toEqual(invitation);
  });

  it("revokeInvitationImpl treats revoked as success", async () => {
    const revokeInvitation = vi.fn(async () => "revoked" as const);
    const result = await revokeInvitationImpl(
      fakeCtx(),
      { invitationId: "invitation_1" },
      fakeDeps({ revokeInvitation }),
    );
    expect(result).toEqual({ invitationId: "invitation_1", revoked: true });
  });

  it("revokeInvitationImpl treats an absent invitation as success", async () => {
    const revokeInvitation = vi.fn(async () => "absent" as const);
    const result = await revokeInvitationImpl(
      fakeCtx(),
      { invitationId: "invitation_1" },
      fakeDeps({ revokeInvitation }),
    );
    expect(result).toEqual({ invitationId: "invitation_1", revoked: true });
  });
});

describe("portal impl", () => {
  it("createPortalLinkImpl returns the URL and expiry", async () => {
    const createPortalLink = vi.fn(async () => portalLink);
    const result = await createPortalLinkImpl(
      fakeCtx(),
      { organizationId: "org_1", intent: "sso" },
      fakeDeps({ createPortalLink }),
    );
    expect(createPortalLink).toHaveBeenCalledTimes(1);
    expect(result).toEqual(portalLink);
  });
});

describe("directory read impls", () => {
  it("listDirectoriesImpl preserves cursor metadata", async () => {
    const listDirectories = vi.fn(async () =>
      page(
        [
          {
            id: "directory_1",
            name: "Okta",
            type: "okta scim v2.0",
            state: "linked",
            organizationId: "org_1",
            domain: null,
          },
        ],
        "cursor_next",
      ),
    );
    const result = await listDirectoriesImpl(
      fakeCtx(),
      { organizationId: "org_1", limit: 10 },
      fakeDeps({ listDirectories }),
    );
    expect(result.listMetadata.after).toBe("cursor_next");
  });

  it("does not expose embedded DirectoryUser.groups", async () => {
    const getDirectoryUser = vi.fn(async () => directoryUser);
    const result = await getDirectoryUserImpl(
      fakeCtx(),
      { directoryUserId: "directory_user_1" },
      fakeDeps({ getDirectoryUser }),
    );
    expect(result).not.toHaveProperty("groups");
  });

  it("listDirectoryUsersImpl rejects an out-of-range limit before the port", async () => {
    const listDirectoryUsers = vi.fn(async () => page([directoryUser]));
    await expect(
      listDirectoryUsersImpl(
        fakeCtx(),
        { directoryId: "directory_1", limit: 101 },
        fakeDeps({ listDirectoryUsers }),
      ),
    ).rejects.toThrow(/1 through 100/);
    expect(listDirectoryUsers).not.toHaveBeenCalled();
  });

  it("listDirectoryUsersImpl rejects both before and after", async () => {
    const listDirectoryUsers = vi.fn(async () => page([directoryUser]));
    await expect(
      listDirectoryUsersImpl(
        fakeCtx(),
        { directoryId: "directory_1", before: "b", after: "a" },
        fakeDeps({ listDirectoryUsers }),
      ),
    ).rejects.toThrow(/either `before` or `after`/);
    expect(listDirectoryUsers).not.toHaveBeenCalled();
  });

  it("listDirectoryGroupsImpl delegates and returns a page", async () => {
    const listDirectoryGroups = vi.fn(async () =>
      page([
        {
          id: "group_1",
          directoryId: "directory_1",
          organizationId: "org_1",
          name: "Engineering",
        },
      ]),
    );
    const result = await listDirectoryGroupsImpl(
      fakeCtx(),
      { directoryId: "directory_1" },
      fakeDeps({ listDirectoryGroups }),
    );
    expect(result.data).toHaveLength(1);
  });

  it("listGroupUsersImpl resolves members only through the group endpoint", async () => {
    const listGroupUsers = vi.fn(async () => page([directoryUser]));
    const result = await listGroupUsersImpl(
      fakeCtx(),
      { directoryGroupId: "group_1" },
      fakeDeps({ listGroupUsers }),
    );
    expect(listGroupUsers).toHaveBeenCalledWith({ directoryGroupId: "group_1" });
    expect(result.data[0]).not.toHaveProperty("groups");
  });
});

describe("events impls", () => {
  it("listEventsImpl returns one page and does not auto-paginate", async () => {
    const listEvents = vi.fn(async () => page([workosEvent], "cursor_next"));
    const result = await listEventsImpl(
      fakeCtx(),
      { events: ["dsync.user.created"], order: "asc", limit: 100 },
      fakeDeps({ listEvents }),
    );
    expect(listEvents).toHaveBeenCalledTimes(1);
    expect(result.listMetadata.after).toBe("cursor_next");
  });

  it("listEventsImpl rejects after combined with rangeStart", async () => {
    const listEvents = vi.fn(async () => page([workosEvent]));
    await expect(
      listEventsImpl(
        fakeCtx(),
        { events: ["dsync.user.created"], after: "a", rangeStart: "2026-07-01T00:00:00Z" },
        fakeDeps({ listEvents }),
      ),
    ).rejects.toThrow(/either `after` or `rangeStart`/);
    expect(listEvents).not.toHaveBeenCalled();
  });
});

describe("awaitEventImpl", () => {
  it("throws an empty-types error before polling", async () => {
    const listEvents = vi.fn(async () => page([workosEvent]));
    await expect(
      awaitEventImpl(fakeCtx(), { events: [] }, fakeDeps({ listEvents })),
    ).rejects.toThrow(/at least one event type/);
    expect(listEvents).not.toHaveBeenCalled();
  });

  it("queries ascending, throws when no event matches yet", async () => {
    const listEvents = vi.fn(async () => page<WorkOSEventDTO>([]));
    await expect(
      awaitEventImpl(
        fakeCtx(),
        { events: ["dsync.user.created"], after: "cursor_0" },
        fakeDeps({ listEvents }),
      ),
    ).rejects.toThrow(/No matching WorkOS event after cursor yet/);
    expect(listEvents).toHaveBeenCalledWith({
      events: ["dsync.user.created"],
      organizationId: undefined,
      after: "cursor_0",
      rangeStart: undefined,
      order: "asc",
      limit: 100,
    });
  });

  it("returns the first matching event and its ID as the cursor", async () => {
    const listEvents = vi.fn(async () => page([workosEvent]));
    const result = await awaitEventImpl(
      fakeCtx(),
      { events: ["dsync.user.created"] },
      fakeDeps({ listEvents }),
    );
    expect(result).toEqual({ event: workosEvent, cursor: "event_1" });
  });
});
