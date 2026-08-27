import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { sendBatchImpl } from "../src/sendBatch.js";
import { resendPort } from "../src/client.js";

type FetchResult = {
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
};

describe("sendBatchImpl", () => {
  it("passes the messages array to the port and returns the ids", async () => {
    const sendBatch = vi.fn(async () => ({ ids: ["re_1", "re_2"] }));
    const res = await sendBatchImpl(
      fakeCtx(),
      {
        messages: [
          { to: "a@b.co", from: "me@x.co", subject: "One" },
          { to: "c@d.co", from: "me@x.co", subject: "Two" },
        ],
      },
      { email: { sendBatch } as any },
    );
    expect(sendBatch).toHaveBeenCalledWith([
      expect.objectContaining({ subject: "One" }),
      expect.objectContaining({ subject: "Two" }),
    ]);
    expect(res).toEqual({ ids: ["re_1", "re_2"] });
  });
});

describe("resendPort.sendBatch", () => {
  it("logs each message and returns no ids on the console fallback", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const port = resendPort({ env: {} });

    const res = await port.sendBatch([
      { to: "a@b.co", from: "me@x.co", subject: "One" },
      { to: ["c@d.co", "e@f.co"], from: "me@x.co", subject: "Two" },
    ]);

    expect(res).toEqual({ ids: [] });
    expect(log).toHaveBeenCalledWith("[email a@b.co] One");
    expect(log).toHaveBeenCalledWith("[email c@d.co, e@f.co] Two");
    log.mockRestore();
  });

  it("POSTs the batch to /emails/batch and returns the message ids", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<FetchResult> => ({
        ok: true,
        status: 200,
        text: async () => "ok",
        json: async () => ({ data: [{ id: "re_1" }, { id: "re_2" }] }),
      }),
    );
    const port = resendPort({ env: { RESEND_API_KEY: "rk_test" }, fetchImpl });

    const res = await port.sendBatch([
      { to: "a@b.co", from: "me@x.co", subject: "One", text: "hi" },
      { to: "c@d.co", from: "me@x.co", subject: "Two" },
    ]);

    expect(res).toEqual({ ids: ["re_1", "re_2"] });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.resend.com/emails/batch",
      expect.objectContaining({ method: "POST" }),
    );
    const init = fetchImpl.mock.calls[0]![1];
    expect(init.headers.authorization).toBe("Bearer rk_test");
    expect(JSON.parse(init.body)).toEqual([
      { to: "a@b.co", from: "me@x.co", subject: "One", text: "hi" },
      { to: "c@d.co", from: "me@x.co", subject: "Two" },
    ]);
  });

  it("throws on a non-ok response so the durable retry fires", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<FetchResult> => ({
        ok: false,
        status: 500,
        text: async () => "nope",
        json: async () => ({}),
      }),
    );
    const port = resendPort({ env: { RESEND_API_KEY: "rk_test" }, fetchImpl });

    await expect(
      port.sendBatch([{ to: "a@b.co", from: "me@x.co", subject: "Hi" }]),
    ).rejects.toThrow(/Resend sendBatch failed: 500/);
  });
});
