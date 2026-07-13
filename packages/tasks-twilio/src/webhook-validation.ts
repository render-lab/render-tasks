import twilio from "twilio";
import type { VerifyWebhookInput } from "./types.js";

/**
 * The exact slice of Twilio's official request-validation helpers the pack
 * needs, described as an injectable interface so tests can supply deterministic
 * validators instead of reproducing Twilio's HMAC-SHA1 signing algorithm. The
 * default validators are top-level imports from the `twilio` helper library — no
 * client is constructed and no credential is read to obtain them.
 */
export interface TwilioValidators {
  validateRequest(
    authToken: string,
    signature: string,
    url: string,
    params: Record<string, string>,
  ): boolean;
  validateRequestWithBody(
    authToken: string,
    signature: string,
    url: string,
    rawBody: string,
  ): boolean;
}

/** Default validators backed by the official `twilio` helper functions. */
export const defaultTwilioValidators: TwilioValidators = {
  validateRequest: (authToken, signature, url, params) =>
    twilio.validateRequest(authToken, signature, url, params),
  validateRequestWithBody: (authToken, signature, url, rawBody) =>
    twilio.validateRequestWithBody(authToken, signature, url, rawBody),
};

/**
 * Parse an `application/x-www-form-urlencoded` body into the flat parameter map
 * Twilio signs. Every key is included; a repeated key keeps its last value,
 * matching how Twilio's own validators read Express `req.body`.
 */
export function parseFormParams(rawBody: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(rawBody)) {
    params[key] = value;
  }
  return params;
}

/**
 * Validate an inbound Twilio request against `X-Twilio-Signature`. Twilio signs
 * two ways depending on the request encoding:
 *
 * - form-encoded: the signature is over the canonical URL plus every POST
 *   parameter, so we parse the body and call `validateRequest`;
 * - JSON: the signature is over the URL (whose query string carries a
 *   `bodySHA256`) plus the untouched raw body, so we call
 *   `validateRequestWithBody`.
 *
 * Fails closed when the signature or auth token is missing.
 */
export function verifyTwilioRequest(
  input: VerifyWebhookInput,
  authToken: string,
  validators: TwilioValidators = defaultTwilioValidators,
): boolean {
  if (!input.signature || !authToken) return false;
  switch (input.contentType) {
    case "application/x-www-form-urlencoded":
      return validators.validateRequest(
        authToken,
        input.signature,
        input.url,
        parseFormParams(input.rawBody),
      );
    case "application/json":
      return validators.validateRequestWithBody(
        authToken,
        input.signature,
        input.url,
        input.rawBody,
      );
    default: {
      const exhaustive: never = input.contentType;
      throw new Error(`Unsupported Twilio webhook content type: ${JSON.stringify(exhaustive)}`);
    }
  }
}
