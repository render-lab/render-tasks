import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { graphqlImpl } from "../src/graphql.js";

describe("graphqlImpl", () => {
  it("POSTs the query/variables/operationName and returns data", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([["content-type", "application/json"]]),
      text: async () => '{"data":{"viewer":{"login":"raph"}}}',
    }));
    const res = await graphqlImpl(
      fakeCtx(),
      {
        url: "https://api/graphql",
        query: "query Me { viewer { login } }",
        variables: { x: 1 },
        operationName: "Me",
      },
      { http: { fetch } } as any,
    );
    expect(fetch.mock.calls[0]![0]).toBe("https://api/graphql");
    const init = fetch.mock.calls[0]![1] as any;
    expect(init.method).toBe("POST");
    expect(init.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({
      query: "query Me { viewer { login } }",
      variables: { x: 1 },
      operationName: "Me",
    });
    expect(res.data).toEqual({ viewer: { login: "raph" } });
    expect(res.errors).toBeUndefined();
  });

  it("returns GraphQL-level errors from a 2xx body without throwing", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([["content-type", "application/json"]]),
      text: async () => '{"data":null,"errors":[{"message":"nope"}]}',
    }));
    const res = await graphqlImpl(
      fakeCtx(),
      { url: "https://api/graphql", query: "{ x }" },
      { http: { fetch } } as any,
    );
    expect(res.data).toBeNull();
    expect(res.errors).toEqual([{ message: "nope" }]);
  });

  it("throws on a 5xx so the durable retry fires", async () => {
    const fetch = vi.fn(async () => ({
      status: 502,
      ok: false,
      headers: new Map(),
      text: async () => "bad gateway",
    }));
    await expect(
      graphqlImpl(fakeCtx(), { url: "https://api/graphql", query: "{ x }" }, { http: { fetch } } as any),
    ).rejects.toThrow(/502/);
  });
});
