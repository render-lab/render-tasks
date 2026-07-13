// JSON-serializable DTOs for the zendesk.* tasks (ADR-0003). No Zendesk API
// response shape crosses a task boundary directly — client.ts maps every raw
// snake_case payload into one of these types. Nothing here is a vendor SDK
// object, Date, Buffer, stream, bigint, or raw Response.

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export type TicketStatus = "new" | "open" | "pending" | "hold" | "solved" | "closed";

export interface ZendeskTicket {
  id: number;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: "urgent" | "high" | "normal" | "low" | null;
  requesterId: number | null;
  assigneeId: number | null;
  organizationId: number | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  customFields: { id: number; value: Json }[];
}
export interface ZendeskComment {
  id: number;
  authorId: number;
  body: string;
  public: boolean;
  createdAt: string;
}
export interface GetTicketInput {
  ticketId: number;
}
export interface SearchTicketsInput {
  query: string;
  pageSize?: number;
  afterCursor?: string;
}
export interface TicketPage {
  tickets: ZendeskTicket[];
  nextCursor: string | null;
  hasMore: boolean;
}
export interface CreateTicketInput {
  subject: string;
  comment: { body: string; public?: boolean };
  requester?: { email: string; name?: string };
  priority?: "urgent" | "high" | "normal" | "low";
  tags?: string[];
  customFields?: { id: number; value: Json }[];
}
export interface CreateTicketResult {
  ticket: ZendeskTicket;
}
export interface TicketPatch {
  status?: Exclude<TicketStatus, "closed">;
  priority?: "urgent" | "high" | "normal" | "low" | null;
  assigneeId?: number | null;
  tags?: string[];
  customFields?: { id: number; value: Json }[];
}
export interface UpdateTicketInput {
  ticketId: number;
  updatedAt: string;
  patch: TicketPatch;
}
export interface UpdateTicketResult {
  ticket: ZendeskTicket;
}
export interface ReplyToTicketInput {
  ticketId: number;
  body: string;
  public?: boolean;
  authorId?: number;
}
export interface ReplyToTicketResult {
  ticket: ZendeskTicket;
}
export interface ListTicketCommentsInput {
  ticketId: number;
  pageSize?: number;
  afterCursor?: string;
}
export interface CommentPage {
  comments: ZendeskComment[];
  nextCursor: string | null;
  hasMore: boolean;
}
export interface BulkTicketUpdate {
  id: number;
  updatedAt: string;
  patch: TicketPatch;
}
export interface StartBulkUpdateInput {
  tickets: BulkTicketUpdate[];
}
export interface ZendeskJobRef {
  id: string;
  status: "queued" | "working" | "completed" | "failed" | "killed";
}
export interface ZendeskJob extends ZendeskJobRef {
  total: number;
  progress: number;
  results: Json[];
  message: string | null;
}
export interface GetJobStatusInput {
  jobId: string;
}
export interface AwaitJobInput extends GetJobStatusInput {}
export type IncrementalExportTicketsInput =
  | { startTime: number; cursor?: never }
  | { startTime?: never; cursor: string };
export interface IncrementalTicketPage {
  tickets: ZendeskTicket[];
  nextCursor: string;
  endOfStream: boolean;
}
export interface VerifyWebhookInput {
  rawBody: string;
  signature: string;
  timestamp: string;
  maxAgeSeconds?: number;
}
export interface VerifyWebhookResult {
  valid: boolean;
}
