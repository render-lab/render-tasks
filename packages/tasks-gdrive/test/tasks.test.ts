import { describe, expect, it, vi } from "vitest";
import { uploadImpl } from "../src/upload.js";
import { searchImpl } from "../src/search.js";
import { exportFileImpl } from "../src/export.js";
import type { DriveDeps, DrivePort } from "../src/client.js";
import type { DriveFile } from "../src/types.js";

const file: DriveFile = {
  id: "file-1",
  name: "brief.txt",
  mimeType: "text/plain",
  webViewLink: "https://drive.google.com/file/d/file-1/view",
};

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<DrivePort>): DriveDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    drive: {
      upload: port.upload ?? (notCalled("upload") as any),
      search: port.search ?? (notCalled("search") as any),
      export: port.export ?? (notCalled("export") as any),
    },
  };
}

describe("uploadImpl", () => {
  it("passes name/content/mimeType/parentId to the port and returns the DTO", async () => {
    const upload = vi.fn(async () => ({
      id: "file-1",
      webViewLink: "https://drive.google.com/file/d/file-1/view",
    }));

    const res = await uploadImpl(
      {
        name: "brief.txt",
        content: "hello world",
        mimeType: "text/markdown",
        parentId: "folder-9",
      },
      fakeDeps({ upload }),
    );

    expect(upload).toHaveBeenCalledWith(
      "brief.txt",
      "hello world",
      "text/markdown",
      "folder-9",
    );
    expect(res).toEqual({
      fileId: "file-1",
      webViewLink: "https://drive.google.com/file/d/file-1/view",
    });
  });

  it("defaults mimeType to text/plain and forwards undefined parentId", async () => {
    const upload = vi.fn(async () => ({
      id: "file-1",
      webViewLink: "https://drive.google.com/file/d/file-1/view",
    }));

    await uploadImpl(
      { name: "brief.txt", content: "hello" },
      fakeDeps({ upload }),
    );

    expect(upload).toHaveBeenCalledWith(
      "brief.txt",
      "hello",
      "text/plain",
      undefined,
    );
  });
});

describe("searchImpl", () => {
  it("passes query/limit to the port and returns the DTOs unchanged", async () => {
    const search = vi.fn(async () => [file]);

    const res = await searchImpl(
      { query: "name contains 'brief'", limit: 10 },
      fakeDeps({ search }),
    );

    expect(search).toHaveBeenCalledWith("name contains 'brief'", 10);
    expect(res).toEqual([file]);
  });

  it("forwards undefined limit when omitted", async () => {
    const search = vi.fn(async () => []);

    await searchImpl({ query: "trashed = false" }, fakeDeps({ search }));

    expect(search).toHaveBeenCalledWith("trashed = false", undefined);
  });
});

describe("exportFileImpl", () => {
  it("delegates to the port and echoes the fileId with exported content", async () => {
    const exportFn = vi.fn(async () => ({ content: "# Heading\n\nBody" }));

    const res = await exportFileImpl(
      { fileId: "doc-7", mimeType: "text/markdown" },
      fakeDeps({ export: exportFn }),
    );

    expect(exportFn).toHaveBeenCalledWith("doc-7", "text/markdown");
    expect(res).toEqual({ fileId: "doc-7", content: "# Heading\n\nBody" });
  });
});
