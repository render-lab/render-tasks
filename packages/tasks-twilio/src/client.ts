import twilio, { type Twilio as TwilioClient } from "twilio";
import type {
  CheckVerificationInput,
  ConversationMessage,
  ConversationMessagePage,
  ListConversationMessagesInput,
  ListMessagesInput,
  MessagePage,
  MessageStatus,
  ReplyToConversationInput,
  SendMessageInput,
  StartVerificationInput,
  TwilioMessage,
  Verification,
} from "./types.js";

/**
 * The slice of Twilio the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps the official
 * `twilio` helper library with `autoRetry: false` (the durable task retry is
 * the single source of truth — ADR-0005). Only JSON DTOs cross this boundary —
 * no `twilio` SDK instance escapes (ADR-0003).
 */
export interface TwilioPort {
  sendMessage(input: SendMessageInput): Promise<TwilioMessage>;
  getMessage(messageSid: string): Promise<TwilioMessage>;
  listMessages(input: ListMessagesInput): Promise<MessagePage>;
  cancelScheduledMessage(messageSid: string): Promise<TwilioMessage>;
  replyToConversation(input: ReplyToConversationInput): Promise<ConversationMessage>;
  listConversationMessages(
    input: ListConversationMessagesInput,
  ): Promise<ConversationMessagePage>;
  startVerification(input: StartVerificationInput): Promise<Verification>;
  checkVerification(input: CheckVerificationInput): Promise<Verification>;
}

export interface TwilioDeps {
  twilio: TwilioPort;
  /** Reads `TWILIO_AUTH_TOKEN` lazily; used only by webhook signature verification. */
  authToken: () => string;
}

/** Factory seam so tests inject a structural fake instead of constructing the SDK. */
export type TwilioClientFactory = (
  accountSid: string,
  authToken: string,
  options: { autoRetry: false },
) => TwilioClient;

export interface TwilioSdkPortOptions {
  env?: NodeJS.ProcessEnv;
  clientFactory?: TwilioClientFactory;
}

// --- Structural SDK seam --------------------------------------------------
//
// `TwilioSdk` names only the exact `twilio` methods/shapes this port calls,
// described by package-local shapes rather than the SDK's generic/overloaded
// types. This keeps injected test fakes trivial and stops any `twilio` type
// from leaking out of `client.ts`. Deliberately absent: every `.list()`
// convenience auto-paginator — each task returns one explicit `.page()` so the
// durable workflow owns pagination.

interface SdkMessageInstance {
  sid: string;
  from: string | null;
  to: string | null;
  body: string | null;
  status: string;
  direction: string | null;
  errorCode: number | null;
  errorMessage: string | null;
  dateCreated: Date | null;
  dateUpdated: Date | null;
  dateSent: Date | null;
  numSegments: string | null;
  price: string | null;
  priceUnit: string | null;
}

interface SdkConversationMessageInstance {
  sid: string;
  conversationSid: string | null;
  author: string | null;
  body: string | null;
  index: number;
  dateCreated: Date | null;
}

interface SdkVerificationInstance {
  sid: string;
  to: string;
  channel: string;
  status: string;
  valid: boolean;
}

interface SdkPage<T> {
  instances: T[];
  nextPageUrl?: string;
}

interface SdkMessageContext {
  fetch(): Promise<SdkMessageInstance>;
  update(params: Record<string, unknown>): Promise<SdkMessageInstance>;
}
interface SdkMessageList {
  (messageSid: string): SdkMessageContext;
  create(params: Record<string, unknown>): Promise<SdkMessageInstance>;
  page(params?: Record<string, unknown>): Promise<SdkPage<SdkMessageInstance>>;
}
interface SdkConversationMessages {
  create(params: Record<string, unknown>): Promise<SdkConversationMessageInstance>;
  page(params?: Record<string, unknown>): Promise<SdkPage<SdkConversationMessageInstance>>;
}
interface SdkConversationContext {
  messages: SdkConversationMessages;
}
interface SdkConversationList {
  (conversationSid: string): SdkConversationContext;
}
interface SdkConversationServiceContext {
  conversations: SdkConversationList;
}
interface SdkConversationServiceList {
  (serviceSid: string): SdkConversationServiceContext;
}
interface SdkVerificationList {
  create(params: Record<string, unknown>): Promise<SdkVerificationInstance>;
}
interface SdkVerificationCheckList {
  create(params: Record<string, unknown>): Promise<SdkVerificationInstance>;
}
interface SdkVerifyServiceContext {
  verifications: SdkVerificationList;
  verificationChecks: SdkVerificationCheckList;
}
interface SdkVerifyServiceList {
  (serviceSid: string): SdkVerifyServiceContext;
}

export interface TwilioSdk {
  messages: SdkMessageList;
  conversations: {
    v1: {
      services: SdkConversationServiceList;
      conversations: SdkConversationList;
    };
  };
  verify: {
    v2: {
      services: SdkVerifyServiceList;
    };
  };
}

// --- Mapping helpers ------------------------------------------------------

/** Convert an SDK `Date` (or nullish) to an ISO 8601 string, never a `Date`. */
function toIso(value: Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const MESSAGE_STATUSES: ReadonlySet<MessageStatus> = new Set<MessageStatus>([
  "accepted",
  "scheduled",
  "queued",
  "sending",
  "sent",
  "delivered",
  "read",
  "undelivered",
  "failed",
  "canceled",
  "receiving",
  "received",
]);

/** Validate a raw SDK status string against the closed DTO union. */
function normalizeMessageStatus(status: string): MessageStatus {
  if (MESSAGE_STATUSES.has(status as MessageStatus)) return status as MessageStatus;
  throw new Error(`Twilio returned an unrecognized message status: ${status}`);
}

function normalizeVerificationStatus(status: string): Verification["status"] {
  switch (status) {
    case "pending":
    case "approved":
    case "canceled":
      return status;
    default:
      throw new Error(`Twilio returned an unrecognized verification status: ${status}`);
  }
}

/** Extract only the opaque `PageToken` query parameter from an SDK next-page URL. */
function pageTokenFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).searchParams.get("PageToken");
  } catch {
    return null;
  }
}

function mapMessage(m: SdkMessageInstance): TwilioMessage {
  return {
    sid: m.sid,
    from: m.from ?? "",
    to: m.to ?? "",
    body: m.body ?? "",
    status: normalizeMessageStatus(m.status),
    direction: m.direction ?? "",
    errorCode: m.errorCode ?? null,
    errorMessage: m.errorMessage ?? null,
    dateCreated: toIso(m.dateCreated),
    dateUpdated: toIso(m.dateUpdated),
    dateSent: toIso(m.dateSent),
    numSegments: m.numSegments ?? "",
    price: m.price ?? null,
    priceUnit: m.priceUnit ?? null,
  };
}

function mapConversationMessage(
  m: SdkConversationMessageInstance,
  conversationSid: string,
): ConversationMessage {
  return {
    sid: m.sid,
    conversationSid: m.conversationSid ?? conversationSid,
    author: m.author ?? "",
    body: m.body ?? "",
    index: m.index,
    createdAt: toIso(m.dateCreated),
  };
}

function mapVerification(v: SdkVerificationInstance): Verification {
  return {
    sid: v.sid,
    to: v.to,
    channel: v.channel,
    status: normalizeVerificationStatus(v.status),
    valid: v.valid,
  };
}

// --- Input validation -----------------------------------------------------

function resolvePageSize(pageSize: number | undefined): number {
  if (pageSize === undefined) return 50;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1_000) {
    throw new Error(`pageSize must be an integer between 1 and 1000; got ${pageSize}.`);
  }
  return pageSize;
}

function validateSend(input: SendMessageInput): void {
  const hasFrom = input.from !== undefined && input.from !== "";
  const hasService =
    input.messagingServiceSid !== undefined && input.messagingServiceSid !== "";
  if (hasFrom === hasService) {
    throw new Error(
      "sendMessage requires exactly one of `from` and `messagingServiceSid`.",
    );
  }
  if (input.sendAt !== undefined) {
    if (!hasService) {
      throw new Error("Scheduling a message requires `messagingServiceSid`.");
    }
    if (Number.isNaN(Date.parse(input.sendAt))) {
      throw new Error(`sendAt must be an ISO 8601 timestamp; got ${input.sendAt}.`);
    }
  }
}

/** A `twilio` `RestException` carries a numeric HTTP `status`. */
function isRestException(err: unknown): boolean {
  return (
    err !== null && typeof err === "object" && typeof (err as { status?: unknown }).status === "number"
  );
}

// --- Default SDK-backed port ---------------------------------------------

/** Default factory: constructs the real `twilio` client lazily with retries off. */
const defaultClientFactory: TwilioClientFactory = (accountSid, authToken, options) =>
  twilio(accountSid, authToken, options);

/**
 * Default Twilio port backed by the `twilio` helper library. `TWILIO_ACCOUNT_SID`
 * and `TWILIO_AUTH_TOKEN` are read lazily on the first port call (never at
 * import), so pulling in the package for one task doesn't require the
 * credentials up front (ADR-0007). Service SIDs come from each input, with lazy
 * environment fallbacks for Conversations (`TWILIO_CONVERSATIONS_SERVICE_SID`)
 * and Verify (`TWILIO_VERIFY_SERVICE_SID`).
 */
export function twilioSdkPort(options: TwilioSdkPortOptions = {}): TwilioPort {
  const env = options.env ?? process.env;
  const factory = options.clientFactory ?? defaultClientFactory;
  let sdk: TwilioSdk | undefined;

  const getSdk = (): TwilioSdk => {
    if (!sdk) {
      const accountSid = env.TWILIO_ACCOUNT_SID;
      const authToken = env.TWILIO_AUTH_TOKEN;
      if (!accountSid) {
        throw new Error(
          "TWILIO_ACCOUNT_SID is not set. Twilio tasks read it lazily on first use; set it in the environment.",
        );
      }
      if (!authToken) {
        throw new Error(
          "TWILIO_AUTH_TOKEN is not set. Twilio tasks read it lazily on first use; set it in the environment.",
        );
      }
      // The real `twilio` client satisfies the methods `TwilioSdk` names; its
      // generic overloads don't line up structurally, so we assert the seam
      // here — the one place the concrete SDK meets the port.
      sdk = factory(accountSid, authToken, { autoRetry: false }) as unknown as TwilioSdk;
    }
    return sdk;
  };

  const conversationMessages = (
    conversationSid: string,
    serviceSid: string | undefined,
  ): SdkConversationMessages => {
    const v1 = getSdk().conversations.v1;
    return serviceSid
      ? v1.services(serviceSid).conversations(conversationSid).messages
      : v1.conversations(conversationSid).messages;
  };

  const resolveVerifyService = (serviceSid: string | undefined): string => {
    const sid = serviceSid ?? env.TWILIO_VERIFY_SERVICE_SID;
    if (!sid) {
      throw new Error(
        "Twilio Verify requires a service SID. Pass `serviceSid` or set TWILIO_VERIFY_SERVICE_SID.",
      );
    }
    return sid;
  };

  return {
    async sendMessage(input) {
      validateSend(input);
      const params: Record<string, unknown> = { to: input.to, body: input.body };
      if (input.from) params.from = input.from;
      if (input.messagingServiceSid) params.messagingServiceSid = input.messagingServiceSid;
      if (input.mediaUrls) params.mediaUrl = input.mediaUrls;
      if (input.statusCallback) params.statusCallback = input.statusCallback;
      if (input.sendAt) {
        params.scheduleType = "fixed";
        params.sendAt = new Date(input.sendAt);
      }
      return mapMessage(await getSdk().messages.create(params));
    },

    async getMessage(messageSid) {
      return mapMessage(await getSdk().messages(messageSid).fetch());
    },

    async listMessages(input) {
      const params: Record<string, unknown> = { pageSize: resolvePageSize(input.pageSize) };
      if (input.to) params.to = input.to;
      if (input.from) params.from = input.from;
      if (input.dateSentAfter) params.dateSentAfter = new Date(input.dateSentAfter);
      if (input.dateSentBefore) params.dateSentBefore = new Date(input.dateSentBefore);
      if (input.pageToken) params.pageToken = input.pageToken;
      const page = await getSdk().messages.page(params);
      return {
        messages: page.instances.map(mapMessage),
        nextPageToken: pageTokenFromUrl(page.nextPageUrl),
      };
    },

    async cancelScheduledMessage(messageSid) {
      try {
        return mapMessage(await getSdk().messages(messageSid).update({ status: "canceled" }));
      } catch (err) {
        // Already-terminal convergence: if the message is already canceled, a
        // repeated cancel is a success, not a failure. Read it back and confirm.
        if (!isRestException(err)) throw err;
        const current = mapMessage(await getSdk().messages(messageSid).fetch());
        if (current.status === "canceled") return current;
        throw err;
      }
    },

    async replyToConversation(input) {
      const messages = conversationMessages(
        input.conversationSid,
        input.serviceSid ?? env.TWILIO_CONVERSATIONS_SERVICE_SID,
      );
      const created = await messages.create({ author: input.author, body: input.body });
      return mapConversationMessage(created, input.conversationSid);
    },

    async listConversationMessages(input) {
      const messages = conversationMessages(
        input.conversationSid,
        input.serviceSid ?? env.TWILIO_CONVERSATIONS_SERVICE_SID,
      );
      const params: Record<string, unknown> = { pageSize: resolvePageSize(input.pageSize) };
      if (input.order) params.order = input.order;
      if (input.pageToken) params.pageToken = input.pageToken;
      const page = await messages.page(params);
      return {
        messages: page.instances.map((m) => mapConversationMessage(m, input.conversationSid)),
        nextPageToken: pageTokenFromUrl(page.nextPageUrl),
      };
    },

    async startVerification(input) {
      const serviceSid = resolveVerifyService(input.serviceSid);
      const params: Record<string, unknown> = { to: input.to, channel: input.channel };
      if (input.locale) params.locale = input.locale;
      if (input.customFriendlyName) params.customFriendlyName = input.customFriendlyName;
      const verification = await getSdk().verify.v2.services(serviceSid).verifications.create(
        params,
      );
      return mapVerification(verification);
    },

    async checkVerification(input) {
      const serviceSid = resolveVerifyService(input.serviceSid);
      const check = await getSdk()
        .verify.v2.services(serviceSid)
        .verificationChecks.create({ to: input.to, code: input.code });
      return mapVerification(check);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: TwilioDeps = {
  twilio: twilioSdkPort(),
  authToken: () => {
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (!token) {
      throw new Error(
        "TWILIO_AUTH_TOKEN is not set. Twilio webhook verification reads it lazily on first use; set it in the environment.",
      );
    }
    return token;
  },
};
