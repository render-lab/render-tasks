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
