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

/** GET /files/{id}?fields=… — fetch a single file's metadata. */
export interface GetFileInput {
  fileId: string;
}

/** GET /files/{id}?alt=media — download a file's raw bytes as text. */
export interface DownloadInput {
  fileId: string;
}

export interface DownloadResult {
  fileId: string;
  /** Raw file content as a UTF-8 string. */
  content: string;
}

/** POST /files/{id}/permissions — grant access to a file. */
export interface ShareInput {
  fileId: string;
  /** Permission role, e.g. "reader", "commenter", "writer", "owner". */
  role: string;
  /** Grantee type, e.g. "user", "group", "domain", "anyone". */
  type: string;
  /** Email of the grantee; required for "user"/"group" grants. */
  emailAddress?: string;
}

export interface ShareResult {
  permissionId: string;
  role: string;
  type: string;
}

/** POST /files (mimeType = folder) — create a folder. */
export interface CreateFolderInput {
  name: string;
  /** Optional parent folder id. */
  parentId?: string;
}

/** PATCH /files/{id}?addParents=&removeParents= — move a file between folders. */
export interface MoveInput {
  fileId: string;
  /** Comma-separated parent folder ids to add. */
  addParents?: string;
  /** Comma-separated parent folder ids to remove. */
  removeParents?: string;
}

/** POST /files/{id}/copy — duplicate a file. */
export interface CopyInput {
  fileId: string;
  /** Optional name for the copy; defaults to Drive's "Copy of …". */
  name?: string;
}

/** DELETE /files/{id} — permanently delete a file. */
export interface DeleteInput {
  fileId: string;
}

export interface DeleteResult {
  id: string;
  deleted: true;
}
