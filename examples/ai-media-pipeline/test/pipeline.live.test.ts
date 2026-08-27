import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { runAiMediaPipelineImpl } from "../src/pipeline.js";

// Opt-in only: this hits Replicate, Cloudinary, and ElevenLabs with real
// credentials and BILLS against them (a prediction, two stored Cloudinary
// assets, and generated speech). It never runs without BOTH RUN_LIVE=1 and
// RUN_LIVE_BILLABLE=1 plus the full env contract in .env.example.
const LIVE =
  process.env.RUN_LIVE === "1" && process.env.RUN_LIVE_BILLABLE === "1";

describe.skipIf(!LIVE)("ai-media-pipeline live", () => {
  it(
    "runs the full generate-and-persist pipeline end to end",
    async () => {
      const result = await runAiMediaPipelineImpl(fakeCtx(), {
        prompt: "A lunar greenhouse at dawn, cinematic lighting",
        narration: "A greenhouse on the Moon.",
      });
      expect(result.predictionId).toBeTruthy();
      expect(result.cloudinaryAsset.secureUrl).toContain("cloudinary.com");
      expect(result.narration.secureUrl).toContain("cloudinary.com");
    },
    600_000,
  );
});
