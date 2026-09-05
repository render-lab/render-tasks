import { describe, expect, it, vi } from "vitest";
import {
  buildProperties,
  buildProperty,
  notionPort,
  simplifyPage,
  simplifyProperty,
} from "../src/client.js";
import type { RawPage } from "../src/client.js";

describe("simplifyProperty", () => {
  it("reduces each Notion property type to a serializable value", () => {
    expect(simplifyProperty({ type: "title", title: [{ plain_text: "Hi" }] })).toBe("Hi");
    expect(simplifyProperty({ type: "rich_text", rich_text: [{ plain_text: "body" }] })).toBe(
      "body",
    );
    expect(simplifyProperty({ type: "number", number: 42 })).toBe(42);
    expect(simplifyProperty({ type: "checkbox", checkbox: true })).toBe(true);
    expect(simplifyProperty({ type: "select", select: { name: "P1" } })).toBe("P1");
    expect(simplifyProperty({ type: "status", status: { name: "Open" } })).toBe("Open");
    expect(
      simplifyProperty({ type: "multi_select", multi_select: [{ name: "a" }, { name: "b" }] }),
    ).toEqual(["a", "b"]);
    expect(simplifyProperty({ type: "url", url: "https://x" })).toBe("https://x");
    expect(simplifyProperty({ type: "date", date: { start: "2026-07-01" } })).toBe("2026-07-01");
    expect(simplifyProperty({ type: "people", people: [{ id: "u1" }] })).toEqual(["u1"]);
    expect(
      simplifyProperty({ type: "relation", relation: [{ id: "p1" }, { id: "p2" }] }),
    ).toEqual(["p1", "p2"]);
    expect(simplifyProperty({ type: "relation", relation: [] })).toEqual([]);
  });

  it("returns null for empty and unmodeled properties", () => {
    expect(simplifyProperty({ type: "select", select: null })).toBeNull();
    expect(simplifyProperty({ type: "rollup", rollup: { type: "number", number: 3 } })).toBeNull();
  });
});

describe("simplifyPage", () => {
  it("flattens a page and lifts the title property into `title`", () => {
    const raw: RawPage = {
      id: "page_1",
      url: "https://notion.so/page_1",
      created_time: "2026-07-01T00:00:00Z",
      last_edited_time: "2026-07-02T00:00:00Z",
      properties: {
        Name: { type: "title", title: [{ plain_text: "Research: X" }] },
        Priority: { type: "select", select: { name: "P1" } },
      },
    };
    expect(simplifyPage(raw)).toEqual({
      id: "page_1",
      url: "https://notion.so/page_1",
      title: "Research: X",
      properties: { Name: "Research: X", Priority: "P1" },
      createdTime: "2026-07-01T00:00:00Z",
      lastEditedTime: "2026-07-02T00:00:00Z",
    });
  });

  it("carries a relation column through as page ids", () => {
    const raw: RawPage = {
      id: "link_1",
      properties: {
        Name: { type: "title", title: [{ plain_text: "grouplink" }] },
        Person: { type: "relation", relation: [{ id: "person_1" }] },
      },
    };
    expect(simplifyPage(raw).properties).toEqual({
      Name: "grouplink",
      Person: ["person_1"],
    });
  });

  it("defaults missing fields", () => {
    expect(simplifyPage({ id: "p" })).toEqual({
      id: "p",
      url: "",
      title: "",
      properties: {},
      createdTime: "",
      lastEditedTime: "",
    });
  });
});

describe("buildProperty", () => {
  it("maps JS types to Notion property values", () => {
    expect(buildProperty("hi")).toEqual({
      rich_text: [{ type: "text", text: { content: "hi" } }],
    });
    expect(buildProperty(7)).toEqual({ number: 7 });
    expect(buildProperty(false)).toEqual({ checkbox: false });
    expect(buildProperty(["a", "b"])).toEqual({
      multi_select: [{ name: "a" }, { name: "b" }],
    });
  });
  it("passes objects through as pre-formed Notion property values", () => {
    const raw = { status: { name: "Done" } };
    expect(buildProperty(raw)).toBe(raw);
  });
  it("returns null for null/undefined", () => {
    expect(buildProperty(null)).toBeNull();
  });
});

describe("buildProperties", () => {
  it("writes the title column and skips it if repeated in properties", () => {
    const props = buildProperties("Row 1", "Name", {
      Name: "ignored",
      Count: 3,
      Tags: ["x"],
      Status: { status: { name: "Open" } },
    });
    expect(props).toEqual({
      Name: { title: [{ type: "text", text: { content: "Row 1" } }] },
      Count: { number: 3 },
      Tags: { multi_select: [{ name: "x" }] },
      Status: { status: { name: "Open" } },
    });
  });
});

describe("notionPort", () => {
  it("disables Notion SDK retries so durable task retry is the only retry layer", async () => {
    const originalFetch = globalThis.fetch;
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 500,
      headers: new Headers(),
      text: async () =>
        JSON.stringify({
          object: "error",
          status: 500,
          code: "internal_server_error",
          message: "boom",
        }),
    })) as unknown as typeof fetch;
    globalThis.fetch = fetchImpl;
    try {
      await expect(notionPort().retrievePage("page_1")).rejects.toThrow(/boom/);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
