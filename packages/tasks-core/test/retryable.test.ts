import { describe, expect, it } from "vitest";
import { isRetryable } from "../src/retryable.js";

describe("isRetryable", () => {
  it("retries rate limits and server errors", () => {
    expect(isRetryable(429)).toBe(true);
    expect(isRetryable(500)).toBe(true);
    expect(isRetryable(503)).toBe(true);
  });

  it("does not retry success or client errors (other than 429)", () => {
    expect(isRetryable(200)).toBe(false);
    expect(isRetryable(400)).toBe(false);
    expect(isRetryable(404)).toBe(false);
  });
});
