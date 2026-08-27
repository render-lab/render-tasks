import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { sendImpl } from "../src/send.js";
import { resendPort } from "../src/client.js";

describe("sendImpl", () => {
  it("delegates to the port and reports delivered", async () => {
    const send = vi.fn(async () => ({ id: "re_1", delivered: true }));
    const res = await sendImpl(
      fakeCtx(),
      { to: "a@b.co", from: "me@x.co", subject: "Hi", text: "yo" },
      { email: { send } },
    );
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "a@b.co", subject: "Hi" }),
    );
    expect(res).toEqual({ id: "re_1", delivered: true });
  });

  it("reports delivered=false on the console fallback", async () => {
    const res = await sendImpl(
      fakeCtx(),
      { to: "a@b.co", from: "me@x.co", subject: "Hi" },
      { email: { send: async () => ({ id: null, delivered: false }) } },
    );
    expect(res).toEqual({ id: null, delivered: false });
  });
});

type FetchResult = {
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
};

describe("resendPort", () => {
  it("falls back to console and returns delivered=false when no key is set", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const port = resendPort({ env: {} });

    const res = await port.send({
      to: ["a@b.co", "c@d.co"],
      from: "me@x.co",
      subject: "Hello",
    });

    expect(res).toEqual({ id: null, delivered: false });
    expect(log).toHaveBeenCalledWith("[email a@b.co, c@d.co] Hello");
    log.mockRestore();
  });

  it("POSTs to Resend with auth and returns the message id", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<FetchResult> => ({
        ok: true,
        status: 200,
        text: async () => "ok",
        json: async () => ({ id: "re_42" }),
      }),
    );
    const port = resendPort({ env: { RESEND_API_KEY: "rk_test" }, fetchImpl });

    const res = await port.send({
      to: "a@b.co",
      from: "me@x.co",
      subject: "Hi",
      text: "body",
      replyTo: "reply@x.co",
    });

    expect(res).toEqual({ id: "re_42", delivered: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({ method: "POST" }),
    );
    const init = fetchImpl.mock.calls[0]![1];
    expect(init.headers.authorization).toBe("Bearer rk_test");
    expect(JSON.parse(init.body)).toEqual({
      to: "a@b.co",
      from: "me@x.co",
      subject: "Hi",
      text: "body",
      reply_to: "reply@x.co",
    });
  });

  it("throws on a non-ok Resend response so the durable retry fires", async () => {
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
      port.send({ to: "a@b.co", from: "me@x.co", subject: "Hi" }),
    ).rejects.toThrow(/Resend send failed: 500/);
  });
});
