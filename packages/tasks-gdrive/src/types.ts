// JSON-serializable DTOs for the gdrive.* tasks. Never return raw Google Drive
// API responses across a task boundary — map them to these shapes in the port.

/** A Drive file, flattened to the fields a workflow needs. */
export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  /** Web URL to open the file in the Drive UI. */
  webViewLink: string;
}

/** POST (multipart) /upload/drive/v3/files?uploadType=multipart */
export interface UploadInput {
  name: string;
  /** File contents as a UTF-8 string. */
  content: string;
  /** MIME type of the content; defaults to "text/plain". */
  mimeType?: string;
  /** Optional parent folder id. */
  parentId?: string;
}

export interface UploadResult {
  fileId: string;
  webViewLink: string;
}

/** GET /files?q= */
export interface SearchInput {
  /** Drive query string, e.g. "name contains 'brief' and trashed = false". */
  query: string;
  limit?: number;
}

/** GET /files/{id}/export?mimeType= — export a Doc/Sheet/Slide to text. */
export interface ExportInput {
  fileId: string;
  /** Target MIME type, e.g. "text/markdown" or "text/plain". */
  mimeType: string;
}

export interface ExportResult {
  fileId: string;
  content: string;
}
