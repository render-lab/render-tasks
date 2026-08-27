import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { addContactImpl } from "../src/addContact.js";
import { listAudiencesImpl } from "../src/listAudiences.js";
import { getDeliveryStatusImpl } from "../src/getDeliveryStatus.js";
import { resendPort } from "../src/client.js";

type FetchResult = {
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
};

describe("addContactImpl", () => {
  it("delegates to the port and returns the contact id", async () => {
    const addContact = vi.fn(async () => ({ id: "con_1" }));
    const res = await addContactImpl(
      fakeCtx(),
      { audienceId: "aud_1", email: "a@b.co", firstName: "Ada" },
      { email: { addContact } as any },
    );
    expect(addContact).toHaveBeenCalledWith(
      expect.objectContaining({ audienceId: "aud_1", email: "a@b.co" }),
    );
    expect(res).toEqual({ id: "con_1" });
  });
});

describe("listAudiencesImpl", () => {
  it("returns the audiences from the port", async () => {
    const listAudiences = vi.fn(async () => [{ id: "aud_1", name: "News" }]);
    const res = await listAudiencesImpl(fakeCtx(), {}, {
      email: { listAudiences },
    } as any);
    expect(res).toEqual([{ id: "aud_1", name: "News" }]);
  });
});

describe("getDeliveryStatusImpl", () => {
  it("delegates the id to the port", async () => {
    const getDeliveryStatus = vi.fn(async () => ({
      id: "re_1",
      status: "delivered",
      lastEvent: "delivered",
    }));
    const res = await getDeliveryStatusImpl(fakeCtx(), { id: "re_1" }, {
      email: { getDeliveryStatus },
    } as any);
    expect(getDeliveryStatus).toHaveBeenCalledWith("re_1");
    expect(res).toEqual({
      id: "re_1",
      status: "delivered",
      lastEvent: "delivered",
    });
  });
});

describe("resendPort contacts / audiences / status", () => {
  it("addContact POSTs to the audience's contacts with snake_cased fields", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<FetchResult> => ({
        ok: true,
        status: 201,
        text: async () => "ok",
        json: async () => ({ object: "contact", id: "con_1" }),
      }),
    );
    const port = resendPort({ env: { RESEND_API_KEY: "rk_test" }, fetchImpl });

    const res = await port.addContact({
      audienceId: "aud_1",
      email: "a@b.co",
      firstName: "Ada",
      lastName: "Lovelace",
      unsubscribed: false,
    });

    expect(res).toEqual({ id: "con_1" });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.resend.com/audiences/aud_1/contacts",
      expect.objectContaining({ method: "POST" }),
    );
    const init = fetchImpl.mock.calls[0]![1];
    expect(JSON.parse(init.body)).toEqual({
      email: "a@b.co",
      first_name: "Ada",
      last_name: "Lovelace",
      unsubscribed: false,
    });
  });

  it("listAudiences GETs /audiences and maps to id+name DTOs", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<FetchResult> => ({
        ok: true,
        status: 200,
        text: async () => "ok",
        json: async () => ({
          data: [
            { id: "aud_1", name: "News", created_at: "2026-01-01" },
            { id: "aud_2", name: "Beta" },
          ],
        }),
      }),
    );
    const port = resendPort({ env: { RESEND_API_KEY: "rk_test" }, fetchImpl });

    const res = await port.listAudiences();

    expect(res).toEqual([
      { id: "aud_1", name: "News" },
      { id: "aud_2", name: "Beta" },
    ]);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.resend.com/audiences",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("getDeliveryStatus GETs /emails/{id} and maps last_event to status", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<FetchResult> => ({
        ok: true,
        status: 200,
        text: async () => "ok",
        json: async () => ({ id: "re_1", last_event: "delivered" }),
      }),
    );
    const port = resendPort({ env: { RESEND_API_KEY: "rk_test" }, fetchImpl });

    const res = await port.getDeliveryStatus("re_1");

    expect(res).toEqual({
      id: "re_1",
      status: "delivered",
      lastEvent: "delivered",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.resend.com/emails/re_1",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("all three throw a clear error when the key is unset", async () => {
    const port = resendPort({ env: {} });
    await expect(
      port.addContact({ audienceId: "a", email: "a@b.co" }),
    ).rejects.toThrow(/RESEND_API_KEY required for resend.addContact/);
    await expect(port.listAudiences()).rejects.toThrow(
      /RESEND_API_KEY required for resend.listAudiences/,
    );
    await expect(port.getDeliveryStatus("re_1")).rejects.toThrow(
      /RESEND_API_KEY required for resend.getDeliveryStatus/,
    );
  });
});
