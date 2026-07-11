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

/** Input for `http.graphql`. */
export interface GraphqlInput {
  url: string;
  query: string;
  variables?: { [k: string]: Json };
  headers?: Record<string, string>;
  operationName?: string;
}

/** Result of `http.graphql` — the GraphQL response envelope. */
export interface GraphqlResult {
  data?: Json;
  errors?: Json;
}

/** Input for `http.paginate` — follows `Link` `rel="next"` up to `maxPages`. */
export interface PaginateInput {
  url: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  maxPages?: number;
  itemsPath?: string;
}

/** Result of `http.paginate`. `items` is populated only when `itemsPath` is set. */
export interface PaginateResult {
  pages: Json[];
  items: Json[];
  count: number;
}

/** Input for `http.download`. */
export interface DownloadInput {
  url: string;
  headers?: Record<string, string>;
}

/** Result of `http.download` — the fetched body, base64-encoded. */
export interface DownloadResult {
  url: string;
  status: number;
  contentType: string;
  base64: string;
  bytes: number;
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
