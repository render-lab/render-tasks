import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { getModelImpl } from "../src/getModel.js";
import { createPredictionImpl } from "../src/createPrediction.js";
import { awaitPredictionImpl } from "../src/awaitPrediction.js";

// Tier 2: opt-in live integration (ADR-0010). The whole suite is skipped unless
// RUN_LIVE=1 and a real REPLICATE_API_TOKEN are set. A model lookup is a
// nonbillable read and runs by default under RUN_LIVE. Prediction, training,
// and upload are billable and additionally require RUN_LIVE_BILLABLE=1.
describe.skipIf(!process.env.RUN_LIVE)("replicate live", () => {
  it("reads a public model through the default port", async () => {
    const { model } = await getModelImpl(fakeCtx(), { owner: "stability-ai", name: "sdxl" });
    expect(model.owner).toBe("stability-ai");
    expect(model.name).toBe("sdxl");
  });

  it.skipIf(!process.env.RUN_LIVE_BILLABLE)(
    "runs a small prediction to completion",
    async () => {
      const version = process.env.REPLICATE_TEST_VERSION;
      if (!version) throw new Error("Set REPLICATE_TEST_VERSION for the billable prediction test.");
      const { prediction } = await createPredictionImpl(fakeCtx(), {
        version,
        input: { prompt: "a red square" },
      });
      const done = await awaitPredictionImpl(fakeCtx(), { predictionId: prediction.predictionId });
      expect(done.prediction.status).toBe("succeeded");
    },
    120_000,
  );
});
