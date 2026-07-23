// @render-lab/tasks-render-postgres — durable Render Postgres tasks (first-party, ADR-0015).
//
// Importing this module registers postgres.query, postgres.execute,
// postgres.upsert, postgres.transaction, and postgres.migrate with the Workflows
// TaskRegistry as a side effect.

export * from "./types.js";
export { pgPort, sslOptions, defaultDeps, type PostgresPort, type PostgresDeps } from "./client.js";
export { PG_RETRY } from "./retry.js";
export { query, queryImpl } from "./query.js";
export { execute, executeImpl } from "./execute.js";
export { upsert, upsertImpl } from "./upsert.js";
export { transaction, transactionImpl } from "./transaction.js";
export { migrate, migrateImpl } from "./migrate.js";
