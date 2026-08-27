import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { openThreadImpl, awaitReactionImpl } from "@render-lab/tasks-slack";

// Tier 2 live integration test. Opt-in only: skipped unless RUN_LIVE=1 (set by
// the root `pnpm test:live`). Needs a real SLACK_BOT_TOKEN and SLACK_CHANNEL,
// and a human to react within the window — it never gates `pnpm -r test`.
const live = describe.skipIf(!process.env.RUN_LIVE);

live("approval-gate (live)", () => {
  it(
    "posts to a real channel and polls for a :white_check_mark: reaction",
    async () => {
      const channel = process.env.SLACK_CHANNEL;
      if (!channel) {
        throw new Error(
          "Set SLACK_CHANNEL (and SLACK_BOT_TOKEN) to run the live approval test.",
        );
      }

      const thread = await openThreadImpl(fakeCtx(), {
        channel,
        text: "Live approval test — react with :white_check_mark: within 60s to pass.",
      });
      expect(thread.ts).toBeTruthy();

      // Bounded poll mirroring the durable AWAIT_RETRY loop: the real
      // awaitReaction throws until the emoji is present, so we retry until a
      // human reacts or the window closes.
      const deadline = Date.now() + 60_000;
      let reaction: Awaited<ReturnType<typeof awaitReactionImpl>> | undefined;
      while (Date.now() < deadline) {
        try {
          reaction = await awaitReactionImpl(fakeCtx(), {
            channel: thread.channel,
            ts: thread.ts,
            emoji: "white_check_mark",
          });
          break;
        } catch {
          await new Promise((r) => setTimeout(r, 3_000));
        }
      }

      expect(reaction?.users.length ?? 0).toBeGreaterThan(0);
    },
    90_000,
  );
});
