// @render-lab/tasks-notion — durable Notion tasks.
//
// Importing this module registers notion.queryDatabase, notion.upsertPage,
// notion.appendBlock, and notion.pageToMarkdown with the Workflows TaskRegistry
// as a side effect.

export * from "./types.js";
export {
  simplifyProperty,
  simplifyPage,
  buildProperty,
  buildProperties,
  notionPort,
  defaultDeps,
  type NotionPort,
  type NotionDeps,
  type RawPage,
  type RawProperty,
  type RawBlock,
} from "./client.js";
export {
  markdownToBlocks,
  blocksToMarkdown,
  richTextToPlain,
  type NotionBlock,
} from "./markdown.js";
export { NOTION_RETRY } from "./retry.js";
export { queryDatabase, queryDatabaseImpl } from "./queryDatabase.js";
export { upsertPage, upsertPageImpl } from "./upsertPage.js";
export { appendBlock, appendBlockImpl } from "./appendBlock.js";
export { pageToMarkdown, pageToMarkdownImpl } from "./pageToMarkdown.js";
