import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { listVoicesImpl } from "../src/listVoices.js";
import { createSpeechImpl } from "../src/createSpeech.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real ELEVENLABS_API_KEY are set.
// The listVoices read is nonbillable and runs whenever RUN_LIVE=1. Billable
// generation (createSpeech) additionally requires RUN_LIVE_BILLABLE=1.
describe.skipIf(!process.env.RUN_LIVE)("elevenlabs live", () => {
  it("lists voices through the default port", async () => {
    const result = await listVoicesImpl(fakeCtx(), {});
    expect(Array.isArray(result.voices)).toBe(true);
  });

  it.skipIf(!process.env.RUN_LIVE_BILLABLE)(
    "synthesizes a short narration as bounded inline media",
    async () => {
      const voices = await listVoicesImpl(fakeCtx(), {});
      const voiceId = voices.voices[0]?.voiceId;
      expect(voiceId, "account has at least one voice").toBeTruthy();
      const result = await createSpeechImpl(fakeCtx(), {
        text: "Hello from a Render workflow.",
        voiceId: voiceId as string,
        maxInlineBytes: 1_048_576,
      });
      expect(result.media.kind).toBe("base64");
      expect(result.media.metadata.truncated).toBe(false);
    },
  );
});
