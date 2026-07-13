// Public JSON-serializable DTOs for the Twilio task pack.
//
// No `twilio` SDK type ever appears in a task signature (ADR-0003): the client
// maps SDK instances into these plain shapes and back. `Date` values from the
// SDK are converted to ISO 8601 strings so nothing non-JSON (Date, Buffer,
// stream, bigint, Response) crosses a task boundary.

export type MessageStatus =
  | "accepted"
  | "scheduled"
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "read"
  | "undelivered"
  | "failed"
  | "canceled"
  | "receiving"
  | "received";

export interface TwilioMessage {
  sid: string;
  from: string;
  to: string;
  body: string;
  status: MessageStatus;
  direction: string;
  errorCode: number | null;
  errorMessage: string | null;
  dateCreated: string | null;
  dateUpdated: string | null;
  dateSent: string | null;
  numSegments: string;
  price: string | null;
  priceUnit: string | null;
}

export interface SendMessageInput {
  to: string;
  body: string;
  from?: string;
  messagingServiceSid?: string;
  mediaUrls?: string[];
  statusCallback?: string;
  sendAt?: string;
}

export interface GetMessageInput {
  messageSid: string;
}

export interface ListMessagesInput {
  to?: string;
  from?: string;
  dateSentAfter?: string;
  dateSentBefore?: string;
  pageSize?: number;
  pageToken?: string;
}

export interface MessagePage {
  messages: TwilioMessage[];
  nextPageToken: string | null;
}

export interface AwaitMessageDeliveryInput {
  messageSid: string;
  target: "sent" | "delivered" | "read";
}

export interface CancelScheduledMessageInput {
  messageSid: string;
}

export interface CancelScheduledMessageResult {
  message: TwilioMessage;
  canceled: true;
}

export interface ReplyToConversationInput {
  conversationSid: string;
  author: string;
  body: string;
  serviceSid?: string;
}

export interface ConversationMessage {
  sid: string;
  conversationSid: string;
  author: string;
  body: string;
  index: number;
  createdAt: string | null;
}

export interface ListConversationMessagesInput {
  conversationSid: string;
  serviceSid?: string;
  order?: "asc" | "desc";
  pageSize?: number;
  pageToken?: string;
}

export interface ConversationMessagePage {
  messages: ConversationMessage[];
  nextPageToken: string | null;
}

export interface StartVerificationInput {
  to: string;
  channel: "sms" | "call" | "whatsapp" | "email";
  serviceSid?: string;
  locale?: string;
  customFriendlyName?: string;
}

export interface Verification {
  sid: string;
  to: string;
  channel: string;
  status: "pending" | "approved" | "canceled";
  valid: boolean;
}

export interface CheckVerificationInput {
  to: string;
  code: string;
  serviceSid?: string;
}

export interface VerifyWebhookInput {
  url: string;
  signature: string;
  rawBody: string;
  contentType: "application/json" | "application/x-www-form-urlencoded";
}

export interface VerifyWebhookResult {
  valid: boolean;
}
