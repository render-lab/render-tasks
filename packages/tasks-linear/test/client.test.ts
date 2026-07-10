import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultDeps, linearSdkPort } from "../src/client.js";

describe("linearSdkPort", () => {
  const original = process.env.LINEAR_API_KEY;

  beforeEach(() => {
    delete process.env.LINEAR_API_KEY;
  });
  afterEach(() => {
    if (original === undefined) delete process.env.LINEAR_API_KEY;
    else process.env.LINEAR_API_KEY = original;
  });

  it("constructs without a LINEAR_API_KEY (credentials read lazily, never at import)", () => {
    // Building the port must not touch the network or require the secret.
    expect(() => linearSdkPort()).not.toThrow();
  });

  it("exposes every task's port method", () => {
    const port = linearSdkPort();
    expect(typeof port.createIssue).toBe("function");
    expect(typeof port.moveIssue).toBe("function");
    expect(typeof port.commentOnIssue).toBe("function");
    expect(typeof port.listCycleIssues).toBe("function");
    expect(typeof port.linkPR).toBe("function");
    expect(typeof port.getIssue).toBe("function");
    expect(typeof port.searchIssues).toBe("function");
    expect(typeof port.assignIssue).toBe("function");
    expect(typeof port.setPriority).toBe("function");
    expect(typeof port.addLabel).toBe("function");
    expect(typeof port.listTeams).toBe("function");
    expect(typeof port.createProject).toBe("function");
  });

  it("exports a default deps object wired to the SDK port", () => {
    expect(defaultDeps.linear).toBeDefined();
    expect(typeof defaultDeps.linear.createIssue).toBe("function");
  });
});
