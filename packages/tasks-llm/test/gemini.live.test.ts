import { describe, expect, it } from "vitest";
import { chat, structured } from "../src/chat.js";

/**
 * Live checks against Gemini's OpenAI-compatible endpoint.
 *
 * Skipped unless RUN_LIVE=1 and GEMINI_API_KEY is set. These exist because every
 * Gemini-specific bug so far has been invisible to a mocked test: the endpoint
 * accepts the request, returns 200, and differs in what it puts in the response.
 */
const live = process.env.RUN_LIVE && process.env.GEMINI_API_KEY;

// Not asserted here: that a small maxTokens yields empty text. The stop reason
// alternates between "length" and "end" run to run at 32 tokens, so pinning it
// produced a test that failed about a third of the time. The behaviour is real
// and documented in the README; it is just not a reproducible invariant, and a
// live test that cries wolf is worse than none.
describe.skipIf(!live)("gemini live", () => {
  const model = "google/gemini-3.7-flash";

  it("returns a forced tool call", async () => {
    // The regression this pins: streaming, Gemini emits the tool-call delta but
    // reports finish_reason "stop" instead of "tool_calls", and the SDK's stream
    // aggregator then drops the accumulated call. Every extractStrict call failed
    // with "model returned no tool call". structured() blocks for this reason.
    const res = await structured({
      model,
      messages: [{ role: "user", content: "Classify: 'Can you sponsor our hackathon?'" }],
      schema: {
        type: "object",
        properties: {
          category: { type: "string", enum: ["sponsorship", "hackathon", "not_relevant"] },
        },
        required: ["category"],
      },
      toolName: "classify",
      maxTokens: 1024,
    });
    expect(res.data).toHaveProperty("category");
    expect(res.provider).toBe("google");
  }, 60_000);

  it("reports usage, which needs stream_options on the streaming path", async () => {
    const res = await chat({
      model,
      messages: [{ role: "user", content: "Say pong." }],
      maxTokens: 512,
    });
    expect(res.usage?.inputTokens).toBeGreaterThan(0);
    expect(res.usage?.outputTokens).toBeGreaterThan(0);
  }, 60_000);

  it("counts thinking tokens, which dwarf the visible text", async () => {
    // Gemini 3.x reports completion_tokens as visible text only while billing the
    // reasoning. A short answer costing many output tokens is the expected shape.
    const res = await chat({
      model,
      messages: [{ role: "user", content: "In one sentence: why is a draft safer than a sent email?" }],
      maxTokens: 1024,
    });
    expect(res.usage?.outputTokens ?? 0).toBeGreaterThan(res.text.length / 4);
  }, 60_000);

});
