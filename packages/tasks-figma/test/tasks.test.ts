import { describe, expect, it, vi } from "vitest";
import { getFileImpl } from "../src/getFile.js";
import { exportFrameImpl } from "../src/exportFrame.js";
import { listCommentsImpl } from "../src/listComments.js";
import type { FigmaDeps, FigmaPort } from "../src/client.js";
import type { FigmaComment, FigmaFile } from "../src/types.js";

const file: FigmaFile = {
  name: "Design System",
  lastModified: "2026-07-08T00:00:00Z",
  version: "123456789",
  documentName: "Document",
};

const comment: FigmaComment = {
  id: "c1",
  message: "Nudge this 4px left",
  user: "jane",
  createdAt: "2026-07-07T00:00:00Z",
  resolved: false,
};

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<FigmaPort>): FigmaDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    figma: {
      getFile: port.getFile ?? (notCalled("getFile") as any),
      exportImage: port.exportImage ?? (notCalled("exportImage") as any),
      listComments: port.listComments ?? (notCalled("listComments") as any),
    },
  };
}

describe("exportFrameImpl", () => {
  it("applies png/scale=1 defaults, reaches the port, and returns the DTO", async () => {
    const exportImage = vi.fn(async () => ({
      url: "https://figma-cdn.example/img.png",
    }));

    const res = await exportFrameImpl(
      { fileKey: "abc", nodeId: "1:23" },
      fakeDeps({ exportImage }),
    );

    expect(exportImage).toHaveBeenCalledWith("abc", "1:23", "png", 1);
    expect(res).toEqual({
      nodeId: "1:23",
      url: "https://figma-cdn.example/img.png",
      format: "png",
    });
  });

  it("forwards an explicit format/scale to the port", async () => {
    const exportImage = vi.fn(async () => ({
      url: "https://figma-cdn.example/img.svg",
    }));

    const res = await exportFrameImpl(
      { fileKey: "abc", nodeId: "1:23", format: "svg", scale: 2 },
      fakeDeps({ exportImage }),
    );

    expect(exportImage).toHaveBeenCalledWith("abc", "1:23", "svg", 2);
    expect(res).toEqual({
      nodeId: "1:23",
      url: "https://figma-cdn.example/img.svg",
      format: "svg",
    });
  });
});

describe("getFileImpl", () => {
  it("delegates to the port by fileKey", async () => {
    const getFile = vi.fn(async () => file);

    const res = await getFileImpl({ fileKey: "abc" }, fakeDeps({ getFile }));

    expect(getFile).toHaveBeenCalledWith("abc");
    expect(res).toEqual(file);
  });
});

describe("listCommentsImpl", () => {
  it("delegates to the port by fileKey and returns the DTOs unchanged", async () => {
    const listComments = vi.fn(async () => [comment]);

    const res = await listCommentsImpl(
      { fileKey: "abc" },
      fakeDeps({ listComments }),
    );

    expect(listComments).toHaveBeenCalledWith("abc");
    expect(res).toEqual([comment]);
  });
});
