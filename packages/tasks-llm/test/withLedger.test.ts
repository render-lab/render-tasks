import { describe, expect, it, vi } from "vitest";

vi.mock("../src/classify.js", () => ({
  classify: vi.fn(async (input: unknown) => ({ echoed: input })),
}));

import { withLedger } from "../src/withLedger.js";
import { classify } from "../src/classify.js";

describe("withLedger", () => {
  it("accepts a bare string id", () => {
    expect(withLedger("L1").ledgerId).toBe("L1");
  });
  it("accepts a CostLedger handle", () => {
    expect(withLedger({ ledgerId: "L2" }).ledgerId).toBe("L2");
  });
  it("curries the ledger into task inputs and passes everything else through", async () => {
    const $llm = withLedger("L1");
    await $llm.classify({ text: "t", labels: [{ name: "bug" }] });
    expect(vi.mocked(classify)).toHaveBeenCalledWith({
      text: "t",
      labels: [{ name: "bug" }],
      ledger: "L1",
    });
  });
});
