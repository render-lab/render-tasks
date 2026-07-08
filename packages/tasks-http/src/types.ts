/** Any JSON-serializable value — the only shape allowed across a task boundary. */
export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [k: string]: Json };

/** Input for `http.request`. */
export interface RequestInput {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  headers?: Record<string, string>;
  query?: Record<string, string>;
  body?: Json | string;
  timeoutMs?: number;
}

/** Result of `http.request`. `json` is set only when the response is JSON. */
export interface RequestResult {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  body: string;
  json?: Json;
}

/** Input for `http.poll` — one fetch per attempt, evaluated against `until`. */
export interface PollInput {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  until: PollMatch;
  intervalHintMs?: number;
}

/** A declarative (JSON-serializable) predicate for `http.poll`. */
export interface PollMatch {
  status?: number;
  jsonEquals?: { path: string; value: Json };
}

/** Result of `http.poll` once the `until` predicate matches. */
export interface PollResult {
  status: number;
  body: string;
  json?: Json;
  matched: true;
}

/** Input for `http.webhookVerify`. */
export interface WebhookVerifyInput {
  payload: string;
  signature: string;
  secret: string;
  algorithm?: "sha256" | "sha1";
  scheme?: "hex" | "base64";
}

/** Result of `http.webhookVerify`. */
export interface WebhookVerifyResult {
  valid: boolean;
}
