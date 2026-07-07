import { describe, expect, it } from "vitest";
import { extractJson } from "../src/json.js";

describe("extractJson", () => {
  it("parses plain JSON", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });

  it("strips ```json code fences", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("extracts an object embedded in prose", () => {
    expect(extractJson('Sure — here it is: {"a":1} (done)')).toEqual({ a: 1 });
  });

  it("returns null when nothing parses", () => {
    expect(extractJson("I cannot answer that.")).toBeNull();
  });
});
