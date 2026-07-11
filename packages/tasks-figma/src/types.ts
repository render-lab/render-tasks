// JSON-serializable DTOs for the figma.* tasks. Never return raw Figma API
// responses across a task boundary — map them to these shapes in the port.

/** A Figma file, flattened to the metadata a workflow needs. */
export interface FigmaFile {
  name: string;
  lastModified: string;
  version: string;
  /** Name of the file's root document node. */
  documentName: string;
}

/** GET /files/{fileKey} */
export interface GetFileInput {
  fileKey: string;
}

/** GET /images/{fileKey}?ids=&format=&scale= */
export interface ExportFrameInput {
  fileKey: string;
  nodeId: string;
  /** Output format; defaults to "png". */
  format?: "png" | "svg" | "jpg" | "pdf";
  /** Raster scale factor; defaults to 1. */
  scale?: number;
}

export interface ExportFrameResult {
  nodeId: string;
  url: string;
  format: string;
}

/** GET /files/{fileKey}/comments */
export interface ListCommentsInput {
  fileKey: string;
}

/** A comment on a Figma file, flattened to the fields a workflow needs. */
export interface FigmaComment {
  id: string;
  message: string;
  /** Handle of the comment author. */
  user: string;
  createdAt: string;
  resolved: boolean;
}

/**
 * Anchor for a new comment. A canvas position (`{ x, y }`) or a frame-relative
 * offset (`{ node_id, node_offset: { x, y } }`); passed to Figma verbatim.
 */
export type FigmaClientMeta = Record<string, unknown>;

/** POST /files/{fileKey}/comments */
export interface PostCommentInput {
  fileKey: string;
  message: string;
  /** Optional pin location for the comment. */
  clientMeta?: FigmaClientMeta;
}

/** A node in a Figma file, flattened to id/name/type. */
export interface FigmaNode {
  id: string;
  name: string;
  type: string;
}

/** GET /files/{fileKey}/nodes?ids= */
export interface GetFileNodesInput {
  fileKey: string;
  /** Node ids to fetch. */
  ids: string[];
}

export interface GetFileNodesResult {
  nodes: FigmaNode[];
}

/** GET /files/{fileKey}/components */
export interface GetComponentsInput {
  fileKey: string;
}

/** A published component in a Figma file. */
export interface FigmaComponent {
  key: string;
  name: string;
  /** Id of the node the component is defined by. */
  nodeId: string;
  description: string;
}

/** GET /files/{fileKey}/styles */
export interface GetStylesInput {
  fileKey: string;
}

/** A published style in a Figma file. */
export interface FigmaStyle {
  key: string;
  name: string;
  /** One of FILL, TEXT, EFFECT, GRID. */
  styleType: string;
}

/** GET /files/{fileKey}/versions */
export interface GetVersionsInput {
  fileKey: string;
}

/** A saved version in a file's history. */
export interface FigmaVersion {
  id: string;
  label: string;
  createdAt: string;
  /** Handle of the user who saved the version. */
  user: string;
}
