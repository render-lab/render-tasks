import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { openCostLedgerImpl } from "../src/openCostLedger.js";

describe("openCostLedgerImpl", () => {
  it("returns a fresh UUID ledger id", async () => {
    const a = await openCostLedgerImpl(fakeCtx());
    const b = await openCostLedgerImpl(fakeCtx());
    expect(a.ledgerId).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.ledgerId).not.toBe(b.ledgerId);
  });
});
