import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { pollImpl } from "../src/poll.js";

describe("pollImpl", () => {
  it("throws when the status condition is not met yet", async () => {
    const fetch = vi.fn(async () => ({
      status: 202,
      ok: true,
      headers: new Map(),
      text: async () => "pending",
    }));
    await expect(
      pollImpl(
        fakeCtx(),
        { url: "https://x", until: { status: 200 } },
        { http: { fetch } } as any,
      ),
    ).rejects.toThrow(/condition not met/);
  });

  it("returns a PollResult when the status matches", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([["content-type", "application/json"]]),
      text: async () => '{"state":"done"}',
    }));
    const res = await pollImpl(
      fakeCtx(),
      { url: "https://x", until: { status: 200 } },
      { http: { fetch } } as any,
    );
    expect(res.matched).toBe(true);
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ state: "done" });
  });

  it("matches on a JSON dot-path equality", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([["content-type", "application/json"]]),
      text: async () => '{"job":{"state":"done"}}',
    }));
    const res = await pollImpl(
      fakeCtx(),
      {
        url: "https://x",
        until: { jsonEquals: { path: "job.state", value: "done" } },
      },
      { http: { fetch } } as any,
    );
    expect(res.matched).toBe(true);
  });

  it("throws when the JSON dot-path value does not match", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([["content-type", "application/json"]]),
      text: async () => '{"job":{"state":"running"}}',
    }));
    await expect(
      pollImpl(
        fakeCtx(),
        {
          url: "https://x",
          until: { jsonEquals: { path: "job.state", value: "done" } },
        },
        { http: { fetch } } as any,
      ),
    ).rejects.toThrow(/condition not met/);
  });
});
