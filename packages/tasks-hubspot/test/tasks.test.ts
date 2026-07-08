import { describe, expect, it, vi } from "vitest";
import { upsertContactImpl } from "../src/upsertContact.js";
import { logActivityImpl } from "../src/logActivity.js";
import { createDealImpl } from "../src/createDeal.js";
import type { HubspotPort } from "../src/client.js";

function port(overrides: Partial<HubspotPort> = {}): HubspotPort {
  return {
    upsertContact: vi.fn(async () => ({ id: "c_1", created: true })),
    logActivity: vi.fn(async () => ({ id: "n_1" })),
    createDeal: vi.fn(async () => ({ id: "d_1" })),
    ...overrides,
  };
}

describe("upsertContactImpl", () => {
  it("passes email + properties to the port and maps to the result DTO", async () => {
    const upsertContact = vi.fn(async () => ({ id: "c_1", created: true }));
    const res = await upsertContactImpl(
      { email: "ada@example.com", properties: { firstname: "Ada" } },
      { hubspot: port({ upsertContact }) },
    );
    expect(upsertContact).toHaveBeenCalledWith("ada@example.com", {
      firstname: "Ada",
    });
    expect(res).toEqual({ contactId: "c_1", created: true });
  });

  it("defaults properties to an empty object when omitted", async () => {
    const upsertContact = vi.fn(async () => ({ id: "c_2", created: false }));
    const res = await upsertContactImpl(
      { email: "grace@example.com" },
      { hubspot: port({ upsertContact }) },
    );
    expect(upsertContact).toHaveBeenCalledWith("grace@example.com", {});
    expect(res).toEqual({ contactId: "c_2", created: false });
  });
});

describe("logActivityImpl", () => {
  it("delegates to the port and returns the engagement id DTO", async () => {
    const logActivity = vi.fn(async () => ({ id: "n_9" }));
    const res = await logActivityImpl(
      { contactId: "c_1", note: "Called the customer" },
      { hubspot: port({ logActivity }) },
    );
    expect(logActivity).toHaveBeenCalledWith("c_1", "Called the customer");
    expect(res).toEqual({ contactId: "c_1", engagementId: "n_9" });
  });
});

describe("createDealImpl", () => {
  it("delegates to the port and returns the deal id DTO", async () => {
    const createDeal = vi.fn(async () => ({ id: "d_5" }));
    const input = {
      name: "Acme upsell",
      amount: 5000,
      stage: "qualifiedtobuy",
      contactId: "c_1",
    };
    const res = await createDealImpl(input, { hubspot: port({ createDeal }) });
    expect(createDeal).toHaveBeenCalledWith(input);
    expect(res).toEqual({ dealId: "d_5" });
  });
});
