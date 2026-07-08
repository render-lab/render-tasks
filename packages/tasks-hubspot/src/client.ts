import type { CreateDealInput } from "./types.js";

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
          "HUBSPOT_ACCESS_TOKEN is required for the hubspot.* tasks " +
            "(hubspot.upsertContact, hubspot.logActivity, hubspot.createDeal).",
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
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: HubspotDeps = { hubspot: hubspotSdkPort() };
