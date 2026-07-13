// Safe SQL builders for the multi-row INSERT and multi-statement tasks.
//
// These never interpolate caller data into SQL text. Every value becomes a
// positional bind ("?") mapped to a JSON-serializable SnowflakeBinding, so a
// string like "9007199254740993" survives verbatim without a lossy numeric
// round trip. Only identifiers (table and column names) are inlined, and only
// after being double-quoted, which is why quoteIdentifier is strict.

import type { InsertRowsInput, SnowflakeBinding } from "./types.js";

/**
 * Double-quote a Snowflake identifier, escaping embedded quotes as "".
 * Rejects empty strings and NUL bytes so a malformed table/column name fails
 * as a clear caller error rather than producing injectable SQL.
 */
export function quoteIdentifier(value: string): string {
  if (value.length === 0) {
    throw new Error("Snowflake identifier must not be empty.");
  }
  if (/\u0000/.test(value)) {
    throw new Error("Snowflake identifier must not contain a NUL byte.");
  }
  return `"${value.replace(/"/g, '""')}"`;
}

/** Map one JS scalar to its positional SnowflakeBinding, preserving strings verbatim. */
function toBinding(value: string | number | boolean | null): SnowflakeBinding {
  if (value === null) {
    return { type: "TEXT", value: null };
  }
  if (typeof value === "boolean") {
    return { type: "BOOLEAN", value: value ? "true" : "false" };
  }
  if (typeof value === "number") {
    // Stringify without parsing back so a wide integer stays exact. Integers
    // map to FIXED, everything else to REAL.
    if (!Number.isFinite(value)) {
      throw new Error(`Snowflake binding cannot be a non-finite number: ${value}.`);
    }
    return { type: Number.isInteger(value) ? "FIXED" : "REAL", value: String(value) };
  }
  return { type: "TEXT", value };
}

/**
 * Build a parameterized multi-row INSERT: one quoted column list, one "(?, ...)"
 * placeholder group per row, and a flat positional bindings array. Every row
 * must have exactly one value per column.
 */
export function buildInsertRows(input: InsertRowsInput): {
  statement: string;
  bindings: SnowflakeBinding[];
} {
  if (input.columns.length === 0) {
    throw new Error("buildInsertRows requires at least one column.");
  }
  if (input.rows.length === 0) {
    throw new Error("buildInsertRows requires at least one row.");
  }
  const table = quoteIdentifier(input.table);
  const columnList = input.columns.map(quoteIdentifier).join(", ");
  const placeholder = `(${input.columns.map(() => "?").join(", ")})`;
  const bindings: SnowflakeBinding[] = [];
  input.rows.forEach((row, index) => {
    if (row.length !== input.columns.length) {
      throw new Error(
        `row ${index} has ${row.length} value${row.length === 1 ? "" : "s"}; expected ${
          input.columns.length
        }`,
      );
    }
    for (const cell of row) {
      bindings.push(toBinding(cell));
    }
  });
  const valueGroups = input.rows.map(() => placeholder).join(", ");
  const statement = `INSERT INTO ${table} (${columnList}) VALUES ${valueGroups}`;
  return { statement, bindings };
}

/**
 * Join trimmed statements with ";\n" for a single multi-statement submission.
 * Rejects an empty list and any blank statement.
 */
export function buildMultiStatement(statements: string[]): {
  statement: string;
  statementCount: number;
} {
  if (statements.length === 0) {
    throw new Error("buildMultiStatement requires at least one statement.");
  }
  const trimmed = statements.map((statement, index) => {
    const value = statement.trim();
    if (value.length === 0) {
      throw new Error(`statement ${index} is empty.`);
    }
    return value;
  });
  return { statement: trimmed.join(";\n"), statementCount: trimmed.length };
}

/**
 * Derive an affected-row count from a DML statement's result rows. Snowflake's
 * SQL API returns DML counts (e.g. "number of rows inserted") as integer-valued
 * string cells in the first row; sum every integer cell so a MERGE that reports
 * several counts is aggregated. Returns null when no integer count is present.
 * Never parses non-integer cells, so it cannot corrupt a wide numeric value.
 */
export function affectedRowsFrom(rows: (string | null)[][]): number | null {
  const first = rows[0];
  if (!first) return null;
  let sum = 0;
  let found = false;
  for (const cell of first) {
    if (cell !== null && /^-?\d+$/.test(cell)) {
      sum += Number(cell);
      found = true;
    }
  }
  return found ? sum : null;
}
