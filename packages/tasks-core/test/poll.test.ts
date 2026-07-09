import { describe, expect, it, vi } from "vitest";
import { pollUntil, pollGate, awaitRetry } from "../src/poll.js";

describe("pollUntil", () => {
  it("returns the value when the check resolves truthy", async () => {
    const res = await pollUntil(async () => ({ userId: "u1" }), "not yet");
    expect(res).toEqual({ userId: "u1" });
  });

  it("throws the given message when the check resolves null (re-poll)", async () => {
    await expect(pollUntil(async () => null, "no click yet")).rejects.toThrow(
      "no click yet",
    );
  });

  it("throws on undefined and on false", async () => {
    await expect(pollUntil(async () => undefined, "wait")).rejects.toThrow("wait");
    await expect(pollUntil(async () => false, "wait")).rejects.toThrow("wait");
  });
});

describe("pollGate", () => {
  const gate = (state: "wait" | "fail" | "done", onDone = vi.fn(async () => "merged")) =>
    pollGate({
      state: async () => state,
      onDone,
      waitMessage: "checks pending",
      failMessage: "checks failing",
    });

  it("throws the wait message and does not run onDone while pending", async () => {
    const onDone = vi.fn(async () => "merged");
    await expect(gate("wait", onDone)).rejects.toThrow(/pending/i);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("throws the fail message so a human is alerted (no side effect)", async () => {
    const onDone = vi.fn(async () => "merged");
    await expect(gate("fail", onDone)).rejects.toThrow(/failing/i);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("runs onDone and returns its result when done", async () => {
    const onDone = vi.fn(async () => "merged");
    await expect(gate("done", onDone)).resolves.toBe("merged");
    expect(onDone).toHaveBeenCalledOnce();
  });
});

describe("awaitRetry", () => {
  it("derives a fixed-interval policy from cadence", () => {
    expect(awaitRetry({ everyMs: 10_000, forMs: 60 * 60 * 1000 })).toEqual({
      maxRetries: 360,
      waitDurationMs: 10_000,
      backoffScaling: 1,
    });
  });

  it("rounds the attempt count up so the full window is covered", () => {
    expect(awaitRetry({ everyMs: 15_000, forMs: 70_000 }).maxRetries).toBe(5);
  });
});
