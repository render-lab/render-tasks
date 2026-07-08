import { describe, expect, it, vi } from "vitest";
import { triggerImpl } from "../src/trigger.js";
import { acknowledgeImpl } from "../src/acknowledge.js";
import { resolveImpl } from "../src/resolve.js";
import { addNoteImpl } from "../src/addNote.js";
import type { PagerDutyDeps } from "../src/client.js";

/** A fake PagerDuty port that echoes the dedupKey it receives. */
function fakeDeps() {
  const enqueue = vi.fn(async (_action: string, payload: { dedupKey?: string }) => ({
    dedupKey: payload.dedupKey ?? "srv-generated",
    status: "success",
  }));
  const addNote = vi.fn(async (_incidentId: string, _note: string) => ({
    noteId: "PN123",
  }));
  const deps: PagerDutyDeps = { pagerduty: { enqueue, addNote } };
  return { deps, enqueue, addNote };
}

describe("triggerImpl", () => {
  it("defaults severity to error and echoes the dedupKey", async () => {
    const { deps, enqueue } = fakeDeps();

    const res = await triggerImpl(
      { summary: "DB down", source: "sentry", dedupKey: "err-42" },
      deps,
    );

    expect(enqueue).toHaveBeenCalledWith(
      "trigger",
      expect.objectContaining({
        summary: "DB down",
        source: "sentry",
        severity: "error",
        dedupKey: "err-42",
      }),
    );
    expect(res).toEqual({ dedupKey: "err-42", status: "success" });
  });

  it("passes an explicit severity and details through", async () => {
    const { deps, enqueue } = fakeDeps();

    await triggerImpl(
      {
        summary: "High latency",
        source: "sentry",
        severity: "critical",
        details: { region: "us-east" },
      },
      deps,
    );

    expect(enqueue).toHaveBeenCalledWith(
      "trigger",
      expect.objectContaining({
        severity: "critical",
        details: { region: "us-east" },
      }),
    );
  });
});

describe("acknowledgeImpl", () => {
  it("enqueues an acknowledge for the dedupKey", async () => {
    const { deps, enqueue } = fakeDeps();

    const res = await acknowledgeImpl({ dedupKey: "err-42" }, deps);

    expect(enqueue).toHaveBeenCalledWith("acknowledge", { dedupKey: "err-42" });
    expect(res).toEqual({ dedupKey: "err-42", status: "success" });
  });
});

describe("resolveImpl", () => {
  it("enqueues a resolve for the dedupKey", async () => {
    const { deps, enqueue } = fakeDeps();

    const res = await resolveImpl({ dedupKey: "err-42" }, deps);

    expect(enqueue).toHaveBeenCalledWith("resolve", { dedupKey: "err-42" });
    expect(res).toEqual({ dedupKey: "err-42", status: "success" });
  });
});

describe("addNoteImpl", () => {
  it("delegates to the REST port and returns the note id", async () => {
    const { deps, addNote } = fakeDeps();

    const res = await addNoteImpl(
      { incidentId: "PINC1", note: "Investigating" },
      deps,
    );

    expect(addNote).toHaveBeenCalledWith("PINC1", "Investigating");
    expect(res).toEqual({ incidentId: "PINC1", noteId: "PN123" });
  });
});
