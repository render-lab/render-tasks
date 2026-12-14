import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { downloadImpl } from "../src/download.js";

describe("downloadImpl", () => {
  it.each([0, 4, 1_048_576])("preserves %i raw bytes including invalid UTF-8", async (size) => {
    const bytes = new Uint8Array(size);
    if (size) bytes.set([0, 1, 128, 255]);
    const http = { fetch: async () => new Response(bytes) };
    const result = await downloadImpl(fakeCtx(), { url: "https://x/binary" }, { http });
    expect(result.bytes).toBe(size);
    expect(result.base64).toBe(Buffer.from(bytes).toString("base64"));
  });

  it("rejects oversized inline downloads", async () => {
    const http = { fetch: async () => new Response(new Uint8Array(1_048_577)) };
    await expect(downloadImpl(fakeCtx(), { url: "https://x/binary" }, { http })).rejects.toThrow(/inline limit/);
  });

  it("returns the body base64-encoded with content-type and byte length", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([["content-type", "text/csv"]]),
      text: async () => "a,b,c",
    }));
    const res = await downloadImpl(fakeCtx(), { url: "https://x/file.csv" }, { http: { fetch } } as any);
    expect(fetch.mock.calls[0]![0]).toBe("https://x/file.csv");
    expect((fetch.mock.calls[0]![1] as any).method).toBe("GET");
    expect(res.url).toBe("https://x/file.csv");
    expect(res.status).toBe(200);
    expect(res.contentType).toBe("text/csv");
    expect(res.bytes).toBe(5);
    expect(Buffer.from(res.base64, "base64").toString("utf8")).toBe("a,b,c");
  });

  it("defaults content-type to an empty string when absent", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map(),
      text: async () => "x",
    }));
    const res = await downloadImpl(fakeCtx(), { url: "https://x" }, { http: { fetch } } as any);
    expect(res.contentType).toBe("");
  });

  it("throws on a 5xx so the durable retry fires", async () => {
    const fetch = vi.fn(async () => ({
      status: 504,
      ok: false,
      headers: new Map(),
      text: async () => "timeout",
    }));
    await expect(
      downloadImpl(fakeCtx(), { url: "https://x" }, { http: { fetch } } as any),
    ).rejects.toThrow(/504/);
  });
});
