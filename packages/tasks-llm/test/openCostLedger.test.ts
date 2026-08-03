import { describe, expect, it } from "vitest";
import { openCostLedgerImpl } from "../src/openCostLedger.js";

describe("openCostLedgerImpl", () => {
  it("returns a fresh UUID ledger id", async () => {
    const a = await openCostLedgerImpl();
    const b = await openCostLedgerImpl();
    expect(a.ledgerId).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.ledgerId).not.toBe(b.ledgerId);
  });
});
