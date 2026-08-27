import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { search, type GmailMessage } from "@render-lab/tasks-gmail";
import { summarize } from "@render-lab/tasks-llm";
import { upload } from "@render-lab/tasks-gdrive";
import { createEvent, suggestTime } from "@render-lab/tasks-gcal";
import { loadConfig, type MeetingInput } from "./config.js";

export interface MeetingRunResult {
  /** Gmail messages pulled into the brief. */
  threads: number;
  /** Drive file id of the uploaded prep brief. */
  briefFileId: string;
  /** Web URL of the uploaded prep brief. */
  briefLink: string;
  /** Calendar event id that was created. */
  eventId: string;
  /**
   * Whether an external alert was sent. This demo only files the brief + event,
   * so it is always false — the field mirrors the other examples' shape.
   */
  alerted: boolean;
}

/**
 * Flatten a set of Gmail messages into the source text handed to llm.summarize.
 * Pure + exported so the composition test can exercise it without a network.
 */
export function briefSourceText(messages: GmailMessage[]): string {
  if (messages.length === 0) return "No recent messages matched the query.";
  return messages
    .map((m) => `From: ${m.from}\nSubject: ${m.subject}\nDate: ${m.date}\n${m.snippet}`)
    .join("\n\n---\n\n");
}

/**
 * Build the calendar event description: the brief followed by a link to the
 * uploaded Drive file. Pure + exported so the composition test can assert the
 * Drive link is threaded into the event without reaching a real calendar.
 */
export function eventDescription(brief: string, briefLink: string): string {
  return `${brief}\n\nFull brief: ${briefLink}`;
}

/**
 * meetingPrep.run — the demo workflow. A handful of `await`s composing four task
 * packages: search Gmail for the relevant threads, summarize them into a prep
 * brief with tasks-llm (reused verbatim), upload the brief to Drive, then create
 * a calendar event whose description links the brief. Every `await` on a package
 * task is a durable chained run with that package's retry policy, visible in the
 * dashboard.
 */
export const run = task(
  { name: "meetingPrep.run" },
  async function run(ctx: TaskContext, input: MeetingInput = {}): Promise<MeetingRunResult> {
    const cfg = loadConfig(input);

    // 1) Chained run: pull the relevant Gmail threads.
    const messages = await ctx.run(search, { query: cfg.query, limit: cfg.maxThreads });

    // 2) Summarize the threads into a one-paragraph prep brief. tasks-llm is
    //    reused unchanged — no LLM glue lives here.
    const { summary: brief } = await ctx.run(summarize, {
      text: briefSourceText(messages),
      instructions:
        "Write a one-paragraph meeting prep brief from these email threads. " +
        "Cover the context, the open questions, and what to prepare.",
      maxWords: cfg.maxWords,
      model: cfg.model,
    });

    // 3) Upload the brief to Drive and get a shareable link.
    const { fileId, webViewLink } = await ctx.run(upload, {
      name: cfg.briefName,
      content: brief,
      mimeType: "text/plain",
    });

    // 4) Resolve the meeting slot (explicit times, or ask gcal for the next free
    //    slot), then create the event with the brief + Drive link in the body.
    let start = cfg.start;
    let end = cfg.end;
    if (!start || !end) {
      const slot = await ctx.run(suggestTime, {
        calendarId: cfg.calendarId,
        durationMinutes: cfg.durationMinutes,
      });
      start = slot.start;
      end = slot.end;
    }

    const event = await ctx.run(createEvent, {
      calendarId: cfg.calendarId,
      summary: cfg.summary,
      start,
      end,
      description: eventDescription(brief, webViewLink),
      attendees: cfg.attendees,
    });

    return {
      threads: messages.length,
      briefFileId: fileId,
      briefLink: webViewLink,
      eventId: event.id,
      alerted: false,
    };
  },
);
