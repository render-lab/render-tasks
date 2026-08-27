import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { searchImpl, type GmailMessage } from "@render-lab/tasks-gmail";
import { summarizeImpl } from "@render-lab/tasks-llm";
import type { ChatRequest, ChatResult } from "@render-lab/tasks-llm";
import { uploadImpl } from "@render-lab/tasks-gdrive";
import { createEventImpl, type CalEvent } from "@render-lab/tasks-gcal";
import { briefSourceText, eventDescription } from "../src/pipeline.js";

// Tier 1: composition test. Wires the package *impls* together with fakes
// injected at each vendor boundary — no network, no secrets. Proves the data
// flows Gmail threads -> llm brief -> Drive upload -> calendar event whose
// description carries the Drive link.

const chatReturning =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

const messages: GmailMessage[] = [
  {
    id: "m1",
    threadId: "t1",
    from: "alice@acme.com",
    subject: "Q3 roadmap sync",
    snippet: "Can we align on the launch date before the sync?",
    date: "2026-07-07T09:00:00Z",
  },
  {
    id: "m2",
    threadId: "t1",
    from: "bob@acme.com",
    subject: "Re: Q3 roadmap sync",
    snippet: "I have concerns about the staffing plan.",
    date: "2026-07-07T10:30:00Z",
  },
];

describe("meeting-prep composition", () => {
  it("summarizes threads, uploads the brief, and links it in the created event", async () => {
    // 1) Search Gmail from a fake port; query/limit must reach the port.
    const gmailSearch = vi.fn(async () => messages);
    const found = await searchImpl(
      fakeCtx(),
      { query: "subject:roadmap newer_than:7d", limit: 10 },
      { gmail: { search: gmailSearch } } as any,
    );
    expect(gmailSearch).toHaveBeenCalledTimes(1);
    expect(gmailSearch.mock.calls[0]).toEqual(["subject:roadmap newer_than:7d", 10]);
    expect(found).toHaveLength(2);

    // 2) Summarize the threads into a brief with a fake LLM chat. The source text
    //    handed to the model is built from the found messages.
    const briefText = "Prep for the Q3 roadmap sync: align on launch date and staffing.";
    const { summary: brief } = await summarizeImpl(
      fakeCtx(),
      { text: briefSourceText(found), maxWords: 150 },
      { chat: chatReturning(briefText) },
    );
    expect(brief).toBe(briefText);

    // 3) Upload the brief to a fake Drive port; the brief content must reach the
    //    upload call, and the port returns a shareable link.
    const link = "https://drive.google.com/file/d/FILE1/view";
    const driveUpload = vi.fn(async () => ({ id: "FILE1", webViewLink: link }));
    const { fileId, webViewLink } = await uploadImpl(
      fakeCtx(),
      { name: "meeting-prep-brief.txt", content: brief, mimeType: "text/plain" },
      { drive: { upload: driveUpload } } as any,
    );
    expect(driveUpload).toHaveBeenCalledTimes(1);
    expect(driveUpload.mock.calls[0]![1]).toBe(brief); // content arg is the brief
    expect(fileId).toBe("FILE1");
    expect(webViewLink).toBe(link);

    // 4) Create a calendar event with a fake Gcal port. The event description is
    //    the brief + the Drive link, so the link must reach the calendar call.
    const createEvent = vi.fn(
      async (_calendarId: string, ev: any): Promise<CalEvent> => ({
        id: "evt_1",
        summary: ev.summary,
        start: ev.start,
        end: ev.end,
        htmlLink: "https://calendar.google.com/event?eid=evt_1",
        attendees: ev.attendees ?? [],
      }),
    );
    const event = await createEventImpl(
      fakeCtx(),
      {
        calendarId: "primary",
        summary: "Meeting prep",
        start: "2026-07-09T15:00:00Z",
        end: "2026-07-09T15:30:00Z",
        description: eventDescription(brief, webViewLink),
        attendees: [],
      },
      { gcal: { createEvent } } as any,
    );
    expect(createEvent).toHaveBeenCalledTimes(1);
    // Robust to the port's internal field naming: the Drive link is threaded in.
    expect(JSON.stringify(createEvent.mock.calls[0])).toContain(webViewLink);
    expect(event.id).toBe("evt_1");
    expect(event.summary).toBe("Meeting prep");
  });
});
