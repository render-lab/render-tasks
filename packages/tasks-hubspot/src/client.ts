import type {
  ContactDTO,
  CreateDealInput,
  CrmObjectDTO,
  DealDTO,
  SearchContactsInput,
} from "./types.js";

/**
 * The slice of HubSpot the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps `@hubspot/api-client`.
 * Every method returns a JSON-serializable DTO — never a raw SDK object.
 */
export interface HubspotPort {
  /**
   * Find-or-create a contact by email. `created` is true when a new contact was
   * inserted, false when an existing contact (matched on email) was updated.
   */
  upsertContact(
    email: string,
    props: { [k: string]: string },
  ): Promise<{ id: string; created: boolean }>;
  /** Attach a NOTE engagement to a contact; returns the engagement id. */
  logActivity(contactId: string, note: string): Promise<{ id: string }>;
  /** Create a deal, optionally associated to a contact; returns the deal id. */
  createDeal(props: CreateDealInput): Promise<{ id: string }>;
  /** Fetch a contact by id, optionally selecting which properties to return. */
  getContact(id: string, properties?: string[]): Promise<ContactDTO>;
  /** Search contacts by free-text query and/or structured filter groups. */
  searchContacts(input: SearchContactsInput): Promise<ContactDTO[]>;
  /** Update a deal's properties; returns the updated deal DTO. */
  updateDeal(
    id: string,
    props: { [k: string]: string },
  ): Promise<DealDTO>;
  /** Create a company; returns its id and resolved name/domain. */
  createCompany(props: {
    [k: string]: string;
  }): Promise<{ id: string; name?: string; domain?: string }>;
  /**
   * Create a task engagement (`hs_task_*` properties), optionally associated to
   * a contact; returns the engagement id.
   */
  createTask(
    props: { [k: string]: string },
    contactId?: string,
  ): Promise<{ id: string }>;
  /**
   * Add a contact to a list; `added` is true when the contact was newly added
   * (false if it was already a member).
   */
  addToList(
    listId: string,
    contactId: string,
  ): Promise<{ listId: string; added: boolean }>;
}

export interface HubspotDeps {
  hubspot: HubspotPort;
}

/**
 * The `@hubspot/api-client` `Client` is loaded via a lazy dynamic import so that
 * importing this package never pulls in the SDK (or requires HUBSPOT_ACCESS_TOKEN)
 * until a task actually calls the API — fail-close at first use (ADR-0007). The
 * SDK is fully encapsulated here; only JSON DTOs leave the port.
 */
type HubspotSdkModule = {
  Client: new (opts: { accessToken?: string }) => any;
};

async function loadHubspotSdk(): Promise<HubspotSdkModule> {
  // Non-literal specifier: the SDK is a runtime-only dependency of the default
  // port, resolved when a real task runs — not at build or import time.
  const specifier = ["@hubspot", "api-client"].join("/");
  return (await import(specifier)) as HubspotSdkModule;
}

/** Association type ids (HUBSPOT_DEFINED) used by the default port. */
const NOTE_TO_CONTACT = 202;
const DEAL_TO_CONTACT = 3;
const TASK_TO_CONTACT = 204;

/**
 * Map a raw `@hubspot/api-client` CRM object (contact, deal, …) to a plain,
 * JSON-serializable DTO. SDK `Date` fields become ISO strings so nothing but
 * JSON crosses the task boundary (ADR-0003).
 */
function toCrmObject(o: any): CrmObjectDTO {
  const iso = (d: unknown): string | undefined =>
    d instanceof Date ? d.toISOString() : typeof d === "string" ? d : undefined;
  return {
    id: String(o.id),
    properties: o.properties ?? {},
    createdAt: iso(o.createdAt),
    updatedAt: iso(o.updatedAt),
  };
}

/**
 * Default HubSpot port backed by `@hubspot/api-client`. The client is
 * constructed lazily on first use; the access token is read from
 * `HUBSPOT_ACCESS_TOKEN` at that point and a missing token throws a clear,
 * named error (fail-close) so the failure lands next to the task that needs it.
 */
export function hubspotSdkPort(): HubspotPort {
  let clientP: Promise<any> | undefined;

  const get = (): Promise<any> => {
    if (!clientP) {
      const accessToken = process.env.HUBSPOT_ACCESS_TOKEN;
      if (!accessToken) {
        throw new Error(
          "HUBSPOT_ACCESS_TOKEN is required for the hubspot.* tasks.",
        );
      }
      clientP = loadHubspotSdk().then(({ Client }) => new Client({ accessToken }));
    }
    return clientP;
  };

  return {
    async upsertContact(email, props) {
      const client = await get();
      const search = await client.crm.contacts.searchApi.doSearch({
        filterGroups: [
          {
            filters: [
              { propertyName: "email", operator: "EQ", value: email },
            ],
          },
        ],
        properties: ["email"],
        limit: 1,
      });
      const existing = search.results?.[0];
      if (existing) {
        const updated = await client.crm.contacts.basicApi.update(existing.id, {
          properties: { email, ...props },
        });
        return { id: updated.id, created: false };
      }
      const created = await client.crm.contacts.basicApi.create({
        properties: { email, ...props },
        associations: [],
      });
      return { id: created.id, created: true };
    },

    async logActivity(contactId, note) {
      const client = await get();
      const created = await client.crm.objects.notes.basicApi.create({
        properties: {
          hs_note_body: note,
          hs_timestamp: new Date().toISOString(),
        },
        associations: [
          {
            to: { id: contactId },
            types: [
              {
                associationCategory: "HUBSPOT_DEFINED",
                associationTypeId: NOTE_TO_CONTACT,
              },
            ],
          },
        ],
      });
      return { id: created.id };
    },

    async createDeal(props) {
      const client = await get();
      const properties: { [k: string]: string } = { dealname: props.name };
      if (props.amount !== undefined) properties.amount = String(props.amount);
      if (props.stage !== undefined) properties.dealstage = props.stage;
      const created = await client.crm.deals.basicApi.create({
        properties,
        associations: props.contactId
          ? [
              {
                to: { id: props.contactId },
                types: [
                  {
                    associationCategory: "HUBSPOT_DEFINED",
                    associationTypeId: DEAL_TO_CONTACT,
                  },
                ],
              },
            ]
          : [],
      });
      return { id: created.id };
    },

    async getContact(id, properties) {
      const client = await get();
      const contact = await client.crm.contacts.basicApi.getById(
        id,
        properties,
      );
      return toCrmObject(contact);
    },

    async searchContacts(input) {
      const client = await get();
      const req: { [k: string]: unknown } = { limit: input.limit ?? 10 };
      if (input.query !== undefined) req.query = input.query;
      if (input.filterGroups !== undefined) req.filterGroups = input.filterGroups;
      if (input.properties !== undefined) req.properties = input.properties;
      const res = await client.crm.contacts.searchApi.doSearch(req);
      return (res.results ?? []).map(toCrmObject);
    },

    async updateDeal(id, props) {
      const client = await get();
      const updated = await client.crm.deals.basicApi.update(id, {
        properties: props,
      });
      return toCrmObject(updated);
    },

    async createCompany(props) {
      const client = await get();
      const created = await client.crm.companies.basicApi.create({
        properties: props,
        associations: [],
      });
      const created_props = created.properties ?? {};
      return {
        id: String(created.id),
        name: created_props.name ?? props.name,
        domain: created_props.domain ?? props.domain,
      };
    },

    async createTask(props, contactId) {
      const client = await get();
      const created = await client.crm.objects.tasks.basicApi.create({
        properties: props,
        associations: contactId
          ? [
              {
                to: { id: contactId },
                types: [
                  {
                    associationCategory: "HUBSPOT_DEFINED",
                    associationTypeId: TASK_TO_CONTACT,
                  },
                ],
              },
            ]
          : [],
      });
      return { id: String(created.id) };
    },

    async addToList(listId, contactId) {
      const client = await get();
      // membershipsApi.add(listId, recordIds[]) — returns the ids actually
      // added; a contact already on the list comes back empty (added: false).
      const res = await client.crm.lists.membershipsApi.add(listId, [contactId]);
      const addedIds: string[] = Array.isArray(res?.recordsIdsAdded)
        ? res.recordsIdsAdded.map(String)
        : [];
      return { listId, added: addedIds.includes(String(contactId)) };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: HubspotDeps = { hubspot: hubspotSdkPort() };
