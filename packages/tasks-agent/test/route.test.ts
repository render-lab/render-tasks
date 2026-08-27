import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { routeImpl } from "../src/route.js";

const routes = [
  { name: "billing", description: "questions about invoices and payments" },
  { name: "support", description: "technical help" },
];

describe("routeImpl", () => {
  it("returns the model's chosen route when it is valid", async () => {
    const complete = vi.fn(async () => ({
      text: '{"route":"support","reasoning":"it is technical"}',
      model: "m",
    }));
    const res = await routeImpl(
      fakeCtx(),
      { goal: "my app crashes", routes },
      { complete } as any,
    );
    expect(res).toEqual({ route: "support", reasoning: "it is technical" });
    // Each route name reaches the model.
    for (const r of routes) expect(complete.mock.calls[0]![0].system).toContain(r.name);
  });

  it("falls back to the first route when the model picks an unknown one", async () => {
    const complete = vi.fn(async () => ({
      text: '{"route":"nonsense","reasoning":"unsure"}',
      model: "m",
    }));
    const res = await routeImpl(fakeCtx(), { goal: "g", routes }, { complete } as any);
    expect(res.route).toBe("billing");
    expect(res.reasoning).toMatch(/fell back to first route/);
  });

  it("falls back to the first route on an unparseable response", async () => {
    const complete = vi.fn(async () => ({ text: "not json", model: "m" }));
    const res = await routeImpl(fakeCtx(), { goal: "g", routes }, { complete } as any);
    expect(res.route).toBe("billing");
    expect(res.reasoning).toMatch(/fell back to first route/);
  });

  it("throws when no routes are provided", async () => {
    const complete = vi.fn(async () => ({ text: "{}", model: "m" }));
    await expect(
      routeImpl(fakeCtx(), { goal: "g", routes: [] }, { complete } as any),
    ).rejects.toThrow(/no routes/);
    expect(complete).not.toHaveBeenCalled();
  });

  it("forwards the ledger id into the llm call", async () => {
    const complete = vi.fn(async () => ({
      text: '{"route":"support"}',
      model: "m",
    }));
    await routeImpl(fakeCtx(), { goal: "g", routes, ledger: "L1" }, { complete } as any);
    expect(complete.mock.calls[0]![0].ledger).toBe("L1");
  });
});
