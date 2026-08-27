import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { PG_RETRY } from "./retry.js";
import type { ExecuteInput, ExecuteResult } from "./types.js";

/** Raw implementation of postgres.execute — a parameterized write (INSERT/UPDATE/DELETE/DDL). */
export async function executeImpl(
  ctx: TaskContext,
  input: ExecuteInput,
  deps: PostgresDeps = defaultDeps,
): Promise<ExecuteResult> {
  const { rowCount } = await deps.db.query(input.sql, input.params);
  return { rowCount };
}

/** Run a parameterized write and return the affected row count. */
export const execute = task({ name: "postgres.execute", retry: PG_RETRY }, executeImpl);
