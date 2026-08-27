import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { PG_RETRY } from "./retry.js";
import type { QueryInput, QueryResult } from "./types.js";

/** Raw implementation of postgres.query — a parameterized read. */
export async function queryImpl(
  ctx: TaskContext,
  input: QueryInput,
  deps: PostgresDeps = defaultDeps,
): Promise<QueryResult> {
  const { rows, rowCount } = await deps.db.query(input.sql, input.params);
  return { rows, rowCount };
}

/** Run a parameterized SELECT and return the rows. */
export const query = task({ name: "postgres.query", retry: PG_RETRY }, queryImpl);
