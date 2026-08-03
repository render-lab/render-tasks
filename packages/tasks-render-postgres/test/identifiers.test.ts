import { describe, expect, it } from "vitest";
import { quoteIdent, vectorLiteral } from "../src/identifiers.js";

describe("quoteIdent", () => {
  it("quotes valid identifiers", () => {
    expect(quoteIdent("documents")).toBe('"documents"');
    expect(quoteIdent("my_table2")).toBe('"my_table2"');
    expect(quoteIdent("_x")).toBe('"_x"');
    expect(quoteIdent("a".repeat(63))).toBe(`"${"a".repeat(63)}"`);
  });
  it.each(["1abc", "a-b", "a.b", 'a"b', "a b", "a".repeat(64), ""])(
    "rejects %j",
    (bad) => {
      expect(() => quoteIdent(bad)).toThrow(/identifier/i);
    },
  );
});

describe("vectorLiteral", () => {
  it("formats a finite vector", () => {
    expect(vectorLiteral([0.1, -2, 3])).toBe("[0.1,-2,3]");
  });
  it.each([[[]], [[NaN]], [[Infinity]], [[1, -Infinity]]])(
    "rejects %j",
    (bad) => {
      expect(() => vectorLiteral(bad as number[])).toThrow(/embedding/i);
    },
  );
});
