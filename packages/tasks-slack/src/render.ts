import type { PostMessageInput, SlackBlock } from "./types.js";

export function renderBlocks(input: PostMessageInput): SlackBlock[] | undefined {
  if (input.blocks !== undefined) return input.blocks;

  const blocks: SlackBlock[] = [];
  if (input.title) {
    blocks.push({
      type: "header",
      text: { type: "plain_text", text: input.title },
    });
  }

  if (input.context && input.context.length > 0) {
    blocks.push({
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: input.context.map(formatContextItem).join("  |  "),
        },
      ],
    });
  }

  if (blocks.length > 0 && input.markdown) {
    blocks.push({ type: "divider" });
  }

  if (input.markdown) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: toSlackMrkdwn(input.markdown) },
    });
  }

  return blocks.length > 0 ? blocks : undefined;
}

function formatContextItem(item: string): string {
  const separator = item.indexOf(":");
  if (separator <= 0) return item;
  const key = item.slice(0, separator).trim();
  const value = item.slice(separator + 1).trim();
  return `*${key}:* ${value}`;
}

function toSlackMrkdwn(text: string): string {
  return text.replace(/\*\*([^*\n][^*\n]*(?:\n[^*\n]+)?)\*\*/g, "*$1*");
}
