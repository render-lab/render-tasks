// @render-lab/tasks-render-kv — durable Render Key Value tasks (first-party, ADR-0015).
//
// Importing this module registers kv.get, kv.set, kv.incr, kv.expire, kv.delete,
// kv.lock, kv.unlock, kv.listPush, and kv.listRange with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export { redisPort, defaultDeps, type KvPort, type KvDeps } from "./client.js";
export { KV_RETRY } from "./retry.js";
export { get, getImpl } from "./get.js";
export { set, setImpl } from "./set.js";
export { incr, incrImpl } from "./incr.js";
export { expire, expireImpl } from "./expire.js";
export { deleteKeys, deleteKeysImpl } from "./delete.js";
export { lock, lockImpl, unlock, unlockImpl } from "./lock.js";
export { listPush, listPushImpl } from "./listPush.js";
export { listRange, listRangeImpl } from "./listRange.js";
