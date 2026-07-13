import { describe, expect, it, vi } from "vitest";
import { salesforceFetchPort } from "../src/client.js";

describe("salesforceFetchPort", () => {
  it("reads auth lazily and pins REST calls to v67.0", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () => JSON.stringify({ Id: "001", Name: "Acme" }),
      json: async () => ({ Id: "001", Name: "Acme" }),
    }));
    const env: NodeJS.ProcessEnv = {};
    const port = salesforceFetchPort({ fetchImpl, env });
    await expect(port.getRecord("Account", "001", ["Name"])).rejects.toThrow(
      "SALESFORCE_ACCESS_TOKEN",
    );
    env.SALESFORCE_INSTANCE_URL = "https://acme.my.salesforce.com";
    env.SALESFORCE_ACCESS_TOKEN = "secret";
    await port.getRecord("Account", "001", ["Name"]);
    expect(fetchImpl.mock.calls[0]?.[0]).toContain("/services/data/v67.0/sobjects/Account/001");
    expect(fetchImpl.mock.calls[0]?.[1]?.headers?.authorization).toBe("Bearer secret");
  });

  it("returns an opaque Bulk API query locator", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({
        "sforce-locator": "opaque-next",
        "sforce-numberofrecords": "2",
      }),
      text: async () => "Id\n001\n002\n",
      json: async () => ({}),
    }));
    const port = salesforceFetchPort({
      fetchImpl,
      env: {
        SALESFORCE_INSTANCE_URL: "https://acme.my.salesforce.com",
        SALESFORCE_ACCESS_TOKEN: "secret",
      },
    });
    const result = await port.getBulkResults({
      jobId: "750",
      kind: "query",
      resultType: "query",
      maxBytes: 100,
    });
    expect(result.nextLocator).toBe("opaque-next");
    expect(result.recordCount).toBe(2);
  });
});
