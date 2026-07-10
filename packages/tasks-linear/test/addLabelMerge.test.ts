import { beforeEach, describe, expect, it, vi } from "vitest";

// Exercise the REAL merge logic in linearSdkPort().addLabel by stubbing the
// @linear/sdk LinearClient. No network, no key: addLabel must read the issue's
// existing labels and write the union — never clobber labels already present.
const { issue, updateIssue } = vi.hoisted(() => ({
  issue: vi.fn(),
  updateIssue: vi.fn(),
}));

vi.mock("@linear/sdk", () => ({
  LinearClient: class {
    issue = issue;
    updateIssue = updateIssue;
  },
  LinearDocument: {},
}));

const { linearSdkPort } = await import("../src/client.js");

const updatedIssue = {
  id: "iss_1",
  identifier: "ENG-1",
  url: "https://linear.app/x/ENG-1",
  title: "Boom",
  priority: 2,
  labelIds: ["lab_a", "lab_b", "lab_c"],
  state: Promise.resolve({ name: "In Progress" }),
  assignee: Promise.resolve({ displayName: "Sam" }),
};

describe("linearSdkPort().addLabel", () => {
  beforeEach(() => {
    issue.mockReset();
    updateIssue.mockReset();
  });

  it("merges the new label with the issue's existing labels (no clobber)", async () => {
    issue.mockResolvedValue({ id: "iss_1", labelIds: ["lab_a", "lab_b"] });
    updateIssue.mockResolvedValue({ issue: Promise.resolve(updatedIssue) });

    const port = linearSdkPort();
    const res = await port.addLabel({ issueId: "iss_1", labelId: "lab_c" });

    // Read the current issue, then write the union of old + new label ids.
    expect(issue).toHaveBeenCalledWith("iss_1");
    expect(updateIssue).toHaveBeenCalledWith("iss_1", {
      labelIds: ["lab_a", "lab_b", "lab_c"],
    });
    // Returns the flattened detail DTO, not a raw SDK object.
    expect(res).toEqual({
      id: "iss_1",
      identifier: "ENG-1",
      url: "https://linear.app/x/ENG-1",
      title: "Boom",
      state: "In Progress",
      assignee: "Sam",
      priority: 2,
    });
  });

  it("does not duplicate a label that is already present", async () => {
    issue.mockResolvedValue({ id: "iss_1", labelIds: ["lab_a", "lab_b"] });
    updateIssue.mockResolvedValue({ issue: Promise.resolve(updatedIssue) });

    const port = linearSdkPort();
    await port.addLabel({ issueId: "iss_1", labelId: "lab_a" });

    expect(updateIssue).toHaveBeenCalledWith("iss_1", {
      labelIds: ["lab_a", "lab_b"],
    });
  });
});
