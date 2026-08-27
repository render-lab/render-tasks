import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { triggerImpl } from "../src/trigger.js";
import { acknowledgeImpl } from "../src/acknowledge.js";
import { resolveImpl } from "../src/resolve.js";
import { addNoteImpl } from "../src/addNote.js";
import { listIncidentsImpl } from "../src/listIncidents.js";
import { getIncidentImpl } from "../src/getIncident.js";
import { assignIncidentImpl } from "../src/assignIncident.js";
import { listOnCallImpl } from "../src/listOnCall.js";
import { snoozeImpl } from "../src/snooze.js";
import {
  pagerDutyHttpPort,
  type FetchLike,
  type PagerDutyDeps,
} from "../src/client.js";
import type { Incident, OnCall } from "../src/types.js";

const INCIDENT: Incident = {
  id: "PINC1",
  title: "DB down",
  status: "triggered",
  urgency: "high",
  createdAt: "2026-07-09T00:00:00Z",
  htmlUrl: "https://acme.pagerduty.com/incidents/PINC1",
};

const ONCALL: OnCall = {
  user: { id: "PU1", summary: "Ada" },
  schedule: { id: "PS1", summary: "Primary" },
  escalationLevel: 1,
};

/** A fake PagerDuty port that echoes the dedupKey it receives. */
function fakeDeps() {
  const enqueue = vi.fn(async (_action: string, payload: { dedupKey?: string }) => ({
    dedupKey: payload.dedupKey ?? "srv-generated",
    status: "success",
  }));
  const addNote = vi.fn(async (_incidentId: string, _note: string) => ({
    noteId: "PN123",
  }));
  const listIncidents = vi.fn(async (_filter: unknown) => [INCIDENT]);
  const getIncident = vi.fn(async (_id: string) => INCIDENT);
  const assignIncident = vi.fn(async (_id: string, _assignee: string) => INCIDENT);
  const listOnCall = vi.fn(async (_filter: unknown) => [ONCALL]);
  const snooze = vi.fn(async (_id: string, _duration: number) => INCIDENT);
  const deps: PagerDutyDeps = {
    pagerduty: {
      enqueue,
      addNote,
      listIncidents,
      getIncident,
      assignIncident,
      listOnCall,
      snooze,
    },
  };
  return {
    deps,
    enqueue,
    addNote,
    listIncidents,
    getIncident,
    assignIncident,
    listOnCall,
    snooze,
  };
}

describe("triggerImpl", () => {
  it("defaults severity to error and echoes the dedupKey", async () => {
    const { deps, enqueue } = fakeDeps();

    const res = await triggerImpl(
      fakeCtx(),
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
      fakeCtx(),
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

    const res = await acknowledgeImpl(fakeCtx(), { dedupKey: "err-42" }, deps);

    expect(enqueue).toHaveBeenCalledWith("acknowledge", { dedupKey: "err-42" });
    expect(res).toEqual({ dedupKey: "err-42", status: "success" });
  });
});

describe("resolveImpl", () => {
  it("enqueues a resolve for the dedupKey", async () => {
    const { deps, enqueue } = fakeDeps();

    const res = await resolveImpl(fakeCtx(), { dedupKey: "err-42" }, deps);

    expect(enqueue).toHaveBeenCalledWith("resolve", { dedupKey: "err-42" });
    expect(res).toEqual({ dedupKey: "err-42", status: "success" });
  });
});

describe("addNoteImpl", () => {
  it("delegates to the REST port and returns the note id", async () => {
    const { deps, addNote } = fakeDeps();

    const res = await addNoteImpl(
      fakeCtx(),
      { incidentId: "PINC1", note: "Investigating" },
      deps,
    );

    expect(addNote).toHaveBeenCalledWith("PINC1", "Investigating");
    expect(res).toEqual({ incidentId: "PINC1", noteId: "PN123" });
  });
});

describe("listIncidentsImpl", () => {
  it("forwards the status/urgency/limit filter and returns incident DTOs", async () => {
    const { deps, listIncidents } = fakeDeps();

    const res = await listIncidentsImpl(
      fakeCtx(),
      { statuses: ["triggered", "acknowledged"], urgency: "high", limit: 25 },
      deps,
    );

    expect(listIncidents).toHaveBeenCalledWith({
      statuses: ["triggered", "acknowledged"],
      urgency: "high",
      limit: 25,
    });
    expect(res).toEqual([INCIDENT]);
  });
});

describe("getIncidentImpl", () => {
  it("delegates to the REST port and returns the incident DTO", async () => {
    const { deps, getIncident } = fakeDeps();

    const res = await getIncidentImpl(fakeCtx(), { incidentId: "PINC1" }, deps);

    expect(getIncident).toHaveBeenCalledWith("PINC1");
    expect(res).toEqual(INCIDENT);
  });
});

describe("assignIncidentImpl", () => {
  it("reassigns the incident to the given user id", async () => {
    const { deps, assignIncident } = fakeDeps();

    const res = await assignIncidentImpl(
      fakeCtx(),
      { incidentId: "PINC1", assigneeId: "PU1" },
      deps,
    );

    expect(assignIncident).toHaveBeenCalledWith("PINC1", "PU1");
    expect(res).toEqual(INCIDENT);
  });
});

describe("listOnCallImpl", () => {
  it("forwards the schedule/limit filter and returns on-call DTOs", async () => {
    const { deps, listOnCall } = fakeDeps();

    const res = await listOnCallImpl(fakeCtx(), { scheduleIds: ["PS1"], limit: 10 }, deps);

    expect(listOnCall).toHaveBeenCalledWith({ scheduleIds: ["PS1"], limit: 10 });
    expect(res).toEqual([ONCALL]);
  });
});

describe("snoozeImpl", () => {
  it("snoozes the incident for the given duration in seconds", async () => {
    const { deps, snooze } = fakeDeps();

    const res = await snoozeImpl(fakeCtx(), { incidentId: "PINC1", duration: 3600 }, deps);

    expect(snooze).toHaveBeenCalledWith("PINC1", 3600);
    expect(res).toEqual(INCIDENT);
  });
});

describe("pagerDutyHttpPort (REST transport)", () => {
  /** Capture the request and return a canned JSON body. */
  function captureFetch(json: unknown) {
    const calls: { url: string; init: any }[] = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(json),
        json: async () => json,
      };
    };
    return { fetchImpl, calls };
  }

  it("listIncidents builds array query params and maps the payload", async () => {
    const { fetchImpl, calls } = captureFetch({
      incidents: [
        {
          id: "PINC1",
          title: "DB down",
          status: "triggered",
          urgency: "high",
          created_at: "2026-07-09T00:00:00Z",
          html_url: "https://acme.pagerduty.com/incidents/PINC1",
        },
      ],
    });
    const port = pagerDutyHttpPort({
      fetchImpl,
      env: { PAGERDUTY_API_TOKEN: "tok" } as NodeJS.ProcessEnv,
    });

    const res = await port.listIncidents({
      statuses: ["triggered", "acknowledged"],
      urgency: "high",
      limit: 25,
    });

    expect(calls[0].url).toContain("statuses%5B%5D=triggered");
    expect(calls[0].url).toContain("statuses%5B%5D=acknowledged");
    expect(calls[0].url).toContain("urgencies%5B%5D=high");
    expect(calls[0].url).toContain("limit=25");
    expect(res).toEqual([INCIDENT]);
  });

  it("assignIncident sends the reassign body plus the From header", async () => {
    const { fetchImpl, calls } = captureFetch({
      incident: {
        id: "PINC1",
        title: "DB down",
        status: "triggered",
        urgency: "high",
        created_at: "2026-07-09T00:00:00Z",
        html_url: "https://acme.pagerduty.com/incidents/PINC1",
      },
    });
    const port = pagerDutyHttpPort({
      fetchImpl,
      env: {
        PAGERDUTY_API_TOKEN: "tok",
        PAGERDUTY_FROM_EMAIL: "oncall@acme.com",
      } as NodeJS.ProcessEnv,
    });

    const res = await port.assignIncident("PINC1", "PU1");

    expect(calls[0].init.method).toBe("PUT");
    expect(calls[0].init.headers.From).toBe("oncall@acme.com");
    expect(JSON.parse(calls[0].init.body)).toEqual({
      incident: {
        type: "incident_reference",
        assignments: [{ assignee: { id: "PU1", type: "user_reference" } }],
      },
    });
    expect(res).toEqual(INCIDENT);
  });

  it("write tasks throw a clear error when PAGERDUTY_FROM_EMAIL is unset", async () => {
    const { fetchImpl } = captureFetch({});
    const port = pagerDutyHttpPort({
      fetchImpl,
      env: { PAGERDUTY_API_TOKEN: "tok" } as NodeJS.ProcessEnv,
    });

    await expect(port.snooze("PINC1", 3600)).rejects.toThrow(
      /PAGERDUTY_FROM_EMAIL/,
    );
  });
});
