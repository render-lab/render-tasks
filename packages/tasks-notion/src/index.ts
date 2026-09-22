// @render-lab/tasks-notion — durable Notion tasks.
//
// Importing this module registers notion.queryDatabase, notion.upsertPage,
// notion.appendBlock, notion.pageToMarkdown, notion.getPage, notion.search,
// notion.updateProperties, notion.createDatabase, notion.archivePage,
// notion.listUsers, notion.queryDataSource, notion.createComment,
// notion.listComments, and notion.listBlocks with the Workflows TaskRegistry
// as a side effect.

export * from "./types.js";
export {
  simplifyProperty,
  simplifyPage,
  simplifySearchResult,
  simplifyDatabase,
  simplifyUser,
  simplifyComment,
  simplifyBlock,
  buildProperty,
  buildProperties,
  notionPort,
  defaultDeps,
  type NotionPort,
  type NotionDeps,
  type RawPage,
  type RawProperty,
  type RawBlock,
  type RawSearchResult,
  type RawDatabase,
  type RawUser,
  type RawQueryPageResult,
  type RawComment,
  type RawListCommentsResult,
  type RawListBlocksResult,
} from "./client.js";
export {
  markdownToBlocks,
  blocksToMarkdown,
  inlineToRichText,
  richTextToMarkdown,
  richTextToPlain,
  mapCodeLanguage,
  chunkBlocks,
  MAX_BLOCKS_PER_REQUEST,
  MAX_RICH_TEXT_LENGTH,
  type NotionBlock,
  type NotionRichText,
} from "./markdown.js";
export { NOTION_RETRY, NOTION_NO_RETRY } from "./retry.js";
export { queryDatabase, queryDatabaseImpl } from "./queryDatabase.js";
export { queryDataSource, queryDataSourceImpl } from "./queryDataSource.js";
export { upsertPage, upsertPageImpl } from "./upsertPage.js";
export { upsertByProperty, upsertByPropertyImpl } from "./upsertByProperty.js";
export { appendBlock, appendBlockImpl } from "./appendBlock.js";
export { pageToMarkdown, pageToMarkdownImpl } from "./pageToMarkdown.js";
export { getPage, getPageImpl } from "./getPage.js";
export { search, searchImpl } from "./search.js";
export { updateProperties, updatePropertiesImpl } from "./updateProperties.js";
export { createDatabase, createDatabaseImpl } from "./createDatabase.js";
export { archivePage, archivePageImpl } from "./archivePage.js";
export { listUsers, listUsersImpl } from "./listUsers.js";
export { createComment, createCommentImpl } from "./createComment.js";
export { listComments, listCommentsImpl } from "./listComments.js";
export { listBlocks, listBlocksImpl } from "./listBlocks.js";
