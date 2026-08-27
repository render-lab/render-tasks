import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getFileImpl } from "../src/getFile.js";
import { exportFrameImpl } from "../src/exportFrame.js";
import { listCommentsImpl } from "../src/listComments.js";
import { postCommentImpl } from "../src/postComment.js";
import { getFileNodesImpl } from "../src/getFileNodes.js";
import { getComponentsImpl } from "../src/getComponents.js";
import { getStylesImpl } from "../src/getStyles.js";
import { getVersionsImpl } from "../src/getVersions.js";
import type { FigmaDeps, FigmaPort } from "../src/client.js";
import type {
  FigmaComment,
  FigmaComponent,
  FigmaFile,
  FigmaStyle,
  FigmaVersion,
} from "../src/types.js";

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
      postComment: port.postComment ?? (notCalled("postComment") as any),
      getFileNodes: port.getFileNodes ?? (notCalled("getFileNodes") as any),
      getComponents: port.getComponents ?? (notCalled("getComponents") as any),
      getStyles: port.getStyles ?? (notCalled("getStyles") as any),
      getVersions: port.getVersions ?? (notCalled("getVersions") as any),
    },
  };
}

describe("exportFrameImpl", () => {
  it("applies png/scale=1 defaults, reaches the port, and returns the DTO", async () => {
    const exportImage = vi.fn(async () => ({
      url: "https://figma-cdn.example/img.png",
    }));

    const res = await exportFrameImpl(
      fakeCtx(),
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
      fakeCtx(),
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

    const res = await getFileImpl(fakeCtx(), { fileKey: "abc" }, fakeDeps({ getFile }));

    expect(getFile).toHaveBeenCalledWith("abc");
    expect(res).toEqual(file);
  });
});

describe("listCommentsImpl", () => {
  it("delegates to the port by fileKey and returns the DTOs unchanged", async () => {
    const listComments = vi.fn(async () => [comment]);

    const res = await listCommentsImpl(
      fakeCtx(),
      { fileKey: "abc" },
      fakeDeps({ listComments }),
    );

    expect(listComments).toHaveBeenCalledWith("abc");
    expect(res).toEqual([comment]);
  });
});

describe("postCommentImpl", () => {
  it("forwards message and clientMeta to the port and returns the comment DTO", async () => {
    const postComment = vi.fn(async () => comment);
    const clientMeta = { x: 12, y: 34 };

    const res = await postCommentImpl(
      fakeCtx(),
      { fileKey: "abc", message: "Nudge this 4px left", clientMeta },
      fakeDeps({ postComment }),
    );

    expect(postComment).toHaveBeenCalledWith(
      "abc",
      "Nudge this 4px left",
      clientMeta,
    );
    expect(res).toEqual(comment);
  });

  it("omits clientMeta when not provided", async () => {
    const postComment = vi.fn(async () => comment);

    await postCommentImpl(
      fakeCtx(),
      { fileKey: "abc", message: "hi" },
      fakeDeps({ postComment }),
    );

    expect(postComment).toHaveBeenCalledWith("abc", "hi", undefined);
  });
});

describe("getFileNodesImpl", () => {
  it("delegates to the port by fileKey and ids and returns the nodes", async () => {
    const result = {
      nodes: [{ id: "1:2", name: "Frame", type: "FRAME" }],
    };
    const getFileNodes = vi.fn(async () => result);

    const res = await getFileNodesImpl(
      fakeCtx(),
      { fileKey: "abc", ids: ["1:2"] },
      fakeDeps({ getFileNodes }),
    );

    expect(getFileNodes).toHaveBeenCalledWith("abc", ["1:2"]);
    expect(res).toEqual(result);
  });
});

describe("getComponentsImpl", () => {
  it("delegates to the port by fileKey and returns the DTOs", async () => {
    const component: FigmaComponent = {
      key: "k1",
      name: "Button",
      nodeId: "1:2",
      description: "Primary button",
    };
    const getComponents = vi.fn(async () => [component]);

    const res = await getComponentsImpl(
      fakeCtx(),
      { fileKey: "abc" },
      fakeDeps({ getComponents }),
    );

    expect(getComponents).toHaveBeenCalledWith("abc");
    expect(res).toEqual([component]);
  });
});

describe("getStylesImpl", () => {
  it("delegates to the port by fileKey and returns the DTOs", async () => {
    const style: FigmaStyle = {
      key: "s1",
      name: "Brand/Primary",
      styleType: "FILL",
    };
    const getStyles = vi.fn(async () => [style]);

    const res = await getStylesImpl(fakeCtx(), { fileKey: "abc" }, fakeDeps({ getStyles }));

    expect(getStyles).toHaveBeenCalledWith("abc");
    expect(res).toEqual([style]);
  });
});

describe("getVersionsImpl", () => {
  it("delegates to the port by fileKey and returns the DTOs", async () => {
    const version: FigmaVersion = {
      id: "v1",
      label: "Ship it",
      createdAt: "2026-07-08T00:00:00Z",
      user: "jane",
    };
    const getVersions = vi.fn(async () => [version]);

    const res = await getVersionsImpl(
      fakeCtx(),
      { fileKey: "abc" },
      fakeDeps({ getVersions }),
    );

    expect(getVersions).toHaveBeenCalledWith("abc");
    expect(res).toEqual([version]);
  });
});
