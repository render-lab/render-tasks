import {
  createHttpClient,
  googleAccessToken,
  type FetchLike,
} from "@render-lab/tasks-core";
import type { DriveFile } from "./types.js";

export type { FetchLike };

/**
 * The slice of Google Drive the tasks need. Impls depend on this port so they
 * can be unit-tested with a fake; the default implementation is `fetch`-backed.
 * Every method returns a JSON-serializable DTO — never a raw Drive API response.
 */
export interface DrivePort {
  upload(
    name: string,
    content: string,
    mimeType: string,
    parentId?: string,
  ): Promise<{ id: string; webViewLink: string }>;
  search(query: string, limit?: number): Promise<DriveFile[]>;
  export(fileId: string, mimeType: string): Promise<{ content: string }>;
  getFile(fileId: string): Promise<DriveFile>;
  download(fileId: string): Promise<{ content: string }>;
  share(
    fileId: string,
    role: string,
    type: string,
    emailAddress?: string,
  ): Promise<{ permissionId: string; role: string; type: string }>;
  createFolder(name: string, parentId?: string): Promise<DriveFile>;
  move(
    fileId: string,
    addParents?: string,
    removeParents?: string,
  ): Promise<DriveFile>;
  copy(fileId: string, name?: string): Promise<DriveFile>;
  delete(fileId: string): Promise<{ id: string; deleted: true }>;
}

export interface DriveDeps {
  drive: DrivePort;
}

/** Shape of a raw Drive file as returned by the REST API. */
interface RawDriveFile {
  id?: string;
  name?: string;
  mimeType?: string;
  webViewLink?: string;
}

/** Flatten a raw Drive file into our JSON-serializable DTO. */
export function toDriveFile(raw: RawDriveFile): DriveFile {
  return {
    id: raw.id ?? "",
    name: raw.name ?? "",
    mimeType: raw.mimeType ?? "",
    webViewLink: raw.webViewLink ?? "",
  };
}

/**
 * Default Drive port backed by the REST API (`https://www.googleapis.com`).
 *
 * The OAuth access token is read lazily on first call (never at import) per
 * ADR-0007, so importing the package does not require `GOOGLE_ACCESS_TOKEN`. A
 * non-2xx response throws a clear error so the durable task retry fires
 * (ADR-0005); vendor-side retries do not exist for raw `fetch`.
 *
 * OAuth token acquisition is out of scope for this POC — the caller supplies a
 * pre-issued access token via `GOOGLE_ACCESS_TOKEN`.
 */
export function driveFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): DrivePort {
  const env = opts.env ?? process.env;

  /**
   * Access token for the gdrive.* tasks.
   *
   * GOOGLE_ACCESS_TOKEN still takes precedence, so an existing deployment is
   * unaffected. Otherwise a token is minted from
   * GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET/GOOGLE_REFRESH_TOKEN and cached until
   * shortly before it expires - a pre-issued token lasts about an hour, which
   * does not survive a scheduled workflow.
   */
  const token = googleAccessToken({ env, fetchImpl: opts.fetchImpl });

  // One client for both the API host and the upload host — they share a base
  // (`https://www.googleapis.com`) and differ only by path.
  const { call } = createHttpClient({
    baseUrl: "https://www.googleapis.com",
    auth: async () => ({ authorization: `Bearer ${await token()}` }),
    label: "Google Drive",
    fetchImpl: opts.fetchImpl,
  });

  return {
    async upload(name, content, mimeType, parentId) {
      const boundary = "render-tasks-gdrive-boundary";
      const metadata: { name: string; mimeType: string; parents?: string[] } = {
        name,
        mimeType,
      };
      if (parentId !== undefined) metadata.parents = [parentId];

      const body =
        `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: ${mimeType}\r\n\r\n` +
        `${content}\r\n` +
        `--${boundary}--`;

      // A pre-built multipart body: send it verbatim with the matching content-type.
      const data = await call(
        "/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink",
        {
          method: "POST",
          rawBody: body,
          headers: { "content-type": `multipart/related; boundary=${boundary}` },
        },
      );
      return { id: data.id ?? "", webViewLink: data.webViewLink ?? "" };
    },

    async search(query, limit) {
      const params = new URLSearchParams();
      params.set("q", query);
      params.set("fields", "files(id,name,mimeType,webViewLink)");
      if (limit !== undefined) params.set("pageSize", String(limit));
      const data = await call(`/drive/v3/files?${params.toString()}`);
      const rows: RawDriveFile[] = Array.isArray(data?.files) ? data.files : [];
      return rows.map(toDriveFile);
    },

    async export(fileId, mimeType) {
      const params = new URLSearchParams({ mimeType });
      // The export endpoint returns the file bytes, not JSON.
      const content: string = await call(
        `/drive/v3/files/${fileId}/export?${params.toString()}`,
        { responseType: "text" },
      );
      return { content };
    },

    async getFile(fileId) {
      const data = await call(
        `/drive/v3/files/${fileId}?fields=id,name,mimeType,webViewLink`,
      );
      return toDriveFile(data);
    },

    async download(fileId) {
      // alt=media returns the raw file bytes, not JSON.
      const content: string = await call(
        `/drive/v3/files/${fileId}?alt=media`,
        { responseType: "text" },
      );
      return { content };
    },

    async share(fileId, role, type, emailAddress) {
      const body: { role: string; type: string; emailAddress?: string } = {
        role,
        type,
      };
      if (emailAddress !== undefined) body.emailAddress = emailAddress;
      const data = await call(`/drive/v3/files/${fileId}/permissions`, {
        method: "POST",
        body,
      });
      return {
        permissionId: data.id ?? "",
        role: data.role ?? "",
        type: data.type ?? "",
      };
    },

    async createFolder(name, parentId) {
      const body: { name: string; mimeType: string; parents?: string[] } = {
        name,
        mimeType: "application/vnd.google-apps.folder",
      };
      if (parentId !== undefined) body.parents = [parentId];
      const data = await call(
        "/drive/v3/files?fields=id,name,mimeType,webViewLink",
        { method: "POST", body },
      );
      return toDriveFile(data);
    },

    async move(fileId, addParents, removeParents) {
      const params = new URLSearchParams();
      if (addParents !== undefined) params.set("addParents", addParents);
      if (removeParents !== undefined)
        params.set("removeParents", removeParents);
      params.set("fields", "id,name,mimeType,webViewLink");
      const data = await call(
        `/drive/v3/files/${fileId}?${params.toString()}`,
        { method: "PATCH" },
      );
      return toDriveFile(data);
    },

    async copy(fileId, name) {
      const body: { name?: string } = {};
      if (name !== undefined) body.name = name;
      const data = await call(
        `/drive/v3/files/${fileId}/copy?fields=id,name,mimeType,webViewLink`,
        { method: "POST", body },
      );
      return toDriveFile(data);
    },

    async delete(fileId) {
      // A successful delete is 204 No Content — read it as text (empty body).
      await call(`/drive/v3/files/${fileId}`, {
        method: "DELETE",
        responseType: "text",
      });
      return { id: fileId, deleted: true };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: DriveDeps = { drive: driveFetchPort() };
