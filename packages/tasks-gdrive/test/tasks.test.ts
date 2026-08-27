import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { uploadImpl } from "../src/upload.js";
import { searchImpl } from "../src/search.js";
import { exportFileImpl } from "../src/export.js";
import { getFileImpl } from "../src/get-file.js";
import { downloadImpl } from "../src/download.js";
import { shareImpl } from "../src/share.js";
import { createFolderImpl } from "../src/create-folder.js";
import { moveImpl } from "../src/move.js";
import { copyImpl } from "../src/copy.js";
import { deleteFileImpl } from "../src/delete.js";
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
      getFile: port.getFile ?? (notCalled("getFile") as any),
      download: port.download ?? (notCalled("download") as any),
      share: port.share ?? (notCalled("share") as any),
      createFolder: port.createFolder ?? (notCalled("createFolder") as any),
      move: port.move ?? (notCalled("move") as any),
      copy: port.copy ?? (notCalled("copy") as any),
      delete: port.delete ?? (notCalled("delete") as any),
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
      fakeCtx(),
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
      fakeCtx(),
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
      fakeCtx(),
      { query: "name contains 'brief'", limit: 10 },
      fakeDeps({ search }),
    );

    expect(search).toHaveBeenCalledWith("name contains 'brief'", 10);
    expect(res).toEqual([file]);
  });

  it("forwards undefined limit when omitted", async () => {
    const search = vi.fn(async () => []);

    await searchImpl(fakeCtx(), { query: "trashed = false" }, fakeDeps({ search }));

    expect(search).toHaveBeenCalledWith("trashed = false", undefined);
  });
});

describe("exportFileImpl", () => {
  it("delegates to the port and echoes the fileId with exported content", async () => {
    const exportFn = vi.fn(async () => ({ content: "# Heading\n\nBody" }));

    const res = await exportFileImpl(
      fakeCtx(),
      { fileId: "doc-7", mimeType: "text/markdown" },
      fakeDeps({ export: exportFn }),
    );

    expect(exportFn).toHaveBeenCalledWith("doc-7", "text/markdown");
    expect(res).toEqual({ fileId: "doc-7", content: "# Heading\n\nBody" });
  });
});

describe("getFileImpl", () => {
  it("delegates to the port and returns the DTO unchanged", async () => {
    const getFile = vi.fn(async () => file);

    const res = await getFileImpl(fakeCtx(), { fileId: "file-1" }, fakeDeps({ getFile }));

    expect(getFile).toHaveBeenCalledWith("file-1");
    expect(res).toEqual(file);
  });
});

describe("downloadImpl", () => {
  it("delegates to the port and echoes the fileId with raw content", async () => {
    const download = vi.fn(async () => ({ content: "raw bytes" }));

    const res = await downloadImpl(
      fakeCtx(),
      { fileId: "file-1" },
      fakeDeps({ download }),
    );

    expect(download).toHaveBeenCalledWith("file-1");
    expect(res).toEqual({ fileId: "file-1", content: "raw bytes" });
  });
});

describe("shareImpl", () => {
  it("passes role/type/emailAddress to the port and returns the permission DTO", async () => {
    const share = vi.fn(async () => ({
      permissionId: "perm-1",
      role: "writer",
      type: "user",
    }));

    const res = await shareImpl(
      fakeCtx(),
      {
        fileId: "file-1",
        role: "writer",
        type: "user",
        emailAddress: "a@b.com",
      },
      fakeDeps({ share }),
    );

    expect(share).toHaveBeenCalledWith("file-1", "writer", "user", "a@b.com");
    expect(res).toEqual({ permissionId: "perm-1", role: "writer", type: "user" });
  });

  it("forwards undefined emailAddress when omitted", async () => {
    const share = vi.fn(async () => ({
      permissionId: "perm-2",
      role: "reader",
      type: "anyone",
    }));

    await shareImpl(
      fakeCtx(),
      { fileId: "file-1", role: "reader", type: "anyone" },
      fakeDeps({ share }),
    );

    expect(share).toHaveBeenCalledWith("file-1", "reader", "anyone", undefined);
  });
});

describe("createFolderImpl", () => {
  it("passes name/parentId to the port and returns the DTO", async () => {
    const createFolder = vi.fn(async () => file);

    const res = await createFolderImpl(
      fakeCtx(),
      { name: "Reports", parentId: "folder-9" },
      fakeDeps({ createFolder }),
    );

    expect(createFolder).toHaveBeenCalledWith("Reports", "folder-9");
    expect(res).toEqual(file);
  });

  it("forwards undefined parentId when omitted", async () => {
    const createFolder = vi.fn(async () => file);

    await createFolderImpl(fakeCtx(), { name: "Reports" }, fakeDeps({ createFolder }));

    expect(createFolder).toHaveBeenCalledWith("Reports", undefined);
  });
});

describe("moveImpl", () => {
  it("passes addParents/removeParents to the port and returns the DTO", async () => {
    const move = vi.fn(async () => file);

    const res = await moveImpl(
      fakeCtx(),
      { fileId: "file-1", addParents: "folder-b", removeParents: "folder-a" },
      fakeDeps({ move }),
    );

    expect(move).toHaveBeenCalledWith("file-1", "folder-b", "folder-a");
    expect(res).toEqual(file);
  });

  it("forwards undefined parents when omitted", async () => {
    const move = vi.fn(async () => file);

    await moveImpl(fakeCtx(), { fileId: "file-1" }, fakeDeps({ move }));

    expect(move).toHaveBeenCalledWith("file-1", undefined, undefined);
  });
});

describe("copyImpl", () => {
  it("passes fileId/name to the port and returns the DTO", async () => {
    const copy = vi.fn(async () => file);

    const res = await copyImpl(
      fakeCtx(),
      { fileId: "file-1", name: "brief (copy).txt" },
      fakeDeps({ copy }),
    );

    expect(copy).toHaveBeenCalledWith("file-1", "brief (copy).txt");
    expect(res).toEqual(file);
  });

  it("forwards undefined name when omitted", async () => {
    const copy = vi.fn(async () => file);

    await copyImpl(fakeCtx(), { fileId: "file-1" }, fakeDeps({ copy }));

    expect(copy).toHaveBeenCalledWith("file-1", undefined);
  });
});

describe("deleteFileImpl", () => {
  it("delegates to the port and returns the deletion marker", async () => {
    const del = vi.fn(async () => ({ id: "file-1", deleted: true as const }));

    const res = await deleteFileImpl(fakeCtx(), { fileId: "file-1" }, fakeDeps({ delete: del }));

    expect(del).toHaveBeenCalledWith("file-1");
    expect(res).toEqual({ id: "file-1", deleted: true });
  });
});
