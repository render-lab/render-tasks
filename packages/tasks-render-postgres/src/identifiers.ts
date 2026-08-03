// Shared SQL-assembly helpers (utility module like retry.ts — no task() here).
// Identifier interpolation is the ONE place SQL is built from input; it is
// confined to quoteIdent. Vector values are parameter-bound text literals with
// an explicit ::vector cast — this module only formats/validates them.

const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

/** Validate and double-quote a SQL identifier. Throws on anything outside the allowlist. */
export function quoteIdent(name: string): string {
  if (!IDENT_RE.test(name)) {
    throw new Error(
      `Invalid SQL identifier "${name}": must match ${IDENT_RE} ` +
        "(letters, digits, underscore; not starting with a digit; max 63 chars).",
    );
  }
  return `"${name}"`;
}

/** Format an embedding as a pgvector text literal ("[1,2,3]"). Throws on empty or non-finite input. */
export function vectorLiteral(embedding: number[]): string {
  if (!Array.isArray(embedding) || embedding.length === 0 || !embedding.every(Number.isFinite)) {
    throw new Error("embedding must be a non-empty array of finite numbers");
  }
  return `[${embedding.join(",")}]`;
}
