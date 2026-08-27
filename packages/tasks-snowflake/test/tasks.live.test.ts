import { fakeCtx } from "@render-lab/test-utils";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { queryImpl } from "../src/query.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and real Snowflake credentials
// (SNOWFLAKE_ACCOUNT_URL, SNOWFLAKE_TOKEN, optionally SNOWFLAKE_TOKEN_TYPE and a
// warehouse) are set. Read-only by design: it never runs DDL or DML.
describe.skipIf(!process.env.RUN_LIVE)("snowflake live", () => {
  it("returns wide numeric and timestamp cells as strings, never parsed", async () => {
    const result = await queryImpl(fakeCtx(), {
      statement:
        "select 9007199254740993::number(38,0), 123.4500::number(10,4), current_timestamp()",
      requestId: randomUUID(),
    });

    expect(result.status).toBe("succeeded");
    expect(result.rows.length).toBeGreaterThan(0);
    for (const row of result.rows) {
      for (const cell of row) {
        expect(cell === null || typeof cell === "string").toBe(true);
      }
    }
    // The wide integer must survive verbatim, not as a lossy JS number.
    expect(result.rows[0]?.[0]).toBe("9007199254740993");
  });
});
