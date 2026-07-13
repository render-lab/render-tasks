// @render-lab/tasks-twilio — durable Twilio tasks.
//
// Importing this module registers the twilio.* tasks (sendMessage, getMessage,
// listMessages, awaitMessageDelivery, cancelScheduledMessage,
// replyToConversation, listConversationMessages, startVerification,
// checkVerification, verifyWebhook) with the Workflows TaskRegistry as a side
// effect. The default port wraps the official `twilio` helper library with
// `autoRetry: false` (ADR-0005) and reads credentials lazily (ADR-0007). Only
// JSON DTOs cross a task boundary (ADR-0003). The `./webhooks` subpath is
// registration-free and is NOT re-exported here (ADR-0017).

export * from "./types.js";
export {
  twilioSdkPort,
  defaultDeps,
  type TwilioPort,
  type TwilioDeps,
  type TwilioClientFactory,
  type TwilioSdk,
  type TwilioSdkPortOptions,
} from "./client.js";
export {
  TWILIO_READ_RETRY,
  TWILIO_NO_RETRY,
  TWILIO_AWAIT_RETRY,
} from "./retry.js";
export {
  verifyTwilioRequest,
  defaultTwilioValidators,
  parseFormParams,
  type TwilioValidators,
} from "./webhook-validation.js";
export { sendMessage, sendMessageImpl } from "./sendMessage.js";
export { getMessage, getMessageImpl } from "./getMessage.js";
export { listMessages, listMessagesImpl } from "./listMessages.js";
export {
  awaitMessageDelivery,
  awaitMessageDeliveryImpl,
} from "./awaitMessageDelivery.js";
export {
  cancelScheduledMessage,
  cancelScheduledMessageImpl,
} from "./cancelScheduledMessage.js";
export {
  replyToConversation,
  replyToConversationImpl,
} from "./replyToConversation.js";
export {
  listConversationMessages,
  listConversationMessagesImpl,
} from "./listConversationMessages.js";
export { startVerification, startVerificationImpl } from "./startVerification.js";
export { checkVerification, checkVerificationImpl } from "./checkVerification.js";
export { verifyWebhook, verifyWebhookImpl } from "./verifyWebhook.js";
