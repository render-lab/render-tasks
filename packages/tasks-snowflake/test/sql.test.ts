import { describe, expect, it } from "vitest";
import { buildInsertRows, buildMultiStatement, quoteIdentifier } from "../src/sql.js";

describe("quoteIdentifier", () => {
  it("double-quotes and escapes embedded quotes", () => {
    expect(quoteIdentifier("TICKET_ID")).toBe('"TICKET_ID"');
    expect(quoteIdentifier('we"ird')).toBe('"we""ird"');
  });

  it("rejects empty identifiers and NUL bytes", () => {
    expect(() => quoteIdentifier("")).toThrow("must not be empty");
    expect(() => quoteIdentifier("a\u0000b")).toThrow("NUL byte");
  });
});

describe("buildInsertRows", () => {
  it("quotes identifiers and converts every binding to a string", () => {
    const result = buildInsertRows({
      table: "SUPPORT_TICKETS",
      columns: ["TICKET_ID", "URGENT", "SCORE"],
      rows: [[42, true, "9007199254740993"]],
      requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    expect(result.statement).toBe(
      'INSERT INTO "SUPPORT_TICKETS" ("TICKET_ID", "URGENT", "SCORE") VALUES (?, ?, ?)',
    );
    expect(result.bindings).toEqual([
      { type: "FIXED", value: "42" },
      { type: "BOOLEAN", value: "true" },
      { type: "TEXT", value: "9007199254740993" },
    ]);
  });

  it("emits one placeholder group per row and preserves order and nulls", () => {
    const result = buildInsertRows({
      table: "T",
      columns: ["A", "B"],
      rows: [
        ["x", null],
        [1.5, false],
      ],
      requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    expect(result.statement).toBe('INSERT INTO "T" ("A", "B") VALUES (?, ?), (?, ?)');
    expect(result.bindings).toEqual([
      { type: "TEXT", value: "x" },
      { type: "TEXT", value: null },
      { type: "REAL", value: "1.5" },
      { type: "BOOLEAN", value: "false" },
    ]);
  });

  it("rejects rows whose width does not match columns", () => {
    expect(() =>
      buildInsertRows({
        table: "T",
        columns: ["A", "B"],
        rows: [["one"]],
        requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
    ).toThrow("row 0 has 1 value; expected 2");
  });
});

describe("buildMultiStatement", () => {
  it("trims and joins statements and counts them", () => {
    expect(buildMultiStatement(["  select 1 ", "select 2"])).toEqual({
      statement: "select 1;\nselect 2",
      statementCount: 2,
    });
  });

  it("rejects an empty list and blank statements", () => {
    expect(() => buildMultiStatement([])).toThrow("at least one statement");
    expect(() => buildMultiStatement(["select 1", "   "])).toThrow("statement 1 is empty");
  });
});
