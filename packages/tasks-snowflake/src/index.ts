// @render-lab/tasks-snowflake — durable Snowflake SQL API v2 tasks.
//
// Importing this module registers the snowflake.* tasks (query, execute,
// insertRows, executeMany, submitStatement, getStatementStatus, awaitStatement,
// getStatementResults, cancelStatement) with the Workflows TaskRegistry as a
// side effect. Snowflake SQL work is connection-oriented in the official Node
// driver; this pack instead calls the SQL API v2 over direct HTTP so every
// asynchronous stage (submit -> status -> results -> cancel) is an observable,
// durably-retried task. There is no webhook subpath — asynchronous statements
// are driven by explicit polling (awaitStatement), not inbound callbacks.

export * from "./types.js";
export {
  snowflakeFetchPort,
  defaultDeps,
  type SnowflakePort,
  type SnowflakeDeps,
  type SnowflakeHttpPortOptions,
  type FetchLike,
} from "./client.js";
export {
  quoteIdentifier,
  buildInsertRows,
  buildMultiStatement,
  affectedRowsFrom,
} from "./sql.js";
export { SNOWFLAKE_REQUEST_RETRY, SNOWFLAKE_AWAIT_RETRY } from "./retry.js";
export { query, queryImpl } from "./query.js";
export { execute, executeImpl } from "./execute.js";
export { insertRows, insertRowsImpl } from "./insertRows.js";
export { executeMany, executeManyImpl } from "./executeMany.js";
export { submitStatement, submitStatementImpl } from "./submitStatement.js";
export { getStatementStatus, getStatementStatusImpl } from "./getStatementStatus.js";
export { awaitStatement, awaitStatementImpl } from "./awaitStatement.js";
export { getStatementResults, getStatementResultsImpl } from "./getStatementResults.js";
export { cancelStatement, cancelStatementImpl } from "./cancelStatement.js";
