import { describe, expect, it } from "vitest";
import { boundedBinary, boundedText, validateByteLimit } from "../src/bounded.js";

describe("bounded outputs", () => {
  it("truncates text on a UTF-8 boundary", () => {
    const result = boundedText("a😀b", 5);
    expect(result).toEqual({
      text: "a😀",
      byteCount: 6,
      returnedBytes: 5,
      maxBytes: 5,
      truncated: true,
    });
  });

  it("rejects oversized binary output with corrective guidance", () => {
    expect(() =>
      boundedBinary(new Uint8Array(9), "image/png", 8),
    ).toThrow(/9 bytes.*maxBytes.*8/);
  });

  it("rejects invalid or excessive limits", () => {
    expect(() => validateByteLimit(0, 1024)).toThrow(/between 1 and 1024/);
    expect(() => validateByteLimit(2048, 1024)).toThrow(/between 1 and 1024/);
  });
});
