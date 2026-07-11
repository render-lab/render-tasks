import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  FigmaClientMeta,
  FigmaComment,
  FigmaComponent,
  FigmaFile,
  FigmaNode,
  FigmaStyle,
  FigmaVersion,
} from "./types.js";

export type { FetchLike };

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
  postComment(
    fileKey: string,
    message: string,
    clientMeta?: FigmaClientMeta,
  ): Promise<FigmaComment>;
  getFileNodes(fileKey: string, ids: string[]): Promise<{ nodes: FigmaNode[] }>;
  getComponents(fileKey: string): Promise<FigmaComponent[]>;
  getStyles(fileKey: string): Promise<FigmaStyle[]>;
  getVersions(fileKey: string): Promise<FigmaVersion[]>;
}

export interface FigmaDeps {
  figma: FigmaPort;
}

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

/** Shape of a raw Figma node document (from GET /files/{fileKey}/nodes). */
interface RawFigmaNode {
  id?: string;
  name?: string;
  type?: string;
}

/** Flatten a raw Figma node's document into our id/name/type DTO. */
function toFigmaNode(raw: RawFigmaNode): FigmaNode {
  return {
    id: raw.id ?? "",
    name: raw.name ?? "",
    type: raw.type ?? "",
  };
}

/** Shape of a raw Figma component (from GET /files/{fileKey}/components). */
interface RawFigmaComponent {
  key?: string;
  name?: string;
  node_id?: string;
  description?: string;
}

/** Flatten a raw Figma component into our JSON-serializable DTO. */
function toFigmaComponent(raw: RawFigmaComponent): FigmaComponent {
  return {
    key: raw.key ?? "",
    name: raw.name ?? "",
    nodeId: raw.node_id ?? "",
    description: raw.description ?? "",
  };
}

/** Shape of a raw Figma style (from GET /files/{fileKey}/styles). */
interface RawFigmaStyle {
  key?: string;
  name?: string;
  style_type?: string;
}

/** Flatten a raw Figma style into our JSON-serializable DTO. */
function toFigmaStyle(raw: RawFigmaStyle): FigmaStyle {
  return {
    key: raw.key ?? "",
    name: raw.name ?? "",
    styleType: raw.style_type ?? "",
  };
}

/** Shape of a raw Figma version (from GET /files/{fileKey}/versions). */
interface RawFigmaVersion {
  id?: string;
  label?: string;
  created_at?: string;
  user?: { handle?: string };
}

/** Flatten a raw Figma version into our JSON-serializable DTO. */
function toFigmaVersion(raw: RawFigmaVersion): FigmaVersion {
  return {
    id: raw.id ?? "",
    label: raw.label ?? "",
    createdAt: raw.created_at ?? "",
    user: raw.user?.handle ?? "",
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

  const { call } = createHttpClient({
    baseUrl: "https://api.figma.com/v1",
    auth: () => ({ "X-Figma-Token": token() }),
    label: "Figma API",
    fetchImpl: opts.fetchImpl,
  });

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

    async postComment(fileKey, message, clientMeta) {
      const body: { message: string; client_meta?: FigmaClientMeta } = {
        message,
      };
      if (clientMeta !== undefined) {
        body.client_meta = clientMeta;
      }
      const data = await call(
        `/files/${encodeURIComponent(fileKey)}/comments`,
        { method: "POST", body },
      );
      return toFigmaComment(data ?? {});
    },

    async getFileNodes(fileKey, ids) {
      const params = new URLSearchParams();
      params.set("ids", ids.join(","));
      const data = await call(
        `/files/${encodeURIComponent(fileKey)}/nodes?${params.toString()}`,
      );
      const map = (data?.nodes ?? {}) as Record<
        string,
        { document?: RawFigmaNode } | null
      >;
      const nodes = ids
        .map((id) => map[id]?.document)
        .filter((doc): doc is RawFigmaNode => doc != null)
        .map(toFigmaNode);
      return { nodes };
    },

    async getComponents(fileKey) {
      const data = await call(
        `/files/${encodeURIComponent(fileKey)}/components`,
      );
      const rows: RawFigmaComponent[] = Array.isArray(data?.meta?.components)
        ? data.meta.components
        : [];
      return rows.map(toFigmaComponent);
    },

    async getStyles(fileKey) {
      const data = await call(
        `/files/${encodeURIComponent(fileKey)}/styles`,
      );
      const rows: RawFigmaStyle[] = Array.isArray(data?.meta?.styles)
        ? data.meta.styles
        : [];
      return rows.map(toFigmaStyle);
    },

    async getVersions(fileKey) {
      const data = await call(
        `/files/${encodeURIComponent(fileKey)}/versions`,
      );
      const rows: RawFigmaVersion[] = Array.isArray(data?.versions)
        ? data.versions
        : [];
      return rows.map(toFigmaVersion);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: FigmaDeps = { figma: figmaFetchPort() };
