import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { PG_RETRY } from "./retry.js";
import type { TransactionInput, TransactionResult } from "./types.js";

/**
 * Raw implementation of postgres.transaction — run statements atomically.
 *
 * All statements run inside one BEGIN/COMMIT; any error rolls the whole batch
 * back. One durable attempt = one transaction, so a retry re-runs the batch
 * cleanly rather than leaving a half-applied write.
 */
export async function transactionImpl(
  ctx: TaskContext,
  input: TransactionInput,
  deps: PostgresDeps = defaultDeps,
): Promise<TransactionResult> {
  const { rowCounts } = await deps.db.batch(input.statements);
  return { rowCounts };
}

/** Run a set of statements atomically. */
export const transaction = task(
  { name: "postgres.transaction", retry: PG_RETRY },
  transactionImpl,
);
