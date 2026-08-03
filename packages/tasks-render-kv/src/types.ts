export interface GetInput {
  key: string;
}
export interface GetResult {
  /** The stored string, or `null` when the key is absent. */
  value: string | null;
}

export interface SetInput {
  key: string;
  value: string;
  /** Optional expiry in seconds. */
  ttlSeconds?: number;
}
export interface SetResult {
  ok: boolean;
}

export interface IncrInput {
  key: string;
  /** Amount to add (may be negative); defaults to 1. */
  by?: number;
}
export interface IncrResult {
  value: number;
}

export interface ExpireInput {
  key: string;
  ttlSeconds: number;
}
export interface ExpireResult {
  /** True when the TTL was set; false when the key does not exist. */
  applied: boolean;
}

export interface DeleteInput {
  keys: string[];
}
export interface DeleteResult {
  deleted: number;
}

export interface LockInput {
  key: string;
  /** Caller-chosen fencing token, checked on release so only the holder can unlock. */
  token: string;
  ttlSeconds: number;
}
export interface LockResult {
  acquired: boolean;
}

export interface UnlockInput {
  key: string;
  token: string;
}
export interface UnlockResult {
  /** True when this token held the lock and released it; false otherwise. */
  released: boolean;
}

export interface ListPushInput {
  key: string;
  /** Values to append (RPUSH); must be non-empty. */
  values: string[];
  /** Refresh the key's TTL after the push. */
  ttlSeconds?: number;
}

export interface ListPushResult {
  /** List length after the push. */
  length: number;
}

export interface ListRangeInput {
  key: string;
  /** Zero-based start index. Default 0. */
  start?: number;
  /** Inclusive stop index; -1 = end of list. Default -1. */
  stop?: number;
}

export interface ListRangeResult {
  values: string[];
}
