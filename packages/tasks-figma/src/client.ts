import type { FigmaComment, FigmaFile } from "./types.js";

/**
 * The slice of Figma the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation is `fetch`-backed. Every
 * method returns a JSON-serializable DTO — never a raw Figma API response.
 */
export interface FigmaPort {
  getFile(fileKey: string): Promise<FigmaFile>;
  exportImage(
    fileKey: string,
    nodeId: string,
    format: string,
    scale: number,
  ): Promise<{ url: string }>;
  listComments(fileKey: string): Promise<FigmaComment[]>;
}

export interface FigmaDeps {
  figma: FigmaPort;
}

/** Minimal fetch shape the Figma port uses (JSON responses). */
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

/** Shape of a raw Figma file as returned by GET /files/{fileKey}. */
interface RawFigmaFile {
  name?: string;
  lastModified?: string;
  version?: string;
  document?: { name?: string };
}

/** Flatten a raw Figma file into our JSON-serializable DTO. */
export function toFigmaFile(raw: RawFigmaFile): FigmaFile {
  return {
    name: raw.name ?? "",
    lastModified: raw.lastModified ?? "",
    version: raw.version ?? "",
    documentName: raw.document?.name ?? "",
  };
}

/** Shape of a raw Figma comment as returned by GET /files/{fileKey}/comments. */
interface RawFigmaComment {
  id?: string;
  message?: string;
  user?: { handle?: string };
  created_at?: string;
  resolved_at?: string | null;
}

/** Flatten a raw Figma comment into our JSON-serializable DTO. */
export function toFigmaComment(raw: RawFigmaComment): FigmaComment {
  return {
    id: raw.id ?? "",
    message: raw.message ?? "",
    user: raw.user?.handle ?? "",
    createdAt: raw.created_at ?? "",
    resolved: raw.resolved_at != null,
  };
}

/**
 * Default Figma port backed by the REST API (`https://api.figma.com/v1`).
 *
 * The token is read lazily on first call (never at import) per ADR-0007, so
 * importing the package does not require `FIGMA_TOKEN`. A non-2xx response
 * throws a clear error so the durable task retry fires (ADR-0005); vendor-side
 * retries do not exist for raw `fetch`.
 */
export function figmaFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): FigmaPort {
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.FIGMA_TOKEN;
    if (!t) {
      throw new Error(
        "FIGMA_TOKEN is required for the figma.* tasks " +
          "(figma.getFile, figma.exportFrame, figma.listComments).",
      );
    }
    return t;
  };

  const baseUrl = "https://api.figma.com/v1";

  const call = async (path: string): Promise<any> => {
    const res = await doFetch(`${baseUrl}${path}`, {
      method: "GET",
      headers: {
        "X-Figma-Token": token(),
        "content-type": "application/json",
      },
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Figma API ${path} failed: ${res.status} ${detail}`.trim());
    }
    return res.json();
  };

  return {
    async getFile(fileKey) {
      const data = await call(`/files/${encodeURIComponent(fileKey)}`);
      return toFigmaFile(data);
    },

    async exportImage(fileKey, nodeId, format, scale) {
      const params = new URLSearchParams();
      params.set("ids", nodeId);
      params.set("format", format);
      params.set("scale", String(scale));
      const data = await call(
        `/images/${encodeURIComponent(fileKey)}?${params.toString()}`,
      );
      if (data?.err) {
        throw new Error(`Figma image export failed: ${data.err}`);
      }
      const url = data?.images?.[nodeId];
      if (!url) {
        throw new Error(`Figma image export returned no url for node ${nodeId}`);
      }
      return { url };
    },

    async listComments(fileKey) {
      const data = await call(
        `/files/${encodeURIComponent(fileKey)}/comments`,
      );
      const rows: RawFigmaComment[] = Array.isArray(data?.comments)
        ? data.comments
        : [];
      return rows.map(toFigmaComment);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: FigmaDeps = { figma: figmaFetchPort() };
