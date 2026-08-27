import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createBroadcastImpl } from "../src/createBroadcast.js";
import { sendBroadcastImpl } from "../src/sendBroadcast.js";
import { resendPort } from "../src/client.js";

type FetchResult = {
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
};

describe("createBroadcastImpl", () => {
  it("delegates to the port and returns the broadcast id", async () => {
    const createBroadcast = vi.fn(async () => ({ id: "bc_1" }));
    const res = await createBroadcastImpl(
      fakeCtx(),
      {
        audienceId: "aud_1",
        from: "me@x.co",
        subject: "News",
        html: "<p>hi</p>",
      },
      { email: { createBroadcast } as any },
    );
    expect(createBroadcast).toHaveBeenCalledWith(
      expect.objectContaining({ audienceId: "aud_1", subject: "News" }),
    );
    expect(res).toEqual({ id: "bc_1" });
  });
});

describe("sendBroadcastImpl", () => {
  it("delegates to the port and returns the broadcast id", async () => {
    const sendBroadcast = vi.fn(async () => ({ id: "bc_1" }));
    const res = await sendBroadcastImpl(
      fakeCtx(),
      { id: "bc_1", scheduledAt: "in 1 hour" },
      { email: { sendBroadcast } as any },
    );
    expect(sendBroadcast).toHaveBeenCalledWith({
      id: "bc_1",
      scheduledAt: "in 1 hour",
    });
    expect(res).toEqual({ id: "bc_1" });
  });
});

describe("resendPort broadcasts", () => {
  it("createBroadcast POSTs snake_cased fields and returns the id", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<FetchResult> => ({
        ok: true,
        status: 201,
        text: async () => "ok",
        json: async () => ({ id: "bc_1" }),
      }),
    );
    const port = resendPort({ env: { RESEND_API_KEY: "rk_test" }, fetchImpl });

    const res = await port.createBroadcast({
      audienceId: "aud_1",
      from: "me@x.co",
      subject: "News",
      html: "<p>hi</p>",
      name: "July",
    });

    expect(res).toEqual({ id: "bc_1" });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.resend.com/broadcasts",
      expect.objectContaining({ method: "POST" }),
    );
    const init = fetchImpl.mock.calls[0]![1];
    expect(JSON.parse(init.body)).toEqual({
      audience_id: "aud_1",
      from: "me@x.co",
      subject: "News",
      html: "<p>hi</p>",
      name: "July",
    });
  });

  it("sendBroadcast POSTs to /{id}/send with scheduled_at", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<FetchResult> => ({
        ok: true,
        status: 200,
        text: async () => "ok",
        json: async () => ({ id: "bc_1" }),
      }),
    );
    const port = resendPort({ env: { RESEND_API_KEY: "rk_test" }, fetchImpl });

    const res = await port.sendBroadcast({
      id: "bc_1",
      scheduledAt: "2026-07-11T10:00:00Z",
    });

    expect(res).toEqual({ id: "bc_1" });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.resend.com/broadcasts/bc_1/send",
      expect.objectContaining({ method: "POST" }),
    );
    const init = fetchImpl.mock.calls[0]![1];
    expect(JSON.parse(init.body)).toEqual({
      scheduled_at: "2026-07-11T10:00:00Z",
    });
  });

  it("both throw a clear error when the key is unset (no console fallback)", async () => {
    const port = resendPort({ env: {} });
    await expect(
      port.createBroadcast({ audienceId: "a", from: "f", subject: "s" }),
    ).rejects.toThrow(/RESEND_API_KEY required for resend.createBroadcast/);
    await expect(port.sendBroadcast({ id: "bc_1" })).rejects.toThrow(
      /RESEND_API_KEY required for resend.sendBroadcast/,
    );
  });
});
