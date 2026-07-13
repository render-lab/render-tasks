import { describe, expect, it } from "vitest";
import {
  MAX_INLINE_MEDIA_BYTES,
  assertInlineByteCount,
  assertMediaDestination,
  assertMediaSource,
} from "../src/index.js";

describe("media contract validation", () => {
  it("accepts URL sources and bounded data URIs", () => {
    expect(() => assertMediaSource({ kind: "url", url: "https://example.com/a.mp3" }))
      .not.toThrow();
    expect(() =>
      assertMediaSource({
        kind: "dataUri",
        dataUri: "data:audio/wav;base64,AA==",
        contentType: "audio/wav",
        byteCount: 1,
      }),
    ).not.toThrow();
  });

  it("rejects inline media above the hard limit", () => {
    expect(() => assertInlineByteCount(MAX_INLINE_MEDIA_BYTES + 1))
      .toThrow(/signed PUT destination/);
  });

  it("rejects non-HTTPS URLs and invalid destination limits", () => {
    expect(() => assertMediaSource({ kind: "url", url: "file:///tmp/a" }))
      .toThrow(/HTTPS/);
    expect(() =>
      assertMediaDestination({
        kind: "signedPut",
        reference: "audio/example.wav",
        url: "https://upload.example.com/a",
        maxBytes: 0,
      }),
    ).toThrow(/positive/);
  });
});
