import { Redis } from "ioredis";

/**
 * The slice of a Redis/Valkey server the tasks need. Impls depend on this port
 * so they can be unit-tested with a fake; the default implementation is an
 * `ioredis` client. Methods return plain JSON-serializable values.
 */
export interface KvPort {
  get(key: string): Promise<string | null>;
  /** SET with optional EX ttl. */
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  incrBy(key: string, by: number): Promise<number>;
  /** EXPIRE — resolves false when the key does not exist. */
  expire(key: string, ttlSeconds: number): Promise<boolean>;
  del(keys: string[]): Promise<number>;
  /** SET key value NX EX ttl — resolves true when the lock was acquired. */
  setNx(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  /** Delete `key` only if its value equals `value` (compare-and-delete). */
  delIfEquals(key: string, value: string): Promise<boolean>;
  /** RPUSH values (≥1) onto a list; refresh TTL when given. Resolves the new length. */
  listPush(key: string, values: string[], ttlSeconds?: number): Promise<number>;
  /** LRANGE — whole list by default (start 0, stop -1). */
  listRange(key: string, start?: number, stop?: number): Promise<string[]>;
}

export interface KvDeps {
  kv: KvPort;
}

/**
 * Default KV port backed by an `ioredis` client.
 *
 * The connection string is read lazily from `REDIS_URL` on first use (never at
 * import) per ADR-0007 — Render injects it for a linked Key Value instance,
 * reachable over the private network. A thrown error lets the durable task retry
 * fire (ADR-0005).
 */
export function redisPort(opts: { env?: NodeJS.ProcessEnv; client?: Redis } = {}): KvPort {
  const env = opts.env ?? process.env;
  let client: Redis | undefined = opts.client;

  const getClient = (): Redis => {
    if (!client) {
      const url = env.REDIS_URL;
      if (!url) {
        throw new Error(
          "REDIS_URL is required for the render-kv tasks " +
            "(kv.get, set, incr, expire, delete, lock, unlock). Render injects it for a " +
            "linked Key Value instance, reachable over the private network.",
        );
      }
      client = new Redis(url);
    }
    return client;
  };

  // Compare-and-delete: only the token holder releases the lock.
  const UNLOCK_LUA =
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

  return {
    async get(key) {
      return getClient().get(key);
    },
    async set(key, value, ttlSeconds) {
      if (ttlSeconds !== undefined) {
        await getClient().set(key, value, "EX", ttlSeconds);
      } else {
        await getClient().set(key, value);
      }
    },
    async incrBy(key, by) {
      return getClient().incrby(key, by);
    },
    async expire(key, ttlSeconds) {
      const applied = await getClient().expire(key, ttlSeconds);
      return applied === 1;
    },
    async del(keys) {
      if (keys.length === 0) return 0;
      return getClient().del(...keys);
    },
    async setNx(key, value, ttlSeconds) {
      const res = await getClient().set(key, value, "EX", ttlSeconds, "NX");
      return res === "OK";
    },
    async delIfEquals(key, value) {
      const res = (await getClient().eval(UNLOCK_LUA, 1, key, value)) as number;
      return res === 1;
    },
    async listPush(key, values, ttlSeconds) {
      if (values.length === 0) {
        throw new Error("kv.listPush requires at least one value");
      }
      const client = getClient();
      const length = await client.rpush(key, ...values);
      if (ttlSeconds !== undefined) await client.expire(key, ttlSeconds);
      return length;
    },
    async listRange(key, start = 0, stop = -1) {
      return getClient().lrange(key, start, stop);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: KvDeps = { kv: redisPort() };
