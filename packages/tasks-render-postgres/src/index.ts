// @render-lab/tasks-render-postgres — durable Render Postgres tasks (first-party, ADR-0015).
//
// Importing this module registers postgres.query, postgres.execute,
// postgres.upsert, postgres.transaction, postgres.migrate, postgres.setupVectorStore,
// postgres.upsertVectors, postgres.searchVectors, and postgres.deleteVectors with the
// Workflows TaskRegistry as a side effect.

export * from "./types.js";
export { pgPort, sslOptions, defaultDeps, type PostgresPort, type PostgresDeps } from "./client.js";
export { PG_RETRY } from "./retry.js";
export { query, queryImpl } from "./query.js";
export { execute, executeImpl } from "./execute.js";
export { upsert, upsertImpl } from "./upsert.js";
export { transaction, transactionImpl } from "./transaction.js";
export { migrate, migrateImpl } from "./migrate.js";
export { quoteIdent, vectorLiteral } from "./identifiers.js";
export { setupVectorStore, setupVectorStoreImpl } from "./setupVectorStore.js";
export { upsertVectors, upsertVectorsImpl } from "./upsertVectors.js";
export { searchVectors, searchVectorsImpl } from "./searchVectors.js";
export { deleteVectors, deleteVectorsImpl } from "./deleteVectors.js";
