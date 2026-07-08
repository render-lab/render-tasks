import type { DriveFile } from "./types.js";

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
}

export interface DriveDeps {
  drive: DrivePort;
}

/** Minimal fetch shape the Drive port uses (JSON + text responses). */
export type FetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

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
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const env = opts.env ?? process.env;

  const API_BASE = "https://www.googleapis.com/drive/v3";
  const UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3/files";

  const token = (): string => {
    const t = env.GOOGLE_ACCESS_TOKEN;
    if (!t) {
      throw new Error(
        "GOOGLE_ACCESS_TOKEN is required for the gdrive.* tasks " +
          "(gdrive.upload, gdrive.search, gdrive.export). " +
          "Supply a pre-issued OAuth access token; token acquisition is out of POC scope.",
      );
    }
    return t;
  };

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

      const res = await doFetch(
        `${UPLOAD_BASE}?uploadType=multipart&fields=id,webViewLink`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${token()}`,
            "content-type": `multipart/related; boundary=${boundary}`,
          },
          body,
        },
      );
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(
          `Google Drive upload failed: ${res.status} ${detail}`.trim(),
        );
      }
      const data = await res.json();
      return { id: data.id ?? "", webViewLink: data.webViewLink ?? "" };
    },

    async search(query, limit) {
      const params = new URLSearchParams();
      params.set("q", query);
      params.set("fields", "files(id,name,mimeType,webViewLink)");
      if (limit !== undefined) params.set("pageSize", String(limit));
      const res = await doFetch(`${API_BASE}/files?${params.toString()}`, {
        headers: { authorization: `Bearer ${token()}` },
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(
          `Google Drive search failed: ${res.status} ${detail}`.trim(),
        );
      }
      const data = await res.json();
      const rows: RawDriveFile[] = Array.isArray(data?.files) ? data.files : [];
      return rows.map(toDriveFile);
    },

    async export(fileId, mimeType) {
      const params = new URLSearchParams({ mimeType });
      const res = await doFetch(
        `${API_BASE}/files/${fileId}/export?${params.toString()}`,
        { headers: { authorization: `Bearer ${token()}` } },
      );
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(
          `Google Drive export failed: ${res.status} ${detail}`.trim(),
        );
      }
      return { content: await res.text() };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: DriveDeps = { drive: driveFetchPort() };
