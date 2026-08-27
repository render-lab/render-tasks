import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { searchMonitorsImpl } from "../src/searchMonitors.js";
import { getMonitorImpl } from "../src/getMonitor.js";
import { awaitMonitorRecoveryImpl } from "../src/awaitMonitorRecovery.js";
import { createIncidentImpl } from "../src/createIncident.js";
import { getIncidentImpl } from "../src/getIncident.js";
import { updateIncidentImpl } from "../src/updateIncident.js";
import { createIncidentTodoImpl } from "../src/createIncidentTodo.js";
import { updateIncidentTodoImpl } from "../src/updateIncidentTodo.js";
import { scheduleDowntimeImpl } from "../src/scheduleDowntime.js";
import { cancelDowntimeImpl } from "../src/cancelDowntime.js";
import { postEventImpl } from "../src/postEvent.js";
import { searchEventsImpl } from "../src/searchEvents.js";
import type { DatadogDeps, DatadogPort } from "../src/client.js";
import type {
  DowntimeDTO,
  EventDTO,
  IncidentDTO,
  IncidentTodoDTO,
  MonitorDTO,
} from "../src/types.js";

/** Full DatadogPort whose unspecified methods throw `unexpected call`. */
function fakeDeps(partial: Partial<DatadogPort>): DatadogDeps {
  const unexpected =
    (name: string) =>
    (async () => {
      throw new Error(`unexpected call: ${name}`);
    }) as never;
  const base: DatadogPort = {
    searchMonitors: unexpected("searchMonitors"),
    getMonitor: unexpected("getMonitor"),
    createIncident: unexpected("createIncident"),
    getIncident: unexpected("getIncident"),
    updateIncident: unexpected("updateIncident"),
    createIncidentTodo: unexpected("createIncidentTodo"),
    updateIncidentTodo: unexpected("updateIncidentTodo"),
    scheduleDowntime: unexpected("scheduleDowntime"),
    cancelDowntime: unexpected("cancelDowntime"),
    postEvent: unexpected("postEvent"),
    searchEvents: unexpected("searchEvents"),
  };
  return { datadog: { ...base, ...partial } };
}

const monitor: MonitorDTO = {
  id: 7,
  name: "api latency",
  type: "metric alert",
  overallState: "OK",
  message: "page oncall",
  query: "avg(last_5m):avg:api.latency{*} > 500",
  tags: ["service:api"],
};

const incident: IncidentDTO = {
  id: "inc-1",
  title: "API degraded",
  customerImpactScope: "checkout",
  severity: "SEV-2",
  status: "active",
  createdAt: "2026-07-13T00:00:00Z",
  modifiedAt: "2026-07-13T00:05:00Z",
};

const todo: IncidentTodoDTO = {
  id: "todo-1",
  incidentId: "inc-1",
  content: "page infra",
  completed: false,
  dueDate: null,
  assignees: ["@oncall"],
};

const downtime: DowntimeDTO = {
  id: "dt-1",
  scope: "service:api",
  monitorId: 7,
  status: "active",
  start: "2026-07-13T00:00:00Z",
  end: null,
  message: "deploy window",
};

const event: EventDTO = {
  id: "evt-1",
  title: "deploy started",
  text: "release 1.2.3",
  timestamp: "2026-07-13T00:00:00Z",
  tags: ["service:api"],
  url: null,
  alertType: "info",
};

describe("searchMonitorsImpl", () => {
  it("passes query, page, and perPage", async () => {
    const searchMonitors = vi.fn(async () => [monitor]);
    const result = await searchMonitorsImpl(
      fakeCtx(),
      { query: "status:alert", page: 1, perPage: 50 },
      fakeDeps({ searchMonitors }),
    );
    expect(searchMonitors).toHaveBeenCalledTimes(1);
    expect(searchMonitors).toHaveBeenCalledWith({
      query: "status:alert",
      page: 1,
      perPage: 50,
    });
    expect(result).toEqual([monitor]);
  });

  it("rejects perPage: 101", async () => {
    const searchMonitors = vi.fn(async () => [monitor]);
    await expect(
      searchMonitorsImpl(fakeCtx(), { perPage: 101 }, fakeDeps({ searchMonitors })),
    ).rejects.toThrow(/1 through 100/);
    expect(searchMonitors).not.toHaveBeenCalled();
  });
});

describe("getMonitorImpl", () => {
  it("returns the plain mapped monitor", async () => {
    const getMonitor = vi.fn(async () => monitor);
    const result = await getMonitorImpl(fakeCtx(), { monitorId: 7 }, fakeDeps({ getMonitor }));
    expect(getMonitor).toHaveBeenCalledWith(7);
    expect(result).toEqual(monitor);
  });
});

describe("awaitMonitorRecoveryImpl", () => {
  it("polls an alerting monitor and returns only after recovery", async () => {
    const getMonitor = vi
      .fn()
      .mockResolvedValueOnce({ ...monitor, overallState: "Alert" as const })
      .mockResolvedValueOnce({ ...monitor, overallState: "OK" as const });
    const deps = fakeDeps({ getMonitor });
    await expect(
      awaitMonitorRecoveryImpl(fakeCtx(), { monitorId: 7 }, deps),
    ).rejects.toThrow(/still not recovered/);
    await expect(
      awaitMonitorRecoveryImpl(fakeCtx(), { monitorId: 7 }, deps),
    ).resolves.toEqual({ monitorId: 7, state: "OK", recovered: true });
  });

  it("throws a terminal error when the monitor state is unknown", async () => {
    const getMonitor = vi.fn(async () => ({
      ...monitor,
      overallState: "Unknown" as const,
    }));
    await expect(
      awaitMonitorRecoveryImpl(fakeCtx(), { monitorId: 7 }, fakeDeps({ getMonitor })),
    ).rejects.toThrow(/monitor state is unknown/);
  });
});

describe("createIncidentImpl", () => {
  it("delegates once and returns the incident", async () => {
    const createIncident = vi.fn(async () => incident);
    const result = await createIncidentImpl(
      fakeCtx(),
      { title: "API degraded", severity: "SEV-2" },
      fakeDeps({ createIncident }),
    );
    expect(createIncident).toHaveBeenCalledTimes(1);
    expect(result).toEqual(incident);
  });
});

describe("getIncidentImpl", () => {
  it("delegates by incident ID", async () => {
    const getIncident = vi.fn(async () => incident);
    const result = await getIncidentImpl(
      fakeCtx(),
      { incidentId: "inc-1" },
      fakeDeps({ getIncident }),
    );
    expect(getIncident).toHaveBeenCalledWith("inc-1");
    expect(result).toEqual(incident);
  });
});

describe("updateIncidentImpl", () => {
  it("passes an absolute patch", async () => {
    const updateIncident = vi.fn(async () => incident);
    await updateIncidentImpl(
      fakeCtx(),
      { incidentId: "inc-1", status: "resolved" },
      fakeDeps({ updateIncident }),
    );
    expect(updateIncident).toHaveBeenCalledWith({
      incidentId: "inc-1",
      status: "resolved",
    });
  });

  it("rejects an empty patch before calling the port", async () => {
    const updateIncident = vi.fn(async () => incident);
    await expect(
      updateIncidentImpl(fakeCtx(), { incidentId: "inc-1" }, fakeDeps({ updateIncident })),
    ).rejects.toThrow(/at least one/);
    expect(updateIncident).not.toHaveBeenCalled();
  });
});

describe("createIncidentTodoImpl", () => {
  it("delegates once and returns a todo", async () => {
    const createIncidentTodo = vi.fn(async () => todo);
    const result = await createIncidentTodoImpl(
      fakeCtx(),
      { incidentId: "inc-1", content: "page infra" },
      fakeDeps({ createIncidentTodo }),
    );
    expect(createIncidentTodo).toHaveBeenCalledTimes(1);
    expect(result).toEqual(todo);
  });
});

describe("updateIncidentTodoImpl", () => {
  it("passes an absolute patch", async () => {
    const updateIncidentTodo = vi.fn(async () => ({ ...todo, completed: true }));
    await updateIncidentTodoImpl(
      fakeCtx(),
      { incidentId: "inc-1", todoId: "todo-1", completed: true },
      fakeDeps({ updateIncidentTodo }),
    );
    expect(updateIncidentTodo).toHaveBeenCalledWith({
      incidentId: "inc-1",
      todoId: "todo-1",
      completed: true,
    });
  });

  it("rejects an empty patch before calling the port", async () => {
    const updateIncidentTodo = vi.fn(async () => todo);
    await expect(
      updateIncidentTodoImpl(
        fakeCtx(),
        { incidentId: "inc-1", todoId: "todo-1" },
        fakeDeps({ updateIncidentTodo }),
      ),
    ).rejects.toThrow(/at least one/);
    expect(updateIncidentTodo).not.toHaveBeenCalled();
  });
});

describe("scheduleDowntimeImpl", () => {
  it("delegates once and returns the downtime", async () => {
    const scheduleDowntime = vi.fn(async () => downtime);
    const result = await scheduleDowntimeImpl(
      fakeCtx(),
      { scope: "service:api", monitorId: 7 },
      fakeDeps({ scheduleDowntime }),
    );
    expect(scheduleDowntime).toHaveBeenCalledTimes(1);
    expect(result).toEqual(downtime);
  });
});

describe("cancelDowntimeImpl", () => {
  it("returns canceled true when the port reports canceled", async () => {
    const cancelDowntime = vi.fn(async () => "canceled" as const);
    const result = await cancelDowntimeImpl(
      fakeCtx(),
      { downtimeId: "dt-1" },
      fakeDeps({ cancelDowntime }),
    );
    expect(result).toEqual({ downtimeId: "dt-1", canceled: true });
  });

  it("returns canceled true when the downtime is already absent", async () => {
    const cancelDowntime = vi.fn(async () => "absent" as const);
    const result = await cancelDowntimeImpl(
      fakeCtx(),
      { downtimeId: "dt-1" },
      fakeDeps({ cancelDowntime }),
    );
    expect(result).toEqual({ downtimeId: "dt-1", canceled: true });
  });
});

describe("postEventImpl", () => {
  it("delegates once and returns the event", async () => {
    const postEvent = vi.fn(async () => event);
    const result = await postEventImpl(
      fakeCtx(),
      { title: "deploy started", text: "release 1.2.3" },
      fakeDeps({ postEvent }),
    );
    expect(postEvent).toHaveBeenCalledTimes(1);
    expect(result).toEqual(event);
  });
});

describe("searchEventsImpl", () => {
  it("returns events and nextCursor", async () => {
    const searchEvents = vi.fn(async () => ({
      events: [event],
      nextCursor: "cur-2",
    }));
    const result = await searchEventsImpl(
      fakeCtx(),
      { query: "sources:deploy", limit: 25 },
      fakeDeps({ searchEvents }),
    );
    expect(searchEvents).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ events: [event], nextCursor: "cur-2" });
  });

  it("rejects limit: 101", async () => {
    const searchEvents = vi.fn(async () => ({ events: [], nextCursor: null }));
    await expect(
      searchEventsImpl(fakeCtx(), { limit: 101 }, fakeDeps({ searchEvents })),
    ).rejects.toThrow(/1 through 100/);
    expect(searchEvents).not.toHaveBeenCalled();
  });
});
