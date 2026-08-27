import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { upsertContactImpl } from "../src/upsertContact.js";
import { logActivityImpl } from "../src/logActivity.js";
import { createDealImpl } from "../src/createDeal.js";
import { getContactImpl } from "../src/getContact.js";
import { searchContactsImpl } from "../src/searchContacts.js";
import { updateDealImpl } from "../src/updateDeal.js";
import { moveDealStageImpl } from "../src/moveDealStage.js";
import { createCompanyImpl } from "../src/createCompany.js";
import { createTaskImpl } from "../src/createTask.js";
import { addToListImpl } from "../src/addToList.js";
import type { HubspotPort } from "../src/client.js";

function port(overrides: Partial<HubspotPort> = {}): HubspotPort {
  return {
    upsertContact: vi.fn(async () => ({ id: "c_1", created: true })),
    logActivity: vi.fn(async () => ({ id: "n_1" })),
    createDeal: vi.fn(async () => ({ id: "d_1" })),
    getContact: vi.fn(async () => ({ id: "c_1", properties: {} })),
    searchContacts: vi.fn(async () => []),
    updateDeal: vi.fn(async () => ({ id: "d_1", properties: {} })),
    createCompany: vi.fn(async () => ({ id: "co_1" })),
    createTask: vi.fn(async () => ({ id: "t_1" })),
    addToList: vi.fn(async (listId) => ({ listId, added: true })),
    ...overrides,
  };
}

describe("upsertContactImpl", () => {
  it("passes email + properties to the port and maps to the result DTO", async () => {
    const upsertContact = vi.fn(async () => ({ id: "c_1", created: true }));
    const res = await upsertContactImpl(
      fakeCtx(),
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
      fakeCtx(),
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
      fakeCtx(),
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
    const res = await createDealImpl(fakeCtx(), input, { hubspot: port({ createDeal }) });
    expect(createDeal).toHaveBeenCalledWith(input);
    expect(res).toEqual({ dealId: "d_5" });
  });
});

describe("getContactImpl", () => {
  it("passes id + properties to the port and returns the contact DTO", async () => {
    const getContact = vi.fn(async () => ({
      id: "c_7",
      properties: { email: "ada@example.com" },
    }));
    const res = await getContactImpl(
      fakeCtx(),
      { contactId: "c_7", properties: ["email"] },
      { hubspot: port({ getContact }) },
    );
    expect(getContact).toHaveBeenCalledWith("c_7", ["email"]);
    expect(res).toEqual({
      id: "c_7",
      properties: { email: "ada@example.com" },
    });
  });
});

describe("searchContactsImpl", () => {
  it("forwards the search input and wraps the DTO array", async () => {
    const searchContacts = vi.fn(async () => [
      { id: "c_1", properties: { email: "a@x.com" } },
      { id: "c_2", properties: { email: "b@x.com" } },
    ]);
    const input = {
      query: "acme.com",
      properties: ["email"],
      limit: 5,
    };
    const res = await searchContactsImpl(fakeCtx(), input, {
      hubspot: port({ searchContacts }),
    });
    expect(searchContacts).toHaveBeenCalledWith(input);
    expect(res).toEqual({
      contacts: [
        { id: "c_1", properties: { email: "a@x.com" } },
        { id: "c_2", properties: { email: "b@x.com" } },
      ],
    });
  });
});

describe("updateDealImpl", () => {
  it("passes id + properties to the port and returns the deal DTO", async () => {
    const updateDeal = vi.fn(async () => ({
      id: "d_3",
      properties: { amount: "9000" },
    }));
    const res = await updateDealImpl(
      fakeCtx(),
      { dealId: "d_3", properties: { amount: "9000" } },
      { hubspot: port({ updateDeal }) },
    );
    expect(updateDeal).toHaveBeenCalledWith("d_3", { amount: "9000" });
    expect(res).toEqual({ id: "d_3", properties: { amount: "9000" } });
  });
});

describe("moveDealStageImpl", () => {
  it("updates only the dealstage property via the port", async () => {
    const updateDeal = vi.fn(async () => ({
      id: "d_4",
      properties: { dealstage: "closedwon" },
    }));
    const res = await moveDealStageImpl(
      fakeCtx(),
      { dealId: "d_4", stage: "closedwon" },
      { hubspot: port({ updateDeal }) },
    );
    expect(updateDeal).toHaveBeenCalledWith("d_4", { dealstage: "closedwon" });
    expect(res).toEqual({
      id: "d_4",
      properties: { dealstage: "closedwon" },
    });
  });
});

describe("createCompanyImpl", () => {
  it("builds the property bag (name + domain) and maps the result", async () => {
    const createCompany = vi.fn(async () => ({
      id: "co_9",
      name: "Acme",
      domain: "acme.com",
    }));
    const res = await createCompanyImpl(
      fakeCtx(),
      { name: "Acme", domain: "acme.com", properties: { industry: "SaaS" } },
      { hubspot: port({ createCompany }) },
    );
    expect(createCompany).toHaveBeenCalledWith({
      industry: "SaaS",
      name: "Acme",
      domain: "acme.com",
    });
    expect(res).toEqual({ companyId: "co_9", name: "Acme", domain: "acme.com" });
  });

  it("omits domain from the property bag when not given", async () => {
    const createCompany = vi.fn(async () => ({ id: "co_2", name: "Beta" }));
    await createCompanyImpl(
      fakeCtx(),
      { name: "Beta" },
      { hubspot: port({ createCompany }) },
    );
    expect(createCompany).toHaveBeenCalledWith({ name: "Beta" });
  });
});

describe("createTaskImpl", () => {
  it("maps subject/body/timestamp to hs_task_* and passes the contact id", async () => {
    const createTask = vi.fn(async () => ({ id: "t_9" }));
    const res = await createTaskImpl(
      fakeCtx(),
      {
        subject: "Follow up",
        body: "Send pricing",
        timestamp: "2026-07-09T00:00:00.000Z",
        contactId: "c_1",
      },
      { hubspot: port({ createTask }) },
    );
    expect(createTask).toHaveBeenCalledWith(
      {
        hs_task_subject: "Follow up",
        hs_timestamp: "2026-07-09T00:00:00.000Z",
        hs_task_body: "Send pricing",
      },
      "c_1",
    );
    expect(res).toEqual({ taskId: "t_9" });
  });

  it("defaults hs_timestamp to now and omits body when absent", async () => {
    const createTask = vi.fn(async () => ({ id: "t_2" }));
    await createTaskImpl(
      fakeCtx(),
      { subject: "Call" },
      { hubspot: port({ createTask }) },
    );
    const [props, contactId] = createTask.mock.calls[0];
    expect(props.hs_task_subject).toBe("Call");
    expect(typeof props.hs_timestamp).toBe("string");
    expect(props).not.toHaveProperty("hs_task_body");
    expect(contactId).toBeUndefined();
  });
});

describe("addToListImpl", () => {
  it("delegates to the port and returns the membership DTO", async () => {
    const addToList = vi.fn(async () => ({ listId: "42", added: true }));
    const res = await addToListImpl(
      fakeCtx(),
      { listId: "42", contactId: "c_1" },
      { hubspot: port({ addToList }) },
    );
    expect(addToList).toHaveBeenCalledWith("42", "c_1");
    expect(res).toEqual({ listId: "42", added: true });
  });
});
